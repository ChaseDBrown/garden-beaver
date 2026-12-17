import { useCallback, useMemo, useReducer } from 'react';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type {
  CanvasTool,
  DesignScenario,
  SiteBase,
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
  | { type: 'SET_SITE_REVIEW_COMPLETE'; complete: boolean };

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
      return { ...state, activeTab: action.tab };
    case 'TOGGLE_SNAP_TO_GRID':
      return { ...state, snapToGrid: !state.snapToGrid };
    case 'SET_GRID_STEP':
      return { ...state, gridStepFt: action.stepFt };
    case 'SET_CANVAS_TOOL':
      return { ...state, canvasTool: action.tool };
    case 'SET_SITE_REVIEW_COMPLETE':
      return { ...state, siteReviewComplete: action.complete };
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

  return {
    ...state,
    activeScenario,
    selectScenario,
    toggleUnits,
    setActiveTab,
    toggleSnapToGrid,
    setCanvasTool,
    togglePanTool,
  };
}
