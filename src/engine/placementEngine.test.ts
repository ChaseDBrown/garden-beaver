import { describe, expect, it } from 'vitest';
import type {
  ClearanceSettings,
  DesignScenario,
  PlantSpecies,
  SiteBase,
  SunMapGrid,
} from '../types/domain';
import {
  effectivePairClearance,
  evaluateScenarioPlacements,
  mapSlopeDrainageToMoisture,
  requiredCenterDistance,
  requiredClearanceDistances,
  strataCanCollide,
} from './placementEngine';

function makeUniformSunGrid(width: number, height: number, hoursValue: number): SunMapGrid {
  const hours = new Float32Array(width * height);
  hours.fill(hoursValue);
  return {
    widthCells: width,
    heightCells: height,
    cellSizeFt: 1,
    hours,
    minHours: hoursValue,
    maxHours: hoursValue,
  };
}

function makePaintedSunGrid(
  width: number,
  height: number,
  fn: (x: number, y: number) => number,
): SunMapGrid {
  const hours = new Float32Array(width * height);
  let minHours = Infinity;
  let maxHours = -Infinity;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const val = fn(col + 0.5, row + 0.5);
      hours[row * width + col] = val;
      if (val < minHours) minHours = val;
      if (val > maxHours) maxHours = val;
    }
  }
  return { widthCells: width, heightCells: height, cellSizeFt: 1, hours, minHours, maxHours };
}

const TEST_CATALOG: PlantSpecies[] = [
  {
    id: 'test-tree',
    code: 'TRE',
    commonName: 'Understory Dogwood',
    botanicalName: 'Cornus florida',
    stratum: 'Tree',
    foliage: 'Deciduous',
    matureWidthFt: 16,
    yearOneWidthFt: 4,
    matureHeightFt: 20,
    sunMinHours: 3,
    sunMaxHours: 7,
    zoneMin: 5,
    zoneMax: 9,
    moisture: ['Medium'],
    bloomSeason: 'Spring',
    bloomColor: '#FFFFFF',
    foliageColor: '#4A7C44',
    notes: 'Test tree.',
  },
  {
    id: 'test-shrub',
    code: 'SHB',
    commonName: 'Test Shrub',
    botanicalName: 'Ilex testus',
    stratum: 'Shrub',
    foliage: 'Evergreen',
    matureWidthFt: 4,
    yearOneWidthFt: 2,
    matureHeightFt: 4,
    sunMinHours: 4,
    sunMaxHours: 8,
    zoneMin: 5,
    zoneMax: 9,
    moisture: ['Medium'],
    bloomSeason: 'Spring',
    bloomColor: '#EEEEEE',
    foliageColor: '#2F5E39',
    notes: 'Test shrub.',
  },
  {
    id: 'test-perennial',
    code: 'PER',
    commonName: 'Test Perennial',
    botanicalName: 'Echinacea testus',
    stratum: 'Perennial',
    foliage: 'Deciduous',
    matureWidthFt: 2,
    yearOneWidthFt: 1,
    matureHeightFt: 2.5,
    sunMinHours: 5,
    sunMaxHours: 9,
    zoneMin: 4,
    zoneMax: 9,
    moisture: ['Dry', 'Medium'],
    bloomSeason: 'Summer',
    bloomColor: '#C95E9B',
    foliageColor: '#4F7A46',
    notes: 'Test perennial.',
  },
  {
    id: 'test-groundcover',
    code: 'GRD',
    commonName: 'Test Groundcover',
    botanicalName: 'Carex testus',
    stratum: 'Groundcover',
    foliage: 'Evergreen',
    matureWidthFt: 2,
    yearOneWidthFt: 1,
    matureHeightFt: 0.5,
    sunMinHours: 2,
    sunMaxHours: 8,
    zoneMin: 4,
    zoneMax: 9,
    moisture: ['Medium'],
    bloomSeason: 'Spring',
    bloomColor: '#889977',
    foliageColor: '#5B864A',
    notes: 'Test groundcover.',
  },
  {
    id: 'cold-hardy-only',
    code: 'CLD',
    commonName: 'Northern Birch',
    botanicalName: 'Betula papyrifera',
    stratum: 'Tree',
    foliage: 'Deciduous',
    matureWidthFt: 10,
    yearOneWidthFt: 3,
    matureHeightFt: 25,
    sunMinHours: 5,
    sunMaxHours: 10,
    zoneMin: 2,
    zoneMax: 6,
    moisture: ['Medium', 'Wet'],
    bloomSeason: 'Spring',
    bloomColor: '#99AA77',
    foliageColor: '#4E7D44',
    notes: 'Cold-climate species.',
  },
];

