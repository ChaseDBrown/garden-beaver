import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

function resolveChromiumExecutablePath() {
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

async function waitForHttpOk(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for dev server at ${url}`);
}

const TAB_BUTTON_NAMES = {
  'site-review': 'Site',
  'sun-beds': 'Sun',
  planting: 'Plants',
};

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    tab: { type: 'string' },
    click: { type: 'string' },
    focus: { type: 'string' },
    zoom: { type: 'string', default: '0' },
    viewport: { type: 'string', default: '1280x800' },
    out: { type: 'string', default: '/tmp/canvas-snap.png' },
  },
});

const [widthStr, heightStr] = values.viewport.split('x');
const width = Number.parseInt(widthStr ?? '1280', 10) || 1280;
const height = Number.parseInt(heightStr ?? '800', 10) || 800;
const zoomSteps = Math.max(0, Number.parseInt(values.zoom ?? '0', 10) || 0);

let serverProc = null;
const targetUrl = values.url ?? 'http://127.0.0.1:4174';

try {
  if (!values.url) {
    serverProc = spawn(
      'npm',
      ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '4174', '--strictPort'],
      { stdio: 'ignore', detached: true },
    );
    await waitForHttpOk(targetUrl);
  }

  const executablePath = resolveChromiumExecutablePath();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    env: {
      ...process.env,
      XDG_CONFIG_HOME: '/tmp/pw-config',
      XDG_CACHE_HOME: '/tmp/pw-cache',
    },
  });

  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
    );
    await page.route('https://fonts.gstatic.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }),
    );

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    const svg = page.locator('svg[data-canvas="site-svg"]');
    await svg.waitFor({ state: 'visible' });

    if (values.tab) {
      const btnName = TAB_BUTTON_NAMES[values.tab];
      if (!btnName) {
        throw new Error(
          `Unknown --tab "${values.tab}". Expected site-review, sun-beds, or planting.`,
        );
      }
      await page.locator('[data-hud="left-rail"]').getByRole('button', { name: btnName }).click();
    }

    let zoomCenter = null;
    if (values.click) {
      const target = page.locator(values.click).first();
      await target.waitFor({ state: 'visible' });
      const box = await target.boundingBox();
      if (box) zoomCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await target.click({ force: true });
    }

    if (values.focus) {
      const target = page.locator(values.focus).first();
      await target.waitFor({ state: 'visible' });
      const box = await target.boundingBox();
      if (box) zoomCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await target.focus();
    }

    if (zoomSteps > 0) {
      if (!zoomCenter) {
        const svgBox = await svg.boundingBox();
        if (svgBox) {
          zoomCenter = { x: svgBox.x + svgBox.width / 2, y: svgBox.y + svgBox.height / 2 };
        }
      }
      if (zoomCenter) {
        await page.mouse.move(zoomCenter.x, zoomCenter.y);
        for (let i = 0; i < zoomSteps; i++) {
          await page.mouse.wheel(0, -120);
        }
      }
    }

    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await page.screenshot({ path: values.out });
    console.log(values.out);
  } finally {
    await browser.close();
  }
} finally {
  if (serverProc && serverProc.pid) {
    try {
      process.kill(-serverProc.pid, 'SIGTERM');
    } catch {
      serverProc.kill('SIGTERM');
    }
  }
}
