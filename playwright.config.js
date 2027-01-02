import { defineConfig, chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

function resolveChromiumExecutablePath() {
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  }
  try {
    const managed = chromium.executablePath();
    if (managed && existsSync(managed)) return undefined;
  } catch {
    // Fall through to system browser check
  }
  if (existsSync('/usr/bin/google-chrome')) return '/usr/bin/google-chrome';
  return undefined;
}

const chromiumExecutablePath = resolveChromiumExecutablePath();
const isCrossBrowser = process.env.PLAYWRIGHT_CROSS_BROWSER === '1';

const chromiumProject = {
  name: 'chromium',
  use: {
    browserName: 'chromium',
    launchOptions: {
      ...(chromiumExecutablePath ? { executablePath: chromiumExecutablePath } : {}),
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        '--use-angle=swiftshader',
      ],
    },
  },
};

const projects = isCrossBrowser
  ? [
      chromiumProject,
      {
        name: 'firefox',
        use: {
          browserName: 'firefox',
          launchOptions: {
            firefoxUserPrefs: {
              'webgl.force-enabled': true,
              'webgl.disabled': false,
            },
          },
        },
      },
      {
        name: 'webkit',
        use: {
          browserName: 'webkit',
        },
      },
    ]
  : [chromiumProject];

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  timeout: 60000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4373',
    viewport: { width: 1440, height: 900 },
  },
  projects,
  webServer: {
    command: 'PORT=4373 STUDIO_ADMIN_TOKEN=nazzem-e2e-admin-secret node server.mjs',
    url: 'http://127.0.0.1:4373/api/health',
    reuseExistingServer: false,
    timeout: 15000,
  },
});
