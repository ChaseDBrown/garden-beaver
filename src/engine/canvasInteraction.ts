import {
  computeSiteBounds,
  distance,
  pointInBed,
  pointInPolygon,
  polygonLabelAnchor,
  snapPoint,
  type SiteBounds,
} from './geometry';
import type {
  BedDraggingHandle,
  FixtureDraggingHandle,
} from '../components/canvas/handleStyles';
import type { CanopyViewMode } from '../components/canvas/PlacementsLayer';
import type { SurveyComparisonMode } from '../components/overlays/SiteReviewDrawer';
import type { ProjectAction } from '../state/projectModel';
import type {
  CanvasTool,
  DesignScenario,
  GardenBed,
  PlantSpecies,
  Point,
  SiteBase,
  SlopeZone,
  SunOverrideStroke,
  UnitSystem,
  WorkflowTab,
} from '../types/domain';
import { normalizeDegrees } from '../utils/exif';
import { FT_TO_M } from '../utils/units';

export const MIN_ZOOM = 0.65;
export const MAX_ZOOM = 4.0;
export const DEFAULT_VIEW_PADDING_FT = 10;

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

export function computeFitViewBox(
  bounds: SiteBounds,
  containerWidth: number,
  containerHeight: number,
  paddingFt = DEFAULT_VIEW_PADDING_FT,
  leftInsetPx = 0,
): ViewBox {
  const paddedW = Math.max(20, bounds.width + paddingFt * 2);
  const paddedH = Math.max(20, bounds.height + paddingFt * 2);
  const centerX = bounds.minX + bounds.width / 2;
  const centerY = bounds.minY + bounds.height / 2;

  if (containerWidth <= 0 || containerHeight <= 0) {
    return {
      x: centerX - paddedW / 2,
      y: centerY - paddedH / 2,
      width: paddedW,
      height: paddedH,
    };
  }

  const effectiveInset =
    containerWidth > leftInsetPx + 240 ? Math.max(0, leftInsetPx) : 0;
  const availableWidth = containerWidth - effectiveInset;
  const containerAspect = availableWidth / containerHeight;
  const boundsAspect = paddedW / paddedH;

  let width = paddedW;
  let height = paddedH;
  if (containerAspect > boundsAspect) {
    width = paddedH * containerAspect;
  } else {
    height = paddedW / containerAspect;
  }

  const fullWidth = width * (containerWidth / availableWidth);
  const centerFracX = (effectiveInset + availableWidth / 2) / containerWidth;

  return {
    x: centerX - centerFracX * fullWidth,
    y: centerY - height / 2,
    width: fullWidth,
    height,
  };
}

export function computeZoomAtCursor(
  currentView: ViewBox,
  baseWidth: number,
  baseHeight: number,
  targetZoom: number,
  cursorFracX: number,
  cursorFracY: number,
): { viewBox: ViewBox; zoom: number } {
  const zoom = clampZoom(targetZoom);
  const newWidth = baseWidth / zoom;
  const newHeight = baseHeight / zoom;
  const anchorWorldX = currentView.x + cursorFracX * currentView.width;
  const anchorWorldY = currentView.y + cursorFracY * currentView.height;

  return {
    zoom,
    viewBox: {
      x: anchorWorldX - cursorFracX * newWidth,
      y: anchorWorldY - cursorFracY * newHeight,
      width: newWidth,
      height: newHeight,
    },
  };
}

export function panViewBox(
  currentView: ViewBox,
  deltaPxX: number,
  deltaPxY: number,
  containerWidth: number,
  containerHeight: number,
): ViewBox {
  if (containerWidth <= 0 || containerHeight <= 0) return currentView;
  const worldDx = (deltaPxX / containerWidth) * currentView.width;
  const worldDy = (deltaPxY / containerHeight) * currentView.height;
  return {
    ...currentView,
    x: currentView.x - worldDx,
    y: currentView.y - worldDy,
  };
}

export function clientToWorld(
  clientX: number,
  clientY: number,
  rect: ViewportRect,
  viewBox: ViewBox,
): Point {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: viewBox.x, y: viewBox.y };
  }
  const fracX = (clientX - rect.left) / rect.width;
  const fracY = (clientY - rect.top) / rect.height;
  return {
    x: viewBox.x + fracX * viewBox.width,
    y: viewBox.y + fracY * viewBox.height,
  };
}

