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
import { RulerInspectorPopup } from './components/overlays/RulerInspectorPopup';
import { PlantSchedulePanel } from './components/overlays/PlantSchedulePanel';
import { QuickTourOverlay } from './components/overlays/QuickTourOverlay';
import { QUICK_TOUR_STEPS } from './constants/quickTourSteps';
import { SiteFixtureInspector } from './components/overlays/SiteFixtureInspector';
import { SitePhotoInspector } from './components/overlays/SitePhotoInspector';
import { SiteReviewDrawer, type SurveyComparisonMode } from './components/overlays/SiteReviewDrawer';
import { SunControlsPopup } from './components/overlays/SunControlsPopup';
import { VisionSettingsModal } from './components/modals/VisionSettingsModal';
import { buildSpeciesMap } from './data/plantCatalog';
import { evaluateScenarioPlacements, findContainingBed } from './engine/placementEngine';
import { buildPlantSchedule, formatPlantScheduleCsv } from './engine/plantSchedule';
import {
  applySunOverrides,
  type BaseSolarInput,
  buildBaseSolarInputKey,
  computeBaseSunMap,
} from './engine/solarEngine';
import { useAssetUrls } from './hooks/useAssetUrls';
import {
  buildArchiveFileName,
  projectStorage,
  triggerBlobDownload,
} from './services/projectStorage';
import {
  type CanvasViewPrefs,
  isWelcomeDismissed,
  loadCanvasViewPrefs,
  loadVisionSettings,
  markWelcomeDismissed,
  saveCanvasViewPrefs,
  saveVisionSettings,
  type VisionSettings,
} from './services/appPrefs';
import {
  countSpeciesPlacements,
  selectExportableProjectData,
} from './state/projectModel';
import { useProjectState } from './state/useProjectState';
import type {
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

export function App(): React.ReactElement {
  const [isDraggingCanvas, setIsDraggingCanvas] = useState(false);
  const [cursorStore] = useState(() => createCursorStore());

  const {
    state,
    dispatch,
    hydrateProject,
    isHydrated,
    hasPersistedProject,
    activeScenario,
    selectedBed,
    allSpecies,
    selectedPlacement,
    selectedRuler,
  } = useProjectState({ persistPaused: isDraggingCanvas });

  const {
    site,
    scenarios,
    customSpecies,
    units,
    activeTab,
    siteReviewComplete,
    snapToGrid,
    gridStepFt,
    canvasTool,
    clearanceSettings,
    selectedBedId,
    selectedPlacementId,
    selectedRulerId,
    selectedSiteItem,
    draftPoints,
    draftPointSmooth,
    drawBedSmooth,
  } = state;

  const [surveyComparisonMode, setSurveyComparisonMode] =
    useState<SurveyComparisonMode>('overlay');

  const assetRegistry = useAssetUrls(site);
  const [fitViewTrigger, setFitViewTrigger] = useState(0);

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
      dispatch({ type: 'SELECT_BED', bedId });
      setActiveVertexIndex(null);
      if (bedId !== null) {
        setActiveDockPopover('none');
      }
    },
    [dispatch],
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
    dispatch({ type: 'SET_ACTIVE_TAB', tab });
  };

  const handleSaveVisionSettings = (nextSettings: VisionSettings) => {
    setVisionSettings(nextSettings);
    saveVisionSettings(nextSettings);
  };

  const handleExtractionApplied = () => {
    setSurveyComparisonMode('extracted-base');
    setFitViewTrigger((n) => n + 1);
  };

  const handleToggleCatalog = () => {
    dispatch({ type: 'SET_CANVAS_TOOL', tool: 'select' });
    setActiveDockPopover('none');
    setShowBuffersPopover(false);
    setShowScheduleDrawer(false);
    setShowCatalog((prev) => !prev);
  };

  const handleToggleBuffersPopover = () => {
    dispatch({ type: 'SET_CANVAS_TOOL', tool: 'select' });
    setActiveDockPopover('none');
    setShowCatalog(false);
    setShowScheduleDrawer(false);
    dispatch({ type: 'SELECT_PLACEMENT', placementId: null });
    setShowBuffersPopover((prev) => !prev);
  };

  const handleToggleScheduleDrawer = () => {
    setShowScheduleDrawer((prev) => {
      const next = !prev;
      if (next) {
        setShowCatalog(false);
        setArmedSpeciesId(null);
        dispatch({ type: 'SELECT_PLACEMENT', placementId: null });
        setShowBuffersPopover(false);
        setActiveDockPopover('none');
        dispatch({ type: 'SET_CANVAS_TOOL', tool: 'select' });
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
      const blob = await projectStorage.exportArchive(selectExportableProjectData(state));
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
      const { record } = await projectStorage.importArchive(file);
      hydrateProject(record);
      assetRegistry.refreshAssets();
      setFitViewTrigger((n) => n + 1);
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
    dispatch({ type: 'CREATE_BLANK_SITE' });
    assetRegistry.refreshAssets();
    setFitViewTrigger((n) => n + 1);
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
    dispatch({ type: 'CLEAR_SITE_BASE' });
    assetRegistry.refreshAssets();
    setFitViewTrigger((n) => n + 1);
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

  const handleSelectRuler = useCallback(
    (rulerId: string | null) => {
      if (rulerId) {
        setShowCatalog(false);
        setShowBuffersPopover(false);
        setActiveDockPopover('none');
      }
      dispatch({ type: 'SELECT_RULER', rulerId });
    },
    [dispatch],
  );

  const handleAddRuler = useCallback(() => {
    setShowCatalog(false);
    setShowBuffersPopover(false);
    setActiveDockPopover('none');
    setArmedSpeciesId(null);
    if (!canvasViewPrefs.showRulers) {
      handleChangeViewPrefs({ showRulers: true });
    }
    const existingCount = activeScenario.rulers?.length ?? 0;
    const offset = (existingCount % 5) * 3;
    const cx = Math.max(10, site.lotWidthFt / 2);
    const cy = Math.max(10, Math.min(site.lotHeightFt - 10, site.lotHeightFt / 2 + offset));
    const halfLen = Math.min(8, Math.max(4, site.lotWidthFt * 0.1));
    dispatch({
      type: 'ADD_RULER',
      ruler: {
        p1: { x: Math.round((cx - halfLen) * 10) / 10, y: Math.round(cy * 10) / 10 },
        p2: { x: Math.round((cx + halfLen) * 10) / 10, y: Math.round(cy * 10) / 10 },
      },
    });
  }, [activeScenario.rulers?.length, canvasViewPrefs.showRulers, dispatch, site.lotHeightFt, site.lotWidthFt]);

  // Delete selected ruler with Delete / Backspace when no text input is focused
  useEffect(() => {
    if (activeTab !== 'planting' || !selectedRulerId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      dispatch({ type: 'DELETE_RULER', rulerId: selectedRulerId });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, dispatch, selectedRulerId]);

  const handlePlaceArmedPlant = useCallback(
    (pt: Point) => {
      if (!armedSpecies) return;
      const containingBed = findContainingBed(pt, activeScenario.gardenBeds);
      dispatch({
        type: 'ADD_PLANT_PLACEMENT',
        placement: {
          bedId: containingBed?.id ?? '',
          speciesId: armedSpecies.id,
          x: pt.x,
          y: pt.y,
        },
      });
    },
    [activeScenario.gardenBeds, armedSpecies, dispatch],
  );

  const handleChangeViewPrefs = (patch: Partial<CanvasViewPrefs>) => {
    setCanvasViewPrefs((prev) => {
      const next = { ...prev, ...patch };
      if (
        next.showGrid === prev.showGrid &&
        next.showSunMap === prev.showSunMap &&
        next.showSlopeZones === prev.showSlopeZones &&
        next.showRulers === prev.showRulers &&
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
    dispatch({ type: 'SET_CANVAS_TOOL', tool: 'select' });
    handleSelectBed(null);
    setActiveDockPopover((prev) => (prev === 'sun' ? 'none' : 'sun'));
  };

  const handleToggleTreesPopover = () => {
    dispatch({ type: 'SET_CANVAS_TOOL', tool: 'select' });
    handleSelectBed(null);
    setActiveDockPopover((prev) => (prev === 'trees' ? 'none' : 'trees'));
  };

  const handleToggleLayersPopover = () => {
    dispatch({ type: 'SET_CANVAS_TOOL', tool: 'select' });
    handleSelectBed(null);
    setShowCatalog(false);
    setShowBuffersPopover(false);
    setShowScheduleDrawer(false);
    dispatch({ type: 'SELECT_PLACEMENT', placementId: null });
    if (activeTab === 'site-review') {
      setSelectedPhotoId(null);
      setPlacingPhotoId(null);
      dispatch({ type: 'SELECT_SITE_ITEM', item: null });
    }
    setActiveDockPopover((prev) => (prev === 'layers' ? 'none' : 'layers'));
  };

  const handleToggleSunBrush = () => {
    setActiveDockPopover('none');
    dispatch({
      type: 'SET_CANVAS_TOOL',
      tool: canvasTool === 'sun-brush' ? 'select' : 'sun-brush',
    });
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
    dispatch({ type: 'SET_CANVAS_TOOL', tool });
  };

  const handleSelectPhoto = useCallback(
    (photoId: string | null) => {
      if (photoId) {
        dispatch({ type: 'SELECT_SITE_ITEM', item: null });
        setActiveDockPopover('none');
      }
      setSelectedPhotoId(photoId);
    },
    [dispatch],
  );

  const handleSelectSiteItem = useCallback(
    (item: SelectedSiteItem | null) => {
      if (item) {
        setSelectedPhotoId(null);
        setActiveDockPopover('none');
      }
      dispatch({ type: 'SELECT_SITE_ITEM', item });
    },
    [dispatch],
  );

  const handlePlacePhotoAt = useCallback(
    (photoId: string, pt: Point) => {
      dispatch({
        type: 'UPDATE_SITE_PHOTO',
        photoId,
        patch: {
          position: pt,
          manualPosition: true,
          exifClamped: false,
        },
      });
      setPlacingPhotoId(null);
    },
    [dispatch],
  );

  const handleCancelPlacePhoto = useCallback(() => setPlacingPhotoId(null), []);

  const handleSelectPlacement = useCallback(
    (id: string | null) => {
      dispatch({ type: 'SELECT_PLACEMENT', placementId: id });
      if (id !== null) {
        setActiveDockPopover('none');
        setShowBuffersPopover(false);
        setShowScheduleDrawer(false);
      }
    },
    [dispatch],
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
        onToggleUnits={() => dispatch({ type: 'TOGGLE_UNITS' })}
        onOpenHelp={() => setIsWelcomeOpen(true)}
      />

      <div className="workspace-column">
        <main className="map-workspace" aria-label="Calibrated property canvas workspace">
          <ContextChip
            site={site}
            scenarios={scenarios}
            activeScenarioId={activeScenario.id}
            onSelectScenario={(scenarioId) => {
              setActiveVertexIndex(null);
              dispatch({ type: 'SELECT_SCENARIO', scenarioId });
            }}
            onCreateScenario={(name) => {
              setActiveVertexIndex(null);
              dispatch({ type: 'CREATE_SCENARIO', name });
            }}
            onDuplicateScenario={(sourceScenarioId) => {
              setActiveVertexIndex(null);
              dispatch({ type: 'DUPLICATE_SCENARIO', sourceScenarioId });
            }}
            onRenameScenario={(scenarioId, name) =>
              dispatch({ type: 'RENAME_SCENARIO', scenarioId, name })
            }
            onDeleteScenario={(scenarioId) => {
              setActiveVertexIndex(null);
              dispatch({ type: 'DELETE_SCENARIO', scenarioId });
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
            dispatch={dispatch}
            fitViewTrigger={fitViewTrigger}
            surveyAssetUrl={surveyAssetUrl}
            surveyComparisonMode={surveyComparisonMode}
            showCalibrationRuler={showCalibrationRuler}
            selectedPhotoId={selectedPhotoId}
            placingPhotoId={placingPhotoId}
            onSelectPhoto={handleSelectPhoto}
            onPlacePhotoAt={handlePlacePhotoAt}
            onCancelPlacePhoto={handleCancelPlacePhoto}
            selectedSiteItem={selectedSiteItem}
            onSelectSiteItem={handleSelectSiteItem}
            selectedBedId={selectedBedId}
            activeVertexIndex={activeVertexIndex}
            draftPoints={draftPoints}
            draftPointSmooth={draftPointSmooth}
            drawBedSmooth={drawBedSmooth}
            cursorStore={cursorStore}
            onDragStateChange={setIsDraggingCanvas}
            sunMapGrid={sunMapGrid}
            showGrid={canvasViewPrefs.showGrid}
            showSunMap={canvasViewPrefs.showSunMap}
            sunDisplayMode={sunDisplayMode}
            sunTimeframe={sunTimeframe}
            sunMapOpacity={sunMapOpacity}
            showSlopeZones={canvasViewPrefs.showSlopeZones}
            showRulers={canvasViewPrefs.showRulers}
            showPlantLabels={canvasViewPrefs.showPlantLabels}
            showStructureLabels={canvasViewPrefs.showStructureLabels}
            showAreaLabels={canvasViewPrefs.showAreaLabels}
            brushRadiusFt={brushRadiusFt}
            brushHours={brushHours}
            onSelectBed={handleSelectBed}
            onSelectVertex={setActiveVertexIndex}
            speciesMap={speciesMap}
            diagnosticsById={diagnosticsById}
            clearanceSettings={clearanceSettings}
            plantColorMode={plantColorMode}
            canopyViewMode={canopyViewMode}
            selectedPlacementId={selectedPlacementId}
            selectedRulerId={selectedRulerId}
            armedSpecies={armedSpecies}
            onSelectPlacement={handleSelectPlacement}
            onSelectRuler={handleSelectRuler}
            onPlaceArmedPlant={handlePlaceArmedPlant}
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
              dispatch={dispatch}
              units={units}
              showCalibrationRuler={showCalibrationRuler}
              hasChipBar={hasSiteReviewChipBar}
              selectedPhotoId={selectedPhotoId}
              visionSettings={visionSettings}
              surveyComparisonMode={surveyComparisonMode}
              onSelectPhoto={handleSelectPhoto}
              onClearSiteBase={handleClearSiteBase}
              onToggleCalibrationRuler={setShowCalibrationRuler}
              onOpenVisionSettings={() => setIsVisionSettingsOpen(true)}
              onExtractionApplied={handleExtractionApplied}
              onChangeComparisonMode={setSurveyComparisonMode}
              onDone={() => {
                dispatch({ type: 'SET_SITE_REVIEW_COMPLETE', complete: true });
                dispatch({ type: 'SELECT_SITE_ITEM', item: null });
                setSelectedPhotoId(null);
                dispatch({ type: 'SET_ACTIVE_TAB', tab: 'sun-beds' });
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
              onUpdatePhoto={(photoId, patch) =>
                dispatch({ type: 'UPDATE_SITE_PHOTO', photoId, patch })
              }
              onDeletePhoto={(photoId) => {
                dispatch({ type: 'DELETE_SITE_PHOTO', photoId });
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
              onUpdateObstacle={(obstacleId, patch) =>
                dispatch({ type: 'UPDATE_OBSTACLE', obstacleId, patch })
              }
              onDeleteObstacle={(obstacleId) =>
                dispatch({ type: 'DELETE_OBSTACLE', obstacleId })
              }
              onUpdateExisting={(featureId, patch) =>
                dispatch({ type: 'UPDATE_EXISTING_FEATURE', featureId, patch })
              }
              onDeleteExisting={(featureId) =>
                dispatch({ type: 'DELETE_EXISTING_FEATURE', featureId })
              }
              onUpdateSlopeZone={(zoneId, patch) =>
                dispatch({ type: 'UPDATE_SLOPE_ZONE', zoneId, patch })
              }
              onDeleteSlopeZone={(zoneId) =>
                dispatch({ type: 'DELETE_SLOPE_ZONE', zoneId })
              }
              onClose={() => dispatch({ type: 'SELECT_SITE_ITEM', item: null })}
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
              units={units}
              gridStepFt={gridStepFt}
              onChangePrefs={handleChangeViewPrefs}
              onChangeGridStep={(stepFt) =>
                dispatch({ type: 'SET_GRID_STEP', gridStepFt: stepFt })
              }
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
              onSetFeatureStatus={(featureId, status) =>
                dispatch({ type: 'SET_FEATURE_STATUS', featureId, status })
              }
              onSetFeatureHeight={(featureId, heightFt) =>
                dispatch({ type: 'SET_FEATURE_HEIGHT', featureId, heightFt })
              }
              onSetObstacleHeight={(obstacleId, heightFt) =>
                dispatch({ type: 'SET_OBSTACLE_HEIGHT', obstacleId, heightFt })
              }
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
              onDeleteCutout={(bedId, cutoutIndex) =>
                dispatch({ type: 'DELETE_BED_CUTOUT', bedId, cutoutIndex })
              }
              onToggleVertexSmooth={(bedId, index) =>
                dispatch({ type: 'TOGGLE_BED_VERTEX_SMOOTH', bedId, index })
              }
              onDeleteVertex={(bedId, index) => {
                dispatch({ type: 'DELETE_BED_VERTEX', bedId, index });
                setActiveVertexIndex(null);
              }}
              onUpdateBed={(bedId, patch) =>
                dispatch({ type: 'UPDATE_BED', bedId, patch })
              }
              onDeleteBed={(bedId) => {
                dispatch({ type: 'DELETE_BED', bedId });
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
                  dispatch({ type: 'SET_CANVAS_TOOL', tool: 'select' });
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
                onUpdatePlacement={(placementId, patch) =>
                  dispatch({ type: 'UPDATE_PLANT_PLACEMENT', placementId, patch })
                }
                onDuplicate={(sourcePlacementId) =>
                  dispatch({ type: 'DUPLICATE_PLANT_PLACEMENT', sourcePlacementId })
                }
                onDelete={(placementId) =>
                  dispatch({ type: 'DELETE_PLANT_PLACEMENT', placementId })
                }
                onClose={() => dispatch({ type: 'SELECT_PLACEMENT', placementId: null })}
              />
            );
          })()}

          {activeTab === 'planting' && selectedRuler && (() => {
            const rulerIndex = (activeScenario.rulers ?? []).findIndex(
              (r) => r.id === selectedRuler.id,
            );
            return (
              <RulerInspectorPopup
                ruler={selectedRuler}
                rulerIndex={rulerIndex >= 0 ? rulerIndex : 0}
                placements={activeScenario.plantPlacements}
                speciesMap={speciesMap}
                units={units}
                onUpdateRuler={(rulerId, patch) =>
                  dispatch({ type: 'UPDATE_RULER', rulerId, patch })
                }
                onDelete={(rulerId) => dispatch({ type: 'DELETE_RULER', rulerId })}
                onClose={() => dispatch({ type: 'SELECT_RULER', rulerId: null })}
              />
            );
          })()}

          {activeTab === 'planting' && showBuffersPopover && (
            <BuffersPopup
              settings={clearanceSettings}
              units={units}
              onChange={(settings) => dispatch({ type: 'SET_CLEARANCE_SETTINGS', settings })}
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
            drawBedSmooth={drawBedSmooth}
            onSetDrawBedSmooth={(smooth) => dispatch({ type: 'SET_DRAW_BED_SMOOTH', smooth })}
            showCalibrationRuler={showCalibrationRuler}
            onTogglePan={() => dispatch({ type: 'TOGGLE_PAN_TOOL' })}
            onToggleSnap={() => dispatch({ type: 'TOGGLE_SNAP_TO_GRID' })}
            onToggleCalibrationRuler={() => setShowCalibrationRuler((prev) => !prev)}
            onSetCanvasTool={handleSetCanvasTool}
            onFinishDraft={() => dispatch({ type: 'FINISH_DRAFT' })}
            onCancelDraft={() => dispatch({ type: 'CANCEL_DRAFT' })}
            onToggleSunPopover={handleToggleSunPopover}
            onToggleTreesPopover={handleToggleTreesPopover}
            onToggleLayersPopover={handleToggleLayersPopover}
            onToggleSunBrush={handleToggleSunBrush}
            onToggleCatalog={handleToggleCatalog}
            onAddRuler={handleAddRuler}
            onToggleCanopyViewMode={() =>
              setCanopyViewMode((m) => (m === 'mature' ? 'year-1' : 'mature'))
            }
            onToggleBuffersPopover={handleToggleBuffersPopover}
            onToggleScheduleDrawer={handleToggleScheduleDrawer}
            onOpenPlantingPlan={() => setIsPlantingPlanOpen(true)}
            onChangeBrushHours={setBrushHours}
            onChangeBrushRadius={setBrushRadiusFt}
            onResetSunOverrides={() => dispatch({ type: 'CLEAR_SUN_OVERRIDES' })}
          />
        </main>

        <StatusFooter
          activeScenario={activeScenario}
          units={units}
          snapToGrid={snapToGrid}
          gridStepFt={gridStepFt}
          cursorStore={cursorStore}
          sunMapGrid={sunMapGrid}
        />
      </div>
      </div>

      <CustomPlantModal
        isOpen={isCustomPlantModalOpen}
        visionSettings={visionSettings}
        customSpecies={customSpecies}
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
            dispatch({ type: 'UPDATE_CUSTOM_SPECIES', species });
          } else {
            dispatch({ type: 'ADD_CUSTOM_SPECIES', species });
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
            dispatch({ type: 'DELETE_CUSTOM_SPECIES', speciesId: deletingSpecies.id });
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
