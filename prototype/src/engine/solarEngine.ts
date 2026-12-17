import {
  CanopySunExposure,
  DesignScenario,
  SiteBase,
  SunBand,
  SunMapGrid,
  SunTimeframe,
} from '../types';
import { pointInPolygon, rayPolygonMaxDistance } from './geometry';

const DEG2RAD = Math.PI / 180;

const TIMEFRAME_DAYS: Record<SunTimeframe, number[]> = {
  'growing-season': [135, 166, 196, 227, 258], // Mid May, Jun, Jul, Aug, Sep
  april: [105],
  may: [135],
  'june-solstice': [172],
  july: [196],
  august: [227],
  september: [258],
  october: [288],
};

export const TIMEFRAME_LABELS: Record<SunTimeframe, string> = {
  'growing-season': 'Growing Season Avg (May–Sep)',
  april: 'April (Spring)',
  may: 'May (Late Spring)',
  'june-solstice': 'June 21 (Summer Solstice)',
  july: 'July (Mid Summer)',
  august: 'August (Late Summer)',
  september: 'September (Early Fall)',
  october: 'October (Autumn)',
};

export function classifySunBand(hours: number): SunBand {
  if (hours < 3) return 'Full Shade';
  if (hours < 4) return 'Part Shade';
  if (hours < 6) return 'Part Sun';
  return 'Full Sun';
}

export function sunBandColor(band: SunBand): string {
  switch (band) {
    case 'Full Shade':
      return '#334B78';
    case 'Part Shade':
      return '#3E828E';
    case 'Part Sun':
      return '#D69A32';
    case 'Full Sun':
      return '#E8C547';
  }
}

interface SolarRay {
  dx: number; // unit screen-X toward sun
  dy: number; // unit screen-Y toward sun
  tanAlt: number;
  weightHours: number;
}

/**
 * Generates solar rays in screen coordinates (X right, Y down),
 * accounting for the property's compass North angle.
 */
function buildSolarRays(
  latitudeDeg: number,
  northAngleDeg: number,
  timeframe: SunTimeframe,
): SolarRay[] {
  const days = TIMEFRAME_DAYS[timeframe];
  const lat = latitudeDeg * DEG2RAD;
  const stepHours = 0.5;
  const weightHours = stepHours / days.length;
  const rays: SolarRay[] = [];

  for (const dayOfYear of days) {
    // Solar declination (radians)
    const decl = 23.44 * DEG2RAD * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));

    for (let solarHour = 5.0; solarHour <= 19.5; solarHour += stepHours) {
      const hourAngle = (solarHour - 12) * 15 * DEG2RAD;
      const sinAlt =
        Math.sin(lat) * Math.sin(decl) +
        Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);

      if (sinAlt <= 0.14) continue; // Ignore very low horizon rays (< ~8 deg) blocked by distant neighborhood
      const alt = Math.asin(Math.min(1, sinAlt));
      const cosAlt = Math.cos(alt);

      // Solar azimuth clockwise from true North
      const cosAz =
        (Math.sin(decl) - Math.sin(lat) * sinAlt) / (Math.cos(lat) * cosAlt + 1e-9);
      let az = Math.acos(Math.max(-1, Math.min(1, cosAz)));
      if (hourAngle > 0) {
        az = 2 * Math.PI - az;
      }

      // Convert compass azimuth to screen vector (screen top = 0 deg, clockwise)
      const screenAngle = az + northAngleDeg * DEG2RAD;
      const dx = Math.sin(screenAngle);
      const dy = -Math.cos(screenAngle);

      rays.push({
        dx,
        dy,
        tanAlt: Math.tan(alt),
        weightHours,
      });
    }
  }

  return rays;
}

/**
 * Computes a ~1 ft scalar Sun Map grid over the property bounds.
 */