export function computeCanvasBounds(
  site: Pick<SiteBase, 'lotWidthFt' | 'lotHeightFt' | 'lotBoundary'>,
  activeTab: WorkflowTab,
  surveyComparisonMode: SurveyComparisonMode,
): SiteBounds {
  if (
    activeTab === 'site-review' &&
    surveyComparisonMode === 'extracted-base' &&
    site.lotBoundary.length >= 3
  ) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of site.lotBoundary) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    if (maxX > minX && maxY > minY) {
      return {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX,
        height: maxY - minY,
      };
    }
  }
  return computeSiteBounds(site.lotWidthFt, site.lotHeightFt, site.lotBoundary);
}

export type DragState =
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

export type HoveredEntity = {
  kind: 'placement' | 'existing' | 'obstacle' | 'bed' | 'slope-zone';
  id: string;
} | null;

export interface HoveredPlacementTooltip {
  id: string;
  clientX: number;
  clientY: number;
  containerRect: DOMRect | null;
}

export interface CanvasHoverState {
  hoverWorld: Point | null;
  brushCursorWorld: Point | null;
  hoveredEntity: HoveredEntity;
  hoveredPlacement: HoveredPlacementTooltip | null;
}

export interface CanvasDragVisuals {
  isDragging: boolean;
  isPanning: boolean;
  isPaintingBrush: boolean;
  draggingLabel: { kind: 'obstacle'; id: string } | { kind: 'existing'; id: string } | null;
  fixtureDraggingHandle: FixtureDraggingHandle;
  bedDraggingHandle: BedDraggingHandle;
  slopeDraggingVertexIndex: number | null;
  draggingPlacementId: string | null;
  rotatingPhotoId: string | null;
  draggingCalibrationPoint: 'p1' | 'p2' | null;
}

export function computeSnapSteps(
  units: UnitSystem,
  gridStepFt: number,
): { effectiveSnapStepFt: number; fineSnapStepFt: number } {
  return {
    effectiveSnapStepFt: units === 'imperial' ? gridStepFt : 0.5 / FT_TO_M,
    fineSnapStepFt: units === 'imperial' ? Math.min(gridStepFt, 0.5) : 0.25 / FT_TO_M,
  };
}

export function clampPointToLot(
  site: Pick<SiteBase, 'lotWidthFt' | 'lotHeightFt'>,
  pt: Point,
): Point {
  return {
    x: Math.round(Math.max(0, Math.min(site.lotWidthFt, pt.x)) * 10) / 10,
    y: Math.round(Math.max(0, Math.min(site.lotHeightFt, pt.y)) * 10) / 10,
  };
}

export function isPolygonDrawingTool(
  activeTab: WorkflowTab,
  canvasTool: CanvasTool,
): boolean {
  return (
    (activeTab === 'sun-beds' &&
      (canvasTool === 'draw-bed' || canvasTool === 'draw-cutout')) ||
    (activeTab === 'site-review' &&
      (canvasTool === 'draw-obstacle' || canvasTool === 'draw-slope-zone'))
  );
}

export function isDraftCancelableTool(canvasTool: CanvasTool): boolean {
  return (
    canvasTool === 'draw-bed' ||
    canvasTool === 'draw-cutout' ||
    canvasTool === 'draw-obstacle' ||
    canvasTool === 'draw-slope-zone' ||
    canvasTool === 'add-existing'
  );
}

export function createSunOverrideStroke(
  pt: Point,
  brushRadiusFt: number,
  brushHours: number,
): SunOverrideStroke {
  return {
    id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    x: pt.x,
    y: pt.y,
    radiusFt: brushRadiusFt,
    hours: brushHours,
  };
}

export function findHoveredEntity(params: {
  pt: Point;
  activeTab: WorkflowTab;
  activeScenario: DesignScenario;
  site: SiteBase;
  speciesMap: ReadonlyMap<string, PlantSpecies>;
  canopyViewMode: CanopyViewMode;
  surveyComparisonMode: SurveyComparisonMode;
  renderSlopeZones: boolean;
}): HoveredEntity {
  const {
    pt,
    activeTab,
    activeScenario,
    site,
    speciesMap,
    canopyViewMode,
    surveyComparisonMode,
    renderSlopeZones,
  } = params;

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

  const fixturesVisible =
    activeTab !== 'site-review' || surveyComparisonMode !== 'original-survey';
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
}

