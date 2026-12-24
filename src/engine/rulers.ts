import type {
  MeasurementRuler,
  PlantPlacement,
  PlantSpecies,
  Point,
  UnitSystem,
} from '../types/domain';
import { formatLength, FT_TO_M } from '../utils/units';
import { distance } from './geometry';

export interface RulerMetrics {
  lengthFt: number;
  angleDeg: number;
  mid: Point;
  startPlacement?: PlantPlacement;
  endPlacement?: PlantPlacement;
  startSpecies?: PlantSpecies;
  endSpecies?: PlantSpecies;
  /**
   * Edge-to-edge canopy clearance in feet when both endpoints are linked to
   * distinct placed plants (positive = gap, negative = overlap, 0 = touching).
   */
  canopyGapFt?: number;
}

export interface RulerTick {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isMajor: boolean;
}

export function resolveRulerDisplayLabel(
  ruler: Pick<MeasurementRuler, 'label'>,
  index: number,
): string {
  const trimmed = ruler.label?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : `Ruler ${index + 1}`;
}

export function computeRulerMetrics(
  ruler: MeasurementRuler,
  placements: readonly PlantPlacement[],
  speciesMap: ReadonlyMap<string, PlantSpecies>,
): RulerMetrics {
  const lengthFt = distance(ruler.p1, ruler.p2);
  const dx = ruler.p2.x - ruler.p1.x;
  const dy = ruler.p2.y - ruler.p1.y;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const mid: Point = {
    x: (ruler.p1.x + ruler.p2.x) / 2,
    y: (ruler.p1.y + ruler.p2.y) / 2,
  };

  const startPlacement = ruler.startPlacementId
    ? placements.find((p) => p.id === ruler.startPlacementId)
    : undefined;
  const endPlacement = ruler.endPlacementId
    ? placements.find((p) => p.id === ruler.endPlacementId)
    : undefined;
  const startSpecies = startPlacement ? speciesMap.get(startPlacement.speciesId) : undefined;
  const endSpecies = endPlacement ? speciesMap.get(endPlacement.speciesId) : undefined;

  let canopyGapFt: number | undefined;
  if (
    startPlacement &&
    endPlacement &&
    startPlacement.id !== endPlacement.id &&
    startSpecies &&
    endSpecies
  ) {
    const r1 = Math.max(0.45, startSpecies.matureWidthFt / 2);
    const r2 = Math.max(0.45, endSpecies.matureWidthFt / 2);
    canopyGapFt = lengthFt - (r1 + r2);
  }

  return {
    lengthFt,
    angleDeg,
    mid,
    startPlacement,
    endPlacement,
    startSpecies,
    endSpecies,
    canopyGapFt,
  };
}

export function formatRulerGapSummary(canopyGapFt: number, units: UnitSystem): string {
  const absGap = Math.abs(canopyGapFt);
  if (absGap < 0.05) {
    return 'touching';
  }
  if (canopyGapFt > 0) {
    return `${formatLength(absGap, units, 1)} gap`;
  }
  return `${formatLength(absGap, units, 1)} overlap`;
}

export function formatRulerReadout(metrics: RulerMetrics, units: UnitSystem): string {
  const lenText = formatLength(metrics.lengthFt, units, 1);
  if (metrics.canopyGapFt === undefined) {
    return lenText;
  }
  return `${lenText} · ${formatRulerGapSummary(metrics.canopyGapFt, units)}`;
}

export function computeRulerTicks(
  p1: Point,
  p2: Point,
  units: UnitSystem,
  options?: { majorTickLenFt?: number; minorTickLenFt?: number; maxTicks?: number },
): RulerTick[] {
  const len = distance(p1, p2);
  if (len < 0.25) return [];

  const ux = (p2.x - p1.x) / len;
  const uy = (p2.y - p1.y) / len;
  // Perpendicular normal
  const nx = -uy;
  const ny = ux;

  const isMetric = units === 'metric';
  const lenDisplay = isMetric ? len * FT_TO_M : len;

  // Choose readable spacing so rulers never get cluttered
  let minorStepDisplay = isMetric ? 0.25 : 0.5;
  let majorEvery = isMetric ? 4 : 2;
  if (lenDisplay > 24) {
    minorStepDisplay = isMetric ? 1 : 2;
    majorEvery = isMetric ? 5 : 5;
  } else if (lenDisplay > 12) {
    minorStepDisplay = isMetric ? 0.5 : 1;
    majorEvery = isMetric ? 2 : 2;
  }

  const stepFt = isMetric ? minorStepDisplay / FT_TO_M : minorStepDisplay;
  const maxTicks = options?.maxTicks ?? 120;
  const count = Math.min(maxTicks, Math.floor(len / stepFt));
  const majorHalf = options?.majorTickLenFt ?? 0.65;
  const minorHalf = options?.minorTickLenFt ?? 0.34;

  const ticks: RulerTick[] = [];
  for (let i = 1; i <= count; i++) {
    const d = i * stepFt;
    if (len - d < stepFt * 0.15) continue;
    const isMajor = i % majorEvery === 0;
    const half = isMajor ? majorHalf : minorHalf;
    const cx = p1.x + ux * d;
    const cy = p1.y + uy * d;
    ticks.push({
      x1: cx - nx * half,
      y1: cy - ny * half,
      x2: cx + nx * half,
      y2: cy + ny * half,
      isMajor,
    });
  }
  return ticks;
}

export function findSnapPlantCenter(
  pt: Point,
  placements: readonly PlantPlacement[],
  maxDistFt = 1.6,
): PlantPlacement | null {
  let best: PlantPlacement | null = null;
  let bestDist = maxDistFt;
  for (const pl of placements) {
    const d = distance(pt, pl);
    if (d <= bestDist) {
      bestDist = d;
      best = pl;
    }
  }
  return best;
}
