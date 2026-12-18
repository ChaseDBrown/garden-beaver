import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  clientToWorld,
  computeFitViewBox,
  computeZoomAtCursor,
  panViewBox,
} from './viewport';

describe('viewport coordinate math', () => {
  it('clamps zoom between MIN_ZOOM and MAX_ZOOM', () => {
    expect(clampZoom(0.2)).toBe(MIN_ZOOM);
    expect(clampZoom(10)).toBe(MAX_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
  });

  it('fits site bounds centered inside container aspect ratio with padding', () => {
    const bounds = { minX: 0, minY: 0, maxX: 80, maxY: 110, width: 80, height: 110 };
    const vb = computeFitViewBox(bounds, 1000, 500, 10);
    // Padded height is 110 + 20 = 130; 2:1 aspect => width = 260
    expect(vb.height).toBeCloseTo(130, 5);
    expect(vb.width).toBeCloseTo(260, 5);
    // Center of bounds (40, 55) should match center of viewBox
    expect(vb.x + vb.width / 2).toBeCloseTo(40, 5);
    expect(vb.y + vb.height / 2).toBeCloseTo(55, 5);

    // With a left drawer inset of 380px on a 1000px container, (40, 55) sits at (380 + 620/2) = 690px (fracX = 0.69)
    const vbInset = computeFitViewBox(bounds, 1000, 500, 10, 380);
    const screenFracX = (40 - vbInset.x) / vbInset.width;
    expect(screenFracX).toBeCloseTo(0.69, 4);
    expect(vbInset.y + vbInset.height / 2).toBeCloseTo(55, 5);
  });

  it('keeps the world point under the cursor stationary when zooming', () => {
    const base = { x: -20, y: -10, width: 120, height: 130 };
    const cursorFracX = 0.25;
    const cursorFracY = 0.7;
    const worldBefore = {
      x: base.x + cursorFracX * base.width,
      y: base.y + cursorFracY * base.height,
    };

    const zoomed = computeZoomAtCursor(base, base.width, base.height, 2, cursorFracX, cursorFracY);
    expect(zoomed.zoom).toBe(2);
    expect(zoomed.viewBox.width).toBeCloseTo(60, 5);
    expect(zoomed.viewBox.height).toBeCloseTo(65, 5);

    const worldAfter = {
      x: zoomed.viewBox.x + cursorFracX * zoomed.viewBox.width,
      y: zoomed.viewBox.y + cursorFracY * zoomed.viewBox.height,
    };
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 5);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 5);
  });

  it('pans viewBox inversely to screen drag delta and maps client coordinates to world feet', () => {
    const vb = { x: 0, y: 0, width: 100, height: 50 };
    // Dragging right by 100px on a 1000px-wide container moves viewBox left by 10 ft
    const panned = panViewBox(vb, 100, -50, 1000, 500);
    expect(panned.x).toBeCloseTo(-10, 5);
    expect(panned.y).toBeCloseTo(5, 5);

    const world = clientToWorld(
      600,
      300,
      { left: 100, top: 50, width: 1000, height: 500 },
      vb,
    );
    expect(world.x).toBeCloseTo(50, 5);
    expect(world.y).toBeCloseTo(25, 5);
  });
});
