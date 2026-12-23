import React, { useId } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Info, Trash2, X } from 'lucide-react';
import type {
  GardenBed,
  PlacementDiagnostics,
  PlantPlacement,
  PlantSpecies,
  SpacingMode,
  UnitSystem,
} from '../../types/domain';
import { feetToMeters, formatLength, metersToFeet } from '../../utils/units';

export interface PlantInspectorPopupProps {
  placement: PlantPlacement;
  species: PlantSpecies;
  bed: GardenBed | undefined;
  diagnostics: PlacementDiagnostics | undefined;
  units: UnitSystem;
  onUpdatePlacement: (placementId: string, patch: Partial<PlantPlacement>) => void;
  onDuplicate: (placementId: string) => void;
  onDelete: (placementId: string) => void;
  onClose: () => void;
}

export const PlantInspectorPopup: React.FC<PlantInspectorPopupProps> = ({
  placement,
  species,
  bed,
  diagnostics,
  units,
  onUpdatePlacement,
  onDuplicate,
  onDelete,
  onClose,
}) => {
  const spacingSelectId = useId();
  const minClearanceInputId = useId();
  const allowOverhangId = useId();
  const bedDefault = bed?.defaultSpacingMode ?? 'Natural Touch';
  const effectiveMode = placement.spacingMode ?? bedDefault;
  const selectValue = placement.spacingMode ?? 'inherit';
  const violations = diagnostics?.violations ?? [];
  const warningCount = violations.filter((v) => v.severity === 'warning').length;
  const infoCount = violations.filter((v) => v.severity === 'info').length;

  const minClearanceDisplay =
    placement.minClearanceFt !== undefined
      ? String(
          Number(
            (units === 'metric'
              ? feetToMeters(placement.minClearanceFt)
              : placement.minClearanceFt
            ).toFixed(2),
          ),
        )
      : '';

  return (
    <aside
      className="floating-card right-popup"
      data-hud="inspector-popup"
      aria-label="Plant Placement inspector"
    >
      <div className="popup-head">
        <div>
          <h3>{species.commonName}</h3>
          <p className="micro-caption">
            <em>{species.botanicalName}</em> ·{' '}
            <span className="mono-val">{species.code}</span>
          </p>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close Plant Placement inspector"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="metric-grid">
        <div className="metric-box">
          <span className="metric-label">Vertical Stratum</span>
          <span className="metric-value">
            {species.stratum} · {species.foliage}
          </span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Mature W × H</span>
          <span className="metric-value mono-val">
            {formatLength(species.matureWidthFt, units, 1)} ×{' '}
            {formatLength(species.matureHeightFt, units, 1)}
          </span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Year 1 Width</span>
          <span className="metric-value mono-val">
            {formatLength(species.yearOneWidthFt, units, 1)}
          </span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Canopy Sun</span>
          <span className="metric-value mono-val">
            {diagnostics
              ? `${diagnostics.sunExposure.avgHours.toFixed(1)}h · ${diagnostics.sunExposure.primaryBand}`
              : '—'}
          </span>
        </div>
      </div>

      <div className="control-row">
        <label className="control-label" htmlFor={spacingSelectId}>
          Spacing Mode
        </label>
        <select
          id={spacingSelectId}
          value={selectValue}
          onChange={(e) => {
            const val = e.target.value;
            onUpdatePlacement(placement.id, {
              spacingMode: val === 'inherit' ? undefined : (val as SpacingMode),
            });
          }}
        >
          <option value="inherit">Inherit Bed Default ({bedDefault})</option>
          <option value="Strict">Strict</option>
          <option value="Natural Touch">Natural Touch</option>
          <option value="Massing Drift">Massing Drift</option>
        </select>
      </div>

      <div className="control-row">
        <div className="control-label-row">
          <label className="control-label" htmlFor={minClearanceInputId}>
            Canopy Gap / Overlap ({units === 'metric' ? 'm' : 'ft'})
          </label>
          {placement.minClearanceFt !== undefined ? (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '2px 7px', fontSize: '0.72rem' }}
              onClick={() => onUpdatePlacement(placement.id, { minClearanceFt: undefined })}
            >
              Auto
            </button>
          ) : (
            <span className="micro-caption">Auto ({effectiveMode})</span>
          )}
        </div>
        <input
          id={minClearanceInputId}
          type="number"
          step={units === 'metric' ? 0.05 : 0.25}
          min={units === 'metric' ? -1.5 : -5}
          max={units === 'metric' ? 3 : 10}
          placeholder={`Auto (${effectiveMode})`}
          value={minClearanceDisplay}
          onChange={(e) => {
            const raw = e.target.value.trim();
            if (!raw) {
              onUpdatePlacement(placement.id, { minClearanceFt: undefined });
              return;
            }
            const parsed = Number.parseFloat(raw);
            if (!Number.isNaN(parsed)) {
              const clampedDisplay = Math.min(
                units === 'metric' ? 3 : 10,
                Math.max(units === 'metric' ? -1.5 : -5, parsed),
              );
              const ft = units === 'metric' ? metersToFeet(clampedDisplay) : clampedDisplay;
              onUpdatePlacement(placement.id, { minClearanceFt: Math.round(ft * 100) / 100 });
            }
          }}
        />
        <span className="micro-caption">
          0 = canopies touch · negative = overlap · positive = gap
        </span>
      </div>

      <label className="control-checkbox-row" htmlFor={allowOverhangId}>
        <input
          id={allowOverhangId}
          type="checkbox"
          checked={placement.allowOverhang ?? false}
          onChange={(e) =>
            onUpdatePlacement(placement.id, { allowOverhang: e.target.checked || undefined })
          }
        />
        <span>Allow canopy overhang (foundations, hardscape &amp; lot line)</span>
      </label>

      <div className="plant-meta-chips">
        <span className="snap-chip">
          Needs {species.sunMinHours}–{species.sunMaxHours}h sun
        </span>
        <span className="snap-chip">
          Zones {species.zoneMin}–{species.zoneMax}
        </span>
        <span className="snap-chip">{species.moisture.join('/')}</span>
      </div>

      <div className="diagnostics-box">
        <div className="section-head">
          <span className="section-label">Clearance & Horticultural Checks</span>
          <span className="mono-val micro-caption">
            {warningCount > 0
              ? `${warningCount} warning${warningCount === 1 ? '' : 's'}${infoCount > 0 ? ` · ${infoCount} info` : ''}`
              : infoCount > 0
                ? `${infoCount} info`
                : 'Clear'}
          </span>
        </div>

        {violations.length === 0 ? (
          <div className="drawer-banner info">
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>All clearance, sun, moisture, and spacing checks pass.</span>
          </div>
        ) : (
          <ul className="violation-list">
            {violations.map((v) => {
              const canAllowOverhang =
                !placement.allowOverhang &&
                (v.kind === 'foundation' ||
                  (v.kind === 'hardscape' && species.stratum !== 'Tree') ||
                  (v.kind === 'lot-line' && !v.message.includes('center sits outside')));
              const canMassingDrift =
                v.kind === 'spacing' &&
                v.severity === 'warning' &&
                !v.id.includes('-trunk-') &&
                effectiveMode !== 'Massing Drift';
              const canSetOverlap =
                v.kind === 'spacing' &&
                v.severity === 'warning' &&
                v.suggestedClearanceFt !== undefined;

              return (
                <li
                  key={v.id}
                  className={v.severity === 'warning' ? 'violation-item warn' : 'violation-item info'}
                >
                  {v.severity === 'warning' ? (
                    <AlertTriangle size={13} aria-hidden="true" />
                  ) : (
                    <Info size={13} aria-hidden="true" />
                  )}
                  <div className="violation-body">
                    <span>{v.message}</span>
                    {(canAllowOverhang || canMassingDrift || canSetOverlap) && (
                      <div className="violation-actions">
                        {canAllowOverhang && (
                          <button
                            type="button"
                            className="violation-fix-btn"
                            onClick={() =>
                              onUpdatePlacement(placement.id, { allowOverhang: true })
                            }
                          >
                            Allow overhang
                          </button>
                        )}
                        {canMassingDrift && (
                          <button
                            type="button"
                            className="violation-fix-btn"
                            onClick={() =>
                              onUpdatePlacement(placement.id, { spacingMode: 'Massing Drift' })
                            }
                          >
                            Set to Massing Drift
                          </button>
                        )}
                        {canSetOverlap && (
                          <button
                            type="button"
                            className="violation-fix-btn"
                            onClick={() =>
                              onUpdatePlacement(placement.id, {
                                minClearanceFt: v.suggestedClearanceFt,
                              })
                            }
                          >
                            Allow {formatLength(Math.abs(v.suggestedClearanceFt!), units, 2)}{' '}
                            {v.suggestedClearanceFt! < 0 ? 'overlap' : 'gap'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="tool-btn-row">
        <button
          type="button"
          className="btn-secondary flex-1"
          onClick={() => onDuplicate(placement.id)}
        >
          <Copy size={13} aria-hidden="true" />
          <span>Duplicate</span>
        </button>
        <button
          type="button"
          className="btn-danger-ghost flex-1"
          onClick={() => onDelete(placement.id)}
        >
          <Trash2 size={13} aria-hidden="true" />
          <span>Remove</span>
        </button>
      </div>
    </aside>
  );
};
