import React from 'react';
import { TreePine, X } from 'lucide-react';
import type {
  ExistingFeature,
  FeatureStatus,
  Obstacle,
  UnitSystem,
} from '../../types/domain';
import { formatLength } from '../../utils/units';

export interface ExistingTreesPopupProps {
  scenarioName: string;
  existingFeatures: readonly ExistingFeature[];
  featureStatuses: Readonly<Record<string, FeatureStatus>>;
  featureHeightOverrides?: Readonly<Record<string, number>>;
  obstacles: readonly Obstacle[];
  obstacleHeightOverrides?: Readonly<Record<string, number>>;
  units: UnitSystem;
  onSetFeatureStatus: (featureId: string, status: FeatureStatus) => void;
  onSetFeatureHeight: (featureId: string, heightFt: number) => void;
  onSetObstacleHeight: (obstacleId: string, heightFt: number) => void;
  onClose: () => void;
}

export const ExistingTreesPopup: React.FC<ExistingTreesPopupProps> = ({
  scenarioName,
  existingFeatures,
  featureStatuses,
  featureHeightOverrides,
  obstacles,
  obstacleHeightOverrides,
  units,
  onSetFeatureStatus,
  onSetFeatureHeight,
  onSetObstacleHeight,
  onClose,
}) => {
  const shadowObstacles = obstacles.filter((o) => o.castsShadow);

  return (
    <section
      className="floating-card dock-popover wide-pop"
      data-hud="trees-popover"
      aria-label="Existing Features and Obstacle heights"
    >
      <header className="popover-header">
        <div>
          <div className="popover-title-row">
            <TreePine size={15} aria-hidden="true" />
            <h2>Existing Features &amp; Heights</h2>
          </div>
          <p className="popover-subtitle">Keep/Remove scoped to {scenarioName}</p>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close Existing Features"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="popover-body">
        <h3 className="popover-section-title">Existing Features</h3>
        <div className="feature-toggle-list">
          {existingFeatures.map((feat) => {
            const status = featureStatuses[feat.id] ?? 'Keep';
            const isKept = status === 'Keep';
            const effectiveHeightFt = featureHeightOverrides?.[feat.id] ?? feat.heightFt;
            const heightDecimals = Number.isInteger(effectiveHeightFt) ? 0 : 1;
            const hasHeightSlider =
              isKept &&
              (feat.stratum === 'Tree' || feat.stratum === 'Shrub') &&
              feat.heightFt > 0 &&
              feat.canopyRadiusFt > 0;
            const isShrub = feat.stratum === 'Shrub';
            return (
              <div
                key={feat.id}
                className="feature-toggle-row"
                data-testid={`feature-row-${feat.id}`}
              >
                <div className="feature-toggle-top">
                  <div className="feature-meta">
                    <div className="feature-name">{feat.name}</div>
                    <div className="feature-sub">
                      {feat.stratum} · {feat.transmission} · {formatLength(effectiveHeightFt, units, heightDecimals)}
                    </div>
                  </div>
                  <div className="keep-remove-group" role="group" aria-label={`${feat.name} status`}>
                    <button
                      type="button"
                      className="kr-btn keep"
                      aria-pressed={isKept}
                      onClick={() => onSetFeatureStatus(feat.id, 'Keep')}
                    >
                      Keep
                    </button>
                    <button
                      type="button"
                      className="kr-btn remove"
                      aria-pressed={!isKept}
                      onClick={() => onSetFeatureStatus(feat.id, 'Remove')}
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {hasHeightSlider && (
                  <div className="slider-field">
                    <div className="slider-label-row">
                      <label htmlFor={`feat-h-${feat.id}`}>{feat.name} height</label>
                      <span className="slider-value mono-val">
                        {formatLength(effectiveHeightFt, units, heightDecimals)}
                      </span>
                    </div>
                    <input
                      id={`feat-h-${feat.id}`}
                      type="range"
                      min={isShrub ? 1 : 8}
                      max={isShrub ? 20 : 50}
                      step={isShrub ? 0.5 : 1}
                      value={effectiveHeightFt}
                      onChange={(e) => onSetFeatureHeight(feat.id, Number(e.target.value))}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {shadowObstacles.length > 0 && (
          <>
            <h3 className="popover-section-title">Obstacle Heights</h3>
            <div className="feature-toggle-list">
              {shadowObstacles.map((obs) => {
                const maxH = obs.kind === 'fence' ? 12 : 36;
                const effectiveHeightFt = obstacleHeightOverrides?.[obs.id] ?? obs.heightFt;
                return (
                  <div key={obs.id} className="feature-toggle-row">
                    <div className="slider-field">
                      <div className="slider-label-row">
                        <label htmlFor={`obs-h-${obs.id}`}>{obs.name} height</label>
                        <span className="slider-value mono-val">
                          {formatLength(effectiveHeightFt, units, 0)}
                        </span>
                      </div>
                      <input
                        id={`obs-h-${obs.id}`}
                        type="range"
                        min={2}
                        max={maxH}
                        step={1}
                        value={effectiveHeightFt}
                        onChange={(e) => onSetObstacleHeight(obs.id, Number(e.target.value))}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
