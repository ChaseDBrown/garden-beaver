import type {
  CanopySunExposure,
  DesignScenario,
  ExistingFeature,
  Point,
  SiteBase,
  SunBand,
  SunDisplayMode,
  SunMapGrid,
  SunOverrideStroke,
  SunTimeframe,
} from '../types/domain';
import { pointInPolygon, rayPolygonMinDistance } from './geometry';

const DEG_TO_RAD = Math.PI / 180;

export interface SolarRay {
  dx: number;
  dy: number;
  tanAlt: number;
  weightHours: number;
}

export interface BaseSolarObstacleInput {
  id: string;
  heightFt: number;
  points: readonly Point[];
}

export interface BaseSolarCanopyInput {
  id: string;
  center: Point;
  canopyRadiusFt: number;
  heightFt: number;
  isTree: boolean;
  transmission: ExistingFeature['transmission'];
}

export interface BaseSolarInput {
  lotWidthFt: number;
  lotHeightFt: number;
  latitude: number;
  northAngleDeg: number;
  timeframe: SunTimeframe;
  cellSizeFt: number;
  obstacles: readonly BaseSolarObstacleInput[];
  canopies: readonly BaseSolarCanopyInput[];
}

interface ShadowObstacle {
  points: readonly Point[];
  heightFt: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function buildShadowObstacles(obstacles: readonly BaseSolarObstacleInput[]): ShadowObstacle[] {
  const shadowObstacles: ShadowObstacle[] = [];
  for (const obstacle of obstacles) {
    if (obstacle.heightFt <= 0 || obstacle.points.length < 3) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of obstacle.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    shadowObstacles.push({
      points: obstacle.points,
      heightFt: obstacle.heightFt,
      minX,
      minY,
      maxX,
      maxY,
    });
  }
  return shadowObstacles;
}

export interface TimeframeOption {
  id: SunTimeframe;
  label: string;
  shortLabel: string;
  days: readonly number[];
}

export const TIMEFRAME_OPTIONS: readonly TimeframeOption[] = [
  { id: 'growing-season', label: 'Growing Season (May–Sep)', shortLabel: 'May–Sep Avg', days: [135, 166, 196, 227, 258] },
  { id: 'april', label: 'April', shortLabel: 'Apr', days: [105] },
  { id: 'may', label: 'May', shortLabel: 'May', days: [135] },
  { id: 'june-solstice', label: 'June 21 Solstice', shortLabel: 'Jun 21', days: [172] },
  { id: 'july', label: 'July', shortLabel: 'Jul', days: [196] },
  { id: 'august', label: 'August', shortLabel: 'Aug', days: [227] },
  { id: 'september', label: 'September', shortLabel: 'Sep', days: [258] },
  { id: 'october', label: 'October', shortLabel: 'Oct', days: [288] },
];

export const TIMEFRAME_DAYS: Record<SunTimeframe, readonly number[]> = {
  'growing-season': [135, 166, 196, 227, 258],
  april: [105],
  may: [135],
  'june-solstice': [172],
  july: [196],
  august: [227],
  september: [258],
  october: [288],
};

/** Builds unit 2D sky-direction rays with solar altitude tangent and averaged hour weights. */
export function buildSolarRays(
  latitudeDeg: number,
  northAngleDeg: number,
  timeframe: SunTimeframe,
): SolarRay[] {
  const days = TIMEFRAME_DAYS[timeframe];
  const latRad = latitudeDeg * DEG_TO_RAD;
  const stepHours = 0.5;
  const weightHours = stepHours / days.length;
  const rays: SolarRay[] = [];

  for (const dayOfYear of days) {
    const decl = 23.44 * DEG_TO_RAD * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
    for (let solarHour = 5.0; solarHour <= 19.5; solarHour += stepHours) {
      const hourAngle = (solarHour - 12) * 15 * DEG_TO_RAD;
      const sinAlt =
        Math.sin(latRad) * Math.sin(decl) +
        Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngle);
      if (sinAlt <= 0.14) continue;

      const alt = Math.asin(Math.min(1, sinAlt));
      const cosAlt = Math.cos(alt);
      const cosAz = Math.max(
        -1,
        Math.min(1, (Math.sin(decl) - Math.sin(latRad) * sinAlt) / (Math.cos(latRad) * cosAlt + 1e-9)),
      );
      let az = Math.acos(cosAz);
      if (hourAngle > 0) {
        az = 2 * Math.PI - az;
      }

      const screenAngle = az + northAngleDeg * DEG_TO_RAD;
      rays.push({
        dx: Math.sin(screenAngle),
        dy: -Math.cos(screenAngle),
        tanAlt: Math.tan(alt),
        weightHours,
      });
    }
  }