export function computeDragVisuals(
  drag: DragState | null,
  isPaintingBrush: boolean,
  selectedBed: GardenBed | null,
  selectedSlopeZone: SlopeZone | null,
): CanvasDragVisuals {
  const draggingLabel =
    drag?.type === 'obs-label'
      ? ({ kind: 'obstacle', id: drag.obstacleId } as const)
      : drag?.type === 'feature-label'
        ? ({ kind: 'existing', id: drag.featureId } as const)
        : null;

  let fixtureDraggingHandle: FixtureDraggingHandle = null;
  if (drag?.type === 'lot-vertex') {
    fixtureDraggingHandle = { kind: 'lot', index: drag.index };
  } else if (drag?.type === 'obs-vertex') {
    fixtureDraggingHandle = {
      kind: 'obstacle',
      obstacleId: drag.obstacleId,
      index: drag.index,
    };
  }

  let bedDraggingHandle: BedDraggingHandle = null;
  if (drag?.type === 'bed-vertex' && selectedBed && drag.bedId === selectedBed.id) {
    bedDraggingHandle = { kind: 'bed-vertex', index: drag.index };
  } else if (drag?.type === 'cutout-vertex' && selectedBed && drag.bedId === selectedBed.id) {
    bedDraggingHandle = {
      kind: 'cutout-vertex',
      cutoutIndex: drag.cutoutIndex,
      vertexIndex: drag.vertexIndex,
    };
  }

  const slopeDraggingVertexIndex =
    drag?.type === 'slope-vertex' && selectedSlopeZone && drag.zoneId === selectedSlopeZone.id
      ? drag.index
      : null;

  return {
    isDragging: drag !== null,
    isPanning: drag?.type === 'pan',
    isPaintingBrush,
    draggingLabel,
    fixtureDraggingHandle,
    bedDraggingHandle,
    slopeDraggingVertexIndex,
    draggingPlacementId: drag?.type === 'plant-placement' ? drag.placementId : null,
    rotatingPhotoId: drag?.type === 'photo-rotate' ? drag.photoId : null,
    draggingCalibrationPoint: drag?.type === 'calibration-point' ? drag.which : null,
  };
}

export interface DragStepResult {
  action?: ProjectAction;
  dispatchKey?: string;
  panDelta?: { dx: number; dy: number };
}

