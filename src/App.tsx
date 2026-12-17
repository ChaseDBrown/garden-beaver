import React, { useEffect, useMemo, useState } from 'react';
import { SiteCanvas } from './components/canvas/SiteCanvas';
import { ContextChip } from './components/layout/ContextChip';
import { LeftRail } from './components/layout/LeftRail';
import { StatusFooter } from './components/layout/StatusFooter';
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
    units,
    activeTab,
    siteReviewComplete,
    snapToGrid,
    gridStepFt,
    canvasTool,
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
    togglePanTool,
    setSiteReviewComplete,
  } = useProjectState();

  const bounds = useMemo(
    () => computeSiteBounds(site.lotWidthFt, site.lotHeightFt, site.lotBoundary),
    [site.lotBoundary, site.lotHeightFt, site.lotWidthFt],
  );
  const viewport = useCanvasViewport(bounds);
  const assetRegistry = useAssetUrls(site);

  const [cursorWorld, setCursorWorld] = useState<Point | null>(null);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);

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
        onSelectTab={setActiveTab}
        onToggleUnits={toggleUnits}
      />

      <div className="workspace-column">
        <main className="map-workspace" aria-label="Calibrated property canvas workspace">
          <ContextChip
            site={site}
            scenarios={scenarios}
            activeScenarioId={activeScenario.id}
            onSelectScenario={selectScenario}
            onCreateScenario={(name) => createScenario(name)}
            onDuplicateScenario={(id) => duplicateScenario(id)}
            onRenameScenario={renameScenario}
            onDeleteScenario={deleteScenario}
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
            onCursorMove={setCursorWorld}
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

          <BottomDock
            activeTab={activeTab}
            canvasTool={canvasTool}
            snapToGrid={snapToGrid}
            onTogglePan={togglePanTool}
            onToggleSnap={toggleSnapToGrid}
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
