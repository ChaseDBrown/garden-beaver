import React, { useId } from 'react';
import { Scissors, Trash2, X } from 'lucide-react';
import { bedAreaSqFt, estimateMulch, polygonArea } from '../../engine/geometry';
import type { GardenBed, MoistureLevel, SpacingMode, UnitSystem } from '../../types/domain';
import { formatArea, formatMulchBulk, formatMulchDepth } from '../../utils/units';

export interface BedInspectorPopupProps {
  bed: GardenBed;
  units: UnitSystem;
  isCutoutActive: boolean;
  activeVertexIndex: number | null;
  onToggleCutout: () => void;
  onDeleteCutout: (bedId: string, cutoutIndex: number) => void;
  onToggleVertexSmooth: (bedId: string, index: number) => void;
  onDeleteVertex: (bedId: string, index: number) => void;
  onUpdateBed: (bedId: string, patch: Partial<GardenBed>) => void;
  onDeleteBed: (bedId: string) => void;
  onClose: () => void;
}

export const BedInspectorPopup: React.FC<BedInspectorPopupProps> = ({
  bed,
  units,
  isCutoutActive,
  activeVertexIndex,
  onToggleCutout,
  onDeleteCutout,
  onToggleVertexSmooth,
  onDeleteVertex,
  onUpdateBed,
  onDeleteBed,
  onClose,
}) => {
  const idPrefix = useId();
  const area = bedAreaSqFt(bed);
  const depthIn = bed.mulchDepthInches ?? 3;
  const mulch = estimateMulch(area, depthIn);
  const depthDisplay = formatMulchDepth(depthIn, units);

  const activeVertex =
    activeVertexIndex !== null && activeVertexIndex >= 0 && activeVertexIndex < bed.vertices.length
      ? bed.vertices[activeVertexIndex]
      : null;

  const stepDepth = (delta: number) => {
    const next = Math.min(8, Math.max(0.5, Math.round((depthIn + delta) * 2) / 2));
    onUpdateBed(bed.id, { mulchDepthInches: next });
  };

  return (
    <aside
      className="floating-card right-popup"
      data-hud="inspector-popup"
      aria-label="Selected garden bed details"
    >
      <div className="popup-head">
        <h3>{bed.name || 'Untitled Garden Bed'}</h3>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close bed inspector"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <p className="micro-caption">
        Drag vertices to reshape · click a handle to toggle <strong>curved (●)</strong> vs{' '}
        <strong>sharp (■)</strong> · click <strong>(+)</strong> to insert · Del/right-click to
        remove.
      </p>

      <div className="control-row">
        <label htmlFor={`${idPrefix}-bed-name`} className="control-label">
          Bed Name
        </label>
        <input
          id={`${idPrefix}-bed-name`}
          type="text"
          value={bed.name}
          onChange={(e) => onUpdateBed(bed.id, { name: e.target.value })}
        />
      </div>

      <div className="inline-inputs">
        <div className="control-row">
          <label htmlFor={`${idPrefix}-bed-spacing`} className="control-label">
            Default Spacing Mode
          </label>
          <select
            id={`${idPrefix}-bed-spacing`}
            value={bed.defaultSpacingMode}
            onChange={(e) =>
              onUpdateBed(bed.id, { defaultSpacingMode: e.target.value as SpacingMode })
            }
          >
            <option value="Strict">Strict</option>
            <option value="Natural Touch">Natural Touch</option>
            <option value="Massing Drift">Massing Drift</option>
          </select>
        </div>

        <div className="control-row">
          <label htmlFor={`${idPrefix}-bed-moisture`} className="control-label">
            Soil Moisture Override
          </label>
          <select
            id={`${idPrefix}-bed-moisture`}
            value={bed.moistureOverride ?? ''}
            onChange={(e) =>
              onUpdateBed(bed.id, {
                moistureOverride: (e.target.value || undefined) as MoistureLevel | undefined,
              })
            }
          >
            <option value="">Auto from Slope</option>
            <option value="Dry">Dry</option>
            <option value="Medium">Medium</option>
            <option value="Wet">Wet</option>
          </select>
        </div>
      </div>

      <div className="control-row">
        <label htmlFor={`${idPrefix}-bed-mulch`} className="control-label">
          Mulch / Edging Note
        </label>
        <input
          id={`${idPrefix}-bed-mulch`}
          type="text"
          value={bed.mulchType}
          onChange={(e) => onUpdateBed(bed.id, { mulchType: e.target.value })}
        />
      </div>

      <div className="control-row">
        <div className="control-label-row">
          <label htmlFor={`${idPrefix}-mulch-depth`} className="control-label">
            Mulch Depth
          </label>
          <span className="mono-val depth-readout">{depthDisplay}</span>
        </div>
        <div className="depth-control-row">
          <button
            type="button"
            className="step-btn"
            aria-label="Decrease mulch depth"
            disabled={depthIn <= 0.5}
            onClick={() => stepDepth(-0.5)}
          >
            −
          </button>
          <input
            id={`${idPrefix}-mulch-depth`}
            type="range"
            min={0.5}
            max={8}
            step={0.5}
            value={depthIn}
            onChange={(e) => {
              const v = Number.parseFloat(e.target.value);
              if (!Number.isNaN(v)) {
                onUpdateBed(bed.id, { mulchDepthInches: Math.min(8, Math.max(0.5, v)) });
              }
            }}
          />
          <button
            type="button"
            className="step-btn"
            aria-label="Increase mulch depth"
            disabled={depthIn >= 8}
            onClick={() => stepDepth(0.5)}
          >
            +
          </button>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-box">
          <span className="metric-label">Net Area</span>
          <span className="metric-value mono-val">{formatArea(area, units)}</span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Est. Mulch ({depthDisplay})</span>
          <span className="metric-value mono-val">
            {formatMulchBulk(mulch.cuFt, units)} · {mulch.bags2CuFt} bags
          </span>
        </div>
      </div>

      {activeVertex && activeVertexIndex !== null && (
        <div className="vertex-bar">
          <span className="vertex-bar-label">
            Vertex #{activeVertexIndex + 1} ({activeVertex.smooth ? 'Curved' : 'Sharp'})
          </span>
          <div className="tool-btn-row">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onToggleVertexSmooth(bed.id, activeVertexIndex)}
            >
              {activeVertex.smooth ? 'Make Sharp' : 'Make Curved'}
            </button>
            <button
              type="button"
              className="btn-danger-ghost"
              disabled={bed.vertices.length <= 3}
              onClick={() => onDeleteVertex(bed.id, activeVertexIndex)}
            >
              Delete Vertex
            </button>
          </div>
        </div>
      )}

      {bed.cutouts.length > 0 && (
        <div className="cutout-list" aria-label="Interior cutouts">
          <span className="control-label">Cutouts ({bed.cutouts.length})</span>
          {bed.cutouts.map((cutout, idx) => (
            <div key={`cutout-${idx}`} className="cutout-item">
              <span className="mono-val">
                Cutout {idx + 1} ({formatArea(polygonArea(cutout), units)})
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove cutout ${idx + 1}`}
                onClick={() => onDeleteCutout(bed.id, idx)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="tool-btn-row">
        <button
          type="button"
          className={isCutoutActive ? 'btn-primary flex-1' : 'btn-secondary flex-1'}
          onClick={onToggleCutout}
        >
          <Scissors size={13} aria-hidden="true" />
          <span>{isCutoutActive ? 'Drawing Cutout…' : 'Add Cutout'}</span>
        </button>
        <button
          type="button"
          className="btn-danger-ghost"
          onClick={() => onDeleteBed(bed.id)}
          aria-label="Delete garden bed"
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
};
