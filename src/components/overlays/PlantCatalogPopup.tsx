import React, { useId, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { PlantSpecies, SunBand, VerticalStratum } from '../../types/domain';
import { getPlantColor, getSunRequirementBand } from '../../utils/plantColors';
import { formatLength } from '../../utils/units';
import type { UnitSystem } from '../../types/domain';

export interface PlantCatalogPopupProps {
  speciesCatalog: readonly PlantSpecies[];
  armedSpeciesId: string | null;
  units: UnitSystem;
  /** USDA hardiness zone of the site; the Zone filter defaults to it. */
  siteZone?: number;
  onArmSpecies: (speciesId: string | null) => void;
  onOpenCustomModal: () => void;
  onEditSpecies?: (species: PlantSpecies) => void;
  onDeleteSpecies?: (species: PlantSpecies) => void;
  onClose: () => void;
}

const STRATUM_FILTERS: readonly ('All' | VerticalStratum)[] = [
  'All',
  'Tree',
  'Shrub',
  'Perennial',
  'Groundcover',
];

const SUN_FILTERS: readonly ('All' | SunBand)[] = [
  'All',
  'Full Shade',
  'Part Shade',
  'Part Sun',
  'Full Sun',
];

const ZONE_OPTIONS: readonly number[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const CATALOG_PAGE_SIZE = 80;

export const PlantCatalogPopup: React.FC<PlantCatalogPopupProps> = ({
  speciesCatalog,
  armedSpeciesId,
  units,
  siteZone,
  onArmSpecies,
  onOpenCustomModal,
  onEditSpecies,
  onDeleteSpecies,
  onClose,
}) => {
  const searchId = useId();
  const sunFilterId = useId();
  const zoneFilterId = useId();
  const [query, setQuery] = useState('');
  const [stratumFilter, setStratumFilter] = useState<'All' | VerticalStratum>('All');
  const [sunFilter, setSunFilter] = useState<'All' | SunBand>('All');
  const [zoneFilter, setZoneFilter] = useState<'All' | number>(siteZone ?? 'All');
  const [visibleCount, setVisibleCount] = useState(CATALOG_PAGE_SIZE);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = speciesCatalog.filter((sp) => {
      if (stratumFilter !== 'All' && sp.stratum !== stratumFilter) return false;
      if (sunFilter !== 'All' && getSunRequirementBand(sp).band !== sunFilter) return false;
      if (zoneFilter !== 'All' && (zoneFilter < sp.zoneMin || zoneFilter > sp.zoneMax)) {
        return false;
      }
      if (!q) return true;
      return (
        sp.commonName.toLowerCase().includes(q) ||
        sp.botanicalName.toLowerCase().includes(q) ||
        sp.code.toLowerCase().includes(q) ||
        sp.notes.toLowerCase().includes(q)
      );
    });
    const custom = matches.filter((sp) => sp.isCustom);
    if (custom.length === 0) return matches;
    const starter = matches.filter((sp) => !sp.isCustom);
    return [...custom, ...starter];
  }, [query, speciesCatalog, stratumFilter, sunFilter, zoneFilter]);

  const visible = filtered.slice(0, visibleCount);
  const remaining = filtered.length - visible.length;

  return (
    <aside
      className="floating-card left-popup catalog-popup"
      data-hud="catalog-popup"
      aria-label="Add Plant catalog"
    >
      <div className="popup-head">
        <div>
          <h3>Add Plant</h3>
          <p className="micro-caption">
            {filtered.length === speciesCatalog.length
              ? `${speciesCatalog.length} curated & custom Plant Species`
              : `${filtered.length} of ${speciesCatalog.length} Plant Species`}
          </p>
        </div>
        <div className="catalog-head-actions">
          <button type="button" className="btn-secondary" onClick={onOpenCustomModal}>
            <Plus size={13} aria-hidden="true" />
            <span>Custom</span>
          </button>
          <button
            type="button"
            className="icon-close-btn"
            aria-label="Close Add Plant catalog"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="catalog-search-row">
        <Search size={14} className="catalog-search-icon" aria-hidden="true" />
        <label className="visually-hidden" htmlFor={searchId}>
          Search Plant Species
        </label>
        <input
          id={searchId}
          type="text"
          placeholder="Search name, botanical, or code…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(CATALOG_PAGE_SIZE);
          }}
        />
      </div>

      <div className="catalog-filter-pills" role="group" aria-label="Filter by Vertical Stratum">
        {STRATUM_FILTERS.map((st) => (
          <button
            key={st}
            type="button"
            className="filter-pill"
            aria-pressed={stratumFilter === st}
            onClick={() => {
              setStratumFilter(st);
              setVisibleCount(CATALOG_PAGE_SIZE);
            }}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="catalog-sun-row">
        <label className="control-label" htmlFor={sunFilterId}>
          Sun Requirement
        </label>
        <select
          id={sunFilterId}
          value={sunFilter}
          onChange={(e) => {
            setSunFilter(e.target.value as 'All' | SunBand);
            setVisibleCount(CATALOG_PAGE_SIZE);
          }}
        >
          {SUN_FILTERS.map((sf) => (
            <option key={sf} value={sf}>
              {sf}
            </option>
          ))}
        </select>
      </div>

      <div className="catalog-sun-row">
        <label className="control-label" htmlFor={zoneFilterId}>
          Hardiness Zone
        </label>
        <select
          id={zoneFilterId}
          value={String(zoneFilter)}
          onChange={(e) => {
            setZoneFilter(e.target.value === 'All' ? 'All' : Number(e.target.value));
            setVisibleCount(CATALOG_PAGE_SIZE);
          }}
        >
          <option value="All">All zones</option>
          {ZONE_OPTIONS.map((z) => (
            <option key={z} value={z}>
              Zone {z}
              {z === siteZone ? ' (your site)' : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="catalog-list tall" role="list">
        {filtered.length === 0 ? (
          <p className="drawer-hint">No Plant Species match the active filters.</p>
        ) : (
          <>
            {visible.map((sp) => {
            const isArmed = armedSpeciesId === sp.id;
            const swatch = getPlantColor(sp, 'stratum');
            return (
              <div
                key={sp.id}
                role="listitem"
                className={isArmed ? 'catalog-entry armed' : 'catalog-entry'}
              >
                <span
                  className="catalog-code-badge mono-val"
                  style={{
                    background: swatch.fill,
                    borderColor: swatch.stroke,
                    color: swatch.textColor,
                  }}
                >
                  {sp.code}
                </span>

                <div className="catalog-entry-body">
                  <div className="catalog-entry-title">
                    {sp.commonName}
                    {sp.isCustom && <span className="custom-tag">Custom</span>}
                  </div>
                  <div className="catalog-entry-sub">
                    {sp.stratum} · W {formatLength(sp.matureWidthFt, units, 1)} ·{' '}
                    {sp.sunMinHours}–{sp.sunMaxHours}h · Z{sp.zoneMin}–{sp.zoneMax}
                  </div>
                </div>

                {sp.isCustom && (onEditSpecies || onDeleteSpecies) && (
                  <div className="catalog-row-actions">
                    {onEditSpecies && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Edit ${sp.commonName}`}
                        onClick={() => onEditSpecies(sp)}
                      >
                        <Pencil size={13} aria-hidden="true" />
                      </button>
                    )}
                    {onDeleteSpecies && (
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        aria-label={`Delete ${sp.commonName}`}
                        onClick={() => onDeleteSpecies(sp)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className={isArmed ? 'btn-primary' : 'btn-secondary'}
                  aria-label={isArmed ? `Stop placing ${sp.commonName}` : `Place ${sp.commonName}`}
                  onClick={() => onArmSpecies(isArmed ? null : sp.id)}
                >
                  {isArmed ? 'Placing' : 'Place'}
                </button>
              </div>
            );
            })}
            {remaining > 0 && (
              <button
                type="button"
                className="btn-secondary catalog-show-more"
                onClick={() => setVisibleCount((c) => c + CATALOG_PAGE_SIZE)}
              >
                Show {Math.min(CATALOG_PAGE_SIZE, remaining)} more ({remaining} remaining)
              </button>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
