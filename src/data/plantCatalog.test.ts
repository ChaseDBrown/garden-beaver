import { describe, expect, it } from 'vitest';
import type { MoistureLevel, PlantSpecies, VerticalStratum } from '../types/domain';
import { getSunRequirementBand } from '../utils/plantColors';
import {
  buildSpeciesMap,
  findSpeciesById,
  STARTER_PLANT_CATALOG,
  STRATUM_ORDER,
} from './plantCatalog';

describe('Starter Plant Species Catalog', () => {
  it('contains between 100 and 200 curated North American suburban Plant Species', () => {
    expect(STARTER_PLANT_CATALOG.length).toBeGreaterThanOrEqual(100);
    expect(STARTER_PLANT_CATALOG.length).toBeLessThanOrEqual(200);
  });

  it('has unique IDs, valid 3-letter architectural codes, hex colors, and consistent dimensions/ranges', () => {
    const ids = new Set<string>();
    const hexRegex = /^#[0-9A-Fa-f]{6}$/;

    for (const plant of STARTER_PLANT_CATALOG) {
      expect(ids.has(plant.id)).toBe(false);
      ids.add(plant.id);

      expect(plant.code).toMatch(/^[A-Z]{3}$/);
      expect(plant.commonName.trim().length).toBeGreaterThan(2);
      expect(plant.botanicalName.trim().length).toBeGreaterThan(3);

      expect(plant.matureWidthFt).toBeGreaterThan(0);
      expect(plant.yearOneWidthFt).toBeGreaterThan(0);
      expect(plant.yearOneWidthFt).toBeLessThanOrEqual(plant.matureWidthFt);
      expect(plant.matureHeightFt).toBeGreaterThan(0);

      expect(plant.sunMinHours).toBeGreaterThanOrEqual(0);
      expect(plant.sunMaxHours).toBeLessThanOrEqual(12);
      expect(plant.sunMinHours).toBeLessThanOrEqual(plant.sunMaxHours);

      expect(plant.zoneMin).toBeGreaterThanOrEqual(2);
      expect(plant.zoneMax).toBeLessThanOrEqual(11);
      expect(plant.zoneMin).toBeLessThanOrEqual(plant.zoneMax);

      expect(plant.moisture.length).toBeGreaterThanOrEqual(1);
      expect(plant.bloomColor).toMatch(hexRegex);
      expect(plant.foliageColor).toMatch(hexRegex);
      expect(plant.notes.trim().length).toBeGreaterThan(5);
    }
  });

  it('spans all four Vertical Strata, Evergreen/Deciduous foliage, all sun bands, and Dry/Medium/Wet moisture', () => {
    const strataCounts = new Map<VerticalStratum, number>();
    const foliageTypes = new Set<string>();
    const sunBands = new Set<string>();
    const moistureLevels = new Set<MoistureLevel>();

    for (const plant of STARTER_PLANT_CATALOG) {
      strataCounts.set(plant.stratum, (strataCounts.get(plant.stratum) ?? 0) + 1);
      foliageTypes.add(plant.foliage);
      sunBands.add(getSunRequirementBand(plant).band);
      for (const m of plant.moisture) {
        moistureLevels.add(m);
      }
    }

    expect(strataCounts.get('Tree')).toBeGreaterThanOrEqual(10);
    expect(strataCounts.get('Shrub')).toBeGreaterThanOrEqual(25);
    expect(strataCounts.get('Perennial')).toBeGreaterThanOrEqual(35);
    expect(strataCounts.get('Groundcover')).toBeGreaterThanOrEqual(15);

    expect(foliageTypes).toEqual(new Set(['Evergreen', 'Deciduous']));
    expect(sunBands).toEqual(new Set(['Full Shade', 'Part Shade', 'Part Sun', 'Full Sun']));
    expect(moistureLevels).toEqual(new Set(['Dry', 'Medium', 'Wet']));
  });

  it('orders Vertical Strata from Groundcover to Tree and merges custom Plant Species', () => {
    expect(STRATUM_ORDER.Groundcover).toBeLessThan(STRATUM_ORDER.Perennial);
    expect(STRATUM_ORDER.Perennial).toBeLessThan(STRATUM_ORDER.Shrub);
    expect(STRATUM_ORDER.Shrub).toBeLessThan(STRATUM_ORDER.Tree);

    const custom: PlantSpecies = {
      id: 'custom-pawpaw',
      code: 'PAW',
      commonName: 'Native Pawpaw',
      botanicalName: 'Asimina triloba',
      stratum: 'Tree',
      foliage: 'Deciduous',
      matureWidthFt: 18,
      yearOneWidthFt: 4,
      matureHeightFt: 24,
      sunMinHours: 3,
      sunMaxHours: 7,
      zoneMin: 5,
      zoneMax: 9,
      moisture: ['Medium', 'Wet'],
      bloomSeason: 'Spring',
      bloomColor: '#6E2B3E',
      foliageColor: '#487A40',
      isCustom: true,
      notes: 'Understory fruiting native.',
    };

    const map = buildSpeciesMap([custom]);
    expect(map.size).toBe(STARTER_PLANT_CATALOG.length + 1);
    expect(findSpeciesById('custom-pawpaw', [custom])?.commonName).toBe('Native Pawpaw');
    expect(findSpeciesById('eastern-redbud', [custom])?.code).toBe('RBD');
  });
});
