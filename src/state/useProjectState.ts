import { useCallback, useMemo, useReducer } from 'react';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type {
  CanvasTool,
  DesignScenario,
  FeatureStatus,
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
  | { type: 'SET_FEATURE_HEIGHT'; featureId: string; heightFt: number };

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
  };
}

export function projectReducer(state: ProjectState, action: ProjectAction): ProjectState {
  switch (action.type) {
    case 'SELECT_SCENARIO': {
      const exists = state.scenarios.some((sc) => sc.id === action.scenarioId);
      if (!exists) return state;
      return { ...state, activeScenarioId: action.scenarioId };
    }
    case 'TOGGLE_UNITS':
      return { ...state, units: state.units === 'imperial' ? 'metric' : 'imperial' };
    case 'SET_UNITS':
      return { ...state, units: action.units };
    case 'SET_ACTIVE_TAB':
      return {
        ...state,
        activeTab: action.tab,
        canvasTool: action.tab !== 'sun-beds' && state.canvasTool === 'sun-brush' ? 'select' : state.canvasTool,
      };
    case 'TOGGLE_SNAP_TO_GRID':
      return { ...state, snapToGrid: !state.snapToGrid };
    case 'SET_GRID_STEP':
      return { ...state, gridStepFt: action.stepFt };
    case 'SET_CANVAS_TOOL':
      return { ...state, canvasTool: action.tool };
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

  return {
    ...state,
    activeScenario,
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
  };
}
