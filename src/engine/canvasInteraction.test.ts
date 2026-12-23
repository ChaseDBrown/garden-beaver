import { describe, expect, it } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampPointToLot,
  clampZoom,
  clientToWorld,
  computeCanvasBounds,
  computeDragStep,
  computeDragVisuals,
  computeFitViewBox,
  computeSnapSteps,
  computeZoomAtCursor,
  findHoveredEntity,
  panViewBox,
} from './canvasInteraction';

describe('canvasInteraction engine & viewport math', () => {
  it('clamps zoom between MIN_ZOOM and MAX_ZOOM', () => {
    expect(clampZoom(0.2)).toBe(MIN_ZOOM);
    expect(clampZoom(10)).toBe(MAX_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
  });

  it('fits site bounds centered inside container aspect ratio with padding', () => {
    const bounds = { minX: 0, minY: 0, maxX: 80, maxY: 110, width: 80, height: 110 };
    const vb = computeFitViewBox(bounds, 1000, 500, 10);
    expect(vb.height).toBeCloseTo(130, 5);
    expect(vb.width).toBeCloseTo(260, 5);
    expect(vb.x + vb.width / 2).toBeCloseTo(40, 5);
    expect(vb.y + vb.height / 2).toBeCloseTo(55, 5);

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

  it('computes extracted-base bounds from lotBoundary in site-review mode', () => {
    const site = {
      lotWidthFt: 100,
      lotHeightFt: 120,
      lotBoundary: [
        { x: 10, y: 15 },
        { x: 70, y: 15 },
        { x: 70, y: 95 },
        { x: 10, y: 95 },
      ],
    };
    const extracted = computeCanvasBounds(site, 'site-review', 'extracted-base');
    expect(extracted).toEqual({
      minX: 10,
      minY: 15,
      maxX: 70,
      maxY: 95,
      width: 60,
      height: 80,
    });
  });

  it('computes snap steps and clamps points to lot boundaries', () => {
    expect(computeSnapSteps('imperial', 2)).toEqual({
      effectiveSnapStepFt: 2,
      fineSnapStepFt: 0.5,
    });
    const metric = computeSnapSteps('metric', 2);
    expect(metric.effectiveSnapStepFt).toBeGreaterThan(1.5);
    expect(metric.fineSnapStepFt).toBeLessThan(metric.effectiveSnapStepFt);

    expect(clampPointToLot(INITIAL_SITE_BASE, { x: -10, y: 999 })).toEqual({
      x: 0,
      y: INITIAL_SITE_BASE.lotHeightFt,
    });
  });

  it('computes drag steps for pan, vertex, placement, and label drags', () => {
    const panDrag = { type: 'pan' as const, lastClientX: 100, lastClientY: 100 };
    const panResult = computeDragStep({
      activeDrag: panDrag,
      rawWorld: { x: 0, y: 0 },
      clientX: 120,
      clientY: 90,
      site: INITIAL_SITE_BASE,
      snapToGrid: true,
      effectiveSnapStepFt: 1,
      fineSnapStepFt: 0.5,
    });
    expect(panResult.panDelta).toEqual({ dx: 20, dy: -10 });
    expect(panDrag.lastClientX).toBe(120);

    const bedDrag = {
      type: 'bed-vertex' as const,
      bedId: 'bed-1',
      index: 0,
      startClientX: 10,
      startClientY: 10,
      moved: false,
    };
    const bedResult = computeDragStep({
      activeDrag: bedDrag,
      rawWorld: { x: 12.34, y: 14.62 },
      clientX: 25,
      clientY: 25,
      site: INITIAL_SITE_BASE,
      snapToGrid: true,
      effectiveSnapStepFt: 1,
      fineSnapStepFt: 0.5,
    });
    expect(bedDrag.moved).toBe(true);
    expect(bedResult.action).toEqual({
      type: 'MOVE_BED_VERTEX',
      bedId: 'bed-1',
      index: 0,
      point: { x: 12.5, y: 14.5 },
    });
  });

  it('computes render-ready dragVisuals without exposing internal drag state', () => {
    const bed = INITIAL_SCENARIOS[0]!.gardenBeds[0]!;
    const visuals = computeDragVisuals(
      {
        type: 'bed-vertex',
        bedId: bed.id,
        index: 2,
        startClientX: 0,
        startClientY: 0,
        moved: true,
      },
      false,
      bed,
      null,
    );
    expect(visuals.isDragging).toBe(true);
    expect(visuals.isPanning).toBe(false);
    expect(visuals.bedDraggingHandle).toEqual({ kind: 'bed-vertex', index: 2 });
  });

  it('finds hovered entities in priority order', () => {
    const scenario = INITIAL_SCENARIOS[0]!;
    const bed = scenario.gardenBeds[0]!;
    const insideBed = {
      x: bed.vertices.reduce((s, p) => s + p.x, 0) / bed.vertices.length,
      y: bed.vertices.reduce((s, p) => s + p.y, 0) / bed.vertices.length,
    };
    const hovered = findHoveredEntity({
      pt: insideBed,
      activeTab: 'sun-beds',
      activeScenario: scenario,
      site: INITIAL_SITE_BASE,
      speciesMap: new Map(),
      canopyViewMode: 'mature',
      surveyComparisonMode: 'overlay',
      renderSlopeZones: true,
    });
    expect(hovered?.kind).toBe('bed');
  });
});
