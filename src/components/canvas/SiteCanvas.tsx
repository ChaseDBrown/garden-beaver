import React, { useCallback, useMemo } from 'react';
import { sunHoursToRgba } from '../../engine/solarEngine';
import type { CursorStore } from '../../utils/cursorStore';
import { normalizeDegrees } from '../../utils/exif';
import { useCanvasInteraction } from '../../hooks/useCanvasInteraction';
import type { ProjectDispatch } from '../../state/projectModel';
import type {
  CanvasTool,
  ClearanceSettings,
  DesignScenario,
  PlacementDiagnostics,
  PlantColorMode,
  PlantSpecies,
  Point,
  SelectedSiteItem,
  SiteBase,
  SunDisplayMode,
  SunMapGrid,
  SunTimeframe,
  UnitSystem,
  WorkflowTab,
} from '../../types/domain';
import { formatLength } from '../../utils/units';
import { PlantHoverTooltip } from '../overlays/PlantHoverTooltip';
import type { SurveyComparisonMode } from '../overlays/SiteReviewDrawer';
import { BedHandlesLayer, BedsLayer } from './BedsLayer';
import { CompassRose, ZoomHud } from './CanvasHud';
import { FixturesLayer } from './FixturesLayer';
import { GridAndSurveyLayer } from './GridAndSurveyLayer';
import { HandleCenterDot, HandleCircleHalo } from './HandleMarks';
import {
  getHandleFillOpacity,
  getHandleStrokeOpacity,
  HANDLE_FILL_OPACITY,
  HANDLE_STROKE_OPACITY,
} from './handleStyles';
import { type CanopyViewMode, PlacementsLayer } from './PlacementsLayer';
import { RulersLayer } from './RulersLayer';
import { SitePhotosLayer } from './SitePhotosLayer';
import { SlopeZoneHandlesLayer, SlopeZonesCuesLayer, SlopeZonesLayer } from './SlopeZonesLayer';
import { SunMapLayer } from './SunMapLayer';

const EMPTY_SPECIES_MAP: ReadonlyMap<string, PlantSpecies> = new Map<string, PlantSpecies>();
const EMPTY_DIAGNOSTICS: Readonly<Record<string, PlacementDiagnostics>> = {};

export interface SiteCanvasProps {
  site: SiteBase;
  activeScenario: DesignScenario;
  activeTab: WorkflowTab;
  units: UnitSystem;
  snapToGrid: boolean;
  gridStepFt: number;
  canvasTool: CanvasTool;
  dispatch: ProjectDispatch;
  fitViewTrigger?: number;
  surveyAssetUrl?: string;
  surveyComparisonMode?: SurveyComparisonMode;
  showCalibrationRuler?: boolean;
  selectedPhotoId?: string | null;
  placingPhotoId?: string | null;
  onSelectPhoto?: (photoId: string | null) => void;
  onPlacePhotoAt?: (photoId: string, pt: Point) => void;
  onCancelPlacePhoto?: () => void;
  selectedSiteItem?: SelectedSiteItem | null;
  onSelectSiteItem?: (item: SelectedSiteItem | null) => void;
  selectedBedId: string | null;
  activeVertexIndex: number | null;
  draftPoints: readonly Point[];
  draftPointSmooth?: readonly boolean[];
  drawBedSmooth?: boolean;
  onCursorMove?: (pt: Point | null) => void;
  cursorStore?: CursorStore;
  onDragStateChange?: (dragging: boolean) => void;
  sunMapGrid?: SunMapGrid;
  showSunMap?: boolean;
  showGrid?: boolean;
  sunDisplayMode?: SunDisplayMode;
  sunTimeframe?: SunTimeframe;
  sunMapOpacity?: number;
  showSlopeZones?: boolean;
  showRulers?: boolean;
  showPlantLabels?: boolean;
  showStructureLabels?: boolean;
  showAreaLabels?: boolean;
  brushRadiusFt?: number;
  brushHours?: number;
  onSelectBed: (bedId: string | null) => void;
  onSelectVertex: (index: number | null) => void;
  speciesMap?: ReadonlyMap<string, PlantSpecies>;
  diagnosticsById?: Readonly<Record<string, PlacementDiagnostics>>;
  clearanceSettings?: ClearanceSettings;
  plantColorMode?: PlantColorMode;
  canopyViewMode?: CanopyViewMode;
  selectedPlacementId?: string | null;
  selectedRulerId?: string | null;
  armedSpecies?: PlantSpecies | null;
  onSelectPlacement?: (placementId: string | null) => void;
  onSelectRuler?: (rulerId: string | null) => void;
  onPlaceArmedPlant?: (pt: Point) => void;
  onDisarmSpecies?: () => void;
}

