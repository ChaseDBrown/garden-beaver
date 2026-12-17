import {
  ClearanceSettings,
  ClearanceViolation,
  DesignScenario,
  PlacementDiagnostics,
  PlantSpecies,
  SiteBase,
  SpacingMode,
  SunMapGrid,
  VerticalStratum,
} from '../types';
import {
  distance,
  distancePointToPolygonEdges,
  pointInBed,
  pointInPolygon,
  signedDistanceToPolygon,
} from './geometry';
import { evaluateCanopySunExposure } from './solarEngine';

function strataCanCollide(a: VerticalStratum, b: VerticalStratum): boolean {
  if (a === b) return true;
  // Groundcovers and Perennials live beneath Trees and tall Shrubs without collision errors;
  // only check Shrub <-> Tree trunk/same-stratum pairs strictly, and keep Groundcover <-> Perennial separate
  if ((a === 'Groundcover' && (b === 'Tree' || b === 'Shrub')) || (b === 'Groundcover' && (a === 'Tree' || a === 'Shrub'))) {
    return false;
  }
  if ((a === 'Perennial' && b === 'Tree') || (b === 'Perennial' && a === 'Tree')) {
    return false;
  }
  // Shrubs and perennials at the same elevation compete for horizontal space
  if ((a === 'Perennial' && b === 'Shrub') || (b === 'Perennial' && a === 'Shrub')) {
    return true;
  }
  return false;
}

function requiredCenterDistance(rA: number, rB: number, mode: SpacingMode): number {
  const touch = rA + rB;
  switch (mode) {
    case 'Strict':
      return touch + Math.max(0.4, touch * 0.12);
    case 'Natural Touch':
      return touch * 0.96;
    case 'Massing Drift':
      return touch * 0.78;
  }
}

