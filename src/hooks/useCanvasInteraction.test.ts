import React from 'react';
import { act, render, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STARTER_PLANT_CATALOG } from '../data/plantCatalog';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type { ProjectAction } from '../state/projectModel';
import { createCursorStore } from '../utils/cursorStore';
import { useCanvasInteraction, type UseCanvasInteractionParams } from './useCanvasInteraction';

function makePointerEvent(
  overrides: Partial<React.PointerEvent<SVGSVGElement>> = {},
): React.PointerEvent<SVGSVGElement> {
  return {
    clientX: 600,
    clientY: 410,
    button: 0,
    shiftKey: false,
    pointerId: 1,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    currentTarget: {
      setPointerCapture: vi.fn(),
      releasePointerCapture: vi.fn(),
    } as unknown as SVGSVGElement,
    ...overrides,
  } as React.PointerEvent<SVGSVGElement>;
}

function makeBaseParams(
  overrides: Partial<UseCanvasInteractionParams> = {},
): UseCanvasInteractionParams {
  const speciesMap = new Map(STARTER_PLANT_CATALOG.map((s) => [s.id, s]));
  return {
    site: INITIAL_SITE_BASE,
    activeScenario: INITIAL_SCENARIOS[0]!,
    activeTab: 'sun-beds',
    units: 'imperial',
    snapToGrid: true,
    gridStepFt: 1,
    canvasTool: 'select',
    dispatch: vi.fn(),
    surveyComparisonMode: 'overlay',
    renderSlopeZones: true,
    selectedBed: INITIAL_SCENARIOS[0]!.gardenBeds[0] ?? null,
    selectedSlopeZone: null,
    draftPoints: [],
    placingPhotoId: null,
    armedSpecies: null,
    speciesMap,
    canopyViewMode: 'mature',
    brushRadiusFt: 6,
    brushHours: 6,
    onSelectBed: vi.fn(),
    onSelectVertex: vi.fn(),
    ...overrides,
  };
}