export function computeSunMap(
  site: SiteBase,
  scenario: DesignScenario,
  timeframe: SunTimeframe,
  cellSizeFt = 1,
): SunMapGrid {
  const widthCells = Math.ceil(site.lotWidthFt / cellSizeFt);
  const heightCells = Math.ceil(site.lotHeightFt / cellSizeFt);
  const hours = new Float32Array(widthCells * heightCells);

  const rays = buildSolarRays(site.latitude, site.northAngleDeg, timeframe);

  // Precompute shadow-casting polygon obstacles with bounding boxes
  const polyCasters = site.obstacles
    .filter((o) => o.castsShadow && o.heightFt > 0)
    .map((o) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of o.points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      return { obstacle: o, minX, maxX, minY, maxY };
    });

  // Active trees/shrub clusters (only Keep features cast shadows!)
  const activeTrees = site.existingFeatures.filter(
    (f) =>
      (scenario.featureStatuses[f.id] ?? 'Keep') === 'Keep' &&
      f.heightFt > 0 &&
      f.canopyRadiusFt > 0,
  );

  // Quick pre-pass for cells inside opaque buildings
  const insideBuilding = new Uint8Array(widthCells * heightCells);
  for (let cy = 0; cy < heightCells; cy++) {
    const wy = (cy + 0.5) * cellSizeFt;
    for (let cx = 0; cx < widthCells; cx++) {
      const wx = (cx + 0.5) * cellSizeFt;
      const idx = cy * widthCells + cx;
      for (const caster of polyCasters) {
        if (
          wx >= caster.minX &&
          wx <= caster.maxX &&
          wy >= caster.minY &&
          wy <= caster.maxY &&
          pointInPolygon({ x: wx, y: wy }, caster.obstacle.points)
        ) {
          insideBuilding[idx] = 1;
          break;
        }
      }
    }
  }

  let minH = Infinity;
  let maxH = -Infinity;

  for (let cy = 0; cy < heightCells; cy++) {
    const wy = (cy + 0.5) * cellSizeFt;
    for (let cx = 0; cx < widthCells; cx++) {
      const wx = (cx + 0.5) * cellSizeFt;
      const idx = cy * widthCells + cx;

      if (insideBuilding[idx]) {
        hours[idx] = 0;
        continue;
      }

      let cellSun = 0;

      for (let r = 0; r < rays.length; r++) {
        const ray = rays[r];
        let transmission = 1.0;

        // 1. Check extruded polygon obstacles (house, porch, fences)
        for (let k = 0; k < polyCasters.length; k++) {
          const caster = polyCasters[k];
          const maxShadowDist = caster.obstacle.heightFt / ray.tanAlt;

          // Coarse AABB rejection
          const ex = wx + ray.dx * maxShadowDist;
          const ey = wy + ray.dy * maxShadowDist;
          if (
            Math.max(wx, ex) < caster.minX ||
            Math.min(wx, ex) > caster.maxX ||
            Math.max(wy, ey) < caster.minY ||
            Math.min(wy, ey) > caster.maxY
          ) {
            continue;
          }

          const hitT = rayPolygonMaxDistance(
            wx,
            wy,
            ray.dx,
            ray.dy,
            caster.obstacle.points,
          );
          if (hitT !== null && hitT <= maxShadowDist) {
            transmission = 0;
            break;
          }
        }

        if (transmission === 0) continue;

        // 2. Check existing trees (canopy dome/cylinder with trunk clearance)
        for (let tIdx = 0; tIdx < activeTrees.length; tIdx++) {
          const tree = activeTrees[tIdx];
          const tox = tree.center.x - wx;
          const toy = tree.center.y - wy;
          const proj = tox * ray.dx + toy * ray.dy;

          const trunkClearance = tree.stratum === 'Tree' ? tree.heightFt * 0.28 : 0;
          const canopyTop = tree.heightFt;
          const maxDist = canopyTop / ray.tanAlt + tree.canopyRadiusFt;

          if (proj < -tree.canopyRadiusFt || proj > maxDist) continue;

          const perpSq = tox * tox + toy * toy - proj * proj;
          const rSq = tree.canopyRadiusFt * tree.canopyRadiusFt;
          if (perpSq <= rSq) {
            const chordHalf = Math.sqrt(Math.max(0, rSq - perpSq));
            const tEnter = Math.max(0, proj - chordHalf);
            const tExit = proj + chordHalf;
            if (tExit > 0) {
              const zEnter = tEnter * ray.tanAlt;
              const zExit = tExit * ray.tanAlt;
              if (zExit >= trunkClearance && zEnter <= canopyTop) {
                // Dappled trees let ~42% effective direct sun through; opaque evergreens block ~88%
                const treePass = tree.transmission === 'Dappled' ? 0.42 : 0.12;
                transmission = Math.min(transmission, treePass);
              }
            }
          }
        }

        cellSun += ray.weightHours * transmission;
      }

      // Apply manual Sun Map brush overrides (last stroke wins with soft radial blend)
      for (let s = 0; s < scenario.sunOverrides.length; s++) {
        const stroke = scenario.sunOverrides[s];
        const d = Math.hypot(wx - stroke.x, wy - stroke.y);
        if (d <= stroke.radiusFt) {
          const blend = d < stroke.radiusFt * 0.65 ? 1 : 1 - (d - stroke.radiusFt * 0.65) / (stroke.radiusFt * 0.35);
          cellSun = cellSun * (1 - blend) + stroke.hours * blend;
        }
      }

      hours[idx] = cellSun;
      if (cellSun < minH) minH = cellSun;
      if (cellSun > maxH) maxH = cellSun;
    }
  }

  return {
    widthCells,
    heightCells,
    cellSizeFt,
    hours,
    minHours: minH === Infinity ? 0 : minH,
    maxHours: maxH === -Infinity ? 8 : maxH,
  };
}

