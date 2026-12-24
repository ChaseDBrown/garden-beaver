import type {
  DesignScenario,
  ExistingFeature,
  MeasurementRuler,
  PlantPlacement,
  PlantSpecies,
  SiteBase,
  UnitSystem,
  VerticalStratum,
} from '../types/domain';
import { formatLength, CUFT_TO_CUM, formatMulchBulk } from '../utils/units';
import { bedAreaSqFt, distance, estimateMulch } from './geometry';
import { computeRulerMetrics, formatRulerReadout, resolveRulerDisplayLabel } from './rulers';

export const SCHEDULE_STRATUM_RANK: Record<VerticalStratum, number> = {
  Tree: 1,
  Shrub: 2,
  Perennial: 3,
  Groundcover: 4,
};

export interface PlantScheduleRow {
  species: PlantSpecies;
  quantity: number;
  bedNames: string[];
  /** Measured nearest-neighbor on-center spacing range (ft) when ≥ 2 instances are placed. */
  measuredSpacingFt?: {
    min: number;
    max: number;
  };
}

export interface BedMulchBreakdown {
  bedId: string;
  bedName: string;
  mulchType: string;
  mulchDepthInches: number;
  areaSqFt: number;
  cuFt: number;
  cuYd: number;
  cuM: number;
  bags2CuFt: number;
}

export interface PlantScheduleSummary {
  rows: PlantScheduleRow[];
  totalPlants: number;
  keptExistingFeatures: ExistingFeature[];
  removedExistingFeatures: ExistingFeature[];
  bedMulch: BedMulchBreakdown[];
  totalBedAreaSqFt: number;
  totalMulchCuFt: number;
  totalMulchCuYd: number;
  totalMulchCuM: number;
  totalMulchBags2CuFt: number;
  rulers: MeasurementRuler[];
}

export function formatScheduleSpacing(row: PlantScheduleRow, units: UnitSystem): string {
  if (!row.measuredSpacingFt) {
    return `${formatLength(row.species.matureWidthFt, units, 1)} o.c.`;
  }
  const { min, max } = row.measuredSpacingFt;
  if (Math.abs(max - min) < 0.15) {
    return `${formatLength((min + max) / 2, units, 1)} o.c.`;
  }
  return `${formatLength(min, units, 1)}–${formatLength(max, units, 1)} o.c.`;
}

function computeMeasuredSpacingFt(
  placements: readonly PlantPlacement[],
): { min: number; max: number } | undefined {
  if (placements.length < 2) return undefined;
  let min = Infinity;
  let max = 0;
  for (let i = 0; i < placements.length; i++) {
    let nearest = Infinity;
    for (let j = 0; j < placements.length; j++) {
      if (i === j) continue;
      const d = distance(placements[i]!, placements[j]!);
      if (d < nearest) nearest = d;
    }
    if (nearest < min) min = nearest;
    if (nearest > max) max = nearest;
  }
  if (!Number.isFinite(min)) return undefined;
  return { min, max };
}

/**
 * Aggregates placed plants by Plant Species, computes per-bed bulk mulch totals,
 * excludes kept Existing Features from purchase quantities, and surfaces Remove features.
 */
