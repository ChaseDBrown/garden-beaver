import React, { useEffect, useMemo, useState } from 'react';
import { SiteCanvas } from './components/canvas/SiteCanvas';
import { ContextChip } from './components/layout/ContextChip';
import { LeftRail } from './components/layout/LeftRail';
import { StatusFooter } from './components/layout/StatusFooter';
import { BedInspectorPopup } from './components/overlays/BedInspectorPopup';
import { BottomDock, type SunBedsDockPopover } from './components/overlays/BottomDock';
import { ExistingTreesPopup } from './components/overlays/ExistingTreesPopup';
import { SitePhotoInspector } from './components/overlays/SitePhotoInspector';
import { SiteReviewDrawer } from './components/overlays/SiteReviewDrawer';
import { SunControlsPopup } from './components/overlays/SunControlsPopup';
import { computeSiteBounds } from './engine/geometry';
import { computeSunMap } from './engine/solarEngine';
import { useAssetUrls } from './hooks/useAssetUrls';
import { useCanvasViewport } from './hooks/useCanvasViewport';
import { useProjectState } from './state/useProjectState';
import type { Point, SunDisplayMode, SunTimeframe, WorkflowTab } from './types/domain';

export function App(): React.ReactElement {
  const {
    site,
    scenarios,
    activeScenario,
    selectedBed,
    selectedBedId,
    units,
    activeTab,
    siteReviewComplete,
    snapToGrid,
    gridStepFt,
    canvasTool,
    draftPoints,
    selectScenario,
    createScenario,
    duplicateScenario,
    renameScenario,
    deleteScenario,
    setPropertySurvey,
    updatePropertySurvey,
    addSitePhotos,
    updateSitePhoto,
    deleteSitePhoto,
    toggleUnits,
    setActiveTab,
    toggleSnapToGrid,
    setCanvasTool,
    togglePanTool,
    setSiteReviewComplete,
    setFeatureStatus,
    addSunOverrideStroke,
    clearSunOverrides,
    setObstacleHeight,
    setFeatureHeight,
    selectBed,
    addDraftPoint,
    cancelDraft,
    finishDraft,
    updateBed,
    deleteBed,
    moveBedVertex,
    toggleBedVertexSmooth,
    insertBedVertex,
    deleteBedVertex,
    moveBedCutoutVertex,
    deleteBedCutout,
  } = useProjectState();

  const bounds = useMemo(
    () => computeSiteBounds(site.lotWidthFt, site.lotHeightFt, site.lotBoundary),
    [site.lotBoundary, site.lotHeightFt, site.lotWidthFt],
  );
  const viewport = useCanvasViewport(bounds);
  const assetRegistry = useAssetUrls(site);

  const [cursorWorld, setCursorWorld] = useState<Point | null>(null);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [activeVertexIndex, setActiveVertexIndex] = useState<number | null>(null);

  const [showSunMap, setShowSunMap] = useState(true);
  const [sunDisplayMode, setSunDisplayMode] = useState<SunDisplayMode>('continuous');
  const [sunTimeframe, setSunTimeframe] = useState<SunTimeframe>('growing-season');
  const [sunMapOpacity, setSunMapOpacity] = useState(0.62);
  const [showSlopeZones, setShowSlopeZones] = useState(true);
  const [activeDockPopover, setActiveDockPopover] = useState<SunBedsDockPopover>('none');
  const [brushHours, setBrushHours] = useState(6);
  const [brushRadiusFt, setBrushRadiusFt] = useState(6);

  const sunMapGrid = useMemo(
    () => computeSunMap(site, activeScenario, sunTimeframe, 1),
    [activeScenario, site, sunTimeframe],
  );

  const handleSelectBed = (bedId: string | null) => {
    selectBed(bedId);
    setActiveVertexIndex(null);
    if (bedId !== null) {
      setActiveDockPopover('none');
    }
  };

  const handleSelectTab = (tab: WorkflowTab) => {
    setActiveVertexIndex(null);
    setActiveDockPopover('none');
    setActiveTab(tab);
  };

  const handleToggleSunPopover = () => {
    setCanvasTool('select');
    handleSelectBed(null);
    setActiveDockPopover((prev) => (prev === 'sun' ? 'none' : 'sun'));
  };

  const handleToggleTreesPopover = () => {
    setCanvasTool('select');
    handleSelectBed(null);
    setActiveDockPopover((prev) => (prev === 'trees' ? 'none' : 'trees'));
  };

  const handleToggleSunBrush = () => {
    setActiveDockPopover('none');
    setCanvasTool(canvasTool === 'sun-brush' ? 'select' : 'sun-brush');
  };

  const handleSetCanvasTool = (tool: typeof canvasTool) => {
    if (tool === 'draw-bed' || tool === 'draw-cutout' || tool === 'sun-brush') {
      setActiveDockPopover('none');
    }
    setCanvasTool(tool);
  };

  const handlePaintSunBrush = (pt: Point) => {
    addSunOverrideStroke({
      id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      x: pt.x,
      y: pt.y,
      radiusFt: brushRadiusFt,
      hours: brushHours,
    });
  };

  // Clear photo selection when leaving Site Review or if selected photo is removed
  useEffect(() => {
    if (activeTab !== 'site-review') {
      setSelectedPhotoId(null);
      return;
    }
    if (selectedPhotoId && !site.sitePhotos.some((p) => p.id === selectedPhotoId)) {
      setSelectedPhotoId(null);
    }
  }, [activeTab, selectedPhotoId, site.sitePhotos]);

  const selectedPhotoIndex = useMemo(
    () => site.sitePhotos.findIndex((p) => p.id === selectedPhotoId),
    [site.sitePhotos, selectedPhotoId],
  );
  const selectedPhoto =
    selectedPhotoIndex >= 0 ? site.sitePhotos[selectedPhotoIndex] : undefined;

  const surveyAssetUrl = site.propertySurvey
    ? assetRegistry.urls[site.propertySurvey.assetId]
    : undefined;

  const selectedPhotoUrl = selectedPhoto?.assetId
    ? assetRegistry.urls[selectedPhoto.assetId]
    : undefined;

  return (
    <div className="app-shell">
      <h1 className="visually-hidden">GardenBeaver — {site.propertyName}</h1>

      <LeftRail
        activeTab={activeTab}
        siteReviewComplete={siteReviewComplete}
        units={units}
        onSelectTab={handleSelectTab}
        onToggleUnits={toggleUnits}
      />

      <div className="workspace-column">
        <main className="map-workspace" aria-label="Calibrated property canvas workspace">
          <ContextChip
            site={site}
            scenarios={scenarios}
            activeScenarioId={activeScenario.id}
            onSelectScenario={(id) => {
              setActiveVertexIndex(null);
              selectScenario(id);
            }}
            onCreateScenario={(name) => {
              setActiveVertexIndex(null);
              createScenario(name);
            }}
            onDuplicateScenario={(id) => {
              setActiveVertexIndex(null);
              duplicateScenario(id);
            }}
            onRenameScenario={renameScenario}
            onDeleteScenario={(id) => {
              setActiveVertexIndex(null);
              deleteScenario(id);
            }}
          />

          <SiteCanvas
            site={site}
            activeScenario={activeScenario}
            activeTab={activeTab}
            units={units}
            snapToGrid={snapToGrid}
            gridStepFt={gridStepFt}
            canvasTool={canvasTool}
            viewport={viewport}
            surveyAssetUrl={surveyAssetUrl}
            selectedPhotoId={selectedPhotoId}
            onSelectPhoto={setSelectedPhotoId}
            onUpdatePhoto={updateSitePhoto}
            selectedBedId={selectedBedId}
            activeVertexIndex={activeVertexIndex}
            draftPoints={draftPoints}
            onCursorMove={setCursorWorld}
            sunMapGrid={sunMapGrid}
            showSunMap={showSunMap}
            sunDisplayMode={sunDisplayMode}
            sunTimeframe={sunTimeframe}
            sunMapOpacity={sunMapOpacity}
            showSlopeZones={showSlopeZones}
            brushRadiusFt={brushRadiusFt}
            brushHours={brushHours}
            onPaintSunBrush={handlePaintSunBrush}
            onSelectBed={handleSelectBed}
            onSelectVertex={setActiveVertexIndex}
            onAddDraftPoint={addDraftPoint}
            onFinishDraft={finishDraft}
            onCancelDraft={cancelDraft}
            onMoveBedVertex={moveBedVertex}
            onToggleBedVertexSmooth={toggleBedVertexSmooth}
            onInsertBedVertex={insertBedVertex}
            onDeleteBedVertex={deleteBedVertex}
            onMoveBedCutoutVertex={moveBedCutoutVertex}
            onDeleteBedCutout={deleteBedCutout}
          />

          {activeTab === 'site-review' && (
            <SiteReviewDrawer
              site={site}
              selectedPhotoId={selectedPhotoId}
              onSelectPhoto={setSelectedPhotoId}
              onSetSurvey={setPropertySurvey}
              onUpdateSurvey={updatePropertySurvey}
              onAddPhotos={addSitePhotos}
              onRegisterAssetBlob={assetRegistry.registerAssetBlob}
              onDone={() => {
                setSiteReviewComplete(true);
                setActiveTab('sun-beds');
              }}
            />
          )}

          {activeTab === 'site-review' && selectedPhoto && (
            <SitePhotoInspector
              photo={selectedPhoto}
              photoIndex={selectedPhotoIndex}
              photoUrl={selectedPhotoUrl}
              northAngleDeg={site.northAngleDeg}
              onUpdatePhoto={updateSitePhoto}
              onDeletePhoto={(photoId) => {
                deleteSitePhoto(photoId);
                setSelectedPhotoId(null);
              }}
              onClose={() => setSelectedPhotoId(null)}
            />
          )}

          {activeTab === 'sun-beds' && activeDockPopover === 'sun' && (
            <SunControlsPopup
              showSunMap={showSunMap}
              displayMode={sunDisplayMode}
              timeframe={sunTimeframe}
              opacity={sunMapOpacity}
              showSlopeZones={showSlopeZones}
              onToggleSunMap={() => setShowSunMap((v) => !v)}
              onChangeDisplayMode={setSunDisplayMode}
              onChangeTimeframe={setSunTimeframe}
              onChangeOpacity={setSunMapOpacity}
              onToggleSlopeZones={() => setShowSlopeZones((v) => !v)}
              onClose={() => setActiveDockPopover('none')}
            />
          )}

          {activeTab === 'sun-beds' && activeDockPopover === 'trees' && (
            <ExistingTreesPopup
              scenarioName={activeScenario.name}
              existingFeatures={site.existingFeatures}
              featureStatuses={activeScenario.featureStatuses}
              obstacles={site.obstacles}
              units={units}
              onSetFeatureStatus={setFeatureStatus}
              onSetFeatureHeight={setFeatureHeight}
              onSetObstacleHeight={setObstacleHeight}
              onClose={() => setActiveDockPopover('none')}
            />
          )}

          {activeTab === 'sun-beds' && selectedBed && (
            <BedInspectorPopup
              bed={selectedBed}
              units={units}
              isCutoutActive={canvasTool === 'draw-cutout'}
              activeVertexIndex={activeVertexIndex}
              onToggleCutout={() =>
                handleSetCanvasTool(canvasTool === 'draw-cutout' ? 'select' : 'draw-cutout')
              }
              onDeleteCutout={deleteBedCutout}
              onToggleVertexSmooth={toggleBedVertexSmooth}
              onDeleteVertex={(bedId, index) => {
                deleteBedVertex(bedId, index);
                setActiveVertexIndex(null);
              }}
              onUpdateBed={updateBed}
              onDeleteBed={(bedId) => {
                deleteBed(bedId);
                setActiveVertexIndex(null);
              }}
              onClose={() => handleSelectBed(null)}
            />
          )}

          <BottomDock
            activeTab={activeTab}
            canvasTool={canvasTool}
            snapToGrid={snapToGrid}
            units={units}
            activeDockPopover={activeDockPopover}
            brushHours={brushHours}
            brushRadiusFt={brushRadiusFt}
            overrideCount={activeScenario.sunOverrides.length}
            draftPointsCount={draftPoints.length}
            onTogglePan={togglePanTool}
            onToggleSnap={toggleSnapToGrid}
            onSetCanvasTool={handleSetCanvasTool}
            onFinishDraft={finishDraft}
            onCancelDraft={cancelDraft}
            onToggleSunPopover={handleToggleSunPopover}
            onToggleTreesPopover={handleToggleTreesPopover}
            onToggleSunBrush={handleToggleSunBrush}
            onChangeBrushHours={setBrushHours}
            onChangeBrushRadius={setBrushRadiusFt}
            onResetSunOverrides={clearSunOverrides}
          />
        </main>

        <StatusFooter
          activeScenario={activeScenario}
          units={units}
          snapToGrid={snapToGrid}
          cursorWorld={cursorWorld}
          sunMapGrid={sunMapGrid}
        />
      </div>
    </div>
  );
}

export default App;