describe('useCanvasInteraction', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('paints Sun Map brush strokes on pointerdown/move and stops on pointerup', () => {
    const dispatch = vi.fn<(action: ProjectAction) => void>();
    const params = makeBaseParams({
      activeTab: 'sun-beds',
      canvasTool: 'sun-brush',
      brushRadiusFt: 6,
      brushHours: 8,
      dispatch,
    });

    const { result } = renderHook(() => useCanvasInteraction(params));

    act(() => {
      result.current.handlers.onPointerDown(makePointerEvent({ clientX: 600, clientY: 410 }));
    });

    expect(result.current.dragVisuals.isPaintingBrush).toBe(true);
    expect(result.current.hoverState.brushCursorWorld).not.toBeNull();
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]![0].type).toBe('ADD_SUN_OVERRIDE_STROKE');

    // Move far enough to emit another stroke
    act(() => {
      result.current.handlers.onPointerMove(makePointerEvent({ clientX: 800, clientY: 410 }));
    });
    expect(dispatch).toHaveBeenCalledTimes(2);

    act(() => {
      result.current.handlers.onPointerUp(makePointerEvent({ clientX: 800, clientY: 410 }));
    });
    expect(result.current.dragVisuals.isPaintingBrush).toBe(false);
  });

  it('supports bed-vertex click-to-toggle-smooth vs drag-to-move', () => {
    const dispatch = vi.fn<(action: ProjectAction) => void>();
    const onSelectVertex = vi.fn();
    const bed = INITIAL_SCENARIOS[0]!.gardenBeds[0]!;
    const params = makeBaseParams({
      dispatch,
      onSelectVertex,
      selectedBed: bed,
    });

    const { result } = renderHook(() => useCanvasInteraction(params));

    // Click without moving > 2px -> toggles smooth
    act(() => {
      result.current.handlers.onStartBedVertexDrag(
        bed.id,
        1,
        makePointerEvent({ clientX: 300, clientY: 300 }),
      );
    });
    expect(result.current.dragVisuals.bedDraggingHandle).toEqual({
      kind: 'bed-vertex',
      index: 1,
    });

    act(() => {
      result.current.handlers.onPointerUp(makePointerEvent({ clientX: 301, clientY: 300 }));
    });
    expect(onSelectVertex).toHaveBeenCalledWith(1);
    expect(dispatch).toHaveBeenCalledWith({
      type: 'TOGGLE_BED_VERTEX_SMOOTH',
      bedId: bed.id,
      index: 1,
    });

    dispatch.mockClear();

    // Drag > 2px -> moves vertex and does NOT toggle smooth
    act(() => {
      result.current.handlers.onStartBedVertexDrag(
        bed.id,
        0,
        makePointerEvent({ clientX: 300, clientY: 300 }),
      );
    });
    act(() => {
      result.current.handlers.onPointerMove(makePointerEvent({ clientX: 400, clientY: 350 }));
    });
    act(() => {
      result.current.handlers.onPointerUp(makePointerEvent({ clientX: 400, clientY: 350 }));
    });

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'MOVE_BED_VERTEX',
        bedId: bed.id,
        index: 0,
      }),
    );
    expect(
      dispatch.mock.calls.some(([a]) => a.type === 'TOGGLE_BED_VERTEX_SMOOTH'),
    ).toBe(false);
  });

  it('pans and zooms viewport and fits on fitViewTrigger change', () => {
    const params = makeBaseParams({ canvasTool: 'pan', fitViewTrigger: 0 });
    let latest: ReturnType<typeof useCanvasInteraction> | null = null;
    function Harness({ props }: { props: UseCanvasInteractionParams }) {
      const interaction = useCanvasInteraction(props);
      latest = interaction;
      return React.createElement('svg', {
        ref: interaction.viewport.svgRef,
        'data-testid': 'test-svg',
      });
    }

    const { getByTestId, rerender } = render(React.createElement(Harness, { props: params }));
    const svg = getByTestId('test-svg');
    const initialViewBox = latest!.viewport.viewBox;

    const wheelEvent = new WheelEvent('wheel', {
      deltaY: -100,
      clientX: 600,
      clientY: 410,
      cancelable: true,
    });
    act(() => {
      svg.dispatchEvent(wheelEvent);
    });
    expect(wheelEvent.defaultPrevented).toBe(true);
    expect(latest!.viewport.zoom).toBeGreaterThan(1);
    expect(latest!.viewport.viewBox.width).toBeLessThan(initialViewBox.width);

    const zoomedViewBox = latest!.viewport.viewBox;

    act(() => {
      latest!.handlers.onPointerDown(makePointerEvent({ clientX: 500, clientY: 400 }));
    });
    expect(latest!.dragVisuals.isPanning).toBe(true);
    expect(latest!.cursor.svgClassName).toContain('panning');

    act(() => {
      latest!.handlers.onPointerMove(makePointerEvent({ clientX: 600, clientY: 400 }));
      latest!.handlers.onPointerUp(makePointerEvent({ clientX: 600, clientY: 400 }));
    });
    expect(latest!.dragVisuals.isPanning).toBe(false);
    expect(latest!.viewport.viewBox.x).toBeLessThan(zoomedViewBox.x);

    // Incrementing fitViewTrigger resets zoom & viewBox
    rerender(React.createElement(Harness, { props: { ...params, fitViewTrigger: 1 } }));
    expect(latest!.viewport.zoom).toBe(1);
    expect(latest!.viewport.viewBox).toEqual(initialViewBox);
  });

  it('handles Escape cancellation for active drag, draft tools, placingPhotoId, and armedSpecies', () => {
    const dispatch = vi.fn<(action: ProjectAction) => void>();
    const onCancelPlacePhoto = vi.fn();
    const onDisarmSpecies = vi.fn();

    const { result, rerender } = renderHook(
      (props: UseCanvasInteractionParams) => useCanvasInteraction(props),
      {
        initialProps: makeBaseParams({
          dispatch,
          canvasTool: 'draw-bed',
          placingPhotoId: 'photo-1',
          onCancelPlacePhoto,
          onDisarmSpecies,
        }),
      },
    );

    // Start a pan drag, then press Escape -> cancels drag and placingPhotoId
    act(() => {
      result.current.handlers.onPointerDown(
        makePointerEvent({ button: 1, clientX: 100, clientY: 100 }),
      );
    });
    expect(result.current.dragVisuals.isDragging).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.dragVisuals.isDragging).toBe(false);
    expect(onCancelPlacePhoto).toHaveBeenCalledTimes(1);

    // Without placingPhotoId, Escape cancels draft
    rerender(
      makeBaseParams({
        dispatch,
        canvasTool: 'draw-bed',
        placingPhotoId: null,
        onCancelPlacePhoto,
        onDisarmSpecies,
      }),
    );
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(dispatch).toHaveBeenCalledWith({ type: 'CANCEL_DRAFT' });

    // With select tool and armedSpecies, Escape disarms species
    rerender(
      makeBaseParams({
        dispatch,
        canvasTool: 'select',
        armedSpecies: STARTER_PLANT_CATALOG[0]!,
        onDisarmSpecies,
      }),
    );
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onDisarmSpecies).toHaveBeenCalledTimes(1);
  });

  it('tracks polygon draw hoverWorld, Coordinate Grid snap, and cursorStore', () => {
    const cursorStore = createCursorStore();
    const dispatch = vi.fn<(action: ProjectAction) => void>();

    const { result } = renderHook(() =>
      useCanvasInteraction(
        makeBaseParams({
          activeTab: 'sun-beds',
          canvasTool: 'draw-bed',
          snapToGrid: true,
          gridStepFt: 5,
          cursorStore,
          dispatch,
        }),
      ),
    );

    act(() => {
      result.current.handlers.onPointerMove(makePointerEvent({ clientX: 612, clientY: 418 }));
    });

    const snapped = result.current.hoverState.hoverWorld;
    expect(snapped).not.toBeNull();
    expect(snapped!.x % 5).toBe(0);
    expect(snapped!.y % 5).toBe(0);
    expect(cursorStore.getSnapshot()).toEqual(snapped);

    act(() => {
      result.current.handlers.onPointerDown(makePointerEvent({ clientX: 612, clientY: 418 }));
    });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'ADD_DRAFT_POINT',
      point: snapped,
    });

    act(() => {
      result.current.handlers.onPointerLeave();
    });
    expect(result.current.hoverState.hoverWorld).toBeNull();
    expect(cursorStore.getSnapshot()).toBeNull();
  });

  it('performs two-finger pinch-to-zoom centered on midpoint regardless of canvasTool', () => {
    const dispatch = vi.fn<(action: ProjectAction) => void>();
    const params = makeBaseParams({
      activeTab: 'sun-beds',
      canvasTool: 'draw-bed',
      dispatch,
    });

    const { result } = renderHook(() => useCanvasInteraction(params));
    const initialViewBox = result.current.viewport.viewBox;

    // First finger down at (500, 410), second finger down at (700, 410) -> midpoint (600, 410), dist 200
    act(() => {
      result.current.handlers.onPointerDown(
        makePointerEvent({ pointerType: 'touch', pointerId: 1, clientX: 500, clientY: 410 }),
      );
      result.current.handlers.onPointerDown(
        makePointerEvent({ pointerType: 'touch', pointerId: 2, clientX: 700, clientY: 410 }),
      );
    });

    const midWorldBefore = result.current.viewport.clientToWorldPoint(600, 410);

    // Spread fingers to (400, 410) and (800, 410) -> dist 400 (2x zoom), midpoint still (600, 410)
    act(() => {
      result.current.handlers.onPointerMove(
        makePointerEvent({ pointerType: 'touch', pointerId: 1, clientX: 400, clientY: 410 }),
      );
      result.current.handlers.onPointerMove(
        makePointerEvent({ pointerType: 'touch', pointerId: 2, clientX: 800, clientY: 410 }),
      );
    });

    expect(result.current.viewport.zoom).toBeCloseTo(2, 1);
    expect(result.current.viewport.viewBox.width).toBeCloseTo(initialViewBox.width / 2, 1);

    // Pinch midpoint in world coordinates stays anchored
    const midWorldAfter = result.current.viewport.clientToWorldPoint(600, 410);
    expect(midWorldAfter.x).toBeCloseTo(midWorldBefore.x, 1);
    expect(midWorldAfter.y).toBeCloseTo(midWorldBefore.y, 1);

    act(() => {
      result.current.handlers.onPointerUp(
        makePointerEvent({ pointerType: 'touch', pointerId: 1, clientX: 400, clientY: 410 }),
      );
      result.current.handlers.onPointerUp(
        makePointerEvent({ pointerType: 'touch', pointerId: 2, clientX: 800, clientY: 410 }),
      );
    });
  });

  it('performs two-finger pan when both touch pointers move together', () => {
    const params = makeBaseParams({ canvasTool: 'select' });
    const { result } = renderHook(() => useCanvasInteraction(params));
    const initialViewBox = result.current.viewport.viewBox;

    act(() => {
      result.current.handlers.onPointerDown(
        makePointerEvent({ pointerType: 'touch', pointerId: 10, clientX: 500, clientY: 400 }),
      );
      result.current.handlers.onPointerDown(
        makePointerEvent({ pointerType: 'touch', pointerId: 11, clientX: 600, clientY: 400 }),
      );
    });

    // Move both fingers right by 120px and down by 80px (distance stays 100px -> no zoom, pure pan)
    act(() => {
      result.current.handlers.onPointerMove(
        makePointerEvent({ pointerType: 'touch', pointerId: 10, clientX: 620, clientY: 480 }),
      );
      result.current.handlers.onPointerMove(
        makePointerEvent({ pointerType: 'touch', pointerId: 11, clientX: 720, clientY: 480 }),
      );
    });

    expect(result.current.viewport.zoom).toBeCloseTo(1, 3);
    expect(result.current.viewport.viewBox.x).toBeLessThan(initialViewBox.x);
    expect(result.current.viewport.viewBox.y).toBeLessThan(initialViewBox.y);
  });

  it('omits 380px leftInsetPx on narrow mobile containers in site-review mode', () => {
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    rectSpy.mockReturnValue({
      left: 0,
      top: 0,
      width: 390,
      height: 700,
      right: 390,
      bottom: 700,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);

    let narrowResult: ReturnType<typeof useCanvasInteraction> | null = null;
    function NarrowProbe() {
      const res = useCanvasInteraction(makeBaseParams({ activeTab: 'site-review' }));
      narrowResult = res;
      return React.createElement('div', { ref: res.viewport.containerRef });
    }

    render(React.createElement(NarrowProbe));
    const narrowViewBox = narrowResult!.viewport.viewBox;

    // On mobile (390px <= 768px), leftInsetPx is 0, so property center aligns with viewBox center
    const narrowCenterX = narrowViewBox.x + narrowViewBox.width / 2;
    const siteCenterX = INITIAL_SITE_BASE.lotWidthFt / 2;
    expect(narrowCenterX).toBeCloseTo(siteCenterX, 1);

    rectSpy.mockReturnValue({
      left: 0,
      top: 0,
      width: 1200,
      height: 820,
      right: 1200,
      bottom: 820,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);

    let wideResult: ReturnType<typeof useCanvasInteraction> | null = null;
    function WideProbe() {
      const res = useCanvasInteraction(makeBaseParams({ activeTab: 'site-review' }));
      wideResult = res;
      return React.createElement('div', { ref: res.viewport.containerRef });
    }

    render(React.createElement(WideProbe));
    const wideViewBox = wideResult!.viewport.viewBox;

    // On desktop (1200px > 768px), leftInsetPx is 380, shifting viewBox left so property sits right of drawer
    const wideCenterX = wideViewBox.x + wideViewBox.width / 2;
    expect(wideCenterX).toBeLessThan(siteCenterX - 5);
  });
});
