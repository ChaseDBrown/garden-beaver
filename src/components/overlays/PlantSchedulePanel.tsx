import React, { useId, useMemo } from 'react';
import { ClipboardList, Download, FileSpreadsheet, Trash2, X } from 'lucide-react';
import { buildPlantSchedule, formatScheduleSpacing } from '../../engine/plantSchedule';
import type { DesignScenario, PlantSpecies, SiteBase, UnitSystem } from '../../types/domain';
import { formatLength, formatMulchBulk, formatMulchDepth } from '../../utils/units';

export interface PlantSchedulePanelProps {
  site: SiteBase;
  scenario: DesignScenario;
  speciesMap: ReadonlyMap<string, PlantSpecies>;
  units: UnitSystem;
  variant?: 'drawer' | 'embedded';
  onExportCsv?: () => void;
  onOpenPlantingPlan?: () => void;
  onClose?: () => void;
}

export const PlantSchedulePanel: React.FC<PlantSchedulePanelProps> = ({
  site,
  scenario,
  speciesMap,
  units,
  variant = 'drawer',
  onExportCsv,
  onOpenPlantingPlan,
  onClose,
}) => {
  const captionId = useId();
  const isDrawer = variant === 'drawer';

  const schedule = useMemo(
    () => buildPlantSchedule(site, scenario, speciesMap),
    [site, scenario, speciesMap],
  );

  const mulchBulkLabel = formatMulchBulk(schedule.totalMulchCuFt, units);

  const tableLabelStyle = {
    '--label-2': '"Code"',
    '--label-3': '"Vertical Stratum"',
    '--label-4': '"Quantity"',
    '--label-5': '"Mature Spread"',
    '--label-6': '"Spacing"',
    '--label-7': '"Sun Range"',
    '--label-8': '"Garden Beds"',
  } as React.CSSProperties;

  const content = (
    <>
      <div className="schedule-header">
        <div className="schedule-title-block">
          <div className="schedule-title-row">
            <ClipboardList size={16} aria-hidden="true" />
            <h2 className="schedule-heading">
              Plant Schedule — {scenario.name}
            </h2>
          </div>
          <p className="schedule-subtitle">
            <span className="mono-val">{schedule.totalPlants}</span> total plants across{' '}
            <span className="mono-val">{schedule.rows.length}</span> Plant Species ·{' '}
            {schedule.keptExistingFeatures.length} kept{' '}
            {schedule.keptExistingFeatures.length === 1 ? 'Existing Feature' : 'Existing Features'}{' '}
            excluded from purchase quantities
          </p>
        </div>

        {isDrawer && (
          <div className="schedule-actions">
            {onExportCsv && (
              <button type="button" className="btn-secondary" onClick={onExportCsv}>
                <Download size={13} aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            )}
            {onOpenPlantingPlan && (
              <button type="button" className="btn-primary" onClick={onOpenPlantingPlan}>
                <FileSpreadsheet size={13} aria-hidden="true" />
                <span>Planting Plan</span>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                className="icon-close-btn"
                aria-label="Close Plant Schedule"
                onClick={onClose}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="schedule-summary-strip">
        <div className="schedule-metric-pill">
          <span className="metric-label">Total Bulk Mulch</span>
          <span className="metric-value mono-val">
            {mulchBulkLabel} ({schedule.totalMulchBags2CuFt} bags · 2 cu ft)
          </span>
        </div>

        {schedule.bedMulch.length > 0 && (
          <div className="schedule-bed-mulch-list">
            {schedule.bedMulch.map((b) => (
              <span key={b.bedId} className="bed-mulch-chip">
                {b.bedName}: {formatMulchBulk(b.cuFt, units)} @ {formatMulchDepth(b.mulchDepthInches, units)}
              </span>
            ))}
          </div>
        )}
      </div>

      {schedule.removedExistingFeatures.length > 0 && (
        <div className="schedule-remove-callout" role="note">
          <Trash2 size={14} aria-hidden="true" />
          <div>
            <strong>Existing Features marked Remove:</strong>{' '}
            {schedule.removedExistingFeatures.map((feat, idx) => (
              <span key={feat.id}>
                {idx > 0 ? ', ' : ''}
                {feat.name} ({feat.stratum}, {formatLength(feat.canopyRadiusFt * 2, units, 0)} spread)
              </span>
            ))}
          </div>
        </div>
      )}

      {schedule.rows.length === 0 ? (
        <p className="schedule-empty">
          No plants placed in this Design Scenario yet. Use Add Plant to place species inside a Garden Bed.
        </p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={captionId}
          className="table-wrapper"
        >
          <table className="plant-schedule-table" style={tableLabelStyle}>
            <caption id={captionId} className="visually-hidden">
              Plant Schedule for {scenario.name}
            </caption>
            <thead>
              <tr>
                <th scope="col">Plant Species</th>
                <th scope="col">Code</th>
                <th scope="col">Vertical Stratum</th>
                <th scope="col">Qty</th>
                <th scope="col">Mature Spread</th>
                <th scope="col">Spacing</th>
                <th scope="col">Sun Range</th>
                <th scope="col">Garden Beds</th>
              </tr>
            </thead>
            <tbody>
              {schedule.rows.map((row) => (
                <tr key={row.species.id}>
                  <th scope="row" className="species-row-header">
                    <span className="species-common">{row.species.commonName}</span>
                    <span className="species-botanical">{row.species.botanicalName}</span>
                  </th>
                  <td className="mono-val">{row.species.code}</td>
                  <td>{row.species.stratum}</td>
                  <td className="mono-val">{row.quantity}</td>
                  <td className="mono-val">{formatLength(row.species.matureWidthFt, units, 1)}</td>
                  <td className="mono-val">{formatScheduleSpacing(row, units)}</td>
                  <td className="mono-val">
                    {row.species.sunMinHours}–{row.species.sunMaxHours}h
                  </td>
                  <td>{row.bedNames.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );

  if (isDrawer) {
    return (
      <section
        className="floating-card schedule-drawer"
        data-hud="schedule-drawer"
        aria-label="Plant Schedule"
      >
        {content}
      </section>
    );
  }

  return <section className="schedule-embedded" aria-label="Plant Schedule">{content}</section>;
};