const DEFAULT_CLEARANCE: ClearanceSettings = {
  foundationBufferFt: 1.0,
  hardscapeBufferFt: 0.0,
  lotLineBufferFt: 0.0,
};

const BASE_SITE: SiteBase = {
  propertyName: 'Test Property',
  address: '100 Test Way',
  latitude: 35.78,
  longitude: -78.64,
  usdaZone: 8,
  usdaSubzone: 'a',
  lotWidthFt: 60,
  lotHeightFt: 60,
  northAngleDeg: 0,
  calibration: { p1: { x: 0, y: 0 }, p2: { x: 60, y: 0 }, knownDistanceFt: 60 },
  lotBoundary: [
    { x: 2, y: 2 },
    { x: 58, y: 2 },
    { x: 58, y: 58 },
    { x: 2, y: 58 },
  ],
  obstacles: [
    {
      id: 'house',
      name: 'House',
      kind: 'house',
      points: [
        { x: 20, y: 4 },
        { x: 40, y: 4 },
        { x: 40, y: 16 },
        { x: 20, y: 16 },
      ],
      heightFt: 20,
      castsShadow: true,
      isFoundation: true,
    },
    {
      id: 'walkway',
      name: 'Walkway',
      kind: 'hardscape',
      points: [
        { x: 28, y: 16 },
        { x: 32, y: 16 },
        { x: 32, y: 30 },
        { x: 28, y: 30 },
      ],
      heightFt: 0,
      castsShadow: false,
      isHardscape: true,
    },
  ],
  existingFeatures: [
    {
      id: 'existing-oak',
      name: 'Existing Oak',
      kind: 'tree',
      stratum: 'Tree',
      center: { x: 14, y: 34 },
      canopyRadiusFt: 8,
      trunkRadiusFt: 1.5,
      heightFt: 32,
      transmission: 'Dappled',
      notes: '',
    },
    {
      id: 'existing-shrub',
      name: 'Existing Holly',
      kind: 'shrub',
      stratum: 'Shrub',
      center: { x: 45, y: 34 },
      canopyRadiusFt: 2.0,
      trunkRadiusFt: 0.4,
      heightFt: 4,
      transmission: 'Full Shade',
      notes: '',
    },
  ],
  slopeZones: [
    {
      id: 'avg-slope',
      name: 'Front Slope',
      points: [
        { x: 4, y: 18 },
        { x: 56, y: 18 },
        { x: 56, y: 44 },
        { x: 4, y: 44 },
      ],
      steepness: 'Gentle',
      drainage: 'Average',
      flowAngleDeg: 180,
      notes: '',
    },
    {
      id: 'wet-swale',
      name: 'Rear Swale',
      points: [
        { x: 4, y: 44 },
        { x: 56, y: 44 },
        { x: 56, y: 56 },
        { x: 4, y: 56 },
      ],
      steepness: 'Moderate',
      drainage: 'Wet',
      flowAngleDeg: 180,
      notes: '',
    },
  ],
  sitePhotos: [],
};

function makeScenario(overrides: Partial<DesignScenario> = {}): DesignScenario {
  return {
    id: 'sc-1',
    name: 'Test Scenario',
    description: '',
    featureStatuses: {
      'existing-oak': 'Keep',
      'existing-shrub': 'Keep',
    },
    gardenBeds: [
      {
        id: 'bed-main',
        name: 'Main Bed',
        vertices: [
          { x: 6, y: 20, smooth: false },
          { x: 54, y: 20, smooth: false },
          { x: 54, y: 54, smooth: false },
          { x: 6, y: 54, smooth: false },
        ],
        cutouts: [
          [
            { x: 20, y: 38 },
            { x: 24, y: 38 },
            { x: 24, y: 42 },
            { x: 20, y: 42 },
          ],
        ],
        mulchType: 'Hardwood Bark',
        mulchDepthInches: 3,
        defaultSpacingMode: 'Natural Touch',
      },
    ],
    plantPlacements: [],
    sunOverrides: [],
    ...overrides,
  };
}

