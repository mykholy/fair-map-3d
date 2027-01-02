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

async function waitHttp(url, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 60));
  }
  throw new Error(`Timed out waiting for HTTP 200 at ${url}`);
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

    // Inject Release A backend behavior marker into server.mjs before committing Release A
    const origServerSrc = await readFile(join(siteDir, 'server.mjs'), 'utf8');
    await writeFile(
      join(siteDir, 'server.mjs'),
      origServerSrc.replace("engine: 'nazzem-spatial-engine',", "engine: 'nazzem-spatial-engine', releaseMarker: 'release-A-live',"),
      'utf8'
    );
    await writeFile(join(siteDir, '.gitignore'), 'node_modules/\nstorage/\nreleases/\nbackend_releases/\npublic_dist\nbackend_current\n.release-sha\n', 'utf8');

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

    // Supervised backend launcher running actual `node "$BACKEND_DIR/server.mjs"` on nodePort!
    const nodePort = await getFreePort();
    const nginxPort = await getFreePort();
    const restartLog = join(workDir, 'backend-restarts.log');
    const supervisedPidFile = join(workDir, 'supervised-node.pid');
    const supervisorHook = join(workDir, 'restart-supervised.sh');
    await writeFile(supervisorHook, [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      `if [ -f "${supervisedPidFile}" ]; then`,
      `  old_pid="$(cat "${supervisedPidFile}" 2>/dev/null || true)"`,
      '  if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then',
      '    kill "$old_pid" 2>/dev/null || true',
      '    for _ in $(seq 1 25); do kill -0 "$old_pid" 2>/dev/null || break; sleep 0.04; done',
      '  fi',
      'fi',
      `PORT=${nodePort} HOST=127.0.0.1 NAZZEM_STORAGE_DIR="$NAZZEM_STORAGE_DIR" STUDIO_ADMIN_TOKEN=forge-nginx-secret TRUST_PROXY=1 TRUSTED_PROXY_HOPS=1 RATE_LIMIT_AI_PER_MIN=2 "${process.execPath}" "$BACKEND_DIR/server.mjs" >/dev/null 2>&1 &`,
      'new_pid=$!',
      `printf '%s\\n' "$new_pid" > "${supervisedPidFile}"`,
      'for _ in $(seq 1 40); do',
      `  if body="$(curl -fsS http://127.0.0.1:${nodePort}/api/health 2>/dev/null)"; then`,
      `    marker="$(printf '%s' "$body" | sed -n 's/.*"releaseMarker":"\\([^"]*\\)".*/\\1/p')"`,
      `    printf '%s:%s\\n' "$COMMIT_SHA" "$marker" >> "${restartLog}"`,
      '    exit 0',
      '  fi',
      '  sleep 0.05',
      'done',
      'exit 1',
    ].join('\n'), { mode: 0o755 });

    const baseDeployEnv = {
      ...process.env,
      FORGE_SITE_PATH: siteDir,
      FORGE_SITE_BRANCH: 'feature/nazzem-spatial-engine-v3',
      SKIP_GIT_SYNC: '1',
      BACKEND_RESTART_CMD: `bash "${supervisorHook}"`,
      BACKEND_HEALTHCHECK_URL: `http://127.0.0.1:${nodePort}/api/health`,
    };

    // 2. Deploy Release A via deploy/forge-deploy.sh
    execFileSync('bash', ['deploy/forge-deploy.sh'], { cwd: siteDir, env: baseDeployEnv, stdio: 'pipe' });
    const linkAfterA = await readlink(join(siteDir, 'public_dist'));
    assert.ok(linkAfterA.includes(shaA), `Expected public_dist -> *-${shaA}, got ${linkAfterA}`);
    const healthA = JSON.parse(await readFile(join(siteDir, 'public_dist', 'health.json'), 'utf8'));
    assert.equal(healthA.commit, shaA);
    assert.equal((await readFile(join(siteDir, '.release-sha'), 'utf8')).trim(), shaA);
    const liveBackendA = await (await fetch(`http://127.0.0.1:${nodePort}/api/health`)).json();
    assert.equal(liveBackendA.releaseMarker, 'release-A-live', 'Supervised backend runs Release A code');
    assert.equal(liveBackendA.commitSha, shaA);
    assert.equal(existsSync(join(siteDir, 'public_dist', 'package.json')), false);
    assert.equal(existsSync(join(siteDir, 'public_dist', 'server.mjs')), false);
    assert.equal(existsSync(join(siteDir, 'public_dist', '.env')), false);
    assert.equal(existsSync(join(siteDir, 'public_dist', 'storage')), false);
    assert.equal(JSON.parse(await readFile(persistFile, 'utf8')).survived, true);

    // 3. Commit Release B with DISTINCT backend behavior marker ('release-B-broken') + failing HEALTHCHECK_URL!
    await writeFile(
      join(siteDir, 'server.mjs'),
      origServerSrc.replace("engine: 'nazzem-spatial-engine',", "engine: 'nazzem-spatial-engine', releaseMarker: 'release-B-candidate',"),
      'utf8'
    );
    await writeFile(join(siteDir, 'styles.css'), `${await readFile(join(siteDir, 'styles.css'), 'utf8')}\n/* rev-b */\n`, 'utf8');
    execFileSync('git', ['add', 'server.mjs', 'styles.css'], { cwd: siteDir, env: gitEnv, stdio: 'ignore' });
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

    // Verify automatic rollback restored BOTH public_dist AND private backend_current code & live backend behavior!
    const healthAfterAutoRollback = JSON.parse(await readFile(join(siteDir, 'public_dist', 'health.json'), 'utf8'));
    assert.equal(healthAfterAutoRollback.commit, shaA, 'Finding #53: public_dist automatically restored to Release A on health failure');
    assert.equal((await readFile(join(siteDir, '.release-sha'), 'utf8')).trim(), shaA, '.release-sha automatically restored to Release A');
    const restarts = (await readFile(restartLog, 'utf8')).trim().split('\n');
    assert.deepEqual(
      restarts,
      [`${shaA}:release-A-live`, `${shaB}:release-B-candidate`, `${shaA}:release-A-live`],
      'Finding #2 & #37: Supervised backend executed Release B then restored and executed Release A backend code!'
    );
    const backendLinkAfterAutoRollback = await readlink(join(siteDir, 'backend_current'));
    assert.ok(backendLinkAfterAutoRollback.includes(shaA) && !backendLinkAfterAutoRollback.endsWith('.failed'), `R3 #12: backend_current restored to Release A (*-${shaA}), got ${backendLinkAfterAutoRollback}`);
    const liveBackendAfterRollback = await (await fetch(`http://127.0.0.1:${nodePort}/api/health`)).json();
    assert.equal(liveBackendAfterRollback.releaseMarker, 'release-A-live', 'Live backend after auto-rollback executes Release A code, not Release B checkout');
    assert.equal(liveBackendAfterRollback.commitSha, shaA);
    const relEntries = await readdir(join(siteDir, 'releases'));
    assert.ok(relEntries.some(n => n.endsWith('.failed')), 'Failed public release directory quarantined as *.failed');
    const beRelEntries = await readdir(join(siteDir, 'backend_releases'));
    assert.ok(beRelEntries.some(n => n.endsWith('.failed')), 'Failed private backend release directory quarantined as *.failed');

    // 4. Attach REAL /usr/sbin/nginx using deploy/nginx-forge.conf proxying to the restored live supervised backend!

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
        HEALTHCHECK_URL: `${nginxBase}/health.json`,
      },
      stdio: 'pipe',
    });
    const liveHealthB = await (await fetch(`${nginxBase}/health.json`)).json();
    assert.equal(liveHealthB.commit, shaB, 'Live Nginx immediately serves atomically activated Release B');
    const liveMapHealthB = await (await fetch(`${nginxBase}/map/health.json`)).json();
    assert.equal(liveMapHealthB.commit, shaB, 'Live Nginx /map/health.json matches Release B');
    const liveBackendB = await (await fetch(`${nginxBase}/api/health`)).json();
    assert.equal(liveBackendB.releaseMarker, 'release-B-candidate');
    assert.equal(liveBackendB.commitSha, shaB);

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

    // 9. Deploy healthy Release C, then verify `SYNC_BACKEND_ON_ROLLBACK=1 --rollback` restores BOTH Nginx AND live backend to previous healthy Release B (#1, #2, #37)!
    await new Promise(r => setTimeout(r, 1100));
    await writeFile(
      join(siteDir, 'server.mjs'),
      origServerSrc.replace("engine: 'nazzem-spatial-engine',", "engine: 'nazzem-spatial-engine', releaseMarker: 'release-C-healthy',"),
      'utf8'
    );
    execFileSync('git', ['add', 'server.mjs'], { cwd: siteDir, env: gitEnv, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'Release C healthy'], { cwd: siteDir, env: gitEnv, stdio: 'ignore' });
    const shaC = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: siteDir, encoding: 'utf8' }).trim();
    execFileSync('bash', ['deploy/forge-deploy.sh'], {
      cwd: siteDir,
      env: { ...baseDeployEnv, HEALTHCHECK_URL: `${nginxBase}/health.json` },
      stdio: 'pipe',
    });
    const liveBackendC = await (await fetch(`${nginxBase}/api/health`)).json();
    assert.equal(liveBackendC.releaseMarker, 'release-C-healthy');
    assert.equal(liveBackendC.commitSha, shaC);

    // Also verify failed synchronized --rollback compensates both public_dist and live backend back to Release C (R2 #1)!
    let syncRbFailed = false;
    try {
      execFileSync('bash', ['deploy/forge-deploy.sh', '--rollback'], {
        cwd: siteDir,
        env: {
          ...baseDeployEnv,
          SYNC_BACKEND_ON_ROLLBACK: '1',
          HEALTHCHECK_URL: 'http://127.0.0.1:1/health.json',
          HEALTHCHECK_RETRIES: '2',
          HEALTHCHECK_INTERVAL_SEC: '0.05',
        },
        stdio: 'pipe',
      });
    } catch {
      syncRbFailed = true;
    }
    assert.equal(syncRbFailed, true, 'R2 #1: Failed synchronized rollback exits non-zero');
    const backendLinkAfterFailedSyncRb = await readlink(join(siteDir, 'backend_current'));
    assert.ok(backendLinkAfterFailedSyncRb.includes(shaC), `R3 #12: backend_current compensated back to Release C (*-${shaC}), got ${backendLinkAfterFailedSyncRb}`);
    const compensatedBackendC = await (await fetch(`${nginxBase}/api/health`)).json();
    assert.equal(compensatedBackendC.releaseMarker, 'release-C-healthy', 'R2 #1: Failed synchronized rollback compensated live backend back to Release C');
    assert.equal(compensatedBackendC.commitSha, shaC);

    execFileSync('bash', ['deploy/forge-deploy.sh', '--rollback'], {
      cwd: siteDir,
      env: { ...baseDeployEnv, SYNC_BACKEND_ON_ROLLBACK: '1', HEALTHCHECK_URL: `${nginxBase}/health.json` },
      stdio: 'pipe',
    });
    const afterManualRollback = await (await fetch(`${nginxBase}/health.json`)).json();
    assert.equal(afterManualRollback.commit, shaB, 'Manual --rollback switched live Nginx back to previous healthy Release B');
    const liveBackendAfterSyncRollback = await (await fetch(`${nginxBase}/api/health`)).json();
    assert.equal(liveBackendAfterSyncRollback.releaseMarker, 'release-B-candidate', 'Finding #1: SYNC_BACKEND_ON_ROLLBACK=1 restored previous healthy backend behavior');
    assert.equal(liveBackendAfterSyncRollback.commitSha, shaB);
    assert.equal(JSON.parse(await readFile(persistFile, 'utf8')).survived, true, 'Persistent storage survived deploys and rollbacks');

    // 10. Stop upstream supervised Node daemon and verify Nginx @api_static_fallback returns clean JSON 404 + all 4 security headers!
    const supPid = Number((await readFile(supervisedPidFile, 'utf8').catch(() => '')).trim());
    if (supPid > 0) {
      try { process.kill(supPid, 'SIGTERM'); } catch { /* ignore */ }
      for (let w = 0; w < 30; w++) {
        try { process.kill(supPid, 0); await new Promise(r => setTimeout(r, 40)); } catch { break; }
      }
    }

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
    try {
      const pidTxt = (await readFile(join(workDir, 'supervised-node.pid'), 'utf8').catch(() => '')).trim();
      if (Number(pidTxt) > 0) process.kill(Number(pidTxt), 'SIGKILL');
    } catch { /* ignore */ }
    if (nodeChild && nodeChild.exitCode === null) {
      nodeChild.kill('SIGKILL');
    }
    await rm(workDir, { recursive: true, force: true });
  }
});
