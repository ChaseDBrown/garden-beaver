import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { distance, snapPoint } from '../engine/geometry';
import {
  clampPointToLot,
  clientToWorld,
  computeCanvasBounds,
  computeDragStep,
  computeDragVisuals,
  computeFitViewBox,
  computeSnapSteps,
  computeSvgClasses,
  computeZoomAtCursor,
  createSunOverrideStroke,
  findHoveredEntity,
  isDraftCancelableTool,
  isPolygonDrawingTool,
  panViewBox,
  type CanvasDragVisuals,
  type CanvasHoverState,
  type DragState,
  type HoveredEntity,
  type HoveredPlacementTooltip,
  type ViewBox,
  type ViewportRect,
} from '../engine/canvasInteraction';
import type { CanopyViewMode } from '../components/canvas/PlacementsLayer';
import type { SurveyComparisonMode } from '../components/overlays/SiteReviewDrawer';
import type { ProjectDispatch } from '../state/projectModel';
import type {
  CanvasTool,
  DesignScenario,
  GardenBed,
  PlantSpecies,
  Point,
  SelectedSiteItem,
  SiteBase,
  SlopeZone,
  UnitSystem,
  WorkflowTab,
} from '../types/domain';
import type { CursorStore } from '../utils/cursorStore';

export interface UseCanvasInteractionParams {
  site: SiteBase;
  activeScenario: DesignScenario;
  activeTab: WorkflowTab;
  units: UnitSystem;
  snapToGrid: boolean;
  gridStepFt: number;
  canvasTool: CanvasTool;
  dispatch: ProjectDispatch;
  surveyComparisonMode?: SurveyComparisonMode;
  renderSlopeZones: boolean;
  selectedBed: GardenBed | null;
  selectedSlopeZone: SlopeZone | null;
  draftPoints: readonly Point[];
  placingPhotoId?: string | null;
  armedSpecies?: PlantSpecies | null;
  speciesMap: ReadonlyMap<string, PlantSpecies>;
  canopyViewMode: CanopyViewMode;
  brushRadiusFt: number;
  brushHours: number;
  fitViewTrigger?: number;
  cursorStore?: CursorStore;
  onCursorMove?: (pt: Point | null) => void;
  onDragStateChange?: (dragging: boolean) => void;
  onSelectPhoto?: (photoId: string | null) => void;
  onPlacePhotoAt?: (photoId: string, pt: Point) => void;
  onCancelPlacePhoto?: () => void;
  onSelectSiteItem?: (item: SelectedSiteItem | null) => void;
  onSelectBed: (bedId: string | null) => void;
  onSelectVertex: (index: number | null) => void;
  onSelectPlacement?: (placementId: string | null) => void;
  onPlaceArmedPlant?: (pt: Point) => void;
  onDisarmSpecies?: () => void;
}

export interface CanvasViewportState {
  containerRef: React.RefObject<HTMLDivElement | null>;
  svgRef: React.RefObject<SVGSVGElement | null>;
  containerSize: { width: number; height: number };
  viewBox: ViewBox;
  zoom: number;
  worldUnitsPerPixel: number;
  fitToView: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomByFactor: (factor: number, clientPoint?: Point) => void;
  panByPixels: (deltaX: number, deltaY: number) => void;
  clientToWorldPoint: (clientX: number, clientY: number) => Point;
}

export interface CanvasInteractionHandlers {
  onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerUp: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerCancel: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerLeave: () => void;
  onStartPlacementDrag: (placementId: string, e: React.PointerEvent<SVGGElement>) => void;
  onHoverPlacement: (placementId: string | null, clientX: number, clientY: number) => void;
  onPinPointerDown: (photoId: string, e: React.PointerEvent<SVGGElement>) => void;
  onRotatePhotoPointerDown: (photoId: string, e: React.PointerEvent<SVGElement>) => void;
  onStartBedVertexDrag: (bedId: string, index: number, e: React.PointerEvent) => void;
  onStartCutoutDrag: (
    bedId: string,
    cutoutIndex: number,
    vertexIndex: number,
    e: React.PointerEvent,
  ) => void;
  onStartObstacleVertexDrag: (obstacleId: string, index: number, e: React.PointerEvent) => void;
  onStartSlopeZoneVertexDrag: (zoneId: string, index: number, e: React.PointerEvent) => void;
  onStartExistingFeatureDrag: (featureId: string, e: React.PointerEvent) => void;
  onStartObstacleLabelDrag: (obstacleId: string, e: React.PointerEvent<SVGElement>) => void;
  onStartExistingFeatureLabelDrag: (featureId: string, e: React.PointerEvent<SVGElement>) => void;
  onStartLotVertexDrag: (index: number, e: React.PointerEvent) => void;
  onStartCalibrationDrag: (which: 'p1' | 'p2', e: React.PointerEvent) => void;
}

