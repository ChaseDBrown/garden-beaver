import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  projectStorage,
  type PersistedProjectRecord,
  type ProjectStorage,
} from '../services/projectStorage';
import type {
  DesignScenario,
  GardenBed,
  MeasurementRuler,
  PlantPlacement,
  PlantSpecies,
} from '../types/domain';
import {
  createInitialProjectState,
  reduceProjectState,
  selectActiveScenario,
  selectAllSpecies,
  selectExportableProjectData,
  selectSelectedBed,
  selectSelectedPlacement,
  selectSelectedRuler,
  type ProjectAction,
  type ProjectDispatch,
  type ProjectState,
} from './projectModel';

export interface UseProjectStateOptions {
  storage?: ProjectStorage;
  persistDebounceMs?: number;
  persistPaused?: boolean;
}

export interface UseProjectStateResult {
  state: ProjectState;
  dispatch: ProjectDispatch;
  hydrateProject: (record: PersistedProjectRecord) => void;
  isHydrated: boolean;
  hasPersistedProject: boolean;
  activeScenario: DesignScenario;
  selectedBed: GardenBed | null;
  allSpecies: PlantSpecies[];
  selectedPlacement: PlantPlacement | null;
  selectedRuler: MeasurementRuler | null;
}

export function useProjectState(options: UseProjectStateOptions = {}): UseProjectStateResult {
  const storage = options.storage ?? projectStorage;
  const persistDebounceMs = options.persistDebounceMs ?? 150;
  const persistPaused = options.persistPaused ?? false;

  const [state, rawDispatch] = useReducer(reduceProjectState, undefined, createInitialProjectState);
  const [isHydrated, setIsHydrated] = useState(false);
  const [hasPersistedProject, setHasPersistedProject] = useState(false);

  const hasUserMutatedRef = useRef(false);
  const skipNextPersistRef = useRef(false);
  const lastPersistedStateRef = useRef<ProjectState | null>(null);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  const dispatch: ProjectDispatch = useCallback((action: ProjectAction) => {
    if (action.type !== 'HYDRATE_PROJECT') {
      hasUserMutatedRef.current = true;
    }
    rawDispatch(action);
  }, []);

  const hydrateProject = useCallback((record: PersistedProjectRecord) => {
    hasUserMutatedRef.current = true;
    skipNextPersistRef.current = true;
    rawDispatch({ type: 'HYDRATE_PROJECT', record });
  }, []);

  // Load persisted project from ProjectStorage on mount
  useEffect(() => {
    let cancelled = false;
    storage
      .loadProject()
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
  }, [storage]);

  // Auto-save state mutations to ProjectStorage (which also prunes unused assets)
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
      void storage.saveProject(selectExportableProjectData(s));
    };

    const timer = window.setTimeout(persistNow, persistDebounceMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state, isHydrated, storage, persistDebounceMs, persistPaused]);

  const activeScenario = useMemo(() => selectActiveScenario(state), [state]);
  const selectedBed = useMemo(() => selectSelectedBed(state), [state]);
  const allSpecies = useMemo(() => selectAllSpecies(state), [state]);
  const selectedPlacement = useMemo(() => selectSelectedPlacement(state), [state]);
  const selectedRuler = useMemo(() => selectSelectedRuler(state), [state]);

  return {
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
  };
}