export function evaluateScenarioPlacements(
  site: SiteBase,
  scenario: DesignScenario,
  catalog: PlantSpecies[],
  sunMap: SunMapGrid,
  clearance: ClearanceSettings,
): Record<string, PlacementDiagnostics> {
  const speciesById = new Map(catalog.map((s) => [s.id, s]));
  const bedById = new Map(scenario.gardenBeds.map((b) => [b.id, b]));
  const result: Record<string, PlacementDiagnostics> = {};

  for (const pl of scenario.plantPlacements) {
    const species = speciesById.get(pl.speciesId);
    if (!species) continue;
    const bed = bedById.get(pl.bedId);
    const effectiveSpacingMode: SpacingMode =
      pl.spacingMode ?? bed?.defaultSpacingMode ?? 'Natural Touch';
    const radius = species.matureWidthFt / 2;
    const violations: ClearanceViolation[] = [];

    // 1. Canopy Sun Exposure
    const sunExposure = evaluateCanopySunExposure(
      sunMap,
      pl.x,
      pl.y,
      species.matureWidthFt,
    );

    if (sunExposure.avgHours < species.sunMinHours - 0.3) {
      violations.push({
        id: `${pl.id}-sun-low`,
        placementId: pl.id,
        kind: 'sunlight',
        severity: 'warning',
        message: `Too shady: canopy averages ${sunExposure.avgHours.toFixed(1)} hrs/day (needs ${species.sunMinHours}–${species.sunMaxHours} hrs).`,
      });
    } else if (sunExposure.avgHours > species.sunMaxHours + 0.4) {
      violations.push({
        id: `${pl.id}-sun-high`,
        placementId: pl.id,
        kind: 'sunlight',
        severity: 'warning',
        message: `Too sunny: canopy averages ${sunExposure.avgHours.toFixed(1)} hrs/day (prefers ${species.sunMinHours}–${species.sunMaxHours} hrs).`,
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

    // 2. Bed Containment
    if (bed && !pointInBed({ x: pl.x, y: pl.y }, bed)) {
      violations.push({
        id: `${pl.id}-out-of-bed`,
        placementId: pl.id,
        kind: 'out-of-bed',
        severity: 'warning',
        message: `Plant center sits outside "${bed.name}" (or inside a cutout).`,
      });
    }

    // 3. Foundation & Hardscape Clearances
    for (const obs of site.obstacles) {
      if (!obs.isFoundation && !obs.isHardscape) continue;
      const signedDist = signedDistanceToPolygon({ x: pl.x, y: pl.y }, obs.points);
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

    // 4. Property Line Clearance
    const insideLot = pointInPolygon({ x: pl.x, y: pl.y }, site.lotBoundary);
    const distToLotEdge = distancePointToPolygonEdges({ x: pl.x, y: pl.y }, site.lotBoundary);
    const lotNeed = radius + clearance.lotLineBufferFt;
    if (!insideLot || distToLotEdge < lotNeed - 0.05) {
      violations.push({
        id: `${pl.id}-lot-line`,
        placementId: pl.id,
        kind: 'lot-line',
        severity: 'warning',
        message: `Mature canopy crosses the property boundary clearance.`,
      });
    }

    // 5. Plant-to-Plant Spacing (respecting Vertical Strata!)
    for (const other of scenario.plantPlacements) {
      if (other.id === pl.id) continue;
      const otherSpecies = speciesById.get(other.speciesId);
      if (!otherSpecies) continue;
      if (!strataCanCollide(species.stratum, otherSpecies.stratum)) continue;

      const dist = distance({ x: pl.x, y: pl.y }, { x: other.x, y: other.y });
      const otherBed = bedById.get(other.bedId);
      const otherMode = other.spacingMode ?? otherBed?.defaultSpacingMode ?? 'Natural Touch';
      // Use the stricter of the two modes
      const rank: Record<SpacingMode, number> = {
        Strict: 3,
        'Natural Touch': 2,
        'Massing Drift': 1,
      };
      const pairMode = rank[effectiveSpacingMode] >= rank[otherMode] ? effectiveSpacingMode : otherMode;
      const minRequired = requiredCenterDistance(
        radius,
        otherSpecies.matureWidthFt / 2,
        pairMode,
      );

      if (dist < minRequired - 0.08) {
        violations.push({
          id: `${pl.id}-space-${other.id}`,
          placementId: pl.id,
          relatedPlacementId: other.id,
          kind: 'spacing',
          severity: 'warning',
          message: `Crowds ${otherSpecies.commonName} (${dist.toFixed(1)} ft apart; ${pairMode} needs ${minRequired.toFixed(1)} ft).`,
        });
      }
    }

    // 6. Existing Feature Collisions (Trees check trunk flare; existing Shrubs/Perennials check canopy spacing!)
    for (const feat of site.existingFeatures) {
      if ((scenario.featureStatuses[feat.id] ?? 'Keep') !== 'Keep') continue;
      const d = distance({ x: pl.x, y: pl.y }, feat.center);

      if (feat.stratum === 'Tree') {
        const trunkZone = feat.trunkRadiusFt + 1.0;
        if (d < trunkZone) {
          violations.push({
            id: `${pl.id}-trunk-${feat.id}`,
            placementId: pl.id,
            kind: 'spacing',
            severity: 'warning',
            message: `Too close to existing ${feat.name} trunk / root flare.`,
          });
        }
      } else if (strataCanCollide(species.stratum, feat.stratum)) {
        const minRequired = requiredCenterDistance(
          radius,
          feat.canopyRadiusFt,
          effectiveSpacingMode,
        );
        if (d < minRequired - 0.08) {
          violations.push({
            id: `${pl.id}-existing-${feat.id}`,
            placementId: pl.id,
            kind: 'spacing',
            severity: 'warning',
            message: `Crowds ${feat.name} (Fixed existing · ${d.toFixed(1)} ft apart; needs ${minRequired.toFixed(1)} ft, or mark Remove).`,
          });
        }
      }
    }

    // 7. Moisture / Slope Compatibility
    const slope = site.slopeZones.find((sz) => pointInPolygon({ x: pl.x, y: pl.y }, sz.points));
    const effectiveMoisture = bed?.moistureOverride ?? slope?.drainage ?? 'Medium';
    if (!species.moisture.includes(effectiveMoisture)) {
      violations.push({
        id: `${pl.id}-moisture`,
        placementId: pl.id,
        kind: 'moisture',
        severity: 'warning',
        message: `Drainage mismatch: site/bed is ${effectiveMoisture}, but ${species.commonName} prefers ${species.moisture.join('/')}.`,
      });
    }

    // 8. USDA Hardiness Zone Compatibility
    if (site.usdaZone < species.zoneMin || site.usdaZone > species.zoneMax) {
      violations.push({
        id: `${pl.id}-zone`,
        placementId: pl.id,
        kind: 'hardiness',
        severity: 'warning',
        message: `Hardiness mismatch: property is Zone ${site.usdaZone}${site.usdaSubzone} (plant rated Zones ${species.zoneMin}–${species.zoneMax}).`,
      });
    }

    result[pl.id] = {
      placementId: pl.id,
      sunExposure,
      violations,
      effectiveSpacingMode,
    };
  }

  return result;
}
