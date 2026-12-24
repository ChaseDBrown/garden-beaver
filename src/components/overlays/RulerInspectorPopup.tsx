import React, { useId } from 'react';
import { Ruler, Trash2, X } from 'lucide-react';
import {
  computeRulerMetrics,
  formatRulerGapSummary,
  resolveRulerDisplayLabel,
} from '../../engine/rulers';
import type {
  MeasurementRuler,
  PlantPlacement,
  PlantSpecies,
  UnitSystem,
} from '../../types/domain';
import { formatLength } from '../../utils/units';

export interface RulerInspectorPopupProps {
  ruler: MeasurementRuler;
  rulerIndex: number;
  placements: readonly PlantPlacement[];
  speciesMap: ReadonlyMap<string, PlantSpecies>;
  units: UnitSystem;
  onUpdateRuler: (rulerId: string, patch: Partial<MeasurementRuler>) => void;
  onDelete: (rulerId: string) => void;
  onClose: () => void;
}

export const RulerInspectorPopup: React.FC<RulerInspectorPopupProps> = ({
  ruler,
  rulerIndex,
  placements,
  speciesMap,
  units,
  onUpdateRuler,
  onDelete,
  onClose,
}) => {
  const labelInputId = useId();
  const displayLabel = resolveRulerDisplayLabel(ruler, rulerIndex);
  const metrics = computeRulerMetrics(ruler, placements, speciesMap);

  return (
    <aside
      className="floating-card right-popup"
      data-hud="ruler-inspector-popup"
      aria-label="Measurement ruler inspector"
    >
      <div className="popup-head">
        <div className="popover-title-row">
          <Ruler size={15} aria-hidden="true" />
          <h3>{displayLabel}</h3>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close ruler inspector"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="metric-grid">
        <div className="metric-box">
          <span className="metric-label">Length</span>
          <span className="metric-value mono-val">
            {formatLength(metrics.lengthFt, units, 1)}
          </span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Canopy Clearance</span>
          <span className="metric-value mono-val">
            {metrics.canopyGapFt !== undefined
              ? formatRulerGapSummary(metrics.canopyGapFt, units)
              : '—'}
          </span>
        </div>
      </div>

      <div className="control-row">
        <label className="control-label" htmlFor={labelInputId}>
          Label
        </label>
        <input
          id={labelInputId}
          type="text"
          maxLength={40}
          placeholder={`Ruler ${rulerIndex + 1}`}
          value={ruler.label ?? ''}
          onChange={(e) =>
            onUpdateRuler(ruler.id, {
              label: e.target.value,
            })
          }
        />
        <span className="micro-caption">
          {metrics.startSpecies && metrics.endSpecies
            ? `Snapped: ${metrics.startSpecies.commonName} ↔ ${metrics.endSpecies.commonName}`
            : 'Drag endpoints onto placed plants while Snap is On to measure canopy gap or overlap.'}
        </span>
      </div>

      <div className="tool-btn-row">
        <button
          type="button"
          className="btn-danger-ghost flex-1"
          onClick={() => onDelete(ruler.id)}
        >
          <Trash2 size={13} aria-hidden="true" />
          <span>Delete Ruler</span>
        </button>
      </div>
    </aside>
  );
};
