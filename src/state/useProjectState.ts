import { useCallback, useMemo, useReducer } from 'react';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type {
  CanvasTool,
  DesignScenario,
  FeatureStatus,
  GardenBed,
  Point,
  SiteBase,
  SunOverrideStroke,
  UnitSystem,
  WorkflowTab,
} from '../types/domain';

export interface ProjectState {
  site: SiteBase;
  scenarios: DesignScenario[];
  activeScenarioId: string;
  units: UnitSystem;
  activeTab: WorkflowTab;
  siteReviewComplete: boolean;
  snapToGrid: boolean;
  gridStepFt: number;
  canvasTool: CanvasTool;
  selectedBedId: string | null;
  draftPoints: Point[];
}

export type ProjectAction =
  | { type: 'SELECT_SCENARIO'; scenarioId: string }
  | { type: 'TOGGLE_UNITS' }
  | { type: 'SET_UNITS'; units: UnitSystem }
  | { type: 'SET_ACTIVE_TAB'; tab: WorkflowTab }
  | { type: 'TOGGLE_SNAP_TO_GRID' }
  | { type: 'SET_GRID_STEP'; stepFt: number }
  | { type: 'SET_CANVAS_TOOL'; tool: CanvasTool }
  | { type: 'SET_SITE_REVIEW_COMPLETE'; complete: boolean }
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
  | { type: 'DELETE_BED_CUTOUT'; bedId: string; cutoutIndex: number };

let bedIdSeq = 1;

function nextBedId(): string {
  bedIdSeq += 1;
  return `bed-${Date.now()}-${bedIdSeq}`;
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

export function createInitialProjectState(): ProjectState {
  return {
    site: INITIAL_SITE_BASE,
    scenarios: INITIAL_SCENARIOS,
    activeScenarioId: INITIAL_SCENARIOS[0]!.id,
    units: 'imperial',
    activeTab: 'sun-beds',
    siteReviewComplete: true,
    snapToGrid: true,
    gridStepFt: 1,
    canvasTool: 'select',
    selectedBedId: null,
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
        draftPoints: [],
        canvasTool:
          state.canvasTool === 'pan' || state.canvasTool === 'sun-brush'
            ? state.canvasTool
            : 'select',
      };
    }
    case 'TOGGLE_UNITS':
      return { ...state, units: state.units === 'imperial' ? 'metric' : 'imperial' };
    case 'SET_UNITS':
      return { ...state, units: action.units };
    case 'SET_ACTIVE_TAB':
      return {
        ...state,
        activeTab: action.tab,
        selectedBedId: null,
        draftPoints: [],
        canvasTool:
          state.canvasTool === 'pan' || state.canvasTool === 'sun-brush'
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
      };
    case 'SET_SITE_REVIEW_COMPLETE':
      return { ...state, siteReviewComplete: action.complete };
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
      return {
        ...state,
        site: {
          ...state.site,
          obstacles: state.site.obstacles.map((obs) =>
            obs.id === action.obstacleId ? { ...obs, heightFt: Math.max(0, action.heightFt) } : obs,
          ),
        },
      };
    case 'SET_FEATURE_HEIGHT':
      return {
        ...state,
        site: {
          ...state.site,
          existingFeatures: state.site.existingFeatures.map((feat) =>
            feat.id === action.featureId ? { ...feat, heightFt: Math.max(1, action.heightFt) } : feat,
          ),
        },
      };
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
      return { ...state, draftPoints: [], canvasTool: 'select' };
    }
    case 'UPDATE_BED':
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => ({ ...bed, ...action.patch })),
      );
    case 'DELETE_BED':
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
    case 'MOVE_BED_VERTEX':
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => ({
          ...bed,
          vertices: bed.vertices.map((v, idx) =>
            idx === action.index ? { ...v, x: action.point.x, y: action.point.y } : v,
          ),
        })),
      );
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
    case 'MOVE_BED_CUTOUT_VERTEX':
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
    case 'DELETE_BED_CUTOUT':
      return updateActiveScenario(state, (sc) =>
        updateBedInScenario(sc, action.bedId, (bed) => ({
          ...bed,
          cutouts: bed.cutouts.filter((_, idx) => idx !== action.cutoutIndex),
        })),
      );
    default:
      return state;
  }
}

