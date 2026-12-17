import React, { useId } from 'react';
import { RotateCcw, ShieldAlert, X } from 'lucide-react';
import { DEFAULT_CLEARANCE_SETTINGS } from '../../data/sampleSite';
import type { ClearanceSettings, UnitSystem } from '../../types/domain';
import { formatLength } from '../../utils/units';

export interface BuffersPopupProps {
  settings: ClearanceSettings;
  units: UnitSystem;
  onChange: (settings: ClearanceSettings) => void;
  onClose: () => void;
}

export const BuffersPopup: React.FC<BuffersPopupProps> = ({
  settings,
  units,
  onChange,
  onClose,
}) => {
  const foundationId = useId();
  const hardscapeId = useId();
  const lotLineId = useId();

  return (
    <section
      className="floating-card dock-popover"
      data-hud="buffers-popover"
      aria-label="Clearance Buffer settings"
    >
      <div className="popover-header">
        <div className="popover-title-row">
          <ShieldAlert size={15} aria-hidden="true" />
          <div>
            <h2>Clearance Buffers</h2>
            <p className="popover-subtitle">Soft canopy setbacks (defaults: 1 ft foundation, 0 ft walk/lot)</p>
          </div>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close Clearance Buffers"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="popover-body">
        <div className="slider-field">
          <div className="slider-label-row">
            <label htmlFor={foundationId}>Foundation buffer</label>
            <span className="mono-val slider-value">
              {formatLength(settings.foundationBufferFt, units, 1)}
            </span>
          </div>
          <input
            id={foundationId}
            type="range"
            min={0}
            max={4}
            step={0.5}
            value={settings.foundationBufferFt}
            onChange={(e) =>
              onChange({ ...settings, foundationBufferFt: Number(e.target.value) })
            }
          />
        </div>

        <div className="slider-field">
          <div className="slider-label-row">
            <label htmlFor={hardscapeId}>Hardscape buffer</label>
            <span className="mono-val slider-value">
              {formatLength(settings.hardscapeBufferFt, units, 1)}
            </span>
          </div>
          <input
            id={hardscapeId}
            type="range"
            min={0}
            max={2}
            step={0.5}
            value={settings.hardscapeBufferFt}
            onChange={(e) =>
              onChange({ ...settings, hardscapeBufferFt: Number(e.target.value) })
            }
          />
        </div>

        <div className="slider-field">
          <div className="slider-label-row">
            <label htmlFor={lotLineId}>Property boundary buffer</label>
            <span className="mono-val slider-value">
              {formatLength(settings.lotLineBufferFt, units, 1)}
            </span>
          </div>
          <input
            id={lotLineId}
            type="range"
            min={0}
            max={4}
            step={0.5}
            value={settings.lotLineBufferFt}
            onChange={(e) =>
              onChange({ ...settings, lotLineBufferFt: Number(e.target.value) })
            }
          />
        </div>

        <button
          type="button"
          className="btn-secondary"
          onClick={() => onChange(DEFAULT_CLEARANCE_SETTINGS)}
        >
          <RotateCcw size={13} aria-hidden="true" />
          <span>Reset Defaults</span>
        </button>
      </div>
    </section>
  );
};