  return rays;
}

interface ShadowCanopy {
  center: Point;
  radiusSq: number;
  trunkClearanceFt: number;
  canopyTopFt: number;
  passFactor: number;
}

function buildShadowCanopies(canopiesInput: readonly BaseSolarCanopyInput[]): ShadowCanopy[] {
  const canopies: ShadowCanopy[] = [];
  for (const canopy of canopiesInput) {
    if (canopy.canopyRadiusFt <= 0 || canopy.heightFt <= 0) continue;
    canopies.push({
      center: canopy.center,
      radiusSq: canopy.canopyRadiusFt * canopy.canopyRadiusFt,
      trunkClearanceFt: canopy.isTree ? canopy.heightFt * 0.28 : 0,
      canopyTopFt: canopy.heightFt,
      passFactor: canopy.transmission === 'Dappled' ? 0.42 : 0.12,
    });
  }
  return canopies;
}

/** Extracts only shadow-affecting geometry and site parameters into a JSON-serializable input. */
export function buildBaseSolarInput(
  site: SiteBase,
  scenario: DesignScenario,
  timeframe: SunTimeframe = 'growing-season',
  cellSizeFt = 1,
): BaseSolarInput {
  const obstacles: BaseSolarObstacleInput[] = [];
  for (const obstacle of site.obstacles) {
    const heightFt = scenario.obstacleHeightOverrides?.[obstacle.id] ?? obstacle.heightFt;
    if (!obstacle.castsShadow || heightFt <= 0 || obstacle.points.length < 3) continue;
    obstacles.push({
      id: obstacle.id,
      heightFt,
      points: obstacle.points.map((pt) => ({ x: pt.x, y: pt.y })),
    });
  }

  const canopies: BaseSolarCanopyInput[] = [];
  for (const feature of site.existingFeatures) {
    const status = scenario.featureStatuses[feature.id] ?? 'Keep';
    if (status !== 'Keep') continue;
    const heightFt = scenario.featureHeightOverrides?.[feature.id] ?? feature.heightFt;
    if (feature.canopyRadiusFt <= 0 || heightFt <= 0) continue;
    canopies.push({
      id: feature.id,
      center: { x: feature.center.x, y: feature.center.y },
      canopyRadiusFt: feature.canopyRadiusFt,
      heightFt,
      isTree: feature.stratum === 'Tree',
      transmission: feature.transmission,
    });
  }

  return {
    lotWidthFt: site.lotWidthFt,
    lotHeightFt: site.lotHeightFt,
    latitude: site.latitude,
    northAngleDeg: site.northAngleDeg,
    timeframe,
    cellSizeFt,
    obstacles,
    canopies,
  };
}

/** Serializes shadow-affecting inputs so non-solar edits do not invalidate the base Sun Map. */
export function buildBaseSolarInputKey(
  site: SiteBase,
  scenario: DesignScenario,
  timeframe: SunTimeframe = 'growing-season',
  cellSizeFt = 1,
): string {
  return JSON.stringify(buildBaseSolarInput(site, scenario, timeframe, cellSizeFt));
}

