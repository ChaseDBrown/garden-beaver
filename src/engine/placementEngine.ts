import type {
  ClearanceSettings,
  ClearanceViolation,
  DesignScenario,
  GardenBed,
  MoistureLevel,
  PlacementDiagnostics,
  PlantPlacement,
  PlantSpecies,
  Point,
  SiteBase,
  SlopeDrainage,
  SpacingMode,
  SunMapGrid,
  VerticalStratum,
} from '../types/domain';
import {
  distance,
  distancePointToPolygonEdges,
  pointInBed,
  pointInPolygon,
  signedDistanceToPolygon,
} from './geometry';
import { evaluateCanopySunExposure } from './solarEngine';

const SPACING_MODE_RANK: Record<SpacingMode, number> = {
  'Massing Drift': 1,
  'Natural Touch': 2,
  Strict: 3,
};

/** Maps canonical SlopeZone drainage ('Dry' | 'Average' | 'Wet') to PlantSpecies moisture ('Dry' | 'Medium' | 'Wet'). */
export function mapSlopeDrainageToMoisture(drainage: SlopeDrainage): MoistureLevel {
  return drainage === 'Average' ? 'Medium' : drainage;
}

/** Returns true when two Vertical Strata compete horizontally and require spacing enforcement. */
export function strataCanCollide(a: VerticalStratum, b: VerticalStratum): boolean {
  if (a === b) return true;
  if ((a === 'Perennial' && b === 'Shrub') || (a === 'Shrub' && b === 'Perennial')) {
    return true;
  }
  return false;
}

export interface ClearanceThresholds {
  minimalFt: number;
  idealFt: number;
}

/** Computes Minimal and Ideal center-to-center distances (ft) for two mature radii under a Spacing Mode. */
export function requiredClearanceDistances(
  rA: number,
  rB: number,
  mode: SpacingMode,
): ClearanceThresholds {
  const touch = rA + rB;
  switch (mode) {
    case 'Strict':
      return {
        minimalFt: touch,
        idealFt: touch + Math.max(0.4, touch * 0.12),
      };
    case 'Natural Touch':
      return {
        minimalFt: touch * 0.85,
        idealFt: touch * 0.96,
      };
    case 'Massing Drift':
      return {
        minimalFt: touch * 0.65,
        idealFt: touch * 0.78,
      };
  }
}

/** Computes Ideal center-to-center distance (ft) for two mature radii under a Spacing Mode. */
export function requiredCenterDistance(rA: number, rB: number, mode: SpacingMode): number {
  return requiredClearanceDistances(rA, rB, mode).idealFt;
}

/** Resolves effective Minimal and Ideal thresholds (ft) for a pair, applying stricter-wins custom overrides. */
export function effectivePairClearance(
  rA: number,
  rB: number,
  mode: SpacingMode,
  minClearanceAFt?: number,
  minClearanceBFt?: number,
): ClearanceThresholds {
  const modeThresholds = requiredClearanceDistances(rA, rB, mode);
  const touch = rA + rB;
  const minA = minClearanceAFt !== undefined ? touch + minClearanceAFt : modeThresholds.minimalFt;
  const minB = minClearanceBFt !== undefined ? touch + minClearanceBFt : modeThresholds.minimalFt;
  const minimalFt = Math.max(minA, minB);
  const idealFt = Math.max(modeThresholds.idealFt, minimalFt);
  return { minimalFt, idealFt };
}

/** Returns the first GardenBed containing a point (excluding cutouts), if any. */
export function findContainingBed(
  pt: Point,
  gardenBeds: readonly GardenBed[],
): GardenBed | undefined {
  return gardenBeds.find((bed) => pointInBed(pt, bed));
}

function stricterSpacingMode(a: SpacingMode, b: SpacingMode): SpacingMode {
  return SPACING_MODE_RANK[a] >= SPACING_MODE_RANK[b] ? a : b;
}