describe('placementEngine', () => {
  it('maps SlopeZone drainage Average -> Medium while preserving Dry and Wet', () => {
    expect(mapSlopeDrainageToMoisture('Dry')).toBe('Dry');
    expect(mapSlopeDrainageToMoisture('Average')).toBe('Medium');
    expect(mapSlopeDrainageToMoisture('Wet')).toBe('Wet');
  });

  it('enforces Vertical Stratum collision rules (understory allowed beneath trees, competing strata checked)', () => {
    expect(strataCanCollide('Groundcover', 'Tree')).toBe(false);
    expect(strataCanCollide('Groundcover', 'Shrub')).toBe(false);
    expect(strataCanCollide('Perennial', 'Tree')).toBe(false);
    expect(strataCanCollide('Shrub', 'Tree')).toBe(false);
    expect(strataCanCollide('Groundcover', 'Perennial')).toBe(false);

    expect(strataCanCollide('Perennial', 'Shrub')).toBe(true);
    expect(strataCanCollide('Shrub', 'Perennial')).toBe(true);
    expect(strataCanCollide('Perennial', 'Perennial')).toBe(true);
    expect(strataCanCollide('Shrub', 'Shrub')).toBe(true);
    expect(strataCanCollide('Tree', 'Tree')).toBe(true);
    expect(strataCanCollide('Groundcover', 'Groundcover')).toBe(true);
  });

  it('computes Spacing Mode required center distances (Strict > Natural Touch > Massing Drift)', () => {
    const strict = requiredCenterDistance(2, 2, 'Strict');
    const natural = requiredCenterDistance(2, 2, 'Natural Touch');
    const drift = requiredCenterDistance(2, 2, 'Massing Drift');
    expect(strict).toBeCloseTo(4.48, 2);
    expect(natural).toBeCloseTo(3.84, 2);
    expect(drift).toBeCloseTo(3.12, 2);
    expect(strict).toBeGreaterThan(natural);
    expect(natural).toBeGreaterThan(drift);
  });

  it('allows understory Groundcover/Perennial/Shrub beneath a Tree while flagging competing placements using the stricter Spacing Mode', () => {
    const sunGrid = makeUniformSunGrid(60, 60, 6.0);
    const scenario = makeScenario({
      plantPlacements: [
        // Tree at (42, 26) with radius 8 ft (clear of walkway x=28..32 and existing oak)
        { id: 'p-tree', bedId: 'bed-main', speciesId: 'test-tree', x: 42, y: 26 },
        // Understory groundcover & perennial right underneath tree canopy -> NO spacing violation
        { id: 'p-gc', bedId: 'bed-main', speciesId: 'test-groundcover', x: 43, y: 26 },
        { id: 'p-per1', bedId: 'bed-main', speciesId: 'test-perennial', x: 46, y: 26 },
        // Competing shrub 2.5 ft away from p-per1 (radii 2 + 1 = 3 ft, Natural Touch needs 2.88 ft) -> spacing warning
        { id: 'p-shb', bedId: 'bed-main', speciesId: 'test-shrub', x: 48.5, y: 26 },
        // Two perennials 2.0 ft apart: one Strict (needs 2 + 0.4 = 2.4 ft), one Massing Drift -> stricter Strict applies!
        {
          id: 'p-per-strict',
          bedId: 'bed-main',
          speciesId: 'test-perennial',
          x: 16,
          y: 26,
          spacingMode: 'Strict',
        },
        {
          id: 'p-per-drift',
          bedId: 'bed-main',
          speciesId: 'test-perennial',
          x: 18.0,
          y: 26,
          spacingMode: 'Massing Drift',
        },
      ],
    });

    const diagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );

    expect(diagnostics['p-tree']!.violations).toEqual([]);
    expect(diagnostics['p-gc']!.violations).toEqual([]);
    expect(diagnostics['p-per1']!.violations.some((v) => v.relatedPlacementId === 'p-tree')).toBe(false);
    expect(diagnostics['p-per1']!.violations.some((v) => v.kind === 'spacing' && v.relatedPlacementId === 'p-shb')).toBe(true);
    expect(diagnostics['p-shb']!.violations.some((v) => v.kind === 'spacing' && v.relatedPlacementId === 'p-per1')).toBe(true);

    // Stricter Strict mode overrides Massing Drift on the neighbor
    expect(diagnostics['p-per-strict']!.violations.some((v) => v.kind === 'spacing')).toBe(true);
    expect(diagnostics['p-per-drift']!.violations.some((v) => v.kind === 'spacing')).toBe(true);
  });

  it('evaluates Canopy Sun Exposure across mature footprint and emits sunlight warnings and mixed-sun info', () => {
    // Left of x=35 is 2h (Full Shade), right of x=35 is 8h (Full Sun)
    const splitSunGrid = makePaintedSunGrid(60, 60, (x) => (x < 35 ? 2 : 8));
    const scenario = makeScenario({
      plantPlacements: [
        // Centered right on the shadow line (35, 30) with 4 ft shrub -> spans Full Shade & Full Sun -> mixed-sun info!
        { id: 'p-mixed', bedId: 'bed-main', speciesId: 'test-shrub', x: 35, y: 30 },
        // Deep in 2h shade for a 5-9h perennial -> too shady warning
        { id: 'p-shady', bedId: 'bed-main', speciesId: 'test-perennial', x: 10, y: 30 },
        // Deep in 8h sun for a 3-7h tree -> too sunny warning
        { id: 'p-sunny', bedId: 'bed-main', speciesId: 'test-tree', x: 48, y: 30 },
      ],
    });

    const diagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      splitSunGrid,
      DEFAULT_CLEARANCE,
    );

    expect(diagnostics['p-mixed']!.sunExposure.isMixedSun).toBe(true);
    expect(diagnostics['p-mixed']!.violations.some((v) => v.kind === 'mixed-sun' && v.severity === 'info')).toBe(true);
    expect(diagnostics['p-shady']!.violations.some((v) => v.kind === 'sunlight' && v.message.includes('Too shady'))).toBe(true);
    expect(diagnostics['p-sunny']!.violations.some((v) => v.kind === 'sunlight' && v.message.includes('Too sunny'))).toBe(true);
  });

  it('checks editable foundation, hardscape, and lot-line clearance buffers and bed/cutout containment', () => {
    const sunGrid = makeUniformSunGrid(60, 60, 6.0);
    const scenario = makeScenario({
      gardenBeds: [
        {
          id: 'bed-near-edges',
          name: 'Edge Bed',
          vertices: [
            { x: 2, y: 16, smooth: false },
            { x: 58, y: 16, smooth: false },
            { x: 58, y: 40, smooth: false },
            { x: 2, y: 40, smooth: false },
          ],
          cutouts: [
            [
              { x: 20, y: 24 },
              { x: 24, y: 24 },
              { x: 24, y: 28 },
              { x: 20, y: 28 },
            ],
          ],
          mulchType: 'Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        },
      ],
      plantPlacements: [
        // Shrub (r=2) at y=18.5: house ends at y=16 -> dist=2.5.
        // With foundationBufferFt=1.0, needed=3.0 -> foundation violation!
        { id: 'p-found', bedId: 'bed-near-edges', speciesId: 'test-shrub', x: 25, y: 18.5 },
        // Shrub (r=2) at x=26.5, y=22: walkway starts at x=28 -> dist=1.5 < 2.0 -> hardscape overhang!
        { id: 'p-hard', bedId: 'bed-near-edges', speciesId: 'test-shrub', x: 26.5, y: 22 },
        // Shrub (r=2) at x=3.5, y=30: lotBoundary starts at x=2 -> dist=1.5 < 2.0 -> lot-line violation!
        { id: 'p-lot', bedId: 'bed-near-edges', speciesId: 'test-shrub', x: 3.5, y: 30 },
        // Inside cutout (22, 26) -> out-of-bed violation!
        { id: 'p-cutout', bedId: 'bed-near-edges', speciesId: 'test-perennial', x: 22, y: 26 },
        // Outside bed on lawn (15, 45) -> out-of-bed violation!
        { id: 'p-lawn', bedId: 'bed-near-edges', speciesId: 'test-perennial', x: 15, y: 45 },
      ],
    });

    const diagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );

    expect(diagnostics['p-found']!.violations.some((v) => v.kind === 'foundation')).toBe(true);
    expect(diagnostics['p-hard']!.violations.some((v) => v.kind === 'hardscape')).toBe(true);
    expect(diagnostics['p-lot']!.violations.some((v) => v.kind === 'lot-line')).toBe(true);
    expect(diagnostics['p-cutout']!.violations.some((v) => v.kind === 'out-of-bed')).toBe(true);
    expect(diagnostics['p-lawn']!.violations.some((v) => v.kind === 'out-of-bed')).toBe(true);

    // Increasing hardscape & lot-line buffers catches a plant 2.4 ft away, whereas decreasing foundationBufferFt to 0 clears p-found
    const customDiagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      { foundationBufferFt: 0, hardscapeBufferFt: 1.0, lotLineBufferFt: 1.0 },
    );
    expect(customDiagnostics['p-found']!.violations.some((v) => v.kind === 'foundation')).toBe(false);
  });

  it('checks kept Existing Features (trunk flare for Trees, canopy spacing for kept Shrubs) and ignores Removed features', () => {
    const sunGrid = makeUniformSunGrid(60, 60, 6.0);
    const scenario = makeScenario({
      plantPlacements: [
        // Existing oak at (14, 34) has trunkRadius 1.5 -> trunk zone 2.5 ft.
        // Groundcover at (15.5, 34) is 1.5 ft away -> trunk flare warning!
        { id: 'p-near-trunk', bedId: 'bed-main', speciesId: 'test-groundcover', x: 15.5, y: 34 },
        // Groundcover at (18, 34) is 4 ft away (inside 8 ft canopy, outside trunk flare) -> clear!
        { id: 'p-under-oak', bedId: 'bed-main', speciesId: 'test-groundcover', x: 18, y: 34 },
        // Existing shrub at (45, 34) has canopyRadius 2.0. Test shrub (r=2.0) at (47.5, 34) is 2.5 ft away -> crowds existing shrub!
        { id: 'p-near-ex-shrub', bedId: 'bed-main', speciesId: 'test-shrub', x: 47.5, y: 34 },
        // New Tree at (22, 34) is 8 ft from Existing Oak (14, 34) -> Tree canopy crowds kept Tree!
        { id: 'p-tree-near-oak', bedId: 'bed-main', speciesId: 'test-tree', x: 22, y: 34 },
      ],
    });

    const keepDiag = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );
    expect(keepDiag['p-near-trunk']!.violations.some((v) => v.kind === 'spacing')).toBe(true);
    expect(keepDiag['p-under-oak']!.violations).toEqual([]);
    expect(keepDiag['p-near-ex-shrub']!.violations.some((v) => v.kind === 'spacing')).toBe(true);
    expect(keepDiag['p-tree-near-oak']!.violations.some((v) => v.kind === 'spacing')).toBe(true);

    // Marking existing features as Remove clears both warnings
    const removeScenario = makeScenario({
      ...scenario,
      featureStatuses: {
        'existing-oak': 'Remove',
        'existing-shrub': 'Remove',
      },
    });
    const removeDiag = evaluateScenarioPlacements(
      BASE_SITE,
      removeScenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );
    expect(removeDiag['p-near-trunk']!.violations).toEqual([]);
    expect(removeDiag['p-near-ex-shrub']!.violations).toEqual([]);
  });

  it('checks moisture/slope compatibility (with bed override taking precedence) and USDA hardiness zone', () => {
    const sunGrid = makeUniformSunGrid(60, 60, 6.0);
    const scenario = makeScenario({
      gardenBeds: [
        {
          id: 'bed-swale',
          name: 'Swale Bed',
          vertices: [
            { x: 6, y: 45, smooth: false },
            { x: 54, y: 45, smooth: false },
            { x: 54, y: 53, smooth: false },
            { x: 6, y: 53, smooth: false },
          ],
          cutouts: [],
          mulchType: 'Stone',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        },
        {
          id: 'bed-dry-override',
          name: 'Raised Mound',
          vertices: [
            { x: 6, y: 45, smooth: false },
            { x: 54, y: 45, smooth: false },
            { x: 54, y: 53, smooth: false },
            { x: 6, y: 53, smooth: false },
          ],
          cutouts: [],
          mulchType: 'Bark',
          mulchDepthInches: 3,
          moistureOverride: 'Medium',
          defaultSpacingMode: 'Natural Touch',
        },
      ],
      plantPlacements: [
        // test-perennial prefers ['Dry', 'Medium']; inside Wet swale -> moisture warning
        { id: 'p-wet-mismatch', bedId: 'bed-swale', speciesId: 'test-perennial', x: 15, y: 49 },
        // Same coordinates in bed with moistureOverride: 'Medium' -> moisture clear!
        { id: 'p-bed-override', bedId: 'bed-dry-override', speciesId: 'test-perennial', x: 35, y: 49 },
        // Cold-hardy-only rated Zones 2-6 on Zone 8a property -> hardiness warning
        { id: 'p-zone-mismatch', bedId: 'bed-swale', speciesId: 'cold-hardy-only', x: 25, y: 49 },
      ],
    });

    const diagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );

    expect(diagnostics['p-wet-mismatch']!.violations.some((v) => v.kind === 'moisture')).toBe(true);
    expect(diagnostics['p-bed-override']!.violations.some((v) => v.kind === 'moisture')).toBe(false);
    expect(diagnostics['p-zone-mismatch']!.violations.some((v) => v.kind === 'hardiness')).toBe(true);
  });

  it('does not inherit bed moistureOverride for outside-bed placements (bedId === "") and emits out-of-bed warning', () => {
    const sunGrid = makeUniformSunGrid(60, 60, 7);
    const scenario = makeScenario({
      gardenBeds: [
        {
          id: 'bed-wet-override',
          name: 'Rain Garden',
          vertices: [
            { x: 6, y: 20, smooth: false },
            { x: 20, y: 20, smooth: false },
            { x: 20, y: 34, smooth: false },
            { x: 6, y: 34, smooth: false },
          ],
          cutouts: [],
          mulchType: 'Stone',
          mulchDepthInches: 3,
          moistureOverride: 'Wet',
          defaultSpacingMode: 'Natural Touch',
        },
      ],
      plantPlacements: [
        // Outside all beds, sitting in Average drainage SlopeZone -> Medium moisture (matches test-perennial ['Dry', 'Medium'])
        { id: 'p-outside-avg', bedId: '', speciesId: 'test-perennial', x: 35, y: 28 },
        // Outside all beds, sitting inside Wet swale (y=50) -> moisture warning (Wet) and out-of-bed
        { id: 'p-outside-wet', bedId: '', speciesId: 'test-perennial', x: 35, y: 50 },
      ],
    });

    const diagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );

    expect(diagnostics['p-outside-avg']!.violations.some((v) => v.kind === 'out-of-bed')).toBe(true);
    expect(diagnostics['p-outside-avg']!.violations.some((v) => v.kind === 'moisture')).toBe(false);
    expect(diagnostics['p-outside-wet']!.violations.some((v) => v.kind === 'out-of-bed')).toBe(true);
    expect(diagnostics['p-outside-wet']!.violations.some((v) => v.kind === 'moisture')).toBe(true);
  });

  it('computes Minimal and Ideal clearance thresholds per Spacing Mode and emits info between them', () => {
    // Two test-perennials: matureWidthFt = 2 -> rA = 1, rB = 1, touch = 2
    expect(requiredClearanceDistances(1, 1, 'Strict')).toEqual({
      minimalFt: 2,
      idealFt: 2.4,
    });
    expect(requiredClearanceDistances(1, 1, 'Natural Touch')).toEqual({
      minimalFt: 1.7,
      idealFt: 1.92,
    });
    expect(requiredClearanceDistances(1, 1, 'Massing Drift')).toEqual({
      minimalFt: 1.3,
      idealFt: 1.56,
    });

    const sunGrid = makeUniformSunGrid(60, 60, 7);
    const scenario = makeScenario({
      gardenBeds: [
        {
          id: 'bed-strict',
          name: 'Strict Bed',
          vertices: [
            { x: 6, y: 18, smooth: false },
            { x: 50, y: 18, smooth: false },
            { x: 50, y: 36, smooth: false },
            { x: 6, y: 36, smooth: false },
          ],
          cutouts: [],
          mulchType: 'Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Strict',
        },
      ],
      plantPlacements: [
        // Pair 1: 2.1 ft apart (between Strict minimal 2.0 and ideal 2.4) -> info only
        { id: 'info-a', bedId: 'bed-strict', speciesId: 'test-perennial', x: 12, y: 24 },
        { id: 'info-b', bedId: 'bed-strict', speciesId: 'test-perennial', x: 14.1, y: 24 },
        // Pair 2: 1.8 ft apart (below Strict minimal 2.0) -> warning
        { id: 'warn-a', bedId: 'bed-strict', speciesId: 'test-perennial', x: 25, y: 24 },
        { id: 'warn-b', bedId: 'bed-strict', speciesId: 'test-perennial', x: 26.8, y: 24 },
        // Pair 3: 2.5 ft apart (above Strict ideal 2.4) -> clear
        { id: 'ok-a', bedId: 'bed-strict', speciesId: 'test-perennial', x: 38, y: 24 },
        { id: 'ok-b', bedId: 'bed-strict', speciesId: 'test-perennial', x: 40.5, y: 24 },
      ],
    });

    const diagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );

    const infoSpacing = diagnostics['info-a']!.violations.filter((v) => v.kind === 'spacing');
    expect(infoSpacing).toHaveLength(1);
    expect(infoSpacing[0]!.severity).toBe('info');

    const warnSpacing = diagnostics['warn-a']!.violations.filter((v) => v.kind === 'spacing');
    expect(warnSpacing).toHaveLength(1);
    expect(warnSpacing[0]!.severity).toBe('warning');

    expect(diagnostics['ok-a']!.violations.filter((v) => v.kind === 'spacing')).toHaveLength(0);
  });

  it('applies per-placement minClearanceFt overrides with stricter-wins pair resolution and ideal clamping', () => {
    // Custom +1.5 ft gap on one plant in Natural Touch (touch=2): minimal = 3.5, ideal clamped to 3.5
    expect(effectivePairClearance(1, 1, 'Natural Touch', 1.5, undefined)).toEqual({
      minimalFt: 3.5,
      idealFt: 3.5,
    });
    // Tightening both plants in Strict to -0.5 ft overlap: minimal = 1.5, ideal clamped to 1.5
    expect(effectivePairClearance(1, 1, 'Strict', -0.5, -0.5)).toEqual({
      minimalFt: 1.5,
      idealFt: 1.5,
    });
    // Single-plant negative override takes precedence over neighbor's default mode threshold
    expect(effectivePairClearance(1, 1, 'Strict', -0.5, undefined)).toEqual({
      minimalFt: 1.5,
      idealFt: 1.5,
    });
    // Both explicitly set: stricter explicit override wins
    expect(effectivePairClearance(1, 1, 'Strict', -0.5, 0.25)).toEqual({
      minimalFt: 2.25,
      idealFt: 2.25,
    });

    const sunGrid = makeUniformSunGrid(60, 60, 7);
    const scenario = makeScenario({
      gardenBeds: [
        {
          id: 'bed-nt',
          name: 'Natural Bed',
          vertices: [
            { x: 6, y: 18, smooth: false },
            { x: 50, y: 18, smooth: false },
            { x: 50, y: 36, smooth: false },
            { x: 6, y: 36, smooth: false },
          ],
          cutouts: [],
          mulchType: 'Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        },
      ],
      plantPlacements: [
        // 3.0 ft apart: normally clear in Natural Touch, but p1 has minClearanceFt: 1.5 -> warning (needs 3.5)
        {
          id: 'custom-a',
          bedId: 'bed-nt',
          speciesId: 'test-perennial',
          x: 15,
          y: 25,
          minClearanceFt: 1.5,
        },
        { id: 'custom-b', bedId: 'bed-nt', speciesId: 'test-perennial', x: 18, y: 25 },
        // 3.6 ft apart with minClearanceFt: 1.5 -> clear (ideal clamped to 3.5, no false info)
        {
          id: 'custom-ok-a',
          bedId: 'bed-nt',
          speciesId: 'test-perennial',
          x: 30,
          y: 25,
          minClearanceFt: 1.5,
        },
        { id: 'custom-ok-b', bedId: 'bed-nt', speciesId: 'test-perennial', x: 33.6, y: 25 },
      ],
    });

    const diagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );

    const warnCustom = diagnostics['custom-a']!.violations.filter((v) => v.kind === 'spacing');
    expect(warnCustom).toHaveLength(1);
    expect(warnCustom[0]!.severity).toBe('warning');
    expect(warnCustom[0]!.suggestedClearanceFt).toBe(1);

    expect(
      diagnostics['custom-ok-a']!.violations.filter((v) => v.kind === 'spacing'),
    ).toHaveLength(0);
  });

  it('allows Trees outside Garden Beds and over hardscape canopy, and honors allowOverhang', () => {
    const sunGrid = makeUniformSunGrid(60, 60, 6.5);
    const scenario = makeScenario({
      gardenBeds: [
        {
          id: 'bed-tiny',
          name: 'Small Bed',
          vertices: [
            { x: 6, y: 18, smooth: false },
            { x: 12, y: 18, smooth: false },
            { x: 12, y: 24, smooth: false },
            { x: 6, y: 24, smooth: false },
          ],
          cutouts: [],
          mulchType: 'Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Natural Touch',
        },
      ],
      plantPlacements: [
        // Tree (r=5) in open lawn, canopy overlaps walkway (x=28..32), trunk at x=25 is 3 ft away -> no out-of-bed, no hardscape warning
        { id: 'tree-lawn', bedId: '', speciesId: 'test-tree', x: 25, y: 28 },
        // Tree trunk right next to walkway (x=27.5, y=26 -> dist=0.5 < 1.0) -> hardscape trunk warning
        { id: 'tree-trunk-hit', bedId: '', speciesId: 'test-tree', x: 27.5, y: 26 },
        // Shrub near foundation with allowOverhang: true -> no foundation warning
        {
          id: 'shrub-overhang-ok',
          bedId: 'bed-tiny',
          speciesId: 'test-shrub',
          x: 10,
          y: 18.5,
          allowOverhang: true,
        },
        // Shrub outside lot boundary with allowOverhang: true -> still warns because center is outside lot
        {
          id: 'shrub-outside-lot',
          bedId: 'bed-tiny',
          speciesId: 'test-shrub',
          x: 1,
          y: 30,
          allowOverhang: true,
        },
      ],
    });

    const diagnostics = evaluateScenarioPlacements(
      BASE_SITE,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );

    expect(diagnostics['tree-lawn']!.violations.some((v) => v.kind === 'out-of-bed')).toBe(false);
    expect(diagnostics['tree-lawn']!.violations.some((v) => v.kind === 'hardscape')).toBe(false);
    expect(diagnostics['tree-trunk-hit']!.violations.some((v) => v.kind === 'hardscape')).toBe(true);
    expect(diagnostics['shrub-overhang-ok']!.violations.some((v) => v.kind === 'foundation')).toBe(false);
    expect(diagnostics['shrub-outside-lot']!.violations.some((v) => v.kind === 'lot-line')).toBe(true);
  });

  it('applies minimal/ideal two-tier checks and minClearanceFt against kept Existing Features', () => {
    const sunGrid = makeUniformSunGrid(60, 60, 7);
    const siteWithShrub: SiteBase = {
      ...BASE_SITE,
      existingFeatures: [
        {
          id: 'ex-shrub',
          name: 'Existing Viburnum',
          kind: 'shrub',
          stratum: 'Shrub',
          center: { x: 20, y: 25 },
          canopyRadiusFt: 2,
          trunkRadiusFt: 0.4,
          heightFt: 5,
          transmission: 'Full Shade',
          notes: '',
        },
      ],
    };

    // test-perennial radius = 1, existing shrub canopyRadius = 2 -> touch = 3
    // Strict minimal = 3.0, ideal = 3.4 -> 3.2 ft away emits info
    const scenario = makeScenario({
      gardenBeds: [
        {
          id: 'bed-ex',
          name: 'Border',
          vertices: [
            { x: 6, y: 18, smooth: false },
            { x: 40, y: 18, smooth: false },
            { x: 40, y: 36, smooth: false },
            { x: 6, y: 36, smooth: false },
          ],
          cutouts: [],
          mulchType: 'Bark',
          mulchDepthInches: 3,
          defaultSpacingMode: 'Strict',
        },
      ],
      plantPlacements: [
        { id: 'near-ex', bedId: 'bed-ex', speciesId: 'test-perennial', x: 23.2, y: 25 },
      ],
    });

    const diagInfo = evaluateScenarioPlacements(
      siteWithShrub,
      scenario,
      TEST_CATALOG,
      sunGrid,
      DEFAULT_CLEARANCE,
    );
    const exViolations = diagInfo['near-ex']!.violations.filter((v) => v.kind === 'spacing');
    expect(exViolations).toHaveLength(1);
    expect(exViolations[0]!.severity).toBe('info');
  });
});