function computeHoursMinMax(hours: Float32Array): { minHours: number; maxHours: number } {
  let minHours = Infinity;
  let maxHours = -Infinity;
  for (let i = 0; i < hours.length; i++) {
    const v = hours[i] ?? 0;
    if (v < minHours) minHours = v;
    if (v > maxHours) maxHours = v;
  }
  return {
    minHours: Number.isFinite(minHours) ? minHours : 0,
    maxHours: Number.isFinite(maxHours) ? maxHours : 0,
  };
}

/** Computes the base scalar Sun Map grid (without manual sun-brush overrides). */
export function computeBaseSunMap(input: BaseSolarInput): SunMapGrid {
  const { lotWidthFt, lotHeightFt, latitude, northAngleDeg, timeframe, cellSizeFt } = input;
  const widthCells = Math.max(1, Math.ceil(lotWidthFt / cellSizeFt));
  const heightCells = Math.max(1, Math.ceil(lotHeightFt / cellSizeFt));
  const hours = new Float32Array(widthCells * heightCells);
  const rays = buildSolarRays(latitude, northAngleDeg, timeframe);
  const shadowObstacles = buildShadowObstacles(input.obstacles);
  const shadowCanopies = buildShadowCanopies(input.canopies);

  for (let row = 0; row < heightCells; row++) {
    const wy = (row + 0.5) * cellSizeFt;
    for (let col = 0; col < widthCells; col++) {
      const wx = (col + 0.5) * cellSizeFt;
      const pt: Point = { x: wx, y: wy };

      let insideOpaqueObstacle = false;
      for (const shadowObs of shadowObstacles) {
        if (
          wx >= shadowObs.minX &&
          wx <= shadowObs.maxX &&
          wy >= shadowObs.minY &&
          wy <= shadowObs.maxY &&
          pointInPolygon(pt, shadowObs.points)
        ) {
          insideOpaqueObstacle = true;
          break;
        }
      }

      let cellSun = 0;
      if (!insideOpaqueObstacle) {
        for (const ray of rays) {
          let transmission = 1;
          const rayDir: Point = { x: ray.dx, y: ray.dy };

          for (const shadowObs of shadowObstacles) {
            const maxShadowDist = shadowObs.heightFt / ray.tanAlt;
            // Coarse AABB projection guard before exact edge intersection
            if (ray.dx > 0 && wx > shadowObs.maxX) continue;
            if (ray.dx < 0 && wx < shadowObs.minX) continue;
            if (ray.dy > 0 && wy > shadowObs.maxY) continue;
            if (ray.dy < 0 && wy < shadowObs.minY) continue;
            if (
              wx + maxShadowDist < shadowObs.minX ||
              wx - maxShadowDist > shadowObs.maxX ||
              wy + maxShadowDist < shadowObs.minY ||
              wy - maxShadowDist > shadowObs.maxY
            ) {
              continue;
            }

            const hitT = rayPolygonMinDistance(pt, rayDir, shadowObs.points);
            if (hitT !== null && hitT <= maxShadowDist) {
              transmission = 0;
              break;
            }
          }

          if (transmission > 0) {
            for (const canopy of shadowCanopies) {
              const tox = canopy.center.x - wx;
              const toy = canopy.center.y - wy;
              const proj = tox * ray.dx + toy * ray.dy;
              const perpSq = tox * tox + toy * toy - proj * proj;
              if (perpSq > canopy.radiusSq) continue;

              const chordHalf = Math.sqrt(Math.max(0, canopy.radiusSq - perpSq));
              const tEnter = Math.max(0, proj - chordHalf);
              const tExit = proj + chordHalf;
              if (tExit <= 0) continue;

              const zEnter = tEnter * ray.tanAlt;
              const zExit = tExit * ray.tanAlt;
              if (zExit >= canopy.trunkClearanceFt && zEnter <= canopy.canopyTopFt) {
                if (canopy.passFactor < transmission) {
                  transmission = canopy.passFactor;
                }
              }
            }
          }

          if (transmission > 0) {
            cellSun += ray.weightHours * transmission;
          }
        }
      }

      hours[row * widthCells + col] = cellSun;
    }
  }

  const { minHours, maxHours } = computeHoursMinMax(hours);

  return {
    widthCells,
    heightCells,
    cellSizeFt,
    hours,
    minHours,
    maxHours,
  };
}

