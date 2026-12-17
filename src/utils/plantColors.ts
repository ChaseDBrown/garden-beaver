import { BOTANICAL_ATLAS_THEME, pickReadableInk } from '../theme/botanicalAtlas';
import type { PlantColorMode, PlantSpecies, SunBand, VerticalStratum } from '../types/domain';

export interface PlantColorSwatch {
  fill: string;
  stroke: string;
  textColor: string;
}

export interface SunNeedColorBand {
  key: 'shade' | 'part-shade' | 'part-sun' | 'full-sun';
  band: SunBand;
  label: string;
  short: string;
  fill: string;
  stroke: string;
}

export const STRATUM_COLORS: Record<VerticalStratum, { fill: string; stroke: string }> =
  BOTANICAL_ATLAS_THEME.stratumColors;

export const SUN_NEED_COLORS: readonly SunNeedColorBand[] = [
  {
    key: 'shade',
    band: 'Full Shade',
    label: 'Shade (<3h)',
    short: 'Shade <3h',
    fill: '#3E588F',
    stroke: '#25375E',
  },
  {
    key: 'part-shade',
    band: 'Part Shade',
    label: 'Part Shade (3–4.5h)',
    short: 'Pt Shade 3–4.5h',
    fill: '#37828D',
    stroke: '#20545C',
  },
  {
    key: 'part-sun',
    band: 'Part Sun',
    label: 'Part Sun (4.5–6h)',
    short: 'Pt Sun 4.5–6h',
    fill: '#D4922A',
    stroke: '#8A5B12',
  },
  {
    key: 'full-sun',
    band: 'Full Sun',
    label: 'Full Sun (6+h)',
    short: 'Full Sun 6+h',
    fill: '#DFB634',
    stroke: '#8E6F12',
  },
];

/** Classifies a PlantSpecies into one of the four horticultural sun requirement bands. */
export function getSunRequirementBand(species: PlantSpecies): SunNeedColorBand {
  const mid = (species.sunMinHours + species.sunMaxHours) / 2;
  if (mid < 3.2) return SUN_NEED_COLORS[0]!;
  if (mid < 4.8) return SUN_NEED_COLORS[1]!;
  if (mid < 6.5) return SUN_NEED_COLORS[2]!;
  return SUN_NEED_COLORS[3]!;
}

/** Resolves fill, stroke, and accessible label ink for a PlantSpecies in the active color mode. */
export function getPlantColor(species: PlantSpecies, mode: PlantColorMode): PlantColorSwatch {
  if (mode === 'bloom') {
    const fill = species.bloomColor || '#8A9A84';
    return {
      fill,
      stroke: '#26332C',
      textColor: pickReadableInk(fill),
    };
  }

  if (mode === 'sun') {
    const band = getSunRequirementBand(species);
    return {
      fill: band.fill,
      stroke: band.stroke,
      textColor: pickReadableInk(band.fill),
    };
  }

  const pair = STRATUM_COLORS[species.stratum];
  return {
    fill: pair.fill,
    stroke: pair.stroke,
    textColor: pickReadableInk(pair.fill),
  };
}