export function useProjectState() {
  const [state, dispatch] = useReducer(projectReducer, undefined, createInitialProjectState);

  const activeScenario = useMemo(
    () => state.scenarios.find((s) => s.id === state.activeScenarioId) ?? state.scenarios[0]!,
    [state.activeScenarioId, state.scenarios],
  );

  const selectedBed = useMemo(
    () => activeScenario.gardenBeds.find((b) => b.id === state.selectedBedId) ?? null,
    [activeScenario.gardenBeds, state.selectedBedId],
  );

  const selectScenario = useCallback(
    (scenarioId: string) => dispatch({ type: 'SELECT_SCENARIO', scenarioId }),
    [],
  );
  const toggleUnits = useCallback(() => dispatch({ type: 'TOGGLE_UNITS' }), []);
  const setActiveTab = useCallback(
    (tab: WorkflowTab) => dispatch({ type: 'SET_ACTIVE_TAB', tab }),
    [],
  );
  const toggleSnapToGrid = useCallback(() => dispatch({ type: 'TOGGLE_SNAP_TO_GRID' }), []);
  const setCanvasTool = useCallback(
    (tool: CanvasTool) => dispatch({ type: 'SET_CANVAS_TOOL', tool }),
    [],
  );
  const togglePanTool = useCallback(() => {
    dispatch({
      type: 'SET_CANVAS_TOOL',
      tool: state.canvasTool === 'pan' ? 'select' : 'pan',
    });
  }, [state.canvasTool]);
  const setFeatureStatus = useCallback(
    (featureId: string, status: FeatureStatus) =>
      dispatch({ type: 'SET_FEATURE_STATUS', featureId, status }),
    [],
  );
  const addSunOverrideStroke = useCallback(
    (stroke: SunOverrideStroke) => dispatch({ type: 'ADD_SUN_OVERRIDE_STROKE', stroke }),
    [],
  );
  const clearSunOverrides = useCallback(() => dispatch({ type: 'CLEAR_SUN_OVERRIDES' }), []);
  const setObstacleHeight = useCallback(
    (obstacleId: string, heightFt: number) =>
      dispatch({ type: 'SET_OBSTACLE_HEIGHT', obstacleId, heightFt }),
    [],
  );
  const setFeatureHeight = useCallback(
    (featureId: string, heightFt: number) =>
      dispatch({ type: 'SET_FEATURE_HEIGHT', featureId, heightFt }),
    [],
  );

  const selectBed = useCallback(
    (bedId: string | null) => dispatch({ type: 'SELECT_BED', bedId }),
    [],
  );
  const addDraftPoint = useCallback(
    (point: Point) => dispatch({ type: 'ADD_DRAFT_POINT', point }),
    [],
  );
  const undoDraftPoint = useCallback(() => dispatch({ type: 'UNDO_DRAFT_POINT' }), []);
  const cancelDraft = useCallback(() => dispatch({ type: 'CANCEL_DRAFT' }), []);
  const finishDraft = useCallback(() => dispatch({ type: 'FINISH_DRAFT' }), []);

  const updateBed = useCallback(
    (bedId: string, patch: Partial<GardenBed>) => dispatch({ type: 'UPDATE_BED', bedId, patch }),
    [],
  );
  const deleteBed = useCallback(
    (bedId: string) => dispatch({ type: 'DELETE_BED', bedId }),
    [],
  );
  const moveBedVertex = useCallback(
    (bedId: string, index: number, point: Point) =>
      dispatch({ type: 'MOVE_BED_VERTEX', bedId, index, point }),
    [],
  );
  const toggleBedVertexSmooth = useCallback(
    (bedId: string, index: number) =>
      dispatch({ type: 'TOGGLE_BED_VERTEX_SMOOTH', bedId, index }),
    [],
  );
  const insertBedVertex = useCallback(
    (bedId: string, afterIndex: number, point: Point) =>
      dispatch({ type: 'INSERT_BED_VERTEX', bedId, afterIndex, point }),
    [],
  );
  const deleteBedVertex = useCallback(
    (bedId: string, index: number) => dispatch({ type: 'DELETE_BED_VERTEX', bedId, index }),
    [],
  );
  const moveBedCutoutVertex = useCallback(
    (bedId: string, cutoutIndex: number, vertexIndex: number, point: Point) =>
      dispatch({ type: 'MOVE_BED_CUTOUT_VERTEX', bedId, cutoutIndex, vertexIndex, point }),
    [],
  );
  const deleteBedCutout = useCallback(
    (bedId: string, cutoutIndex: number) =>
      dispatch({ type: 'DELETE_BED_CUTOUT', bedId, cutoutIndex }),
    [],
  );

  return {
    ...state,
    activeScenario,
    selectedBed,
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
  };
}