/** Applies manual sun-brush override strokes onto a cached base Sun Map without mutating it. */
export function applySunOverrides(
  baseGrid: SunMapGrid,
  sunOverrides: readonly SunOverrideStroke[],
): SunMapGrid {
  if (sunOverrides.length === 0) return baseGrid;

  const { widthCells, heightCells, cellSizeFt } = baseGrid;
  const hours = new Float32Array(baseGrid.hours);

  for (const stroke of sunOverrides) {
    if (stroke.radiusFt <= 0) continue;
    const minCol = Math.max(0, Math.floor((stroke.x - stroke.radiusFt) / cellSizeFt));
    const maxCol = Math.min(widthCells - 1, Math.ceil((stroke.x + stroke.radiusFt) / cellSizeFt));
    const minRow = Math.max(0, Math.floor((stroke.y - stroke.radiusFt) / cellSizeFt));
    const maxRow = Math.min(heightCells - 1, Math.ceil((stroke.y + stroke.radiusFt) / cellSizeFt));
    const innerR = stroke.radiusFt * 0.65;
    const featherSpan = Math.max(1e-6, stroke.radiusFt - innerR);
    const targetHours = Math.max(0, Math.min(16, stroke.hours));

    for (let row = minRow; row <= maxRow; row++) {
      const wy = (row + 0.5) * cellSizeFt;
      for (let col = minCol; col <= maxCol; col++) {
        const wx = (col + 0.5) * cellSizeFt;
        const dist = Math.hypot(wx - stroke.x, wy - stroke.y);
        if (dist >= stroke.radiusFt) continue;
        const weight = dist <= innerR ? 1 : 1 - (dist - innerR) / featherSpan;
        const idx = row * widthCells + col;
        const prev = hours[idx] ?? 0;
        hours[idx] = prev * (1 - weight) + targetHours * weight;
      }
    }
  }

  const { minHours, maxHours } = computeHoursMinMax(hours);

  return {
    ...baseGrid,
    hours,
    minHours,
    maxHours,
  };
}

/** Computes a ~1 ft scalar Sun Map grid for the given SiteBase, DesignScenario, and timeframe. */
export function computeSunMap(
  site: SiteBase,
  scenario: DesignScenario,
  timeframe: SunTimeframe = 'growing-season',
  cellSizeFt = 1,
): SunMapGrid {
  return applySunOverrides(
    computeBaseSunMap(buildBaseSolarInput(site, scenario, timeframe, cellSizeFt)),
    scenario.sunOverrides,
  );
}

/** Samples interpolated or nearest scalar sun hours from the Sun Map grid at a world point. */
export function sampleSunHoursAt(grid: SunMapGrid, pt: Point): number {
  const col = Math.max(0, Math.min(grid.widthCells - 1, Math.floor(pt.x / grid.cellSizeFt)));
  const row = Math.max(0, Math.min(grid.heightCells - 1, Math.floor(pt.y / grid.cellSizeFt)));
  return grid.hours[row * grid.widthCells + col] ?? 0;
}

/** Classifies daily direct sun hours into canonical horticultural SunBand categories. */
export function classifySunBand(hours: number): SunBand {
  if (hours < 3) return 'Full Shade';
  if (hours < 4) return 'Part Shade';
  if (hours < 6) return 'Part Sun';
  return 'Full Sun';
}

export interface SunBandInfo {
  band: SunBand;
  rangeLabel: string;
  hex: string;
  rgb: readonly [number, number, number];
}

export const SUN_BAND_LEGEND: readonly SunBandInfo[] = [
  { band: 'Full Shade', rangeLabel: '<3h', hex: '#3E588F', rgb: [62, 88, 143] },
  { band: 'Part Shade', rangeLabel: '3–4h', hex: '#37828D', rgb: [55, 130, 141] },
  { band: 'Part Sun', rangeLabel: '4–6h', hex: '#D4922A', rgb: [212, 146, 42] },
  { band: 'Full Sun', rangeLabel: '6+h', hex: '#DFB634', rgb: [223, 182, 52] },
];