export interface CanvasCursorState {
  svgClassName: string;
  svgStyle: React.CSSProperties | undefined;
}

export interface CanvasInteractionResult {
  viewport: CanvasViewportState;
  handlers: CanvasInteractionHandlers;
  cursor: CanvasCursorState;
  hoverState: CanvasHoverState;
  dragVisuals: CanvasDragVisuals;
}

export function useCanvasInteraction(
  params: UseCanvasInteractionParams,
): CanvasInteractionResult {
  const {
    site,
    activeScenario,
    activeTab,
    units,
    snapToGrid,
    gridStepFt,
    canvasTool,
    dispatch,
    surveyComparisonMode = 'overlay',
    renderSlopeZones,
    selectedBed,
    selectedSlopeZone,
    draftPoints,
    placingPhotoId = null,
    armedSpecies = null,
    speciesMap,
    canopyViewMode,
    brushRadiusFt,
    brushHours,
    fitViewTrigger = 0,
    cursorStore,
    onCursorMove,
    onDragStateChange,
    onSelectPhoto,
    onPlacePhotoAt,
    onCancelPlacePhoto,
    onSelectSiteItem,
    onSelectBed,
    onSelectVertex,
    onSelectPlacement,
    onPlaceArmedPlant,
    onDisarmSpecies,
  } = params;

  // --- Viewport state & refs ---
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 820,
  });

  const leftInsetPx = activeTab === 'site-review' && containerSize.width > 768 ? 380 : 0;
  const bounds = useMemo(
    () => computeCanvasBounds(site, activeTab, surveyComparisonMode),
    [activeTab, site, surveyComparisonMode],
  );

  const baseViewBox = useMemo(
    () =>
      computeFitViewBox(
        bounds,
        containerSize.width,
        containerSize.height,
        undefined,
        leftInsetPx,
      ),
    [bounds, containerSize.width, containerSize.height, leftInsetPx],
  );

  const [zoom, setZoom] = useState<number>(1);
  const [viewBox, setViewBox] = useState<ViewBox>(baseViewBox);
  const viewBoxRef = useRef<ViewBox>(baseViewBox);
  const hasInteractedRef = useRef(false);
  const rectRef = useRef<ViewportRect | null>(null);

  const setViewBoxSynced = useCallback((updater: ViewBox | ((prev: ViewBox) => ViewBox)) => {
    setViewBox((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      viewBoxRef.current = next;
      return next;
    });
  }, []);

  const refreshRect = useCallback(() => {
    const el = containerRef.current;
    if (!el) {
      rectRef.current = null;
      return;
    }
    const rect = el.getBoundingClientRect();
    rectRef.current = rect.width > 0 && rect.height > 0 ? rect : null;
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        rectRef.current = rect;
        setContainerSize((prev) =>
          prev.width === rect.width && prev.height === rect.height
            ? prev
            : { width: rect.width, height: rect.height },
        );
      } else {
        rectRef.current = null;
      }
    };

    const invalidateRect = () => {
      rectRef.current = null;
    };

    updateSize();
    window.addEventListener('scroll', invalidateRect, { capture: true, passive: true });
    window.addEventListener('resize', updateSize);
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        window.removeEventListener('scroll', invalidateRect, { capture: true });
        window.removeEventListener('resize', updateSize);
      };
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', invalidateRect, { capture: true });
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  useEffect(() => {
    if (!hasInteractedRef.current) {
      setViewBoxSynced(baseViewBox);
      setZoom(1);
    }
  }, [baseViewBox, setViewBoxSynced]);

  const getRect = useCallback((): ViewportRect => {
    const cached = rectRef.current;
    if (cached && cached.width > 0 && cached.height > 0) {
      return cached;
    }
    const el = containerRef.current;
    if (!el) {
      return { left: 0, top: 0, width: containerSize.width, height: containerSize.height };
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { left: 0, top: 0, width: containerSize.width, height: containerSize.height };
    }
    rectRef.current = rect;
    return rect;
  }, [containerSize.height, containerSize.width]);

  const fitToView = useCallback(() => {
    hasInteractedRef.current = false;
    setZoom(1);
    setViewBoxSynced(baseViewBox);
  }, [baseViewBox, setViewBoxSynced]);

  const lastFitTriggerRef = useRef(fitViewTrigger);
  useEffect(() => {
    if (fitViewTrigger !== lastFitTriggerRef.current) {
      lastFitTriggerRef.current = fitViewTrigger;
      fitToView();
    }
  }, [fitToView, fitViewTrigger]);

  const zoomByFactor = useCallback(
    (factor: number, clientPoint?: Point) => {
      hasInteractedRef.current = true;
      const rect = getRect();
      const fracX = clientPoint
        ? Math.max(0, Math.min(1, (clientPoint.x - rect.left) / rect.width))
        : 0.5;
      const fracY = clientPoint
        ? Math.max(0, Math.min(1, (clientPoint.y - rect.top) / rect.height))
        : 0.5;

      setViewBoxSynced((prev) => {
        const currentZoom = baseViewBox.width / prev.width;
        const result = computeZoomAtCursor(
          prev,
          baseViewBox.width,
          baseViewBox.height,
          currentZoom * factor,
          fracX,
          fracY,
        );
        setZoom(result.zoom);
        return result.viewBox;
      });
    },
    [baseViewBox.height, baseViewBox.width, getRect, setViewBoxSynced],
  );

  const panByPixels = useCallback(
    (deltaX: number, deltaY: number) => {
      hasInteractedRef.current = true;
      const rect = getRect();
      setViewBoxSynced((prev) => panViewBox(prev, deltaX, deltaY, rect.width, rect.height));
    },
    [getRect, setViewBoxSynced],
  );

  const clientToWorldPoint = useCallback(
    (clientX: number, clientY: number): Point => {
      return clientToWorld(clientX, clientY, getRect(), viewBoxRef.current);
    },
    [getRect],
  );

  const zoomIn = useCallback(() => zoomByFactor(1.2), [zoomByFactor]);
  const zoomOut = useCallback(() => zoomByFactor(1 / 1.2), [zoomByFactor]);

  // --- Drag, brush, hover, snap state ---
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pendingDragClientRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const dragRafIdRef = useRef<number | null>(null);
  const lastDragDispatchKeyRef = useRef<string | null>(null);
  const wasDraggingRef = useRef(false);

  const [hoverWorld, setHoverWorld] = useState<Point | null>(null);
  const [isPaintingBrush, setIsPaintingBrush] = useState(false);
  const isPaintingBrushRef = useRef(false);
  const [brushCursorWorld, setBrushCursorWorld] = useState<Point | null>(null);
  const [hoveredEntityState, setHoveredEntityState] = useState<HoveredEntity>(null);
  const [hoveredPlacement, setHoveredPlacement] =
    useState<HoveredPlacementTooltip | null>(null);
  const lastBrushPtRef = useRef<Point | null>(null);
  const lastCursorRef = useRef<Point | null>(null);
  const activeTouchPointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(
    new Map(),
  );
  const pinchStateRef = useRef<{ lastDist: number; lastMidX: number; lastMidY: number } | null>(
    null,
  );

  const { effectiveSnapStepFt, fineSnapStepFt } = useMemo(
    () => computeSnapSteps(units, gridStepFt),
    [gridStepFt, units],
  );
  const isDrawingPolygon = isPolygonDrawingTool(activeTab, canvasTool);

  const latestRef = useRef({
    params,
    effectiveSnapStepFt,
    fineSnapStepFt,
    isDrawingPolygon,
    clientToWorldPoint,
    panByPixels,
  });
  latestRef.current = {
    params,
    effectiveSnapStepFt,
    fineSnapStepFt,
    isDrawingPolygon,
    clientToWorldPoint,
    panByPixels,
  };

  const isDragging = drag !== null;
  useEffect(() => {
    if (wasDraggingRef.current !== isDragging) {
      wasDraggingRef.current = isDragging;
      onDragStateChange?.(isDragging);
    }
  }, [isDragging, onDragStateChange]);

  const cancelPendingDragRaf = useCallback(() => {
    if (dragRafIdRef.current !== null) {
      window.cancelAnimationFrame(dragRafIdRef.current);
      dragRafIdRef.current = null;
    }
    pendingDragClientRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingDragRaf();
      if (wasDraggingRef.current) {
        wasDraggingRef.current = false;
        onDragStateChange?.(false);
      }
    };
  }, [cancelPendingDragRaf, onDragStateChange]);

  const emitCursor = useCallback(
    (pt: Point | null) => {
      const prev = lastCursorRef.current;
      if (prev === null && pt === null) return;
      if (prev !== null && pt !== null && prev.x === pt.x && prev.y === pt.y) return;
      lastCursorRef.current = pt;
      cursorStore?.set(pt);
      onCursorMove?.(pt);
    },
    [cursorStore, onCursorMove],
  );

  const flushPendingDrag = useCallback(() => {
    dragRafIdRef.current = null;
    const pending = pendingDragClientRef.current;
    pendingDragClientRef.current = null;
    const activeDrag = dragRef.current;
    if (!pending || !activeDrag) return;
    const { clientX, clientY } = pending;
    const cur = latestRef.current;

    const rawWorld =
      activeDrag.type === 'pan'
        ? { x: 0, y: 0 }
        : cur.clientToWorldPoint(clientX, clientY);

    const step = computeDragStep({
      activeDrag,
      rawWorld,
      clientX,
      clientY,
      site: cur.params.site,
      snapToGrid: cur.params.snapToGrid,
      effectiveSnapStepFt: cur.effectiveSnapStepFt,
      fineSnapStepFt: cur.fineSnapStepFt,
    });

    if (step.panDelta) {
      cur.panByPixels(step.panDelta.dx, step.panDelta.dy);
      return;
    }

    if (step.action) {
      if (step.dispatchKey !== undefined) {
        if (lastDragDispatchKeyRef.current === step.dispatchKey) return;
        lastDragDispatchKeyRef.current = step.dispatchKey;
      }
      cur.params.dispatch(step.action);
    }
  }, []);

  const beginDrag = useCallback(
    (nextDrag: DragState, pointerId?: number) => {
      cancelPendingDragRaf();
      refreshRect();
      if (pointerId !== undefined) {
        svgRef.current?.setPointerCapture?.(pointerId);
      }
      lastDragDispatchKeyRef.current = null;
      dragRef.current = nextDrag;
      setDrag(nextDrag);
      setHoveredEntityState(null);
      setHoveredPlacement(null);
    },
    [cancelPendingDragRaf, refreshRect],
  );

  const scheduleDragMove = useCallback(
    (clientX: number, clientY: number) => {
      pendingDragClientRef.current = { clientX, clientY };
      if (dragRafIdRef.current === null) {
        dragRafIdRef.current = window.requestAnimationFrame(flushPendingDrag);
      }
    },
    [flushPendingDrag],
  );

  const finishDrag = useCallback((): DragState | null => {
    const activeDrag = dragRef.current;
    if (!activeDrag) return null;
    if (dragRafIdRef.current !== null) {
      window.cancelAnimationFrame(dragRafIdRef.current);
      dragRafIdRef.current = null;
    }
    flushPendingDrag();
    dragRef.current = null;
    lastDragDispatchKeyRef.current = null;
    setDrag(null);
    return activeDrag;
  }, [flushPendingDrag]);

  const cancelDrag = useCallback(() => {
    cancelPendingDragRaf();
    dragRef.current = null;
    lastDragDispatchKeyRef.current = null;
    setDrag(null);
  }, [cancelPendingDragRaf]);

  const cancelBrush = useCallback(() => {
    isPaintingBrushRef.current = false;
    setIsPaintingBrush(false);
    lastBrushPtRef.current = null;
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelDrag();
        cancelBrush();
        if (placingPhotoId && onCancelPlacePhoto) {
          onCancelPlacePhoto();
        } else if (isDraftCancelableTool(canvasTool)) {
          dispatch({ type: 'CANCEL_DRAFT' });
        } else if (armedSpecies && onDisarmSpecies) {
          onDisarmSpecies();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    armedSpecies,
    cancelBrush,
    cancelDrag,
    canvasTool,
    dispatch,
    onCancelPlacePhoto,
    onDisarmSpecies,
    placingPhotoId,
  ]);

  // --- SVG Event Handlers ---
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomByFactor(factor, { x: e.clientX, y: e.clientY });
    };
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      svg.removeEventListener('wheel', handleWheel);
    };
  }, [zoomByFactor]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      refreshRect();
      if (e.pointerType === 'touch') {
        activeTouchPointersRef.current.set(e.pointerId, {
          clientX: e.clientX,
          clientY: e.clientY,
        });
        if (activeTouchPointersRef.current.size >= 2) {
          e.preventDefault();
          cancelDrag();
          cancelBrush();
          if (activeTouchPointersRef.current.size === 2) {
            const pts = Array.from(activeTouchPointersRef.current.values());
            const p1 = pts[0]!;
            const p2 = pts[1]!;
            pinchStateRef.current = {
              lastDist: Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY),
              lastMidX: (p1.clientX + p2.clientX) / 2,
              lastMidY: (p1.clientY + p2.clientY) / 2,
            };
          }
          return;
        }
      }

      const wantsPan = canvasTool === 'pan' || e.button === 1 || e.shiftKey;
      if (wantsPan) {
        e.preventDefault();
        beginDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY }, e.pointerId);
        return;
      }

      if (activeTab === 'sun-beds' && canvasTool === 'sun-brush' && e.button === 0) {
        e.preventDefault();
        svgRef.current?.setPointerCapture?.(e.pointerId);
        const rawWorld = clientToWorldPoint(e.clientX, e.clientY);
        const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
        isPaintingBrushRef.current = true;
        setIsPaintingBrush(true);
        setHoveredEntityState(null);
        lastBrushPtRef.current = snapped;
        setBrushCursorWorld(snapped);
        dispatch({
          type: 'ADD_SUN_OVERRIDE_STROKE',
          stroke: createSunOverrideStroke(snapped, brushRadiusFt, brushHours),
        });
        return;
      }

      if (isDrawingPolygon) {
        const rawWorld = clientToWorldPoint(e.clientX, e.clientY);
        const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
        if (draftPoints.length >= 3 && distance(snapped, draftPoints[0]!) < 2.2) {
          dispatch({ type: 'FINISH_DRAFT' });
        } else {
          dispatch({ type: 'ADD_DRAFT_POINT', point: snapped });
        }
        return;
      }

      if (activeTab === 'site-review' && placingPhotoId && e.button === 0 && !wantsPan) {
        e.preventDefault();
        const rawWorld = clientToWorldPoint(e.clientX, e.clientY);
        const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
        onPlacePhotoAt?.(placingPhotoId, clampPointToLot(site, snapped));
        return;
      }

      if (activeTab === 'site-review' && canvasTool === 'add-existing') {
        const rawWorld = clientToWorldPoint(e.clientX, e.clientY);
        const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
        dispatch({ type: 'ADD_EXISTING_FEATURE_AT', point: clampPointToLot(site, snapped) });
        return;
      }

      if (activeTab === 'sun-beds' && canvasTool === 'select') {
        onSelectBed(null);
        onSelectVertex(null);
        if (e.pointerType === 'touch') {
          e.preventDefault();
          beginDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY }, e.pointerId);
        }
        return;
      }

      if (activeTab === 'planting' && e.button === 0) {
        if (armedSpecies && onPlaceArmedPlant) {
          const rawWorld = clientToWorldPoint(e.clientX, e.clientY);
          const snapped = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
          onPlaceArmedPlant(snapped);
          return;
        }
        if (canvasTool === 'select') {
          onSelectPlacement?.(null);
          if (e.pointerType === 'touch') {
            e.preventDefault();
            beginDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY }, e.pointerId);
          }
          return;
        }
      }

      if (activeTab === 'site-review' && canvasTool === 'select') {
        onSelectPhoto?.(null);
        onSelectSiteItem?.(null);
        if (e.pointerType === 'touch' && !placingPhotoId) {
          e.preventDefault();
          beginDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY }, e.pointerId);
        }
      }
    },
    [
      activeTab,
      armedSpecies,
      beginDrag,
      brushHours,
      brushRadiusFt,
      cancelBrush,
      cancelDrag,
      canvasTool,
      clientToWorldPoint,
      dispatch,
      draftPoints,
      effectiveSnapStepFt,
      fineSnapStepFt,
      isDrawingPolygon,
      onPlaceArmedPlant,
      onPlacePhotoAt,
      onSelectBed,
      onSelectPhoto,
      onSelectPlacement,
      onSelectSiteItem,
      onSelectVertex,
      placingPhotoId,
      refreshRect,
      site,
      snapToGrid,
    ],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;

      if (e.pointerType === 'touch' && activeTouchPointersRef.current.has(e.pointerId)) {
        activeTouchPointersRef.current.set(e.pointerId, {
          clientX: e.clientX,
          clientY: e.clientY,
        });
        if (activeTouchPointersRef.current.size === 2 && pinchStateRef.current) {
          const pts = Array.from(activeTouchPointersRef.current.values());
          const p1 = pts[0]!;
          const p2 = pts[1]!;
          const newDist = Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY);
          const newMidX = (p1.clientX + p2.clientX) / 2;
          const newMidY = (p1.clientY + p2.clientY) / 2;
          const prev = pinchStateRef.current;
          const dx = newMidX - prev.lastMidX;
          const dy = newMidY - prev.lastMidY;
          if (dx !== 0 || dy !== 0) {
            panByPixels(dx, dy);
          }
          if (prev.lastDist > 0 && newDist > 0) {
            const factor = newDist / prev.lastDist;
            if (Math.abs(factor - 1) > 1e-4) {
              zoomByFactor(factor, { x: newMidX, y: newMidY });
            }
          }
          pinchStateRef.current = {
            lastDist: newDist,
            lastMidX: newMidX,
            lastMidY: newMidY,
          };
          return;
        }
        if (activeTouchPointersRef.current.size > 2) {
          return;
        }
      }

      const activeDrag = dragRef.current;
      if (activeDrag) {
        scheduleDragMove(e.clientX, e.clientY);
        if (activeDrag.type !== 'pan') {
          const rawWorld = clientToWorldPoint(e.clientX, e.clientY);
          const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
          emitCursor(snapped);
        }
        return;
      }

      const rawWorld = clientToWorldPoint(e.clientX, e.clientY);
      const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
      emitCursor(snapped);

      if (isDrawingPolygon || (activeTab === 'planting' && Boolean(armedSpecies))) {
        setHoverWorld((prev) =>
          prev && prev.x === snapped.x && prev.y === snapped.y ? prev : snapped,
        );
      } else {
        setHoverWorld((prev) => (prev === null ? prev : null));
      }

      if (activeTab === 'sun-beds' && canvasTool === 'sun-brush') {
        setBrushCursorWorld((prev) =>
          prev && prev.x === snapped.x && prev.y === snapped.y ? prev : snapped,
        );
        if (isPaintingBrushRef.current) {
          const minStep = Math.max(1, brushRadiusFt * 0.35);
          if (!lastBrushPtRef.current || distance(lastBrushPtRef.current, snapped) >= minStep) {
            lastBrushPtRef.current = snapped;
            dispatch({
              type: 'ADD_SUN_OVERRIDE_STROKE',
              stroke: createSunOverrideStroke(snapped, brushRadiusFt, brushHours),
            });
          }
        }
      } else {
        setBrushCursorWorld((prev) => (prev === null ? prev : null));
      }

      if (!isPaintingBrushRef.current) {
        const nextHovered = findHoveredEntity({
          pt: rawWorld,
          activeTab,
          activeScenario,
          site,
          speciesMap,
          canopyViewMode,
          surveyComparisonMode,
          renderSlopeZones,
        });
        setHoveredEntityState((prev) => {
          if (prev?.kind === nextHovered?.kind && prev?.id === nextHovered?.id) {
            return prev;
          }
          return nextHovered;
        });
      }
    },
    [
      activeScenario,
      activeTab,
      armedSpecies,
      brushHours,
      brushRadiusFt,
      canopyViewMode,
      canvasTool,
      clientToWorldPoint,
      dispatch,
      effectiveSnapStepFt,
      emitCursor,
      isDrawingPolygon,
      panByPixels,
      renderSlopeZones,
      scheduleDragMove,
      site,
      snapToGrid,
      speciesMap,
      surveyComparisonMode,
      zoomByFactor,
    ],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === 'touch') {
        activeTouchPointersRef.current.delete(e.pointerId);
        if (activeTouchPointersRef.current.size < 2) {
          pinchStateRef.current = null;
        }
      }
      const activeDrag = finishDrag();
      if (activeDrag) {
        svgRef.current?.releasePointerCapture?.(e.pointerId);
        if (activeDrag.type === 'bed-vertex') {
          onSelectVertex(activeDrag.index);
          if (!activeDrag.moved) {
            dispatch({
              type: 'TOGGLE_BED_VERTEX_SMOOTH',
              bedId: activeDrag.bedId,
              index: activeDrag.index,
            });
          }
        }
      }
      if (isPaintingBrushRef.current) {
        svgRef.current?.releasePointerCapture?.(e.pointerId);
        cancelBrush();
      }
    },
    [cancelBrush, dispatch, finishDrag, onSelectVertex],
  );

  const onPointerLeave = useCallback(() => {
    if (!dragRef.current && !isPaintingBrushRef.current) {
      setHoverWorld(null);
      setHoveredEntityState(null);
      emitCursor(null);
      setBrushCursorWorld(null);
      setHoveredPlacement(null);
    }
  }, [emitCursor]);

  // --- Layer Entity Interaction Handlers ---
  const onStartPlacementDrag = useCallback(
    (placementId: string, e: React.PointerEvent<SVGGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      if (armedSpecies) return;
      e.stopPropagation();
      beginDrag({ type: 'plant-placement', placementId }, e.pointerId);
      onSelectPlacement?.(placementId);
    },
    [armedSpecies, beginDrag, canvasTool, onSelectPlacement],
  );

  const onHoverPlacement = useCallback(
    (placementId: string | null, clientX: number, clientY: number) => {
      if (!placementId || dragRef.current || armedSpecies) {
        setHoveredPlacement(null);
        return;
      }
      setHoveredPlacement({
        id: placementId,
        clientX,
        clientY,
        containerRect: containerRef.current?.getBoundingClientRect() ?? null,
      });
    },
    [armedSpecies],
  );

  const onPinPointerDown = useCallback(
    (photoId: string, e: React.PointerEvent<SVGGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      e.stopPropagation();
      beginDrag({ type: 'photo-pin', photoId }, e.pointerId);
      onSelectSiteItem?.(null);
      onSelectPhoto?.(photoId);
    },
    [beginDrag, canvasTool, onSelectPhoto, onSelectSiteItem],
  );

  const onRotatePhotoPointerDown = useCallback(
    (photoId: string, e: React.PointerEvent<SVGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      e.stopPropagation();
      beginDrag({ type: 'photo-rotate', photoId }, e.pointerId);
    },
    [beginDrag, canvasTool],
  );

  const onStartBedVertexDrag = useCallback(
    (bedId: string, index: number, e: React.PointerEvent) => {
      beginDrag(
        {
          type: 'bed-vertex',
          bedId,
          index,
          startClientX: e.clientX,
          startClientY: e.clientY,
          moved: false,
        },
        e.pointerId,
      );
    },
    [beginDrag],
  );

  const onStartCutoutDrag = useCallback(
    (bedId: string, cutoutIndex: number, vertexIndex: number, e: React.PointerEvent) => {
      beginDrag({ type: 'cutout-vertex', bedId, cutoutIndex, vertexIndex }, e.pointerId);
    },
    [beginDrag],
  );

  const onStartObstacleVertexDrag = useCallback(
    (obstacleId: string, index: number, e: React.PointerEvent) => {
      beginDrag({ type: 'obs-vertex', obstacleId, index }, e.pointerId);
    },
    [beginDrag],
  );

  const onStartSlopeZoneVertexDrag = useCallback(
    (zoneId: string, index: number, e: React.PointerEvent) => {
      beginDrag({ type: 'slope-vertex', zoneId, index }, e.pointerId);
    },
    [beginDrag],
  );

  const onStartExistingFeatureDrag = useCallback(
    (featureId: string, e: React.PointerEvent) => {
      beginDrag({ type: 'existing-feature', featureId }, e.pointerId);
    },
    [beginDrag],
  );

  const onStartObstacleLabelDrag = useCallback(
    (obstacleId: string, e: React.PointerEvent<SVGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      const obs = site.obstacles.find((o) => o.id === obstacleId);
      if (!obs) return;
      e.stopPropagation();
      refreshRect();
      beginDrag(
        {
          type: 'obs-label',
          obstacleId,
          startWorld: clientToWorldPoint(e.clientX, e.clientY),
          startOffset: obs.labelOffset ?? { x: 0, y: 0 },
        },
        e.pointerId,
      );
    },
    [beginDrag, canvasTool, clientToWorldPoint, refreshRect, site.obstacles],
  );

  const onStartExistingFeatureLabelDrag = useCallback(
    (featureId: string, e: React.PointerEvent<SVGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      const feat = site.existingFeatures.find((f) => f.id === featureId);
      if (!feat) return;
      e.stopPropagation();
      refreshRect();
      beginDrag(
        {
          type: 'feature-label',
          featureId,
          startWorld: clientToWorldPoint(e.clientX, e.clientY),
          startOffset: feat.labelOffset ?? { x: 0, y: 0 },
        },
        e.pointerId,
      );
    },
    [beginDrag, canvasTool, clientToWorldPoint, refreshRect, site.existingFeatures],
  );

  const onStartLotVertexDrag = useCallback(
    (index: number, e: React.PointerEvent) => {
      beginDrag({ type: 'lot-vertex', index }, e.pointerId);
    },
    [beginDrag],
  );

  const onStartCalibrationDrag = useCallback(
    (which: 'p1' | 'p2', e: React.PointerEvent) => {
      e.stopPropagation();
      beginDrag({ type: 'calibration-point', which }, e.pointerId);
    },
    [beginDrag],
  );

  // --- Render-ready derived outputs ---
  const dragVisuals = useMemo(
    () => computeDragVisuals(drag, isPaintingBrush, selectedBed, selectedSlopeZone),
    [drag, isPaintingBrush, selectedBed, selectedSlopeZone],
  );

  const hoverState: CanvasHoverState = useMemo(() => {
    const hoveredEntity: HoveredEntity =
      !drag && !isPaintingBrush
        ? activeTab === 'planting' && hoveredPlacement?.id
          ? { kind: 'placement', id: hoveredPlacement.id }
          : hoveredEntityState
        : null;
    return {
      hoverWorld,
      brushCursorWorld,
      hoveredEntity,
      hoveredPlacement: !drag ? hoveredPlacement : null,
    };
  }, [
    activeTab,
    brushCursorWorld,
    drag,
    hoverWorld,
    hoveredEntityState,
    hoveredPlacement,
    isPaintingBrush,
  ]);

  const cursor: CanvasCursorState = useMemo(
    () => ({
      svgClassName: computeSvgClasses(canvasTool, dragVisuals.isPanning),
      svgStyle: placingPhotoId
        ? { cursor: 'crosshair', touchAction: 'none' }
        : { touchAction: 'none' },
    }),
    [canvasTool, dragVisuals.isPanning, placingPhotoId],
  );

  const containerWidthPx = containerSize.width || 1000;
  const worldUnitsPerPixel = viewBox.width / Math.max(1, containerWidthPx);

  const viewport: CanvasViewportState = useMemo(
    () => ({
      containerRef,
      svgRef,
      containerSize,
      viewBox,
      zoom,
      worldUnitsPerPixel,
      fitToView,
      zoomIn,
      zoomOut,
      zoomByFactor,
      panByPixels,
      clientToWorldPoint,
    }),
    [
      clientToWorldPoint,
      containerSize,
      fitToView,
      panByPixels,
      viewBox,
      worldUnitsPerPixel,
      zoom,
      zoomByFactor,
      zoomIn,
      zoomOut,
    ],
  );

  const handlers: CanvasInteractionHandlers = useMemo(
    () => ({
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onPointerLeave,
      onStartPlacementDrag,
      onHoverPlacement,
      onPinPointerDown,
      onRotatePhotoPointerDown,
      onStartBedVertexDrag,
      onStartCutoutDrag,
      onStartObstacleVertexDrag,
      onStartSlopeZoneVertexDrag,
      onStartExistingFeatureDrag,
      onStartObstacleLabelDrag,
      onStartExistingFeatureLabelDrag,
      onStartLotVertexDrag,
      onStartCalibrationDrag,
    }),
    [
      onHoverPlacement,
      onPinPointerDown,
      onPointerDown,
      onPointerLeave,
      onPointerMove,
      onPointerUp,
      onRotatePhotoPointerDown,
      onStartBedVertexDrag,
      onStartCalibrationDrag,
      onStartCutoutDrag,
      onStartExistingFeatureDrag,
      onStartExistingFeatureLabelDrag,
      onStartLotVertexDrag,
      onStartObstacleLabelDrag,
      onStartObstacleVertexDrag,
      onStartPlacementDrag,
      onStartSlopeZoneVertexDrag,
    ],
  );

  return {
    viewport,
    handlers,
    cursor,
    hoverState,
    dragVisuals,
  };
}
