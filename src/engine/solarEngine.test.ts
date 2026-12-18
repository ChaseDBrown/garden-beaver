import { describe, expect, it } from 'vitest';
import type { DesignScenario, SiteBase } from '../types/domain';
import {
  applySunOverrides,
  type BaseSolarInput,
  buildBaseSolarInputKey,
  buildSolarRays,
  classifySunBand,
  computeBaseSunMap,
  computeSunMap,
  evaluateCanopySunExposure,
  sampleSunHoursAt,
  sunHoursToRgba,
} from './solarEngine';

function createOpenTestSite(overrides: Partial<SiteBase> = {}): SiteBase {
  return {
    propertyName: 'Open Test Lot',
    address: '1 Test Way',
    latitude: 35.78,
    longitude: -78.64,
    usdaZone: 8,
    usdaSubzone: 'a',
    lotWidthFt: 20,
    lotHeightFt: 20,
    northAngleDeg: 0,
    calibration: {
      p1: { x: 0, y: 20 },
      p2: { x: 20, y: 20 },
      knownDistanceFt: 20,
    },
    lotBoundary: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
      { x: 0, y: 20 },
    ],
    obstacles: [],
    existingFeatures: [],
    slopeZones: [],
    sitePhotos: [],
    ...overrides,
  };
}

function createEmptyScenario(overrides: Partial<DesignScenario> = {}): DesignScenario {
  return {
    id: 'test-scenario',
    name: 'Test Scenario',
    description: '',
    featureStatuses: {},
    gardenBeds: [],
    plantPlacements: [],
    sunOverrides: [],
    ...overrides,
  };
}

