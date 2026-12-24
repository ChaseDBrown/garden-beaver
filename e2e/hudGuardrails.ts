import { expect, type Page } from '@playwright/test';

export interface HudRect {
  hud: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface PageErrorTracker {
  consoleErrors: string[];
  pageErrors: string[];
  assertNoErrors: () => void;
}

const IGNORED_HUD_IDS = new Set(['hover-tooltip']);
const TOLERANCE_PX = 1;

export async function setupOfflinePage(page: Page): Promise<PageErrorTracker> {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }),
  );

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });

  return {
    consoleErrors,
    pageErrors,
    assertNoErrors: () => {
      expect(
        consoleErrors,
        `Expected zero console.error messages, saw:\n${consoleErrors.join('\n')}`,
      ).toEqual([]);
      expect(
        pageErrors,
        `Expected zero uncaught pageerror exceptions, saw:\n${pageErrors.join('\n')}`,
      ).toEqual([]);
    },
  };
}

export async function worldToClient(
  page: Page,
  worldX: number,
  worldY: number,
): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ({ wx, wy }) => {
      const svg = document.querySelector('svg[data-canvas="site-svg"]') as SVGSVGElement | null;
      if (!svg) {
        throw new Error('Could not find svg[data-canvas="site-svg"]');
      }
      const ctm = svg.getScreenCTM();
      if (!ctm) {
        throw new Error('SVG getScreenCTM() returned null');
      }
      const pt = svg.createSVGPoint();
      pt.x = wx;
      pt.y = wy;
      const client = pt.matrixTransform(ctm);
      return { x: client.x, y: client.y };
    },
    { wx: worldX, wy: worldY },
  );
}

function formatRect(r: HudRect): string {
  return `${r.hud} [l=${r.left.toFixed(1)}, t=${r.top.toFixed(1)}, r=${r.right.toFixed(1)}, b=${r.bottom.toFixed(1)}, ${r.width.toFixed(1)}×${r.height.toFixed(1)}]`;
}

export async function assertHudLayout(page: Page, stateLabel: string): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error(`Viewport size is not set while checking "${stateLabel}"`);
  }

  // Allow CSS transitions / layout settling for one animation frame
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

  const ignored = Array.from(IGNORED_HUD_IDS);
  const { items, nestedPairs } = await page.evaluate((ignoredIds) => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-hud]'));
    const visible: { el: HTMLElement; rect: HudRect }[] = [];

    for (const el of nodes) {
      const hud = el.getAttribute('data-hud') ?? '';
      if (!hud || ignoredIds.includes(hud)) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      visible.push({
        el,
        rect: {
          hud,
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        },
      });
    }

    const nested: [number, number][] = [];
    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        const a = visible[i]!;
        const b = visible[j]!;
        if (a.el.contains(b.el) || b.el.contains(a.el)) {
          nested.push([i, j]);
        }
      }
    }

    return {
      items: visible.map((v) => v.rect),
      nestedPairs: nested,
    };
  }, ignored);

  const nestedSet = new Set(nestedPairs.map(([i, j]) => `${i}:${j}`));
  const failures: string[] = [];

  for (const item of items) {
    if (
      item.left < -TOLERANCE_PX ||
      item.top < -TOLERANCE_PX ||
      item.right > viewport.width + TOLERANCE_PX ||
      item.bottom > viewport.height + TOLERANCE_PX
    ) {
      failures.push(
        `OUT OF BOUNDS (${viewport.width}×${viewport.height}): ${formatRect(item)}`,
      );
    }
  }

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (nestedSet.has(`${i}:${j}`)) continue;
      const a = items[i]!;
      const b = items[j]!;
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (overlapX > TOLERANCE_PX && overlapY > TOLERANCE_PX) {
        failures.push(
          `OVERLAP (${overlapX.toFixed(1)}×${overlapY.toFixed(1)} px): ${formatRect(a)} <-> ${formatRect(b)}`,
        );
      }
    }
  }

  // Flag multi-row wrapping on bottom-dock directly (at 1024px+ when no chip bar is open)
  if (viewport.width >= 1024) {
    const dockWrapMsg = await page.evaluate(() => {
      const dock = document.querySelector<HTMLElement>('[data-hud="bottom-dock"] .floating-dock');
      if (!dock) return null;
      const rect = dock.getBoundingClientRect();
      if (rect.height > 46) {
        return `DOCK WRAPPED (height=${rect.height.toFixed(1)}px > 46px): check .dock-cluster max-inline-size and .floating-dock compact styles in src/styles/overlays.css`;
      }
      return null;
    });
    if (dockWrapMsg) {
      failures.push(dockWrapMsg);
    }
  }

  expect(
    failures,
    `HUD layout issues in "${stateLabel}" at ${viewport.width}×${viewport.height}:\n${failures.join('\n')}`,
  ).toEqual([]);
}

