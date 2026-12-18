import { describe, expect, it } from 'vitest';
import type { MoistureLevel, PlantSpecies, VerticalStratum } from '../types/domain';
import { getSunRequirementBand } from '../utils/plantColors';
import {
  buildSpeciesMap,
  findSpeciesById,
  STARTER_PLANT_CATALOG,
  STRATUM_ORDER,
} from './plantCatalog';
import { ZONE_7_STARTER_SPECIES } from './plantCatalogZone7';

describe('Starter Plant Species Catalog', () => {
  it('contains between 300 and 400 curated North American suburban Plant Species', () => {
    expect(STARTER_PLANT_CATALOG.length).toBeGreaterThanOrEqual(300);
    expect(STARTER_PLANT_CATALOG.length).toBeLessThanOrEqual(400);
  });

  it('has unique architectural codes, common names, and botanical names across the catalog', () => {
    const codes = new Set<string>();
    const names = new Set<string>();
    const botanical = new Set<string>();
    for (const plant of STARTER_PLANT_CATALOG) {
      expect(codes.has(plant.code)).toBe(false);
      codes.add(plant.code);
      const name = plant.commonName.toLowerCase();
      expect(names.has(name)).toBe(false);
      names.add(name);
      // Cultivar-level duplicates of one species are allowed; exact repeats are not.
      const key = `${plant.botanicalName}|${plant.commonName}`.toLowerCase();
      expect(botanical.has(key)).toBe(false);
      botanical.add(key);
    }
  });

  it('adds about 200 Zone 7-hardy Plant Species spanning every Vertical Stratum', () => {
    expect(ZONE_7_STARTER_SPECIES.length).toBeGreaterThanOrEqual(190);
    const strata = new Set<string>();
    for (const plant of ZONE_7_STARTER_SPECIES) {
      expect(plant.zoneMin).toBeLessThanOrEqual(7);
      expect(plant.zoneMax).toBeGreaterThanOrEqual(7);
      strata.add(plant.stratum);
    }
    expect(strata).toEqual(new Set(['Tree', 'Shrub', 'Perennial', 'Groundcover']));
    // Some narrow ranges (e.g. Zones 6–8 or 7–9) keep the Zone filter meaningful.
    expect(ZONE_7_STARTER_SPECIES.some((p) => p.zoneMax - p.zoneMin <= 3)).toBe(true);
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