export function computeDragStep(params: {
  activeDrag: DragState;
  rawWorld: Point;
  clientX: number;
  clientY: number;
  site: SiteBase;
  snapToGrid: boolean;
  effectiveSnapStepFt: number;
  fineSnapStepFt: number;
}): DragStepResult {
  const {
    activeDrag,
    rawWorld,
    clientX,
    clientY,
    site,
    snapToGrid,
    effectiveSnapStepFt,
    fineSnapStepFt,
  } = params;

  if (activeDrag.type === 'pan') {
    const dx = clientX - activeDrag.lastClientX;
    const dy = clientY - activeDrag.lastClientY;
    activeDrag.lastClientX = clientX;
    activeDrag.lastClientY = clientY;
    if (dx !== 0 || dy !== 0) {
      return { panDelta: { dx, dy } };
    }
    return {};
  }

  const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);

  if (activeDrag.type === 'photo-pin') {
    const pt = clampPointToLot(site, snapped);
    return {
      dispatchKey: `${pt.x},${pt.y}`,
      action: {
        type: 'UPDATE_SITE_PHOTO',
        photoId: activeDrag.photoId,
        patch: {
          position: pt,
          manualPosition: true,
          exifClamped: false,
        },
      },
    };
  }

  if (activeDrag.type === 'photo-rotate') {
    const photo = site.sitePhotos.find((p) => p.id === activeDrag.photoId);
    if (!photo) return {};
    const dx = rawWorld.x - photo.position.x;
    const dy = rawWorld.y - photo.position.y;
    if (Math.hypot(dx, dy) <= 0.01) return {};
    const deg = Math.round(normalizeDegrees((Math.atan2(dx, -dy) * 180) / Math.PI)) % 360;
    return {
      dispatchKey: `${deg}`,
      action: {
        type: 'UPDATE_SITE_PHOTO',
        photoId: activeDrag.photoId,
        patch: { headingDeg: deg },
      },
    };
  }

  if (activeDrag.type === 'plant-placement') {
    const plantPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
    return {
      dispatchKey: `${plantPt.x},${plantPt.y}`,
      action: {
        type: 'MOVE_PLANT_PLACEMENT',
        placementId: activeDrag.placementId,
        point: plantPt,
      },
    };
  }

  if (activeDrag.type === 'calibration-point') {
    const calPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
    return {
      dispatchKey: `${calPt.x},${calPt.y}`,
      action: {
        type: 'MOVE_CALIBRATION_POINT',
        which: activeDrag.which,
        point: calPt,
      },
    };
  }

  if (activeDrag.type === 'lot-vertex') {
    return {
      dispatchKey: `${snapped.x},${snapped.y}`,
      action: {
        type: 'MOVE_LOT_VERTEX',
        index: activeDrag.index,
        point: snapped,
      },
    };
  }

  if (activeDrag.type === 'obs-vertex') {
    const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
    return {
      dispatchKey: `${vertexPt.x},${vertexPt.y}`,
      action: {
        type: 'MOVE_OBSTACLE_VERTEX',
        obstacleId: activeDrag.obstacleId,
        index: activeDrag.index,
        point: vertexPt,
      },
    };
  }

  if (activeDrag.type === 'slope-vertex') {
    const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
    return {
      dispatchKey: `${vertexPt.x},${vertexPt.y}`,
      action: {
        type: 'MOVE_SLOPE_ZONE_VERTEX',
        zoneId: activeDrag.zoneId,
        index: activeDrag.index,
        point: vertexPt,
      },
    };
  }

  if (activeDrag.type === 'existing-feature') {
    const featPt = clampPointToLot(site, snapPoint(rawWorld, snapToGrid, fineSnapStepFt));
    return {
      dispatchKey: `${featPt.x},${featPt.y}`,
      action: {
        type: 'UPDATE_EXISTING_FEATURE',
        featureId: activeDrag.featureId,
        patch: { center: featPt },
      },
    };
  }

  if (activeDrag.type === 'obs-label') {
    const obs = site.obstacles.find((o) => o.id === activeDrag.obstacleId);
    if (!obs) return {};
    const anchor = polygonLabelAnchor(obs.points);
    const candidate = {
      x: anchor.x + activeDrag.startOffset.x + (rawWorld.x - activeDrag.startWorld.x),
      y: anchor.y + activeDrag.startOffset.y + (rawWorld.y - activeDrag.startWorld.y),
    };
    const clamped = clampPointToLot(site, candidate);
    const nextOffset = {
      x: Math.round((clamped.x - anchor.x) * 10) / 10,
      y: Math.round((clamped.y - anchor.y) * 10) / 10,
    };
    return {
      dispatchKey: `${nextOffset.x},${nextOffset.y}`,
      action: {
        type: 'UPDATE_OBSTACLE',
        obstacleId: activeDrag.obstacleId,
        patch: { labelOffset: nextOffset },
      },
    };
  }

  if (activeDrag.type === 'feature-label') {
    const feat = site.existingFeatures.find((f) => f.id === activeDrag.featureId);
    if (!feat) return {};
    const anchor = {
      x: feat.center.x,
      y: feat.center.y + feat.canopyRadiusFt + 1.65,
    };
    const candidate = {
      x: anchor.x + activeDrag.startOffset.x + (rawWorld.x - activeDrag.startWorld.x),
      y: anchor.y + activeDrag.startOffset.y + (rawWorld.y - activeDrag.startWorld.y),
    };
    const clamped = clampPointToLot(site, candidate);
    const nextOffset = {
      x: Math.round((clamped.x - anchor.x) * 10) / 10,
      y: Math.round((clamped.y - anchor.y) * 10) / 10,
    };
    return {
      dispatchKey: `${nextOffset.x},${nextOffset.y}`,
      action: {
        type: 'UPDATE_EXISTING_FEATURE',
        featureId: activeDrag.featureId,
        patch: { labelOffset: nextOffset },
      },
    };
  }

  if (activeDrag.type === 'bed-vertex') {
    if (
      !activeDrag.moved &&
      Math.hypot(clientX - activeDrag.startClientX, clientY - activeDrag.startClientY) > 2
    ) {
      activeDrag.moved = true;
    }
    const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
    return {
      dispatchKey: `${vertexPt.x},${vertexPt.y}`,
      action: {
        type: 'MOVE_BED_VERTEX',
        bedId: activeDrag.bedId,
        index: activeDrag.index,
        point: vertexPt,
      },
    };
  }

  if (activeDrag.type === 'cutout-vertex') {
    const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
    return {
      dispatchKey: `${vertexPt.x},${vertexPt.y}`,
      action: {
        type: 'MOVE_BED_CUTOUT_VERTEX',
        bedId: activeDrag.bedId,
        cutoutIndex: activeDrag.cutoutIndex,
        vertexIndex: activeDrag.vertexIndex,
        point: vertexPt,
      },
    };
  }

  return {};
}

export function computeSvgClasses(canvasTool: CanvasTool, isPanning: boolean): string {
  return ['site-svg', canvasTool === 'pan' ? 'pan-mode' : '', isPanning ? 'panning' : '']
    .filter(Boolean)
    .join(' ');
}