export async function assertNoSvgFocusOutline(
  page: Page,
  stateLabel: string,
): Promise<void> {
  const failures = await page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('svg[data-canvas="site-svg"]');
    if (!svg) return ['Could not find svg[data-canvas="site-svg"]'];

    const prevActive = document.activeElement as HTMLElement | SVGElement | null;
    const targets = Array.from(
      svg.querySelectorAll<SVGElement>('[tabindex], [role="button"], [role="slider"]'),
    );
    const bad: string[] = [];

    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      el.focus({ preventScroll: true });
      const outlineStyle = window.getComputedStyle(el).outlineStyle;
      if (outlineStyle !== 'none') {
        const label =
          el.getAttribute('aria-label') ??
          el.getAttribute('data-photo-rotate-handle') ??
          el.getAttribute('role') ??
          el.tagName;
        bad.push(`${el.tagName} (${label}): outlineStyle=${outlineStyle}`);
      }
    }

    if (prevActive && typeof prevActive.focus === 'function') {
      prevActive.focus({ preventScroll: true });
    } else if (document.activeElement instanceof SVGElement || document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    return bad;
  });

  expect(
    failures,
    `Unexpected SVG focus outline in "${stateLabel}":\n${failures.join('\n')}`,
  ).toEqual([]);
}

export async function assertStableCanvasOnHover(
  page: Page,
  stateLabel: string,
  offPoint: { x: number; y: number },
  onPoint: { x: number; y: number },
): Promise<void> {
  const readMetrics = () =>
    page.evaluate(
      () =>
        new Promise<{ statusHeight: number; viewBox: string | null }>((resolve) => {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const statusBar = document.querySelector<HTMLElement>('.status-bar');
              const svg = document.querySelector<SVGSVGElement>('svg[data-canvas="site-svg"]');
              resolve({
                statusHeight: statusBar?.getBoundingClientRect().height ?? 0,
                viewBox: svg?.getAttribute('viewBox') ?? null,
              });
            }),
          );
        }),
    );

  await page.mouse.move(offPoint.x, offPoint.y);
  const baseline = await readMetrics();

  await page.mouse.move(onPoint.x, onPoint.y);
  const onCanvas = await readMetrics();
  expect(
    Math.abs(onCanvas.statusHeight - baseline.statusHeight),
    `${stateLabel}: .status-bar height shifted on canvas hover (${baseline.statusHeight} -> ${onCanvas.statusHeight})`,
  ).toBeLessThanOrEqual(0.5);
  expect(
    onCanvas.viewBox,
    `${stateLabel}: svg viewBox shifted on canvas hover`,
  ).toBe(baseline.viewBox);

  await page.mouse.move(offPoint.x, offPoint.y);
  const backOff = await readMetrics();
  expect(
    Math.abs(backOff.statusHeight - baseline.statusHeight),
    `${stateLabel}: .status-bar height shifted leaving canvas (${baseline.statusHeight} -> ${backOff.statusHeight})`,
  ).toBeLessThanOrEqual(0.5);
  expect(
    backOff.viewBox,
    `${stateLabel}: svg viewBox shifted leaving canvas`,
  ).toBe(baseline.viewBox);
}