function evaluateSinglePlacement(
  pl: PlantPlacement,
  species: PlantSpecies,
  bed: GardenBed | undefined,
  site: SiteBase,
  scenario: DesignScenario,
  speciesById: ReadonlyMap<string, PlantSpecies>,
  bedById: ReadonlyMap<string, GardenBed>,
  sunMap: SunMapGrid,
  clearance: ClearanceSettings,
): PlacementDiagnostics {
  const effectiveSpacingMode: SpacingMode =
    pl.spacingMode ?? bed?.defaultSpacingMode ?? 'Natural Touch';
  const radius = species.matureWidthFt / 2;
  const pt: Point = { x: pl.x, y: pl.y };
  const violations: ClearanceViolation[] = [];

  // 1. Canopy Sun Exposure across mature canopy footprint
  const sunExposure = evaluateCanopySunExposure(sunMap, pt, species.matureWidthFt);

  if (sunExposure.avgHours < species.sunMinHours - 0.3) {
    violations.push({
      id: `${pl.id}-sun-low`,
      placementId: pl.id,
      kind: 'sunlight',
      severity: 'warning',
      message: `Too shady: Canopy Sun Exposure averages ${sunExposure.avgHours.toFixed(1)} hrs/day (needs ${species.sunMinHours}–${species.sunMaxHours} hrs).`,
    });
  } else if (sunExposure.avgHours > species.sunMaxHours + 0.4) {
    violations.push({
      id: `${pl.id}-sun-high`,
      placementId: pl.id,
      kind: 'sunlight',
      severity: 'warning',
      message: `Too sunny: Canopy Sun Exposure averages ${sunExposure.avgHours.toFixed(1)} hrs/day (prefers ${species.sunMinHours}–${species.sunMaxHours} hrs).`,
    });
  }

  if (sunExposure.isMixedSun) {
    violations.push({
      id: `${pl.id}-mixed-sun`,
      placementId: pl.id,
      kind: 'mixed-sun',
      severity: 'info',
      message: `Mixed sun across canopy (${sunExposure.minHours.toFixed(1)}–${sunExposure.maxHours.toFixed(1)} hrs; spans ${sunExposure.bandsSpanned.join(' & ')}).`,
    });
  }

  // 2. Garden Bed containment (outer curve minus cutouts)
  if (!bed || !pointInBed(pt, bed)) {
    violations.push({
      id: `${pl.id}-out-of-bed`,
      placementId: pl.id,
      kind: 'out-of-bed',
      severity: 'warning',
      message: bed
        ? `Plant center sits outside "${bed.name}" (or inside a cutout).`
        : 'Plant center sits outside any Garden Bed.',
    });
  }

  // 3. Foundation & Hardscape Clearance Buffers
  for (const obs of site.obstacles) {
    if (!obs.isFoundation && !obs.isHardscape) continue;
    const signedDist = signedDistanceToPolygon(pt, obs.points);
    if (obs.isFoundation) {
      const needed = radius + clearance.foundationBufferFt;
      if (signedDist < needed - 0.05) {
        const shortfall = needed - signedDist;
        violations.push({
          id: `${pl.id}-foundation-${obs.id}`,
          placementId: pl.id,
          kind: 'foundation',
          severity: 'warning',
          message: `Mature canopy encroaches within ${clearance.foundationBufferFt.toFixed(1)} ft foundation buffer of ${obs.name} (short by ${shortfall.toFixed(1)} ft).`,
        });
      }
    } else if (obs.isHardscape) {
      const needed = radius + clearance.hardscapeBufferFt;
      if (signedDist < needed - 0.05) {
        const overhang = needed - signedDist;
        violations.push({
          id: `${pl.id}-hardscape-${obs.id}`,
          placementId: pl.id,
          kind: 'hardscape',
          severity: 'warning',
          message: `Mature canopy overhangs ${obs.name} by ${overhang.toFixed(1)} ft.`,
        });
      }
    }
  }

  // 4. Property Boundary (Lot-Line) Clearance
  const insideLot = pointInPolygon(pt, site.lotBoundary);
  const distToLotEdge = distancePointToPolygonEdges(pt, site.lotBoundary);
  const lotNeed = radius + clearance.lotLineBufferFt;
  if (!insideLot || distToLotEdge < lotNeed - 0.05) {
    violations.push({
      id: `${pl.id}-lot-line`,
      placementId: pl.id,
      kind: 'lot-line',
      severity: 'warning',
      message: `Mature canopy crosses the property boundary clearance (${clearance.lotLineBufferFt.toFixed(1)} ft buffer).`,
    });
  }

  // 5. Plant-to-Plant Spacing (Vertical Stratum-aware)
  for (const other of scenario.plantPlacements) {
    if (other.id === pl.id) continue;
    const otherSpecies = speciesById.get(other.speciesId);
    if (!otherSpecies || !strataCanCollide(species.stratum, otherSpecies.stratum)) continue;

    const dist = distance(pt, { x: other.x, y: other.y });
    const otherBed = bedById.get(other.bedId);
    const otherMode = other.spacingMode ?? otherBed?.defaultSpacingMode ?? 'Natural Touch';
    const pairMode = stricterSpacingMode(effectiveSpacingMode, otherMode);
    const { minimalFt, idealFt } = effectivePairClearance(
      radius,
      otherSpecies.matureWidthFt / 2,
      pairMode,
      pl.minClearanceFt,
      other.minClearanceFt,
    );

    if (dist < minimalFt - 0.08) {
      violations.push({
        id: `${pl.id}-space-${other.id}`,
        placementId: pl.id,
        relatedPlacementId: other.id,
        kind: 'spacing',
        severity: 'warning',
        message: `Crowds ${otherSpecies.commonName} (${dist.toFixed(1)} ft apart; ${pairMode} minimal is ${minimalFt.toFixed(1)} ft).`,
      });
    } else if (dist < idealFt - 0.08) {
      violations.push({
        id: `${pl.id}-space-${other.id}`,
        placementId: pl.id,
        relatedPlacementId: other.id,
        kind: 'spacing',
        severity: 'info',
        message: `Below ideal clearance to ${otherSpecies.commonName} (${dist.toFixed(1)} ft apart; ${pairMode} minimal ${minimalFt.toFixed(1)} ft, ideal ${idealFt.toFixed(1)} ft).`,
      });
    }
  }

  // 6. Kept Existing Features (trunk flare for Trees; canopy spacing for competing strata)
  for (const feat of site.existingFeatures) {
    if ((scenario.featureStatuses[feat.id] ?? 'Keep') !== 'Keep') continue;
    const d = distance(pt, feat.center);

    if (feat.stratum === 'Tree' && d < feat.trunkRadiusFt + 1.0) {
      violations.push({
        id: `${pl.id}-trunk-${feat.id}`,
        placementId: pl.id,
        kind: 'spacing',
        severity: 'warning',
        message: `Too close to existing ${feat.name} trunk / root flare.`,
      });
    }

    if (strataCanCollide(species.stratum, feat.stratum)) {
      const modeThresholds = requiredClearanceDistances(
        radius,
        feat.canopyRadiusFt,
        effectiveSpacingMode,
      );
      const touch = radius + feat.canopyRadiusFt;
      const minimalFt =
        pl.minClearanceFt !== undefined ? touch + pl.minClearanceFt : modeThresholds.minimalFt;
      const idealFt = Math.max(modeThresholds.idealFt, minimalFt);

      if (d < minimalFt - 0.08) {
        violations.push({
          id: `${pl.id}-existing-${feat.id}`,
          placementId: pl.id,
          kind: 'spacing',
          severity: 'warning',
          message: `Crowds ${feat.name} (Fixed existing · ${d.toFixed(1)} ft apart; minimal ${minimalFt.toFixed(1)} ft, or mark Remove).`,
        });
      } else if (d < idealFt - 0.08) {
        violations.push({
          id: `${pl.id}-existing-${feat.id}`,
          placementId: pl.id,
          kind: 'spacing',
          severity: 'info',
          message: `Below ideal clearance to ${feat.name} (Fixed existing · ${d.toFixed(1)} ft apart; minimal ${minimalFt.toFixed(1)} ft, ideal ${idealFt.toFixed(1)} ft).`,
        });
      }
    }
  }

  // 7. Moisture / Slope Zone Compatibility (SlopeZone drainage Average -> Medium)
  const slope = site.slopeZones.find((sz) => pointInPolygon(pt, sz.points));
  const effectiveMoisture: MoistureLevel =
    bed?.moistureOverride ?? (slope ? mapSlopeDrainageToMoisture(slope.drainage) : 'Medium');
  if (!species.moisture.includes(effectiveMoisture)) {
    violations.push({
      id: `${pl.id}-moisture`,
      placementId: pl.id,
      kind: 'moisture',
      severity: 'warning',
      message: `Moisture mismatch: ${bed?.moistureOverride ? 'bed override' : 'Slope Zone'} is ${effectiveMoisture}, but ${species.commonName} prefers ${species.moisture.join('/')}.`,
    });
  }

  // 8. USDA Hardiness Zone Compatibility
  if (site.usdaZone < species.zoneMin || site.usdaZone > species.zoneMax) {
    violations.push({
      id: `${pl.id}-zone`,
      placementId: pl.id,
      kind: 'hardiness',
      severity: 'warning',
      message: `Hardiness mismatch: property is Zone ${site.usdaZone}${site.usdaSubzone} (${species.commonName} rated Zones ${species.zoneMin}–${species.zoneMax}).`,
    });
  }

  return {
    placementId: pl.id,
    sunExposure,
    violations,
    effectiveSpacingMode,
  };
}

/** Evaluates every PlantPlacement in a DesignScenario non-blockingly against all site & horticultural constraints. */
export function evaluateScenarioPlacements(
  site: SiteBase,
  scenario: DesignScenario,
  catalog: readonly PlantSpecies[],
  sunMap: SunMapGrid,
  clearance: ClearanceSettings,
): Record<string, PlacementDiagnostics> {
  const speciesById = new Map(catalog.map((s) => [s.id, s]));
  const bedById = new Map(scenario.gardenBeds.map((b) => [b.id, b]));
  const result: Record<string, PlacementDiagnostics> = {};

  for (const pl of scenario.plantPlacements) {
    const species = speciesById.get(pl.speciesId);
    if (!species) continue;
    const bed = pl.bedId ? bedById.get(pl.bedId) : undefined;
    result[pl.id] = evaluateSinglePlacement(
      pl,
      species,
      bed,
      site,
      scenario,
      speciesById,
      bedById,
      sunMap,
      clearance,
    );
  }

  return result;
}
