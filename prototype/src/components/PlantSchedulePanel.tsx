import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import { DesignScenario, PlantSpecies, SiteBase, UnitSystem } from '../types';
import { bedAreaSqFt, estimateMulch, formatLength, formatMulchBulk } from '../engine/geometry';

interface PlantSchedulePanelProps {
  site: SiteBase;
  scenario: DesignScenario;
  catalog: PlantSpecies[];
  units: UnitSystem;
  onClose?: () => void;
  compact?: boolean;
}

interface ScheduleRow {
  species: PlantSpecies;
  count: number;
  beds: string[];
}

export const PlantSchedulePanel: React.FC<PlantSchedulePanelProps> = ({
  site,
  scenario,
  catalog,
  units,
  onClose,
  compact = false,
}) => {
  const rows = useMemo<ScheduleRow[]>(() => {
    const speciesMap = new Map(catalog.map((s) => [s.id, s]));
    const bedMap = new Map(scenario.gardenBeds.map((b) => [b.id, b.name]));
    const grouped = new Map<string, { species: PlantSpecies; count: number; beds: Set<string> }>();

    for (const pl of scenario.plantPlacements) {
      const sp = speciesMap.get(pl.speciesId);
      if (!sp) continue;
      const entry = grouped.get(sp.id) ?? { species: sp, count: 0, beds: new Set<string>() };
      entry.count += 1;
      const bedName = bedMap.get(pl.bedId);
      if (bedName) entry.beds.add(bedName);
      grouped.set(sp.id, entry);
    }

    const stratumRank = { Tree: 1, Shrub: 2, Perennial: 3, Groundcover: 4 };
    return Array.from(grouped.values())
      .map((g) => ({
        species: g.species,
        count: g.count,
        beds: Array.from(g.beds),
      }))
      .sort(
        (a, b) =>
          stratumRank[a.species.stratum] - stratumRank[b.species.stratum] ||
          a.species.commonName.localeCompare(b.species.commonName),
      );
  }, [catalog, scenario]);

  const removedFeatures = site.existingFeatures.filter(
    (f) => (scenario.featureStatuses[f.id] ?? 'Keep') === 'Remove',
  );
  const keptFeatures = site.existingFeatures.filter(
    (f) => (scenario.featureStatuses[f.id] ?? 'Keep') === 'Keep',
  );

  const totalPlants = rows.reduce((acc, r) => acc + r.count, 0);
  const totalMulch = useMemo(() => {
    let cuFt = 0;
    for (const bed of scenario.gardenBeds) {
      cuFt += estimateMulch(bedAreaSqFt(bed), bed.mulchDepthInches ?? 3).cuFt;
    }
    return {
      cuFt,
      cuYd: cuFt / 27,
      cuM: cuFt * 0.0283168,
      bags2CuFt: cuFt > 0 ? Math.max(1, Math.ceil(cuFt / 2)) : 0,
    };
  }, [scenario.gardenBeds]);

  return (
    <div className={compact ? 'schedule-block compact' : 'schedule-drawer'}>
      <div className="schedule-header">
        <div>
          <h3 id="plant-schedule-caption">
            Plant Schedule — {scenario.name} ({totalPlants} plants across {rows.length} species)
          </h3>
          <p className="micro-caption">
            Est. Mulch ({scenario.gardenBeds.length} beds):{' '}
            <strong className="mono-val">
              {formatMulchBulk(totalMulch, units)} ({totalMulch.bags2CuFt} bags)
            </strong>{' '}
            · Excludes {keptFeatures.length} existing kept feature(s)
            {removedFeatures.length > 0
              ? ` · Marked for removal: ${removedFeatures.map((f) => f.name).join(', ')}`
              : ''}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close plant schedule"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Semantic responsive table per Modern Web Guidance */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="plant-schedule-caption"
        className="table-wrapper"
      >
        <table className="schedule-table">
          <caption className="sr-only">Plant Schedule for {scenario.name}</caption>
          <thead>
            <tr>
              <th scope="col">Species</th>
              <th scope="col">Code</th>
              <th scope="col">Stratum</th>
              <th scope="col">Qty</th>
              <th scope="col">Mature Spread</th>
              <th scope="col">Sun Hours</th>
              <th scope="col">Beds</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ species, count, beds }) => (
              <tr key={species.id}>
                <th scope="row">
                  <span className="table-species-cell">
                    <span
                      className="species-dot"
                      style={{ backgroundColor: species.foliageColor }}
                    />
                    <span>
                      <strong>{species.commonName}</strong>
                      <small>{species.botanicalName}</small>
                    </span>
                  </span>
                </th>
                <td className="mono-val">{species.code}</td>
                <td>{species.stratum}</td>
                <td className="mono-val">{count}</td>
                <td className="mono-val">{formatLength(species.matureWidthFt, units, 1)}</td>
                <td className="mono-val">
                  {species.sunMinHours}–{species.sunMaxHours}h
                </td>
                <td>{beds.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
