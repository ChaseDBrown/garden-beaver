import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { STARTER_PLANT_CATALOG } from '../data/plantCatalog';
import { DEFAULT_CLEARANCE_SETTINGS, INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import { findContainingBed } from '../engine/placementEngine';
import {
  applyScaleCalibrationToSite,
  computeCalibrationMetrics,
  deriveUsdaZoneFromLatitude,
  scaleScenarioCoordinates,
} from '../engine/calibration';
import {
  DEFAULT_DB_NAME,
  loadProjectRecord,
  pruneUnusedAssets,
  saveProjectRecord,
  type PersistedProjectRecord,
} from '../services/persistence';
import type { SitePhotoAnalysisOutput, VisionExtractionOutput } from '../services/visionExtraction';
import type {
  CanvasTool,
  ClearanceSettings,
  DesignScenario,
  ExistingFeature,
  FeatureStatus,
  GardenBed,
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
  gpsToPropertyPosition,
  isDefaultBlankCoordinates,
  normalizeDegrees,
  spreadOverlappingPinPosition,
  type SiteProjectionReference,
} from '../utils/exif';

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
  selectedSiteItem: SelectedSiteItem | null;
  draftPoints: Point[];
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
  | { type: 'SET_GRID_STEP'; stepFt: number }
  | { type: 'SET_CANVAS_TOOL'; tool: CanvasTool }
  | { type: 'SET_SITE_REVIEW_COMPLETE'; complete: boolean }
  | { type: 'HYDRATE_PROJECT'; record: PersistedProjectRecord }
  | { type: 'SET_FEATURE_STATUS'; featureId: string; status: FeatureStatus }
  | { type: 'ADD_SUN_OVERRIDE_STROKE'; stroke: SunOverrideStroke }
  | { type: 'CLEAR_SUN_OVERRIDES' }
  | { type: 'SET_OBSTACLE_HEIGHT'; obstacleId: string; heightFt: number }
  | { type: 'SET_FEATURE_HEIGHT'; featureId: string; heightFt: number }
  | { type: 'SELECT_BED'; bedId: string | null }
  | { type: 'ADD_DRAFT_POINT'; point: Point }
  | { type: 'UNDO_DRAFT_POINT' }
  | { type: 'CANCEL_DRAFT' }
  | { type: 'FINISH_DRAFT' }
  | { type: 'UPDATE_BED'; bedId: string; patch: Partial<GardenBed> }
  | { type: 'DELETE_BED'; bedId: string }
  | { type: 'MOVE_BED_VERTEX'; bedId: string; index: number; point: Point }
  | { type: 'TOGGLE_BED_VERTEX_SMOOTH'; bedId: string; index: number }
  | { type: 'INSERT_BED_VERTEX'; bedId: string; afterIndex: number; point: Point }
  | { type: 'DELETE_BED_VERTEX'; bedId: string; index: number }
  | { type: 'MOVE_BED_CUTOUT_VERTEX'; bedId: string; cutoutIndex: number; vertexIndex: number; point: Point }
  | { type: 'DELETE_BED_CUTOUT'; bedId: string; cutoutIndex: number }
  | { type: 'APPLY_VISION_EXTRACTION'; extraction: Partial<VisionExtractionOutput> }
  | { type: 'APPLY_SITE_PHOTO_ANALYSIS'; analysis: SitePhotoAnalysisOutput }
  | { type: 'ADD_CUSTOM_SPECIES'; species: PlantSpecies }
  | { type: 'UPDATE_CUSTOM_SPECIES'; species: PlantSpecies }
  | { type: 'DELETE_CUSTOM_SPECIES'; speciesId: string }
  | { type: 'SELECT_PLACEMENT'; placementId: string | null }
  | { type: 'ADD_PLANT_PLACEMENT'; placement: PlantPlacement }
  | { type: 'MOVE_PLANT_PLACEMENT'; placementId: string; point: Point }
  | { type: 'UPDATE_PLANT_PLACEMENT'; placementId: string; patch: Partial<PlantPlacement> }
  | { type: 'DUPLICATE_PLANT_PLACEMENT'; sourcePlacementId: string; newId: string }
  | { type: 'DELETE_PLANT_PLACEMENT'; placementId: string }
  | { type: 'SET_CLEARANCE_SETTINGS'; settings: ClearanceSettings };

export interface UseProjectStateOptions {
  dbName?: string;
  persistDebounceMs?: number;
  persistPaused?: boolean;
}

function pointsEqual(a: Point | undefined, b: Point): boolean {
  return Boolean(a && a.x === b.x && a.y === b.y);
}

let bedIdSeq = 1;

function nextBedId(): string {
  bedIdSeq += 1;
  return `bed-${Date.now()}-${bedIdSeq}`;
}

function generateId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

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
    const nextId = generateId('bed');
    bedIdMap.set(bed.id, nextId);
    return {
      ...bed,
      id: nextId,
      vertices: bed.vertices.map((v) => ({ ...v })),
      cutouts: bed.cutouts.map((ring) => ring.map((pt) => ({ ...pt }))),
    };
  });

  const clonedPlacements = source.plantPlacements.map((p) => ({
    ...p,
    id: generateId('plant'),
    bedId: bedIdMap.get(p.bedId) ?? p.bedId,
  }));

  const clonedOverrides = source.sunOverrides.map((ov) => ({
    ...ov,
    id: generateId('sun-ov'),
  }));

  return {
    id: newId,
    name: newName,
    description: source.description,
    featureStatuses: { ...source.featureStatuses },
    gardenBeds: clonedBeds,
    plantPlacements: clonedPlacements,
    sunOverrides: clonedOverrides,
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

function reprojectUnmovedGpsPhotos(
  photos: readonly SitePhoto[],
  siteRef: SiteProjectionReference,
  prevNorth: number,
  nextNorth: number,
): SitePhoto[] {
  const northDelta = nextNorth - prevNorth;
  const occupied: Point[] = [];
  for (const photo of photos) {
    const hasGps = photo.exifLatitude !== undefined && photo.exifLongitude !== undefined;
    if (!hasGps || photo.manualPosition) {
      occupied.push(photo.position);
    }
  }

  return photos.map((photo) => {
    let nextHeading = photo.headingDeg;
    if (photo.exifHeadingDeg !== undefined) {
      nextHeading = compassHeadingToScreenHeading(photo.exifHeadingDeg, nextNorth);
    } else if (photo.exifDetected && northDelta !== 0) {
      nextHeading = normalizeDegrees(photo.headingDeg + northDelta);
    }

    const hasGps = photo.exifLatitude !== undefined && photo.exifLongitude !== undefined;
    if (!hasGps || photo.manualPosition) {
      return nextHeading === photo.headingDeg ? photo : { ...photo, headingDeg: nextHeading };
    }

    const projected = gpsToPropertyPosition(photo.exifLatitude!, photo.exifLongitude!, siteRef);
    const spreadPos = spreadOverlappingPinPosition(
      projected.position,
      occupied,
      siteRef.lotWidthFt,
      siteRef.lotHeightFt,
    );
    occupied.push(spreadPos);

    return {
      ...photo,
      position: spreadPos,
      headingDeg: nextHeading,
      exifClamped: !projected.inBounds,
    };
  });
}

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
    gridStepFt: 1,
    canvasTool: 'select',
    clearanceSettings: DEFAULT_CLEARANCE_SETTINGS,
    selectedBedId: null,
    selectedPlacementId: null,
    selectedSiteItem: null,
    draftPoints: [],
  };
}

