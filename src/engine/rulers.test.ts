import { describe, expect, it } from 'vitest';
import { buildSpeciesMap } from '../data/plantCatalog';
import {
  computeRulerMetrics,
  computeRulerTicks,
  findSnapPlantCenter,
  formatRulerReadout,
  resolveRulerDisplayLabel,
} from './rulers';
import type { MeasurementRuler, PlantPlacement } from '../types/domain';

describe('rulers engine', () => {
  const speciesMap = buildSpeciesMap();
  const speciesList = Array.from(speciesMap.values());
  const spA = speciesList.find((s) => s.matureWidthFt >= 3) ?? speciesList[0]!;
  const spB = speciesList.find((s) => s.matureWidthFt >= 2 && s.id !== spA.id) ?? speciesList[1]!;

  it('resolves default and custom ruler labels', () => {
    expect(resolveRulerDisplayLabel({}, 0)).toBe('Ruler 1');
    expect(resolveRulerDisplayLabel({ label: '   ' }, 2)).toBe('Ruler 3');
    expect(resolveRulerDisplayLabel({ label: 'Front path' }, 0)).toBe('Front path');
  });

  it('computes length and canopy gap/overlap when both endpoints link to placed plants', () => {
    const rA = Math.max(0.45, spA.matureWidthFt / 2);
    const rB = Math.max(0.45, spB.matureWidthFt / 2);
    const gapDist = rA + rB + 1.5;

    const placements: PlantPlacement[] = [
      { id: 'p-a', bedId: 'bed-1', speciesId: spA.id, x: 10, y: 10 },
      { id: 'p-b', bedId: 'bed-1', speciesId: spB.id, x: 10 + gapDist, y: 10 },
    ];
    const ruler: MeasurementRuler = {
      id: 'r-1',
      p1: { x: 10, y: 10 },
      p2: { x: 10 + gapDist, y: 10 },
      startPlacementId: 'p-a',
      endPlacementId: 'p-b',
    };

    const metrics = computeRulerMetrics(ruler, placements, speciesMap);
    expect(metrics.lengthFt).toBeCloseTo(gapDist, 5);
    expect(metrics.canopyGapFt).toBeCloseTo(1.5, 5);
    expect(formatRulerReadout(metrics, 'imperial')).toContain('1.5 ft gap');

    // Free ruler without plant links only formats length
    const freeRuler: MeasurementRuler = {
      id: 'r-2',
      p1: { x: 0, y: 0 },
      p2: { x: 6.5, y: 0 },
    };
    const freeMetrics = computeRulerMetrics(freeRuler, placements, speciesMap);
    expect(freeMetrics.canopyGapFt).toBeUndefined();
    expect(formatRulerReadout(freeMetrics, 'imperial')).toBe('6.5 ft');
  });

  it('computes overlap readout when snapped plants overlap', () => {
    const placements: PlantPlacement[] = [
      { id: 'p-a', bedId: 'bed-1', speciesId: spA.id, x: 10, y: 10 },
      { id: 'p-b', bedId: 'bed-1', speciesId: spB.id, x: 11, y: 10 },
    ];
    const ruler: MeasurementRuler = {
      id: 'r-ov',
      p1: { x: 10, y: 10 },
      p2: { x: 11, y: 10 },
      startPlacementId: 'p-a',
      endPlacementId: 'p-b',
    };
    const metrics = computeRulerMetrics(ruler, placements, speciesMap);
    expect(metrics.canopyGapFt).toBeLessThan(0);
    expect(formatRulerReadout(metrics, 'imperial')).toContain('overlap');
  });

  it('generates graduated ticks for both imperial and metric units', () => {
    const impTicks = computeRulerTicks({ x: 0, y: 0 }, { x: 10, y: 0 }, 'imperial');
    expect(impTicks.length).toBeGreaterThan(5);
    expect(impTicks.some((t) => t.isMajor)).toBe(true);
    expect(impTicks.some((t) => !t.isMajor)).toBe(true);

    const metTicks = computeRulerTicks({ x: 0, y: 0 }, { x: 10, y: 0 }, 'metric');
    expect(metTicks.length).toBeGreaterThan(5);
  });

  it('snaps to the nearest placed plant center within threshold', () => {
    const placements: PlantPlacement[] = [
      { id: 'p-1', bedId: 'b', speciesId: spA.id, x: 10, y: 10 },
      { id: 'p-2', bedId: 'b', speciesId: spB.id, x: 20, y: 10 },
    ];
    expect(findSnapPlantCenter({ x: 10.6, y: 10.2 }, placements, 1.5)?.id).toBe('p-1');
    expect(findSnapPlantCenter({ x: 15, y: 10 }, placements, 1.5)).toBeNull();
  });
});
