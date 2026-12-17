import React, { useEffect, useMemo, useState } from 'react';
import { SiteCanvas } from './components/canvas/SiteCanvas';
import { ContextChip } from './components/layout/ContextChip';
import { LeftRail } from './components/layout/LeftRail';
import { StatusFooter } from './components/layout/StatusFooter';
import { BedInspectorPopup } from './components/overlays/BedInspectorPopup';
import { BottomDock } from './components/overlays/BottomDock';
import { SitePhotoInspector } from './components/overlays/SitePhotoInspector';
import { SiteReviewDrawer } from './components/overlays/SiteReviewDrawer';
import { computeSiteBounds } from './engine/geometry';
import { useAssetUrls } from './hooks/useAssetUrls';
import { useCanvasViewport } from './hooks/useCanvasViewport';
import { useProjectState } from './state/useProjectState';
import type { Point } from './types/domain';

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

  const handleSelectBed = (bedId: string | null) => {
    selectBed(bedId);
    setActiveVertexIndex(null);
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
        onSelectTab={(tab) => {
          setActiveVertexIndex(null);
          setActiveTab(tab);
        }}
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

          {activeTab === 'sun-beds' && selectedBed && (
            <BedInspectorPopup
              bed={selectedBed}
              units={units}
              isCutoutActive={canvasTool === 'draw-cutout'}
              activeVertexIndex={activeVertexIndex}
              onToggleCutout={() =>
                setCanvasTool(canvasTool === 'draw-cutout' ? 'select' : 'draw-cutout')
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
            draftPointsCount={draftPoints.length}
            onTogglePan={togglePanTool}
            onToggleSnap={toggleSnapToGrid}
            onSetCanvasTool={setCanvasTool}
            onFinishDraft={finishDraft}
            onCancelDraft={cancelDraft}
          />
        </main>

        <StatusFooter
          activeScenario={activeScenario}
          units={units}
          snapToGrid={snapToGrid}
          cursorWorld={cursorWorld}
        />
      </div>
    </div>
  );
}

export default App;
