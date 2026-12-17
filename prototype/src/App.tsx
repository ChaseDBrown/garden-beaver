import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Compass } from 'lucide-react';
import {
  ClearanceSettings,
  DesignScenario,
  ExistingFeature,
  FeatureStatus,
  GardenBed,
  PlantColorMode,
  PlantPlacement,
  PlantSpecies,
  Point,
  PolygonObstacle,
  SiteBase,
  SpacingMode,
  SunTimeframe,
  UnitSystem,
  WorkflowTab,
} from './types';
import { STARTER_PLANT_CATALOG } from './data/plantCatalog';
import {
  DEFAULT_CLEARANCE_SETTINGS,
  INITIAL_SCENARIOS,
  INITIAL_SITE_BASE,
} from './data/sampleSite';
import { formatLength, pointInBed } from './engine/geometry';
import { computeSunMap } from './engine/solarEngine';
import { evaluateScenarioPlacements } from './engine/placementEngine';
import { CanvasTool, SiteCanvas } from './components/SiteCanvas';
import { TabImportReview } from './components/TabImportReview';
import { PlantSchedulePanel } from './components/PlantSchedulePanel';
import { CustomPlantModal, PlantingPlanModal } from './components/Modals';
import {
  BedInspectorPopup,
  BuffersPopup,
  ExistingTreesPopup,
  PlantCatalogPopup,
  PlantColorLegend,
  PlantInspectorPopup,
  PlantingDock,
  SunBedsDock,
  SunControlsPopup,
} from './components/FloatingOverlays';
import { ThemeEvaluator } from './components/ThemeEvaluator';
import {
  SelectedSiteItem,
  SiteFixtureInspector,
  SiteReviewDock,
} from './components/SiteReviewOverlays';
import {
  HeaderClassic,
  HeaderFloatingIslands,
  HeaderLeftRail,
  HeaderSlimRibbon,
  HeaderVariantId,
} from './components/HeaderVariants';
import {
  FontPairingId,
  getFontPairingById,
  getThemeById,
  ThemeId,
} from './utils/themes';

