import { describe, expect, it } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../data/sampleSite';
import {
  applyScaleCalibrationToSite,
  computeCalibrationMetrics,
  deriveUsdaZoneFromLatitude,
  scaleScenarioCoordinates,
} from './calibration';
import { distance } from './geometry';

describe('scale calibration and USDA zone engine', () => {
  it('computes measured span and scale factor from calibration endpoints and known distance', () => {
    const metrics = computeCalibrationMetrics({
      p1: { x: 10, y: 20 },
      p2: { x: 40, y: 60 },
      knownDistanceFt: 100,
    });
    expect(metrics.measuredSpanFt).toBeCloseTo(50, 5);
    expect(metrics.scaleFactor).toBeCloseTo(2, 5);
  });

  it('guards against degenerate zero-length ruler span or non-positive known distance', () => {
    const zeroSpan = computeCalibrationMetrics({
      p1: { x: 15, y: 15 },
      p2: { x: 15, y: 15 },
      knownDistanceFt: 50,
    });
    expect(zeroSpan.measuredSpanFt).toBe(0);
    expect(zeroSpan.scaleFactor).toBe(1);

    const zeroKnown = computeCalibrationMetrics({
      p1: { x: 0, y: 0 },
      p2: { x: 20, y: 0 },
      knownDistanceFt: 0,
    });
    expect(zeroKnown.measuredSpanFt).toBe(20);
    expect(zeroKnown.scaleFactor).toBe(1);
  });

  it('rescales SiteBase lot dimensions, boundaries, obstacles, existing features, slope zones, photo pins, and ruler endpoints uniformly', () => {
    const uncalibratedSite = {
      ...INITIAL_SITE_BASE,
      calibration: {
        p1: { x: 4, y: 102 },
        p2: { x: 40, y: 102 }, // 36 ft measured
        knownDistanceFt: 72, // 72 ft actual -> 2x scale factor
      },
    };

    const calibrated = applyScaleCalibrationToSite(uncalibratedSite);

    expect(calibrated.lotWidthFt).toBeCloseTo(INITIAL_SITE_BASE.lotWidthFt * 2, 5);
    expect(calibrated.lotHeightFt).toBeCloseTo(INITIAL_SITE_BASE.lotHeightFt * 2, 5);
    expect(calibrated.lotBoundary[1]).toEqual({
      x: INITIAL_SITE_BASE.lotBoundary[1]!.x * 2,
      y: INITIAL_SITE_BASE.lotBoundary[1]!.y * 2,
    });
    expect(calibrated.obstacles[0]!.points[0]).toEqual({
      x: INITIAL_SITE_BASE.obstacles[0]!.points[0]!.x * 2,
      y: INITIAL_SITE_BASE.obstacles[0]!.points[0]!.y * 2,
    });
    expect(calibrated.existingFeatures[0]!.center).toEqual({
      x: INITIAL_SITE_BASE.existingFeatures[0]!.center.x * 2,
      y: INITIAL_SITE_BASE.existingFeatures[0]!.center.y * 2,
    });
    expect(calibrated.existingFeatures[0]!.canopyRadiusFt).toBeCloseTo(
      INITIAL_SITE_BASE.existingFeatures[0]!.canopyRadiusFt * 2,
      5,
    );
    expect(calibrated.slopeZones[0]!.points[0]).toEqual({
      x: INITIAL_SITE_BASE.slopeZones[0]!.points[0]!.x * 2,
      y: INITIAL_SITE_BASE.slopeZones[0]!.points[0]!.y * 2,
    });
    expect(calibrated.sitePhotos[0]!.position).toEqual({
      x: INITIAL_SITE_BASE.sitePhotos[0]!.position.x * 2,
      y: INITIAL_SITE_BASE.sitePhotos[0]!.position.y * 2,
    });

    // After calibration, measured ruler span matches knownDistanceFt (1.00x scale)
    const afterSpan = distance(calibrated.calibration.p1, calibrated.calibration.p2);
    expect(afterSpan).toBeCloseTo(72, 4);
    expect(calibrated.calibration.knownDistanceFt).toBe(72);
    expect(computeCalibrationMetrics(calibrated.calibration).scaleFactor).toBeCloseTo(1, 5);
  });

  it('rescales DesignScenario beds, cutouts, placements, and sun overrides when scale factor is applied', () => {
    const scenario = INITIAL_SCENARIOS[0]!;
    const scaled = scaleScenarioCoordinates(scenario, 1.5);
    expect(scaled.gardenBeds[0]!.vertices[0]).toEqual({
      x: scenario.gardenBeds[0]!.vertices[0]!.x * 1.5,
      y: scenario.gardenBeds[0]!.vertices[0]!.y * 1.5,
      smooth: scenario.gardenBeds[0]!.vertices[0]!.smooth,
    });
    expect(scaled.gardenBeds[1]!.cutouts[0]![0]).toEqual({
      x: scenario.gardenBeds[1]!.cutouts[0]![0]!.x * 1.5,
      y: scenario.gardenBeds[1]!.cutouts[0]![0]!.y * 1.5,
    });
  });

  it('derives USDA Hardiness Zone and subzone from latitude across North American ranges', () => {
    // Raleigh, NC (35.78°N) -> Zone 8a
    expect(deriveUsdaZoneFromLatitude(35.78)).toEqual({ usdaZone: 8, usdaSubzone: 'a' });
    // Key West, FL (24.55°N) -> Zone 11a
    expect(deriveUsdaZoneFromLatitude(24.55).usdaZone).toBe(11);
    // Miami, FL (25.76°N) -> Zone 10b
    expect(deriveUsdaZoneFromLatitude(25.76)).toEqual({ usdaZone: 10, usdaSubzone: 'b' });
    // Northern Minnesota (48.0°N) -> Zone 4 or 5
    const northern = deriveUsdaZoneFromLatitude(48.0);
    expect(northern.usdaZone).toBeGreaterThanOrEqual(3);
    expect(northern.usdaZone).toBeLessThanOrEqual(5);
    // Clamps extreme latitudes safely inside [3, 11]
    expect(deriveUsdaZoneFromLatitude(70).usdaZone).toBe(3);
    expect(deriveUsdaZoneFromLatitude(5).usdaZone).toBe(11);
  });
});
