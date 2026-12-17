import { describe, expect, it } from 'vitest';
import {
  BOTANICAL_ATLAS_THEME,
  EDITORIAL_FONTS,
  contrastRatio,
  getReadableInkForFill,
  pickReadableInk,
} from './botanicalAtlas';

describe('botanicalAtlas theme and contrast helpers', () => {
  it('defines Editorial Botanical font stacks', () => {
    expect(EDITORIAL_FONTS.heading).toContain('Fraunces');
    expect(EDITORIAL_FONTS.body).toContain('Plus Jakarta Sans');
    expect(EDITORIAL_FONTS.mono).toContain('JetBrains Mono');
  });

  it('meets WCAG AA contrast for primary and secondary ink on Botanical Linen surfaces', () => {
    const primaryOnCanvas = contrastRatio(
      BOTANICAL_ATLAS_THEME.tokens.inkPrimary,
      BOTANICAL_ATLAS_THEME.tokens.bgCanvas,
    );
    const secondaryOnSurface = contrastRatio(
      BOTANICAL_ATLAS_THEME.tokens.inkSecondary,
      BOTANICAL_ATLAS_THEME.tokens.bgSurface,
    );
    expect(primaryOnCanvas).toBeGreaterThanOrEqual(7);
    expect(secondaryOnSurface).toBeGreaterThanOrEqual(4.5);
  });

  it('computes contrast ratio and picks readable ink on light and dark backgrounds', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 3);
    expect(pickReadableInk('#efece2')).toBe('#1c3429');
    expect(pickReadableInk('#1c3429')).toBe('#ffffff');
    expect(getReadableInkForFill('#545E5A')).toBe('#ffffff');
    expect(getReadableInkForFill('#DFD9CB')).toBe('#1c3429');
    expect(getReadableInkForFill('not-a-hex')).toBe('#1c3429');
  });

  it('provides stratum colors for all four canonical Vertical Strata', () => {
    expect(Object.keys(BOTANICAL_ATLAS_THEME.stratumColors).sort()).toEqual([
      'Groundcover',
      'Perennial',
      'Shrub',
      'Tree',
    ]);
  });
});
