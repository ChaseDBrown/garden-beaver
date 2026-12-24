import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import {
  createMemoryStorageAdapter,
  createProjectStorage,
} from '../services/projectStorage';
import type { Obstacle, SitePhoto } from '../types/domain';
import {
  createInitialProjectState,
  reduceProjectState as projectReducer,
} from './projectModel';
import { useProjectState } from './useProjectState';

describe('sampleSite and useProjectState', () => {
  it('defines canonical SiteBase and DesignScenarios matching GLOSSARY terminology', () => {
    expect(INITIAL_SITE_BASE.propertyName).toBe('742 Maplewood Residence');
    expect(INITIAL_SITE_BASE.obstacles.length).toBeGreaterThanOrEqual(8);
    expect(INITIAL_SITE_BASE.existingFeatures.length).toBeGreaterThanOrEqual(5);
    expect(INITIAL_SITE_BASE.slopeZones.map((z) => z.drainage)).toEqual(['Average', 'Wet']);
    expect(INITIAL_SCENARIOS.length).toBeGreaterThanOrEqual(2);
    expect(INITIAL_SCENARIOS[1]?.featureStatuses['west-cypress-screen']).toBe('Remove');
  });

  it('manages workflow mode, scenario switching, units, grid snap, and pan tool cleanly', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const { result } = renderHook(() => useProjectState({ storage }));
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    expect(result.current.state.units).toBe('imperial');
    expect(result.current.state.snapToGrid).toBe(true);
    expect(result.current.state.activeTab).toBe('sun-beds');
    expect(result.current.state.siteReviewComplete).toBe(true);
    expect(result.current.state.canvasTool).toBe('select');
    expect(result.current.activeScenario.id).toBe(INITIAL_SCENARIOS[0]!.id);

    act(() => {
      result.current.dispatch({ type: 'TOGGLE_UNITS' });
      result.current.dispatch({ type: 'TOGGLE_SNAP_TO_GRID' });
      result.current.dispatch({ type: 'SET_CANVAS_TOOL', tool: 'pan' });
      result.current.dispatch({ type: 'SET_ACTIVE_TAB', tab: 'planting' });
      result.current.dispatch({ type: 'SELECT_SCENARIO', scenarioId: INITIAL_SCENARIOS[1]!.id });
    });

    expect(result.current.state.units).toBe('metric');
    expect(result.current.state.snapToGrid).toBe(false);
    expect(result.current.state.canvasTool).toBe('pan');
    expect(result.current.state.activeTab).toBe('planting');
    expect(result.current.activeScenario.id).toBe(INITIAL_SCENARIOS[1]!.id);
    // SiteBase remains shared and unmodified across scenario switches
    expect(result.current.state.site.existingFeatures.length).toBe(INITIAL_SITE_BASE.existingFeatures.length);
  });

  it('creates, duplicates (deep-cloning beds/placements), renames, and deletes Design Scenarios without duplicating SiteBase', () => {
    let state = createInitialProjectState();
    const initialSiteRef = state.site;

    // Seed a bed + placement on scenario 0 to verify deep clone isolation
    state = {
      ...state,
      scenarios: state.scenarios.map((sc, idx) =>
        idx === 0
          ? {
              ...sc,
              gardenBeds: [
                {
                  id: 'bed-a',
                  name: 'Front Border',
                  vertices: [
                    { x: 10, y: 70, smooth: false },
                    { x: 20, y: 70, smooth: false },
                    { x: 20, y: 80, smooth: false },
                  ],
                  cutouts: [],
                  mulchType: 'Pine Bark',
                  mulchDepthInches: 3,
                  defaultSpacingMode: 'Natural Touch',
                },
              ],
              plantPlacements: [
                {
                  id: 'plant-a',
                  bedId: 'bed-a',
                  speciesId: 'coneflower',
                  x: 15,
                  y: 75,
                },
              ],
            }
          : sc,
      ),
    };

    // Create a new blank Design Scenario
    state = projectReducer(state, {
      type: 'CREATE_SCENARIO',
      name: 'Native Meadow',
      id: 'sc-meadow',
    });
    expect(state.scenarios).toHaveLength(3);
    expect(state.activeScenarioId).toBe('sc-meadow');
    expect(state.site).toBe(initialSiteRef);
    const meadow = state.scenarios.find((s) => s.id === 'sc-meadow')!;
    expect(meadow.featureStatuses['front-red-maple']).toBe('Keep');
    expect(meadow.gardenBeds).toEqual([]);

    // Duplicate the first scenario
    state = projectReducer(state, {
      type: 'DUPLICATE_SCENARIO',
      sourceScenarioId: INITIAL_SCENARIOS[0]!.id,
      id: 'sc-copy',
    });
    expect(state.scenarios).toHaveLength(4);
    expect(state.activeScenarioId).toBe('sc-copy');
    expect(state.site).toBe(initialSiteRef);
    const copy = state.scenarios.find((s) => s.id === 'sc-copy')!;
    expect(copy.name).toBe('Pollinator Front & Shade Ring (Copy)');
    expect(copy.gardenBeds).toHaveLength(1);
    expect(copy.gardenBeds[0]!.id).not.toBe('bed-a');
    expect(copy.plantPlacements).toHaveLength(1);
    expect(copy.plantPlacements[0]!.bedId).toBe(copy.gardenBeds[0]!.id);

    // Rename active scenario
    state = projectReducer(state, {
      type: 'RENAME_SCENARIO',
      scenarioId: 'sc-copy',
      name: 'Pollinator Expanded',
    });
    expect(state.scenarios.find((s) => s.id === 'sc-copy')?.name).toBe('Pollinator Expanded');

    // Delete scenarios down to the last one, and verify the last scenario cannot be deleted
    state = projectReducer(state, { type: 'DELETE_SCENARIO', scenarioId: 'sc-copy' });
    state = projectReducer(state, { type: 'DELETE_SCENARIO', scenarioId: 'sc-meadow' });
    state = projectReducer(state, {
      type: 'DELETE_SCENARIO',
      scenarioId: INITIAL_SCENARIOS[1]!.id,
    });
    expect(state.scenarios).toHaveLength(1);

    // Guard against deleting final remaining scenario
    const afterBlockedDelete = projectReducer(state, {
      type: 'DELETE_SCENARIO',
      scenarioId: state.scenarios[0]!.id,
    });
    expect(afterBlockedDelete.scenarios).toHaveLength(1);
  });

  it('updates Property Survey underlay and Site Photo pins/notes on SiteBase', () => {
    let state = createInitialProjectState();

    state = projectReducer(state, {
      type: 'SET_PROPERTY_SURVEY',
      survey: {
        assetId: 'survey-1',
        fileName: 'plat.pdf',
        mimeType: 'image/png',
        sourceType: 'pdf',
        pageCount: 3,
        selectedPage: 1,
        widthPx: 2000,
        heightPx: 2400,
        opacity: 0.6,
        visible: true,
      },
    });
    expect(state.site.propertySurvey?.visible).toBe(true);

    state = projectReducer(state, {
      type: 'UPDATE_PROPERTY_SURVEY',
      patch: { visible: false, opacity: 0.45, selectedPage: 2 },
    });
    expect(state.site.propertySurvey?.visible).toBe(false);
    expect(state.site.propertySurvey?.opacity).toBe(0.45);
    expect(state.site.propertySurvey?.selectedPage).toBe(2);

    const newPhoto: SitePhoto = {
      id: 'photo-new',
      title: 'East Gate',
      position: { x: 60, y: 30 },
      headingDeg: 180,
      fovDeg: 55,
      exifDetected: false,
      capturedNote: 'Initial note',
      extractedInsights: [],
      assetId: 'asset-photo-new',
    };
    state = projectReducer(state, { type: 'ADD_SITE_PHOTOS', photos: [newPhoto] });
    expect(state.site.sitePhotos.some((p) => p.id === 'photo-new')).toBe(true);

    state = projectReducer(state, {
      type: 'UPDATE_SITE_PHOTO',
      photoId: 'photo-new',
      patch: { position: { x: 64, y: 34 }, capturedNote: 'Updated note' },
    });
    const updated = state.site.sitePhotos.find((p) => p.id === 'photo-new')!;
    expect(updated.position).toEqual({ x: 64, y: 34 });
    expect(updated.capturedNote).toBe('Updated note');

    state = projectReducer(state, { type: 'DELETE_SITE_PHOTO', photoId: 'photo-new' });
    expect(state.site.sitePhotos.some((p) => p.id === 'photo-new')).toBe(false);
  });

  it('auto-saves mutations to IndexedDB and hydrates cleanly across hook remounts', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());

    // Pre-seed or mutate via first hook mount
    const first = renderHook(() => useProjectState({ storage, persistDebounceMs: 10 }));
    await waitFor(() => expect(first.result.current.isHydrated).toBe(true));

    act(() => {
      first.result.current.dispatch({ type: 'CREATE_SCENARIO', name: 'Shade Sanctuary' });
      first.result.current.dispatch({ type: 'SET_UNITS', units: 'metric' });
    });

    await waitFor(async () => {
      const saved = await storage.loadProject();
      expect(saved?.scenarios.some((s) => s.name === 'Shade Sanctuary')).toBe(true);
      expect(saved?.settings.units).toBe('metric');
    });

    first.unmount();

    // Second hook mount simulates browser refresh
    const second = renderHook(() => useProjectState({ storage, persistDebounceMs: 10 }));
    await waitFor(() => expect(second.result.current.isHydrated).toBe(true));
    expect(second.result.current.activeScenario.name).toBe('Shade Sanctuary');
    expect(second.result.current.state.units).toBe('metric');

    // Also verify hydrating when a record was already persisted externally
    await storage.saveProject({
      site: { ...INITIAL_SITE_BASE, propertyName: 'Reloaded Lot' },
      scenarios: INITIAL_SCENARIOS,
      activeScenarioId: INITIAL_SCENARIOS[1]!.id,
      settings: {
        units: 'imperial',
        activeTab: 'site-review',
        siteReviewComplete: false,
        snapToGrid: true,
        gridStepFt: 1,
      },
    });

    const third = renderHook(() => useProjectState({ storage, persistDebounceMs: 10 }));
    await waitFor(() => expect(third.result.current.state.site.propertyName).toBe('Reloaded Lot'));
    expect(third.result.current.activeScenario.id).toBe(INITIAL_SCENARIOS[1]!.id);
    expect(third.result.current.state.activeTab).toBe('site-review');
  });

  it('isolates Keep/Remove feature statuses and sunOverrides per Design Scenario while updating SiteBase heights', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const { result } = renderHook(() => useProjectState({ storage }));
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    const firstScenarioId = INITIAL_SCENARIOS[0]!.id;
    const secondScenarioId = INITIAL_SCENARIOS[1]!.id;

    expect(result.current.activeScenario.id).toBe(firstScenarioId);
    expect(result.current.activeScenario.featureStatuses['front-red-maple']).toBe('Keep');

    act(() => {
      result.current.dispatch({
        type: 'SET_FEATURE_STATUS',
        featureId: 'front-red-maple',
        status: 'Remove',
      });
      result.current.dispatch({
        type: 'ADD_SUN_OVERRIDE_STROKE',
        stroke: {
          id: 'stroke-1',
          x: 20,
          y: 80,
          radiusFt: 6,
          hours: 8,
        },
      });
    });

    expect(result.current.activeScenario.featureStatuses['front-red-maple']).toBe('Remove');
    expect(result.current.activeScenario.sunOverrides).toHaveLength(1);
    expect(result.current.state.site.existingFeatures.find((f) => f.id === 'front-red-maple')).toBeDefined();

    // Switching to second scenario shows independent featureStatuses and sunOverrides
    act(() => {
      result.current.dispatch({ type: 'SELECT_SCENARIO', scenarioId: secondScenarioId });
    });
    expect(result.current.activeScenario.featureStatuses['front-red-maple']).toBe('Keep');
    expect(result.current.activeScenario.sunOverrides).toHaveLength(0);

    // Clearing overrides on first scenario does not affect others; height sliders store scenario-scoped overrides without mutating SiteBase
    const baseHouseHeight = result.current.state.site.obstacles.find((o) => o.id === 'house-main')?.heightFt;
    const baseMapleHeight = result.current.state.site.existingFeatures.find((f) => f.id === 'front-red-maple')?.heightFt;
    act(() => {
      result.current.dispatch({ type: 'SELECT_SCENARIO', scenarioId: firstScenarioId });
      result.current.dispatch({ type: 'CLEAR_SUN_OVERRIDES' });
      result.current.dispatch({ type: 'SET_OBSTACLE_HEIGHT', obstacleId: 'house-main', heightFt: 30 });
      result.current.dispatch({ type: 'SET_FEATURE_HEIGHT', featureId: 'front-red-maple', heightFt: 40 });
    });

    expect(result.current.activeScenario.sunOverrides).toHaveLength(0);
    expect(result.current.activeScenario.obstacleHeightOverrides?.['house-main']).toBe(30);
    expect(result.current.activeScenario.featureHeightOverrides?.['front-red-maple']).toBe(40);
    expect(result.current.state.site.obstacles.find((o) => o.id === 'house-main')?.heightFt).toBe(baseHouseHeight);
    expect(result.current.state.site.existingFeatures.find((f) => f.id === 'front-red-maple')?.heightFt).toBe(baseMapleHeight);

    act(() => {
      result.current.dispatch({ type: 'SELECT_SCENARIO', scenarioId: secondScenarioId });
    });
    expect(result.current.activeScenario.obstacleHeightOverrides?.['house-main']).toBeUndefined();
    expect(result.current.activeScenario.featureHeightOverrides?.['front-red-maple']).toBeUndefined();
  });

  it('authors new curved Garden Beds, edits metadata, reshapes/toggles/inserts/deletes vertices, and punches cutouts', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const { result } = renderHook(() => useProjectState({ storage }));
    await waitFor(() => expect(result.current.isHydrated).toBe(true));
    const initialCount = result.current.activeScenario.gardenBeds.length;

    // 1. Draw a new 4-point Garden Bed
    act(() => {
      result.current.dispatch({ type: 'SET_CANVAS_TOOL', tool: 'draw-bed' });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 10, y: 10 } });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 24, y: 10 } });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 24, y: 20 } });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 10, y: 20 } });
      result.current.dispatch({ type: 'FINISH_DRAFT' });
    });

    expect(result.current.state.canvasTool).toBe('select');
    expect(result.current.state.draftPoints).toEqual([]);
    expect(result.current.activeScenario.gardenBeds.length).toBe(initialCount + 1);
    const createdId = result.current.state.selectedBedId;
    expect(createdId).toBeTruthy();

    const createdBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(createdBed.vertices).toHaveLength(4);
    expect(createdBed.vertices.every((v) => v.smooth)).toBe(true);
    expect(createdBed.defaultSpacingMode).toBe('Natural Touch');
    expect(createdBed.mulchDepthInches).toBe(3);

    // 1b. Draw a mixed curved/straight Garden Bed by toggling mid-draw
    act(() => {
      result.current.dispatch({ type: 'SET_CANVAS_TOOL', tool: 'draw-bed' });
    });
    expect(result.current.state.drawBedSmooth).toBe(true);
    act(() => {
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 30, y: 10 } });
      result.current.dispatch({ type: 'SET_DRAW_BED_SMOOTH', smooth: false });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 40, y: 10 } });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 42, y: 15 } });
      result.current.dispatch({ type: 'UNDO_DRAFT_POINT' });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 40, y: 20 } });
      result.current.dispatch({ type: 'SET_DRAW_BED_SMOOTH', smooth: true });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 30, y: 20 } });
      result.current.dispatch({ type: 'FINISH_DRAFT' });
    });

    expect(result.current.state.drawBedSmooth).toBe(true);
    expect(result.current.state.draftPointSmooth).toEqual([]);
    const mixedBed = result.current.activeScenario.gardenBeds.find(
      (b) => b.id === result.current.state.selectedBedId,
    )!;
    expect(mixedBed.vertices).toEqual([
      { x: 30, y: 10, smooth: true },
      { x: 40, y: 10, smooth: false },
      { x: 40, y: 20, smooth: false },
      { x: 30, y: 20, smooth: true },
    ]);

    // Clean up mixed bed and re-select createdId for subsequent assertions
    act(() => {
      result.current.dispatch({ type: 'DELETE_BED', bedId: mixedBed.id });
      result.current.dispatch({ type: 'SELECT_BED', bedId: createdId });
    });

    // 2. Update bed metadata
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_BED',
        bedId: createdId!,
        patch: {
          name: 'East Pollinator Border',
          defaultSpacingMode: 'Massing Drift',
          moistureOverride: 'Dry',
          mulchType: 'Pine Straw',
          mulchDepthInches: 4.5,
        },
      });
    });

    const updatedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(updatedBed.name).toBe('East Pollinator Border');
    expect(updatedBed.defaultSpacingMode).toBe('Massing Drift');
    expect(updatedBed.moistureOverride).toBe('Dry');
    expect(updatedBed.mulchType).toBe('Pine Straw');
    expect(updatedBed.mulchDepthInches).toBe(4.5);

    // 3. Move vertex, toggle smooth/sharp, insert midpoint vertex, delete vertex (guards >= 3)
    act(() => {
      result.current.dispatch({ type: 'MOVE_BED_VERTEX', bedId: createdId!, index: 1, point: { x: 26, y: 12 } });
      result.current.dispatch({ type: 'TOGGLE_BED_VERTEX_SMOOTH', bedId: createdId!, index: 1 });
      result.current.dispatch({ type: 'INSERT_BED_VERTEX', bedId: createdId!, afterIndex: 1, point: { x: 25, y: 16 } });
    });

    let editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.vertices).toHaveLength(5);
    expect(editedBed.vertices[1]).toEqual({ x: 26, y: 12, smooth: false });
    expect(editedBed.vertices[2]).toEqual({ x: 25, y: 16, smooth: true });

    act(() => {
      result.current.dispatch({ type: 'DELETE_BED_VERTEX', bedId: createdId!, index: 2 });
      result.current.dispatch({ type: 'DELETE_BED_VERTEX', bedId: createdId!, index: 2 });
      // Should refuse deleting below 3 vertices
      result.current.dispatch({ type: 'DELETE_BED_VERTEX', bedId: createdId!, index: 0 });
    });
    editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.vertices).toHaveLength(3);

    // 4. Punch an interior cutout, reshape a cutout vertex, then remove cutout
    act(() => {
      result.current.dispatch({ type: 'SET_CANVAS_TOOL', tool: 'draw-cutout' });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 14, y: 13 } });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 18, y: 13 } });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 18, y: 17 } });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 14, y: 17 } });
      result.current.dispatch({ type: 'FINISH_DRAFT' });
    });

    expect(result.current.state.canvasTool).toBe('select');
    editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.cutouts).toHaveLength(1);

    act(() => {
      result.current.dispatch({
        type: 'MOVE_BED_CUTOUT_VERTEX',
        bedId: createdId!,
        cutoutIndex: 0,
        vertexIndex: 1,
        point: { x: 19, y: 13 },
      });
    });
    editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.cutouts[0]?.[1]).toEqual({ x: 19, y: 13 });

    act(() => {
      result.current.dispatch({ type: 'DELETE_BED_CUTOUT', bedId: createdId!, cutoutIndex: 0 });
    });
    editedBed = result.current.activeScenario.gardenBeds.find((b) => b.id === createdId)!;
    expect(editedBed.cutouts).toHaveLength(0);

    // 5. Tab switch clears selection & draft; deleteBed removes the bed
    act(() => {
      result.current.dispatch({ type: 'SET_CANVAS_TOOL', tool: 'draw-bed' });
      result.current.dispatch({ type: 'ADD_DRAFT_POINT', point: { x: 2, y: 2 } });
      result.current.dispatch({ type: 'SET_ACTIVE_TAB', tab: 'planting' });
    });
    expect(result.current.state.selectedBedId).toBeNull();
    expect(result.current.state.draftPoints).toEqual([]);
    expect(result.current.state.canvasTool).toBe('select');

    act(() => {
      result.current.dispatch({ type: 'SET_ACTIVE_TAB', tab: 'sun-beds' });
      result.current.dispatch({ type: 'SELECT_BED', bedId: createdId! });
      result.current.dispatch({ type: 'DELETE_BED', bedId: createdId! });
    });
    expect(result.current.state.selectedBedId).toBeNull();
    expect(result.current.activeScenario.gardenBeds.some((b) => b.id === createdId)).toBe(false);
  });

  it('manages Plant Placements, Custom Plant Species, and Clearance Settings with persistence', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const { result, unmount } = renderHook(() => useProjectState({ storage, persistDebounceMs: 10 }));
    await waitFor(() => expect(result.current.isHydrated).toBe(true));

    const firstBed = result.current.activeScenario.gardenBeds[0]!;
    const secondBed = result.current.activeScenario.gardenBeds[1]!;

    // Add custom PlantSpecies
    act(() => {
      result.current.dispatch({
        type: 'ADD_CUSTOM_SPECIES',
        species: {
          id: 'custom-pawpaw',
          code: 'PAW',
          commonName: 'Native Pawpaw',
          botanicalName: 'Asimina triloba',
          stratum: 'Tree',
          foliage: 'Deciduous',
          matureWidthFt: 18,
          yearOneWidthFt: 4,
          matureHeightFt: 24,
          sunMinHours: 3,
          sunMaxHours: 7,
          zoneMin: 5,
          zoneMax: 9,
          moisture: ['Medium', 'Wet'],
          bloomSeason: 'Spring',
          bloomColor: '#6E2B3E',
          foliageColor: '#487A40',
          isCustom: true,
          notes: 'Custom understory tree.',
        },
      });
    });

    expect(result.current.state.customSpecies).toHaveLength(1);

    // Add, move, update, duplicate, and delete PlantPlacement
    const createdPlacementId = 'test-placement-1';
    act(() => {
      result.current.dispatch({
        type: 'ADD_PLANT_PLACEMENT',
        placement: {
          id: createdPlacementId,
          bedId: firstBed.id,
          speciesId: 'coneflower',
          x: 48,
          y: 72,
        },
      });
    });

    expect(result.current.state.selectedPlacementId).toBe(createdPlacementId);
    expect(
      result.current.activeScenario.plantPlacements.some((p) => p.id === createdPlacementId),
    ).toBe(true);

    // Move inside secondBed -> updates bedId automatically; move outside all beds -> clears bedId to ''
    act(() => {
      result.current.dispatch({
        type: 'MOVE_PLANT_PLACEMENT',
        placementId: createdPlacementId,
        point: { x: 14, y: 80 },
      });
    });
    expect(
      result.current.activeScenario.plantPlacements.find((p) => p.id === createdPlacementId)?.bedId,
    ).toBe(secondBed.id);

    act(() => {
      result.current.dispatch({
        type: 'MOVE_PLANT_PLACEMENT',
        placementId: createdPlacementId,
        point: { x: 40, y: 100 },
      });
    });
    expect(
      result.current.activeScenario.plantPlacements.find((p) => p.id === createdPlacementId)?.bedId,
    ).toBe('');

    // Update SpacingMode & Duplicate
    const dupId = 'test-placement-dup';
    act(() => {
      result.current.dispatch({
        type: 'UPDATE_PLANT_PLACEMENT',
        placementId: createdPlacementId,
        patch: { spacingMode: 'Strict' },
      });
      result.current.dispatch({
        type: 'DUPLICATE_PLANT_PLACEMENT',
        sourcePlacementId: createdPlacementId,
        newId: dupId,
      });
    });

    expect(result.current.state.selectedPlacementId).toBe(dupId);

    // Update ClearanceSettings
    act(() => {
      result.current.dispatch({
        type: 'SET_CLEARANCE_SETTINGS',
        settings: {
          foundationBufferFt: 2.0,
          hardscapeBufferFt: 0.5,
          lotLineBufferFt: 1.0,
        },
      });
    });

    await waitFor(async () => {
      const saved = await storage.loadProject();
      expect(saved?.customSpecies).toHaveLength(1);
      expect(saved?.settings.clearanceSettings?.foundationBufferFt).toBe(2.0);
    });

    // Delete duplicate and verify persistence hydration on remount
    act(() => {
      result.current.dispatch({ type: 'DELETE_PLANT_PLACEMENT', placementId: dupId });
    });
    expect(
      result.current.activeScenario.plantPlacements.some((p) => p.id === dupId),
    ).toBe(false);

    unmount();

    const remount = renderHook(() => useProjectState({ storage, persistDebounceMs: 10 }));
    await waitFor(() => expect(remount.result.current.isHydrated).toBe(true));
    expect(remount.result.current.state.customSpecies).toHaveLength(1);
    expect(remount.result.current.state.clearanceSettings).toEqual({
      foundationBufferFt: 2.0,
      hardscapeBufferFt: 0.5,
      lotLineBufferFt: 1.0,
    });
  });

  it('mutates SiteBase calibration, compass North (updating EXIF photo pins), location/USDA zone, lot corners, Obstacles, and Existing Features with vertex invariants', () => {
    let state = createInitialProjectState();
    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'site-review' });

    // 1. Site metadata & USDA zone
    state = projectReducer(state, {
      type: 'UPDATE_SITE_META',
      patch: {
        propertyName: '108 Oak Ridge',
        address: '108 Oak Ridge Rd, Durham, NC',
        latitude: 36.0,
        longitude: -78.9,
        usdaZone: 7,
        usdaSubzone: 'b',
      },
    });
    expect(state.site.propertyName).toBe('108 Oak Ridge');
    expect(state.site.usdaZone).toBe(7);
    expect(state.site.usdaSubzone).toBe('b');

    // 2. Compass North rotation rotates EXIF-detected photo pins while keeping manual pins fixed on screen
    const exifPhoto: SitePhoto = {
      id: 'photo-exif',
      title: 'North Facing',
      position: { x: 20, y: 20 },
      headingDeg: 18,
      exifHeadingDeg: 0,
      fovDeg: 55,
      exifDetected: true,
      capturedNote: '',
      extractedInsights: [],
    };
    const manualPhoto: SitePhoto = {
      id: 'photo-manual',
      title: 'Manual Facing',
      position: { x: 30, y: 30 },
      headingDeg: 90,
      fovDeg: 55,
      exifDetected: false,
      capturedNote: '',
      extractedInsights: [],
    };
    state = projectReducer(state, { type: 'ADD_SITE_PHOTOS', photos: [exifPhoto, manualPhoto] });
    state = projectReducer(state, { type: 'SET_NORTH_ANGLE', northAngleDeg: 45 });
    expect(state.site.northAngleDeg).toBe(45);
    expect(state.site.sitePhotos.find((p) => p.id === 'photo-exif')?.headingDeg).toBe(45);
    expect(state.site.sitePhotos.find((p) => p.id === 'photo-manual')?.headingDeg).toBe(90);

    // 3. Scale calibration ruler + Apply Scale rescales SiteBase coordinates
    state = projectReducer(state, {
      type: 'MOVE_CALIBRATION_POINT',
      which: 'p1',
      point: { x: 0, y: 0 },
    });
    state = projectReducer(state, {
      type: 'MOVE_CALIBRATION_POINT',
      which: 'p2',
      point: { x: 40, y: 0 },
    });
    state = projectReducer(state, { type: 'SET_KNOWN_DISTANCE', knownDistanceFt: 80 });
    expect(state.site.calibration.knownDistanceFt).toBe(80);
    const prevLotWidth = state.site.lotWidthFt;
    state = projectReducer(state, { type: 'APPLY_SCALE_CALIBRATION' });
    expect(state.site.lotWidthFt).toBeCloseTo(prevLotWidth * 2, 5);
    expect(state.site.calibration.p2.x).toBeCloseTo(80, 5);

    // 4. Lot boundary corner dragging
    state = projectReducer(state, {
      type: 'MOVE_LOT_VERTEX',
      index: 1,
      point: { x: 155, y: 8 },
    });
    expect(state.site.lotBoundary[1]).toEqual({ x: 155, y: 8 });

    // 5. Obstacle polygon vertex editing (move, insert, delete with >= 3 floor) & draft creation
    state = projectReducer(state, { type: 'SET_CANVAS_TOOL', tool: 'draw-obstacle' });
    state = projectReducer(state, { type: 'ADD_DRAFT_POINT', point: { x: 10, y: 10 } });
    state = projectReducer(state, { type: 'ADD_DRAFT_POINT', point: { x: 20, y: 10 } });
    state = projectReducer(state, { type: 'ADD_DRAFT_POINT', point: { x: 20, y: 20 } });
    state = projectReducer(state, { type: 'FINISH_DRAFT' });

    expect(state.canvasTool).toBe('select');
    const createdObs = state.site.obstacles[state.site.obstacles.length - 1] as Obstacle;
    expect(createdObs.points).toHaveLength(3);
    expect(state.selectedSiteItem).toEqual({ kind: 'obstacle', id: createdObs.id });

    // Refuses deleting below 3 vertices
    state = projectReducer(state, {
      type: 'DELETE_OBSTACLE_VERTEX',
      obstacleId: createdObs.id,
      index: 0,
    });
    expect(state.site.obstacles.find((o) => o.id === createdObs.id)?.points).toHaveLength(3);

    // Insert vertex -> move -> delete back to 3
    state = projectReducer(state, {
      type: 'INSERT_OBSTACLE_VERTEX',
      obstacleId: createdObs.id,
      afterIndex: 0,
      point: { x: 15, y: 10 },
    });
    expect(state.site.obstacles.find((o) => o.id === createdObs.id)?.points).toHaveLength(4);

    state = projectReducer(state, {
      type: 'MOVE_OBSTACLE_VERTEX',
      obstacleId: createdObs.id,
      index: 1,
      point: { x: 16, y: 12 },
    });
    expect(state.site.obstacles.find((o) => o.id === createdObs.id)?.points[1]).toEqual({
      x: 16,
      y: 12,
    });

    state = projectReducer(state, {
      type: 'DELETE_OBSTACLE_VERTEX',
      obstacleId: createdObs.id,
      index: 1,
    });
    expect(state.site.obstacles.find((o) => o.id === createdObs.id)?.points).toHaveLength(3);

    state = projectReducer(state, {
      type: 'UPDATE_OBSTACLE',
      obstacleId: createdObs.id,
      patch: { color: '#545E5A', heightFt: 14, castsShadow: true },
    });
    expect(state.site.obstacles.find((o) => o.id === createdObs.id)?.color).toBe('#545E5A');

    // Delete obstacle clears selection
    state = projectReducer(state, { type: 'DELETE_OBSTACLE', obstacleId: createdObs.id });
    expect(state.site.obstacles.some((o) => o.id === createdObs.id)).toBe(false);
    expect(state.selectedSiteItem).toBeNull();

    // 6. ExistingFeature add, update, delete across scenarios
    state = projectReducer(state, {
      type: 'ADD_EXISTING_FEATURE',
      feature: {
        id: 'ex-new-oak',
        name: 'Volunteer Oak',
        kind: 'tree',
        stratum: 'Tree',
        center: { x: 40, y: 40 },
        canopyRadiusFt: 8,
        trunkRadiusFt: 0.8,
        heightFt: 22,
        transmission: 'Dappled',
        notes: 'Added in Site Review',
      },
    });
    expect(state.site.existingFeatures.some((f) => f.id === 'ex-new-oak')).toBe(true);
    expect(state.scenarios.every((sc) => sc.featureStatuses['ex-new-oak'] === 'Keep')).toBe(true);
    expect(state.selectedSiteItem).toEqual({ kind: 'existing', id: 'ex-new-oak' });

    state = projectReducer(state, {
      type: 'UPDATE_EXISTING_FEATURE',
      featureId: 'ex-new-oak',
      patch: { center: { x: 44, y: 42 }, transmission: 'Full Shade', color: '#376148' },
    });
    const updatedFeat = state.site.existingFeatures.find((f) => f.id === 'ex-new-oak')!;
    expect(updatedFeat.center).toEqual({ x: 44, y: 42 });
    expect(updatedFeat.transmission).toBe('Full Shade');
    expect(updatedFeat.color).toBe('#376148');

    // Leaving Site Review clears selectedSiteItem
    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'sun-beds' });
    expect(state.selectedSiteItem).toBeNull();

    state = projectReducer(state, { type: 'DELETE_EXISTING_FEATURE', featureId: 'ex-new-oak' });
    expect(state.site.existingFeatures.some((f) => f.id === 'ex-new-oak')).toBe(false);
    expect(state.scenarios.every((sc) => sc.featureStatuses['ex-new-oak'] === undefined)).toBe(true);
  });

  it('applies vision extraction to SiteBase while preserving Property Survey, Site Photos, and syncing scenario featureStatuses', () => {
    let state = createInitialProjectState();
    state = projectReducer(state, {
      type: 'SET_PROPERTY_SURVEY',
      survey: {
        assetId: 'survey-img-1',
        fileName: 'plat.png',
        mimeType: 'image/png',
        sourceType: 'image',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 1200,
        heightPx: 1600,
        opacity: 0.7,
        visible: true,
      },
    });

    state = projectReducer(state, {
      type: 'APPLY_VISION_EXTRACTION',
      extraction: {
        propertyName: '900 Pine Hollow',
        address: '900 Pine Hollow Rd, Apex, NC',
        latitude: 35.73,
        longitude: -78.85,
        lotWidthFt: 90,
        lotHeightFt: 120,
        northAngleDeg: 12,
        calibration: {
          p1: { x: 5, y: 110 },
          p2: { x: 85, y: 110 },
          knownDistanceFt: 80,
        },
        lotBoundary: [
          { x: 5, y: 5 },
          { x: 85, y: 5 },
          { x: 85, y: 115 },
          { x: 5, y: 115 },
        ],
        obstacles: [
          {
            name: 'Extracted Residence',
            kind: 'house',
            points: [
              { x: 20, y: 35 },
              { x: 60, y: 35 },
              { x: 60, y: 70 },
              { x: 20, y: 70 },
            ],
            heightFt: 22,
          },
        ],
        existingFeatures: [
          {
            id: 'ext-oak-1',
            name: 'White Oak',
            kind: 'tree',
            stratum: 'Tree',
            center: { x: 14, y: 90 },
            canopyRadiusFt: 15,
            trunkRadiusFt: 1.5,
            heightFt: 38,
            transmission: 'Dappled',
            sourcePhotoId: 'photo-1',
          },
        ],
        slopeZones: [
          {
            name: 'South Lawn Slope',
            points: [
              { x: 5, y: 75 },
              { x: 85, y: 75 },
              { x: 85, y: 115 },
              { x: 5, y: 115 },
            ],
            steepness: 'Gentle',
            drainage: 'Dry',
            flowAngleDeg: 180,
          },
        ],
      },
    });

    expect(state.site.propertyName).toBe('900 Pine Hollow');
    expect(state.site.northAngleDeg).toBe(12);
    expect(state.site.lotWidthFt).toBe(90);
    expect(state.site.propertySurvey?.assetId).toBe('survey-img-1');
    expect(state.site.sitePhotos.length).toBeGreaterThan(0);
    expect(state.site.obstacles).toHaveLength(1);
    expect(state.site.obstacles[0]!.castsShadow).toBe(true);
    expect(state.site.obstacles[0]!.isFoundation).toBe(true);
    expect(state.site.existingFeatures).toHaveLength(1);
    expect(state.site.slopeZones).toHaveLength(1);
    expect(state.site.slopeZones[0]!.drainage).toBe('Dry');
    expect(state.scenarios.every((sc) => sc.featureStatuses['ext-oak-1'] === 'Keep')).toBe(true);
    const linkedPhoto = state.site.sitePhotos.find((p) => p.id === 'photo-1');
    expect(linkedPhoto?.extractedInsights.some((s) => s.includes('White Oak'))).toBe(true);
  });

  it('clears bedId to empty string when dragging a placement outside all beds and preserves it on DELETE_BED', () => {
    let state = createInitialProjectState();
    const active = state.scenarios.find((s) => s.id === state.activeScenarioId)!;
    const targetBed = active.gardenBeds[0]!;
    const v0 = targetBed.vertices[0]!;

    state = projectReducer(state, {
      type: 'ADD_PLANT_PLACEMENT',
      placement: {
        id: 'pl-move-test',
        bedId: targetBed.id,
        speciesId: 'coneflower',
        x: v0.x,
        y: v0.y,
      },
    });
    state = projectReducer(state, {
      type: 'ADD_PLANT_PLACEMENT',
      placement: {
        id: 'pl-outside-test',
        bedId: '',
        speciesId: 'coneflower',
        x: 78,
        y: 108,
      },
    });

    // Drag outside all beds -> bedId becomes ''
    state = projectReducer(state, {
      type: 'MOVE_PLANT_PLACEMENT',
      placementId: 'pl-move-test',
      point: { x: 79, y: 109 },
    });
    const moved = state.scenarios
      .find((s) => s.id === state.activeScenarioId)!
      .plantPlacements.find((p) => p.id === 'pl-move-test')!;
    expect(moved.bedId).toBe('');

    // Deleting the bed does NOT delete outside-bed placements
    state = projectReducer(state, { type: 'DELETE_BED', bedId: targetBed.id });
    const remainingIds = state.scenarios
      .find((s) => s.id === state.activeScenarioId)!
      .plantPlacements.map((p) => p.id);
    expect(remainingIds).toContain('pl-move-test');
    expect(remainingIds).toContain('pl-outside-test');
  });

  it('resets sun-brush and tab-specific drawing tools to select when leaving their tab while keeping pan', () => {
    let state = createInitialProjectState();
    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'sun-beds' });
    state = projectReducer(state, { type: 'SET_CANVAS_TOOL', tool: 'sun-brush' });
    expect(state.canvasTool).toBe('sun-brush');

    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'planting' });
    expect(state.canvasTool).toBe('select');

    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'sun-beds' });
    state = projectReducer(state, { type: 'SET_CANVAS_TOOL', tool: 'draw-bed' });
    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'site-review' });
    expect(state.canvasTool).toBe('select');

    state = projectReducer(state, { type: 'SET_CANVAS_TOOL', tool: 'draw-obstacle' });
    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'sun-beds' });
    expect(state.canvasTool).toBe('select');

    state = projectReducer(state, { type: 'SET_CANVAS_TOOL', tool: 'pan' });
    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'planting' });
    expect(state.canvasTool).toBe('pan');
  });

  it('creates a blank Site Base with empty fixtures and round-trips through .gardenbeaver archive', async () => {
    let state = createInitialProjectState();
    state = projectReducer(state, { type: 'SET_UNITS', units: 'metric' });
    state = projectReducer(state, { type: 'TOGGLE_SNAP_TO_GRID' }); // false
    state = projectReducer(state, {
      type: 'ADD_CUSTOM_SPECIES',
      species: {
        id: 'custom-test',
        code: 'CST',
        commonName: 'Custom Test',
        botanicalName: 'Testus customus',
        stratum: 'Perennial',
        foliage: 'Deciduous',
        matureWidthFt: 2,
        yearOneWidthFt: 1,
        matureHeightFt: 2,
        sunMinHours: 4,
        sunMaxHours: 8,
        zoneMin: 5,
        zoneMax: 9,
        moisture: ['Medium'],
        bloomSeason: 'Summer',
        bloomColor: '#ffffff',
        foliageColor: '#3f7349',
        isCustom: true,
        notes: '',
      },
    });
    state = projectReducer(state, { type: 'SELECT_BED', bedId: INITIAL_SCENARIOS[0]!.gardenBeds[0]!.id });

    state = projectReducer(state, { type: 'CREATE_BLANK_SITE' });

    expect(state.site.propertyName).toBe('Untitled Site');
    expect(state.site.obstacles).toEqual([]);
    expect(state.site.existingFeatures).toEqual([]);
    expect(state.site.slopeZones).toEqual([]);
    expect(state.site.sitePhotos).toEqual([]);
    expect(state.site.propertySurvey).toBeUndefined();
    expect(state.site.lotBoundary.length).toBeGreaterThanOrEqual(3);
    expect(state.scenarios).toHaveLength(1);
    expect(state.scenarios[0]!.name).toBe('Primary Scenario');
    expect(state.scenarios[0]!.gardenBeds).toEqual([]);
    expect(state.scenarios[0]!.plantPlacements).toEqual([]);
    expect(state.scenarios[0]!.sunOverrides).toEqual([]);
    expect(state.activeScenarioId).toBe(state.scenarios[0]!.id);
    expect(state.customSpecies).toEqual([]);
    expect(state.activeTab).toBe('site-review');
    expect(state.siteReviewComplete).toBe(false);
    expect(state.selectedBedId).toBeNull();
    expect(state.selectedPlacementId).toBeNull();
    expect(state.selectedSiteItem).toBeNull();
    expect(state.draftPoints).toEqual([]);
    expect(state.units).toBe('metric');
    expect(state.snapToGrid).toBe(false);
    expect(state.gridStepFt).toBeCloseTo(1 / 0.3048, 6);

    const storage = createProjectStorage(createMemoryStorageAdapter());
    const bytes = await storage.exportArchiveBytes({
      site: state.site,
      scenarios: state.scenarios,
      activeScenarioId: state.activeScenarioId,
      customSpecies: state.customSpecies,
      settings: {
        units: state.units,
        activeTab: state.activeTab,
        siteReviewComplete: state.siteReviewComplete,
        snapToGrid: state.snapToGrid,
        gridStepFt: state.gridStepFt,
        clearanceSettings: state.clearanceSettings,
      },
    });
    const imported = await storage.importArchive(bytes);
    expect(imported.record.site.propertyName).toBe('Untitled Site');
    expect(imported.record.site.slopeZones).toEqual([]);
    expect(imported.record.scenarios).toHaveLength(1);
    await storage.clear();
  });

  it('draws, updates, reshapes vertices, and deletes Slope Zones in Site Review', () => {
    let state = createInitialProjectState();
    state = projectReducer(state, { type: 'SET_ACTIVE_TAB', tab: 'site-review' });
    state = projectReducer(state, { type: 'SET_CANVAS_TOOL', tool: 'draw-slope-zone' });
    expect(state.selectedSiteItem).toBeNull();

    state = projectReducer(state, { type: 'ADD_DRAFT_POINT', point: { x: 10, y: 10 } });
    state = projectReducer(state, { type: 'ADD_DRAFT_POINT', point: { x: 25, y: 10 } });
    state = projectReducer(state, { type: 'ADD_DRAFT_POINT', point: { x: 25, y: 25 } });
    state = projectReducer(state, { type: 'FINISH_DRAFT' });

    expect(state.canvasTool).toBe('select');
    expect(state.site.slopeZones).toHaveLength(INITIAL_SITE_BASE.slopeZones.length + 1);
    const added = state.site.slopeZones[state.site.slopeZones.length - 1]!;
    expect(added.name).toBe(`Slope Zone ${INITIAL_SITE_BASE.slopeZones.length + 1}`);
    expect(added.steepness).toBe('Gentle');
    expect(added.drainage).toBe('Average');
    expect(state.selectedSiteItem).toEqual({ kind: 'slope-zone', id: added.id });

    // Update properties
    state = projectReducer(state, {
      type: 'UPDATE_SLOPE_ZONE',
      zoneId: added.id,
      patch: { name: 'South Berm', steepness: 'Steep', drainage: 'Dry', flowAngleDeg: 135, notes: 'Sandy soil' },
    });
    const updated = state.site.slopeZones.find((z) => z.id === added.id)!;
    expect(updated.name).toBe('South Berm');
    expect(updated.steepness).toBe('Steep');
    expect(updated.drainage).toBe('Dry');
    expect(updated.flowAngleDeg).toBe(135);
    expect(updated.notes).toBe('Sandy soil');

    // Move, insert, and delete vertices (enforcing >= 3 vertices)
    state = projectReducer(state, {
      type: 'MOVE_SLOPE_ZONE_VERTEX',
      zoneId: added.id,
      index: 1,
      point: { x: 30, y: 12 },
    });
    expect(state.site.slopeZones.find((z) => z.id === added.id)!.points[1]).toEqual({ x: 30, y: 12 });

    state = projectReducer(state, {
      type: 'INSERT_SLOPE_ZONE_VERTEX',
      zoneId: added.id,
      afterIndex: 1,
      point: { x: 28, y: 18 },
    });
    expect(state.site.slopeZones.find((z) => z.id === added.id)!.points).toHaveLength(4);

    state = projectReducer(state, {
      type: 'DELETE_SLOPE_ZONE_VERTEX',
      zoneId: added.id,
      index: 2,
    });
    expect(state.site.slopeZones.find((z) => z.id === added.id)!.points).toHaveLength(3);

    // Minimum 3 vertices guard
    state = projectReducer(state, {
      type: 'DELETE_SLOPE_ZONE_VERTEX',
      zoneId: added.id,
      index: 0,
    });
    expect(state.site.slopeZones.find((z) => z.id === added.id)!.points).toHaveLength(3);

    // Delete Slope Zone clears selectedSiteItem
    state = projectReducer(state, { type: 'DELETE_SLOPE_ZONE', zoneId: added.id });
    expect(state.site.slopeZones.some((z) => z.id === added.id)).toBe(false);
    expect(state.selectedSiteItem).toBeNull();
  });

  it('batch deletes Site Photos, re-projects unmoved GPS photos on extraction/location change, and clears Site Base while preserving customSpecies', () => {
    let state = createInitialProjectState();

    const gpsAuto = {
      id: 'gps-auto',
      title: 'Auto GPS',
      position: { x: 4, y: 4 },
      headingDeg: 0,
      fovDeg: 56,
      exifDetected: true,
      capturedNote: '',
      extractedInsights: [],
      exifLatitude: 36.0,
      exifLongitude: -79.0,
      exifHeadingDeg: 0,
      manualPosition: false,
      exifClamped: true,
    };
    const gpsManual = {
      id: 'gps-manual',
      title: 'Manual Moved GPS',
      position: { x: 20, y: 25 },
      headingDeg: 0,
      fovDeg: 56,
      exifDetected: true,
      capturedNote: '',
      extractedInsights: [],
      exifLatitude: 36.0,
      exifLongitude: -79.0,
      manualPosition: true,
      exifClamped: false,
    };

    state = projectReducer(state, { type: 'ADD_SITE_PHOTOS', photos: [gpsAuto, gpsManual] });
    state = projectReducer(state, {
      type: 'APPLY_VISION_EXTRACTION',
      extraction: {
        latitude: 36.0,
        longitude: -79.0,
        lotWidthFt: 100,
        lotHeightFt: 120,
        northAngleDeg: 0,
      },
    });

    const updatedAuto = state.site.sitePhotos.find((p) => p.id === 'gps-auto')!;
    const updatedManual = state.site.sitePhotos.find((p) => p.id === 'gps-manual')!;
    expect(updatedAuto.position).toEqual({ x: 50, y: 60 });
    expect(updatedAuto.exifClamped).toBe(false);
    expect(updatedManual.position).toEqual({ x: 20, y: 25 });

    // Batch delete Site Photos
    state = projectReducer(state, {
      type: 'DELETE_SITE_PHOTOS',
      photoIds: ['gps-auto', 'gps-manual'],
    });
    expect(state.site.sitePhotos.some((p) => p.id === 'gps-auto')).toBe(false);
    expect(state.site.sitePhotos.some((p) => p.id === 'gps-manual')).toBe(false);

    // Clear Site Base resets site & scenarios but preserves customSpecies
    const customPlant = {
      id: 'custom-iris',
      code: 'IRI',
      commonName: 'Dwarf Crested Iris',
      botanicalName: 'Iris cristata',
      stratum: 'Groundcover' as const,
      foliage: 'Deciduous' as const,
      matureWidthFt: 1.5,
      yearOneWidthFt: 0.75,
      matureHeightFt: 0.5,
      sunMinHours: 2,
      sunMaxHours: 6,
      zoneMin: 4,
      zoneMax: 8,
      moisture: ['Medium' as const],
      bloomSeason: 'Spring',
      bloomColor: '#7B68EE',
      foliageColor: '#4E7D4A',
      isCustom: true,
      notes: '',
    };
    state = projectReducer(state, { type: 'ADD_CUSTOM_SPECIES', species: customPlant });
    state = projectReducer(state, { type: 'CLEAR_SITE_BASE' });
    expect(state.site.propertyName).toBe('Untitled Site');
    expect(state.site.obstacles).toHaveLength(0);
    expect(state.scenarios).toHaveLength(1);
    expect(state.scenarios[0]!.gardenBeds).toHaveLength(0);
    expect(state.customSpecies).toEqual([customPlant]);
    expect(state.activeTab).toBe('site-review');
  });

  it('seeds blank default coordinates from median EXIF Site Photos and applies additive photo analysis with locked lot boundary', () => {
    let state = createInitialProjectState();
    state = projectReducer(state, { type: 'CREATE_BLANK_SITE' });
    expect(state.site.latitude).toBe(39.83);
    expect(state.site.longitude).toBe(-98.58);

    // Adding EXIF GPS photos to a blank default site seeds median GPS & un-clamps pins
    state = projectReducer(state, {
      type: 'ADD_SITE_PHOTOS',
      photos: [
        {
          id: 'de-1',
          title: 'Front 1',
          position: { x: 76, y: 96 },
          headingDeg: 10,
          fovDeg: 56,
          exifDetected: true,
          capturedNote: '',
          extractedInsights: [],
          exifLatitude: 39.7592,
          exifLongitude: -75.5082,
          exifClamped: true,
        },
        {
          id: 'de-2',
          title: 'Front 2',
          position: { x: 76, y: 90 },
          headingDeg: 20,
          fovDeg: 56,
          exifDetected: true,
          capturedNote: '',
          extractedInsights: [],
          exifLatitude: 39.75925,
          exifLongitude: -75.50822,
          exifClamped: true,
        },
      ],
    });

    expect(state.site.latitude).toBeCloseTo(39.759225, 5);
    expect(state.site.longitude).toBeCloseTo(-75.50821, 5);
    expect(state.site.sitePhotos.every((p) => p.exifClamped === false)).toBe(true);

    // Establish extracted house obstacle and locked lotBoundary
    state = projectReducer(state, {
      type: 'APPLY_VISION_EXTRACTION',
      extraction: {
        lotWidthFt: 68,
        lotHeightFt: 158,
        lotBoundary: [
          { x: 4, y: 4 },
          { x: 64, y: 4 },
          { x: 64, y: 154 },
          { x: 4, y: 154 },
        ],
        obstacles: [
          {
            id: 'obs-house',
            name: 'Main House',
            kind: 'house',
            points: [
              { x: 15, y: 69 },
              { x: 56, y: 69 },
              { x: 56, y: 104 },
              { x: 15, y: 104 },
            ],
            heightFt: 20,
          },
          {
            id: 'obs-wall',
            name: 'Retaining Wall',
            kind: 'hardscape',
            points: [
              { x: 35, y: 36 },
              { x: 64, y: 36 },
              { x: 64, y: 38 },
              { x: 35, y: 38 },
            ],
            heightFt: 2,
            castsShadow: false,
          },
          {
            id: 'obs-patio',
            name: 'Paver Patio',
            kind: 'hardscape',
            points: [
              { x: 37, y: 67 },
              { x: 56, y: 67 },
              { x: 56, y: 77 },
              { x: 37, y: 77 },
            ],
            heightFt: 0,
          },
        ],
      },
    });

    expect(state.site.obstacles.find((o) => o.id === 'obs-wall')?.castsShadow).toBe(true);
    expect(state.site.obstacles.find((o) => o.id === 'obs-patio')?.castsShadow).toBe(false);

    const lockedLot = state.site.lotBoundary;
    state = projectReducer(state, {
      type: 'APPLY_SITE_PHOTO_ANALYSIS',
      analysis: {
        heightUpdates: [{ obstacleId: 'obs-house', heightFt: 26 }],
        newObstacles: [
          {
            name: 'East Fence',
            kind: 'fence',
            points: [
              { x: 62, y: 10 },
              { x: 63, y: 10 },
              { x: 63, y: 90 },
            ],
            heightFt: 6,
          },
        ],
        newExistingFeatures: [
          {
            id: 'feat-dogwood',
            name: 'Dogwood',
            kind: 'tree',
            stratum: 'Tree',
            center: { x: 20, y: 120 },
            canopyRadiusFt: 9,
            trunkRadiusFt: 0.7,
            heightFt: 18,
            transmission: 'Dappled',
            sourcePhotoId: 'de-1',
          },
        ],
        newSlopeZones: [],
      },
    });

    expect(state.site.lotBoundary).toEqual(lockedLot);
    expect(state.site.obstacles.find((o) => o.id === 'obs-house')?.heightFt).toBe(26);
    expect(state.site.obstacles.some((o) => o.name === 'East Fence')).toBe(true);
    expect(state.site.existingFeatures.some((f) => f.id === 'feat-dogwood')).toBe(true);
    expect(state.scenarios[0]!.featureStatuses['feat-dogwood']).toBe('Keep');
    expect(
      state.site.sitePhotos.find((p) => p.id === 'de-1')?.extractedInsights.some((s) => s.includes('Dogwood')),
    ).toBe(true);
  });

  it('returns the exact same state reference for no-op MOVE_* actions', () => {
    const initial = createInitialProjectState();
    const calPt = initial.site.calibration.p1;
    expect(
      projectReducer(initial, { type: 'MOVE_CALIBRATION_POINT', which: 'p1', point: { ...calPt } }),
    ).toBe(initial);

    const lotPt = initial.site.lotBoundary[0]!;
    expect(
      projectReducer(initial, { type: 'MOVE_LOT_VERTEX', index: 0, point: { ...lotPt } }),
    ).toBe(initial);

    const obs = initial.site.obstacles[0]!;
    expect(
      projectReducer(initial, {
        type: 'MOVE_OBSTACLE_VERTEX',
        obstacleId: obs.id,
        index: 0,
        point: { ...obs.points[0]! },
      }),
    ).toBe(initial);

    const zone = initial.site.slopeZones[0]!;
    expect(
      projectReducer(initial, {
        type: 'MOVE_SLOPE_ZONE_VERTEX',
        zoneId: zone.id,
        index: 0,
        point: { ...zone.points[0]! },
      }),
    ).toBe(initial);

    const scenario = initial.scenarios.find((s) => s.id === initial.activeScenarioId)!;
    const bed = scenario.gardenBeds[0]!;
    expect(
      projectReducer(initial, {
        type: 'MOVE_BED_VERTEX',
        bedId: bed.id,
        index: 0,
        point: { x: bed.vertices[0]!.x, y: bed.vertices[0]!.y },
      }),
    ).toBe(initial);

    const withCutout = projectReducer(
      projectReducer(
        projectReducer(
          projectReducer(
            projectReducer(
              projectReducer(
                projectReducer(initial, { type: 'SELECT_BED', bedId: bed.id }),
                { type: 'SET_CANVAS_TOOL', tool: 'draw-cutout' },
              ),
              { type: 'ADD_DRAFT_POINT', point: { x: 1, y: 1 } },
            ),
            { type: 'ADD_DRAFT_POINT', point: { x: 3, y: 1 } },
          ),
          { type: 'ADD_DRAFT_POINT', point: { x: 3, y: 3 } },
        ),
        { type: 'FINISH_DRAFT' },
      ),
      { type: 'SELECT_BED', bedId: bed.id },
    );
    expect(
      projectReducer(withCutout, {
        type: 'MOVE_BED_CUTOUT_VERTEX',
        bedId: bed.id,
        cutoutIndex: 0,
        vertexIndex: 0,
        point: { x: 1, y: 1 },
      }),
    ).toBe(withCutout);

    const placement = scenario.plantPlacements[0];
    if (placement) {
      expect(
        projectReducer(initial, {
          type: 'MOVE_PLANT_PLACEMENT',
          placementId: placement.id,
          point: { x: placement.x, y: placement.y },
        }),
      ).toBe(initial);
    }
  });

  it('pauses IndexedDB auto-save while persistPaused is true and avoids redundant saves on non-mutating release', async () => {
    const storage = createProjectStorage(createMemoryStorageAdapter());
    const saveSpy = vi.spyOn(storage, 'saveProject');

    try {
      const { result, rerender } = renderHook(
        ({ persistPaused }: { persistPaused: boolean }) =>
          useProjectState({ storage, persistDebounceMs: 10, persistPaused }),
        { initialProps: { persistPaused: false } },
      );
      await waitFor(() => expect(result.current.isHydrated).toBe(true));
      expect(saveSpy).not.toHaveBeenCalled();

      // Pause persistence (simulating start of drag) and mutate state
      rerender({ persistPaused: true });
      act(() => {
        result.current.dispatch({ type: 'TOGGLE_UNITS' });
      });

      await new Promise((r) => setTimeout(r, 40));
      expect(saveSpy).not.toHaveBeenCalled();

      // Release pause (drag ends) -> should now persist once
      rerender({ persistPaused: false });
      await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));

      // Re-pausing and releasing without state mutations (e.g. panning) should NOT trigger another save
      rerender({ persistPaused: true });
      rerender({ persistPaused: false });
      await new Promise((r) => setTimeout(r, 40));
      expect(saveSpy).toHaveBeenCalledTimes(1);
    } finally {
      saveSpy.mockRestore();
    }
  });
});
