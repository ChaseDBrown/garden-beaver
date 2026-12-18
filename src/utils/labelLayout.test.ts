import { describe, expect, it } from 'vitest';
import {
  computeFeatureLabelMaxWidthFt,
  computeObstacleLabelMaxWidthFt,
  wrapLabelLines,
} from './labelLayout';

describe('labelLayout helpers', () => {
  it('wraps text on whole word boundaries and preserves long single words', () => {
    expect(wrapLabelLines('House', 20, 1.8)).toEqual(['House']);
    expect(wrapLabelLines('Main Residence (2-Story)', 12, 1.8)).toEqual([
      'Main',
      'Residence',
      '(2-Story)',
    ]);
    expect(wrapLabelLines('Supercalifragilistic', 6, 1.8)).toEqual([
      'Supercalifragilistic',
    ]);
    expect(wrapLabelLines('   ', 10, 1.5)).toEqual(['']);
  });

  it('computes obstacle wrap width from interior horizontal span or bounding-box fallback', () => {
    const lShape = [
      { x: 0, y: 0 },
      { x: 24, y: 0 },
      { x: 24, y: 8 },
      { x: 10, y: 8 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ];
    // Inside lower narrow wing (width 10 -> 10 - 1.6 = 8.4)
    expect(computeObstacleLabelMaxWidthFt(lShape, { x: 5, y: 14 })).toBeCloseTo(8.4, 5);
    // Inside upper wide wing (width 24 -> 24 - 1.6 = 22.4)
    expect(computeObstacleLabelMaxWidthFt(lShape, { x: 12, y: 4 })).toBeCloseTo(22.4, 5);
    // Outside polygon falls back to bounding-box width (24 - 1.6 = 22.4)
    expect(computeObstacleLabelMaxWidthFt(lShape, { x: 30, y: 30 })).toBeCloseTo(22.4, 5);

    // Clamps tiny shapes to at least 5 ft
    const tiny = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 3 },
      { x: 0, y: 3 },
    ];
    expect(computeObstacleLabelMaxWidthFt(tiny, { x: 1.5, y: 1.5 })).toBe(5);
  });

  it('computes Existing Feature wrap width from canopy diameter with 8 ft minimum', () => {
    expect(computeFeatureLabelMaxWidthFt(12)).toBeCloseTo(22.8, 5);
    expect(computeFeatureLabelMaxWidthFt(2)).toBe(8);
  });
});
