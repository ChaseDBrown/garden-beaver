import React, { useEffect, useRef, useState } from 'react';
import { distance, snapPoint } from '../../engine/geometry';
import { sunHoursToRgba } from '../../engine/solarEngine';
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
import { type CanopyViewMode, PlacementsLayer } from './PlacementsLayer';
import { SitePhotosLayer } from './SitePhotosLayer';
import { SlopeZoneHandlesLayer, SlopeZonesLayer } from './SlopeZonesLayer';
import { SunMapLayer } from './SunMapLayer';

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
  onAddExistingFeatureAt?: (pt: Point) => void;
  onMoveSlopeZoneVertex?: (zoneId: string, index: number, pt: Point) => void;
  onInsertSlopeZoneVertex?: (zoneId: string, afterIndex: number, pt: Point) => void;
  onDeleteSlopeZoneVertex?: (zoneId: string, index: number) => void;
  selectedBedId: string | null;
  activeVertexIndex: number | null;
  draftPoints: readonly Point[];
  onCursorMove: (pt: Point | null) => void;
  sunMapGrid?: SunMapGrid;
  showSunMap?: boolean;
  sunDisplayMode?: SunDisplayMode;
  sunTimeframe?: SunTimeframe;
  sunMapOpacity?: number;
  showSlopeZones?: boolean;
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
  | { type: 'plant-placement'; placementId: string }
  | { type: 'calibration-point'; which: 'p1' | 'p2' }
  | { type: 'lot-vertex'; index: number }
  | { type: 'obs-vertex'; obstacleId: string; index: number }
  | { type: 'slope-vertex'; zoneId: string; index: number }
  | { type: 'existing-feature'; featureId: string }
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

