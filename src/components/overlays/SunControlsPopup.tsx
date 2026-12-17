import React, { useId } from 'react';
import { Sun, X } from 'lucide-react';
import { SUN_BAND_LEGEND, TIMEFRAME_OPTIONS } from '../../engine/solarEngine';
import type { SunDisplayMode, SunTimeframe } from '../../types/domain';

export interface SunControlsPopupProps {
  showSunMap: boolean;
  displayMode: SunDisplayMode;
  timeframe: SunTimeframe;
  opacity: number;
  showSlopeZones: boolean;
  onToggleSunMap: () => void;
  onChangeDisplayMode: (mode: SunDisplayMode) => void;
  onChangeTimeframe: (timeframe: SunTimeframe) => void;
  onChangeOpacity: (opacity: number) => void;
  onToggleSlopeZones: () => void;
  onClose: () => void;
}

export const SunControlsPopup: React.FC<SunControlsPopupProps> = ({
  showSunMap,
  displayMode,
  timeframe,
  opacity,
  showSlopeZones,
  onToggleSunMap,
  onChangeDisplayMode,
  onChangeTimeframe,
  onChangeOpacity,
  onToggleSlopeZones,
  onClose,
}) => {
  const showSunId = useId();
  const timeframeId = useId();
  const opacityId = useId();
  const slopeId = useId();

  const timeframeIdx = Math.max(
    0,
    TIMEFRAME_OPTIONS.findIndex((opt) => opt.id === timeframe),
  );
  const currentOption = TIMEFRAME_OPTIONS[timeframeIdx] ?? TIMEFRAME_OPTIONS[0]!;

  return (
    <section
      className="floating-card dock-popover"
      data-hud="sun-popover"
      aria-label="Sun Map display controls"
    >
      <header className="popover-header">
        <div className="popover-title-row">
          <Sun size={15} aria-hidden="true" />
          <h2>Sun Map &amp; Slope Zones</h2>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close Sun Map controls"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="popover-body">
        <label className="check-row" htmlFor={showSunId}>
          <input
            id={showSunId}
            type="checkbox"
            checked={showSunMap}
            onChange={onToggleSunMap}
          />
          <span>Show Sun Map overlay</span>
        </label>

        <div className="segmented-row" role="group" aria-label="Sun Map display mode">
          <button
            type="button"
            className="seg-btn"
            aria-pressed={displayMode === 'continuous'}
            onClick={() => onChangeDisplayMode('continuous')}
          >
            Continuous Hours
          </button>
          <button
            type="button"
            className="seg-btn"
            aria-pressed={displayMode === 'bands'}
            onClick={() => onChangeDisplayMode('bands')}
          >
            Horticultural Bands
          </button>
        </div>

        {displayMode === 'continuous' ? (
          <div className="sun-legend-continuous">
            <div className="sun-gradient-bar" aria-hidden="true" />
            <div className="sun-gradient-ticks mono-val">
              <span>0h Shade</span>
              <span>3h</span>
              <span>6h</span>
              <span>10h+ Sun</span>
            </div>
          </div>
        ) : (
          <div className="sun-bands-legend">
            {SUN_BAND_LEGEND.map((item) => (
              <div key={item.band} className="sun-band-chip">
                <span
                  className="sun-band-swatch"
                  style={{ backgroundColor: item.hex }}
                  aria-hidden="true"
                />
                <span className="sun-band-name">{item.band}</span>
                <span className="sun-band-range mono-val">{item.rangeLabel}</span>
              </div>
            ))}
          </div>
        )}

        <div className="slider-field">
          <div className="slider-label-row">
            <label htmlFor={timeframeId}>Sun timeframe</label>
            <span className="slider-value">{currentOption.label}</span>
          </div>
          <input
            id={timeframeId}
            type="range"
            min={0}
            max={TIMEFRAME_OPTIONS.length - 1}
            step={1}
            value={timeframeIdx}
            aria-valuetext={currentOption.label}
            onChange={(e) => {
              const next = TIMEFRAME_OPTIONS[Number(e.target.value)];
              if (next) onChangeTimeframe(next.id);
            }}
          />
          <div className="slider-ticks">
            <span>May–Sep Avg</span>
            <span>Jun 21</span>
            <span>Oct</span>
          </div>
        </div>

        <div className="slider-field">
          <div className="slider-label-row">
            <label htmlFor={opacityId}>Sun Map opacity</label>
            <span className="slider-value mono-val">{Math.round(opacity * 100)}%</span>
          </div>
          <input
            id={opacityId}
            type="range"
            min={20}
            max={90}
            step={5}
            value={Math.round(opacity * 100)}
            aria-valuetext={`${Math.round(opacity * 100)} percent`}
            onChange={(e) => onChangeOpacity(Number(e.target.value) / 100)}
          />
        </div>

        <label className="check-row" htmlFor={slopeId}>
          <input
            id={slopeId}
            type="checkbox"
            checked={showSlopeZones}
            onChange={onToggleSlopeZones}
          />
          <span>Show Slope Zones</span>
        </label>
      </div>
    </section>
  );
};
