import { describe, expect, it } from 'vitest';
import { STARTER_PLANT_CATALOG } from '../data/plantCatalog';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type { PlantSpecies, SitePhoto } from '../types/domain';
import {
  countSpeciesPlacements,
  createInitialProjectState,
  reduceProjectState,
  selectActiveScenario,
  selectAllSpecies,
  selectExportableProjectData,
  selectSelectedBed,
  selectSelectedPlacement,
} from './projectModel';

describe('ProjectModel (pure in-process state & selectors)', () => {
  it('computes pure selectors for activeScenario, selectedBed, selectedPlacement, allSpecies, and exportable data', () => {
    let state = createInitialProjectState();

    const active = selectActiveScenario(state);
    expect(active.id).toBe(INITIAL_SCENARIOS[0]!.id);
    expect(selectSelectedBed(state)).toBeNull();
    expect(selectSelectedPlacement(state)).toBeNull();
    expect(selectAllSpecies(state)).toHaveLength(STARTER_PLANT_CATALOG.length);

    const firstBed = active.gardenBeds[0]!;
    state = reduceProjectState(state, { type: 'SELECT_BED', bedId: firstBed.id });
    expect(selectSelectedBed(state)?.id).toBe(firstBed.id);

    const firstPlacement = active.plantPlacements[0]!;
    state = reduceProjectState(state, { type: 'SELECT_PLACEMENT', placementId: firstPlacement.id });
    expect(selectSelectedPlacement(state)?.id).toBe(firstPlacement.id);

    const custom: PlantSpecies = {
      ...STARTER_PLANT_CATALOG[0]!,
      id: 'custom-sp-1',
      code: 'CSP',
      commonName: 'Custom Spicebush',
      isCustom: true,
    };
    state = reduceProjectState(state, { type: 'ADD_CUSTOM_SPECIES', species: custom });
    expect(selectAllSpecies(state)).toHaveLength(STARTER_PLANT_CATALOG.length + 1);
    expect(countSpeciesPlacements(state.scenarios, firstPlacement.speciesId)).toBeGreaterThan(0);

    const exported = selectExportableProjectData(state);
    expect(exported.site).toBe(state.site);
    expect(exported.activeScenarioId).toBe(active.id);
    expect(exported.customSpecies).toHaveLength(1);
    expect(exported.settings.units).toBe('imperial');
  });

  it('switches scenarios cleanly without mutating SiteBase and isolates scenario-level overrides', () => {
    let state = createInitialProjectState();
    const initialSite = state.site;
    const sc0 = INITIAL_SCENARIOS[0]!.id;
    const sc1 = INITIAL_SCENARIOS[1]!.id;

    state = reduceProjectState(state, { type: 'SELECT_BED', bedId: INITIAL_SCENARIOS[0]!.gardenBeds[0]!.id });
    state = reduceProjectState(state, {
      type: 'SET_FEATURE_STATUS',
      featureId: 'front-red-maple',
      status: 'Remove',
    });
    state = reduceProjectState(state, {
      type: 'SET_OBSTACLE_HEIGHT',
      obstacleId: 'house-main',
      heightFt: 32,
    });

    // Switch to second scenario: clears transient selection/drafts and preserves SiteBase
    state = reduceProjectState(state, { type: 'SELECT_SCENARIO', scenarioId: sc1 });
    expect(state.activeScenarioId).toBe(sc1);
    expect(state.selectedBedId).toBeNull();
    expect(state.selectedPlacementId).toBeNull();
    expect(state.draftPoints).toEqual([]);
    expect(state.site).toBe(initialSite);
    expect(selectActiveScenario(state).featureStatuses['front-red-maple']).toBe('Keep');
    expect(selectActiveScenario(state).obstacleHeightOverrides?.['house-main']).toBeUndefined();

    // Selecting unknown scenario is a no-op
    expect(reduceProjectState(state, { type: 'SELECT_SCENARIO', scenarioId: 'non-existent' })).toBe(
      state,
    );

    // Switch back to first scenario: overrides remain intact
    state = reduceProjectState(state, { type: 'SELECT_SCENARIO', scenarioId: sc0 });
    expect(selectActiveScenario(state).featureStatuses['front-red-maple']).toBe('Remove');
    expect(selectActiveScenario(state).obstacleHeightOverrides?.['house-main']).toBe(32);
  });

  it('applies APPLY_VISION_EXTRACTION to SiteBase, preserves survey/photos, and syncs scenario featureStatuses', () => {
    let state = createInitialProjectState();
    state = reduceProjectState(state, {
      type: 'SET_PROPERTY_SURVEY',
      survey: {
        assetId: 'survey-1',
        fileName: 'plat.png',
        mimeType: 'image/png',
        sourceType: 'image',
        pageCount: 1,
        selectedPage: 1,
        widthPx: 1000,
        heightPx: 1200,
        opacity: 0.7,
        visible: true,
      },
    });
    const photo: SitePhoto = {
      id: 'photo-ext-test',
      title: 'North Yard',
      fileName: 'north.jpg',
      position: { x: 20, y: 20 },
      headingDeg: 0,
      fovDeg: 65,
      exifDetected: false,
      capturedNote: '',
      extractedInsights: [],
    };
    state = reduceProjectState(state, { type: 'ADD_SITE_PHOTOS', photos: [photo] });
    state = reduceProjectState(state, {
      type: 'SELECT_SITE_ITEM',
      item: { kind: 'obstacle', id: 'house-main' },
    });

    state = reduceProjectState(state, {
      type: 'APPLY_VISION_EXTRACTION',
      extraction: {
        propertyName: '99 Cedar Lane',
        latitude: 44.98,
        longitude: -93.26,
        northAngleDeg: 375, // wraps to 15
        obstacles: [
          {
            id: 'obs-extracted',
            name: 'Main House',
            kind: 'house',
            points: [
              { x: 10, y: 10 },
              { x: 30, y: 10 },
              { x: 30, y: 30 },
              { x: 10, y: 30 },
            ],
            heightFt: 22,
          },
        ],
        existingFeatures: [
          {
            id: 'feat-extracted-oak',
            name: 'Bur Oak',
            kind: 'tree',
            stratum: 'Tree',
            center: { x: 50, y: 50 },
            canopyRadiusFt: 14,
            trunkRadiusFt: 1.5,
            heightFt: 45,
            transmission: 'Full Shade',
            sourcePhotoId: 'photo-ext-test',
          },
        ],
      },
    });

    expect(state.site.propertyName).toBe('99 Cedar Lane');
    expect(state.site.northAngleDeg).toBe(15);
    expect(state.site.usdaZone).toBe(5);
    expect(state.site.propertySurvey?.assetId).toBe('survey-1');
    expect(state.site.obstacles).toHaveLength(1);
    expect(state.site.obstacles[0]!.castsShadow).toBe(true);
    expect(state.site.obstacles[0]!.isFoundation).toBe(true);
    expect(
      state.site.sitePhotos.find((p) => p.id === 'photo-ext-test')?.extractedInsights,
    ).toEqual(['Bur Oak (Tree, ~28 ft spread, ~45 ft tall)']);
    expect(state.selectedSiteItem).toBeNull();
    for (const sc of state.scenarios) {
      expect(sc.featureStatuses['feat-extracted-oak']).toBe('Keep');
      expect(sc.featureStatuses['front-red-maple']).toBeUndefined();
    }
  });

  it('applies APPLY_SITE_PHOTO_ANALYSIS additively, filters duplicate house obstacles, and updates heights/insights', () => {
    let state = createInitialProjectState();
    const initialObsCount = state.site.obstacles.length;
    const initialFeatCount = state.site.existingFeatures.length;
    const photoId = INITIAL_SITE_BASE.sitePhotos[0]!.id;

    state = reduceProjectState(state, {
      type: 'APPLY_SITE_PHOTO_ANALYSIS',
      analysis: {
        heightUpdates: [{ obstacleId: 'house-main', heightFt: 28 }],
        newObstacles: [
          {
            id: 'ignored-house',
            name: 'Duplicate House',
            kind: 'house',
            points: [
              { x: 0, y: 0 },
              { x: 10, y: 0 },
              { x: 10, y: 10 },
            ],
            heightFt: 20,
          },
          {
            id: 'new-shed',
            name: 'Garden Shed',
            kind: 'fence',
            points: [
              { x: 60, y: 10 },
              { x: 68, y: 10 },
              { x: 68, y: 18 },
              { x: 60, y: 18 },
            ],
            heightFt: 9,
          },
        ],
        newExistingFeatures: [
          {
            id: 'photo-hydrangea',
            name: 'Oakleaf Hydrangea',
            kind: 'shrub',
            stratum: 'Shrub',
            center: { x: 25, y: 40 },
            canopyRadiusFt: 3,
            trunkRadiusFt: 0.4,
            heightFt: 6,
            transmission: 'Dappled',
            sourcePhotoId: photoId,
          },
        ],
        newSlopeZones: [
          {
            id: 'photo-slope-1',
            name: 'Back Swale',
            points: [
              { x: 10, y: 10 },
              { x: 30, y: 10 },
              { x: 30, y: 20 },
            ],
            steepness: 'Gentle',
            drainage: 'Wet',
            flowAngleDeg: 180,
          },
        ],
      },
    });

    expect(state.site.obstacles.find((o) => o.id === 'house-main')?.heightFt).toBe(28);
    expect(state.site.obstacles).toHaveLength(initialObsCount + 1);
    expect(state.site.obstacles.some((o) => o.id === 'ignored-house')).toBe(false);
    expect(state.site.existingFeatures).toHaveLength(initialFeatCount + 1);
    expect(state.site.slopeZones.some((z) => z.id === 'photo-slope-1')).toBe(true);
    expect(
      state.site.sitePhotos.find((p) => p.id === photoId)?.extractedInsights.some((s) =>
        s.includes('Oakleaf Hydrangea'),
      ),
    ).toBe(true);
    for (const sc of state.scenarios) {
      expect(sc.featureStatuses['photo-hydrangea']).toBe('Keep');
    }
  });

  it('enforces GardenBed vertex/cutout invariants, unassigned placement bedId "", and ClearanceSettings', () => {
    let state = createInitialProjectState();
    const active = selectActiveScenario(state);
    const bed = active.gardenBeds[0]!;

    // Guard against deleting below 3 vertices
    const minimalBedState = {
      ...state,
      scenarios: state.scenarios.map((sc) =>
        sc.id === active.id
          ? {
              ...sc,
              gardenBeds: [
                {
                  ...bed,
                  vertices: bed.vertices.slice(0, 3),
                },
              ],
            }
          : sc,
      ),
    };
    const afterBlockedDelete = reduceProjectState(minimalBedState, {
      type: 'DELETE_BED_VERTEX',
      bedId: bed.id,
      index: 0,
    });
    expect(selectActiveScenario(afterBlockedDelete).gardenBeds[0]!.vertices).toHaveLength(3);

    // Move placement outside all beds -> bedId becomes '' and survives DELETE_BED
    state = reduceProjectState(state, {
      type: 'ADD_PLANT_PLACEMENT',
      placement: {
        id: 'outside-plant',
        bedId: bed.id,
        speciesId: 'coneflower',
        x: 20,
        y: 70,
      },
    });
    state = reduceProjectState(state, {
      type: 'MOVE_PLANT_PLACEMENT',
      placementId: 'outside-plant',
      point: { x: 40, y: 100 },
    });
    expect(
      selectActiveScenario(state).plantPlacements.find((p) => p.id === 'outside-plant')?.bedId,
    ).toBe('');

    state = reduceProjectState(state, { type: 'DELETE_BED', bedId: bed.id });
    expect(
      selectActiveScenario(state).plantPlacements.some((p) => p.id === 'outside-plant'),
    ).toBe(true);

    // Clearance settings update
    state = reduceProjectState(state, {
      type: 'SET_CLEARANCE_SETTINGS',
      settings: {
        foundationBufferFt: 2.5,
        hardscapeBufferFt: 1.0,
        lotLineBufferFt: 1.5,
      },
    });
    expect(state.clearanceSettings).toEqual({
      foundationBufferFt: 2.5,
      hardscapeBufferFt: 1.0,
      lotLineBufferFt: 1.5,
    });
  });

  it('clamps SET_GRID_STEP, maps gridStepFt presets on TOGGLE_UNITS, and defaults missing gridStepFt on HYDRATE_PROJECT', () => {
    let state = createInitialProjectState();
    expect(state.gridStepFt).toBe(2);

    // Clamps imperial gridStepFt to [0.25, 50]
    state = reduceProjectState(state, { type: 'SET_GRID_STEP', gridStepFt: 0.05 });
    expect(state.gridStepFt).toBe(0.25);
    state = reduceProjectState(state, { type: 'SET_GRID_STEP', gridStepFt: 100 });
    expect(state.gridStepFt).toBe(50);
    state = reduceProjectState(state, { type: 'SET_GRID_STEP', gridStepFt: 5 });
    expect(state.gridStepFt).toBe(5);

    // Toggling imperial -> metric maps 5 ft -> 2 m (in ft)
    state = reduceProjectState(state, { type: 'TOGGLE_UNITS' });
    expect(state.units).toBe('metric');
    expect(state.gridStepFt).toBeCloseTo(2 / 0.3048, 6);

    // Clamps metric gridStepFt to [0.1 m, 20 m] in ft
    state = reduceProjectState(state, { type: 'SET_GRID_STEP', gridStepFt: 0.01 });
    expect(state.gridStepFt).toBeCloseTo(0.1 / 0.3048, 6);
    state = reduceProjectState(state, { type: 'SET_GRID_STEP', gridStepFt: 1000 });
    expect(state.gridStepFt).toBeCloseTo(20 / 0.3048, 6);

    // Toggling metric -> imperial maps 0.5 m -> 1 ft, 1 m -> 2 ft, 5 m -> 10 ft
    state = reduceProjectState(state, { type: 'SET_GRID_STEP', gridStepFt: 0.5 / 0.3048 });
    state = reduceProjectState(state, { type: 'TOGGLE_UNITS' });
    expect(state.units).toBe('imperial');
    expect(state.gridStepFt).toBe(1);

    // HYDRATE_PROJECT defaults missing gridStepFt by unit system
    state = reduceProjectState(state, {
      type: 'HYDRATE_PROJECT',
      record: {
        id: 'active-project',
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        site: INITIAL_SITE_BASE,
        scenarios: INITIAL_SCENARIOS,
        activeScenarioId: INITIAL_SCENARIOS[0]!.id,
        settings: {
          units: 'metric',
          activeTab: 'sun-beds',
          siteReviewComplete: true,
          snapToGrid: true,
        } as unknown as import('../services/persistence').PersistedProjectSettings,
      },
    });
    expect(state.gridStepFt).toBeCloseTo(1 / 0.3048, 6);
  });

  it('manages measurement rulers, syncs linked placement moves, remaps on duplicate, and cleans dangling links on delete', () => {
    let state = createInitialProjectState();
    const active = selectActiveScenario(state);
    const bedId = active.gardenBeds[0]!.id;
    const customSpecies: PlantSpecies = {
      ...STARTER_PLANT_CATALOG[0]!,
      id: 'custom-ruler-sp',
      code: 'CRS',
      commonName: 'Ruler Test Species',
      isCustom: true,
    };

    state = reduceProjectState(state, { type: 'ADD_CUSTOM_SPECIES', species: customSpecies });
    state = reduceProjectState(state, {
      type: 'ADD_PLANT_PLACEMENT',
      placement: { id: 'rp-1', bedId, speciesId: customSpecies.id, x: 10, y: 12 },
    });
    state = reduceProjectState(state, {
      type: 'ADD_PLANT_PLACEMENT',
      placement: { id: 'rp-2', bedId, speciesId: STARTER_PLANT_CATALOG[0]!.id, x: 18, y: 12 },
    });

    // ADD_RULER selects ruler and clears placement selection
    state = reduceProjectState(state, {
      type: 'ADD_RULER',
      ruler: {
        id: 'ruler-test-1',
        label: 'Path spacing',
        p1: { x: 10, y: 12 },
        p2: { x: 18, y: 12 },
        startPlacementId: 'rp-1',
        endPlacementId: 'rp-2',
      },
    });
    expect(state.selectedRulerId).toBe('ruler-test-1');
    expect(state.selectedPlacementId).toBeNull();
    expect(selectActiveScenario(state).rulers).toHaveLength(1);

    // MOVE_PLANT_PLACEMENT updates linked ruler endpoint
    state = reduceProjectState(state, {
      type: 'MOVE_PLANT_PLACEMENT',
      placementId: 'rp-1',
      point: { x: 11, y: 14 },
    });
    expect(selectActiveScenario(state).rulers?.[0]?.p1).toEqual({ x: 11, y: 14 });

    // DUPLICATE_SCENARIO clones rulers and remaps linked placement IDs
    const dupState = reduceProjectState(state, {
      type: 'DUPLICATE_SCENARIO',
      newName: 'Ruler Copy',
    });
    const dupScenario = selectActiveScenario(dupState);
    expect(dupScenario.rulers).toHaveLength(1);
    const dupRuler = dupScenario.rulers![0]!;
    expect(dupRuler.id).not.toBe('ruler-test-1');
    expect(dupRuler.startPlacementId).toBeDefined();
    expect(dupRuler.startPlacementId).not.toBe('rp-1');
    expect(dupScenario.plantPlacements.some((p) => p.id === dupRuler.startPlacementId)).toBe(true);

    // DELETE_PLANT_PLACEMENT clears dangling endPlacementId while preserving ruler coords
    state = reduceProjectState(state, { type: 'DELETE_PLANT_PLACEMENT', placementId: 'rp-2' });
    const afterDelPlant = selectActiveScenario(state).rulers![0]!;
    expect(afterDelPlant.endPlacementId).toBeUndefined();
    expect(afterDelPlant.p2).toEqual({ x: 18, y: 12 });
    expect(afterDelPlant.startPlacementId).toBe('rp-1');

    // DELETE_CUSTOM_SPECIES clears dangling startPlacementId
    state = reduceProjectState(state, {
      type: 'DELETE_CUSTOM_SPECIES',
      speciesId: customSpecies.id,
    });
    expect(selectActiveScenario(state).rulers![0]!.startPlacementId).toBeUndefined();

    // UPDATE_RULER & DELETE_RULER
    state = reduceProjectState(state, {
      type: 'UPDATE_RULER',
      rulerId: 'ruler-test-1',
      patch: { label: 'Updated label' },
    });
    expect(selectActiveScenario(state).rulers![0]!.label).toBe('Updated label');

    state = reduceProjectState(state, { type: 'DELETE_RULER', rulerId: 'ruler-test-1' });
    expect(selectActiveScenario(state).rulers).toHaveLength(0);
    expect(state.selectedRulerId).toBeNull();
  });
});
