import React from 'react';
import type { PlantColorMode, VerticalStratum } from '../../types/domain';
import { STRATUM_COLORS, SUN_NEED_COLORS } from '../../utils/plantColors';

export interface PlantColorLegendProps {
  colorMode: PlantColorMode;
  onChangeColorMode: (mode: PlantColorMode) => void;
}

const STRATUM_KEYS: readonly { stratum: VerticalStratum; label: string }[] = [
  { stratum: 'Tree', label: 'Tree (Transparent)' },
  { stratum: 'Shrub', label: 'Shrub' },
  { stratum: 'Perennial', label: 'Perennial' },
  { stratum: 'Groundcover', label: 'Groundcover' },
];

export const PlantColorLegend: React.FC<PlantColorLegendProps> = ({
  colorMode,
  onChangeColorMode,
}) => {
  return (
    <aside
      className="floating-legend"
      data-hud="color-legend"
      aria-label="Plant color coding legend"
    >
      <div className="legend-mode-row" role="group" aria-label="Color Code mode">
        <button
          type="button"
          className="seg-btn"
          aria-pressed={colorMode === 'stratum'}
          onClick={() => onChangeColorMode('stratum')}
        >
          Layer
        </button>
        <button
          type="button"
          className="seg-btn"
          aria-pressed={colorMode === 'bloom'}
          onClick={() => onChangeColorMode('bloom')}
        >
          Bloom
        </button>
        <button
          type="button"
          className="seg-btn"
          aria-pressed={colorMode === 'sun'}
          onClick={() => onChangeColorMode('sun')}
        >
          Sun
        </button>
      </div>

      {colorMode === 'stratum' && (
        <div className="legend-swatch-grid">
          {STRATUM_KEYS.map(({ stratum, label }) => {
            const swatch = STRATUM_COLORS[stratum];
            return (
              <span key={stratum} className="legend-swatch-item">
                <span
                  className="legend-swatch-dot"
                  style={{
                    background: swatch.fill,
                    borderColor: swatch.stroke,
                    opacity: stratum === 'Tree' ? 0.55 : 1,
                  }}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </span>
            );
          })}
        </div>
      )}

      {colorMode === 'sun' && (
        <div className="legend-swatch-grid">
          {SUN_NEED_COLORS.map((band) => (
            <span key={band.key} className="legend-swatch-item">
              <span
                className="legend-swatch-dot"
                style={{ background: band.fill, borderColor: band.stroke }}
                aria-hidden="true"
              />
              <span>{band.label}</span>
            </span>
          ))}
        </div>
      )}

      {colorMode === 'bloom' && (
        <p className="legend-bloom-note">
          Bloom season color shown on canopy fill (dark border for crisp contrast).
        </p>
      )}

      <div className="legend-fixed-key">
        <span className="legend-fixed-swatch" aria-hidden="true" />
        <span>Existing (Fixed)</span>
      </div>
    </aside>
  );
};
