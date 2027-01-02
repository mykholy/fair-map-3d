/**
 * P0.5 & Phase 10 (v3.2 RC) — Real Nginx Reverse-Proxy & Forge Atomic Deploy / Auto-Rollback Verification
 *
 * Executes actual `/usr/sbin/nginx` against `deploy/nginx-forge.conf` AND actual `deploy/forge-deploy.sh`:
 * 1. Stages isolated Git release directory via `deploy/forge-deploy.sh` (`FORGE_SITE_BRANCH`, bundle validation,
 *    persistent `storage/` outside `releases/`, coordinated `BACKEND_RESTART_CMD`).
 * 2. Verifies automatic rollback (`restore_previous_on_failure`) when post-activation HTTP healthcheck fails:
 *    - `forge-deploy.sh` exits non-zero
 *    - `public_dist` symlink and `.release-sha` are automatically restored to the previous healthy release
 *    - Supervised backend is restarted back on the previous SHA
 *    - Rejected release directory is quarantined (`*.failed`) so `--rollback` never selects it
 * 3. Launches a real unprivileged `/usr/sbin/nginx` process executing the exact `server { ... }` rules from
 *    `deploy/nginx-forge.conf` fronting an isolated `node server.mjs` (`TRUST_PROXY=1`):
 *    - Verifies `/` and `/map/` HTML, JS modules, JSON datasets, `/health.json`, `/map/health.json`, `/api/health`, `/map/api/health`
 *    - Verifies `/map?venue=mall` 301 query-preserving redirect to `/map/?venue=mall`
 *    - Verifies all 4 security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`) across static, `/map/`, and proxied `/api/*` responses
 *    - Verifies 404/403 blocking of `/.env`, `/.git/config`, `/package.json`, `/map/package.json`, `/server.mjs`, `/storage/...`, `/docs/...`
 *    - Verifies Nginx overwrites spoofed client `X-Forwarded-For` headers with `$remote_addr` so rate-limit evasion fails with HTTP 429
 *    - Verifies `@api_static_fallback` clean JSON 404 + security headers when upstream Node daemon is offline
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, mkdir, readFile, readlink, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const NGINX_BIN = existsSync('/usr/sbin/nginx') ? '/usr/sbin/nginx' : (existsSync('/usr/bin/nginx') ? '/usr/bin/nginx' : null);

async function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
    srv.on('error', reject);
  });
}

function assertSecurityHeaders(headers, label) {
  assert.equal(headers.get('x-content-type-options'), 'nosniff', `${label}: missing X-Content-Type-Options`);
  assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin', `${label}: missing Referrer-Policy`);
  assert.ok(headers.get('permissions-policy')?.includes('geolocation=()'), `${label}: missing Permissions-Policy`);
  assert.ok(headers.get('content-security-policy')?.includes("default-src 'self'"), `${label}: missing Content-Security-Policy`);
}

test('P0.5 Real Nginx (/ and /map/, Security Headers, Anti-Spoof Rate Limit) & Forge Deploy Auto-Rollback', async () => {
  assert.ok(NGINX_BIN, 'Real nginx binary (/usr/sbin/nginx) must be installed for P0.5 release verification');

  const workDir = await mkdtemp(join(tmpdir(), 'nazzem-forge-nginx-'));
  const siteDir = join(workDir, 'site');
  const nginxRuntimeDir = join(workDir, 'nginx-run');
  await mkdir(siteDir, { recursive: true });
  await mkdir(join(nginxRuntimeDir, 'body'), { recursive: true });
  await mkdir(join(nginxRuntimeDir, 'proxy'), { recursive: true });
  await mkdir(join(nginxRuntimeDir, 'fastcgi'), { recursive: true });
  await mkdir(join(nginxRuntimeDir, 'uwsgi'), { recursive: true });
  await mkdir(join(nginxRuntimeDir, 'scgi'), { recursive: true });

  let nodeChild = null;
  let nginxConfPath = join(nginxRuntimeDir, 'nginx.conf');
  let nginxStarted = false;

  try {
    // 1. Initialize an isolated Git site directory mirroring Forge site checkout
    for (const item of ['index.html', 'styles.css', 'sw.js', 'package.json', 'server.mjs', 'src', 'vendor', 'data', 'deploy']) {
      await cp(join(ROOT, item), join(siteDir, item), { recursive: true });
    }
    await writeFile(join(siteDir, '.env'), 'SECRET_KEY=do_not_expose\n', 'utf8');

    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: 'Nazzem Bot',
      GIT_AUTHOR_EMAIL: 'bot@nazzem.local',
      GIT_COMMITTER_NAME: 'Nazzem Bot',
      GIT_COMMITTER_EMAIL: 'bot@nazzem.local',
    };
    execFileSync('git', ['init', '-b', 'feature/nazzem-spatial-engine-v3'], { cwd: siteDir, env: gitEnv, stdio: 'ignore' });
    execFileSync('git', ['add', '-A'], { cwd: siteDir, env: gitEnv, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'Release A baseline'], { cwd: siteDir, env: gitEnv, stdio: 'ignore' });
    const shaA = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: siteDir, encoding: 'utf8' }).trim();

    // Seed persistent storage outside releases/
    const persistFile = join(siteDir, 'storage', 'published', 'persist-sentinel.json');
    await mkdir(join(siteDir, 'storage', 'published'), { recursive: true });
    await writeFile(persistFile, JSON.stringify({ survived: true }), 'utf8');

    const restartLog = join(workDir, 'backend-restarts.log');
    const baseDeployEnv = {
      ...process.env,
      FORGE_SITE_PATH: siteDir,
      FORGE_SITE_BRANCH: 'feature/nazzem-spatial-engine-v3',
      SKIP_GIT_SYNC: '1',
      BACKEND_RESTART_CMD: `printf "%s\\n" "$COMMIT_SHA" >> "${restartLog}"`,
    };

    // 2. Deploy Release A via deploy/forge-deploy.sh
    execFileSync('bash', ['deploy/forge-deploy.sh'], { cwd: siteDir, env: baseDeployEnv, stdio: 'pipe' });
    const linkAfterA = await readlink(join(siteDir, 'public_dist'));
    assert.ok(linkAfterA.includes(shaA), `Expected public_dist -> *-${shaA}, got ${linkAfterA}`);
    const healthA = JSON.parse(await readFile(join(siteDir, 'public_dist', 'health.json'), 'utf8'));
    assert.equal(healthA.commit, shaA);
    assert.equal((await readFile(join(siteDir, '.release-sha'), 'utf8')).trim(), shaA);
    assert.equal(existsSync(join(siteDir, 'public_dist', 'package.json')), false);
    assert.equal(existsSync(join(siteDir, 'public_dist', 'server.mjs')), false);
    assert.equal(existsSync(join(siteDir, 'public_dist', '.env')), false);
    assert.equal(existsSync(join(siteDir, 'public_dist', 'storage')), false);
    assert.equal(JSON.parse(await readFile(persistFile, 'utf8')).survived, true);

    // 3. Commit Release B and simulate post-activation HEALTHCHECK_URL failure -> MUST auto-rollback to Release A!
    await writeFile(join(siteDir, 'styles.css'), `${await readFile(join(siteDir, 'styles.css'), 'utf8')}\n/* rev-b */\n`, 'utf8');
    execFileSync('git', ['add', 'styles.css'], { cwd: siteDir, env: gitEnv, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'Release B candidate'], { cwd: siteDir, env: gitEnv, stdio: 'ignore' });
    const shaB = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: siteDir, encoding: 'utf8' }).trim();
    assert.notEqual(shaB, shaA);

    // Wait 1.1s so release timestamp prefix differs cleanly
    await new Promise(r => setTimeout(r, 1100));

    let failedAsExpected = false;
    try {
      execFileSync('bash', ['deploy/forge-deploy.sh'], {
        cwd: siteDir,
        env: {
          ...baseDeployEnv,
          HEALTHCHECK_URL: 'http://127.0.0.1:1/health.json',
          HEALTHCHECK_RETRIES: '2',
          HEALTHCHECK_INTERVAL_SEC: '0.05',
        },
        stdio: 'pipe',
      });
    } catch {
      failedAsExpected = true;
    }
    assert.equal(failedAsExpected, true, 'Failed post-switch healthcheck must fail deploy exit code');

    // Verify automatic rollback restored Release A symlink, health.json, .release-sha, and backend daemon SHA!
    const healthAfterAutoRollback = JSON.parse(await readFile(join(siteDir, 'public_dist', 'health.json'), 'utf8'));
    assert.equal(healthAfterAutoRollback.commit, shaA, 'Finding #53: public_dist automatically restored to Release A on health failure');
    assert.equal((await readFile(join(siteDir, '.release-sha'), 'utf8')).trim(), shaA, '.release-sha automatically restored to Release A');
    const restarts = (await readFile(restartLog, 'utf8')).trim().split('\n');
    assert.deepEqual(restarts, [shaA, shaB, shaA], 'Supervised backend restarted back to shaA after shaB failed healthcheck');
    const relEntries = await readdir(join(siteDir, 'releases'));
    assert.ok(relEntries.some(n => n.endsWith('.failed')), 'Failed release directory quarantined as *.failed');

    // 4. Start isolated backend Node server + REAL /usr/sbin/nginx using deploy/nginx-forge.conf!
    const nodePort = await getFreePort();
    const nginxPort = await getFreePort();

    nodeChild = spawn(process.execPath, [join(siteDir, 'server.mjs')], {
      cwd: siteDir,
      env: {
        ...process.env,
        PORT: String(nodePort),
        HOST: '127.0.0.1',
        NAZZEM_STORAGE_DIR: join(siteDir, 'storage'),
        STUDIO_ADMIN_TOKEN: 'forge-nginx-secret',
        TRUST_PROXY: '1',
        TRUSTED_PROXY_HOPS: '1',
        RATE_LIMIT_AI_PER_MIN: '2',
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    const waitHttp = async (url) => {
      const dl = Date.now() + 8000;
      while (Date.now() < dl) {
        try {
          const r = await fetch(url);
          if (r.ok) return;
        } catch { /* retry */ }
        await new Promise(r => setTimeout(r, 80));
      }
      throw new Error(`Timeout waiting for ${url}`);
    };
    await waitHttp(`http://127.0.0.1:${nodePort}/api/health`);

    // Transform deploy/nginx-forge.conf server block to run unprivileged on 127.0.0.1:${nginxPort}
    const rawForgeServerConf = await readFile(join(ROOT, 'deploy', 'nginx-forge.conf'), 'utf8');
    const adaptedServerBlock = rawForgeServerConf
      .replace(/listen\s+443\s+ssl\s+http2;/g, `listen 127.0.0.1:${nginxPort};`)
      .replace(/listen\s+\[::\]:443\s+ssl\s+http2;/g, '')
      .replace(/root\s+\/home\/forge\/[^;]+;/g, `root ${join(siteDir, 'public_dist')};`)
      .replace(/proxy_pass\s+http:\/\/127\.0\.0\.1:4173;/g, `proxy_pass http://127.0.0.1:${nodePort};`);

    const fullNginxConf = [
      'worker_processes 1;',
      `pid ${join(nginxRuntimeDir, 'nginx.pid')};`,
      `error_log ${join(nginxRuntimeDir, 'error.log')};`,
      'events { worker_connections 64; }',
      'http {',
      '  include /etc/nginx/mime.types;',
      '  default_type application/octet-stream;',
      `  access_log ${join(nginxRuntimeDir, 'access.log')};`,
      `  client_body_temp_path ${join(nginxRuntimeDir, 'body')};`,
      `  proxy_temp_path ${join(nginxRuntimeDir, 'proxy')};`,
      `  fastcgi_temp_path ${join(nginxRuntimeDir, 'fastcgi')};`,
      `  uwsgi_temp_path ${join(nginxRuntimeDir, 'uwsgi')};`,
      `  scgi_temp_path ${join(nginxRuntimeDir, 'scgi')};`,
      adaptedServerBlock,
      '}',
    ].join('\n');
    await writeFile(nginxConfPath, fullNginxConf, 'utf8');

    // Validate Nginx config syntax via `nginx -t` and launch Nginx!
    execFileSync(NGINX_BIN, ['-t', '-c', nginxConfPath, '-p', nginxRuntimeDir], { stdio: 'pipe' });
    execFileSync(NGINX_BIN, ['-c', nginxConfPath, '-p', nginxRuntimeDir], { stdio: 'pipe' });
    nginxStarted = true;
    const nginxBase = `http://127.0.0.1:${nginxPort}`;
    await waitHttp(`${nginxBase}/health.json`);

    // 5. Now run live deploy of Release B WITH live Nginx HEALTHCHECK_URL + coordinated BACKEND_HEALTHCHECK_URL!
    await new Promise(r => setTimeout(r, 1100));
    execFileSync('bash', ['deploy/forge-deploy.sh'], {
      cwd: siteDir,
      env: {
        ...baseDeployEnv,
        BACKEND_RESTART_CMD: `printf "%s\\n" "$COMMIT_SHA" >> "${restartLog}"`,
        HEALTHCHECK_URL: `${nginxBase}/health.json`,
      },
      stdio: 'pipe',
    });
    const liveHealthB = await (await fetch(`${nginxBase}/health.json`)).json();
    assert.equal(liveHealthB.commit, shaB, 'Live Nginx immediately serves atomically activated Release B');
    const liveMapHealthB = await (await fetch(`${nginxBase}/map/health.json`)).json();
    assert.equal(liveMapHealthB.commit, shaB, 'Live Nginx /map/health.json matches Release B');

    // 6. Verify root (/) and /map/ routing, 301 redirect, proxied /api/*, and all 4 security headers on REAL Nginx!
    const redirRes = await fetch(`${nginxBase}/map?venue=mall&qr=qr-riyadh-A-26`, { redirect: 'manual' });
    assert.equal(redirRes.status, 301);
    assert.ok(redirRes.headers.get('location')?.endsWith('/map/?venue=mall&qr=qr-riyadh-A-26'));

    for (const [label, path, expectStatus, expectSnippet] of [
      ['Root HTML', '/', 200, '<!doctype html>'],
      ['Subpath /map/ HTML', '/map/', 200, '<!doctype html>'],
      ['Root ES Module', '/src/FairMapEngine.js', 200, 'FairMapEngine'],
      ['Subpath /map/ ES Module', '/map/src/FairMapEngine.js', 200, 'FairMapEngine'],
      ['Root Venue JSON', '/data/venues/mall-avenue.json', 200, '"mall"'],
      ['Subpath /map/ Venue JSON', '/map/data/venues/mall-avenue.json', 200, '"mall"'],
      ['Root Service Worker', '/sw.js', 200, 'CACHE'],
      ['Proxied /api/health', '/api/health', 200, '"ok"'],
      ['Proxied /map/api/health', '/map/api/health', 200, '"ok"'],
    ]) {
      const resp = await fetch(`${nginxBase}${path}`);
      assert.equal(resp.status, expectStatus, `${label} (${path}) HTTP status`);
      assertSecurityHeaders(resp.headers, label);
      const txt = await resp.text();
      assert.ok(txt.toLowerCase().includes(expectSnippet.toLowerCase()), `${label} body check`);
    }

    // 7. Verify ALL non-public files & directories are strictly blocked (404) on both / and /map/!
    for (const blockedPath of [
      '/.env',
      '/.git/config',
      '/package.json',
      '/map/package.json',
      '/server.mjs',
      '/map/server.mjs',
      '/storage/published/persist-sentinel.json',
      '/map/storage/published/persist-sentinel.json',
      '/docs/v3/openapi.yaml',
      '/tests/e2e.spec.js',
      '/deploy/forge-deploy.sh',
    ]) {
      const resp = await fetch(`${nginxBase}${blockedPath}`);
      assert.equal(resp.status, 404, `Blocked path ${blockedPath} must return 404 on Nginx`);
    }

    // 8. Verify Nginx $remote_addr X-Forwarded-For binding defeats spoofed X-Forwarded-For rate-limit bypass (#84)!
    const aiStatuses = [];
    for (let i = 1; i <= 3; i++) {
      const r = await fetch(`${nginxBase}/api/ai/guide`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `198.51.100.${i}`, // attacker tries rotating spoofed client IP on every request!
        },
        body: JSON.stringify({ query: 'Where is A-26?', venueId: 'riyadh', lang: 'en' }),
      });
      aiStatuses.push(r.status);
    }
    assert.deepEqual(aiStatuses, [200, 200, 429], 'Finding #84: Nginx overwrites spoofed X-Forwarded-For with $remote_addr, enforcing 429 on 3rd request');

    // 9. Verify explicit `--rollback` returns live Nginx to Release A while preserving `storage/`!
    execFileSync('bash', ['deploy/forge-deploy.sh', '--rollback'], { cwd: siteDir, env: baseDeployEnv, stdio: 'pipe' });
    const afterManualRollback = await (await fetch(`${nginxBase}/health.json`)).json();
    assert.equal(afterManualRollback.commit, shaA, 'Manual --rollback switched live Nginx back to Release A');
    assert.equal(JSON.parse(await readFile(persistFile, 'utf8')).survived, true, 'Persistent storage survived deploys and rollbacks');

    // 10. Stop upstream Node daemon and verify Nginx @api_static_fallback returns clean JSON 404 + all 4 security headers!
    await new Promise((resStop) => {
      nodeChild.once('exit', () => resStop());
      nodeChild.kill('SIGTERM');
    });
    nodeChild = null;

    const fallbackResp = await fetch(`${nginxBase}/api/books?q=jurs`);
    assert.equal(fallbackResp.status, 404);
    assertSecurityHeaders(fallbackResp.headers, '@api_static_fallback');
    const fallbackJson = await fallbackResp.json();
    assert.equal(fallbackJson.status, 'static_mode');
  } finally {
    if (nginxStarted) {
      try {
        execFileSync(NGINX_BIN, ['-s', 'stop', '-c', nginxConfPath, '-p', nginxRuntimeDir], { stdio: 'ignore' });
      } catch { /* ignore */ }
    }
    if (nodeChild && nodeChild.exitCode === null) {
      nodeChild.kill('SIGKILL');
    }
    await rm(workDir, { recursive: true, force: true });
  }
});
