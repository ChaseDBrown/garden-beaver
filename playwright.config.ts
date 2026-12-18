import fs from 'node:fs';
import { chromium, defineConfig } from '@playwright/test';

function resolveChromiumExecutablePath(): string | undefined {
  if (process.env.CI) {
    return undefined;
  }

  const envPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  const bundledPath = chromium.executablePath();
  if (bundledPath && fs.existsSync(bundledPath)) {
    return undefined;
  }

  const localCandidates = [
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ];

  return localCandidates.find((candidate) => fs.existsSync(candidate));
}

const executablePath = resolveChromiumExecutablePath();
const launchEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ),
);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      env: {
        ...launchEnv,
        XDG_CONFIG_HOME: '/tmp/pw-config',
        XDG_CACHE_HOME: '/tmp/pw-cache',
      },
    },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
      },
    },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