describe('solarEngine', () => {
  it('computes seasonal solar rays and unobstructed daily sun hours across timeframes', () => {
    const solsticeRays = buildSolarRays(35.78, 0, 'june-solstice');
    const growingRays = buildSolarRays(35.78, 0, 'growing-season');
    const octoberRays = buildSolarRays(35.78, 0, 'october');

    expect(solsticeRays.length).toBeGreaterThan(15);
    expect(octoberRays.length).toBeGreaterThan(10);
    expect(octoberRays.length).toBeLessThan(solsticeRays.length);
    expect(growingRays.length).toBeGreaterThan(solsticeRays.length);

    const openSite = createOpenTestSite();
    const scenario = createEmptyScenario();

    const solsticeGrid = computeSunMap(openSite, scenario, 'june-solstice');
    const growingGrid = computeSunMap(openSite, scenario, 'growing-season');
    const octoberGrid = computeSunMap(openSite, scenario, 'october');

    const centerSolstice = sampleSunHoursAt(solsticeGrid, { x: 10, y: 10 });
    const centerGrowing = sampleSunHoursAt(growingGrid, { x: 10, y: 10 });
    const centerOctober = sampleSunHoursAt(octoberGrid, { x: 10, y: 10 });

    expect(solsticeGrid.widthCells).toBe(20);
    expect(solsticeGrid.heightCells).toBe(20);
    expect(solsticeGrid.cellSizeFt).toBe(1);
    expect(centerSolstice).toBeGreaterThan(centerGrowing);
    expect(centerGrowing).toBeGreaterThan(centerOctober);
    expect(centerGrowing).toBeGreaterThan(9);
    expect(centerOctober).toBeGreaterThan(6);
  });

  it('casts extruded polygon shadows north of Obstacles and respects height, castsShadow, and northAngleDeg', () => {
    const houseSite = createOpenTestSite({
      lotWidthFt: 60,
      lotHeightFt: 60,
      northAngleDeg: 0,
      obstacles: [
        {
          id: 'house',
          name: 'Test House',
          kind: 'house',
          points: [
            { x: 20, y: 30 },
            { x: 40, y: 30 },
            { x: 40, y: 42 },
            { x: 20, y: 42 },
          ],
          heightFt: 24,
          castsShadow: true,
          isFoundation: true,
        },
        {
          id: 'patio',
          name: 'Test Patio',
          kind: 'hardscape',
          points: [
            { x: 25, y: 46 },
            { x: 35, y: 46 },
            { x: 35, y: 52 },
            { x: 25, y: 52 },
          ],
          heightFt: 0,
          castsShadow: false,
          isHardscape: true,
        },
      ],
    });
    const scenario = createEmptyScenario();

    const grid = computeSunMap(houseSite, scenario, 'growing-season');
    const insideHouse = sampleSunHoursAt(grid, { x: 30, y: 36 });
    const northShadeStrip = sampleSunHoursAt(grid, { x: 30, y: 27 });
    const farNorth = sampleSunHoursAt(grid, { x: 30, y: 12 });
    const southPatio = sampleSunHoursAt(grid, { x: 30, y: 49 });

    expect(insideHouse).toBe(0);
    expect(northShadeStrip).toBeLessThan(7);
    expect(southPatio).toBeGreaterThan(10);
    expect(farNorth).toBeGreaterThan(northShadeStrip);

    // In October (lower sun angle, south of E-W all day), north wall shade drops into Full Shade (<3h)
    const octoberGrid = computeSunMap(houseSite, scenario, 'october');
    expect(sampleSunHoursAt(octoberGrid, { x: 30, y: 27 })).toBeLessThan(3);

    // Taller obstacle casts a longer shadow northward
    const shorterSite = {
      ...houseSite,
      obstacles: [{ ...houseSite.obstacles[0]!, heightFt: 10 }],
    };
    const shorterGrid = computeSunMap(shorterSite, scenario, 'growing-season');
    expect(sampleSunHoursAt(shorterGrid, { x: 30, y: 24 })).toBeGreaterThan(
      sampleSunHoursAt(grid, { x: 30, y: 24 }),
    );

    // Rotating northAngleDeg = 90 makes North point right (+x), so shadows fall east (+x) instead of -y
    const rotatedSite = createOpenTestSite({
      ...houseSite,
      northAngleDeg: 90,
      obstacles: [houseSite.obstacles[0]!],
    });
    const rotatedGrid = computeSunMap(rotatedSite, scenario, 'growing-season');
    const rotatedNorthWall = sampleSunHoursAt(rotatedGrid, { x: 41, y: 36 });
    const rotatedSouthWall = sampleSunHoursAt(rotatedGrid, { x: 16, y: 36 });
    expect(rotatedNorthWall).toBeLessThan(8);
    expect(rotatedSouthWall).toBeGreaterThan(10);
    expect(rotatedNorthWall).toBeLessThan(rotatedSouthWall - 3);
  });

  it('models full-chord ray-cylinder canopies for Dappled vs Full Shade trees, shrubs, and Keep/Remove isolation', () => {
    const canopySite = createOpenTestSite({
      lotWidthFt: 70,
      lotHeightFt: 70,
      northAngleDeg: 0,
      existingFeatures: [
        {
          id: 'dappled-tree',
          name: 'Red Maple',
          kind: 'tree',
          stratum: 'Tree',
          center: { x: 16, y: 46 },
          canopyRadiusFt: 14,
          trunkRadiusFt: 1.2,
          heightFt: 22,
          transmission: 'Dappled',
          notes: '',
        },
        {
          id: 'opaque-tree',
          name: 'Leyland Cypress',
          kind: 'tree',
          stratum: 'Tree',
          center: { x: 48, y: 20 },
          canopyRadiusFt: 14,
          trunkRadiusFt: 1.2,
          heightFt: 22,
          transmission: 'Full Shade',
          notes: '',
        },
        {
          id: 'ground-shrub',
          name: 'Dense Holly',
          kind: 'shrub',
          stratum: 'Shrub',
          center: { x: 48, y: 54 },
          canopyRadiusFt: 4,
          trunkRadiusFt: 0.4,
          heightFt: 6,
          transmission: 'Full Shade',
          notes: '',
        },
      ],
    });

    const keepAllScenario = createEmptyScenario({
      featureStatuses: {
        'dappled-tree': 'Keep',
        'opaque-tree': 'Keep',
        'ground-shrub': 'Keep',
      },
    });
    const removeOpaqueScenario = createEmptyScenario({
      featureStatuses: {
        'dappled-tree': 'Keep',
        'opaque-tree': 'Remove',
        'ground-shrub': 'Keep',
      },
    });

    const keptGrid = computeSunMap(canopySite, keepAllScenario, 'growing-season');
    const removedGrid = computeSunMap(canopySite, removeOpaqueScenario, 'growing-season');

    const underDappled = sampleSunHoursAt(keptGrid, { x: 16, y: 46 });
    const underOpaque = sampleSunHoursAt(keptGrid, { x: 48, y: 20 });
    const underShrub = sampleSunHoursAt(keptGrid, { x: 48, y: 54 });
    const openSun = sampleSunHoursAt(keptGrid, { x: 16, y: 65 });

    // Direct under-canopy points receive substantial shade, with Dappled transmitting more than Full Shade
    expect(underDappled).toBeGreaterThan(underOpaque + 2);
    expect(underDappled).toBeGreaterThanOrEqual(4);
    expect(underDappled).toBeLessThan(openSun - 4);
    expect(underOpaque).toBeLessThan(4);
    // Ground-level shrub (trunkClearance = 0) blocks even low-angle rays down to ground level
    expect(underShrub).toBeLessThan(2.5);
    expect(underOpaque).toBeGreaterThan(underShrub + 1);

    // Trunk clearance lets low rays pass underneath an elevated tree canopy at the outer north edge
    const treeJustOutsideNorth = sampleSunHoursAt(keptGrid, { x: 48, y: 4 });
    expect(treeJustOutsideNorth).toBeGreaterThan(underOpaque + 2);

    // Removing opaque-tree in another scenario restores full sun there without mutating SiteBase or dappled-tree
    expect(sampleSunHoursAt(removedGrid, { x: 48, y: 20 })).toBeGreaterThan(10);
    expect(sampleSunHoursAt(removedGrid, { x: 16, y: 46 })).toBeCloseTo(underDappled, 4);
    expect(canopySite.existingFeatures).toHaveLength(3);
  });

  it('applies Manual Sun Override Brush strokes with a soft radial blend over computed hours', () => {
    const openSite = createOpenTestSite({ lotWidthFt: 30, lotHeightFt: 30 });
    const baseGrid = computeSunMap(openSite, createEmptyScenario(), 'growing-season');
    const baseHours = sampleSunHoursAt(baseGrid, { x: 15, y: 15 });

    const brushedScenario = createEmptyScenario({
      sunOverrides: [
        { id: 'stroke-1', x: 15.5, y: 15.5, radiusFt: 6, hours: 2.0 },
      ],
    });
    const brushedGrid = computeSunMap(openSite, brushedScenario, 'growing-season');

    // Inside 0.65 * radiusFt (<= 3.9 ft): full target hours
    expect(sampleSunHoursAt(brushedGrid, { x: 15.5, y: 15.5 })).toBeCloseTo(2.0, 2);
    expect(sampleSunHoursAt(brushedGrid, { x: 18.5, y: 15.5 })).toBeCloseTo(2.0, 2);

    // Feather ring (0.65R < d < 1.0R, e.g. d = 5 ft): smoothly blended between target and base
    const featherVal = sampleSunHoursAt(brushedGrid, { x: 20.5, y: 15.5 });
    expect(featherVal).toBeGreaterThan(2.5);
    expect(featherVal).toBeLessThan(baseHours - 1.5);

    // Outside radiusFt: untouched computed hours
    expect(sampleSunHoursAt(brushedGrid, { x: 24.5, y: 15.5 })).toBeCloseTo(baseHours, 4);
    expect(brushedGrid.minHours).toBeCloseTo(2.0, 2);
  });

  it('classifies horticultural SunBands, evaluates Canopy Sun Exposure across mature footprint, and maps RGB colors', () => {
    expect(classifySunBand(0)).toBe('Full Shade');
    expect(classifySunBand(2.9)).toBe('Full Shade');
    expect(classifySunBand(3.0)).toBe('Part Shade');
    expect(classifySunBand(3.9)).toBe('Part Shade');
    expect(classifySunBand(4.0)).toBe('Part Sun');
    expect(classifySunBand(5.9)).toBe('Part Sun');
    expect(classifySunBand(6.0)).toBe('Full Sun');
    expect(classifySunBand(10.5)).toBe('Full Sun');

    // Construct a synthetic 20x20 grid with a sharp shade/sun edge at x = 10
    const hours = new Float32Array(20 * 20);
    for (let r = 0; r < 20; r++) {
      for (let c = 0; c < 20; c++) {
        hours[r * 20 + c] = c < 10 ? 2.0 : 8.0;
      }
    }
    const edgeGrid = {
      widthCells: 20,
      heightCells: 20,
      cellSizeFt: 1,
      hours,
      minHours: 2.0,
      maxHours: 8.0,
    };

    const straddlingExposure = evaluateCanopySunExposure(edgeGrid, { x: 10, y: 10 }, 8);
    expect(straddlingExposure.minHours).toBe(2.0);
    expect(straddlingExposure.maxHours).toBe(8.0);
    expect(straddlingExposure.isMixedSun).toBe(true);
    expect(straddlingExposure.bandsSpanned).toContain('Full Shade');
    expect(straddlingExposure.bandsSpanned).toContain('Full Sun');

    const uniformSunExposure = evaluateCanopySunExposure(edgeGrid, { x: 16, y: 10 }, 4);
    expect(uniformSunExposure.avgHours).toBe(8.0);
    expect(uniformSunExposure.primaryBand).toBe('Full Sun');
    expect(uniformSunExposure.isMixedSun).toBe(false);
    expect(uniformSunExposure.bandsSpanned).toEqual(['Full Sun']);

    // Color mapping distinguishes shade (cool blue) from sun (warm gold) in both modes
    const bandShade = sunHoursToRgba(1.5, 'bands');
    const bandSun = sunHoursToRgba(7.5, 'bands');
    expect(bandShade[2]).toBeGreaterThan(bandShade[0]); // blue > red in Full Shade
    expect(bandSun[0]).toBeGreaterThan(bandSun[2]); // red > blue in Full Sun

    const contLow = sunHoursToRgba(2.0, 'continuous');
    const contMid = sunHoursToRgba(4.5, 'continuous');
    const contHigh = sunHoursToRgba(9.0, 'continuous');
    expect(contLow[2]).toBeGreaterThan(contLow[0]);
    expect(contHigh[0]).toBeGreaterThan(contHigh[2]);
    expect(contMid).not.toEqual(contLow);
    expect(contMid).not.toEqual(contHigh);
  });

  it('applies scenario-scoped obstacleHeightOverrides and featureHeightOverrides without mutating SiteBase', () => {
    const site = createOpenTestSite({
      lotWidthFt: 60,
      lotHeightFt: 60,
      obstacles: [
        {
          id: 'wall-1',
          name: 'Test Wall',
          kind: 'house',
          points: [
            { x: 20, y: 30 },
            { x: 40, y: 30 },
            { x: 40, y: 35 },
            { x: 20, y: 35 },
          ],
          heightFt: 6,
          castsShadow: true,
        },
      ],
      existingFeatures: [
        {
          id: 'shrub-1',
          name: 'Tall Hedge',
          kind: 'shrub',
          stratum: 'Shrub',
          center: { x: 10, y: 35 },
          canopyRadiusFt: 3,
          trunkRadiusFt: 0.3,
          heightFt: 2,
          transmission: 'Full Shade',
          notes: '',
        },
      ],
    });

    const baseScenario = createEmptyScenario({
      featureStatuses: { 'shrub-1': 'Keep' },
    });
    const tallerScenario = createEmptyScenario({
      featureStatuses: { 'shrub-1': 'Keep' },
      obstacleHeightOverrides: { 'wall-1': 32 },
      featureHeightOverrides: { 'shrub-1': 18 },
    });

    const baseGrid = computeSunMap(site, baseScenario, 'october');
    const tallerGrid = computeSunMap(site, tallerScenario, 'october');

    // North of the wall (y=18) receives much deeper shade when overridden to 32 ft
    expect(sampleSunHoursAt(tallerGrid, { x: 30, y: 18 })).toBeLessThan(
      sampleSunHoursAt(baseGrid, { x: 30, y: 18 }) - 1,
    );
    // North of the shrub (y=24) receives more shade when overridden to 18 ft
    expect(sampleSunHoursAt(tallerGrid, { x: 10, y: 24 })).toBeLessThan(
      sampleSunHoursAt(baseGrid, { x: 10, y: 24 }) - 0.5,
    );
    // SiteBase remains untouched
    expect(site.obstacles[0]!.heightFt).toBe(6);
    expect(site.existingFeatures[0]!.heightFt).toBe(2);
  });

  it('buildBaseSolarInputKey ignores non-solar edits and reacts to shadow-casting changes', () => {
    const site = createOpenTestSite({
      lotWidthFt: 40,
      lotHeightFt: 40,
      obstacles: [
        {
          id: 'house',
          name: 'House',
          kind: 'house',
          points: [
            { x: 10, y: 15 },
            { x: 25, y: 15 },
            { x: 25, y: 25 },
            { x: 10, y: 25 },
          ],
          heightFt: 20,
          castsShadow: true,
        },
        {
          id: 'patio',
          name: 'Patio',
          kind: 'hardscape',
          points: [
            { x: 10, y: 25 },
            { x: 20, y: 25 },
            { x: 20, y: 32 },
            { x: 10, y: 32 },
          ],
          heightFt: 0,
          castsShadow: false,
        },
      ],
      existingFeatures: [
        {
          id: 'maple',
          name: 'Maple',
          kind: 'tree',
          stratum: 'Tree',
          center: { x: 30, y: 30 },
          canopyRadiusFt: 6,
          trunkRadiusFt: 0.6,
          heightFt: 22,
          transmission: 'Dappled',
          notes: '',
        },
        {
          id: 'cypress',
          name: 'Removed Cypress',
          kind: 'tree',
          stratum: 'Tree',
          center: { x: 6, y: 8 },
          canopyRadiusFt: 5,
          trunkRadiusFt: 0.5,
          heightFt: 18,
          transmission: 'Full Shade',
          notes: '',
        },
      ],
    });
    const scenario = createEmptyScenario({
      featureStatuses: { maple: 'Keep', cypress: 'Remove' },
    });

    const baseKey = buildBaseSolarInputKey(site, scenario, 'growing-season', 1);

    // Non-solar edits produce the exact same key
    const nonSolarSite: SiteBase = {
      ...site,
      lotBoundary: [
        { x: 1, y: 1 },
        { x: 39, y: 1 },
        { x: 39, y: 39 },
        { x: 1, y: 39 },
      ],
      slopeZones: [
        {
          id: 'sz-1',
          name: 'Front',
          points: [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
          ],
          steepness: 'Gentle',
          drainage: 'Average',
          flowAngleDeg: 180,
          notes: '',
        },
      ],
      obstacles: [
        {
          ...site.obstacles[0]!,
          name: 'Renamed House',
          color: '#123456',
          labelOffset: { x: 3, y: -2 },
        },
        {
          ...site.obstacles[1]!,
          points: site.obstacles[1]!.points.map((p) => ({ x: p.x + 2, y: p.y + 1 })),
        },
      ],
      existingFeatures: [
        site.existingFeatures[0]!,
        { ...site.existingFeatures[1]!, center: { x: 12, y: 12 } },
      ],
    };
    const nonSolarScenario = createEmptyScenario({
      featureStatuses: { maple: 'Keep', cypress: 'Remove' },
      gardenBeds: [
        {
          id: 'bed-1',
          name: 'Bed',
          vertices: [
            { x: 2, y: 2, smooth: true },
            { x: 8, y: 2, smooth: true },
            { x: 8, y: 8, smooth: true },
          ],
          cutouts: [],
          mulchType: 'Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        },
      ],
      plantPlacements: [{ id: 'pl-1', bedId: 'bed-1', speciesId: 'coneflower', x: 5, y: 5 }],
      sunOverrides: [{ id: 'ov-1', x: 5, y: 5, radiusFt: 4, hours: 3 }],
    });
    expect(buildBaseSolarInputKey(nonSolarSite, nonSolarScenario, 'growing-season', 1)).toBe(
      baseKey,
    );

    // Shadow-affecting edits invalidate the key
    const movedHouseSite: SiteBase = {
      ...site,
      obstacles: [
        {
          ...site.obstacles[0]!,
          points: site.obstacles[0]!.points.map((p) => ({ x: p.x + 1, y: p.y })),
        },
        site.obstacles[1]!,
      ],
    };
    expect(buildBaseSolarInputKey(movedHouseSite, scenario, 'growing-season', 1)).not.toBe(
      baseKey,
    );
    expect(
      buildBaseSolarInputKey(
        site,
        { ...scenario, obstacleHeightOverrides: { house: 28 } },
        'growing-season',
        1,
      ),
    ).not.toBe(baseKey);
    expect(
      buildBaseSolarInputKey(
        {
          ...site,
          existingFeatures: [
            { ...site.existingFeatures[0]!, center: { x: 31, y: 30 } },
            site.existingFeatures[1]!,
          ],
        },
        scenario,
        'growing-season',
        1,
      ),
    ).not.toBe(baseKey);
    expect(
      buildBaseSolarInputKey(
        { ...site, northAngleDeg: 45 },
        scenario,
        'growing-season',
        1,
      ),
    ).not.toBe(baseKey);
    expect(buildBaseSolarInputKey(site, scenario, 'october', 1)).not.toBe(baseKey);
  });

  it('applySunOverrides preserves base grid immutability and matches computeSunMap', () => {
    const site = createOpenTestSite({ lotWidthFt: 24, lotHeightFt: 24 });
    const scenario = createEmptyScenario({
      sunOverrides: [{ id: 'ov-1', x: 12, y: 12, radiusFt: 5, hours: 2 }],
    });

    const key = buildBaseSolarInputKey(site, scenario, 'growing-season', 1);
    const baseGrid = computeBaseSunMap(JSON.parse(key) as BaseSolarInput);
    const baseHoursSnapshot = new Float32Array(baseGrid.hours);

    // Empty overrides return exact reference
    expect(applySunOverrides(baseGrid, [])).toBe(baseGrid);

    const applied = applySunOverrides(baseGrid, scenario.sunOverrides);
    const full = computeSunMap(site, scenario, 'growing-season', 1);

    expect(applied).not.toBe(baseGrid);
    expect(baseGrid.hours).toEqual(baseHoursSnapshot);
    expect(applied.hours).toEqual(full.hours);
    expect(applied.minHours).toBe(full.minHours);
    expect(applied.maxHours).toBe(full.maxHours);
  });
});