export function projectReducer(state: ProjectState, action: ProjectAction): ProjectState {
  switch (action.type) {
    case 'SELECT_SCENARIO': {
      const exists = state.scenarios.some((sc) => sc.id === action.scenarioId);
      if (!exists) return state;
      return {
        ...state,
        activeScenarioId: action.scenarioId,
        selectedBedId: null,
        selectedPlacementId: null,
        draftPoints: [],
        canvasTool:
          state.canvasTool === 'pan' || state.canvasTool === 'sun-brush'
            ? state.canvasTool
            : 'select',
      };
    }
    case 'CREATE_BLANK_SITE':
    case 'CLEAR_SITE_BASE': {
      const blankScenario: DesignScenario = {
        id: generateId('scenario'),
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
        selectedSiteItem: null,
        draftPoints: [],
      };
    }
    case 'CREATE_SCENARIO': {
      const trimmed = action.name.trim() || `Design Scenario ${state.scenarios.length + 1}`;
      const id = action.id ?? generateId('scenario');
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
        draftPoints: [],
      };
    }
    case 'DUPLICATE_SCENARIO': {
      const sourceId = action.sourceScenarioId ?? state.activeScenarioId;
      const source =
        state.scenarios.find((sc) => sc.id === sourceId) ?? state.scenarios[0];
      if (!source) return state;
      const nextName = action.newName?.trim() || `${source.name} (Copy)`;
      const nextId = action.id ?? generateId('scenario');
      const duplicated = cloneScenario(source, nextId, nextName);
      return {
        ...state,
        scenarios: [...state.scenarios, duplicated],
        activeScenarioId: duplicated.id,
        selectedBedId: null,
        selectedPlacementId: null,
        draftPoints: [],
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
      return {
        ...state,
        site: {
          ...state.site,
          existingFeatures: [...state.site.existingFeatures, action.feature],
        },
        scenarios: state.scenarios.map((sc) => ({
          ...sc,
          featureStatuses: {
            ...sc.featureStatuses,
            [action.feature.id]: 'Keep',
          },
        })),
        selectedSiteItem: { kind: 'existing', id: action.feature.id },
        canvasTool: 'select',
      };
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
    case 'TOGGLE_UNITS':
      return { ...state, units: state.units === 'imperial' ? 'metric' : 'imperial' };
    case 'SET_UNITS':
      return { ...state, units: action.units };
    case 'SET_ACTIVE_TAB':
      return {
        ...state,
        activeTab: action.tab,
        selectedBedId: null,
        selectedPlacementId: null,
        selectedSiteItem: null,
        draftPoints: [],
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
    case 'SET_GRID_STEP':
      return { ...state, gridStepFt: action.stepFt };
    case 'SET_CANVAS_TOOL':
      return {
        ...state,
        canvasTool: action.tool,
        draftPoints: [],
        selectedBedId: action.tool === 'draw-bed' ? null : state.selectedBedId,
        selectedSiteItem:
          action.tool === 'draw-obstacle' ||
          action.tool === 'draw-slope-zone' ||
          action.tool === 'add-existing'
            ? null
            : state.selectedSiteItem,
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
        gridStepFt: record.settings.gridStepFt,
        clearanceSettings: record.settings.clearanceSettings ?? DEFAULT_CLEARANCE_SETTINGS,
        selectedBedId: null,
        selectedPlacementId: null,
        selectedSiteItem: null,
        draftPoints: [],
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
      return { ...state, draftPoints: [...state.draftPoints, action.point] };
    case 'UNDO_DRAFT_POINT':
      return { ...state, draftPoints: state.draftPoints.slice(0, -1) };
    case 'CANCEL_DRAFT':
      return { ...state, draftPoints: [], canvasTool: 'select' };
    case 'FINISH_DRAFT': {
      if (state.draftPoints.length < 3) {
        return { ...state, draftPoints: [], canvasTool: 'select' };
      }
      if (state.canvasTool === 'draw-bed') {
        const active = state.scenarios.find((s) => s.id === state.activeScenarioId);
        const bedNum = (active?.gardenBeds.length ?? 0) + 1;
        const newBed: GardenBed = {
          id: nextBedId(),
          name: `Garden Bed ${bedNum}`,
          vertices: state.draftPoints.map((pt) => ({ x: pt.x, y: pt.y, smooth: true })),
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
          canvasTool: 'select',
        };
      }
      if (state.canvasTool === 'draw-obstacle') {
        const newObs: Obstacle = {
          id: generateId('obs'),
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
          canvasTool: 'select',
        };
      }
      if (state.canvasTool === 'draw-slope-zone') {
        const newZone: SlopeZone = {
          id: generateId('slope'),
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
          canvasTool: 'select',
        };
      }
      return { ...state, draftPoints: [], canvasTool: 'select' };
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
        canvasTool:
          state.selectedBedId === action.bedId && state.canvasTool === 'draw-cutout'
            ? 'select'
            : state.canvasTool,
      };
    case 'MOVE_BED_VERTEX': {
      const active = state.scenarios.find((s) => s.id === state.activeScenarioId);
      const targetBed = active?.gardenBeds.find((b) => b.id === action.bedId);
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
      const active = state.scenarios.find((s) => s.id === state.activeScenarioId);
      const targetBed = active?.gardenBeds.find((b) => b.id === action.bedId);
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
    case 'APPLY_VISION_EXTRACTION': {
      const ext = action.extraction;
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
            id: obs.id ?? generateId(`obs-ext-${idx + 1}`),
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
            id: feat.id ?? generateId(`feat-ext-${idx + 1}`),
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
            id: zone.id ?? generateId(`slope-ext-${idx + 1}`),
            name: zone.name,
            points: zone.points.map((pt) => ({ x: pt.x, y: pt.y })),
            steepness: zone.steepness,
            drainage: zone.drainage,
            flowAngleDeg: zone.flowAngleDeg,
            notes: zone.notes ?? '',
          }))
        : state.site.slopeZones;

      const insightsByPhoto = new Map<string, string[]>();
      for (const feat of nextFeatures) {
        if (!feat.sourcePhotoId) continue;
        const summary = `${feat.name} (${feat.stratum}, ~${Math.round(feat.canopyRadiusFt * 2)} ft spread, ~${Math.round(feat.heightFt)} ft tall)`;
        const existing = insightsByPhoto.get(feat.sourcePhotoId) ?? [];
        existing.push(summary);
        insightsByPhoto.set(feat.sourcePhotoId, existing);
      }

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

      const nextSitePhotos = basePhotos.map((photo) => {
        const newInsights = insightsByPhoto.get(photo.id);
        if (!newInsights || newInsights.length === 0) {
          return photo;
        }
        const mergedInsights = Array.from(new Set([...photo.extractedInsights, ...newInsights]));
        return {
          ...photo,
          extractedInsights: mergedInsights,
        };
      });

      const nextSite: SiteBase = {
        ...state.site,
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
      };
    }
    case 'APPLY_SITE_PHOTO_ANALYSIS': {
      const analysis = action.analysis;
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
          id: obs.id ?? generateId(`obs-photo-${idx + 1}`),
          name: obs.name,
          kind: obs.kind,
          points: obs.points.map((pt) => ({ x: pt.x, y: pt.y })),
          heightFt: obs.heightFt,
          castsShadow: obs.heightFt > 0 ? true : (obs.castsShadow ?? false),
          isFoundation: obs.isFoundation ?? obs.kind === 'porch',
          isHardscape: obs.isHardscape ?? obs.kind === 'hardscape',
        }));

      const appendedFeatures: ExistingFeature[] = analysis.newExistingFeatures.map((feat, idx) => ({
        id: feat.id ?? generateId(`feat-photo-${idx + 1}`),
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
        id: zone.id ?? generateId(`slope-photo-${idx + 1}`),
        name: zone.name,
        points: zone.points.map((pt) => ({ x: pt.x, y: pt.y })),
        steepness: zone.steepness,
        drainage: zone.drainage,
        flowAngleDeg: zone.flowAngleDeg,
        notes: zone.notes ?? '',
      }));

      const insightsByPhoto = new Map<string, string[]>();
      for (const feat of appendedFeatures) {
        if (!feat.sourcePhotoId) continue;
        const summary = `${feat.name} (${feat.stratum}, ~${Math.round(feat.canopyRadiusFt * 2)} ft spread, ~${Math.round(feat.heightFt)} ft tall)`;
        const existing = insightsByPhoto.get(feat.sourcePhotoId) ?? [];
        existing.push(summary);
        insightsByPhoto.set(feat.sourcePhotoId, existing);
      }

      const nextSitePhotos = state.site.sitePhotos.map((photo) => {
        const newInsights = insightsByPhoto.get(photo.id);
        if (!newInsights || newInsights.length === 0) return photo;
        return {
          ...photo,
          extractedInsights: Array.from(new Set([...photo.extractedInsights, ...newInsights])),
        };
      });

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
        scenarios: state.scenarios.map((sc) => ({
          ...sc,
          plantPlacements: sc.plantPlacements.filter((p) => p.speciesId !== action.speciesId),
        })),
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
      };
    case 'ADD_PLANT_PLACEMENT':
      return {
        ...updateActiveScenario(state, (sc) => ({
          ...sc,
          plantPlacements: [...sc.plantPlacements, action.placement],
        })),
        selectedPlacementId: action.placement.id,
      };
    case 'MOVE_PLANT_PLACEMENT': {
      const active = state.scenarios.find((s) => s.id === state.activeScenarioId);
      const targetPlacement = active?.plantPlacements.find((p) => p.id === action.placementId);
      if (!targetPlacement || pointsEqual(targetPlacement, action.point)) {
        return state;
      }
      return updateActiveScenario(state, (sc) => {
        const containingBed = findContainingBed(action.point, sc.gardenBeds);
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
      const active = state.scenarios.find((s) => s.id === state.activeScenarioId);
      const source = active?.plantPlacements.find((p) => p.id === action.sourcePlacementId);
      if (!source) return state;
      const offsetPt = {
        x: Math.min(state.site.lotWidthFt - 1, source.x + 1.5),
        y: Math.min(state.site.lotHeightFt - 1, source.y + 1.5),
      };
      const containingBed = active ? findContainingBed(offsetPt, active.gardenBeds) : undefined;
      const duplicated: PlantPlacement = {
        ...source,
        id: action.newId,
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
      };
    }
    case 'DELETE_PLANT_PLACEMENT':
      return {
        ...updateActiveScenario(state, (sc) => ({
          ...sc,
          plantPlacements: sc.plantPlacements.filter((p) => p.id !== action.placementId),
        })),
        selectedPlacementId:
          state.selectedPlacementId === action.placementId ? null : state.selectedPlacementId,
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

export function useProjectState(options: UseProjectStateOptions = {}) {
  const dbName = options.dbName ?? DEFAULT_DB_NAME;
  const persistDebounceMs = options.persistDebounceMs ?? 150;
  const persistPaused = options.persistPaused ?? false;

  const [state, rawDispatch] = useReducer(projectReducer, undefined, createInitialProjectState);
  const [isHydrated, setIsHydrated] = useState(false);
  const [hasPersistedProject, setHasPersistedProject] = useState(false);

  const hasUserMutatedRef = useRef(false);
  const skipNextPersistRef = useRef(false);
  const lastPersistedStateRef = useRef<ProjectState | null>(null);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  const dispatch = useCallback((action: ProjectAction) => {
    if (action.type !== 'HYDRATE_PROJECT') {
      hasUserMutatedRef.current = true;
    }
    rawDispatch(action);
  }, []);

  // Load persisted project from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    loadProjectRecord({ dbName })
      .then((record) => {
        if (cancelled) return;
        if (record) {
          setHasPersistedProject(true);
          if (!hasUserMutatedRef.current) {
            skipNextPersistRef.current = true;
            rawDispatch({ type: 'HYDRATE_PROJECT', record });
          }
        }
        setIsHydrated(true);
      })
      .catch(() => {
        if (!cancelled) {
          setIsHydrated(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dbName]);

  // Auto-save state mutations to IndexedDB
  useEffect(() => {
    if (!isHydrated && !hasUserMutatedRef.current) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      lastPersistedStateRef.current = state;
      return;
    }
    if (!hasUserMutatedRef.current) return;
    if (persistPaused) return;
    if (lastPersistedStateRef.current === state) return;

    const persistNow = () => {
      const s = latestStateRef.current;
      lastPersistedStateRef.current = s;
      void saveProjectRecord(
        {
          site: s.site,
          scenarios: s.scenarios,
          activeScenarioId: s.activeScenarioId,
          customSpecies: s.customSpecies,
          settings: {
            units: s.units,
            activeTab: s.activeTab,
            siteReviewComplete: s.siteReviewComplete,
            snapToGrid: s.snapToGrid,
            gridStepFt: s.gridStepFt,
            clearanceSettings: s.clearanceSettings,
          },
        },
        { dbName },
      ).then(() => pruneUnusedAssets(s.site, { dbName }));
    };

    const timer = window.setTimeout(persistNow, persistDebounceMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state, isHydrated, dbName, persistDebounceMs, persistPaused]);

  const activeScenario = useMemo(
    () => state.scenarios.find((s) => s.id === state.activeScenarioId) ?? state.scenarios[0]!,
    [state.activeScenarioId, state.scenarios],
  );

  const selectedBed = useMemo(
    () => activeScenario.gardenBeds.find((b) => b.id === state.selectedBedId) ?? null,
    [activeScenario.gardenBeds, state.selectedBedId],
  );

  const allSpecies = useMemo(
    () => [...STARTER_PLANT_CATALOG, ...state.customSpecies],
    [state.customSpecies],
  );

  const selectedPlacement = useMemo(
    () => activeScenario.plantPlacements.find((p) => p.id === state.selectedPlacementId) ?? null,
    [activeScenario.plantPlacements, state.selectedPlacementId],
  );

  const selectScenario = useCallback(
    (scenarioId: string) => dispatch({ type: 'SELECT_SCENARIO', scenarioId }),
    [dispatch],
  );
  const createBlankSite = useCallback(() => dispatch({ type: 'CREATE_BLANK_SITE' }), [dispatch]);
  const clearSiteBase = useCallback(() => dispatch({ type: 'CLEAR_SITE_BASE' }), [dispatch]);
  const createScenario = useCallback(
    (name: string, description?: string) =>
      dispatch({ type: 'CREATE_SCENARIO', name, description }),
    [dispatch],
  );
  const duplicateScenario = useCallback(
    (sourceScenarioId?: string, newName?: string) =>
      dispatch({ type: 'DUPLICATE_SCENARIO', sourceScenarioId, newName }),
    [dispatch],
  );
  const renameScenario = useCallback(
    (scenarioId: string, name: string) =>
      dispatch({ type: 'RENAME_SCENARIO', scenarioId, name }),
    [dispatch],
  );
  const deleteScenario = useCallback(
    (scenarioId: string) => dispatch({ type: 'DELETE_SCENARIO', scenarioId }),
    [dispatch],
  );

  const setPropertySurvey = useCallback(
    (survey: PropertySurvey | undefined) => dispatch({ type: 'SET_PROPERTY_SURVEY', survey }),
    [dispatch],
  );
  const updatePropertySurvey = useCallback(
    (patch: Partial<PropertySurvey>) => dispatch({ type: 'UPDATE_PROPERTY_SURVEY', patch }),
    [dispatch],
  );
  const addSitePhotos = useCallback(
    (photos: SitePhoto[]) => dispatch({ type: 'ADD_SITE_PHOTOS', photos }),
    [dispatch],
  );
  const updateSitePhoto = useCallback(
    (photoId: string, patch: Partial<SitePhoto>) =>
      dispatch({ type: 'UPDATE_SITE_PHOTO', photoId, patch }),
    [dispatch],
  );
  const deleteSitePhoto = useCallback(
    (photoId: string) => dispatch({ type: 'DELETE_SITE_PHOTO', photoId }),
    [dispatch],
  );
  const deleteSitePhotos = useCallback(
    (photoIds: string[]) => dispatch({ type: 'DELETE_SITE_PHOTOS', photoIds }),
    [dispatch],
  );
  const updateSiteMeta = useCallback(
    (
      patch: Partial<
        Pick<
          SiteBase,
          'propertyName' | 'address' | 'latitude' | 'longitude' | 'usdaZone' | 'usdaSubzone'
        >
      >,
    ) => dispatch({ type: 'UPDATE_SITE_META', patch }),
    [dispatch],
  );
  const setNorthAngle = useCallback(
    (northAngleDeg: number) => dispatch({ type: 'SET_NORTH_ANGLE', northAngleDeg }),
    [dispatch],
  );
  const moveCalibrationPoint = useCallback(
    (which: 'p1' | 'p2', point: Point) =>
      dispatch({ type: 'MOVE_CALIBRATION_POINT', which, point }),
    [dispatch],
  );
  const setKnownDistance = useCallback(
    (knownDistanceFt: number) => dispatch({ type: 'SET_KNOWN_DISTANCE', knownDistanceFt }),
    [dispatch],
  );
  const applyScaleCalibration = useCallback(
    (targetDistanceFt?: number) =>
      dispatch({ type: 'APPLY_SCALE_CALIBRATION', targetDistanceFt }),
    [dispatch],
  );
  const moveLotVertex = useCallback(
    (index: number, point: Point) => dispatch({ type: 'MOVE_LOT_VERTEX', index, point }),
    [dispatch],
  );
  const selectSiteItem = useCallback(
    (item: SelectedSiteItem | null) => dispatch({ type: 'SELECT_SITE_ITEM', item }),
    [dispatch],
  );
  const addObstacle = useCallback(
    (obstacle: Obstacle) => dispatch({ type: 'ADD_OBSTACLE', obstacle }),
    [dispatch],
  );
  const updateObstacle = useCallback(
    (obstacleId: string, patch: Partial<Obstacle>) =>
      dispatch({ type: 'UPDATE_OBSTACLE', obstacleId, patch }),
    [dispatch],
  );
  const deleteObstacle = useCallback(
    (obstacleId: string) => dispatch({ type: 'DELETE_OBSTACLE', obstacleId }),
    [dispatch],
  );
  const moveObstacleVertex = useCallback(
    (obstacleId: string, index: number, point: Point) =>
      dispatch({ type: 'MOVE_OBSTACLE_VERTEX', obstacleId, index, point }),
    [dispatch],
  );
  const insertObstacleVertex = useCallback(
    (obstacleId: string, afterIndex: number, point: Point) =>
      dispatch({ type: 'INSERT_OBSTACLE_VERTEX', obstacleId, afterIndex, point }),
    [dispatch],
  );
  const deleteObstacleVertex = useCallback(
    (obstacleId: string, index: number) =>
      dispatch({ type: 'DELETE_OBSTACLE_VERTEX', obstacleId, index }),
    [dispatch],
  );
  const addExistingFeature = useCallback(
    (feature: ExistingFeature) => dispatch({ type: 'ADD_EXISTING_FEATURE', feature }),
    [dispatch],
  );
  const addExistingFeatureAt = useCallback(
    (point: Point) => {
      const feature: ExistingFeature = {
        id: generateId('existing'),
        name: `Existing Shrub ${latestStateRef.current.site.existingFeatures.length + 1}`,
        kind: 'shrub',
        stratum: 'Shrub',
        center: point,
        canopyRadiusFt: 2.5,
        trunkRadiusFt: 0.4,
        heightFt: 5,
        transmission: 'Dappled',
        notes: 'Added manually during Site Review.',
      };
      dispatch({ type: 'ADD_EXISTING_FEATURE', feature });
    },
    [dispatch],
  );
  const updateExistingFeature = useCallback(
    (featureId: string, patch: Partial<ExistingFeature>) =>
      dispatch({ type: 'UPDATE_EXISTING_FEATURE', featureId, patch }),
    [dispatch],
  );
  const deleteExistingFeature = useCallback(
    (featureId: string) => dispatch({ type: 'DELETE_EXISTING_FEATURE', featureId }),
    [dispatch],
  );
  const addSlopeZone = useCallback(
    (zone: SlopeZone) => dispatch({ type: 'ADD_SLOPE_ZONE', zone }),
    [dispatch],
  );
  const updateSlopeZone = useCallback(
    (zoneId: string, patch: Partial<SlopeZone>) =>
      dispatch({ type: 'UPDATE_SLOPE_ZONE', zoneId, patch }),
    [dispatch],
  );
  const deleteSlopeZone = useCallback(
    (zoneId: string) => dispatch({ type: 'DELETE_SLOPE_ZONE', zoneId }),
    [dispatch],
  );
  const moveSlopeZoneVertex = useCallback(
    (zoneId: string, index: number, point: Point) =>
      dispatch({ type: 'MOVE_SLOPE_ZONE_VERTEX', zoneId, index, point }),
    [dispatch],
  );
  const insertSlopeZoneVertex = useCallback(
    (zoneId: string, afterIndex: number, point: Point) =>
      dispatch({ type: 'INSERT_SLOPE_ZONE_VERTEX', zoneId, afterIndex, point }),
    [dispatch],
  );
  const deleteSlopeZoneVertex = useCallback(
    (zoneId: string, index: number) =>
      dispatch({ type: 'DELETE_SLOPE_ZONE_VERTEX', zoneId, index }),
    [dispatch],
  );

  const toggleUnits = useCallback(() => dispatch({ type: 'TOGGLE_UNITS' }), [dispatch]);
  const setUnits = useCallback(
    (units: UnitSystem) => dispatch({ type: 'SET_UNITS', units }),
    [dispatch],
  );
  const setActiveTab = useCallback(
    (tab: WorkflowTab) => dispatch({ type: 'SET_ACTIVE_TAB', tab }),
    [dispatch],
  );
  const toggleSnapToGrid = useCallback(() => dispatch({ type: 'TOGGLE_SNAP_TO_GRID' }), [dispatch]);
  const setCanvasTool = useCallback(
    (tool: CanvasTool) => dispatch({ type: 'SET_CANVAS_TOOL', tool }),
    [dispatch],
  );
  const togglePanTool = useCallback(() => {
    dispatch({
      type: 'SET_CANVAS_TOOL',
      tool: state.canvasTool === 'pan' ? 'select' : 'pan',
    });
  }, [dispatch, state.canvasTool]);
  const setSiteReviewComplete = useCallback(
    (complete: boolean) => dispatch({ type: 'SET_SITE_REVIEW_COMPLETE', complete }),
    [dispatch],
  );
  const setFeatureStatus = useCallback(
    (featureId: string, status: FeatureStatus) =>
      dispatch({ type: 'SET_FEATURE_STATUS', featureId, status }),
    [dispatch],
  );
  const addSunOverrideStroke = useCallback(
    (stroke: SunOverrideStroke) => dispatch({ type: 'ADD_SUN_OVERRIDE_STROKE', stroke }),
    [dispatch],
  );
  const clearSunOverrides = useCallback(() => dispatch({ type: 'CLEAR_SUN_OVERRIDES' }), [dispatch]);
  const setObstacleHeight = useCallback(
    (obstacleId: string, heightFt: number) =>
      dispatch({ type: 'SET_OBSTACLE_HEIGHT', obstacleId, heightFt }),
    [dispatch],
  );
  const setFeatureHeight = useCallback(
    (featureId: string, heightFt: number) =>
      dispatch({ type: 'SET_FEATURE_HEIGHT', featureId, heightFt }),
    [dispatch],
  );

  const selectBed = useCallback(
    (bedId: string | null) => dispatch({ type: 'SELECT_BED', bedId }),
    [dispatch],
  );
  const addDraftPoint = useCallback(
    (point: Point) => dispatch({ type: 'ADD_DRAFT_POINT', point }),
    [dispatch],
  );
  const undoDraftPoint = useCallback(() => dispatch({ type: 'UNDO_DRAFT_POINT' }), [dispatch]);
  const cancelDraft = useCallback(() => dispatch({ type: 'CANCEL_DRAFT' }), [dispatch]);
  const finishDraft = useCallback(() => dispatch({ type: 'FINISH_DRAFT' }), [dispatch]);

  const updateBed = useCallback(
    (bedId: string, patch: Partial<GardenBed>) => dispatch({ type: 'UPDATE_BED', bedId, patch }),
    [dispatch],
  );
  const deleteBed = useCallback(
    (bedId: string) => dispatch({ type: 'DELETE_BED', bedId }),
    [dispatch],
  );
  const moveBedVertex = useCallback(
    (bedId: string, index: number, point: Point) =>
      dispatch({ type: 'MOVE_BED_VERTEX', bedId, index, point }),
    [dispatch],
  );
  const toggleBedVertexSmooth = useCallback(
    (bedId: string, index: number) =>
      dispatch({ type: 'TOGGLE_BED_VERTEX_SMOOTH', bedId, index }),
    [dispatch],
  );
  const insertBedVertex = useCallback(
    (bedId: string, afterIndex: number, point: Point) =>
      dispatch({ type: 'INSERT_BED_VERTEX', bedId, afterIndex, point }),
    [dispatch],
  );
  const deleteBedVertex = useCallback(
    (bedId: string, index: number) => dispatch({ type: 'DELETE_BED_VERTEX', bedId, index }),
    [dispatch],
  );
  const moveBedCutoutVertex = useCallback(
    (bedId: string, cutoutIndex: number, vertexIndex: number, point: Point) =>
      dispatch({ type: 'MOVE_BED_CUTOUT_VERTEX', bedId, cutoutIndex, vertexIndex, point }),
    [dispatch],
  );
  const deleteBedCutout = useCallback(
    (bedId: string, cutoutIndex: number) =>
      dispatch({ type: 'DELETE_BED_CUTOUT', bedId, cutoutIndex }),
    [dispatch],
  );
  const applyVisionExtraction = useCallback(
    (extraction: Partial<VisionExtractionOutput>) =>
      dispatch({ type: 'APPLY_VISION_EXTRACTION', extraction }),
    [dispatch],
  );
  const applySitePhotoAnalysis = useCallback(
    (analysis: SitePhotoAnalysisOutput) =>
      dispatch({ type: 'APPLY_SITE_PHOTO_ANALYSIS', analysis }),
    [dispatch],
  );

  const addCustomSpecies = useCallback(
    (species: PlantSpecies) => dispatch({ type: 'ADD_CUSTOM_SPECIES', species }),
    [dispatch],
  );
  const updateCustomSpecies = useCallback(
    (species: PlantSpecies) => dispatch({ type: 'UPDATE_CUSTOM_SPECIES', species }),
    [dispatch],
  );
  const deleteCustomSpecies = useCallback(
    (speciesId: string) => dispatch({ type: 'DELETE_CUSTOM_SPECIES', speciesId }),
    [dispatch],
  );
  const selectPlacement = useCallback(
    (placementId: string | null) => dispatch({ type: 'SELECT_PLACEMENT', placementId }),
    [dispatch],
  );
  const addPlantPlacement = useCallback(
    (input: Omit<PlantPlacement, 'id'>) => {
      const id = generateId('plant');
      dispatch({ type: 'ADD_PLANT_PLACEMENT', placement: { ...input, id } });
      return id;
    },
    [dispatch],
  );
  const movePlantPlacement = useCallback(
    (placementId: string, point: Point) =>
      dispatch({ type: 'MOVE_PLANT_PLACEMENT', placementId, point }),
    [dispatch],
  );
  const updatePlantPlacement = useCallback(
    (placementId: string, patch: Partial<PlantPlacement>) =>
      dispatch({ type: 'UPDATE_PLANT_PLACEMENT', placementId, patch }),
    [dispatch],
  );
  const duplicatePlantPlacement = useCallback(
    (sourcePlacementId: string) => {
      const newId = generateId('plant');
      dispatch({ type: 'DUPLICATE_PLANT_PLACEMENT', sourcePlacementId, newId });
      return newId;
    },
    [dispatch],
  );
  const deletePlantPlacement = useCallback(
    (placementId: string) => dispatch({ type: 'DELETE_PLANT_PLACEMENT', placementId }),
    [dispatch],
  );
  const setClearanceSettings = useCallback(
    (settings: ClearanceSettings) => dispatch({ type: 'SET_CLEARANCE_SETTINGS', settings }),
    [dispatch],
  );
  const hydrateProject = useCallback((record: PersistedProjectRecord) => {
    hasUserMutatedRef.current = true;
    skipNextPersistRef.current = true;
    rawDispatch({ type: 'HYDRATE_PROJECT', record });
  }, []);

  return {
    ...state,
    isHydrated,
    hasPersistedProject,
    activeScenario,
    selectedBed,
    allSpecies,
    selectedPlacement,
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
    addObstacle,
    updateObstacle,
    deleteObstacle,
    moveObstacleVertex,
    insertObstacleVertex,
    deleteObstacleVertex,
    addExistingFeature,
    addExistingFeatureAt,
    updateExistingFeature,
    deleteExistingFeature,
    addSlopeZone,
    updateSlopeZone,
    deleteSlopeZone,
    moveSlopeZoneVertex,
    insertSlopeZoneVertex,
    deleteSlopeZoneVertex,
    toggleUnits,
    setUnits,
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
    undoDraftPoint,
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
  };
}
