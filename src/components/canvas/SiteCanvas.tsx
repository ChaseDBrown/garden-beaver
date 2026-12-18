import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  distance,
  pointInBed,
  pointInPolygon,
  polygonLabelAnchor,
  snapPoint,
} from '../../engine/geometry';
import { sunHoursToRgba } from '../../engine/solarEngine';
import type { CursorStore } from '../../utils/cursorStore';
import { normalizeDegrees } from '../../utils/exif';
import type { CanvasViewportController } from '../../hooks/useCanvasViewport';
import type {
  CanvasTool,
  DesignScenario,
  PlacementDiagnostics,
  PlantColorMode,
  PlantSpecies,
  Point,
  SelectedSiteItem,
  SiteBase,
  SitePhoto,
  SunDisplayMode,
  SunMapGrid,
  SunTimeframe,
  UnitSystem,
  WorkflowTab,
} from '../../types/domain';
import { formatLength, FT_TO_M } from '../../utils/units';
import { PlantHoverTooltip } from '../overlays/PlantHoverTooltip';
import type { SurveyComparisonMode } from '../overlays/SiteReviewDrawer';
import { BedHandlesLayer, BedsLayer } from './BedsLayer';
import { CompassRose, ZoomHud } from './CanvasHud';
import { FixturesLayer } from './FixturesLayer';
import { GridAndSurveyLayer } from './GridAndSurveyLayer';
import { HandleCenterDot, HandleCircleHalo } from './HandleMarks';
import {
  type BedDraggingHandle,
  type FixtureDraggingHandle,
  getHandleFillOpacity,
  getHandleStrokeOpacity,
  HANDLE_FILL_OPACITY,
  HANDLE_STROKE_OPACITY,
} from './handleStyles';
import { type CanopyViewMode, PlacementsLayer } from './PlacementsLayer';
import { SitePhotosLayer } from './SitePhotosLayer';
import { SlopeZoneHandlesLayer, SlopeZonesCuesLayer, SlopeZonesLayer } from './SlopeZonesLayer';
import { SunMapLayer } from './SunMapLayer';

const EMPTY_SPECIES_MAP: ReadonlyMap<string, PlantSpecies> = new Map<string, PlantSpecies>();
const EMPTY_DIAGNOSTICS: Readonly<Record<string, PlacementDiagnostics>> = {};

type HoveredEntity = {
  kind: 'placement' | 'existing' | 'obstacle' | 'bed' | 'slope-zone';
  id: string;
} | null;

export interface SiteCanvasProps {
  site: SiteBase;
  activeScenario: DesignScenario;
  activeTab: WorkflowTab;
  units: UnitSystem;
  snapToGrid: boolean;
  gridStepFt: number;
  canvasTool: CanvasTool;
  viewport: CanvasViewportController;
  surveyAssetUrl?: string;
  surveyComparisonMode?: SurveyComparisonMode;
  showCalibrationRuler?: boolean;
  selectedPhotoId?: string | null;
  placingPhotoId?: string | null;
  onSelectPhoto?: (photoId: string | null) => void;
  onUpdatePhoto?: (photoId: string, patch: Partial<SitePhoto>) => void;
  onPlacePhotoAt?: (photoId: string, pt: Point) => void;
  onCancelPlacePhoto?: () => void;
  selectedSiteItem?: SelectedSiteItem | null;
  onSelectSiteItem?: (item: SelectedSiteItem | null) => void;
  onMoveCalibrationPoint?: (which: 'p1' | 'p2', pt: Point) => void;
  onMoveLotVertex?: (index: number, pt: Point) => void;
  onMoveObstacleVertex?: (obstacleId: string, index: number, pt: Point) => void;
  onInsertObstacleVertex?: (obstacleId: string, afterIndex: number, pt: Point) => void;
  onDeleteObstacleVertex?: (obstacleId: string, index: number) => void;
  onMoveExistingFeature?: (featureId: string, pt: Point) => void;
  onUpdateObstacleLabelOffset?: (obstacleId: string, offset: Point) => void;
  onUpdateExistingFeatureLabelOffset?: (featureId: string, offset: Point) => void;
  onAddExistingFeatureAt?: (pt: Point) => void;
  onMoveSlopeZoneVertex?: (zoneId: string, index: number, pt: Point) => void;
  onInsertSlopeZoneVertex?: (zoneId: string, afterIndex: number, pt: Point) => void;
  onDeleteSlopeZoneVertex?: (zoneId: string, index: number) => void;
  selectedBedId: string | null;
  activeVertexIndex: number | null;
  draftPoints: readonly Point[];
  onCursorMove?: (pt: Point | null) => void;
  cursorStore?: CursorStore;
  onDragStateChange?: (dragging: boolean) => void;
  sunMapGrid?: SunMapGrid;
  showSunMap?: boolean;
  sunDisplayMode?: SunDisplayMode;
  sunTimeframe?: SunTimeframe;
  sunMapOpacity?: number;
  showSlopeZones?: boolean;
  showPlantLabels?: boolean;
  showStructureLabels?: boolean;
  showAreaLabels?: boolean;
  brushRadiusFt?: number;
  brushHours?: number;
  onPaintSunBrush?: (pt: Point) => void;
  onSelectBed: (bedId: string | null) => void;
  onSelectVertex: (index: number | null) => void;
  onAddDraftPoint: (pt: Point) => void;
  onFinishDraft: () => void;
  onCancelDraft: () => void;
  onMoveBedVertex: (bedId: string, index: number, pt: Point) => void;
  onToggleBedVertexSmooth: (bedId: string, index: number) => void;
  onInsertBedVertex: (bedId: string, afterIndex: number, pt: Point) => void;
  onDeleteBedVertex: (bedId: string, index: number) => void;
  onMoveBedCutoutVertex: (
    bedId: string,
    cutoutIndex: number,
    vertexIndex: number,
    pt: Point,
  ) => void;
  onDeleteBedCutout: (bedId: string, cutoutIndex: number) => void;
  speciesMap?: ReadonlyMap<string, PlantSpecies>;
  diagnosticsById?: Readonly<Record<string, PlacementDiagnostics>>;
  plantColorMode?: PlantColorMode;
  canopyViewMode?: CanopyViewMode;
  selectedPlacementId?: string | null;
  armedSpecies?: PlantSpecies | null;
  onSelectPlacement?: (placementId: string | null) => void;
  onPlaceArmedPlant?: (pt: Point) => void;
  onMovePlacement?: (placementId: string, pt: Point) => void;
  onDisarmSpecies?: () => void;
}

