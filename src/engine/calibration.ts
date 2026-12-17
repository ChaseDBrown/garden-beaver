import type { DesignScenario, Point, ScaleCalibration, SiteBase } from '../types/domain';
import { distance } from './geometry';

export interface CalibrationMetrics {
  measuredSpanFt: number;
  scaleFactor: number;
}

export function computeCalibrationMetrics(calibration: ScaleCalibration): CalibrationMetrics {
  const measuredSpanFt = distance(calibration.p1, calibration.p2);
  if (
    !Number.isFinite(measuredSpanFt) ||
    measuredSpanFt <= 1e-6 ||
    !Number.isFinite(calibration.knownDistanceFt) ||
    calibration.knownDistanceFt <= 0
  ) {
    return {
      measuredSpanFt: Number.isFinite(measuredSpanFt) ? measuredSpanFt : 0,
      scaleFactor: 1,
    };
  }
  return {
    measuredSpanFt,
    scaleFactor: calibration.knownDistanceFt / measuredSpanFt,
  };
}

export function scalePointBy(pt: Point, factor: number): Point {
  return {
    x: pt.x * factor,
    y: pt.y * factor,
  };
}

export function applyScaleCalibrationToSite(
  site: SiteBase,
  targetDistanceFt?: number,
): SiteBase {
  const effectiveCalibration: ScaleCalibration =
    targetDistanceFt !== undefined
      ? { ...site.calibration, knownDistanceFt: targetDistanceFt }
      : site.calibration;

  const { scaleFactor } = computeCalibrationMetrics(effectiveCalibration);
  if (Math.abs(scaleFactor - 1) <= 1e-6) {
    return targetDistanceFt !== undefined
      ? { ...site, calibration: effectiveCalibration }
      : site;
  }

  return {
    ...site,
    lotWidthFt: site.lotWidthFt * scaleFactor,
    lotHeightFt: site.lotHeightFt * scaleFactor,
    calibration: {
      p1: scalePointBy(effectiveCalibration.p1, scaleFactor),
      p2: scalePointBy(effectiveCalibration.p2, scaleFactor),
      knownDistanceFt: effectiveCalibration.knownDistanceFt,
    },
    lotBoundary: site.lotBoundary.map((pt) => scalePointBy(pt, scaleFactor)),
    obstacles: site.obstacles.map((obs) => ({
      ...obs,
      points: obs.points.map((pt) => scalePointBy(pt, scaleFactor)),
    })),
    existingFeatures: site.existingFeatures.map((feat) => ({
      ...feat,
      center: scalePointBy(feat.center, scaleFactor),
      canopyRadiusFt: feat.canopyRadiusFt * scaleFactor,
      trunkRadiusFt: feat.trunkRadiusFt * scaleFactor,
    })),
    slopeZones: site.slopeZones.map((zone) => ({
      ...zone,
      points: zone.points.map((pt) => scalePointBy(pt, scaleFactor)),
    })),
    sitePhotos: site.sitePhotos.map((photo) => ({
      ...photo,
      position: scalePointBy(photo.position, scaleFactor),
    })),
  };
}

export function scaleScenarioCoordinates(scenario: DesignScenario, factor: number): DesignScenario {
  if (Math.abs(factor - 1) <= 1e-6) return scenario;
  return {
    ...scenario,
    gardenBeds: scenario.gardenBeds.map((bed) => ({
      ...bed,
      vertices: bed.vertices.map((v) => ({
        ...v,
        x: v.x * factor,
        y: v.y * factor,
      })),
      cutouts: bed.cutouts.map((ring) => ring.map((pt) => scalePointBy(pt, factor))),
    })),
    plantPlacements: scenario.plantPlacements.map((p) => ({
      ...p,
      x: p.x * factor,
      y: p.y * factor,
    })),
    sunOverrides: scenario.sunOverrides.map((ov) => ({
      ...ov,
      x: ov.x * factor,
      y: ov.y * factor,
      radiusFt: ov.radiusFt * factor,
    })),
  };
}

/**
 * Estimates North American USDA Plant Hardiness Zone (3a–11b) from latitude.
 */
export function deriveUsdaZoneFromLatitude(latitude: number): {
  usdaZone: number;
  usdaSubzone: 'a' | 'b';
} {
  const absLat = Number.isFinite(latitude) ? Math.abs(latitude) : 35.78;
  const rawZone = 11.4 - (absLat - 24) * 0.27;
  const clamped = Math.max(3, Math.min(11.99, rawZone));
  const usdaZone = Math.floor(clamped);
  const usdaSubzone = clamped - usdaZone >= 0.5 ? 'b' : 'a';
  return { usdaZone, usdaSubzone };
}
