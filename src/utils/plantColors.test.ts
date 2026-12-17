import { describe, expect, it } from 'vitest';
import type { PlantSpecies } from '../types/domain';
import {
  getPlantColor,
  getSunRequirementBand,
  STRATUM_COLORS,
  SUN_NEED_COLORS,
} from './plantColors';

const makeSpecies = (overrides: Partial<PlantSpecies> = {}): PlantSpecies => ({
  id: 'test-plant',
  code: 'TST',
  commonName: 'Test Plant',
  botanicalName: 'Testus plantus',
  stratum: 'Perennial',
  foliage: 'Deciduous',
  matureWidthFt: 3,
  yearOneWidthFt: 1.5,
  matureHeightFt: 2.5,
  sunMinHours: 6,
  sunMaxHours: 8,
  zoneMin: 4,
  zoneMax: 8,
  moisture: ['Medium'],
  bloomSeason: 'Summer',
  bloomColor: '#D9668E',
  foliageColor: '#4A7C59',
  notes: 'Test notes',
  ...overrides,
});

describe('plantColors', () => {
  it('defines canonical Botanical Atlas stratum colors for all four Vertical Strata', () => {
    expect(STRATUM_COLORS.Tree).toEqual({ fill: '#1B7A43', stroke: '#0C4223' });
    expect(STRATUM_COLORS.Shrub).toEqual({ fill: '#1A65B0', stroke: '#0E3B69' });
    expect(STRATUM_COLORS.Perennial).toEqual({ fill: '#D44527', stroke: '#7D2310' });
    expect(STRATUM_COLORS.Groundcover).toEqual({ fill: '#BA810E', stroke: '#6B4804' });
  });

  it('classifies species into the four horticultural Sun requirement bands by midpoint sun hours', () => {
    expect(SUN_NEED_COLORS).toHaveLength(4);
    expect(SUN_NEED_COLORS.map((b) => b.label)).toEqual([
      'Full Shade (<3h)',
      'Part Shade (3–4h)',
      'Part Sun (4–6h)',
      'Full Sun (6+h)',
    ]);
    expect(getSunRequirementBand(makeSpecies({ sunMinHours: 1, sunMaxHours: 3 })).key).toBe('shade'); // mid 2.0
    expect(getSunRequirementBand(makeSpecies({ sunMinHours: 2.5, sunMaxHours: 3.3 })).key).toBe('shade'); // mid 2.9
    expect(getSunRequirementBand(makeSpecies({ sunMinHours: 2, sunMaxHours: 4 })).key).toBe('part-shade'); // mid 3.0
    expect(getSunRequirementBand(makeSpecies({ sunMinHours: 3, sunMaxHours: 4.5 })).key).toBe('part-shade'); // mid 3.75
    expect(getSunRequirementBand(makeSpecies({ sunMinHours: 3, sunMaxHours: 5 })).key).toBe('part-sun'); // mid 4.0
    expect(getSunRequirementBand(makeSpecies({ sunMinHours: 4, sunMaxHours: 7 })).key).toBe('part-sun'); // mid 5.5
    expect(getSunRequirementBand(makeSpecies({ sunMinHours: 5, sunMaxHours: 7 })).key).toBe('full-sun'); // mid 6.0
    expect(getSunRequirementBand(makeSpecies({ sunMinHours: 6, sunMaxHours: 8 })).key).toBe('full-sun'); // mid 7.0
  });

  it('returns stratum, bloom, or sun colors with readable ink contrast', () => {
    const plant = makeSpecies({
      stratum: 'Shrub',
      bloomColor: '#F6E27F',
      sunMinHours: 6,
      sunMaxHours: 9,
    });

    const stratumColor = getPlantColor(plant, 'stratum');
    expect(stratumColor.fill).toBe('#1A65B0');
    expect(stratumColor.stroke).toBe('#0E3B69');
    expect(stratumColor.textColor).toBe('#ffffff');

    const bloomColor = getPlantColor(plant, 'bloom');
    expect(bloomColor.fill).toBe('#F6E27F');
    expect(bloomColor.stroke).toBe('#26332C');
    expect(bloomColor.textColor).toBe('#1c3429');

    const sunColor = getPlantColor(plant, 'sun');
    expect(sunColor.fill).toBe('#DFB634');
    expect(sunColor.stroke).toBe('#8E6F12');
    expect(sunColor.textColor).toBe('#1c3429');
  });
});