type DragState =
  | { type: 'pan'; lastClientX: number; lastClientY: number }
  | { type: 'photo-pin'; photoId: string }
  | { type: 'photo-rotate'; photoId: string }
  | { type: 'plant-placement'; placementId: string }
  | { type: 'calibration-point'; which: 'p1' | 'p2' }
  | { type: 'lot-vertex'; index: number }
  | { type: 'obs-vertex'; obstacleId: string; index: number }
  | { type: 'slope-vertex'; zoneId: string; index: number }
  | { type: 'existing-feature'; featureId: string }
  | { type: 'obs-label'; obstacleId: string; startWorld: Point; startOffset: Point }
  | { type: 'feature-label'; featureId: string; startWorld: Point; startOffset: Point }
  | {
      type: 'bed-vertex';
      bedId: string;
      index: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    }
  | {
      type: 'cutout-vertex';
      bedId: string;
      cutoutIndex: number;
      vertexIndex: number;
    };

export const SiteCanvas: React.FC<SiteCanvasProps> = React.memo(({
  site,
  activeScenario,
  activeTab,
  units,
  snapToGrid,
  gridStepFt,
  canvasTool,
  viewport,
  surveyAssetUrl,
  surveyComparisonMode = 'overlay',
  showCalibrationRuler = true,
  selectedPhotoId = null,
  placingPhotoId = null,
  onSelectPhoto,
  onUpdatePhoto,
  onPlacePhotoAt,
  onCancelPlacePhoto,
  selectedSiteItem = null,
  onSelectSiteItem,
  onMoveCalibrationPoint,
  onMoveLotVertex,
  onMoveObstacleVertex,
  onInsertObstacleVertex,
  onDeleteObstacleVertex,
  onMoveExistingFeature,
  onUpdateObstacleLabelOffset,
  onUpdateExistingFeatureLabelOffset,
  onAddExistingFeatureAt,
  onMoveSlopeZoneVertex,
  onInsertSlopeZoneVertex,
  onDeleteSlopeZoneVertex,
  selectedBedId,
  activeVertexIndex,
  draftPoints,
  onCursorMove,
  cursorStore,
  onDragStateChange,
  sunMapGrid,
  showSunMap = true,
  sunDisplayMode = 'continuous',
  sunTimeframe = 'growing-season',
  sunMapOpacity = 0.62,
  showSlopeZones = true,
  showPlantLabels = false,
  showStructureLabels = false,
  showAreaLabels = false,
  brushRadiusFt = 6,
  brushHours = 6,
  onPaintSunBrush,
  onSelectBed,
  onSelectVertex,
  onAddDraftPoint,
  onFinishDraft,
  onCancelDraft,
  onMoveBedVertex,
  onToggleBedVertexSmooth,
  onInsertBedVertex,
  onDeleteBedVertex,
  onMoveBedCutoutVertex,
  onDeleteBedCutout,
  speciesMap = EMPTY_SPECIES_MAP,
  diagnosticsById = EMPTY_DIAGNOSTICS,
  plantColorMode = 'stratum',
  canopyViewMode = 'mature',
  selectedPlacementId = null,
  armedSpecies = null,
  onSelectPlacement,
  onPlaceArmedPlant,
  onMovePlacement,
  onDisarmSpecies,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [hoverWorld, setHoverWorld] = useState<Point | null>(null);
  const [isPaintingBrush, setIsPaintingBrush] = useState(false);
  const [brushCursorWorld, setBrushCursorWorld] = useState<Point | null>(null);
  const [hoveredEntityState, setHoveredEntityState] = useState<HoveredEntity>(null);
  const [hoveredPlacement, setHoveredPlacement] = useState<{
    id: string;
    clientX: number;
    clientY: number;
    containerRect: DOMRect | null;
  } | null>(null);
  const lastBrushPtRef = useRef<Point | null>(null);
  const lastCursorRef = useRef<Point | null>(null);
  const pendingDragClientRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const dragRafIdRef = useRef<number | null>(null);
  const lastDragDispatchKeyRef = useRef<string | null>(null);
  const wasDraggingRef = useRef(false);

  const effectiveSnapStepFt = units === 'imperial' ? gridStepFt : 0.5 / FT_TO_M;
  const fineSnapStepFt = units === 'imperial' ? Math.min(gridStepFt, 0.5) : 0.25 / FT_TO_M;
  const isDrawingPolygon =
    (activeTab === 'sun-beds' &&
      (canvasTool === 'draw-bed' || canvasTool === 'draw-cutout')) ||
    (activeTab === 'site-review' &&
      (canvasTool === 'draw-obstacle' || canvasTool === 'draw-slope-zone'));
  const renderSlopeZones =
    showSlopeZones && (activeTab !== 'site-review' || surveyComparisonMode !== 'original-survey');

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelPendingDragRaf();
        dragRef.current = null;
        lastDragDispatchKeyRef.current = null;
        setDrag(null);
        if (placingPhotoId && onCancelPlacePhoto) {
          onCancelPlacePhoto();
        } else if (
          canvasTool === 'draw-bed' ||
          canvasTool === 'draw-cutout' ||
          canvasTool === 'draw-obstacle' ||
          canvasTool === 'draw-slope-zone' ||
          canvasTool === 'add-existing'
        ) {
          onCancelDraft();
        } else if (armedSpecies && onDisarmSpecies) {
          onDisarmSpecies();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    armedSpecies,
    cancelPendingDragRaf,
    canvasTool,
    onCancelDraft,
    onCancelPlacePhoto,
    onDisarmSpecies,
    placingPhotoId,
  ]);

  const clampToLot = useCallback(
    (pt: Point): Point => ({
      x: Math.round(Math.max(0, Math.min(site.lotWidthFt, pt.x)) * 10) / 10,
      y: Math.round(Math.max(0, Math.min(site.lotHeightFt, pt.y)) * 10) / 10,
    }),
    [site.lotHeightFt, site.lotWidthFt],
  );

  const latestRef = useRef({
    viewport,
    site,
    snapToGrid,
    effectiveSnapStepFt,
    fineSnapStepFt,
    clampToLot,
    onUpdatePhoto,
    onMovePlacement,
    onMoveCalibrationPoint,
    onMoveLotVertex,
    onMoveObstacleVertex,
    onMoveSlopeZoneVertex,
    onMoveExistingFeature,
    onUpdateObstacleLabelOffset,
    onUpdateExistingFeatureLabelOffset,
    onMoveBedVertex,
    onMoveBedCutoutVertex,
  });
  latestRef.current = {
    viewport,
    site,
    snapToGrid,
    effectiveSnapStepFt,
    fineSnapStepFt,
    clampToLot,
    onUpdatePhoto,
    onMovePlacement,
    onMoveCalibrationPoint,
    onMoveLotVertex,
    onMoveObstacleVertex,
    onMoveSlopeZoneVertex,
    onMoveExistingFeature,
    onUpdateObstacleLabelOffset,
    onUpdateExistingFeatureLabelOffset,
    onMoveBedVertex,
    onMoveBedCutoutVertex,
  };

  const flushPendingDrag = useCallback(() => {
    dragRafIdRef.current = null;
    const pending = pendingDragClientRef.current;
    pendingDragClientRef.current = null;
    const activeDrag = dragRef.current;
    if (!pending || !activeDrag) return;
    const { clientX, clientY } = pending;
    const cur = latestRef.current;

    if (activeDrag.type === 'pan') {
      const dx = clientX - activeDrag.lastClientX;
      const dy = clientY - activeDrag.lastClientY;
      activeDrag.lastClientX = clientX;
      activeDrag.lastClientY = clientY;
      if (dx !== 0 || dy !== 0) {
        cur.viewport.panByPixels(dx, dy);
      }
      return;
    }

    const rawWorld = cur.viewport.clientToWorldPoint(clientX, clientY);
    const snapped = snapPoint(rawWorld, cur.snapToGrid, cur.effectiveSnapStepFt);

    if (activeDrag.type === 'photo-pin' && cur.onUpdatePhoto) {
      const pt = cur.clampToLot(snapped);
      const key = `${pt.x},${pt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onUpdatePhoto(activeDrag.photoId, {
        position: pt,
        manualPosition: true,
        exifClamped: false,
      });
    } else if (activeDrag.type === 'photo-rotate' && cur.onUpdatePhoto) {
      const photo = cur.site.sitePhotos.find((p) => p.id === activeDrag.photoId);
      if (photo) {
        const dx = rawWorld.x - photo.position.x;
        const dy = rawWorld.y - photo.position.y;
        if (Math.hypot(dx, dy) > 0.01) {
          const deg = Math.round(normalizeDegrees((Math.atan2(dx, -dy) * 180) / Math.PI)) % 360;
          const key = `${deg}`;
          if (lastDragDispatchKeyRef.current === key) return;
          lastDragDispatchKeyRef.current = key;
          cur.onUpdatePhoto(activeDrag.photoId, { headingDeg: deg });
        }
      }
    } else if (activeDrag.type === 'plant-placement' && cur.onMovePlacement) {
      const plantPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${plantPt.x},${plantPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onMovePlacement(activeDrag.placementId, plantPt);
    } else if (activeDrag.type === 'calibration-point') {
      const calPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${calPt.x},${calPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onMoveCalibrationPoint?.(activeDrag.which, calPt);
    } else if (activeDrag.type === 'lot-vertex') {
      const key = `${snapped.x},${snapped.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onMoveLotVertex?.(activeDrag.index, snapped);
    } else if (activeDrag.type === 'obs-vertex') {
      const vertexPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${vertexPt.x},${vertexPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onMoveObstacleVertex?.(activeDrag.obstacleId, activeDrag.index, vertexPt);
    } else if (activeDrag.type === 'slope-vertex') {
      const vertexPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${vertexPt.x},${vertexPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onMoveSlopeZoneVertex?.(activeDrag.zoneId, activeDrag.index, vertexPt);
    } else if (activeDrag.type === 'existing-feature') {
      const featPt = cur.clampToLot(snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt));
      const key = `${featPt.x},${featPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onMoveExistingFeature?.(activeDrag.featureId, featPt);
    } else if (activeDrag.type === 'obs-label' && cur.onUpdateObstacleLabelOffset) {
      const obs = cur.site.obstacles.find((o) => o.id === activeDrag.obstacleId);
      if (obs) {
        const anchor = polygonLabelAnchor(obs.points);
        const candidate = {
          x: anchor.x + activeDrag.startOffset.x + (rawWorld.x - activeDrag.startWorld.x),
          y: anchor.y + activeDrag.startOffset.y + (rawWorld.y - activeDrag.startWorld.y),
        };
        const clamped = cur.clampToLot(candidate);
        const nextOffset = {
          x: Math.round((clamped.x - anchor.x) * 10) / 10,
          y: Math.round((clamped.y - anchor.y) * 10) / 10,
        };
        const key = `${nextOffset.x},${nextOffset.y}`;
        if (lastDragDispatchKeyRef.current === key) return;
        lastDragDispatchKeyRef.current = key;
        cur.onUpdateObstacleLabelOffset(activeDrag.obstacleId, nextOffset);
      }
    } else if (activeDrag.type === 'feature-label' && cur.onUpdateExistingFeatureLabelOffset) {
      const feat = cur.site.existingFeatures.find((f) => f.id === activeDrag.featureId);
      if (feat) {
        const anchor = {
          x: feat.center.x,
          y: feat.center.y + feat.canopyRadiusFt + 1.65,
        };
        const candidate = {
          x: anchor.x + activeDrag.startOffset.x + (rawWorld.x - activeDrag.startWorld.x),
          y: anchor.y + activeDrag.startOffset.y + (rawWorld.y - activeDrag.startWorld.y),
        };
        const clamped = cur.clampToLot(candidate);
        const nextOffset = {
          x: Math.round((clamped.x - anchor.x) * 10) / 10,
          y: Math.round((clamped.y - anchor.y) * 10) / 10,
        };
        const key = `${nextOffset.x},${nextOffset.y}`;
        if (lastDragDispatchKeyRef.current === key) return;
        lastDragDispatchKeyRef.current = key;
        cur.onUpdateExistingFeatureLabelOffset(activeDrag.featureId, nextOffset);
      }
    } else if (activeDrag.type === 'bed-vertex') {
      if (
        !activeDrag.moved &&
        Math.hypot(clientX - activeDrag.startClientX, clientY - activeDrag.startClientY) > 2
      ) {
        activeDrag.moved = true;
      }
      const vertexPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${vertexPt.x},${vertexPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onMoveBedVertex(activeDrag.bedId, activeDrag.index, vertexPt);
    } else if (activeDrag.type === 'cutout-vertex') {
      const vertexPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${vertexPt.x},${vertexPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.onMoveBedCutoutVertex(
        activeDrag.bedId,
        activeDrag.cutoutIndex,
        activeDrag.vertexIndex,
        vertexPt,
      );
    }
  }, []);

  const beginDrag = useCallback(
    (nextDrag: DragState, pointerId?: number) => {
      cancelPendingDragRaf();
      viewport.refreshRect();
      if (pointerId !== undefined) {
        svgRef.current?.setPointerCapture?.(pointerId);
      }
      lastDragDispatchKeyRef.current = null;
      dragRef.current = nextDrag;
      setDrag(nextDrag);
      setHoveredEntityState(null);
      setHoveredPlacement(null);
    },
    [cancelPendingDragRaf, viewport],
  );

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    viewport.zoomByFactor(factor, { x: e.clientX, y: e.clientY });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    viewport.refreshRect();
    const wantsPan = canvasTool === 'pan' || e.button === 1 || e.shiftKey;
    if (wantsPan) {
      e.preventDefault();
      beginDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY }, e.pointerId);
      return;
    }

    if (activeTab === 'sun-beds' && canvasTool === 'sun-brush' && e.button === 0 && onPaintSunBrush) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
      const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
      setIsPaintingBrush(true);
      setHoveredEntityState(null);
      lastBrushPtRef.current = snapped;
      setBrushCursorWorld(snapped);
      onPaintSunBrush(snapped);
      return;
    }

    if (isDrawingPolygon) {
      const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
      const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
      if (draftPoints.length >= 3 && distance(snapped, draftPoints[0]!) < 2.2) {
        onFinishDraft();
      } else {
        onAddDraftPoint(snapped);
      }
      return;
    }

    if (activeTab === 'site-review' && placingPhotoId && e.button === 0 && !wantsPan) {
      e.preventDefault();
      const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
      const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
      onPlacePhotoAt?.(placingPhotoId, clampToLot(snapped));
      return;
    }

    if (activeTab === 'site-review' && canvasTool === 'add-existing') {
      const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
      const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
      onAddExistingFeatureAt?.(clampToLot(snapped));
      return;
    }

    if (activeTab === 'sun-beds' && canvasTool === 'select') {
      onSelectBed(null);
      onSelectVertex(null);
      return;
    }

    if (activeTab === 'planting' && e.button === 0) {
      if (armedSpecies && onPlaceArmedPlant) {
        const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
        const snapped = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
        onPlaceArmedPlant(snapped);
        return;
      }
      if (canvasTool === 'select') {
        onSelectPlacement?.(null);
        return;
      }
    }

    if (activeTab === 'site-review' && canvasTool === 'select') {
      onSelectPhoto?.(null);
      onSelectSiteItem?.(null);
    }
  };

  const handleStartPlacementDrag = useCallback(
    (placementId: string, e: React.PointerEvent<SVGGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      if (armedSpecies) return;
      e.stopPropagation();
      beginDrag({ type: 'plant-placement', placementId }, e.pointerId);
      onSelectPlacement?.(placementId);
    },
    [armedSpecies, beginDrag, canvasTool, onSelectPlacement],
  );

  const handleHoverPlacement = useCallback(
    (placementId: string | null, clientX: number, clientY: number) => {
      if (!placementId || dragRef.current || armedSpecies) {
        setHoveredPlacement(null);
        return;
      }
      setHoveredPlacement({
        id: placementId,
        clientX,
        clientY,
        containerRect: viewport.containerRef.current?.getBoundingClientRect() ?? null,
      });
    },
    [armedSpecies, viewport.containerRef],
  );

  const handlePinPointerDown = useCallback(
    (photoId: string, e: React.PointerEvent<SVGGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      e.stopPropagation();
      beginDrag({ type: 'photo-pin', photoId }, e.pointerId);
      onSelectSiteItem?.(null);
      onSelectPhoto?.(photoId);
    },
    [beginDrag, canvasTool, onSelectPhoto, onSelectSiteItem],
  );

  const handleRotatePhotoPointerDown = useCallback(
    (photoId: string, e: React.PointerEvent<SVGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      e.stopPropagation();
      beginDrag({ type: 'photo-rotate', photoId }, e.pointerId);
    },
    [beginDrag, canvasTool],
  );

  const handleNudgePhotoHeading = useCallback(
    (photoId: string, deltaDeg: number) => {
      if (!onUpdatePhoto) return;
      const photo = site.sitePhotos.find((p) => p.id === photoId);
      if (!photo) return;
      const nextHeading = Math.round(normalizeDegrees(photo.headingDeg + deltaDeg)) % 360;
      onUpdatePhoto(photoId, { headingDeg: nextHeading });
    },
    [onUpdatePhoto, site.sitePhotos],
  );

  const handleSelectSiteItem = useCallback(
    (item: SelectedSiteItem | null) => {
      if (item) {
        onSelectPhoto?.(null);
      }
      onSelectSiteItem?.(item);
    },
    [onSelectPhoto, onSelectSiteItem],
  );

  const findHoveredEntity = (pt: Point): HoveredEntity => {
    if (activeTab !== 'site-review') {
      for (let i = activeScenario.plantPlacements.length - 1; i >= 0; i--) {
        const pl = activeScenario.plantPlacements[i]!;
        const sp = speciesMap.get(pl.speciesId);
        if (!sp) continue;
        const r =
          canopyViewMode === 'year-1'
            ? Math.max(0.32, sp.yearOneWidthFt / 2)
            : Math.max(0.45, sp.matureWidthFt / 2);
        if (distance(pt, pl) <= r) {
          return { kind: 'placement', id: pl.id };
        }
      }
    }

    const fixturesVisible = activeTab !== 'site-review' || surveyComparisonMode !== 'original-survey';
    if (fixturesVisible) {
      for (let i = site.existingFeatures.length - 1; i >= 0; i--) {
        const feat = site.existingFeatures[i]!;
        if (distance(pt, feat.center) <= feat.canopyRadiusFt) {
          return { kind: 'existing', id: feat.id };
        }
      }
      for (let i = site.obstacles.length - 1; i >= 0; i--) {
        const obs = site.obstacles[i]!;
        if (obs.kind !== 'fence' && pointInPolygon(pt, obs.points)) {
          return { kind: 'obstacle', id: obs.id };
        }
      }
    }

    for (let i = activeScenario.gardenBeds.length - 1; i >= 0; i--) {
      const bed = activeScenario.gardenBeds[i]!;
      if (pointInBed(pt, bed)) {
        return { kind: 'bed', id: bed.id };
      }
    }

    if (renderSlopeZones) {
      for (let i = site.slopeZones.length - 1; i >= 0; i--) {
        const zone = site.slopeZones[i]!;
        if (zone.points.length >= 3 && pointInPolygon(pt, zone.points)) {
          return { kind: 'slope-zone', id: zone.id };
        }
      }
    }

    return null;
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;

    const activeDrag = dragRef.current;
    if (activeDrag) {
      pendingDragClientRef.current = { clientX: e.clientX, clientY: e.clientY };
      if (dragRafIdRef.current === null) {
        dragRafIdRef.current = window.requestAnimationFrame(flushPendingDrag);
      }
      if (activeDrag.type !== 'pan') {
        const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
        const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
        emitCursor(snapped);
      }
      return;
    }

    const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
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
      if (isPaintingBrush && onPaintSunBrush) {
        const minStep = Math.max(1, brushRadiusFt * 0.35);
        if (!lastBrushPtRef.current || distance(lastBrushPtRef.current, snapped) >= minStep) {
          lastBrushPtRef.current = snapped;
          onPaintSunBrush(snapped);
        }
      }
    } else {
      setBrushCursorWorld((prev) => (prev === null ? prev : null));
    }

    if (!isPaintingBrush) {
      const nextHovered = findHoveredEntity(rawWorld);
      setHoveredEntityState((prev) => {
        if (prev?.kind === nextHovered?.kind && prev?.id === nextHovered?.id) {
          return prev;
        }
        return nextHovered;
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const activeDrag = dragRef.current;
    if (activeDrag) {
      if (dragRafIdRef.current !== null) {
        window.cancelAnimationFrame(dragRafIdRef.current);
        dragRafIdRef.current = null;
      }
      flushPendingDrag();
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      if (activeDrag.type === 'bed-vertex') {
        onSelectVertex(activeDrag.index);
        if (!activeDrag.moved) {
          onToggleBedVertexSmooth(activeDrag.bedId, activeDrag.index);
        }
      }
      dragRef.current = null;
      lastDragDispatchKeyRef.current = null;
      setDrag(null);
    }
    if (isPaintingBrush) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      setIsPaintingBrush(false);
      lastBrushPtRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    if (!dragRef.current && !isPaintingBrush) {
      setHoverWorld(null);
      setHoveredEntityState(null);
      emitCursor(null);
      setBrushCursorWorld(null);
      setHoveredPlacement(null);
    }
  };

  const startVertexDrag = useCallback(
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

  const startCutoutDrag = useCallback(
    (bedId: string, cutoutIndex: number, vertexIndex: number, e: React.PointerEvent) => {
      beginDrag({ type: 'cutout-vertex', bedId, cutoutIndex, vertexIndex }, e.pointerId);
    },
    [beginDrag],
  );

  const startObstacleVertexDrag = useCallback(
    (obstacleId: string, index: number, e: React.PointerEvent) => {
      beginDrag({ type: 'obs-vertex', obstacleId, index }, e.pointerId);
    },
    [beginDrag],
  );

  const startSlopeZoneVertexDrag = useCallback(
    (zoneId: string, index: number, e: React.PointerEvent) => {
      beginDrag({ type: 'slope-vertex', zoneId, index }, e.pointerId);
    },
    [beginDrag],
  );

  const startExistingFeatureDrag = useCallback(
    (featureId: string, e: React.PointerEvent) => {
      beginDrag({ type: 'existing-feature', featureId }, e.pointerId);
    },
    [beginDrag],
  );

  const startObstacleLabelDrag = useCallback(
    (obstacleId: string, e: React.PointerEvent<SVGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      const obs = site.obstacles.find((o) => o.id === obstacleId);
      if (!obs) return;
      e.stopPropagation();
      viewport.refreshRect();
      beginDrag(
        {
          type: 'obs-label',
          obstacleId,
          startWorld: viewport.clientToWorldPoint(e.clientX, e.clientY),
          startOffset: obs.labelOffset ?? { x: 0, y: 0 },
        },
        e.pointerId,
      );
    },
    [beginDrag, canvasTool, site.obstacles, viewport],
  );

  const startExistingFeatureLabelDrag = useCallback(
    (featureId: string, e: React.PointerEvent<SVGElement>) => {
      if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
      const feat = site.existingFeatures.find((f) => f.id === featureId);
      if (!feat) return;
      e.stopPropagation();
      viewport.refreshRect();
      beginDrag(
        {
          type: 'feature-label',
          featureId,
          startWorld: viewport.clientToWorldPoint(e.clientX, e.clientY),
          startOffset: feat.labelOffset ?? { x: 0, y: 0 },
        },
        e.pointerId,
      );
    },
    [beginDrag, canvasTool, site.existingFeatures, viewport],
  );

  const startLotVertexDrag = useCallback(
    (index: number, e: React.PointerEvent) => {
      beginDrag({ type: 'lot-vertex', index }, e.pointerId);
    },
    [beginDrag],
  );

  const startCalibrationDrag = useCallback(
    (which: 'p1' | 'p2', e: React.PointerEvent) => {
      e.stopPropagation();
      beginDrag({ type: 'calibration-point', which }, e.pointerId);
    },
    [beginDrag],
  );

  const selectedBed =
    activeScenario.gardenBeds.find((b) => b.id === selectedBedId) ?? null;
  const siteFixturesInteractive = activeTab === 'site-review' && canvasTool === 'select';
  const selectedSlopeZone =
    selectedSiteItem?.kind === 'slope-zone'
      ? (site.slopeZones.find((z) => z.id === selectedSiteItem.id) ?? null)
      : null;

  const isPanning = drag?.type === 'pan';
  const containerWidthPx = viewport.containerSize.width || 1000;
  const worldUnitsPerPixel = viewport.viewBox.width / Math.max(1, containerWidthPx);

  const svgClasses = [
    'site-svg',
    canvasTool === 'pan' ? 'pan-mode' : '',
    isPanning ? 'panning' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const rulerMidX = (site.calibration.p1.x + site.calibration.p2.x) / 2;
  const rulerMidY = (site.calibration.p1.y + site.calibration.p2.y) / 2;
  const showSurveyUnderlay =
    activeTab === 'site-review' && surveyComparisonMode !== 'extracted-base';
  const isSurveyOverlayVisible =
    showSurveyUnderlay &&
    surveyComparisonMode === 'overlay' &&
    Boolean(site.propertySurvey?.visible && surveyAssetUrl);

  const hoveredEntity: HoveredEntity =
    !drag && !isPaintingBrush
      ? activeTab === 'planting' && hoveredPlacement?.id
        ? { kind: 'placement', id: hoveredPlacement.id }
        : hoveredEntityState
      : null;

  const effectivePropertySurvey = useMemo(
    () =>
      activeTab === 'site-review' &&
      surveyComparisonMode === 'original-survey' &&
      site.propertySurvey
        ? {
            ...site.propertySurvey,
            visible: true,
            opacity: Math.max(0.88, site.propertySurvey.opacity),
          }
        : site.propertySurvey,
    [activeTab, site.propertySurvey, surveyComparisonMode],
  );

  const draggingLabel = useMemo(
    () =>
      drag?.type === 'obs-label'
        ? ({ kind: 'obstacle', id: drag.obstacleId } as const)
        : drag?.type === 'feature-label'
          ? ({ kind: 'existing', id: drag.featureId } as const)
          : null,
    [drag],
  );

  const fixtureDraggingHandle = useMemo<FixtureDraggingHandle>(() => {
    if (drag?.type === 'lot-vertex') {
      return { kind: 'lot', index: drag.index };
    }
    if (drag?.type === 'obs-vertex') {
      return { kind: 'obstacle', obstacleId: drag.obstacleId, index: drag.index };
    }
    return null;
  }, [drag]);

  const bedDraggingHandle = useMemo<BedDraggingHandle>(() => {
    if (drag?.type === 'bed-vertex' && selectedBed && drag.bedId === selectedBed.id) {
      return { kind: 'bed-vertex', index: drag.index };
    }
    if (drag?.type === 'cutout-vertex' && selectedBed && drag.bedId === selectedBed.id) {
      return {
        kind: 'cutout-vertex',
        cutoutIndex: drag.cutoutIndex,
        vertexIndex: drag.vertexIndex,
      };
    }
    return null;
  }, [drag, selectedBed]);

  const slopeDraggingVertexIndex =
    drag?.type === 'slope-vertex' && selectedSlopeZone && drag.zoneId === selectedSlopeZone.id
      ? drag.index
      : null;

  const handleSelectSlopeZone = useCallback(
    (id: string) => handleSelectSiteItem({ kind: 'slope-zone', id }),
    [handleSelectSiteItem],
  );

  const handleSelectBedInLayer = useCallback(
    (id: string) => {
      onSelectBed(id);
      onSelectVertex(null);
    },
    [onSelectBed, onSelectVertex],
  );

  const handleSelectPhotoInLayer = useCallback(
    (photoId: string) => {
      onSelectSiteItem?.(null);
      onSelectPhoto?.(photoId);
    },
    [onSelectPhoto, onSelectSiteItem],
  );

  const handleDeleteBedVertexInLayer = useCallback(
    (bedId: string, index: number) => {
      onDeleteBedVertex(bedId, index);
      onSelectVertex(null);
    },
    [onDeleteBedVertex, onSelectVertex],
  );

  const handleZoomIn = useCallback(() => viewport.zoomByFactor(1.2), [viewport]);
  const handleZoomOut = useCallback(() => viewport.zoomByFactor(1 / 1.2), [viewport]);

  return (
    <div className="canvas-shell" ref={viewport.containerRef}>
      <svg
        ref={svgRef}
        data-canvas="site-svg"
        className={svgClasses}
        viewBox={`${viewport.viewBox.x} ${viewport.viewBox.y} ${viewport.viewBox.width} ${viewport.viewBox.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${site.propertyName} calibrated property canvas`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        style={placingPhotoId ? { cursor: 'crosshair' } : undefined}
      >
        <GridAndSurveyLayer
          lotBoundary={site.lotBoundary}
          lotWidthFt={site.lotWidthFt}
          lotHeightFt={site.lotHeightFt}
          viewBox={viewport.viewBox}
          units={units}
          propertySurvey={effectivePropertySurvey}
          surveyAssetUrl={surveyAssetUrl}
          surveyComparisonMode={surveyComparisonMode}
          showSurveyUnderlay={showSurveyUnderlay}
        />

        {showSunMap && sunMapGrid && activeTab !== 'site-review' && (
          <SunMapLayer
            grid={sunMapGrid}
            lotBoundary={site.lotBoundary}
            displayMode={sunDisplayMode}
            timeframe={sunTimeframe}
            opacity={sunMapOpacity}
          />
        )}

        {renderSlopeZones && (
          <SlopeZonesLayer
            slopeZones={site.slopeZones}
            interactive={siteFixturesInteractive}
            selectedSlopeZoneId={selectedSlopeZone?.id ?? null}
            translucentOverlay={isSurveyOverlayVisible}
            onSelectSlopeZone={handleSelectSlopeZone}
          />
        )}

        <BedsLayer
          gardenBeds={activeScenario.gardenBeds}
          selectedBedId={selectedBedId}
          activeTab={activeTab}
          canvasTool={canvasTool}
          units={units}
          showAreaLabels={showAreaLabels}
          hoveredBedId={hoveredEntity?.kind === 'bed' ? hoveredEntity.id : null}
          onSelectBed={handleSelectBedInLayer}
        />

        {renderSlopeZones && (
          <SlopeZonesCuesLayer
            slopeZones={site.slopeZones}
            selectedSlopeZoneId={selectedSlopeZone?.id ?? null}
            hoveredSlopeZoneId={hoveredEntity?.kind === 'slope-zone' ? hoveredEntity.id : null}
            showAreaLabels={showAreaLabels}
            translucentOverlay={isSurveyOverlayVisible}
          />
        )}

        {(activeTab !== 'site-review' || surveyComparisonMode !== 'original-survey') && (
          <FixturesLayer
            lotBoundary={site.lotBoundary}
            obstacles={site.obstacles}
            existingFeatures={site.existingFeatures}
            featureStatuses={activeScenario.featureStatuses}
            activeTab={activeTab}
            canvasTool={canvasTool}
            selectedSiteItem={selectedSiteItem}
            showStructureLabels={showStructureLabels}
            showPlantLabels={showPlantLabels}
            hoveredObstacleId={hoveredEntity?.kind === 'obstacle' ? hoveredEntity.id : null}
            hoveredFeatureId={hoveredEntity?.kind === 'existing' ? hoveredEntity.id : null}
            draggingLabel={draggingLabel}
            draggingHandle={fixtureDraggingHandle}
            translucentOverlay={isSurveyOverlayVisible}
            onSelectSiteItem={handleSelectSiteItem}
            onStartObstacleVertexDrag={startObstacleVertexDrag}
            onInsertObstacleVertex={onInsertObstacleVertex}
            onDeleteObstacleVertex={onDeleteObstacleVertex}
            onStartExistingFeatureDrag={startExistingFeatureDrag}
            onStartObstacleLabelDrag={startObstacleLabelDrag}
            onStartExistingFeatureLabelDrag={startExistingFeatureLabelDrag}
            onStartLotVertexDrag={startLotVertexDrag}
          />
        )}

        <PlacementsLayer
          placements={activeScenario.plantPlacements}
          gardenBeds={activeScenario.gardenBeds}
          speciesMap={speciesMap}
          diagnosticsById={diagnosticsById}
          colorMode={plantColorMode}
          canopyViewMode={canopyViewMode}
          activeTab={activeTab}
          showPlantLabels={showPlantLabels}
          hoveredPlacementId={hoveredEntity?.kind === 'placement' ? hoveredEntity.id : null}
          selectedPlacementId={selectedPlacementId}
          draggingPlacementId={drag?.type === 'plant-placement' ? drag.placementId : null}
          armedSpecies={armedSpecies}
          hoverWorld={hoverWorld}
          sunMapGrid={sunMapGrid}
          onStartPlacementDrag={handleStartPlacementDrag}
          onHoverPlacement={handleHoverPlacement}
        />

        {activeTab === 'site-review' && surveyComparisonMode !== 'original-survey' && (
          <SitePhotosLayer
            sitePhotos={site.sitePhotos}
            selectedPhotoId={selectedPhotoId}
            rotatingPhotoId={drag?.type === 'photo-rotate' ? drag.photoId : null}
            worldUnitsPerPixel={worldUnitsPerPixel}
            onSelectPhoto={handleSelectPhotoInLayer}
            onPinPointerDown={handlePinPointerDown}
            onRotatePointerDown={handleRotatePhotoPointerDown}
            onNudgeHeading={handleNudgePhotoHeading}
          />
        )}

        <BedHandlesLayer
          selectedBed={selectedBed}
          activeTab={activeTab}
          canvasTool={canvasTool}
          draftPoints={draftPoints}
          hoverWorld={hoverWorld}
          activeVertexIndex={activeVertexIndex}
          draggingHandle={bedDraggingHandle}
          onStartVertexDrag={startVertexDrag}
          onInsertBedVertex={onInsertBedVertex}
          onDeleteBedVertex={handleDeleteBedVertexInLayer}
          onStartCutoutDrag={startCutoutDrag}
          onDeleteBedCutout={onDeleteBedCutout}
        />

        {activeTab === 'site-review' && surveyComparisonMode !== 'original-survey' && (
          <SlopeZoneHandlesLayer
            selectedZone={selectedSlopeZone}
            interactive={siteFixturesInteractive}
            draggingVertexIndex={slopeDraggingVertexIndex}
            onStartVertexDrag={startSlopeZoneVertexDrag}
            onInsertVertex={onInsertSlopeZoneVertex}
            onDeleteVertex={onDeleteSlopeZoneVertex}
          />
        )}

        {/* Draft Obstacle / Slope Zone Preview (Site Review) */}
        {activeTab === 'site-review' &&
          (canvasTool === 'draw-obstacle' || canvasTool === 'draw-slope-zone') &&
          draftPoints.length > 0 && (
            <g
              data-layer={
                canvasTool === 'draw-slope-zone' ? 'draft-slope-zone' : 'draft-obstacle'
              }
              pointerEvents="none"
            >
              <polyline
                points={[...draftPoints, ...(hoverWorld ? [hoverWorld] : [])]
                  .map((p) => `${p.x},${p.y}`)
                  .join(' ')}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={0.4}
                strokeDasharray="1.4 0.9"
              />
              {draftPoints.length >= 3 && (
                <polygon
                  points={draftPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="var(--accent)"
                  fillOpacity={0.18}
                  stroke="none"
                />
              )}
              {draftPoints.map((pt, idx) => {
                const r = idx === 0 ? 1.1 : 0.85;
                return (
                  <React.Fragment key={`draft-obs-${idx}`}>
                    {idx === 0 && <HandleCircleHalo cx={pt.x} cy={pt.y} r={r} />}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={r}
                      fill={idx === 0 ? 'var(--accent)' : '#F7F5EE'}
                      fillOpacity={HANDLE_FILL_OPACITY}
                      stroke="var(--accent)"
                      strokeOpacity={HANDLE_STROKE_OPACITY}
                      strokeWidth={0.28}
                    />
                    <HandleCenterDot cx={pt.x} cy={pt.y} color="var(--accent)" r={0.18} />
                  </React.Fragment>
                );
              })}
            </g>
          )}

        {/* 2-Point Scale Calibration Ruler (Site Review) */}
        {activeTab === 'site-review' && showCalibrationRuler && (
          <g data-layer="calibration-ruler">
            <line
              x1={site.calibration.p1.x}
              y1={site.calibration.p1.y}
              x2={site.calibration.p2.x}
              y2={site.calibration.p2.y}
              stroke="#B85D3B"
              strokeWidth={0.45}
              strokeDasharray="1.6 0.9"
              pointerEvents="none"
            />
            <rect
              x={rulerMidX - 6.5}
              y={rulerMidY - 3.2}
              width={13}
              height={2.6}
              rx={0.6}
              fill="#F7F5EE"
              stroke="#B85D3B"
              strokeWidth={0.24}
              pointerEvents="none"
            />
            <text
              x={rulerMidX}
              y={rulerMidY - 1.45}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#1C3429"
              fontFamily="var(--font-mono)"
              fontSize={1.45}
              fontWeight={700}
              pointerEvents="none"
            >
              {formatLength(site.calibration.knownDistanceFt, units, 0)}
            </text>

            {(['p1', 'p2'] as const).map((which) => {
              const pt = site.calibration[which];
              const isDraggingPoint =
                drag?.type === 'calibration-point' && drag.which === which;
              return (
                <React.Fragment key={`cal-${which}`}>
                  <HandleCircleHalo cx={pt.x} cy={pt.y} r={1.35} isDragging={isDraggingPoint} />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={1.35}
                    fill="#B85D3B"
                    fillOpacity={getHandleFillOpacity(isDraggingPoint)}
                    stroke="#B85D3B"
                    strokeOpacity={getHandleStrokeOpacity(isDraggingPoint)}
                    strokeWidth={0.35}
                    pointerEvents="all"
                    data-dragging={isDraggingPoint ? 'true' : undefined}
                    style={{ cursor: 'grab' }}
                    role="button"
                    tabIndex={0}
                    aria-label={
                      which === 'p1' ? 'Scale ruler start point' : 'Scale ruler end point'
                    }
                    onPointerDown={(e) => startCalibrationDrag(which, e)}
                  />
                  <HandleCenterDot cx={pt.x} cy={pt.y} color="#B85D3B" isDragging={isDraggingPoint} />
                </React.Fragment>
              );
            })}
          </g>
        )}

        {activeTab === 'sun-beds' && canvasTool === 'sun-brush' && brushCursorWorld && (
          <g data-layer="sun-brush-cursor" pointerEvents="none">
            {(() => {
              const [r, g, b] = sunHoursToRgba(brushHours, sunDisplayMode);
              return (
                <>
                  <circle
                    cx={brushCursorWorld.x}
                    cy={brushCursorWorld.y}
                    r={brushRadiusFt}
                    fill={`rgba(${r}, ${g}, ${b}, 0.25)`}
                    stroke="#1c3429"
                    strokeWidth={0.28}
                    strokeDasharray="1.2 0.8"
                  />
                  <circle
                    cx={brushCursorWorld.x}
                    cy={brushCursorWorld.y}
                    r={brushRadiusFt * 0.65}
                    fill="none"
                    stroke="#1c3429"
                    strokeOpacity={0.45}
                    strokeWidth={0.18}
                    strokeDasharray="0.7 0.7"
                  />
                </>
              );
            })()}
          </g>
        )}
      </svg>

      <CompassRose northAngleDeg={site.northAngleDeg} />

      <ZoomHud
        zoom={viewport.zoom}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitToView={viewport.fitToView}
      />

      {activeTab === 'planting' &&
        hoveredPlacement &&
        !drag &&
        (() => {
          const pl = activeScenario.plantPlacements.find((p) => p.id === hoveredPlacement.id);
          const sp = pl ? speciesMap.get(pl.speciesId) : undefined;
          if (!pl || !sp) return null;
          return (
            <PlantHoverTooltip
              species={sp}
              diagnostics={diagnosticsById[pl.id]}
              clientX={hoveredPlacement.clientX}
              clientY={hoveredPlacement.clientY}
              containerRect={hoveredPlacement.containerRect}
            />
          );
        })()}
    </div>
  );
});
