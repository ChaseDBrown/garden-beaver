import React, { useMemo, useState } from 'react';
import { SiteCanvas } from './components/canvas/SiteCanvas';
import { ContextChip } from './components/layout/ContextChip';
import { LeftRail } from './components/layout/LeftRail';
import { StatusFooter } from './components/layout/StatusFooter';
import { BottomDock, type SunBedsDockPopover } from './components/overlays/BottomDock';
import { ExistingTreesPopup } from './components/overlays/ExistingTreesPopup';
import { SunControlsPopup } from './components/overlays/SunControlsPopup';
import { computeSiteBounds } from './engine/geometry';
import { computeSunMap } from './engine/solarEngine';
import { useCanvasViewport } from './hooks/useCanvasViewport';
import { useProjectState } from './state/useProjectState';
import type { Point, SunDisplayMode, SunTimeframe, WorkflowTab } from './types/domain';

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
    toggleUnits,
    setActiveTab,
    toggleSnapToGrid,
    setCanvasTool,
    togglePanTool,
    setFeatureStatus,
    addSunOverrideStroke,
    clearSunOverrides,
    setObstacleHeight,
    setFeatureHeight,
  } = useProjectState();

  const bounds = useMemo(
    () => computeSiteBounds(site.lotWidthFt, site.lotHeightFt, site.lotBoundary),
    [site.lotBoundary, site.lotHeightFt, site.lotWidthFt],
  );
  const viewport = useCanvasViewport(bounds);
  const [cursorWorld, setCursorWorld] = useState<Point | null>(null);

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

  const handleSelectTab = (tab: WorkflowTab) => {
    setActiveTab(tab);
    setActiveDockPopover('none');
  };

  const handleToggleSunPopover = () => {
    setCanvasTool('select');
    setActiveDockPopover((prev) => (prev === 'sun' ? 'none' : 'sun'));
  };

  const handleToggleTreesPopover = () => {
    setCanvasTool('select');
    setActiveDockPopover((prev) => (prev === 'trees' ? 'none' : 'trees'));
  };

  const handleToggleSunBrush = () => {
    setActiveDockPopover('none');
    setCanvasTool(canvasTool === 'sun-brush' ? 'select' : 'sun-brush');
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
            onSelectScenario={selectScenario}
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
          />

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

          <BottomDock
            activeTab={activeTab}
            canvasTool={canvasTool}
            snapToGrid={snapToGrid}
            units={units}
            activeDockPopover={activeDockPopover}
            brushHours={brushHours}
            brushRadiusFt={brushRadiusFt}
            overrideCount={activeScenario.sunOverrides.length}
            onTogglePan={togglePanTool}
            onToggleSnap={toggleSnapToGrid}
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
