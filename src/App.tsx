import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { type CanopyViewMode } from './components/canvas/PlacementsLayer';
import { SiteCanvas } from './components/canvas/SiteCanvas';
import { ContextChip } from './components/layout/ContextChip';
import { LeftRail } from './components/layout/LeftRail';
import { StatusFooter } from './components/layout/StatusFooter';
import { CustomPlantModal } from './components/modals/CustomPlantModal';
import { DeletePlantSpeciesModal } from './components/modals/DeletePlantSpeciesModal';
import { PlantingPlanModal } from './components/modals/PlantingPlanModal';
import { WelcomeModal } from './components/modals/WelcomeModal';
import { BedInspectorPopup } from './components/overlays/BedInspectorPopup';
import { BottomDock, type SunBedsDockPopover } from './components/overlays/BottomDock';
import { BuffersPopup } from './components/overlays/BuffersPopup';
import { ExistingTreesPopup } from './components/overlays/ExistingTreesPopup';
import { LayersPopup } from './components/overlays/LayersPopup';
import { PlantCatalogPopup } from './components/overlays/PlantCatalogPopup';
import { PlantColorLegend } from './components/overlays/PlantColorLegend';
import { PlantInspectorPopup } from './components/overlays/PlantInspectorPopup';
import { PlantSchedulePanel } from './components/overlays/PlantSchedulePanel';
import { QuickTourOverlay } from './components/overlays/QuickTourOverlay';
import { QUICK_TOUR_STEPS } from './constants/quickTourSteps';
import { SiteFixtureInspector } from './components/overlays/SiteFixtureInspector';
import { SitePhotoInspector } from './components/overlays/SitePhotoInspector';
import { SiteReviewDrawer, type SurveyComparisonMode } from './components/overlays/SiteReviewDrawer';
import { SunControlsPopup } from './components/overlays/SunControlsPopup';
import { VisionSettingsModal } from './components/modals/VisionSettingsModal';
import { buildSpeciesMap } from './data/plantCatalog';
import { computeSiteBounds } from './engine/geometry';
import { evaluateScenarioPlacements, findContainingBed } from './engine/placementEngine';
import { buildPlantSchedule, formatPlantScheduleCsv } from './engine/plantSchedule';
import {
  applySunOverrides,
  type BaseSolarInput,
  buildBaseSolarInputKey,
  computeBaseSunMap,
} from './engine/solarEngine';
import { useAssetUrls } from './hooks/useAssetUrls';
import { useCanvasViewport } from './hooks/useCanvasViewport';
import {
  buildArchiveFileName,
  exportProjectArchiveBlob,
  importProjectArchiveFile,
  triggerBlobDownload,
} from './services/projectArchive';
import {
  type CanvasViewPrefs,
  loadCanvasViewPrefs,
  saveCanvasViewPrefs,
} from './services/canvasViewPrefs';
import { isWelcomeDismissed, markWelcomeDismissed } from './services/welcomePrefs';
import {
  loadVisionSettings,
  saveVisionSettings,
  type VisionExtractionOutput,
  type VisionSettings,
} from './services/visionExtraction';
import { useProjectState } from './state/useProjectState';
import type {
  DesignScenario,
  PlacementDiagnostics,
  PlantColorMode,
  PlantSpecies,
  Point,
  SelectedSiteItem,
  SunDisplayMode,
  SunTimeframe,
  WorkflowTab,
} from './types/domain';
import { createCursorStore } from './utils/cursorStore';

const EMPTY_DIAGNOSTICS: Record<string, PlacementDiagnostics> = {};

function countSpeciesPlacements(
  scenarios: readonly DesignScenario[],
  speciesId: string,
): number {
  return scenarios.reduce(
    (count, sc) =>
      count + sc.plantPlacements.filter((p) => p.speciesId === speciesId).length,
    0,
  );
}

