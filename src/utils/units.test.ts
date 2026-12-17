import { describe, expect, it } from 'vitest';
import {
  FT_TO_M,
  feetToInches,
  feetToMeters,
  formatArea,
  formatFeetInches,
  formatLength,
  formatMulchBulk,
  formatShortLength,
  inchesToFeet,
  metersToFeet,
} from './units';

describe('units conversion and formatting', () => {
  it('converts feet, inches, and meters accurately', () => {
    expect(FT_TO_M).toBe(0.3048);
    expect(feetToMeters(10)).toBeCloseTo(3.048, 6);
    expect(metersToFeet(3.048)).toBeCloseTo(10, 6);
    expect(feetToInches(2.5)).toBe(30);
    expect(inchesToFeet(18)).toBe(1.5);
  });

  it('formats lengths in imperial feet and metric meters', () => {
    expect(formatLength(10, 'imperial', 1)).toBe('10.0 ft');
    expect(formatLength(10, 'imperial', 0)).toBe('10 ft');
    expect(formatLength(10, 'metric', 2)).toBe('3.05 m');
    expect(formatLength(0, 'imperial', 1)).toBe('0.0 ft');
    expect(formatLength(0, 'metric', 1)).toBe('0.0 m');
  });

  it('formats short lengths using inches and centimeters below 1 unit', () => {
    expect(formatShortLength(0.5, 'imperial')).toBe('6 in');
    expect(formatShortLength(4.25, 'imperial')).toBe('4.3 ft');
    expect(formatShortLength(1, 'metric')).toBe('30 cm');
    expect(formatShortLength(10, 'metric')).toBe('3.05 m');
  });

  it('formats feet and inches notation cleanly', () => {
    expect(formatFeetInches(5.5)).toBe(`5' 6"`);
    expect(formatFeetInches(0.5)).toBe(`6"`);
    expect(formatFeetInches(4)).toBe(`4' 0"`);
  });

  it('formats areas and mulch bulk volumes in imperial and metric', () => {
    expect(formatArea(100, 'imperial')).toBe('100 sq ft');
    expect(formatArea(100, 'metric')).toBe('9.3 m²');
    expect(formatMulchBulk(27, 'imperial')).toBe('1.0 cu yd');
    expect(formatMulchBulk(35.3147, 'metric')).toBe('1.00 m³');
  });
});