export function App() {
  // Locked-in winner: Option D (Left Vertical Rail) + Botanical Atlas + Editorial Botanical
  const [headerVariant] = useState<HeaderVariantId>('D');

  // Theme & Font state synced to URL (?theme=&font=), locked to Botanical Atlas + Editorial Botanical by default
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const params = new URLSearchParams(window.location.search);
    return getThemeById(params.get('theme')).id;
  });
  const [fontId, setFontId] = useState<FontPairingId>(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('font');
    if (fromUrl) return getFontPairingById(fromUrl).id;
    return getThemeById(params.get('theme')).defaultFont;
  });
  const [themeEvalOpen, setThemeEvalOpen] = useState(false);

  const activeTheme = useMemo(() => getThemeById(themeId), [themeId]);
  const activeFont = useMemo(() => getFontPairingById(fontId), [fontId]);

  useEffect(() => {
    const root = document.documentElement;
    for (const [key, val] of Object.entries(activeTheme.cssVars)) {
      root.style.setProperty(key, val);
    }
    root.style.setProperty('--font-serif', activeFont.headingFont);
    root.style.setProperty('--font-sans', activeFont.bodyFont);
    root.style.setProperty('--font-mono', activeFont.monoFont);
    root.dataset.theme = activeTheme.id;

    const url = new URL(window.location.href);
    url.searchParams.set('theme', activeTheme.id);
    url.searchParams.set('font', activeFont.id);
    url.searchParams.set('header', headerVariant);
    window.history.replaceState({}, '', url.toString());
  }, [activeTheme, activeFont, headerVariant]);

  const handleSelectTheme = (id: ThemeId, alsoApplyDefaultFont = false) => {
    setThemeId(id);
    if (alsoApplyDefaultFont) {
      setFontId(getThemeById(id).defaultFont);
    }
  };

  // Start with Site Review already completed for the demo lot so the map-first workspace shines immediately
  const [siteReviewComplete, setSiteReviewComplete] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkflowTab>('planting');
  const [units, setUnits] = useState<UnitSystem>('imperial');
  const [snapToGrid, setSnapToGrid] = useState(true);

  // Shared Site Base + Switchable Design Scenarios
  const [site, setSite] = useState<SiteBase>(INITIAL_SITE_BASE);
  const [scenarios, setScenarios] = useState<DesignScenario[]>(INITIAL_SCENARIOS);
  const [activeScenarioId, setActiveScenarioId] = useState<string>(INITIAL_SCENARIOS[0].id);
  const [catalog, setCatalog] = useState<PlantSpecies[]>(STARTER_PLANT_CATALOG);
  const [clearance, setClearance] = useState<ClearanceSettings>(DEFAULT_CLEARANCE_SETTINGS);

  // Site Review state
  const [surveyOpacity, setSurveyOpacity] = useState(0.5);
  const [aiCleaned, setAiCleaned] = useState(true);
  const [showCalibrationRuler, setShowCalibrationRuler] = useState(true);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [selectedSiteItem, setSelectedSiteItem] = useState<SelectedSiteItem | null>(null);

  // Sun & Beds state
  const [sunTimeframe, setSunTimeframe] = useState<SunTimeframe>('growing-season');
  const [showSunMap, setShowSunMap] = useState(false);
  const [sunViewMode, setSunViewMode] = useState<'heatmap' | 'bands'>('heatmap');
  const [sunMapOpacity, setSunMapOpacity] = useState(0.58);
  const [showSlopeZones, setShowSlopeZones] = useState(true);
  const [canvasTool, setCanvasTool] = useState<CanvasTool>('select');
  const [brushRadiusFt, setBrushRadiusFt] = useState(7);
  const [brushHours, setBrushHours] = useState(3.0);
  const [selectedBedId, setSelectedBedId] = useState<string | null>(null);
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);

  // Planting state
  const [growthStage, setGrowthStage] = useState<'mature' | 'year1'>('mature');
  const [plantColorMode, setPlantColorMode] = useState<PlantColorMode>('stratum');
  const [armedSpeciesId, setArmedSpeciesId] = useState<string | null>(null);
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(null);

  // On-demand floating pop-ups (all closed by default so map owns the screen!)
  const [catalogPopupOpen, setCatalogPopupOpen] = useState(false);
  const [buffersPopupOpen, setBuffersPopupOpen] = useState(false);
  const [sunPopupOpen, setSunPopupOpen] = useState(false);
  const [treesPopupOpen, setTreesPopupOpen] = useState(false);
  const [showScheduleDrawer, setShowScheduleDrawer] = useState(false);
  const [showCustomPlantModal, setShowCustomPlantModal] = useState(false);
  const [showPlanPreviewModal, setShowPlanPreviewModal] = useState(false);

  const [cursorReadout, setCursorReadout] = useState<{
    x: number;
    y: number;
    sunHours: number;
    band: string;
  } | null>(null);

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0],
    [scenarios, activeScenarioId],
  );

  const speciesById = useMemo(() => new Map(catalog.map((s) => [s.id, s])), [catalog]);

  const updateActiveScenario = (updater: (sc: DesignScenario) => DesignScenario) => {
    setScenarios((prev) =>
      prev.map((sc) => (sc.id === activeScenario.id ? updater(sc) : sc)),
    );
  };

  const sunMap = useMemo(
    () => computeSunMap(site, activeScenario, sunTimeframe, 1),
    [site, activeScenario, sunTimeframe],
  );

  const diagnostics = useMemo(
    () => evaluateScenarioPlacements(site, activeScenario, catalog, sunMap, clearance),
    [site, activeScenario, catalog, sunMap, clearance],
  );

  const totalWarnings = useMemo(() => {
    let count = 0;
    for (const d of Object.values(diagnostics)) {
      count += d.violations.filter((v) => v.severity === 'warning').length;
    }
    return count;
  }, [diagnostics]);

  const closeDockPopups = () => {
    setBuffersPopupOpen(false);
    setSunPopupOpen(false);
    setTreesPopupOpen(false);
  };

  const handleTabSwitch = (next: WorkflowTab) => {
    setActiveTab(next);
    setDraftPoints([]);
    setArmedSpeciesId(null);
    setCanvasTool('select');
    setCatalogPopupOpen(false);
    setSelectedSiteItem(null);
    closeDockPopups();
    if (next === 'sun-beds') {
      setShowSunMap(true);
      setSelectedPlacementId(null);
    } else if (next === 'planting') {
      setShowSunMap(false);
      setSelectedBedId(null);
    } else if (next === 'site-review') {
      setShowSunMap(false);
      setSelectedBedId(null);
      setSelectedPlacementId(null);
    }
  };

  // Site Review handlers (full fixture editing!)
  const handleMoveObstacleVertex = (obstacleId: string, vertexIndex: number, pt: Point) => {
    setSite((prev) => ({
      ...prev,
      obstacles: prev.obstacles.map((o) =>
        o.id === obstacleId
          ? { ...o, points: o.points.map((p, idx) => (idx === vertexIndex ? pt : p)) }
          : o,
      ),
    }));
  };

  const handleInsertObstacleVertex = (obstacleId: string, afterIndex: number, pt: Point) => {
    setSite((prev) => ({
      ...prev,
      obstacles: prev.obstacles.map((o) => {
        if (o.id !== obstacleId) return o;
        const next = [...o.points];
        next.splice(afterIndex + 1, 0, pt);
        return { ...o, points: next };
      }),
    }));
  };

  const handleUpdateObstacle = (id: string, patch: Partial<PolygonObstacle>) => {
    setSite((prev) => ({
      ...prev,
      obstacles: prev.obstacles.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    }));
  };

  const handleDeleteObstacle = (id: string) => {
    setSite((prev) => ({ ...prev, obstacles: prev.obstacles.filter((o) => o.id !== id) }));
    if (selectedSiteItem?.kind === 'obstacle' && selectedSiteItem.id === id) {
      setSelectedSiteItem(null);
    }
  };

  const handleMoveExistingFeature = (featureId: string, pt: Point) => {
    setSite((prev) => ({
      ...prev,
      existingFeatures: prev.existingFeatures.map((f) =>
        f.id === featureId ? { ...f, center: pt } : f,
      ),
    }));
  };

  const handleUpdateExistingFeature = (id: string, patch: Partial<ExistingFeature>) => {
    setSite((prev) => ({
      ...prev,
      existingFeatures: prev.existingFeatures.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  };

  const handleDeleteExistingFeature = (id: string) => {
    setSite((prev) => ({
      ...prev,
      existingFeatures: prev.existingFeatures.filter((f) => f.id !== id),
    }));
    if (selectedSiteItem?.kind === 'existing' && selectedSiteItem.id === id) {
      setSelectedSiteItem(null);
    }
  };

  const handleAddExistingFeatureAt = (pt: Point) => {
    const newFeat: ExistingFeature = {
      id: `existing-${Date.now()}`,
      name: `Existing Shrub ${site.existingFeatures.length + 1}`,
      kind: 'shrub',
      stratum: 'Shrub',
      center: pt,
      canopyRadiusFt: 2.5,
      trunkRadiusFt: 0.4,
      heightFt: 5,
      transmission: 'Dappled',
      notes: 'Added manually during Site Review.',
    };
    setSite((prev) => ({ ...prev, existingFeatures: [...prev.existingFeatures, newFeat] }));
    setSelectedSiteItem({ kind: 'existing', id: newFeat.id });
    setCanvasTool('select');
  };

  const handleMoveLotVertex = (vertexIndex: number, pt: Point) => {
    setSite((prev) => ({
      ...prev,
      lotBoundary: prev.lotBoundary.map((p, idx) => (idx === vertexIndex ? pt : p)),
    }));
  };

  const handleMovePhotoPin = (photoId: string, pt: Point) => {
    setSite((prev) => ({
      ...prev,
      sitePhotos: prev.sitePhotos.map((ph) =>
        ph.id === photoId ? { ...ph, position: pt } : ph,
      ),
    }));
  };

  const handleChangePhotoHeading = (photoId: string, headingDeg: number) => {
    setSite((prev) => ({
      ...prev,
      sitePhotos: prev.sitePhotos.map((ph) =>
        ph.id === photoId ? { ...ph, headingDeg } : ph,
      ),
    }));
  };

  const handleMoveCalibrationPoint = (which: 'p1' | 'p2', pt: Point) => {
    setSite((prev) => ({
      ...prev,
      calibration: { ...prev.calibration, [which]: pt },
    }));
  };

  // Sun & Beds handlers
  const handleAddSunStroke = (pt: Point) => {
    updateActiveScenario((sc) => ({
      ...sc,
      sunOverrides: [
        ...sc.sunOverrides,
        { id: `stroke-${Date.now()}-${Math.random()}`, x: pt.x, y: pt.y, radiusFt: brushRadiusFt, hours: brushHours },
      ],
    }));
  };

  const handleToggleFeatureStatus = (featureId: string, status: FeatureStatus) => {
    updateActiveScenario((sc) => ({
      ...sc,
      featureStatuses: { ...sc.featureStatuses, [featureId]: status },
    }));
  };

  const handleChangeFeatureHeight = (featureId: string, heightFt: number) => {
    setSite((prev) => ({
      ...prev,
      existingFeatures: prev.existingFeatures.map((f) =>
        f.id === featureId ? { ...f, heightFt } : f,
      ),
    }));
  };

  const handleChangeObstacleHeight = (obstacleId: string, heightFt: number) => {
    setSite((prev) => ({
      ...prev,
      obstacles: prev.obstacles.map((o) =>
        o.id === obstacleId ? { ...o, heightFt } : o,
      ),
    }));
  };

  const handleMoveBedVertex = (bedId: string, vertexIndex: number, pt: Point) => {
    updateActiveScenario((sc) => ({
      ...sc,
      gardenBeds: sc.gardenBeds.map((b) =>
        b.id === bedId
          ? {
              ...b,
              vertices: b.vertices.map((v, idx) =>
                idx === vertexIndex ? { ...v, x: pt.x, y: pt.y } : v,
              ),
            }
          : b,
      ),
    }));
  };

  const handleToggleBedVertexSmooth = (bedId: string, vertexIndex: number) => {
    updateActiveScenario((sc) => ({
      ...sc,
      gardenBeds: sc.gardenBeds.map((b) =>
        b.id === bedId
          ? {
              ...b,
              vertices: b.vertices.map((v, idx) =>
                idx === vertexIndex ? { ...v, smooth: !v.smooth } : v,
              ),
            }
          : b,
      ),
    }));
  };

  const handleInsertBedVertex = (bedId: string, afterIndex: number, pt: Point) => {
    updateActiveScenario((sc) => ({
      ...sc,
      gardenBeds: sc.gardenBeds.map((b) => {
        if (b.id !== bedId) return b;
        const next = [...b.vertices];
        next.splice(afterIndex + 1, 0, { x: pt.x, y: pt.y, smooth: true });
        return { ...b, vertices: next };
      }),
    }));
  };

  const handleUpdateBed = (bedId: string, patch: Partial<GardenBed>) => {
    updateActiveScenario((sc) => ({
      ...sc,
      gardenBeds: sc.gardenBeds.map((b) => (b.id === bedId ? { ...b, ...patch } : b)),
    }));
  };

  const handleDeleteBed = (bedId: string) => {
    updateActiveScenario((sc) => ({
      ...sc,
      gardenBeds: sc.gardenBeds.filter((b) => b.id !== bedId),
      plantPlacements: sc.plantPlacements.filter((p) => p.bedId !== bedId),
    }));
    if (selectedBedId === bedId) setSelectedBedId(null);
  };

  const handleFinishDraft = () => {
    if (draftPoints.length < 3) return;
    if (canvasTool === 'draw-bed') {
      const newBed: GardenBed = {
        id: `bed-${Date.now()}`,
        name: `Garden Bed ${activeScenario.gardenBeds.length + 1}`,
        mulchType: 'Shredded Hardwood Bark',
        mulchDepthInches: 3,
        defaultSpacingMode: 'Natural Touch',
        vertices: draftPoints.map((p) => ({ x: p.x, y: p.y, smooth: true })),
        cutouts: [],
      };
      updateActiveScenario((sc) => ({ ...sc, gardenBeds: [...sc.gardenBeds, newBed] }));
      setSelectedBedId(newBed.id);
    } else if (canvasTool === 'draw-cutout' && selectedBedId) {
      updateActiveScenario((sc) => ({
        ...sc,
        gardenBeds: sc.gardenBeds.map((b) =>
          b.id === selectedBedId ? { ...b, cutouts: [...b.cutouts, draftPoints] } : b,
        ),
      }));
    } else if (canvasTool === 'draw-obstacle') {
      const newObs: PolygonObstacle = {
        id: `obs-${Date.now()}`,
        name: `Structure ${site.obstacles.length + 1}`,
        kind: 'porch',
        points: draftPoints,
        heightFt: 10,
        castsShadow: true,
        isFoundation: true,
      };
      setSite((prev) => ({ ...prev, obstacles: [...prev.obstacles, newObs] }));
      setSelectedSiteItem({ kind: 'obstacle', id: newObs.id });
    }
    setDraftPoints([]);
    setCanvasTool('select');
  };

  // Planting handlers
  const handleArmSpecies = (speciesId: string | null) => {
    setArmedSpeciesId(speciesId);
    setCanvasTool(speciesId ? 'place-plant' : 'select');
    if (speciesId) {
      setSelectedPlacementId(null);
    }
  };

  const handlePlacePlant = (pt: Point) => {
    if (!armedSpeciesId) return;
    const containingBed =
      activeScenario.gardenBeds.find((b) => pointInBed(pt, b)) ?? activeScenario.gardenBeds[0];
    if (!containingBed) return;
    const newId = `pl-${Date.now()}`;
    updateActiveScenario((sc) => ({
      ...sc,
      plantPlacements: [
        ...sc.plantPlacements,
        { id: newId, bedId: containingBed.id, speciesId: armedSpeciesId, x: pt.x, y: pt.y },
      ],
    }));
    setSelectedPlacementId(newId);
  };

  const handleDuplicatePlacement = (pl: PlantPlacement) => {
    const sp = speciesById.get(pl.speciesId);
    const offset = sp ? Math.max(1.5, sp.matureWidthFt * 0.9) : 2.5;
    const newId = `pl-${Date.now()}`;
    updateActiveScenario((sc) => ({
      ...sc,
      plantPlacements: [
        ...sc.plantPlacements,
        { ...pl, id: newId, x: pl.x + offset, y: pl.y },
      ],
    }));
    setSelectedPlacementId(newId);
  };

  const handleMovePlacement = (placementId: string, pt: Point) => {
    updateActiveScenario((sc) => {
      const containingBed = sc.gardenBeds.find((b) => pointInBed(pt, b));
      return {
        ...sc,
        plantPlacements: sc.plantPlacements.map((pl) =>
          pl.id === placementId
            ? { ...pl, x: pt.x, y: pt.y, bedId: containingBed?.id ?? pl.bedId }
            : pl,
        ),
      };
    });
  };

  const handleUpdatePlacementSpacing = (placementId: string, mode?: SpacingMode) => {
    updateActiveScenario((sc) => ({
      ...sc,
      plantPlacements: sc.plantPlacements.map((pl) =>
        pl.id === placementId ? { ...pl, spacingMode: mode } : pl,
      ),
    }));
  };

  const handleDeletePlacement = (placementId: string) => {
    updateActiveScenario((sc) => ({
      ...sc,
      plantPlacements: sc.plantPlacements.filter((pl) => pl.id !== placementId),
    }));
    if (selectedPlacementId === placementId) setSelectedPlacementId(null);
  };

  const handleAddCustomPlant = (sp: PlantSpecies) => {
    setCatalog((prev) => [sp, ...prev]);
    handleArmSpecies(sp.id);
  };

  const selectedPlacement = activeScenario.plantPlacements.find(
    (p) => p.id === selectedPlacementId,
  );
  const selectedSpecies = selectedPlacement
    ? speciesById.get(selectedPlacement.speciesId)
    : undefined;
  const selectedDiag = selectedPlacementId ? diagnostics[selectedPlacementId] : undefined;
  const selectedBed = activeScenario.gardenBeds.find((b) => b.id === selectedBedId);
  const armedSpecies = armedSpeciesId ? speciesById.get(armedSpeciesId) : undefined;

  const headerProps = {
    site,
    scenarios,
    activeScenario,
    activeTab,
    siteReviewComplete,
    units,
    onSelectScenario: (id: string) => {
      setActiveScenarioId(id);
      setSelectedBedId(null);
      setSelectedPlacementId(null);
    },
    onSwitchTab: handleTabSwitch,
    onToggleUnits: () => setUnits((u) => (u === 'imperial' ? 'metric' : 'imperial')),
  };

  return (
    <div className={`app-shell header-${headerVariant.toLowerCase()}`}>
      {headerVariant === 'A' && <HeaderClassic {...headerProps} />}
      {headerVariant === 'C' && <HeaderSlimRibbon {...headerProps} />}

      <div className="shell-body">
        {headerVariant === 'D' && <HeaderLeftRail {...headerProps} />}

        <div className="shell-main">
          {/* FULL-BLEED MAP-FIRST WORKSPACE */}
          <main className="map-workspace">
            {headerVariant === 'B' && <HeaderFloatingIslands {...headerProps} />}

            <SiteCanvas
          activeTab={activeTab}
          theme={activeTheme}
          site={site}
          scenario={activeScenario}
          catalog={catalog}
          sunMap={sunMap}
          diagnostics={diagnostics}
          units={units}
          snapToGrid={snapToGrid}
          surveyOpacity={surveyOpacity}
          aiCleaned={aiCleaned}
          showCalibrationRuler={showCalibrationRuler}
          selectedPhotoId={selectedPhotoId}
          onSelectPhoto={setSelectedPhotoId}
          selectedSiteItem={selectedSiteItem}
          onSelectSiteItem={setSelectedSiteItem}
          onMoveObstacleVertex={handleMoveObstacleVertex}
          onInsertObstacleVertex={handleInsertObstacleVertex}
          onMoveExistingFeature={handleMoveExistingFeature}
          onMoveLotVertex={handleMoveLotVertex}
          onMovePhotoPin={handleMovePhotoPin}
          onAddExistingFeatureAt={handleAddExistingFeatureAt}
          onMoveCalibrationPoint={handleMoveCalibrationPoint}
          showSunMap={showSunMap}
          sunViewMode={sunViewMode}
          sunMapOpacity={sunMapOpacity}
          showSlopeZones={showSlopeZones}
          canvasTool={canvasTool}
          brushRadiusFt={brushRadiusFt}
          brushHours={brushHours}
          onAddSunStroke={handleAddSunStroke}
          selectedBedId={selectedBedId}
          onSelectBed={setSelectedBedId}
          onMoveBedVertex={handleMoveBedVertex}
          onToggleBedVertexSmooth={handleToggleBedVertexSmooth}
          onInsertBedVertex={handleInsertBedVertex}
          draftPoints={draftPoints}
          onAddDraftPoint={(pt) => setDraftPoints((pts) => [...pts, pt])}
          onFinishDraft={handleFinishDraft}
          growthStage={growthStage}
          plantColorMode={plantColorMode}
          armedSpeciesId={armedSpeciesId}
          selectedPlacementId={selectedPlacementId}
          onSelectPlacement={setSelectedPlacementId}
          onPlacePlant={handlePlacePlant}
          onMovePlacement={handleMovePlacement}
          onCursorReadout={setCursorReadout}
        />

        {/* Top-Left Subtle Health Summary Badge (Planting Mode) */}
        {activeTab === 'planting' && (
          <div className="floating-status-pill">
            {totalWarnings > 0 ? (
              <>
                <AlertTriangle size={13} className="warn-icon" />
                <span>
                  <strong>{totalWarnings}</strong> warnings · hover any flagged plant
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 size={13} className="ok-icon" />
                <span>All {activeScenario.plantPlacements.length} placements clear</span>
              </>
            )}
          </div>
        )}

        {/* Top-Center Armed Placement Pill */}
        {activeTab === 'planting' && armedSpecies && (
          <div className="floating-armed-pill">
            <span>
              Click inside a bed to place <strong>{armedSpecies.commonName}</strong>
            </span>
            <button
              type="button"
              className="btn-primary"
              onClick={() => handleArmSpecies(null)}
            >
              Done
            </button>
          </div>
        )}

        {/* SITE REVIEW FLOATING DRAWER + FIXTURE INSPECTOR + DOCK */}
        {activeTab === 'site-review' && (
          <>
            <aside className="floating-card left-popup site-review-drawer" aria-label="Site Review controls">
              <TabImportReview
                site={site}
                units={units}
                siteReviewComplete={siteReviewComplete}
                onCompleteSiteReview={() => {
                  setSiteReviewComplete(true);
                  handleTabSwitch('planting');
                }}
                onCloseSiteReview={() => handleTabSwitch('planting')}
                surveyOpacity={surveyOpacity}
                onSurveyOpacityChange={setSurveyOpacity}
                aiCleaned={aiCleaned}
                onToggleAiCleaned={setAiCleaned}
                showCalibrationRuler={showCalibrationRuler}
                onToggleCalibrationRuler={setShowCalibrationRuler}
                selectedPhotoId={selectedPhotoId}
                onSelectPhoto={setSelectedPhotoId}
                onChangePhotoHeading={handleChangePhotoHeading}
                onChangeNorthAngle={(deg) => setSite((s) => ({ ...s, northAngleDeg: deg }))}
                onChangeKnownDistance={(ft) =>
                  setSite((s) => ({
                    ...s,
                    calibration: { ...s.calibration, knownDistanceFt: ft },
                  }))
                }
                onUpdateAddressMeta={(address, latitude, longitude, usdaZone) =>
                  setSite((s) => ({ ...s, address, latitude, longitude, usdaZone }))
                }
              />
            </aside>

            {selectedSiteItem && (
              <SiteFixtureInspector
                selectedItem={selectedSiteItem}
                obstacles={site.obstacles}
                existingFeatures={site.existingFeatures}
                units={units}
                onUpdateObstacle={handleUpdateObstacle}
                onDeleteObstacle={handleDeleteObstacle}
                onUpdateExisting={handleUpdateExistingFeature}
                onDeleteExisting={handleDeleteExistingFeature}
                onClose={() => setSelectedSiteItem(null)}
              />
            )}

            <SiteReviewDock
              canvasTool={canvasTool}
              onChangeCanvasTool={(t) => {
                setCanvasTool(t);
                setDraftPoints([]);
                if (t !== 'select') setSelectedSiteItem(null);
              }}
              showCalibrationRuler={showCalibrationRuler}
              onToggleCalibrationRuler={() => setShowCalibrationRuler((v) => !v)}
              draftPointsCount={draftPoints.length}
              onFinishDraft={handleFinishDraft}
              onCancelDraft={() => {
                setDraftPoints([]);
                setCanvasTool('select');
              }}
              snapToGrid={snapToGrid}
              onToggleSnap={() => setSnapToGrid((s) => !s)}
            />
          </>
        )}

        {/* PLANTING MODE FLOATING POP-UPS */}
        {activeTab === 'planting' && catalogPopupOpen && (
          <PlantCatalogPopup
            catalog={catalog}
            units={units}
            colorMode={plantColorMode}
            theme={activeTheme}
            armedSpeciesId={armedSpeciesId}
            onArmSpecies={handleArmSpecies}
            onOpenCustomModal={() => setShowCustomPlantModal(true)}
            onClose={() => {
              setCatalogPopupOpen(false);
              handleArmSpecies(null);
            }}
          />
        )}

        {activeTab === 'planting' && selectedPlacement && selectedSpecies && selectedDiag && (
          <PlantInspectorPopup
            placement={selectedPlacement}
            species={selectedSpecies}
            diag={selectedDiag}
            units={units}
            colorMode={plantColorMode}
            theme={activeTheme}
            onUpdateSpacing={handleUpdatePlacementSpacing}
            onDuplicate={handleDuplicatePlacement}
            onDelete={handleDeletePlacement}
            onClose={() => setSelectedPlacementId(null)}
          />
        )}

        {activeTab === 'planting' && buffersPopupOpen && (
          <BuffersPopup
            clearance={clearance}
            units={units}
            onChangeClearance={setClearance}
            onClose={() => setBuffersPopupOpen(false)}
          />
        )}

        {activeTab === 'planting' && (
          <PlantColorLegend
            mode={plantColorMode}
            theme={activeTheme}
            onChangeMode={setPlantColorMode}
          />
        )}

        {/* Live Color Scheme & Font Evaluator Pop-up */}
        <ThemeEvaluator
          open={themeEvalOpen}
          onClose={() => setThemeEvalOpen(false)}
          activeTheme={activeTheme}
          activeFont={activeFont}
          onSelectTheme={handleSelectTheme}
          onSelectFont={setFontId}
        />

        {activeTab === 'planting' && (
          <PlantingDock
            catalogOpen={catalogPopupOpen}
            onToggleCatalog={() => {
              closeDockPopups();
              setCatalogPopupOpen((v) => !v);
            }}
            growthStage={growthStage}
            onChangeGrowthStage={setGrowthStage}
            showSunMap={showSunMap}
            onToggleSunMap={() => setShowSunMap((v) => !v)}
            buffersOpen={buffersPopupOpen}
            onToggleBuffers={() => setBuffersPopupOpen((v) => !v)}
            plantCount={activeScenario.plantPlacements.length}
            onToggleSchedule={() => setShowScheduleDrawer((v) => !v)}
            onOpenPlanModal={() => setShowPlanPreviewModal(true)}
            canvasTool={canvasTool}
            onTogglePan={() => setCanvasTool(canvasTool === 'pan' ? 'select' : 'pan')}
            snapToGrid={snapToGrid}
            onToggleSnap={() => setSnapToGrid((s) => !s)}
          />
        )}

        {/* SUN & BEDS MODE FLOATING POP-UPS */}
        {activeTab === 'sun-beds' && sunPopupOpen && (
          <SunControlsPopup
            sunTimeframe={sunTimeframe}
            onChangeSunTimeframe={setSunTimeframe}
            showSunMap={showSunMap}
            onToggleSunMap={setShowSunMap}
            sunViewMode={sunViewMode}
            onChangeSunViewMode={setSunViewMode}
            sunMapOpacity={sunMapOpacity}
            onChangeSunMapOpacity={setSunMapOpacity}
            showSlopeZones={showSlopeZones}
            onToggleSlopeZones={setShowSlopeZones}
            onClose={() => setSunPopupOpen(false)}
          />
        )}

        {activeTab === 'sun-beds' && treesPopupOpen && (
          <ExistingTreesPopup
            site={site}
            scenario={activeScenario}
            units={units}
            onToggleFeatureStatus={handleToggleFeatureStatus}
            onChangeFeatureHeight={handleChangeFeatureHeight}
            onChangeObstacleHeight={handleChangeObstacleHeight}
            onClose={() => setTreesPopupOpen(false)}
          />
        )}

        {activeTab === 'sun-beds' && selectedBed && (
          <BedInspectorPopup
            bed={selectedBed}
            units={units}
            isCutoutActive={canvasTool === 'draw-cutout'}
            onToggleCutout={() => {
              setDraftPoints([]);
              setCanvasTool(canvasTool === 'draw-cutout' ? 'select' : 'draw-cutout');
            }}
            onUpdateBed={handleUpdateBed}
            onDeleteBed={handleDeleteBed}
            onClose={() => setSelectedBedId(null)}
          />
        )}

        {activeTab === 'sun-beds' && (
          <SunBedsDock
            sunPopupOpen={sunPopupOpen}
            onToggleSunPopup={() => {
              setTreesPopupOpen(false);
              setSunPopupOpen((v) => !v);
            }}
            treesPopupOpen={treesPopupOpen}
            onToggleTreesPopup={() => {
              setSunPopupOpen(false);
              setTreesPopupOpen((v) => !v);
            }}
            canvasTool={canvasTool}
            onChangeCanvasTool={(t) => {
              setCanvasTool(t);
              setDraftPoints([]);
            }}
            brushHours={brushHours}
            onChangeBrushHours={setBrushHours}
            brushRadiusFt={brushRadiusFt}
            onChangeBrushRadius={setBrushRadiusFt}
            overrideCount={activeScenario.sunOverrides.length}
            onClearOverrides={() => updateActiveScenario((sc) => ({ ...sc, sunOverrides: [] }))}
            draftPointsCount={draftPoints.length}
            onFinishDraft={handleFinishDraft}
            onCancelDraft={() => {
              setDraftPoints([]);
              setCanvasTool('select');
            }}
            snapToGrid={snapToGrid}
            onToggleSnap={() => setSnapToGrid((s) => !s)}
          />
        )}

        {/* Collapsible Plant Schedule Drawer */}
        {showScheduleDrawer && (
          <PlantSchedulePanel
            site={site}
            scenario={activeScenario}
            catalog={catalog}
            units={units}
            onClose={() => setShowScheduleDrawer(false)}
          />
        )}
          </main>

          {/* Slim Bottom Telemetry Footer */}
          <footer className="status-bar">
            <div className="status-group">
              <Compass size={13} />
              <span>
                {activeScenario.name} · {activeScenario.gardenBeds.length} beds ·{' '}
                {activeScenario.plantPlacements.length} plants
              </span>
            </div>
            <div className="status-group mono-val">
              {cursorReadout ? (
                <>
                  <span>
                    {formatLength(cursorReadout.x, units, 1)}, {formatLength(cursorReadout.y, units, 1)}
                  </span>
                  <span className="status-sep">|</span>
                  <span className="sun-readout">
                    ☀ {cursorReadout.sunHours.toFixed(1)} hrs/day ({cursorReadout.band})
                  </span>
                </>
              ) : (
                <span>Scroll to zoom · Shift+drag to pan · Hover plants for warnings</span>
              )}
            </div>
          </footer>
        </div>
      </div>

      {/* Native <dialog> Modals */}
      <CustomPlantModal
        open={showCustomPlantModal}
        onClose={() => setShowCustomPlantModal(false)}
        onAddPlant={handleAddCustomPlant}
      />

      <PlantingPlanModal
        open={showPlanPreviewModal}
        onClose={() => setShowPlanPreviewModal(false)}
        site={site}
        scenario={activeScenario}
        catalog={catalog}
        units={units}
      />
    </div>
  );
}

export default App;