export function App(): React.ReactElement {
  const [isDraggingCanvas, setIsDraggingCanvas] = useState(false);
  const [cursorStore] = useState(() => createCursorStore());

  const {
    site,
    scenarios,
    activeScenario,
    selectedBed,
    selectedBedId,
    allSpecies,
    customSpecies,
    selectedPlacement,
    selectedPlacementId,
    clearanceSettings,
    selectedSiteItem,
    units,
    activeTab,
    siteReviewComplete,
    snapToGrid,
    gridStepFt,
    canvasTool,
    draftPoints,
    selectScenario,
    createBlankSite,
    clearSiteBase,
    createScenario,
    duplicateScenario,
    renameScenario,
    deleteScenario,
    setPropertySurvey,
    updatePropertySurvey,
    addSitePhotos,
    updateSitePhoto,
    deleteSitePhoto,
    deleteSitePhotos,
    updateSiteMeta,
    setNorthAngle,
    moveCalibrationPoint,
    setKnownDistance,
    applyScaleCalibration,
    moveLotVertex,
    selectSiteItem,
    updateObstacle,
    deleteObstacle,
    moveObstacleVertex,
    insertObstacleVertex,
    deleteObstacleVertex,
    addExistingFeatureAt,
    updateExistingFeature,
    deleteExistingFeature,
    updateSlopeZone,
    deleteSlopeZone,
    moveSlopeZoneVertex,
    insertSlopeZoneVertex,
    deleteSlopeZoneVertex,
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
    applyVisionExtraction,
    applySitePhotoAnalysis,
    addCustomSpecies,
    updateCustomSpecies,
    deleteCustomSpecies,
    selectPlacement,
    addPlantPlacement,
    movePlantPlacement,
    updatePlantPlacement,
    duplicatePlantPlacement,
    deletePlantPlacement,
    setClearanceSettings,
    hydrateProject,
    isHydrated,
    hasPersistedProject,
  } = useProjectState({ persistPaused: isDraggingCanvas });

  const [surveyComparisonMode, setSurveyComparisonMode] =
    useState<SurveyComparisonMode>('overlay');

  const bounds = useMemo(() => {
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
  }, [activeTab, site.lotBoundary, site.lotHeightFt, site.lotWidthFt, surveyComparisonMode]);
  const viewport = useCanvasViewport(bounds, activeTab === 'site-review' ? 380 : 0);
  const assetRegistry = useAssetUrls(site);
  const pendingFitRef = useRef(false);

  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [placingPhotoId, setPlacingPhotoId] = useState<string | null>(null);
  const [activeVertexIndex, setActiveVertexIndex] = useState<number | null>(null);
  const [showCalibrationRuler, setShowCalibrationRuler] = useState(true);

  const [canvasViewPrefs, setCanvasViewPrefs] = useState<CanvasViewPrefs>(() =>
    loadCanvasViewPrefs(),
  );
  const [sunDisplayMode, setSunDisplayMode] = useState<SunDisplayMode>('continuous');
  const [sunTimeframe, setSunTimeframe] = useState<SunTimeframe>('growing-season');
  const [sunMapOpacity, setSunMapOpacity] = useState(0.62);
  const [activeDockPopover, setActiveDockPopover] = useState<SunBedsDockPopover>('none');
  const [brushHours, setBrushHours] = useState(6);
  const [brushRadiusFt, setBrushRadiusFt] = useState(6);

  const [visionSettings, setVisionSettings] = useState<VisionSettings>(() => loadVisionSettings());
  const [isVisionSettingsOpen, setIsVisionSettingsOpen] = useState(false);

  const [showCatalog, setShowCatalog] = useState(false);
  const [armedSpeciesId, setArmedSpeciesId] = useState<string | null>(null);
  const [plantColorMode, setPlantColorMode] = useState<PlantColorMode>('stratum');
  const [canopyViewMode, setCanopyViewMode] = useState<CanopyViewMode>('mature');
  const [showBuffersPopover, setShowBuffersPopover] = useState(false);
  const [showScheduleDrawer, setShowScheduleDrawer] = useState(false);
  const [isPlantingPlanOpen, setIsPlantingPlanOpen] = useState(false);
  const [isCustomPlantModalOpen, setIsCustomPlantModalOpen] = useState(false);
  const [editingSpecies, setEditingSpecies] = useState<PlantSpecies | null>(null);
  const [deletingSpecies, setDeletingSpecies] = useState<PlantSpecies | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [isArchiveBusy, setIsArchiveBusy] = useState(false);
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [welcomeDismissedState, setWelcomeDismissedState] = useState(() => isWelcomeDismissed());
  const hasAutoOpenedWelcomeRef = useRef(false);
  const preTourTabRef = useRef<WorkflowTab>('sun-beds');

  useEffect(() => {
    if (!isHydrated || hasAutoOpenedWelcomeRef.current) return;
    hasAutoOpenedWelcomeRef.current = true;
    if (!isWelcomeDismissed() && !hasPersistedProject) {
      setIsWelcomeOpen(true);
    }
  }, [isHydrated, hasPersistedProject]);

  const sunCellSizeFt = useMemo(
    () => Math.max(1, Math.ceil(Math.sqrt((site.lotWidthFt * site.lotHeightFt) / 40_000))),
    [site.lotHeightFt, site.lotWidthFt],
  );

  const needsSunMap = activeTab !== 'site-review';
  const baseSolarKey = useMemo(
    () =>
      needsSunMap
        ? buildBaseSolarInputKey(site, activeScenario, sunTimeframe, sunCellSizeFt)
        : '',
    [activeScenario, needsSunMap, site, sunCellSizeFt, sunTimeframe],
  );

  const baseSunMapGrid = useMemo(
    () => (baseSolarKey ? computeBaseSunMap(JSON.parse(baseSolarKey) as BaseSolarInput) : undefined),
    [baseSolarKey],
  );

  const sunMapGrid = useMemo(
    () =>
      baseSunMapGrid
        ? applySunOverrides(baseSunMapGrid, activeScenario.sunOverrides)
        : undefined,
    [activeScenario.sunOverrides, baseSunMapGrid],
  );

  useEffect(() => {
    if (pendingFitRef.current) {
      pendingFitRef.current = false;
      viewport.fitToView();
    }
  }, [bounds, viewport]);

  const speciesMap = useMemo(() => buildSpeciesMap(customSpecies), [customSpecies]);

  const diagnosticsById = useMemo(
    () =>
      !needsSunMap || !sunMapGrid
        ? EMPTY_DIAGNOSTICS
        : evaluateScenarioPlacements(
            site,
            activeScenario,
            allSpecies,
            sunMapGrid,
            clearanceSettings,
          ),
    [activeScenario, allSpecies, clearanceSettings, needsSunMap, site, sunMapGrid],
  );

  const totalPlacementWarnings = useMemo(
    () =>
      Object.values(diagnosticsById).reduce(
        (count, diag) => count + diag.violations.filter((v) => v.severity === 'warning').length,
        0,
      ),
    [diagnosticsById],
  );

  const armedSpecies = armedSpeciesId ? speciesMap.get(armedSpeciesId) ?? null : null;

  const handleSelectBed = useCallback(
    (bedId: string | null) => {
      selectBed(bedId);
      setActiveVertexIndex(null);
      if (bedId !== null) {
        setActiveDockPopover('none');
      }
    },
    [selectBed],
  );

  const handleSelectTab = (tab: WorkflowTab) => {
    setActiveVertexIndex(null);
    setActiveDockPopover('none');
    setShowCatalog(false);
    setArmedSpeciesId(null);
    setShowBuffersPopover(false);
    setShowScheduleDrawer(false);
    if (tab === 'sun-beds') {
      handleChangeViewPrefs({ showSunMap: true, showSlopeZones: true });
    }
    setActiveTab(tab);
  };

  const handleSaveVisionSettings = (nextSettings: VisionSettings) => {
    setVisionSettings(nextSettings);
    saveVisionSettings(nextSettings);
  };

  const handleApplyVisionExtraction = (extraction: Partial<VisionExtractionOutput>) => {
    applyVisionExtraction(extraction);
    setSurveyComparisonMode('extracted-base');
    pendingFitRef.current = true;
    viewport.fitToView();
  };

  const handleToggleCatalog = () => {
    setCanvasTool('select');
    setActiveDockPopover('none');
    setShowBuffersPopover(false);
    setShowScheduleDrawer(false);
    setShowCatalog((prev) => !prev);
  };

  const handleToggleBuffersPopover = () => {
    setCanvasTool('select');
    setActiveDockPopover('none');
    setShowCatalog(false);
    setShowScheduleDrawer(false);
    selectPlacement(null);
    setShowBuffersPopover((prev) => !prev);
  };

  const handleToggleScheduleDrawer = () => {
    setShowScheduleDrawer((prev) => {
      const next = !prev;
      if (next) {
        setShowCatalog(false);
        setArmedSpeciesId(null);
        selectPlacement(null);
        setShowBuffersPopover(false);
        setActiveDockPopover('none');
        setCanvasTool('select');
      }
      return next;
    });
  };

  const handleExportScheduleCsv = () => {
    const schedule = buildPlantSchedule(site, activeScenario, speciesMap);
    const csv = formatPlantScheduleCsv(schedule, site, activeScenario, units);
    const slug = `${site.propertyName}-${activeScenario.name}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${slug || 'plant-schedule'}.csv`);
  };

  const handleExportArchive = async () => {
    setArchiveError(null);
    setIsArchiveBusy(true);
    try {
      const blob = await exportProjectArchiveBlob({
        site,
        scenarios,
        activeScenarioId: activeScenario.id,
        customSpecies,
        settings: {
          units,
          activeTab,
          siteReviewComplete,
          snapToGrid,
          gridStepFt,
          clearanceSettings,
        },
      });
      triggerBlobDownload(blob, buildArchiveFileName(site.propertyName));
    } catch (err) {
      setArchiveError(
        err instanceof Error ? err.message : 'Unable to export .gardenbeaver archive.',
      );
    } finally {
      setIsArchiveBusy(false);
    }
  };

  const importArchiveWithStatus = async (file: File): Promise<boolean> => {
    setArchiveError(null);
    setIsArchiveBusy(true);
    try {
      const { record } = await importProjectArchiveFile(file);
      hydrateProject(record);
      assetRegistry.refreshAssets();
      pendingFitRef.current = true;
      setSelectedPhotoId(null);
      setPlacingPhotoId(null);
      setActiveVertexIndex(null);
      setActiveDockPopover('none');
      setShowCatalog(false);
      setArmedSpeciesId(null);
      setShowBuffersPopover(false);
      setShowScheduleDrawer(false);
      setIsPlantingPlanOpen(false);
      return true;
    } catch (err) {
      setArchiveError(
        err instanceof Error ? err.message : 'Unable to import .gardenbeaver archive.',
      );
      return false;
    } finally {
      setIsArchiveBusy(false);
    }
  };

  const handleImportArchive = async (file: File): Promise<void> => {
    await importArchiveWithStatus(file);
  };

  const handleCreateBlankSite = () => {
    createBlankSite();
    assetRegistry.refreshAssets();
    pendingFitRef.current = true;
    viewport.fitToView();
    setSelectedPhotoId(null);
    setPlacingPhotoId(null);
    setActiveVertexIndex(null);
    setActiveDockPopover('none');
    setShowCatalog(false);
    setArmedSpeciesId(null);
    setShowBuffersPopover(false);
    setShowScheduleDrawer(false);
    setIsPlantingPlanOpen(false);
    setSurveyComparisonMode('overlay');
    setShowCalibrationRuler(true);
    setArchiveError(null);
  };

  const handleClearSiteBase = () => {
    clearSiteBase();
    assetRegistry.refreshAssets();
    pendingFitRef.current = true;
    viewport.fitToView();
    setSelectedPhotoId(null);
    setPlacingPhotoId(null);
    setActiveVertexIndex(null);
    setActiveDockPopover('none');
    setShowCatalog(false);
    setArmedSpeciesId(null);
    setShowBuffersPopover(false);
    setShowScheduleDrawer(false);
    setIsPlantingPlanOpen(false);
    setSurveyComparisonMode('overlay');
    setShowCalibrationRuler(true);
    setArchiveError(null);
  };

  const handleDismissWelcome = () => {
    markWelcomeDismissed();
    setWelcomeDismissedState(true);
    setIsWelcomeOpen(false);
  };

  const handleStartMyProperty = () => {
    markWelcomeDismissed();
    setWelcomeDismissedState(true);
    setIsWelcomeOpen(false);
    setIsTourOpen(false);
    handleCreateBlankSite();
    handleSelectTab('site-review');
  };

  const handleStartTour = () => {
    markWelcomeDismissed();
    setWelcomeDismissedState(true);
    setIsWelcomeOpen(false);
    preTourTabRef.current = activeTab;
    setTourStepIndex(0);
    handleSelectTab(QUICK_TOUR_STEPS[0]!.tab);
    setIsTourOpen(true);
  };

  const handleTourStepChange = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(nextIndex, QUICK_TOUR_STEPS.length - 1));
    setTourStepIndex(clamped);
    handleSelectTab(QUICK_TOUR_STEPS[clamped]!.tab);
  };

  const handleCloseTour = () => {
    setIsTourOpen(false);
    handleSelectTab(preTourTabRef.current);
  };

  const handleImportArchiveFromWelcome = async (file: File) => {
    const ok = await importArchiveWithStatus(file);
    if (ok) {
      markWelcomeDismissed();
      setWelcomeDismissedState(true);
      setIsWelcomeOpen(false);
    }
  };

  const handlePlaceArmedPlant = useCallback(
    (pt: Point) => {
      if (!armedSpecies) return;
      const containingBed = findContainingBed(pt, activeScenario.gardenBeds);
      addPlantPlacement({
        bedId: containingBed?.id ?? '',
        speciesId: armedSpecies.id,
        x: pt.x,
        y: pt.y,
      });
    },
    [activeScenario.gardenBeds, addPlantPlacement, armedSpecies],
  );

  const handleChangeViewPrefs = (patch: Partial<CanvasViewPrefs>) => {
    setCanvasViewPrefs((prev) => {
      const next = { ...prev, ...patch };
      if (
        next.showSunMap === prev.showSunMap &&
        next.showSlopeZones === prev.showSlopeZones &&
        next.showPlantLabels === prev.showPlantLabels &&
        next.showStructureLabels === prev.showStructureLabels &&
        next.showAreaLabels === prev.showAreaLabels
      ) {
        return prev;
      }
      saveCanvasViewPrefs(next);
      return next;
    });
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

  const handleToggleLayersPopover = () => {
    setCanvasTool('select');
    handleSelectBed(null);
    setShowCatalog(false);
    setShowBuffersPopover(false);
    setShowScheduleDrawer(false);
    selectPlacement(null);
    if (activeTab === 'site-review') {
      setSelectedPhotoId(null);
      setPlacingPhotoId(null);
      selectSiteItem(null);
    }
    setActiveDockPopover((prev) => (prev === 'layers' ? 'none' : 'layers'));
  };

  const handleToggleSunBrush = () => {
    setActiveDockPopover('none');
    setCanvasTool(canvasTool === 'sun-brush' ? 'select' : 'sun-brush');
  };

  const handleSetCanvasTool = (tool: typeof canvasTool) => {
    if (
      tool === 'draw-bed' ||
      tool === 'draw-cutout' ||
      tool === 'sun-brush' ||
      tool === 'draw-obstacle' ||
      tool === 'draw-slope-zone' ||
      tool === 'add-existing'
    ) {
      setActiveDockPopover('none');
    }
    setCanvasTool(tool);
  };

  const handlePaintSunBrush = useCallback(
    (pt: Point) => {
      addSunOverrideStroke({
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        x: pt.x,
        y: pt.y,
        radiusFt: brushRadiusFt,
        hours: brushHours,
      });
    },
    [addSunOverrideStroke, brushHours, brushRadiusFt],
  );

  const handleSelectPhoto = useCallback(
    (photoId: string | null) => {
      if (photoId) {
        selectSiteItem(null);
        setActiveDockPopover('none');
      }
      setSelectedPhotoId(photoId);
    },
    [selectSiteItem],
  );

  const handleSelectSiteItem = useCallback(
    (item: SelectedSiteItem | null) => {
      if (item) {
        setSelectedPhotoId(null);
        setActiveDockPopover('none');
      }
      selectSiteItem(item);
    },
    [selectSiteItem],
  );

  const handlePlacePhotoAt = useCallback(
    (photoId: string, pt: Point) => {
      updateSitePhoto(photoId, {
        position: pt,
        manualPosition: true,
        exifClamped: false,
      });
      setPlacingPhotoId(null);
    },
    [updateSitePhoto],
  );

  const handleCancelPlacePhoto = useCallback(() => setPlacingPhotoId(null), []);

  const handleMoveExistingFeature = useCallback(
    (id: string, pt: Point) => updateExistingFeature(id, { center: pt }),
    [updateExistingFeature],
  );

  const handleUpdateObstacleLabelOffset = useCallback(
    (id: string, labelOffset: Point) => updateObstacle(id, { labelOffset }),
    [updateObstacle],
  );

  const handleUpdateExistingFeatureLabelOffset = useCallback(
    (id: string, labelOffset: Point) => updateExistingFeature(id, { labelOffset }),
    [updateExistingFeature],
  );

  const handleSelectPlacement = useCallback(
    (id: string | null) => {
      selectPlacement(id);
      if (id !== null) {
        setActiveDockPopover('none');
        setShowBuffersPopover(false);
        setShowScheduleDrawer(false);
      }
    },
    [selectPlacement],
  );

  const handleDisarmSpecies = useCallback(() => setArmedSpeciesId(null), []);

  // Clear photo selection when leaving Site Review or if selected photo is removed
  useEffect(() => {
    if (activeTab !== 'site-review') {
      setSelectedPhotoId(null);
      setPlacingPhotoId(null);
      return;
    }
    if (selectedPhotoId && !site.sitePhotos.some((p) => p.id === selectedPhotoId)) {
      setSelectedPhotoId(null);
    }
    if (placingPhotoId && (!selectedPhotoId || placingPhotoId !== selectedPhotoId)) {
      setPlacingPhotoId(null);
    }
  }, [activeTab, placingPhotoId, selectedPhotoId, site.sitePhotos]);

  const selectedPhotoIndex = useMemo(
    () => site.sitePhotos.findIndex((p) => p.id === selectedPhotoId),
    [site.sitePhotos, selectedPhotoId],
  );
  const selectedPhoto =
    selectedPhotoIndex >= 0 ? site.sitePhotos[selectedPhotoIndex] : undefined;

  const surveyAssetUrl = site.propertySurvey
    ? activeTab === 'site-review' &&
      surveyComparisonMode === 'overlay' &&
      site.propertySurvey.croppedAssetId &&
      assetRegistry.urls[site.propertySurvey.croppedAssetId]
      ? assetRegistry.urls[site.propertySurvey.croppedAssetId]
      : assetRegistry.urls[site.propertySurvey.assetId]
    : undefined;

  const selectedPhotoUrl = selectedPhoto?.assetId
    ? assetRegistry.urls[selectedPhoto.assetId]
    : undefined;

  const hasSiteReviewChipBar =
    activeTab === 'site-review' &&
    (canvasTool === 'draw-obstacle' ||
      canvasTool === 'draw-slope-zone' ||
      canvasTool === 'add-existing');

  return (
    <>
      <div className="app-shell">
      <h1 className="visually-hidden">GardenBeaver — {site.propertyName}</h1>

      <LeftRail
        activeTab={activeTab}
        siteReviewComplete={siteReviewComplete}
        units={units}
        onSelectTab={handleSelectTab}
        onToggleUnits={toggleUnits}
        onOpenHelp={() => setIsWelcomeOpen(true)}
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
            onCreateBlankSite={handleCreateBlankSite}
            onExportArchive={handleExportArchive}
            onImportArchive={handleImportArchive}
            archiveError={archiveError}
            isArchiveBusy={isArchiveBusy}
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
            surveyComparisonMode={surveyComparisonMode}
            showCalibrationRuler={showCalibrationRuler}
            selectedPhotoId={selectedPhotoId}
            placingPhotoId={placingPhotoId}
            onSelectPhoto={handleSelectPhoto}
            onUpdatePhoto={updateSitePhoto}
            onPlacePhotoAt={handlePlacePhotoAt}
            onCancelPlacePhoto={handleCancelPlacePhoto}
            selectedSiteItem={selectedSiteItem}
            onSelectSiteItem={handleSelectSiteItem}
            onMoveCalibrationPoint={moveCalibrationPoint}
            onMoveLotVertex={moveLotVertex}
            onMoveObstacleVertex={moveObstacleVertex}
            onInsertObstacleVertex={insertObstacleVertex}
            onDeleteObstacleVertex={deleteObstacleVertex}
            onMoveExistingFeature={handleMoveExistingFeature}
            onUpdateObstacleLabelOffset={handleUpdateObstacleLabelOffset}
            onUpdateExistingFeatureLabelOffset={handleUpdateExistingFeatureLabelOffset}
            onAddExistingFeatureAt={addExistingFeatureAt}
            onMoveSlopeZoneVertex={moveSlopeZoneVertex}
            onInsertSlopeZoneVertex={insertSlopeZoneVertex}
            onDeleteSlopeZoneVertex={deleteSlopeZoneVertex}
            selectedBedId={selectedBedId}
            activeVertexIndex={activeVertexIndex}
            draftPoints={draftPoints}
            cursorStore={cursorStore}
            onDragStateChange={setIsDraggingCanvas}
            sunMapGrid={sunMapGrid}
            showSunMap={canvasViewPrefs.showSunMap}
            sunDisplayMode={sunDisplayMode}
            sunTimeframe={sunTimeframe}
            sunMapOpacity={sunMapOpacity}
            showSlopeZones={canvasViewPrefs.showSlopeZones}
            showPlantLabels={canvasViewPrefs.showPlantLabels}
            showStructureLabels={canvasViewPrefs.showStructureLabels}
            showAreaLabels={canvasViewPrefs.showAreaLabels}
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
            speciesMap={speciesMap}
            diagnosticsById={diagnosticsById}
            plantColorMode={plantColorMode}
            canopyViewMode={canopyViewMode}
            selectedPlacementId={selectedPlacementId}
            armedSpecies={armedSpecies}
            onSelectPlacement={handleSelectPlacement}
            onPlaceArmedPlant={handlePlaceArmedPlant}
            onMovePlacement={movePlantPlacement}
            onDisarmSpecies={handleDisarmSpecies}
          />

          {activeTab === 'planting' && !showCatalog && (
            <div
              className={
                totalPlacementWarnings > 0
                  ? 'floating-status-pill warn'
                  : 'floating-status-pill ok'
              }
              data-hud="status-pill"
              role="status"
            >
              {totalPlacementWarnings === 0 ? (
                <>
                  <Check size={13} aria-hidden="true" />
                  <span>All {activeScenario.plantPlacements.length} placements clear</span>
                </>
              ) : (
                <span>
                  {totalPlacementWarnings} Clearance{' '}
                  {totalPlacementWarnings === 1 ? 'Warning' : 'Warnings'}
                </span>
              )}
            </div>
          )}

          {activeTab === 'planting' && armedSpecies && (
            <div className="floating-armed-pill" data-hud="armed-pill" role="status">
              <span className="armed-pill-text">
                Click bed to place <strong>{armedSpecies.commonName}</strong>
              </span>
              <button
                type="button"
                className="chip-action-btn primary"
                onClick={() => setArmedSpeciesId(null)}
              >
                <X size={12} aria-hidden="true" />
                <span>Done</span>
              </button>
            </div>
          )}

          {activeTab === 'site-review' && placingPhotoId && selectedPhoto && (
            <div className="floating-armed-pill" data-hud="placing-photo-pill" role="status">
              <span className="armed-pill-text">
                Click canvas to place pin for <strong>{selectedPhoto.title}</strong>
              </span>
              <button
                type="button"
                className="chip-action-btn primary"
                onClick={() => setPlacingPhotoId(null)}
              >
                <X size={12} aria-hidden="true" />
                <span>Cancel</span>
              </button>
            </div>
          )}

          {activeTab === 'site-review' && (
            <SiteReviewDrawer
              site={site}
              units={units}
              showCalibrationRuler={showCalibrationRuler}
              hasChipBar={hasSiteReviewChipBar}
              selectedPhotoId={selectedPhotoId}
              visionSettings={visionSettings}
              surveyComparisonMode={surveyComparisonMode}
              onSelectPhoto={handleSelectPhoto}
              onSetSurvey={setPropertySurvey}
              onUpdateSurvey={updatePropertySurvey}
              onAddPhotos={addSitePhotos}
              onDeletePhotos={(photoIds) => {
                deleteSitePhotos(photoIds);
                if (selectedPhotoId && photoIds.includes(selectedPhotoId)) {
                  setSelectedPhotoId(null);
                }
                if (placingPhotoId && photoIds.includes(placingPhotoId)) {
                  setPlacingPhotoId(null);
                }
              }}
              onClearSiteBase={handleClearSiteBase}
              onRegisterAssetBlob={assetRegistry.registerAssetBlob}
              onToggleCalibrationRuler={setShowCalibrationRuler}
              onChangeKnownDistance={setKnownDistance}
              onApplyScaleCalibration={() => applyScaleCalibration()}
              onSetNorthAngle={setNorthAngle}
              onUpdateSiteMeta={updateSiteMeta}
              onOpenVisionSettings={() => setIsVisionSettingsOpen(true)}
              onApplyExtraction={handleApplyVisionExtraction}
              onApplyPhotoAnalysis={applySitePhotoAnalysis}
              onChangeComparisonMode={setSurveyComparisonMode}
              onDone={() => {
                setSiteReviewComplete(true);
                selectSiteItem(null);
                setSelectedPhotoId(null);
                setActiveTab('sun-beds');
              }}
            />
          )}

          {activeTab === 'site-review' && selectedPhoto && !selectedSiteItem && (
            <SitePhotoInspector
              photo={selectedPhoto}
              photoIndex={selectedPhotoIndex}
              photoUrl={selectedPhotoUrl}
              northAngleDeg={site.northAngleDeg}
              hasChipBar={hasSiteReviewChipBar}
              isPlacingPin={placingPhotoId === selectedPhoto.id}
              onTogglePlacePin={() =>
                setPlacingPhotoId((prev) =>
                  prev === selectedPhoto.id ? null : selectedPhoto.id,
                )
              }
              onUpdatePhoto={updateSitePhoto}
              onDeletePhoto={(photoId) => {
                deleteSitePhoto(photoId);
                setSelectedPhotoId(null);
                if (placingPhotoId === photoId) {
                  setPlacingPhotoId(null);
                }
              }}
              onClose={() => {
                setSelectedPhotoId(null);
                setPlacingPhotoId(null);
              }}
            />
          )}

          {activeTab === 'site-review' && selectedSiteItem && !selectedPhoto && (
            <SiteFixtureInspector
              selectedItem={selectedSiteItem}
              obstacles={site.obstacles}
              existingFeatures={site.existingFeatures}
              slopeZones={site.slopeZones}
              units={units}
              hasChipBar={hasSiteReviewChipBar}
              onUpdateObstacle={updateObstacle}
              onDeleteObstacle={deleteObstacle}
              onUpdateExisting={updateExistingFeature}
              onDeleteExisting={deleteExistingFeature}
              onUpdateSlopeZone={updateSlopeZone}
              onDeleteSlopeZone={deleteSlopeZone}
              onClose={() => selectSiteItem(null)}
            />
          )}

          {activeTab === 'sun-beds' && activeDockPopover === 'sun' && (
            <SunControlsPopup
              displayMode={sunDisplayMode}
              timeframe={sunTimeframe}
              opacity={sunMapOpacity}
              onChangeDisplayMode={setSunDisplayMode}
              onChangeTimeframe={setSunTimeframe}
              onChangeOpacity={setSunMapOpacity}
              onClose={() => setActiveDockPopover('none')}
            />
          )}

          {activeDockPopover === 'layers' && (
            <LayersPopup
              activeTab={activeTab}
              prefs={canvasViewPrefs}
              onChangePrefs={handleChangeViewPrefs}
              onClose={() => setActiveDockPopover('none')}
            />
          )}

          {activeTab === 'sun-beds' && activeDockPopover === 'trees' && (
            <ExistingTreesPopup
              scenarioName={activeScenario.name}
              existingFeatures={site.existingFeatures}
              featureStatuses={activeScenario.featureStatuses}
              featureHeightOverrides={activeScenario.featureHeightOverrides}
              obstacles={site.obstacles}
              obstacleHeightOverrides={activeScenario.obstacleHeightOverrides}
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

          {activeTab === 'planting' && showCatalog && (
            <PlantCatalogPopup
              speciesCatalog={allSpecies}
              armedSpeciesId={armedSpeciesId}
              units={units}
              siteZone={site.usdaZone}
              onArmSpecies={(id) => {
                setArmedSpeciesId(id);
                if (id !== null) {
                  setCanvasTool('select');
                }
              }}
              onOpenCustomModal={() => {
                setEditingSpecies(null);
                setIsCustomPlantModalOpen(true);
              }}
              onEditSpecies={(sp) => {
                setEditingSpecies(sp);
                setIsCustomPlantModalOpen(true);
              }}
              onDeleteSpecies={(sp) => setDeletingSpecies(sp)}
              onClose={() => setShowCatalog(false)}
            />
          )}

          {activeTab === 'planting' && selectedPlacement && (() => {
            const sp = speciesMap.get(selectedPlacement.speciesId);
            if (!sp) return null;
            const bed = activeScenario.gardenBeds.find((b) => b.id === selectedPlacement.bedId);
            return (
              <PlantInspectorPopup
                placement={selectedPlacement}
                species={sp}
                bed={bed}
                diagnostics={diagnosticsById[selectedPlacement.id]}
                units={units}
                onUpdatePlacement={updatePlantPlacement}
                onDuplicate={(id) => {
                  duplicatePlantPlacement(id);
                }}
                onDelete={deletePlantPlacement}
                onClose={() => selectPlacement(null)}
              />
            );
          })()}

          {activeTab === 'planting' && showBuffersPopover && (
            <BuffersPopup
              settings={clearanceSettings}
              units={units}
              onChange={setClearanceSettings}
              onClose={() => setShowBuffersPopover(false)}
            />
          )}

          {activeTab === 'planting' && !showScheduleDrawer && (
            <PlantColorLegend
              colorMode={plantColorMode}
              onChangeColorMode={setPlantColorMode}
            />
          )}

          {activeTab === 'planting' && showScheduleDrawer && (
            <PlantSchedulePanel
              site={site}
              scenario={activeScenario}
              speciesMap={speciesMap}
              units={units}
              onExportCsv={handleExportScheduleCsv}
              onOpenPlantingPlan={() => setIsPlantingPlanOpen(true)}
              onClose={() => setShowScheduleDrawer(false)}
            />
          )}

          <BottomDock
            activeTab={activeTab}
            canvasTool={canvasTool}
            snapToGrid={snapToGrid}
            units={units}
            activeDockPopover={activeDockPopover}
            showCatalog={showCatalog}
            canopyViewMode={canopyViewMode}
            showBuffersPopover={showBuffersPopover}
            showScheduleDrawer={showScheduleDrawer}
            brushHours={brushHours}
            brushRadiusFt={brushRadiusFt}
            overrideCount={activeScenario.sunOverrides.length}
            draftPointsCount={draftPoints.length}
            showCalibrationRuler={showCalibrationRuler}
            onTogglePan={togglePanTool}
            onToggleSnap={toggleSnapToGrid}
            onToggleCalibrationRuler={() => setShowCalibrationRuler((prev) => !prev)}
            onSetCanvasTool={handleSetCanvasTool}
            onFinishDraft={finishDraft}
            onCancelDraft={cancelDraft}
            onToggleSunPopover={handleToggleSunPopover}
            onToggleTreesPopover={handleToggleTreesPopover}
            onToggleLayersPopover={handleToggleLayersPopover}
            onToggleSunBrush={handleToggleSunBrush}
            onToggleCatalog={handleToggleCatalog}
            onToggleCanopyViewMode={() =>
              setCanopyViewMode((m) => (m === 'mature' ? 'year-1' : 'mature'))
            }
            onToggleBuffersPopover={handleToggleBuffersPopover}
            onToggleScheduleDrawer={handleToggleScheduleDrawer}
            onOpenPlantingPlan={() => setIsPlantingPlanOpen(true)}
            onChangeBrushHours={setBrushHours}
            onChangeBrushRadius={setBrushRadiusFt}
            onResetSunOverrides={clearSunOverrides}
          />
        </main>

        <StatusFooter
          activeScenario={activeScenario}
          units={units}
          snapToGrid={snapToGrid}
          cursorStore={cursorStore}
          sunMapGrid={sunMapGrid}
        />
      </div>
      </div>

      <CustomPlantModal
        isOpen={isCustomPlantModalOpen}
        visionSettings={visionSettings}
        existingCodes={allSpecies
          .filter((sp) => sp.id !== editingSpecies?.id)
          .map((sp) => sp.code)}
        initialSpecies={editingSpecies ?? undefined}
        isCodeTaken={(code) =>
          allSpecies.some(
            (sp) =>
              sp.id !== editingSpecies?.id &&
              sp.code.toUpperCase() === code.toUpperCase(),
          )
        }
        placementCount={
          editingSpecies ? countSpeciesPlacements(scenarios, editingSpecies.id) : 0
        }
        onClose={() => {
          setIsCustomPlantModalOpen(false);
          setEditingSpecies(null);
        }}
        onSave={(species) => {
          if (editingSpecies) {
            updateCustomSpecies(species);
          } else {
            addCustomSpecies(species);
            setArmedSpeciesId(species.id);
          }
        }}
      />

      {deletingSpecies && (
        <DeletePlantSpeciesModal
          isOpen
          species={deletingSpecies}
          placementCount={countSpeciesPlacements(scenarios, deletingSpecies.id)}
          onCancel={() => setDeletingSpecies(null)}
          onConfirm={() => {
            deleteCustomSpecies(deletingSpecies.id);
            if (armedSpeciesId === deletingSpecies.id) {
              setArmedSpeciesId(null);
            }
            setDeletingSpecies(null);
          }}
        />
      )}

      <PlantingPlanModal
        isOpen={isPlantingPlanOpen}
        site={site}
        scenario={activeScenario}
        speciesMap={speciesMap}
        units={units}
        plantColorMode={plantColorMode}
        onClose={() => setIsPlantingPlanOpen(false)}
      />

      {(activeTab === 'site-review' || isVisionSettingsOpen) && (
        <VisionSettingsModal
          open={isVisionSettingsOpen}
          settings={visionSettings}
          onSave={handleSaveVisionSettings}
          onClose={() => setIsVisionSettingsOpen(false)}
        />
      )}

      <WelcomeModal
        open={isWelcomeOpen}
        isReturning={welcomeDismissedState || hasPersistedProject}
        isArchiveBusy={isArchiveBusy}
        archiveError={archiveError}
        onDismiss={handleDismissWelcome}
        onStartMyProperty={handleStartMyProperty}
        onStartTour={handleStartTour}
        onImportArchiveFile={(file) => void handleImportArchiveFromWelcome(file)}
      />

      <QuickTourOverlay
        open={isTourOpen}
        stepIndex={tourStepIndex}
        isReturning={welcomeDismissedState || hasPersistedProject}
        onStepChange={handleTourStepChange}
        onFinishExplore={handleCloseTour}
        onStartMyProperty={handleStartMyProperty}
        onSkip={handleCloseTour}
      />
    </>
  );
}

export default App;