const BAND_RGB: Record<SunBand, readonly [number, number, number]> = {
  'Full Shade': [62, 88, 143],
  'Part Shade': [55, 130, 141],
  'Part Sun': [212, 146, 42],
  'Full Sun': [223, 182, 52],
};

const CONTINUOUS_STOPS: readonly { hours: number; rgb: readonly [number, number, number] }[] = [
  { hours: 0, rgb: [42, 62, 110] },
  { hours: 2.5, rgb: [62, 88, 143] },
  { hours: 3.5, rgb: [55, 130, 141] },
  { hours: 5.0, rgb: [212, 146, 42] },
  { hours: 7.0, rgb: [223, 182, 52] },
  { hours: 10.0, rgb: [243, 213, 74] },
];

/** Evaluates Canopy Sun Exposure across a placed plant's mature canopy footprint. */
export function evaluateCanopySunExposure(
  grid: SunMapGrid,
  center: Point,
  matureWidthFt: number,
): CanopySunExposure {
  const sampleRadius = 0.72 * (matureWidthFt / 2);
  const samples: number[] = [sampleSunHoursAt(grid, center)];

  if (sampleRadius >= 0.6) {
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      samples.push(
        sampleSunHoursAt(grid, {
          x: center.x + Math.cos(angle) * sampleRadius,
          y: center.y + Math.sin(angle) * sampleRadius,
        }),
      );
    }
  }

  let sum = 0;
  let minHours = Infinity;
  let maxHours = -Infinity;
  const bandsSet = new Set<SunBand>();

  for (const h of samples) {
    sum += h;
    if (h < minHours) minHours = h;
    if (h > maxHours) maxHours = h;
    bandsSet.add(classifySunBand(h));
  }

  const avgHours = sum / samples.length;
  const bandsSpanned = Array.from(bandsSet);
  const isMixedSun = bandsSpanned.length > 1 && maxHours - minHours >= 1.5;

  return {
    avgHours,
    minHours,
    maxHours,
    primaryBand: classifySunBand(avgHours),
    isMixedSun,
    bandsSpanned,
  };
}

/** Maps scalar sun hours to an RGBA tuple [0..255] for Continuous Hours or Horticultural Bands rendering. */
export function sunHoursToRgba(
  hours: number,
  mode: SunDisplayMode,
  alpha = 215,
): [number, number, number, number] {
  if (mode === 'bands') {
    const [r, g, b] = BAND_RGB[classifySunBand(hours)];
    return [r, g, b, alpha];
  }

  const clamped = Math.max(0, hours);
  const first = CONTINUOUS_STOPS[0]!;
  const last = CONTINUOUS_STOPS[CONTINUOUS_STOPS.length - 1]!;
  if (clamped <= first.hours) {
    return [first.rgb[0], first.rgb[1], first.rgb[2], alpha];
  }
  if (clamped >= last.hours) {
    return [last.rgb[0], last.rgb[1], last.rgb[2], alpha];
  }

  for (let i = 0; i < CONTINUOUS_STOPS.length - 1; i++) {
    const lo = CONTINUOUS_STOPS[i]!;
    const hi = CONTINUOUS_STOPS[i + 1]!;
    if (clamped >= lo.hours && clamped <= hi.hours) {
      const t = (clamped - lo.hours) / (hi.hours - lo.hours);
      const r = Math.round(lo.rgb[0] + (hi.rgb[0] - lo.rgb[0]) * t);
      const g = Math.round(lo.rgb[1] + (hi.rgb[1] - lo.rgb[1]) * t);
      const b = Math.round(lo.rgb[2] + (hi.rgb[2] - lo.rgb[2]) * t);
      return [r, g, b, alpha];
    }
  }

  return [last.rgb[0], last.rgb[1], last.rgb[2], alpha];
}
