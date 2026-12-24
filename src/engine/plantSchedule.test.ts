import { describe, expect, it } from 'vitest';
import { buildSpeciesMap } from '../data/plantCatalog';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import type { DesignScenario, ExistingFeature, GardenBed, SiteBase } from '../types/domain';
import { buildPlantSchedule, formatPlantScheduleCsv } from './plantSchedule';

function makeRectBed(id: string, name: string, w: number, h: number, depthInches: number): GardenBed {
  return {
    id,
    name,
    vertices: [
      { x: 0, y: 0, smooth: false },
      { x: w, y: 0, smooth: false },
      { x: w, y: h, smooth: false },
      { x: 0, y: h, smooth: false },
    ],
    cutouts: [],
    mulchType: 'Shredded Hardwood Bark',
    mulchDepthInches: depthInches,
    defaultSpacingMode: 'Natural Touch',
  };
}

describe('Plant Schedule Engine', () => {
  it('groups placed plants by Plant Species, sorts by Vertical Stratum then name, and excludes kept Existing Features', () => {
    const speciesMap = buildSpeciesMap();
    const keptTree: ExistingFeature = {
      id: 'existing-kept-oak',
      name: 'Existing White Oak',
      kind: 'tree',
      stratum: 'Tree',
      center: { x: 20, y: 20 },
      canopyRadiusFt: 14,
      trunkRadiusFt: 1.5,
      heightFt: 38,
      transmission: 'Dappled',
      notes: 'Keep on site',
    };
    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      existingFeatures: [keptTree],
    };
    const bedA = makeRectBed('bed-a', 'Front Walk Border', 10, 10, 3);
    const bedB = makeRectBed('bed-b', 'Side Shade Bed', 10, 10, 2);

    const scenario: DesignScenario = {
      id: 'sc-1',
      name: 'Test Scenario',
      description: '',
      featureStatuses: { 'existing-kept-oak': 'Keep' },
      gardenBeds: [bedA, bedB],
      sunOverrides: [],
      plantPlacements: [
        // 2x Purple Coneflower (Perennial) across bedA and bedB
        { id: 'p1', bedId: 'bed-a', speciesId: 'coneflower', x: 2, y: 2 },
        { id: 'p2', bedId: 'bed-b', speciesId: 'coneflower', x: 5, y: 5 },
        // 1x Eastern Redbud (Tree) in bedA
        { id: 'p3', bedId: 'bed-a', speciesId: 'eastern-redbud', x: 4, y: 4 },
        // 3x Pennsylvania Sedge (Groundcover) in bedA
        { id: 'p4', bedId: 'bed-a', speciesId: 'pennsylvania-sedge', x: 1, y: 1 },
        { id: 'p5', bedId: 'bed-a', speciesId: 'pennsylvania-sedge', x: 2, y: 1 },
        { id: 'p6', bedId: 'bed-a', speciesId: 'pennsylvania-sedge', x: 3, y: 1 },
        // 1x Oakleaf Hydrangea (Shrub) in bedB
        { id: 'p7', bedId: 'bed-b', speciesId: 'oakleaf-hydrangea', x: 6, y: 6 },
      ],
    };

    const schedule = buildPlantSchedule(site, scenario, speciesMap);

    // Total plants = 2 + 1 + 3 + 1 = 7 (kept Existing White Oak is NOT counted)
    expect(schedule.totalPlants).toBe(7);
    expect(schedule.keptExistingFeatures).toHaveLength(1);
    expect(schedule.keptExistingFeatures[0]?.id).toBe('existing-kept-oak');
    expect(schedule.removedExistingFeatures).toHaveLength(0);

    // Sorted by Vertical Stratum: Tree -> Shrub -> Perennial -> Groundcover
    expect(schedule.rows.map((r) => r.species.stratum)).toEqual([
      'Tree',
      'Shrub',
      'Perennial',
      'Groundcover',
    ]);

    const coneflowerRow = schedule.rows.find((r) => r.species.id === 'coneflower')!;
    expect(coneflowerRow.quantity).toBe(2);
    expect(coneflowerRow.bedNames).toEqual(['Front Walk Border', 'Side Shade Bed']);

    const sedgeRow = schedule.rows.find((r) => r.species.id === 'pennsylvania-sedge')!;
    expect(sedgeRow.quantity).toBe(3);
    expect(sedgeRow.bedNames).toEqual(['Front Walk Border']);
  });

  it('works cleanly on baseline INITIAL_SITE_BASE and INITIAL_SCENARIOS', () => {
    const speciesMap = buildSpeciesMap();
    const schedule = buildPlantSchedule(INITIAL_SITE_BASE, INITIAL_SCENARIOS[0]!, speciesMap);
    expect(schedule.totalPlants).toBe(INITIAL_SCENARIOS[0]!.plantPlacements.length);
    expect(schedule.rows.length).toBeGreaterThan(0);
    expect(schedule.keptExistingFeatures.length).toBe(INITIAL_SITE_BASE.existingFeatures.length);
  });

  it('sums per-bed bulk mulch using each bed mulchDepthInches (minus cutouts) and surfaces Remove features', () => {
    const speciesMap = buildSpeciesMap();
    const bed1: GardenBed = {
      ...makeRectBed('bed-1', 'Front Border', 10, 10, 3),
      cutouts: [
        [
          { x: 2, y: 2 },
          { x: 4, y: 2 },
          { x: 4, y: 7 },
          { x: 2, y: 7 },
        ], // 2x5 = 10 sq ft cutout -> net 90 sq ft * 3/12 = 22.5 cu ft
      ],
    };
    const bed2 = makeRectBed('bed-2', 'Back Berm', 12, 10, 4); // 120 sq ft * 4/12 = 40 cu ft

    const cypress: ExistingFeature = {
      id: 'existing-cypress',
      name: 'Overgrown Leyland Cypress',
      kind: 'tree',
      stratum: 'Tree',
      center: { x: 40, y: 40 },
      canopyRadiusFt: 8,
      trunkRadiusFt: 0.9,
      heightFt: 24,
      transmission: 'Full Shade',
      notes: 'Crowding fence',
    };
    const maple: ExistingFeature = {
      id: 'existing-maple',
      name: 'Mature Red Maple',
      kind: 'tree',
      stratum: 'Tree',
      center: { x: 18, y: 80 },
      canopyRadiusFt: 16,
      trunkRadiusFt: 1.5,
      heightFt: 40,
      transmission: 'Full Shade',
      notes: 'Keep',
    };

    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      existingFeatures: [cypress, maple],
    };

    const scenario: DesignScenario = {
      id: 'sc-mulch',
      name: 'Mulch & Removal Scenario',
      description: '',
      featureStatuses: {
        'existing-cypress': 'Remove',
        'existing-maple': 'Keep',
      },
      gardenBeds: [bed1, bed2],
      plantPlacements: [],
      sunOverrides: [],
    };

    const schedule = buildPlantSchedule(site, scenario, speciesMap);

    expect(schedule.totalBedAreaSqFt).toBeCloseTo(210, 5);
    expect(schedule.totalMulchCuFt).toBeCloseTo(62.5, 5);
    expect(schedule.totalMulchCuYd).toBeCloseTo(62.5 / 27, 5);
    expect(schedule.totalMulchCuM).toBeCloseTo(62.5 * 0.3048 ** 3, 5);
    expect(schedule.totalMulchBags2CuFt).toBe(32);
    expect(schedule.bedMulch).toHaveLength(2);
    expect(schedule.bedMulch[0]?.cuFt).toBeCloseTo(22.5, 5);
    expect(schedule.bedMulch[1]?.cuFt).toBeCloseTo(40, 5);

    expect(schedule.keptExistingFeatures.map((f) => f.id)).toEqual(['existing-maple']);
    expect(schedule.removedExistingFeatures.map((f) => f.id)).toEqual(['existing-cypress']);
  });

  it('exports RFC-4180 CSV with species rows, mulch totals, and removed Existing Features', () => {
    const speciesMap = buildSpeciesMap();
    const bed = makeRectBed('bed-quote', 'East, "Sunny" Bed', 10, 10, 3);
    const cypress: ExistingFeature = {
      id: 'existing-cypress',
      name: 'Overgrown Leyland Cypress',
      kind: 'tree',
      stratum: 'Tree',
      center: { x: 40, y: 40 },
      canopyRadiusFt: 8,
      trunkRadiusFt: 0.9,
      heightFt: 24,
      transmission: 'Full Shade',
      notes: '',
    };
    const site: SiteBase = {
      ...INITIAL_SITE_BASE,
      existingFeatures: [cypress],
    };
    const scenario: DesignScenario = {
      id: 'sc-csv',
      name: 'Spring Plan',
      description: '',
      featureStatuses: { 'existing-cypress': 'Remove' },
      gardenBeds: [bed],
      sunOverrides: [],
      plantPlacements: [
        { id: 'p1', bedId: 'bed-quote', speciesId: 'coneflower', x: 3, y: 3 },
        { id: 'p2', bedId: 'bed-quote', speciesId: 'coneflower', x: 6, y: 6 },
      ],
    };

    const schedule = buildPlantSchedule(site, scenario, speciesMap);
    const csv = formatPlantScheduleCsv(schedule, site, scenario, 'imperial');

    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe(
      'Code,Common Name,Botanical Name,Vertical Stratum,Quantity,Mature Spread,Spacing,Sun Hours,Garden Beds',
    );
    expect(lines[1]).toContain('ECH,Purple Coneflower,Echinacea purpurea,Perennial,2,');
    expect(lines[1]).toContain('4.2 ft o.c.');
    // Escapes embedded commas and double-quotes properly
    expect(lines[1]).toContain('"East, ""Sunny"" Bed"');
    expect(csv).toContain('Total Bulk Mulch');
    expect(csv).toContain('0.9 cu yd');
    expect(csv).toContain('13 bags (2 cu ft)');
    expect(csv).toContain('Remove Existing Feature,Overgrown Leyland Cypress');
  });

  it('attributes outside-bed placements (bedId === "") to Outside Bed instead of gardenBeds[0]', () => {
    const speciesMap = buildSpeciesMap();
    const bed = makeRectBed('bed-first', 'First Bed', 10, 10, 3);
    const scenario: DesignScenario = {
      id: 'sc-outside',
      name: 'Outside Test',
      description: '',
      featureStatuses: {},
      gardenBeds: [bed],
      sunOverrides: [],
      plantPlacements: [
        { id: 'p-out', bedId: '', speciesId: 'coneflower', x: 40, y: 40 },
      ],
    };

    const schedule = buildPlantSchedule(INITIAL_SITE_BASE, scenario, speciesMap);
    expect(schedule.rows).toHaveLength(1);
    expect(schedule.rows[0]?.bedNames).toEqual(['Outside Bed']);
  });
});