export const SiteCanvas: React.FC<SiteCanvasProps> = React.memo(({
  site,
  activeScenario,
  activeTab,
  units,
  snapToGrid,
  gridStepFt,
  canvasTool,
  dispatch,
  fitViewTrigger = 0,
  surveyAssetUrl,
  surveyComparisonMode = 'overlay',
  showCalibrationRuler = true,
  selectedPhotoId = null,
  placingPhotoId = null,
  onSelectPhoto,
  onPlacePhotoAt,
  onCancelPlacePhoto,
  selectedSiteItem = null,
  onSelectSiteItem,
  selectedBedId,
  activeVertexIndex,
  draftPoints,
  draftPointSmooth,
  drawBedSmooth = true,
  onCursorMove,
  cursorStore,
  onDragStateChange,
  sunMapGrid,
  showSunMap = true,
  showGrid = true,
  sunDisplayMode = 'continuous',
  sunTimeframe = 'growing-season',
  sunMapOpacity = 0.62,
  showSlopeZones = true,
  showRulers = true,
  showPlantLabels = false,
  showStructureLabels = false,
  showAreaLabels = false,
  brushRadiusFt = 6,
  brushHours = 6,
  onSelectBed,
  onSelectVertex,
  speciesMap = EMPTY_SPECIES_MAP,
  diagnosticsById = EMPTY_DIAGNOSTICS,
  clearanceSettings,
  plantColorMode = 'stratum',
  canopyViewMode = 'mature',
  selectedPlacementId = null,
  selectedRulerId = null,
  armedSpecies = null,
  onSelectPlacement,
  onSelectRuler,
  onPlaceArmedPlant,
  onDisarmSpecies,
}) => {
  const renderSlopeZones =
    showSlopeZones && (activeTab !== 'site-review' || surveyComparisonMode !== 'original-survey');

  const selectedBed =
    activeScenario.gardenBeds.find((b) => b.id === selectedBedId) ?? null;
  const selectedSlopeZone =
    selectedSiteItem?.kind === 'slope-zone'
      ? (site.slopeZones.find((z) => z.id === selectedSiteItem.id) ?? null)
      : null;

  const { viewport, handlers, cursor, hoverState, dragVisuals } = useCanvasInteraction({
    site,
    activeScenario,
    activeTab,
    units,
    snapToGrid,
    gridStepFt,
    canvasTool,
    dispatch,
    surveyComparisonMode,
    renderSlopeZones,
    selectedBed,
    selectedSlopeZone,
    draftPoints,
    placingPhotoId,
    armedSpecies,
    speciesMap,
    canopyViewMode,
    brushRadiusFt,
    brushHours,
    fitViewTrigger,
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
  });

  const handleNudgePhotoHeading = useCallback(
    (photoId: string, deltaDeg: number) => {
      const photo = site.sitePhotos.find((p) => p.id === photoId);
      if (!photo) return;
      const nextHeading = Math.round(normalizeDegrees(photo.headingDeg + deltaDeg)) % 360;
      dispatch({
        type: 'UPDATE_SITE_PHOTO',
        photoId,
        patch: { headingDeg: nextHeading },
      });
    },
    [dispatch, site.sitePhotos],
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
      dispatch({ type: 'DELETE_BED_VERTEX', bedId, index });
      onSelectVertex(null);
    },
    [dispatch, onSelectVertex],
  );

  const handleInsertObstacleVertex = useCallback(
    (obstacleId: string, afterIndex: number, point: Point) =>
      dispatch({ type: 'INSERT_OBSTACLE_VERTEX', obstacleId, afterIndex, point }),
    [dispatch],
  );
  const handleDeleteObstacleVertex = useCallback(
    (obstacleId: string, index: number) =>
      dispatch({ type: 'DELETE_OBSTACLE_VERTEX', obstacleId, index }),
    [dispatch],
  );
  const handleInsertBedVertex = useCallback(
    (bedId: string, afterIndex: number, point: Point) =>
      dispatch({ type: 'INSERT_BED_VERTEX', bedId, afterIndex, point }),
    [dispatch],
  );
  const handleDeleteBedCutout = useCallback(
    (bedId: string, cutoutIndex: number) =>
      dispatch({ type: 'DELETE_BED_CUTOUT', bedId, cutoutIndex }),
    [dispatch],
  );
  const handleInsertSlopeZoneVertex = useCallback(
    (zoneId: string, afterIndex: number, point: Point) =>
      dispatch({ type: 'INSERT_SLOPE_ZONE_VERTEX', zoneId, afterIndex, point }),
    [dispatch],
  );
  const handleDeleteSlopeZoneVertex = useCallback(
    (zoneId: string, index: number) =>
      dispatch({ type: 'DELETE_SLOPE_ZONE_VERTEX', zoneId, index }),
    [dispatch],
  );
  const handleUpdateRuler = useCallback(
    (rulerId: string, patch: Partial<import('../../types/domain').MeasurementRuler>) =>
      dispatch({ type: 'UPDATE_RULER', rulerId, patch }),
    [dispatch],
  );

  const siteFixturesInteractive = activeTab === 'site-review' && canvasTool === 'select';
  const rulerMidX = (site.calibration.p1.x + site.calibration.p2.x) / 2;
  const rulerMidY = (site.calibration.p1.y + site.calibration.p2.y) / 2;
  const showSurveyUnderlay =
    activeTab === 'site-review' && surveyComparisonMode !== 'extracted-base';
  const isSurveyOverlayVisible =
    showSurveyUnderlay &&
    surveyComparisonMode === 'overlay' &&
    Boolean(site.propertySurvey?.visible && surveyAssetUrl);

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

  const { hoverWorld, brushCursorWorld, hoveredEntity, hoveredPlacement } = hoverState;

  return (
    <div className="canvas-shell" ref={viewport.containerRef}>
      <svg
        ref={viewport.svgRef}
        data-canvas="site-svg"
        className={cursor.svgClassName}
        viewBox={`${viewport.viewBox.x} ${viewport.viewBox.y} ${viewport.viewBox.width} ${viewport.viewBox.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${site.propertyName} calibrated property canvas`}
        onPointerDown={handlers.onPointerDown}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        onPointerCancel={handlers.onPointerCancel}
        onPointerLeave={handlers.onPointerLeave}
        style={cursor.svgStyle}
      >
        <GridAndSurveyLayer
          lotBoundary={site.lotBoundary}
          lotWidthFt={site.lotWidthFt}
          lotHeightFt={site.lotHeightFt}
          viewBox={viewport.viewBox}
          units={units}
          gridStepFt={gridStepFt}
          worldUnitsPerPixel={viewport.worldUnitsPerPixel}
          showGrid={showGrid}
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
            draggingLabel={dragVisuals.draggingLabel}
            draggingHandle={dragVisuals.fixtureDraggingHandle}
            translucentOverlay={isSurveyOverlayVisible}
            onSelectSiteItem={handleSelectSiteItem}
            onStartObstacleVertexDrag={handlers.onStartObstacleVertexDrag}
            onInsertObstacleVertex={handleInsertObstacleVertex}
            onDeleteObstacleVertex={handleDeleteObstacleVertex}
            onStartExistingFeatureDrag={handlers.onStartExistingFeatureDrag}
            onStartObstacleLabelDrag={handlers.onStartObstacleLabelDrag}
            onStartExistingFeatureLabelDrag={handlers.onStartExistingFeatureLabelDrag}
            onStartLotVertexDrag={handlers.onStartLotVertexDrag}
          />
        )}

        <PlacementsLayer
          placements={activeScenario.plantPlacements}
          gardenBeds={activeScenario.gardenBeds}
          speciesMap={speciesMap}
          diagnosticsById={diagnosticsById}
          clearanceSettings={clearanceSettings}
          colorMode={plantColorMode}
          canopyViewMode={canopyViewMode}
          activeTab={activeTab}
          showPlantLabels={showPlantLabels}
          hoveredPlacementId={hoveredEntity?.kind === 'placement' ? hoveredEntity.id : null}
          selectedPlacementId={selectedPlacementId}
          draggingPlacementId={dragVisuals.draggingPlacementId}
          armedSpecies={armedSpecies}
          hoverWorld={hoverWorld}
          sunMapGrid={sunMapGrid}
          onStartPlacementDrag={handlers.onStartPlacementDrag}
          onHoverPlacement={handlers.onHoverPlacement}
        />

        {activeTab === 'planting' && showRulers && (
          <RulersLayer
            rulers={activeScenario.rulers ?? []}
            placements={activeScenario.plantPlacements}
            speciesMap={speciesMap}
            units={units}
            selectedRulerId={selectedRulerId}
            snapToGrid={snapToGrid}
            gridStepFt={gridStepFt}
            interactive={true}
            onSelectRuler={onSelectRuler}
            onUpdateRuler={handleUpdateRuler}
          />
        )}

        {activeTab === 'site-review' && surveyComparisonMode !== 'original-survey' && (
          <SitePhotosLayer
            sitePhotos={site.sitePhotos}
            selectedPhotoId={selectedPhotoId}
            rotatingPhotoId={dragVisuals.rotatingPhotoId}
            worldUnitsPerPixel={viewport.worldUnitsPerPixel}
            onSelectPhoto={handleSelectPhotoInLayer}
            onPinPointerDown={handlers.onPinPointerDown}
            onRotatePointerDown={handlers.onRotatePhotoPointerDown}
            onNudgeHeading={handleNudgePhotoHeading}
          />
        )}

        <BedHandlesLayer
          selectedBed={selectedBed}
          activeTab={activeTab}
          canvasTool={canvasTool}
          draftPoints={draftPoints}
          draftPointSmooth={draftPointSmooth}
          drawBedSmooth={drawBedSmooth}
          hoverWorld={hoverWorld}
          activeVertexIndex={activeVertexIndex}
          draggingHandle={dragVisuals.bedDraggingHandle}
          onStartVertexDrag={handlers.onStartBedVertexDrag}
          onInsertBedVertex={handleInsertBedVertex}
          onDeleteBedVertex={handleDeleteBedVertexInLayer}
          onStartCutoutDrag={handlers.onStartCutoutDrag}
          onDeleteBedCutout={handleDeleteBedCutout}
        />

        {activeTab === 'site-review' && surveyComparisonMode !== 'original-survey' && (
          <SlopeZoneHandlesLayer
            selectedZone={selectedSlopeZone}
            interactive={siteFixturesInteractive}
            draggingVertexIndex={dragVisuals.slopeDraggingVertexIndex}
            onStartVertexDrag={handlers.onStartSlopeZoneVertexDrag}
            onInsertVertex={handleInsertSlopeZoneVertex}
            onDeleteVertex={handleDeleteSlopeZoneVertex}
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
              const isDraggingPoint = dragVisuals.draggingCalibrationPoint === which;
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
                    onPointerDown={(e) => handlers.onStartCalibrationDrag(which, e)}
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
        onZoomIn={viewport.zoomIn}
        onZoomOut={viewport.zoomOut}
        onFitToView={viewport.fitToView}
      />

      {activeTab === 'planting' &&
        hoveredPlacement &&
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