export function buildPlantSchedule(
  site: SiteBase,
  scenario: DesignScenario,
  speciesMap: ReadonlyMap<string, PlantSpecies>,
): PlantScheduleSummary {
  const bedNameById = new Map(scenario.gardenBeds.map((bed) => [bed.id, bed.name]));
  const grouped = new Map<
    string,
    {
      species: PlantSpecies;
      quantity: number;
      bedNames: Set<string>;
      placements: PlantPlacement[];
    }
  >();

  let totalPlants = 0;
  for (const placement of scenario.plantPlacements) {
    const species = speciesMap.get(placement.speciesId);
    if (!species) continue;
    totalPlants += 1;

    const bedName = placement.bedId
      ? (bedNameById.get(placement.bedId) ?? 'Outside Bed')
      : 'Outside Bed';
    const existing = grouped.get(species.id);
    if (existing) {
      existing.quantity += 1;
      existing.bedNames.add(bedName);
      existing.placements.push(placement);
    } else {
      grouped.set(species.id, {
        species,
        quantity: 1,
        bedNames: new Set([bedName]),
        placements: [placement],
      });
    }
  }

  const rows: PlantScheduleRow[] = Array.from(grouped.values())
    .map((entry) => ({
      species: entry.species,
      quantity: entry.quantity,
      bedNames: Array.from(entry.bedNames),
      measuredSpacingFt: computeMeasuredSpacingFt(entry.placements),
    }))
    .sort((a, b) => {
      const rankDiff =
        SCHEDULE_STRATUM_RANK[a.species.stratum] - SCHEDULE_STRATUM_RANK[b.species.stratum];
      if (rankDiff !== 0) return rankDiff;
      return a.species.commonName.localeCompare(b.species.commonName);
    });

  const keptExistingFeatures: ExistingFeature[] = [];
  const removedExistingFeatures: ExistingFeature[] = [];
  for (const feat of site.existingFeatures) {
    const status = scenario.featureStatuses[feat.id] ?? 'Keep';
    if (status === 'Remove') {
      removedExistingFeatures.push(feat);
    } else {
      keptExistingFeatures.push(feat);
    }
  }

  const bedMulch: BedMulchBreakdown[] = [];
  let totalBedAreaSqFt = 0;
  let totalMulchCuFt = 0;

  for (const bed of scenario.gardenBeds) {
    const areaSqFt = bedAreaSqFt(bed);
    const mulch = estimateMulch(areaSqFt, bed.mulchDepthInches);
    totalBedAreaSqFt += areaSqFt;
    totalMulchCuFt += mulch.cuFt;
    bedMulch.push({
      bedId: bed.id,
      bedName: bed.name,
      mulchType: bed.mulchType,
      mulchDepthInches: bed.mulchDepthInches,
      areaSqFt,
      ...mulch,
    });
  }

  return {
    rows,
    totalPlants,
    keptExistingFeatures,
    removedExistingFeatures,
    bedMulch,
    totalBedAreaSqFt,
    totalMulchCuFt,
    totalMulchCuYd: totalMulchCuFt / 27,
    totalMulchCuM: totalMulchCuFt * CUFT_TO_CUM,
    totalMulchBags2CuFt: totalMulchCuFt > 0 ? Math.max(1, Math.ceil(totalMulchCuFt / 2)) : 0,
    rulers: scenario.rulers ?? [],
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvRow(cells: readonly (string | number)[]): string {
  return cells.map(escapeCsvCell).join(',');
}

/**
 * Formats a Plant Schedule as RFC-4180 CSV for purchasing and installation,
 * including per-bed mulch summary and Existing Features marked Remove.
 */
export function formatPlantScheduleCsv(
  schedule: PlantScheduleSummary,
  site: SiteBase,
  scenario: DesignScenario,
  units: UnitSystem,
): string {
  const lines: string[] = [
    csvRow([
      'Code',
      'Common Name',
      'Botanical Name',
      'Vertical Stratum',
      'Quantity',
      'Mature Spread',
      'Spacing',
      'Sun Hours',
      'Garden Beds',
    ]),
  ];

  for (const row of schedule.rows) {
    lines.push(
      csvRow([
        row.species.code,
        row.species.commonName,
        row.species.botanicalName,
        row.species.stratum,
        row.quantity,
        formatLength(row.species.matureWidthFt, units, 1),
        formatScheduleSpacing(row, units),
        `${row.species.sunMinHours}-${row.species.sunMaxHours}h`,
        row.bedNames.join('; '),
      ]),
    );
  }

  lines.push('');
  lines.push(csvRow(['Property', site.propertyName, 'Design Scenario', scenario.name]));
  lines.push(csvRow(['Total Plants', schedule.totalPlants]));
  lines.push(
    csvRow([
      'Total Bulk Mulch',
      formatMulchBulk(schedule.totalMulchCuFt, units),
      `${schedule.totalMulchBags2CuFt} bags (2 cu ft)`,
    ]),
  );

  if (schedule.keptExistingFeatures.length > 0) {
    lines.push(
      csvRow([
        'Kept Existing Features (Excluded)',
        schedule.keptExistingFeatures.map((f) => f.name).join('; '),
      ]),
    );
  }

  for (const removed of schedule.removedExistingFeatures) {
    lines.push(
      csvRow([
        'Remove Existing Feature',
        removed.name,
        removed.stratum,
        formatLength(removed.canopyRadiusFt * 2, units, 1),
      ]),
    );
  }

  if (schedule.rulers.length > 0) {
    const speciesMap = new Map(schedule.rows.map((r) => [r.species.id, r.species]));
    lines.push('');
    lines.push(csvRow(['Spacing Measurement', 'Length / Clearance']));
    schedule.rulers.forEach((ruler, idx) => {
      const metrics = computeRulerMetrics(ruler, scenario.plantPlacements, speciesMap);
      lines.push(csvRow([resolveRulerDisplayLabel(ruler, idx), formatRulerReadout(metrics, units)]));
    });
  }

  return `${lines.join('\n')}\n`;
}