export function sampleSunAtPoint(grid: SunMapGrid, xFt: number, yFt: number): number {
  const cx = Math.max(0, Math.min(grid.widthCells - 1, Math.floor(xFt / grid.cellSizeFt)));
  const cy = Math.max(0, Math.min(grid.heightCells - 1, Math.floor(yFt / grid.cellSizeFt)));
  return grid.hours[cy * grid.widthCells + cx] ?? 0;
}

/**
 * Evaluates Canopy Sun Exposure across a plant's mature canopy footprint
 * (center + 8 perimeter points at 75% radius) and flags mixed-sun straddling.
 */
export function evaluateCanopySunExposure(
  grid: SunMapGrid,
  xFt: number,
  yFt: number,
  matureWidthFt: number,
): CanopySunExposure {
  const radius = matureWidthFt / 2;
  const sampleRadius = radius * 0.72;
  const samples: number[] = [sampleSunAtPoint(grid, xFt, yFt)];

  if (sampleRadius >= 0.6) {
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      samples.push(
        sampleSunAtPoint(
          grid,
          xFt + Math.cos(angle) * sampleRadius,
          yFt + Math.sin(angle) * sampleRadius,
        ),
      );
    }
  }

  let sum = 0;
  let minH = Infinity;
  let maxH = -Infinity;
  const bandSet = new Set<SunBand>();

  for (const h of samples) {
    sum += h;
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
    bandSet.add(classifySunBand(h));
  }

  const avgHours = sum / samples.length;
  const bandsSpanned = Array.from(bandSet);
  const isMixedSun = bandsSpanned.length > 1 && maxH - minH >= 1.5;

  return {
    avgHours,
    minHours: minH,
    maxHours: maxH,
    primaryBand: classifySunBand(avgHours),
    isMixedSun,
    bandsSpanned,
  };
}

/**
 * Maps daily sun hours (0..10+) to an RGB color for continuous heatmap or horticultural bands.
 */
export function sunHoursToRgb(hours: number, mode: 'heatmap' | 'bands'): [number, number, number] {
  if (mode === 'bands') {
    const band = classifySunBand(hours);
    switch (band) {
      case 'Full Shade':
        return [54, 78, 126];
      case 'Part Shade':
        return [64, 138, 148];
      case 'Part Sun':
        return [222, 160, 56];
      case 'Full Sun':
        return [240, 206, 84];
    }
  }

  // Smooth botanical-drafting heatmap: Indigo (0h) -> Slate Teal (3h) -> Warm Amber (5.5h) -> Sunlit Gold (8.5h+)
  const stops: Array<{ h: number; rgb: [number, number, number] }> = [
    { h: 0.0, rgb: [40, 56, 102] },
    { h: 2.5, rgb: [58, 102, 134] },
    { h: 4.0, rgb: [86, 152, 142] },
    { h: 5.5, rgb: [212, 164, 72] },
    { h: 7.5, rgb: [238, 198, 78] },
    { h: 10.0, rgb: [248, 224, 118] },
  ];

  const clamped = Math.max(0, Math.min(10, hours));
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (clamped >= a.h && clamped <= b.h) {
      const t = (clamped - a.h) / (b.h - a.h);
      return [
        Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t),
        Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t),
        Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t),
      ];
    }
  }
  return stops[stops.length - 1].rgb;
}
