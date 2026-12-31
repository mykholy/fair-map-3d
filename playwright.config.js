import { defineConfig, chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

function resolveExecutablePath() {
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

const executablePath = resolveExecutablePath();

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4373',
    viewport: { width: 1440, height: 900 },
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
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
  webServer: {
    command: 'PORT=4373 node server.mjs',
    url: 'http://127.0.0.1:4373',
    reuseExistingServer: true,
    timeout: 15000,
  },
});