export const SiteCanvas: React.FC<SiteCanvasProps> = ({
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
  onAddExistingFeatureAt,
  onMoveSlopeZoneVertex,
  onInsertSlopeZoneVertex,
  onDeleteSlopeZoneVertex,
  selectedBedId,
  activeVertexIndex,
  draftPoints,
  onCursorMove,
  sunMapGrid,
  showSunMap = true,
  sunDisplayMode = 'continuous',
  sunTimeframe = 'growing-season',
  sunMapOpacity = 0.62,
  showSlopeZones = true,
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
  speciesMap = new Map<string, PlantSpecies>(),
  diagnosticsById = {},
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
  const [hoverWorld, setHoverWorld] = useState<Point | null>(null);
  const [isPaintingBrush, setIsPaintingBrush] = useState(false);
  const [brushCursorWorld, setBrushCursorWorld] = useState<Point | null>(null);
  const [hoveredPlacement, setHoveredPlacement] = useState<{
    id: string;
    clientX: number;
    clientY: number;
    containerRect: DOMRect | null;
  } | null>(null);
  const lastBrushPtRef = useRef<Point | null>(null);

  const effectiveSnapStepFt = units === 'imperial' ? gridStepFt : 0.5 / FT_TO_M;
  const fineSnapStepFt = units === 'imperial' ? Math.min(gridStepFt, 0.5) : 0.25 / FT_TO_M;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
  }, [armedSpecies, canvasTool, onCancelDraft, onCancelPlacePhoto, onDisarmSpecies, placingPhotoId]);

  const clampToLot = (pt: Point): Point => ({
    x: Math.round(Math.max(0, Math.min(site.lotWidthFt, pt.x)) * 10) / 10,
    y: Math.round(Math.max(0, Math.min(site.lotHeightFt, pt.y)) * 10) / 10,
  });

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    viewport.zoomByFactor(factor, { x: e.clientX, y: e.clientY });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const wantsPan = canvasTool === 'pan' || e.button === 1 || e.shiftKey;
    if (wantsPan) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY });
      return;
    }

    if (activeTab === 'sun-beds' && canvasTool === 'sun-brush' && e.button === 0 && onPaintSunBrush) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
      const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
      setIsPaintingBrush(true);
      lastBrushPtRef.current = snapped;
      setBrushCursorWorld(snapped);
      onPaintSunBrush(snapped);
      return;
    }

    const isDrawingPolygon =
      (activeTab === 'sun-beds' &&
        (canvasTool === 'draw-bed' || canvasTool === 'draw-cutout')) ||
      (activeTab === 'site-review' &&
        (canvasTool === 'draw-obstacle' || canvasTool === 'draw-slope-zone'));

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

  const handleStartPlacementDrag = (placementId: string, e: React.PointerEvent<SVGGElement>) => {
    if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
    if (armedSpecies) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setHoveredPlacement(null);
    setDrag({ type: 'plant-placement', placementId });
    onSelectPlacement?.(placementId);
  };

  const handleHoverPlacement = (placementId: string | null, clientX: number, clientY: number) => {
    if (!placementId || drag || armedSpecies) {
      setHoveredPlacement(null);
      return;
    }
    setHoveredPlacement({
      id: placementId,
      clientX,
      clientY,
      containerRect: viewport.containerRef.current?.getBoundingClientRect() ?? null,
    });
  };

  const handlePinPointerDown = (photoId: string, e: React.PointerEvent<SVGGElement>) => {
    if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'photo-pin', photoId });
    onSelectSiteItem?.(null);
    onSelectPhoto?.(photoId);
  };

  const handleSelectSiteItem = (item: SelectedSiteItem | null) => {
    if (item) {
      onSelectPhoto?.(null);
    }
    onSelectSiteItem?.(item);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;

    if (drag?.type === 'pan') {
      const dx = e.clientX - drag.lastClientX;
      const dy = e.clientY - drag.lastClientY;
      setDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY });
      viewport.panByPixels(dx, dy);
    }

    const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
    const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
    setHoverWorld(snapped);
    onCursorMove(snapped);

    if (activeTab === 'sun-beds' && canvasTool === 'sun-brush') {
      setBrushCursorWorld(snapped);
      if (isPaintingBrush && onPaintSunBrush) {
        const minStep = Math.max(1, brushRadiusFt * 0.35);
        if (!lastBrushPtRef.current || distance(lastBrushPtRef.current, snapped) >= minStep) {
          lastBrushPtRef.current = snapped;
          onPaintSunBrush(snapped);
        }
      }
    } else if (brushCursorWorld !== null) {
      setBrushCursorWorld(null);
    }

    if (drag?.type === 'photo-pin' && onUpdatePhoto) {
      onUpdatePhoto(drag.photoId, {
        position: clampToLot(snapped),
        manualPosition: true,
        exifClamped: false,
      });
    } else if (drag?.type === 'plant-placement' && onMovePlacement) {
      const plantPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMovePlacement(drag.placementId, plantPt);
    } else if (drag?.type === 'calibration-point') {
      const calPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMoveCalibrationPoint?.(drag.which, calPt);
    } else if (drag?.type === 'lot-vertex') {
      onMoveLotVertex?.(drag.index, snapped);
    } else if (drag?.type === 'obs-vertex') {
      const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMoveObstacleVertex?.(drag.obstacleId, drag.index, vertexPt);
    } else if (drag?.type === 'slope-vertex') {
      const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMoveSlopeZoneVertex?.(drag.zoneId, drag.index, vertexPt);
    } else if (drag?.type === 'existing-feature') {
      const featPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMoveExistingFeature?.(drag.featureId, clampToLot(featPt));
    } else if (drag?.type === 'bed-vertex') {
      const moved =
        drag.moved ||
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 2;
      if (!drag.moved && moved) {
        setDrag({ ...drag, moved: true });
      }
      const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMoveBedVertex(drag.bedId, drag.index, vertexPt);
    } else if (drag?.type === 'cutout-vertex') {
      const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMoveBedCutoutVertex(drag.bedId, drag.cutoutIndex, drag.vertexIndex, vertexPt);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drag) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      if (drag.type === 'bed-vertex') {
        onSelectVertex(drag.index);
        if (!drag.moved) {
          onToggleBedVertexSmooth(drag.bedId, drag.index);
        }
      }
      setDrag(null);
    }
    if (isPaintingBrush) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      setIsPaintingBrush(false);
      lastBrushPtRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    if (!drag && !isPaintingBrush) {
      setHoverWorld(null);
      onCursorMove(null);
      setBrushCursorWorld(null);
      setHoveredPlacement(null);
    }
  };

  const startVertexDrag = (bedId: string, index: number, e: React.PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({
      type: 'bed-vertex',
      bedId,
      index,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
    });
  };

  const startCutoutDrag = (
    bedId: string,
    cutoutIndex: number,
    vertexIndex: number,
    e: React.PointerEvent,
  ) => {
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'cutout-vertex', bedId, cutoutIndex, vertexIndex });
  };

  const startObstacleVertexDrag = (obstacleId: string, index: number, e: React.PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'obs-vertex', obstacleId, index });
  };

  const startSlopeZoneVertexDrag = (zoneId: string, index: number, e: React.PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'slope-vertex', zoneId, index });
  };

  const startExistingFeatureDrag = (featureId: string, e: React.PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'existing-feature', featureId });
  };

  const startLotVertexDrag = (index: number, e: React.PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'lot-vertex', index });
  };

  const startCalibrationDrag = (which: 'p1' | 'p2', e: React.PointerEvent) => {
    e.stopPropagation();
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'calibration-point', which });
  };

  const selectedBed =
    activeScenario.gardenBeds.find((b) => b.id === selectedBedId) ?? null;
  const siteFixturesInteractive = activeTab === 'site-review' && canvasTool === 'select';
  const selectedSlopeZone =
    selectedSiteItem?.kind === 'slope-zone'
      ? (site.slopeZones.find((z) => z.id === selectedSiteItem.id) ?? null)
      : null;

  const isPanning = drag?.type === 'pan';
  const containerWidthPx =
    viewport.containerRef.current?.getBoundingClientRect().width || 1000;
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
          propertySurvey={
            activeTab === 'site-review' &&
            surveyComparisonMode === 'original-survey' &&
            site.propertySurvey
              ? {
                  ...site.propertySurvey,
                  visible: true,
                  opacity: Math.max(0.88, site.propertySurvey.opacity),
                }
              : site.propertySurvey
          }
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

        {((activeTab === 'sun-beds' && showSlopeZones) ||
          (activeTab === 'site-review' && surveyComparisonMode !== 'original-survey')) && (
          <SlopeZonesLayer
            slopeZones={site.slopeZones}
            interactive={siteFixturesInteractive}
            selectedSlopeZoneId={selectedSlopeZone?.id ?? null}
            translucentOverlay={isSurveyOverlayVisible}
            onSelectSlopeZone={(id) => handleSelectSiteItem({ kind: 'slope-zone', id })}
          />
        )}

        <BedsLayer
          gardenBeds={activeScenario.gardenBeds}
          selectedBedId={selectedBedId}
          activeTab={activeTab}
          canvasTool={canvasTool}
          units={units}
          onSelectBed={(id) => {
            onSelectBed(id);
            onSelectVertex(null);
          }}
        />

        {(activeTab !== 'site-review' || surveyComparisonMode !== 'original-survey') && (
          <FixturesLayer
            lotBoundary={site.lotBoundary}
            obstacles={site.obstacles}
            existingFeatures={site.existingFeatures}
            featureStatuses={activeScenario.featureStatuses}
            activeTab={activeTab}
            canvasTool={canvasTool}
            selectedSiteItem={selectedSiteItem}
            translucentOverlay={isSurveyOverlayVisible}
            onSelectSiteItem={handleSelectSiteItem}
            onStartObstacleVertexDrag={startObstacleVertexDrag}
            onInsertObstacleVertex={onInsertObstacleVertex}
            onDeleteObstacleVertex={onDeleteObstacleVertex}
            onStartExistingFeatureDrag={startExistingFeatureDrag}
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
            worldUnitsPerPixel={worldUnitsPerPixel}
            onSelectPhoto={(photoId) => {
              onSelectSiteItem?.(null);
              onSelectPhoto?.(photoId);
            }}
            onPinPointerDown={handlePinPointerDown}
          />
        )}

        <BedHandlesLayer
          selectedBed={selectedBed}
          activeTab={activeTab}
          canvasTool={canvasTool}
          draftPoints={draftPoints}
          hoverWorld={hoverWorld}
          activeVertexIndex={activeVertexIndex}
          onStartVertexDrag={startVertexDrag}
          onInsertBedVertex={onInsertBedVertex}
          onDeleteBedVertex={(bedId, index) => {
            onDeleteBedVertex(bedId, index);
            onSelectVertex(null);
          }}
          onStartCutoutDrag={startCutoutDrag}
          onDeleteBedCutout={onDeleteBedCutout}
        />

        {activeTab === 'site-review' && surveyComparisonMode !== 'original-survey' && (
          <SlopeZoneHandlesLayer
            selectedZone={selectedSlopeZone}
            interactive={siteFixturesInteractive}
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
              {draftPoints.map((pt, idx) => (
                <circle
                  key={`draft-obs-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={idx === 0 ? 1.1 : 0.85}
                  fill={idx === 0 ? 'var(--accent)' : '#F7F5EE'}
                  stroke={idx === 0 ? '#FFFFFF' : 'var(--accent)'}
                  strokeWidth={0.28}
                />
              ))}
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
              return (
                <circle
                  key={`cal-${which}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={1.35}
                  fill="#B85D3B"
                  stroke="#FFFFFF"
                  strokeWidth={0.35}
                  style={{ cursor: 'grab' }}
                  role="button"
                  tabIndex={0}
                  aria-label={
                    which === 'p1' ? 'Scale ruler start point' : 'Scale ruler end point'
                  }
                  onPointerDown={(e) => startCalibrationDrag(which, e)}
                />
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
        onZoomIn={() => viewport.zoomByFactor(1.2)}
        onZoomOut={() => viewport.zoomByFactor(1 / 1.2)}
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
};
