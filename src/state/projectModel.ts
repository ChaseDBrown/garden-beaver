import { STARTER_PLANT_CATALOG } from '../data/plantCatalog';
import { DEFAULT_CLEARANCE_SETTINGS, INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import {
  applyScaleCalibrationToSite,
  computeCalibrationMetrics,
  deriveUsdaZoneFromLatitude,
  scaleScenarioCoordinates,
} from '../engine/calibration';
import { findContainingBed } from '../engine/placementEngine';
import type { ExportableProjectData, PersistedProjectRecord } from '../services/projectStorage';
import { attachPhotoInsights, reprojectUnmovedGpsPhotos } from '../services/siteIngestion';
import type { SitePhotoAnalysisOutput, VisionExtractionOutput } from '../services/visionSchemas';
import type {
  CanvasTool,
  ClearanceSettings,
  DesignScenario,
  ExistingFeature,
  FeatureStatus,
  GardenBed,
  MeasurementRuler,
  Obstacle,
  PlantPlacement,
  PlantSpecies,
  Point,
  PropertySurvey,
  SelectedSiteItem,
  SiteBase,
  SitePhoto,
  SlopeZone,
  SunOverrideStroke,
  UnitSystem,
  WorkflowTab,
} from '../types/domain';
import {
  compassHeadingToScreenHeading,
  computeMedianGps,
  isDefaultBlankCoordinates,
  normalizeDegrees,
} from '../utils/exif';
import { FT_TO_M } from '../utils/units';

export const IMPERIAL_GRID_PRESETS_FT = [1, 2, 5, 10] as const;
export const METRIC_GRID_PRESETS_M = [0.5, 1, 2, 5] as const;
export const MIN_GRID_STEP_FT = 0.25;
export const MAX_GRID_STEP_FT = 50;
export const MIN_GRID_STEP_M = 0.1;
export const MAX_GRID_STEP_M = 20;

export function getDefaultGridStepFt(units: UnitSystem): number {
  return units === 'metric' ? 1 / FT_TO_M : 2;
}

export function clampGridStepFt(gridStepFt: number, units: UnitSystem): number {
  if (!Number.isFinite(gridStepFt) || gridStepFt <= 0) {
    return getDefaultGridStepFt(units);
  }
  if (units === 'metric') {
    const minFt = MIN_GRID_STEP_M / FT_TO_M;
    const maxFt = MAX_GRID_STEP_M / FT_TO_M;
    return Math.max(minFt, Math.min(maxFt, gridStepFt));
  }
  return Math.max(MIN_GRID_STEP_FT, Math.min(MAX_GRID_STEP_FT, gridStepFt));
}

export function mapGridStepForUnits(
  gridStepFt: number,
  fromUnits: UnitSystem,
  toUnits: UnitSystem,
): number {
  if (fromUnits === toUnits) return gridStepFt;
  if (fromUnits === 'imperial') {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < IMPERIAL_GRID_PRESETS_FT.length; i++) {
      const dist = Math.abs(gridStepFt - IMPERIAL_GRID_PRESETS_FT[i]!);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return METRIC_GRID_PRESETS_M[bestIdx]! / FT_TO_M;
  }
  const currentMeters = gridStepFt * FT_TO_M;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < METRIC_GRID_PRESETS_M.length; i++) {
    const dist = Math.abs(currentMeters - METRIC_GRID_PRESETS_M[i]!);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return IMPERIAL_GRID_PRESETS_FT[bestIdx]!;
}

export interface ProjectState {
  site: SiteBase;
  scenarios: DesignScenario[];
  activeScenarioId: string;
  customSpecies: PlantSpecies[];
  units: UnitSystem;
  activeTab: WorkflowTab;
  siteReviewComplete: boolean;
  snapToGrid: boolean;
  gridStepFt: number;
  canvasTool: CanvasTool;
  clearanceSettings: ClearanceSettings;
  selectedBedId: string | null;
  selectedPlacementId: string | null;
  selectedRulerId: string | null;
  selectedSiteItem: SelectedSiteItem | null;
  draftPoints: Point[];
  draftPointSmooth: boolean[];
  drawBedSmooth: boolean;
}

export type ProjectAction =
  | { type: 'SELECT_SCENARIO'; scenarioId: string }
  | { type: 'CREATE_BLANK_SITE' }
  | { type: 'CLEAR_SITE_BASE' }
  | { type: 'CREATE_SCENARIO'; name: string; description?: string; id?: string }
  | { type: 'DUPLICATE_SCENARIO'; sourceScenarioId?: string; newName?: string; id?: string }
  | { type: 'RENAME_SCENARIO'; scenarioId: string; name: string }
  | { type: 'DELETE_SCENARIO'; scenarioId: string }
  | { type: 'SET_PROPERTY_SURVEY'; survey: PropertySurvey | undefined }
  | { type: 'UPDATE_PROPERTY_SURVEY'; patch: Partial<PropertySurvey> }
  | { type: 'ADD_SITE_PHOTOS'; photos: SitePhoto[] }
  | { type: 'UPDATE_SITE_PHOTO'; photoId: string; patch: Partial<SitePhoto> }
  | { type: 'DELETE_SITE_PHOTO'; photoId: string }
  | { type: 'DELETE_SITE_PHOTOS'; photoIds: string[] }
  | {
      type: 'UPDATE_SITE_META';
      patch: Partial<
        Pick<
          SiteBase,
          'propertyName' | 'address' | 'latitude' | 'longitude' | 'usdaZone' | 'usdaSubzone'
        >
      >;
    }
  | { type: 'SET_NORTH_ANGLE'; northAngleDeg: number }
  | { type: 'MOVE_CALIBRATION_POINT'; which: 'p1' | 'p2'; point: Point }
  | { type: 'SET_KNOWN_DISTANCE'; knownDistanceFt: number }
  | { type: 'APPLY_SCALE_CALIBRATION'; targetDistanceFt?: number }
  | { type: 'MOVE_LOT_VERTEX'; index: number; point: Point }
  | { type: 'SELECT_SITE_ITEM'; item: SelectedSiteItem | null }
  | { type: 'ADD_OBSTACLE'; obstacle: Obstacle }
  | { type: 'UPDATE_OBSTACLE'; obstacleId: string; patch: Partial<Obstacle> }
  | { type: 'DELETE_OBSTACLE'; obstacleId: string }
  | { type: 'MOVE_OBSTACLE_VERTEX'; obstacleId: string; index: number; point: Point }
  | { type: 'INSERT_OBSTACLE_VERTEX'; obstacleId: string; afterIndex: number; point: Point }
  | { type: 'DELETE_OBSTACLE_VERTEX'; obstacleId: string; index: number }
  | { type: 'ADD_EXISTING_FEATURE'; feature: ExistingFeature }
  | { type: 'ADD_EXISTING_FEATURE_AT'; point: Point; id?: string }
  | { type: 'UPDATE_EXISTING_FEATURE'; featureId: string; patch: Partial<ExistingFeature> }
  | { type: 'DELETE_EXISTING_FEATURE'; featureId: string }
  | { type: 'ADD_SLOPE_ZONE'; zone: SlopeZone }
  | { type: 'UPDATE_SLOPE_ZONE'; zoneId: string; patch: Partial<SlopeZone> }
  | { type: 'DELETE_SLOPE_ZONE'; zoneId: string }
  | { type: 'MOVE_SLOPE_ZONE_VERTEX'; zoneId: string; index: number; point: Point }
  | { type: 'INSERT_SLOPE_ZONE_VERTEX'; zoneId: string; afterIndex: number; point: Point }
  | { type: 'DELETE_SLOPE_ZONE_VERTEX'; zoneId: string; index: number }
  | { type: 'TOGGLE_UNITS' }
  | { type: 'SET_UNITS'; units: UnitSystem }
  | { type: 'SET_ACTIVE_TAB'; tab: WorkflowTab }
  | { type: 'TOGGLE_SNAP_TO_GRID' }
  | { type: 'SET_GRID_STEP'; gridStepFt: number }
  | { type: 'SET_CANVAS_TOOL'; tool: CanvasTool }
  | { type: 'TOGGLE_PAN_TOOL' }
  | { type: 'SET_SITE_REVIEW_COMPLETE'; complete: boolean }
  | { type: 'HYDRATE_PROJECT'; record: PersistedProjectRecord }
  | { type: 'SET_FEATURE_STATUS'; featureId: string; status: FeatureStatus }
  | { type: 'ADD_SUN_OVERRIDE_STROKE'; stroke: SunOverrideStroke }
  | { type: 'CLEAR_SUN_OVERRIDES' }
  | { type: 'SET_OBSTACLE_HEIGHT'; obstacleId: string; heightFt: number }
  | { type: 'SET_FEATURE_HEIGHT'; featureId: string; heightFt: number }
  | { type: 'SELECT_BED'; bedId: string | null }
  | { type: 'ADD_DRAFT_POINT'; point: Point; smooth?: boolean }
  | { type: 'SET_DRAW_BED_SMOOTH'; smooth: boolean }
  | { type: 'UNDO_DRAFT_POINT' }
  | { type: 'CANCEL_DRAFT' }
  | { type: 'FINISH_DRAFT' }
  | { type: 'UPDATE_BED'; bedId: string; patch: Partial<GardenBed> }
  | { type: 'DELETE_BED'; bedId: string }
  | { type: 'MOVE_BED_VERTEX'; bedId: string; index: number; point: Point }
  | { type: 'TOGGLE_BED_VERTEX_SMOOTH'; bedId: string; index: number }
  | { type: 'INSERT_BED_VERTEX'; bedId: string; afterIndex: number; point: Point }
  | { type: 'DELETE_BED_VERTEX'; bedId: string; index: number }
  | {
      type: 'MOVE_BED_CUTOUT_VERTEX';
      bedId: string;
      cutoutIndex: number;
      vertexIndex: number;
      point: Point;
    }
  | { type: 'DELETE_BED_CUTOUT'; bedId: string; cutoutIndex: number }
  | {
      type: 'APPLY_VISION_EXTRACTION';
      extraction: Partial<VisionExtractionOutput>;
      surveyPatch?: Partial<PropertySurvey>;
    }
  | { type: 'APPLY_SITE_PHOTO_ANALYSIS'; analysis: SitePhotoAnalysisOutput }
  | { type: 'ADD_CUSTOM_SPECIES'; species: PlantSpecies }
  | { type: 'UPDATE_CUSTOM_SPECIES'; species: PlantSpecies }
  | { type: 'DELETE_CUSTOM_SPECIES'; speciesId: string }
  | { type: 'SELECT_PLACEMENT'; placementId: string | null }
  | { type: 'ADD_PLANT_PLACEMENT'; placement: Omit<PlantPlacement, 'id'> & { id?: string } }
  | { type: 'MOVE_PLANT_PLACEMENT'; placementId: string; point: Point }
  | { type: 'UPDATE_PLANT_PLACEMENT'; placementId: string; patch: Partial<PlantPlacement> }
  | { type: 'DUPLICATE_PLANT_PLACEMENT'; sourcePlacementId: string; newId?: string }
  | { type: 'DELETE_PLANT_PLACEMENT'; placementId: string }
  | { type: 'SELECT_RULER'; rulerId: string | null }
  | { type: 'ADD_RULER'; ruler: Omit<MeasurementRuler, 'id'> & { id?: string } }
  | { type: 'UPDATE_RULER'; rulerId: string; patch: Partial<MeasurementRuler> }
  | { type: 'DELETE_RULER'; rulerId: string }
  | { type: 'SET_CLEARANCE_SETTINGS'; settings: ClearanceSettings };

export type ProjectDispatch = (action: ProjectAction) => void;

// ---------------------------------------------------------------------------
// Pure Selectors
// ---------------------------------------------------------------------------

export function selectActiveScenario(state: ProjectState): DesignScenario {
  return state.scenarios.find((s) => s.id === state.activeScenarioId) ?? state.scenarios[0]!;
}

export function selectSelectedBed(state: ProjectState): GardenBed | null {
  if (!state.selectedBedId) return null;
  const active = selectActiveScenario(state);
  return active.gardenBeds.find((b) => b.id === state.selectedBedId) ?? null;
}

export function selectAllSpecies(state: ProjectState): PlantSpecies[] {
  return [...STARTER_PLANT_CATALOG, ...state.customSpecies];
}

export function selectSelectedPlacement(state: ProjectState): PlantPlacement | null {
  if (!state.selectedPlacementId) return null;
  const active = selectActiveScenario(state);
  return active.plantPlacements.find((p) => p.id === state.selectedPlacementId) ?? null;
}

export function selectSelectedRuler(state: ProjectState): MeasurementRuler | null {
  if (!state.selectedRulerId) return null;
  const active = selectActiveScenario(state);
  return (active.rulers ?? []).find((r) => r.id === state.selectedRulerId) ?? null;
}

export function selectExportableProjectData(state: ProjectState): ExportableProjectData {
  const active = selectActiveScenario(state);
  return {
    site: state.site,
    scenarios: state.scenarios,
    activeScenarioId: active.id,
    customSpecies: state.customSpecies,
    settings: {
      units: state.units,
      activeTab: state.activeTab,
      siteReviewComplete: state.siteReviewComplete,
      snapToGrid: state.snapToGrid,
      gridStepFt: state.gridStepFt,
      clearanceSettings: state.clearanceSettings,
    },
  };
}

export function countSpeciesPlacements(
  scenarios: readonly DesignScenario[],
  speciesId: string,
): number {
  return scenarios.reduce(
    (count, sc) => count + sc.plantPlacements.filter((p) => p.speciesId === speciesId).length,
    0,
  );
}

// ---------------------------------------------------------------------------
// Internal ID & Geometry Helpers
// ---------------------------------------------------------------------------

function pointsEqual(a: Point | undefined, b: Point): boolean {
  return Boolean(a && a.x === b.x && a.y === b.y);
}

let bedIdSeq = 1;

function nextBedId(): string {
  bedIdSeq += 1;
  return `bed-${Date.now()}-${bedIdSeq}`;
}

export function generateProjectId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ---------------------------------------------------------------------------
// Initial State Factories
// ---------------------------------------------------------------------------

export function createBlankSiteBase(): SiteBase {
  const { usdaZone, usdaSubzone } = deriveUsdaZoneFromLatitude(39.83);
  return {
    propertyName: 'Untitled Site',
    address: '',
    latitude: 39.83,
    longitude: -98.58,
    usdaZone,
    usdaSubzone,
    lotWidthFt: 80,
    lotHeightFt: 100,
    northAngleDeg: 0,
    calibration: {
      p1: { x: 4, y: 96 },
      p2: { x: 76, y: 96 },
      knownDistanceFt: 72,
    },
    lotBoundary: [
      { x: 4, y: 4 },
      { x: 76, y: 4 },
      { x: 76, y: 96 },
      { x: 4, y: 96 },
    ],
    obstacles: [],
    existingFeatures: [],
    slopeZones: [],
    sitePhotos: [],
  };
}

export function createInitialProjectState(): ProjectState {
  return {
    site: INITIAL_SITE_BASE,
    scenarios: INITIAL_SCENARIOS,
    activeScenarioId: INITIAL_SCENARIOS[0]!.id,
    customSpecies: [],
    units: 'imperial',
    activeTab: 'sun-beds',
    siteReviewComplete: true,
    snapToGrid: true,
    gridStepFt: 2,
    canvasTool: 'select',
    clearanceSettings: DEFAULT_CLEARANCE_SETTINGS,
    selectedBedId: null,
    selectedPlacementId: null,
    selectedRulerId: null,
    selectedSiteItem: null,
    draftPoints: [],
    draftPointSmooth: [],
    drawBedSmooth: true,
  };
}

// ---------------------------------------------------------------------------
// Domain Helpers: Design Scenario
// ---------------------------------------------------------------------------

function buildDefaultFeatureStatuses(site: SiteBase): Record<string, FeatureStatus> {
  const statuses: Record<string, FeatureStatus> = {};
  for (const feat of site.existingFeatures) {
    statuses[feat.id] = 'Keep';
  }
  return statuses;
}

function cloneScenario(
  source: DesignScenario,
  newId: string,
  newName: string,
): DesignScenario {
  const bedIdMap = new Map<string, string>();
  const clonedBeds = source.gardenBeds.map((bed) => {
    const nextId = generateProjectId('bed');
    bedIdMap.set(bed.id, nextId);
    return {
      ...bed,
      id: nextId,
      vertices: bed.vertices.map((v) => ({ ...v })),
      cutouts: bed.cutouts.map((ring) => ring.map((pt) => ({ ...pt }))),
    };
  });

  const placementIdMap = new Map<string, string>();
  const clonedPlacements = source.plantPlacements.map((p) => {
    const nextId = generateProjectId('plant');
    placementIdMap.set(p.id, nextId);
    return {
      ...p,
      id: nextId,
      bedId: bedIdMap.get(p.bedId) ?? p.bedId,
    };
  });

  const clonedRulers = (source.rulers ?? []).map((r) => ({
    ...r,
    id: generateProjectId('ruler'),
    p1: { ...r.p1 },
    p2: { ...r.p2 },
    ...(r.startPlacementId
      ? { startPlacementId: placementIdMap.get(r.startPlacementId) }
      : {}),
    ...(r.endPlacementId
      ? { endPlacementId: placementIdMap.get(r.endPlacementId) }
      : {}),
  }));

  const clonedOverrides = source.sunOverrides.map((ov) => ({
    ...ov,
    id: generateProjectId('sun-ov'),
  }));

  return {
    id: newId,
    name: newName,
    description: source.description,
    featureStatuses: { ...source.featureStatuses },
    gardenBeds: clonedBeds,
    plantPlacements: clonedPlacements,
    sunOverrides: clonedOverrides,
    ...(clonedRulers.length > 0 ? { rulers: clonedRulers } : {}),
    ...(source.obstacleHeightOverrides
      ? { obstacleHeightOverrides: { ...source.obstacleHeightOverrides } }
      : {}),
    ...(source.featureHeightOverrides
      ? { featureHeightOverrides: { ...source.featureHeightOverrides } }
      : {}),
  };
}

function updateActiveScenario(
  state: ProjectState,
  updater: (scenario: DesignScenario) => DesignScenario,
): ProjectState {
  return {
    ...state,
    scenarios: state.scenarios.map((sc) =>
      sc.id === state.activeScenarioId ? updater(sc) : sc,
    ),
  };
}

function updateBedInScenario(
  scenario: DesignScenario,
  bedId: string,
  updater: (bed: GardenBed) => GardenBed,
): DesignScenario {
  return {
    ...scenario,
    gardenBeds: scenario.gardenBeds.map((bed) => (bed.id === bedId ? updater(bed) : bed)),
  };
}

// ---------------------------------------------------------------------------
// Domain Helpers: Site Base & Photo Projection
// ---------------------------------------------------------------------------

function applyVisionExtractionPatch(
  state: ProjectState,
  ext: Partial<VisionExtractionOutput>,
  surveyPatch?: Partial<PropertySurvey>,
): ProjectState {
  const nextNorth =
    ext.northAngleDeg !== undefined
      ? ((Math.round(ext.northAngleDeg) + 540) % 360) - 180
      : state.site.northAngleDeg;
  const northDelta = nextNorth - state.site.northAngleDeg;

  const medianSeedGps =
    ext.latitude === undefined &&
    ext.longitude === undefined &&
    isDefaultBlankCoordinates(state.site.latitude, state.site.longitude)
      ? computeMedianGps(state.site.sitePhotos)
      : null;

  const resolvedLatInput = ext.latitude ?? medianSeedGps?.latitude;
  const resolvedLonInput = ext.longitude ?? medianSeedGps?.longitude;

  const derivedZone =
    resolvedLatInput !== undefined && ext.usdaZone === undefined
      ? deriveUsdaZoneFromLatitude(resolvedLatInput)
      : undefined;

  const nextObstacles: Obstacle[] = ext.obstacles
    ? ext.obstacles.map((obs, idx) => ({
        id: obs.id ?? generateProjectId(`obs-ext-${idx + 1}`),
        name: obs.name,
        kind: obs.kind,
        points: obs.points.map((pt) => ({ x: pt.x, y: pt.y })),
        heightFt: obs.heightFt,
        castsShadow: obs.heightFt > 0 ? true : (obs.castsShadow ?? false),
        isFoundation: obs.isFoundation ?? (obs.kind === 'house' || obs.kind === 'porch'),
        isHardscape: obs.isHardscape ?? obs.kind === 'hardscape',
      }))
    : state.site.obstacles;

  const nextFeatures: ExistingFeature[] = ext.existingFeatures
    ? ext.existingFeatures.map((feat, idx) => ({
        id: feat.id ?? generateProjectId(`feat-ext-${idx + 1}`),
        name: feat.name,
        kind: feat.kind,
        stratum: feat.stratum,
        center: { x: feat.center.x, y: feat.center.y },
        canopyRadiusFt: feat.canopyRadiusFt,
        trunkRadiusFt: feat.trunkRadiusFt,
        heightFt: feat.heightFt,
        transmission: feat.transmission,
        sourcePhotoId: feat.sourcePhotoId,
        notes: feat.notes ?? 'Extracted from Property Survey / Site Photo.',
      }))
    : state.site.existingFeatures;

  const nextSlopeZones: SlopeZone[] = ext.slopeZones
    ? ext.slopeZones.map((zone, idx) => ({
        id: zone.id ?? generateProjectId(`slope-ext-${idx + 1}`),
        name: zone.name,
        points: zone.points.map((pt) => ({ x: pt.x, y: pt.y })),
        steepness: zone.steepness,
        drainage: zone.drainage,
        flowAngleDeg: zone.flowAngleDeg,
        notes: zone.notes ?? '',
      }))
    : state.site.slopeZones;

  const nextLat = resolvedLatInput ?? state.site.latitude;
  const nextLon = resolvedLonInput ?? state.site.longitude;
  const nextLotWidthFt = ext.lotWidthFt ?? state.site.lotWidthFt;
  const nextLotHeightFt = ext.lotHeightFt ?? state.site.lotHeightFt;
  const shouldReprojectGps =
    resolvedLatInput !== undefined ||
    resolvedLonInput !== undefined ||
    ext.lotWidthFt !== undefined ||
    ext.lotHeightFt !== undefined;

  const basePhotos = shouldReprojectGps
    ? reprojectUnmovedGpsPhotos(
        state.site.sitePhotos,
        {
          latitude: nextLat,
          longitude: nextLon,
          lotWidthFt: nextLotWidthFt,
          lotHeightFt: nextLotHeightFt,
          northAngleDeg: nextNorth,
        },
        state.site.northAngleDeg,
        nextNorth,
      )
    : state.site.sitePhotos.map((photo) => {
        let nextHeading = photo.headingDeg;
        if (photo.exifHeadingDeg !== undefined) {
          nextHeading = compassHeadingToScreenHeading(photo.exifHeadingDeg, nextNorth);
        } else if (photo.exifDetected && northDelta !== 0) {
          nextHeading = normalizeDegrees(photo.headingDeg + northDelta);
        }
        return nextHeading === photo.headingDeg ? photo : { ...photo, headingDeg: nextHeading };
      });

  const nextSitePhotos = attachPhotoInsights(basePhotos, nextFeatures);

  const nextPropertySurvey =
    surveyPatch && state.site.propertySurvey
      ? { ...state.site.propertySurvey, ...surveyPatch }
      : state.site.propertySurvey;

  const nextSite: SiteBase = {
    ...state.site,
    propertySurvey: nextPropertySurvey,
    propertyName: ext.propertyName ?? state.site.propertyName,
    address: ext.address ?? state.site.address,
    latitude: nextLat,
    longitude: nextLon,
    usdaZone: ext.usdaZone ?? derivedZone?.usdaZone ?? state.site.usdaZone,
    usdaSubzone: ext.usdaSubzone ?? derivedZone?.usdaSubzone ?? state.site.usdaSubzone,
    lotWidthFt: nextLotWidthFt,
    lotHeightFt: nextLotHeightFt,
    northAngleDeg: nextNorth,
    calibration: ext.calibration
      ? {
          p1: { ...ext.calibration.p1 },
          p2: { ...ext.calibration.p2 },
          knownDistanceFt: ext.calibration.knownDistanceFt,
        }
      : state.site.calibration,
    lotBoundary: ext.lotBoundary
      ? ext.lotBoundary.map((pt) => ({ x: pt.x, y: pt.y }))
      : state.site.lotBoundary,
    obstacles: nextObstacles,
    existingFeatures: nextFeatures,
    slopeZones: nextSlopeZones,
    sitePhotos: nextSitePhotos,
  };

  const nextScenarios = state.scenarios.map((sc) => {
    const nextStatuses: Record<string, FeatureStatus> = {};
    for (const feat of nextFeatures) {
      nextStatuses[feat.id] = sc.featureStatuses[feat.id] ?? 'Keep';
    }
    return {
      ...sc,
      featureStatuses: nextStatuses,
    };
  });

  return {
    ...state,
    site: nextSite,
    scenarios: nextScenarios,
    selectedSiteItem: null,
    draftPoints: [],
    draftPointSmooth: [],
  };
}

function applySitePhotoAnalysisPatch(
  state: ProjectState,
  analysis: SitePhotoAnalysisOutput,
): ProjectState {
  const heightMap = new Map(
    analysis.heightUpdates.map((entry) => [entry.obstacleId, entry.heightFt]),
  );

  const updatedObstacles: Obstacle[] = state.site.obstacles.map((obs) => {
    const nextHeight = heightMap.get(obs.id);
    if (nextHeight === undefined) return obs;
    return {
      ...obs,
      heightFt: nextHeight,
      castsShadow: nextHeight > 0,
    };
  });

  const appendedObstacles: Obstacle[] = analysis.newObstacles
    .filter((obs) => obs.kind !== 'house')
    .map((obs, idx) => ({
      id: obs.id ?? generateProjectId(`obs-photo-${idx + 1}`),
      name: obs.name,
      kind: obs.kind,
      points: obs.points.map((pt) => ({ x: pt.x, y: pt.y })),
      heightFt: obs.heightFt,
      castsShadow: obs.heightFt > 0 ? true : (obs.castsShadow ?? false),
      isFoundation: obs.isFoundation ?? obs.kind === 'porch',
      isHardscape: obs.isHardscape ?? obs.kind === 'hardscape',
    }));

  const appendedFeatures: ExistingFeature[] = analysis.newExistingFeatures.map((feat, idx) => ({
    id: feat.id ?? generateProjectId(`feat-photo-${idx + 1}`),
    name: feat.name,
    kind: feat.kind,
    stratum: feat.stratum,
    center: { x: feat.center.x, y: feat.center.y },
    canopyRadiusFt: feat.canopyRadiusFt,
    trunkRadiusFt: feat.trunkRadiusFt,
    heightFt: feat.heightFt,
    transmission: feat.transmission,
    sourcePhotoId: feat.sourcePhotoId,
    notes: feat.notes ?? 'Detected from placed Site Photo.',
  }));

  const appendedSlopeZones: SlopeZone[] = analysis.newSlopeZones.map((zone, idx) => ({
    id: zone.id ?? generateProjectId(`slope-photo-${idx + 1}`),
    name: zone.name,
    points: zone.points.map((pt) => ({ x: pt.x, y: pt.y })),
    steepness: zone.steepness,
    drainage: zone.drainage,
    flowAngleDeg: zone.flowAngleDeg,
    notes: zone.notes ?? '',
  }));

  const nextSitePhotos = attachPhotoInsights(state.site.sitePhotos, appendedFeatures);

  const nextScenarios = state.scenarios.map((sc) => {
    if (appendedFeatures.length === 0) return sc;
    const nextStatuses = { ...sc.featureStatuses };
    for (const feat of appendedFeatures) {
      nextStatuses[feat.id] = nextStatuses[feat.id] ?? 'Keep';
    }
    return {
      ...sc,
      featureStatuses: nextStatuses,
    };
  });

  return {
    ...state,
    site: {
      ...state.site,
      obstacles: [...updatedObstacles, ...appendedObstacles],
      existingFeatures: [...state.site.existingFeatures, ...appendedFeatures],
      slopeZones: [...state.site.slopeZones, ...appendedSlopeZones],
      sitePhotos: nextSitePhotos,
    },
    scenarios: nextScenarios,
  };
}

// ---------------------------------------------------------------------------
// Top-Level Pure Reducer
// ---------------------------------------------------------------------------

export function reduceProjectState(state: ProjectState, action: ProjectAction): ProjectState {
  switch (action.type) {
    case 'SELECT_SCENARIO': {
      const exists = state.scenarios.some((sc) => sc.id === action.scenarioId);
      if (!exists) return state;
      return {
        ...state,
        activeScenarioId: action.scenarioId,
        selectedBedId: null,
        selectedPlacementId: null,
        selectedRulerId: null,
        draftPoints: [],
        draftPointSmooth: [],
        canvasTool:
          state.canvasTool === 'pan' || state.canvasTool === 'sun-brush'
            ? state.canvasTool
            : 'select',
      };
    }
    case 'CREATE_BLANK_SITE':
    case 'CLEAR_SITE_BASE': {
      const blankScenario: DesignScenario = {
        id: generateProjectId('scenario'),
        name: 'Primary Scenario',
        description: '',
        featureStatuses: {},
        gardenBeds: [],
        plantPlacements: [],
        sunOverrides: [],
      };
      return {
        ...state,
        site: createBlankSiteBase(),
        scenarios: [blankScenario],
        activeScenarioId: blankScenario.id,
        customSpecies: action.type === 'CLEAR_SITE_BASE' ? state.customSpecies : [],
        activeTab: 'site-review',
        siteReviewComplete: false,
        canvasTool: 'select',
        clearanceSettings: DEFAULT_CLEARANCE_SETTINGS,
        selectedBedId: null,
        selectedPlacementId: null,
        selectedRulerId: null,
        selectedSiteItem: null,
        draftPoints: [],
        draftPointSmooth: [],
      };
    }
    case 'CREATE_SCENARIO': {
      const trimmed = action.name.trim() || `Design Scenario ${state.scenarios.length + 1}`;
      const id = action.id ?? generateProjectId('scenario');
      const created: DesignScenario = {
        id,
        name: trimmed,
        description: action.description ?? '',
        featureStatuses: buildDefaultFeatureStatuses(state.site),
        gardenBeds: [],
        plantPlacements: [],
        sunOverrides: [],
      };
      return {
        ...state,
        scenarios: [...state.scenarios, created],
        activeScenarioId: created.id,
        selectedBedId: null,
        selectedPlacementId: null,
        selectedRulerId: null,
        draftPoints: [],
        draftPointSmooth: [],
      };
    }
    case 'DUPLICATE_SCENARIO': {
      const sourceId = action.sourceScenarioId ?? state.activeScenarioId;
      const source =
        state.scenarios.find((sc) => sc.id === sourceId) ?? state.scenarios[0];
      if (!source) return state;
      const nextName = action.newName?.trim() || `${source.name} (Copy)`;
      const nextId = action.id ?? generateProjectId('scenario');
      const duplicated = cloneScenario(source, nextId, nextName);
      return {
        ...state,
        scenarios: [...state.scenarios, duplicated],
        activeScenarioId: duplicated.id,
        selectedBedId: null,
        selectedPlacementId: null,
        selectedRulerId: null,
        draftPoints: [],
        draftPointSmooth: [],
      };
    }
    case 'RENAME_SCENARIO': {
      const trimmed = action.name.trim();
      if (!trimmed) return state;
      return {
        ...state,
        scenarios: state.scenarios.map((sc) =>
          sc.id === action.scenarioId ? { ...sc, name: trimmed } : sc,
        ),
      };
    }
    case 'DELETE_SCENARIO': {
      if (state.scenarios.length <= 1) return state;
      const idx = state.scenarios.findIndex((sc) => sc.id === action.scenarioId);
      if (idx === -1) return state;
      const remaining = state.scenarios.filter((sc) => sc.id !== action.scenarioId);
      const nextActive =
        state.activeScenarioId === action.scenarioId
          ? (remaining[Math.min(idx, remaining.length - 1)]?.id ?? remaining[0]!.id)
          : state.activeScenarioId;
      return {
        ...state,
        scenarios: remaining,
        activeScenarioId: nextActive,
        selectedBedId: null,
        selectedPlacementId: null,
        draftPoints: [],
        draftPointSmooth: [],
      };
    }
    case 'SET_PROPERTY_SURVEY':
      return {
        ...state,
        site: {
          ...state.site,
          propertySurvey: action.survey,
        },
      };
    case 'UPDATE_PROPERTY_SURVEY': {
      if (!state.site.propertySurvey) return state;
      return {
        ...state,
        site: {
          ...state.site,
          propertySurvey: {
            ...state.site.propertySurvey,
            ...action.patch,
          },
        },
      };
    }
    case 'ADD_SITE_PHOTOS': {
      if (action.photos.length === 0) return state;
      const combinedPhotos = [...state.site.sitePhotos, ...action.photos];
      if (isDefaultBlankCoordinates(state.site.latitude, state.site.longitude)) {
        const medianGps = computeMedianGps(combinedPhotos);
        if (medianGps) {
          const derivedZone = deriveUsdaZoneFromLatitude(medianGps.latitude);
          const nextSitePhotos = reprojectUnmovedGpsPhotos(
            combinedPhotos,
            {
              latitude: medianGps.latitude,
              longitude: medianGps.longitude,
              lotWidthFt: state.site.lotWidthFt,
              lotHeightFt: state.site.lotHeightFt,
              northAngleDeg: state.site.northAngleDeg,
            },
            state.site.northAngleDeg,
            state.site.northAngleDeg,
          );
          return {
            ...state,
            site: {
              ...state.site,
              latitude: medianGps.latitude,
              longitude: medianGps.longitude,
              usdaZone: derivedZone.usdaZone,
              usdaSubzone: derivedZone.usdaSubzone,
              sitePhotos: nextSitePhotos,
            },
          };
        }
      }
      return {
        ...state,
        site: {
          ...state.site,
          sitePhotos: combinedPhotos,
        },
      };
    }
    case 'UPDATE_SITE_PHOTO': {
      const exists = state.site.sitePhotos.some((p) => p.id === action.photoId);
      if (!exists) return state;
      return {
        ...state,
        site: {
          ...state.site,
          sitePhotos: state.site.sitePhotos.map((photo) =>
            photo.id === action.photoId ? { ...photo, ...action.patch } : photo,
          ),
        },
      };
    }
    case 'DELETE_SITE_PHOTO':
      return {
        ...state,
        site: {
          ...state.site,
          sitePhotos: state.site.sitePhotos.filter((photo) => photo.id !== action.photoId),
        },
      };
    case 'DELETE_SITE_PHOTOS': {
      if (action.photoIds.length === 0) return state;
      const toDelete = new Set(action.photoIds);
      return {
        ...state,
        site: {
          ...state.site,
          sitePhotos: state.site.sitePhotos.filter((photo) => !toDelete.has(photo.id)),
        },
      };
    }
    case 'UPDATE_SITE_META': {
      const nextSiteBase: SiteBase = {
        ...state.site,
        ...action.patch,
      };
      const locationChanged =
        action.patch.latitude !== undefined || action.patch.longitude !== undefined;
      if (!locationChanged) {
        return { ...state, site: nextSiteBase };
      }
      const nextPhotos = reprojectUnmovedGpsPhotos(
        nextSiteBase.sitePhotos,
        {
          latitude: nextSiteBase.latitude,
          longitude: nextSiteBase.longitude,
          lotWidthFt: nextSiteBase.lotWidthFt,
          lotHeightFt: nextSiteBase.lotHeightFt,
          northAngleDeg: nextSiteBase.northAngleDeg,
        },
        state.site.northAngleDeg,
        nextSiteBase.northAngleDeg,
      );
      return {
        ...state,
        site: {
          ...nextSiteBase,
          sitePhotos: nextPhotos,
        },
      };
    }
    case 'SET_NORTH_ANGLE': {
      const prevNorth = state.site.northAngleDeg;
      const nextNorth = action.northAngleDeg;
      const delta = nextNorth - prevNorth;
      return {
        ...state,
        site: {
          ...state.site,
          northAngleDeg: nextNorth,
          sitePhotos: state.site.sitePhotos.map((photo) => {
            if (photo.exifHeadingDeg !== undefined) {
              return {
                ...photo,
                headingDeg: compassHeadingToScreenHeading(photo.exifHeadingDeg, nextNorth),
              };
            }
            if (photo.exifDetected && delta !== 0) {
              return {
                ...photo,
                headingDeg: normalizeDegrees(photo.headingDeg + delta),
              };
            }
            return photo;
          }),
        },
      };
    }
    case 'MOVE_CALIBRATION_POINT':
      if (pointsEqual(state.site.calibration[action.which], action.point)) {
        return state;
      }
      return {
        ...state,
        site: {
          ...state.site,
          calibration: {
            ...state.site.calibration,
            [action.which]: action.point,
          },
        },
      };
    case 'SET_KNOWN_DISTANCE':
      return {
        ...state,
        site: {
          ...state.site,
          calibration: {
            ...state.site.calibration,
            knownDistanceFt: action.knownDistanceFt,
          },
        },
      };
    case 'APPLY_SCALE_CALIBRATION': {
      const effectiveCal =
        action.targetDistanceFt !== undefined
          ? { ...state.site.calibration, knownDistanceFt: action.targetDistanceFt }
          : state.site.calibration;
      const { scaleFactor } = computeCalibrationMetrics(effectiveCal);
      const calibratedSite = applyScaleCalibrationToSite(state.site, action.targetDistanceFt);
      const calibratedScenarios =
        Math.abs(scaleFactor - 1) <= 1e-6
          ? state.scenarios
          : state.scenarios.map((sc) => scaleScenarioCoordinates(sc, scaleFactor));
      return {
        ...state,
        site: calibratedSite,
        scenarios: calibratedScenarios,
      };
    }
    case 'MOVE_LOT_VERTEX':
      if (pointsEqual(state.site.lotBoundary[action.index], action.point)) {
        return state;
      }
      return {
        ...state,
        site: {
          ...state.site,
          lotBoundary: state.site.lotBoundary.map((pt, idx) =>
            idx === action.index ? action.point : pt,
          ),
        },
      };
    case 'SELECT_SITE_ITEM':
      return { ...state, selectedSiteItem: action.item };
    case 'ADD_OBSTACLE':
      return {
        ...state,
        site: {
          ...state.site,
          obstacles: [...state.site.obstacles, action.obstacle],
        },
        selectedSiteItem: { kind: 'obstacle', id: action.obstacle.id },
        canvasTool: 'select',
      };
    case 'UPDATE_OBSTACLE':
      return {
        ...state,
        site: {
          ...state.site,
          obstacles: state.site.obstacles.map((obs) =>
            obs.id === action.obstacleId ? { ...obs, ...action.patch } : obs,
          ),
        },
      };
    case 'DELETE_OBSTACLE':
      return {
        ...state,
        site: {
          ...state.site,
          obstacles: state.site.obstacles.filter((obs) => obs.id !== action.obstacleId),
        },
        selectedSiteItem:
          state.selectedSiteItem?.kind === 'obstacle' &&
          state.selectedSiteItem.id === action.obstacleId
            ? null
            : state.selectedSiteItem,
      };
    case 'MOVE_OBSTACLE_VERTEX': {
      const targetObs = state.site.obstacles.find((obs) => obs.id === action.obstacleId);
      if (!targetObs || pointsEqual(targetObs.points[action.index], action.point)) {
        return state;
      }
      return {
        ...state,
        site: {
          ...state.site,
          obstacles: state.site.obstacles.map((obs) =>
            obs.id === action.obstacleId
              ? {
                  ...obs,
                  points: obs.points.map((pt, idx) =>
                    idx === action.index ? action.point : pt,
                  ),
                }
              : obs,
          ),
        },
      };
    }
    case 'INSERT_OBSTACLE_VERTEX':
      return {
        ...state,
        site: {
          ...state.site,
          obstacles: state.site.obstacles.map((obs) => {
            if (obs.id !== action.obstacleId) return obs;
            const nextPts = [...obs.points];
            nextPts.splice(action.afterIndex + 1, 0, action.point);
            return { ...obs, points: nextPts };
          }),
        },
      };
    case 'DELETE_OBSTACLE_VERTEX':
      return {
        ...state,
        site: {
          ...state.site,
          obstacles: state.site.obstacles.map((obs) => {
            if (obs.id !== action.obstacleId || obs.points.length <= 3) return obs;
            return {
              ...obs,
              points: obs.points.filter((_, idx) => idx !== action.index),
            };
          }),
        },
      };
    case 'ADD_EXISTING_FEATURE':
    case 'ADD_EXISTING_FEATURE_AT': {
      const feature: ExistingFeature =
        action.type === 'ADD_EXISTING_FEATURE'
          ? action.feature
          : {
              id: action.id ?? generateProjectId('existing'),
              name: `Existing Shrub ${state.site.existingFeatures.length + 1}`,
              kind: 'shrub',
              stratum: 'Shrub',
              center: action.point,
              canopyRadiusFt: 2.5,
              trunkRadiusFt: 0.4,
              heightFt: 5,
              transmission: 'Dappled',
              notes: 'Added manually during Site Review.',
            };
      return {
        ...state,
        site: {
          ...state.site,
          existingFeatures: [...state.site.existingFeatures, feature],
        },
        scenarios: state.scenarios.map((sc) => ({
          ...sc,
          featureStatuses: {
            ...sc.featureStatuses,
            [feature.id]: 'Keep',
          },
        })),
        selectedSiteItem: { kind: 'existing', id: feature.id },
        canvasTool: 'select',
      };
    }
    case 'UPDATE_EXISTING_FEATURE':
      return {
        ...state,
        site: {
          ...state.site,
          existingFeatures: state.site.existingFeatures.map((feat) =>
            feat.id === action.featureId ? { ...feat, ...action.patch } : feat,
          ),
        },
      };
    case 'DELETE_EXISTING_FEATURE':
      return {
        ...state,
        site: {
          ...state.site,
          existingFeatures: state.site.existingFeatures.filter(
            (feat) => feat.id !== action.featureId,
          ),
        },
        scenarios: state.scenarios.map((sc) => {
          if (!(action.featureId in sc.featureStatuses)) return sc;
          const nextStatuses = { ...sc.featureStatuses };
          delete nextStatuses[action.featureId];
          return { ...sc, featureStatuses: nextStatuses };
        }),
        selectedSiteItem:
          state.selectedSiteItem?.kind === 'existing' &&
          state.selectedSiteItem.id === action.featureId
            ? null
            : state.selectedSiteItem,
      };
    case 'ADD_SLOPE_ZONE':
      return {
        ...state,
        site: {
          ...state.site,
          slopeZones: [...state.site.slopeZones, action.zone],
        },
        selectedSiteItem: { kind: 'slope-zone', id: action.zone.id },
        canvasTool: 'select',
      };
    case 'UPDATE_SLOPE_ZONE':
      return {
        ...state,
        site: {
          ...state.site,
          slopeZones: state.site.slopeZones.map((zone) =>
            zone.id === action.zoneId ? { ...zone, ...action.patch } : zone,
          ),
        },
      };
    case 'DELETE_SLOPE_ZONE':
      return {
        ...state,
        site: {
          ...state.site,
          slopeZones: state.site.slopeZones.filter((zone) => zone.id !== action.zoneId),
        },
        selectedSiteItem:
          state.selectedSiteItem?.kind === 'slope-zone' &&
          state.selectedSiteItem.id === action.zoneId
            ? null
            : state.selectedSiteItem,
      };
    case 'MOVE_SLOPE_ZONE_VERTEX': {
      const targetZone = state.site.slopeZones.find((zone) => zone.id === action.zoneId);
      if (!targetZone || pointsEqual(targetZone.points[action.index], action.point)) {
        return state;
      }
      return {
        ...state,
        site: {
          ...state.site,
          slopeZones: state.site.slopeZones.map((zone) =>
            zone.id === action.zoneId
              ? {
                  ...zone,
                  points: zone.points.map((pt, idx) =>
                    idx === action.index ? action.point : pt,
                  ),
                }
              : zone,
          ),
        },
      };
    }
    case 'INSERT_SLOPE_ZONE_VERTEX':
      return {
        ...state,
        site: {
          ...state.site,
          slopeZones: state.site.slopeZones.map((zone) => {
            if (zone.id !== action.zoneId) return zone;
            const nextPts = [...zone.points];
            nextPts.splice(action.afterIndex + 1, 0, action.point);
            return { ...zone, points: nextPts };
          }),
        },
      };
    case 'DELETE_SLOPE_ZONE_VERTEX':
      return {
        ...state,
        site: {
          ...state.site,
          slopeZones: state.site.slopeZones.map((zone) => {
            if (zone.id !== action.zoneId || zone.points.length <= 3) return zone;
            return {
              ...zone,
              points: zone.points.filter((_, idx) => idx !== action.index),
            };
          }),
        },
      };
    case 'TOGGLE_UNITS': {
      const nextUnits: UnitSystem = state.units === 'imperial' ? 'metric' : 'imperial';
      return {
        ...state,
        units: nextUnits,
        gridStepFt: mapGridStepForUnits(state.gridStepFt, state.units, nextUnits),
      };
    }
    case 'SET_UNITS':
      return {
        ...state,
        units: action.units,
        gridStepFt: mapGridStepForUnits(state.gridStepFt, state.units, action.units),
      };
    case 'SET_ACTIVE_TAB':
      return {
        ...state,
        activeTab: action.tab,
        selectedBedId: null,
        selectedPlacementId: null,
        selectedSiteItem: null,
        draftPoints: [],
        draftPointSmooth: [],
        canvasTool:
          state.canvasTool === 'pan' ||
          (state.activeTab === action.tab &&
            state.canvasTool === 'sun-brush' &&
            action.tab === 'sun-beds')
            ? state.canvasTool
            : 'select',
      };
    case 'TOGGLE_SNAP_TO_GRID':
      return { ...state, snapToGrid: !state.snapToGrid };
    case 'SET_GRID_STEP': {
      if (!Number.isFinite(action.gridStepFt) || action.gridStepFt <= 0) {
        return state;
      }
      return { ...state, gridStepFt: clampGridStepFt(action.gridStepFt, state.units) };
    }
    case 'SET_CANVAS_TOOL':
      return {
        ...state,
        canvasTool: action.tool,
        draftPoints: [],
        draftPointSmooth: [],
        drawBedSmooth: true,
        selectedBedId: action.tool === 'draw-bed' ? null : state.selectedBedId,
        selectedSiteItem:
          action.tool === 'draw-obstacle' ||
          action.tool === 'draw-slope-zone' ||
          action.tool === 'add-existing'
            ? null
            : state.selectedSiteItem,
      };
    case 'TOGGLE_PAN_TOOL':
      return {
        ...state,
        canvasTool: state.canvasTool === 'pan' ? 'select' : 'pan',
        draftPoints: [],
        draftPointSmooth: [],
        drawBedSmooth: true,
      };
    case 'SET_SITE_REVIEW_COMPLETE':
      return { ...state, siteReviewComplete: action.complete };
    case 'HYDRATE_PROJECT': {
      const { record } = action;
      const validScenarios =
        record.scenarios.length > 0 ? record.scenarios : INITIAL_SCENARIOS;
      const activeExists = validScenarios.some((sc) => sc.id === record.activeScenarioId);
      return {
        ...state,
        site: record.site,
        scenarios: validScenarios,
        activeScenarioId: activeExists ? record.activeScenarioId : validScenarios[0]!.id,
        customSpecies: record.customSpecies ?? [],
        units: record.settings.units,
        activeTab: record.settings.activeTab,
        siteReviewComplete: record.settings.siteReviewComplete,
        snapToGrid: record.settings.snapToGrid,
        gridStepFt:
          typeof record.settings.gridStepFt === 'number' &&
          Number.isFinite(record.settings.gridStepFt) &&
          record.settings.gridStepFt > 0
            ? record.settings.gridStepFt
            : getDefaultGridStepFt(record.settings.units),
        clearanceSettings: record.settings.clearanceSettings ?? DEFAULT_CLEARANCE_SETTINGS,
        selectedBedId: null,
        selectedPlacementId: null,
        selectedSiteItem: null,
        draftPoints: [],
        draftPointSmooth: [],
        drawBedSmooth: true,
      };
    }
    case 'SET_FEATURE_STATUS':
      return updateActiveScenario(state, (sc) => ({
        ...sc,
        featureStatuses: {
          ...sc.featureStatuses,
          [action.featureId]: action.status,
        },
      }));
    case 'ADD_SUN_OVERRIDE_STROKE':
      return updateActiveScenario(state, (sc) => ({
        ...sc,
        sunOverrides: [...sc.sunOverrides, action.stroke],
      }));
    case 'CLEAR_SUN_OVERRIDES':
      return updateActiveScenario(state, (sc) => ({
        ...sc,
        sunOverrides: [],
      }));
    case 'SET_OBSTACLE_HEIGHT':
      return updateActiveScenario(state, (sc) => ({
        ...sc,
        obstacleHeightOverrides: {
          ...sc.obstacleHeightOverrides,
          [action.obstacleId]: Math.max(0, action.heightFt),
        },
      }));
    case 'SET_FEATURE_HEIGHT':
      return updateActiveScenario(state, (sc) => ({
        ...sc,
        featureHeightOverrides: {
          ...sc.featureHeightOverrides,
          [action.featureId]: Math.max(1, action.heightFt),
        },
      }));
    case 'SELECT_BED':
      return { ...state, selectedBedId: action.bedId };
    case 'ADD_DRAFT_POINT':
      return {
        ...state,
        draftPoints: [...state.draftPoints, action.point],
        draftPointSmooth: [...state.draftPointSmooth, action.smooth ?? state.drawBedSmooth],
      };
    case 'SET_DRAW_BED_SMOOTH':
      return { ...state, drawBedSmooth: action.smooth };
    case 'UNDO_DRAFT_POINT':
      return {
        ...state,
        draftPoints: state.draftPoints.slice(0, -1),
        draftPointSmooth: state.draftPointSmooth.slice(0, -1),
      };
    case 'CANCEL_DRAFT':
      return {
        ...state,
        draftPoints: [],
        draftPointSmooth: [],
        drawBedSmooth: true,
        canvasTool: 'select',
      };
    case 'FINISH_DRAFT': {
      if (state.draftPoints.length < 3) {
        return {
          ...state,
          draftPoints: [],
          draftPointSmooth: [],
          drawBedSmooth: true,
          canvasTool: 'select',
        };
      }
      if (state.canvasTool === 'draw-bed') {
        const active = selectActiveScenario(state);
        const bedNum = active.gardenBeds.length + 1;
        const newBed: GardenBed = {
          id: nextBedId(),
          name: `Garden Bed ${bedNum}`,
          vertices: state.draftPoints.map((pt, idx) => ({
            x: pt.x,
            y: pt.y,
            smooth: state.draftPointSmooth[idx] ?? true,
          })),
          cutouts: [],
          mulchType: 'Shredded Hardwood Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        };
        return {
          ...updateActiveScenario(state, (sc) => ({
            ...sc,
            gardenBeds: [...sc.gardenBeds, newBed],
          })),
          selectedBedId: newBed.id,
          draftPoints: [],
          draftPointSmooth: [],
          drawBedSmooth: true,
          canvasTool: 'select',
        };
      }
      if (state.canvasTool === 'draw-cutout' && state.selectedBedId) {
        const targetId = state.selectedBedId;
        const hole = state.draftPoints.map((pt) => ({ x: pt.x, y: pt.y }));
        return {
          ...updateActiveScenario(state, (sc) =>
            updateBedInScenario(sc, targetId, (bed) => ({
              ...bed,
              cutouts: [...bed.cutouts, hole],
            })),
          ),
          draftPoints: [],
          draftPointSmooth: [],
          canvasTool: 'select',
        };
      }
      if (state.canvasTool === 'draw-obstacle') {
        const newObs: Obstacle = {
          id: generateProjectId('obs'),
          name: `New Structure ${state.site.obstacles.length + 1}`,
          kind: 'house',
          points: state.draftPoints.map((pt) => ({ x: pt.x, y: pt.y })),
          heightFt: 12,
          castsShadow: true,
          isFoundation: true,
        };
        return {
          ...state,
          site: {
            ...state.site,
            obstacles: [...state.site.obstacles, newObs],
          },
          selectedSiteItem: { kind: 'obstacle', id: newObs.id },
          draftPoints: [],
          draftPointSmooth: [],
          canvasTool: 'select',
        };
      }
      if (state.canvasTool === 'draw-slope-zone') {
        const newZone: SlopeZone = {
          id: generateProjectId('slope'),
          name: `Slope Zone ${state.site.slopeZones.length + 1}`,
          points: state.draftPoints.map((pt) => ({ x: pt.x, y: pt.y })),
          steepness: 'Gentle',
          drainage: 'Average',
          flowAngleDeg: 180,
          notes: '',
        };
        return {
          ...state,
          site: {
            ...state.site,
            slopeZones: [...state.site.slopeZones, newZone],
          },
          selectedSiteItem: { kind: 'slope-zone', id: newZone.id },
          draftPoints: [],
          draftPointSmooth: [],
          canvasTool: 'select',
        };
      }
      return {
        ...state,
        draftPoints: [],
        draftPointSmooth: [],
        drawBedSmooth: true,
        canvasTool: 'select',
      };
    }
    case 'UPDATE_BED':
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => ({ ...bed, ...action.patch })),
      );
    case 'DELETE_BED':
      if (!action.bedId) return state;
      return {
        ...updateActiveScenario(state, (sc) => ({
          ...sc,
          gardenBeds: sc.gardenBeds.filter((b) => b.id !== action.bedId),
          plantPlacements: sc.plantPlacements.filter((p) => p.bedId !== action.bedId),
        })),
        selectedBedId: state.selectedBedId === action.bedId ? null : state.selectedBedId,
        draftPoints: state.selectedBedId === action.bedId ? [] : state.draftPoints,
        draftPointSmooth:
          state.selectedBedId === action.bedId ? [] : state.draftPointSmooth,
        canvasTool:
          state.selectedBedId === action.bedId && state.canvasTool === 'draw-cutout'
            ? 'select'
            : state.canvasTool,
      };
    case 'MOVE_BED_VERTEX': {
      const active = selectActiveScenario(state);
      const targetBed = active.gardenBeds.find((b) => b.id === action.bedId);
      if (!targetBed || pointsEqual(targetBed.vertices[action.index], action.point)) {
        return state;
      }
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => ({
          ...bed,
          vertices: bed.vertices.map((v, idx) =>
            idx === action.index ? { ...v, x: action.point.x, y: action.point.y } : v,
          ),
        })),
      );
    }
    case 'TOGGLE_BED_VERTEX_SMOOTH':
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => ({
          ...bed,
          vertices: bed.vertices.map((v, idx) =>
            idx === action.index ? { ...v, smooth: !v.smooth } : v,
          ),
        })),
      );
    case 'INSERT_BED_VERTEX':
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => {
          const nextVerts = [...bed.vertices];
          nextVerts.splice(action.afterIndex + 1, 0, {
            x: action.point.x,
            y: action.point.y,
            smooth: true,
          });
          return { ...bed, vertices: nextVerts };
        }),
      );
    case 'DELETE_BED_VERTEX':
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => {
          if (bed.vertices.length <= 3) return bed;
          return {
            ...bed,
            vertices: bed.vertices.filter((_, idx) => idx !== action.index),
          };
        }),
      );
    case 'MOVE_BED_CUTOUT_VERTEX': {
      const active = selectActiveScenario(state);
      const targetBed = active.gardenBeds.find((b) => b.id === action.bedId);
      const targetPt = targetBed?.cutouts[action.cutoutIndex]?.[action.vertexIndex];
      if (!targetBed || pointsEqual(targetPt, action.point)) {
        return state;
      }
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => ({
          ...bed,
          cutouts: bed.cutouts.map((cutout, cIdx) =>
            cIdx === action.cutoutIndex
              ? cutout.map((pt, vIdx) =>
                  vIdx === action.vertexIndex ? { x: action.point.x, y: action.point.y } : pt,
                )
              : cutout,
          ),
        })),
      );
    }
    case 'DELETE_BED_CUTOUT':
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => ({
          ...bed,
          cutouts: bed.cutouts.filter((_, idx) => idx !== action.cutoutIndex),
        })),
      );
    case 'APPLY_VISION_EXTRACTION':
      return applyVisionExtractionPatch(state, action.extraction, action.surveyPatch);
    case 'APPLY_SITE_PHOTO_ANALYSIS':
      return applySitePhotoAnalysisPatch(state, action.analysis);
    case 'ADD_CUSTOM_SPECIES':
      return {
        ...state,
        customSpecies: [...state.customSpecies, action.species],
      };
    case 'UPDATE_CUSTOM_SPECIES': {
      if (!state.customSpecies.some((sp) => sp.id === action.species.id)) return state;
      return {
        ...state,
        customSpecies: state.customSpecies.map((sp) =>
          sp.id === action.species.id ? action.species : sp,
        ),
      };
    }
    case 'DELETE_CUSTOM_SPECIES': {
      if (!state.customSpecies.some((sp) => sp.id === action.speciesId)) return state;
      return {
        ...state,
        customSpecies: state.customSpecies.filter((sp) => sp.id !== action.speciesId),
        scenarios: state.scenarios.map((sc) => {
          const removedIds = new Set(
            sc.plantPlacements
              .filter((p) => p.speciesId === action.speciesId)
              .map((p) => p.id),
          );
          const nextRulers = sc.rulers?.map((r) => {
            const clearStart = r.startPlacementId !== undefined && removedIds.has(r.startPlacementId);
            const clearEnd = r.endPlacementId !== undefined && removedIds.has(r.endPlacementId);
            if (!clearStart && !clearEnd) return r;
            const next = { ...r };
            if (clearStart) delete next.startPlacementId;
            if (clearEnd) delete next.endPlacementId;
            return next;
          });
          return {
            ...sc,
            plantPlacements: sc.plantPlacements.filter((p) => p.speciesId !== action.speciesId),
            ...(nextRulers ? { rulers: nextRulers } : {}),
          };
        }),
        selectedPlacementId: state.selectedPlacementId
          ? state.scenarios.some((sc) =>
              sc.plantPlacements.some(
                (p) => p.id === state.selectedPlacementId && p.speciesId === action.speciesId,
              ),
            )
            ? null
            : state.selectedPlacementId
          : null,
      };
    }
    case 'SELECT_PLACEMENT':
      return {
        ...state,
        selectedPlacementId: action.placementId,
        selectedRulerId: action.placementId ? null : state.selectedRulerId,
      };
    case 'ADD_PLANT_PLACEMENT': {
      const placement: PlantPlacement = {
        ...action.placement,
        id: action.placement.id ?? generateProjectId('plant'),
      };
      return {
        ...updateActiveScenario(state, (sc) => ({
          ...sc,
          plantPlacements: [...sc.plantPlacements, placement],
        })),
        selectedPlacementId: placement.id,
        selectedRulerId: null,
      };
    }
    case 'MOVE_PLANT_PLACEMENT': {
      const active = selectActiveScenario(state);
      const targetPlacement = active.plantPlacements.find((p) => p.id === action.placementId);
      if (!targetPlacement || pointsEqual(targetPlacement, action.point)) {
        return state;
      }
      return updateActiveScenario(state, (sc) => {
        const containingBed = findContainingBed(action.point, sc.gardenBeds);
        const nextRulers = sc.rulers?.map((r) => {
          const matchStart = r.startPlacementId === action.placementId;
          const matchEnd = r.endPlacementId === action.placementId;
          if (!matchStart && !matchEnd) return r;
          return {
            ...r,
            ...(matchStart ? { p1: { x: action.point.x, y: action.point.y } } : {}),
            ...(matchEnd ? { p2: { x: action.point.x, y: action.point.y } } : {}),
          };
        });
        return {
          ...sc,
          plantPlacements: sc.plantPlacements.map((p) =>
            p.id === action.placementId
              ? {
                  ...p,
                  x: action.point.x,
                  y: action.point.y,
                  bedId: containingBed ? containingBed.id : '',
                }
              : p,
          ),
          ...(nextRulers ? { rulers: nextRulers } : {}),
        };
      });
    }
    case 'UPDATE_PLANT_PLACEMENT':
      return updateActiveScenario(state, (sc) => ({
        ...sc,
        plantPlacements: sc.plantPlacements.map((p) =>
          p.id === action.placementId ? { ...p, ...action.patch } : p,
        ),
      }));
    case 'DUPLICATE_PLANT_PLACEMENT': {
      const active = selectActiveScenario(state);
      const source = active.plantPlacements.find((p) => p.id === action.sourcePlacementId);
      if (!source) return state;
      const offsetPt = {
        x: Math.min(state.site.lotWidthFt - 1, source.x + 1.5),
        y: Math.min(state.site.lotHeightFt - 1, source.y + 1.5),
      };
      const containingBed = findContainingBed(offsetPt, active.gardenBeds);
      const duplicated: PlantPlacement = {
        ...source,
        id: action.newId ?? generateProjectId('plant'),
        x: offsetPt.x,
        y: offsetPt.y,
        bedId: containingBed ? containingBed.id : source.bedId,
      };
      return {
        ...updateActiveScenario(state, (sc) => ({
          ...sc,
          plantPlacements: [...sc.plantPlacements, duplicated],
        })),
        selectedPlacementId: duplicated.id,
        selectedRulerId: null,
      };
    }
    case 'DELETE_PLANT_PLACEMENT':
      return {
        ...updateActiveScenario(state, (sc) => ({
          ...sc,
          plantPlacements: sc.plantPlacements.filter((p) => p.id !== action.placementId),
          ...(sc.rulers
            ? {
                rulers: sc.rulers.map((r) => {
                  const clearStart = r.startPlacementId === action.placementId;
                  const clearEnd = r.endPlacementId === action.placementId;
                  if (!clearStart && !clearEnd) return r;
                  const next = { ...r };
                  if (clearStart) delete next.startPlacementId;
                  if (clearEnd) delete next.endPlacementId;
                  return next;
                }),
              }
            : {}),
        })),
        selectedPlacementId:
          state.selectedPlacementId === action.placementId ? null : state.selectedPlacementId,
      };
    case 'SELECT_RULER':
      return {
        ...state,
        selectedRulerId: action.rulerId,
        selectedPlacementId: action.rulerId ? null : state.selectedPlacementId,
      };
    case 'ADD_RULER': {
      const ruler: MeasurementRuler = {
        ...action.ruler,
        id: action.ruler.id ?? generateProjectId('ruler'),
      };
      return {
        ...updateActiveScenario(state, (sc) => ({
          ...sc,
          rulers: [...(sc.rulers ?? []), ruler],
        })),
        selectedRulerId: ruler.id,
        selectedPlacementId: null,
      };
    }
    case 'UPDATE_RULER':
      return updateActiveScenario(state, (sc) => ({
        ...sc,
        rulers: (sc.rulers ?? []).map((r) =>
          r.id === action.rulerId ? { ...r, ...action.patch } : r,
        ),
      }));
    case 'DELETE_RULER':
      return {
        ...updateActiveScenario(state, (sc) => ({
          ...sc,
          rulers: (sc.rulers ?? []).filter((r) => r.id !== action.rulerId),
        })),
        selectedRulerId:
          state.selectedRulerId === action.rulerId ? null : state.selectedRulerId,
      };
    case 'SET_CLEARANCE_SETTINGS':
      return {
        ...state,
        clearanceSettings: action.settings,
      };
    default:
      return state;
  }
}
