import React, { useId } from 'react';
import { Building2, Trash2, Trees, TrendingDown, X } from 'lucide-react';
import {
  BOTANICAL_ATLAS_THEME,
  getObstacleFill,
  getReadableInkForFill,
} from '../../theme/botanicalAtlas';
import type {
  ExistingFeature,
  ExistingFeatureKind,
  LightTransmission,
  Obstacle,
  ObstacleKind,
  Point,
  SelectedSiteItem,
  SlopeDrainage,
  SlopeZone,
  Steepness,
  UnitSystem,
  VerticalStratum,
} from '../../types/domain';
import { normalizeDegrees } from '../../utils/exif';
import { formatLength } from '../../utils/units';

const STRUCTURE_SWATCHES = [
  { label: 'Warm Siding', hex: '#DFD9CB' },
  { label: 'Cool Concrete', hex: '#D4D8D5' },
  { label: 'Flagstone', hex: '#B9B2A3' },
  { label: 'Cedar Wood', hex: '#9B7554' },
  { label: 'Brick', hex: '#C68571' },
  { label: 'Slate Roof', hex: '#8A969C' },
  { label: 'Charcoal', hex: '#545E5A' },
] as const;

const EXISTING_PLANT_SWATCHES = [
  { label: 'Slate Wireframe', hex: '#59665E' },
  { label: 'Deep Pine', hex: '#376148' },
  { label: 'Maple Russet', hex: '#8F4D3D' },
  { label: 'Olive Sage', hex: '#687C55' },
  { label: 'Warm Bronze', hex: '#7D634A' },
] as const;

export interface SiteFixtureInspectorProps {
  selectedItem: SelectedSiteItem;
  obstacles: readonly Obstacle[];
  existingFeatures: readonly ExistingFeature[];
  slopeZones?: readonly SlopeZone[];
  units: UnitSystem;
  hasChipBar?: boolean;
  onUpdateObstacle: (obstacleId: string, patch: Partial<Obstacle>) => void;
  onDeleteObstacle: (obstacleId: string) => void;
  onUpdateExisting: (featureId: string, patch: Partial<ExistingFeature>) => void;
  onDeleteExisting: (featureId: string) => void;
  onUpdateSlopeZone?: (zoneId: string, patch: Partial<SlopeZone>) => void;
  onDeleteSlopeZone?: (zoneId: string) => void;
  onClose: () => void;
}

const COMPASS_DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

function formatFlowCompassLabel(angleDeg: number): string {
  const normalized = normalizeDegrees(angleDeg);
  const idx = Math.round(normalized / 45) % COMPASS_DIRECTIONS.length;
  return `${Math.round(normalized)}° · ${COMPASS_DIRECTIONS[idx] ?? 'N'}`;
}

interface LabelOptionsRowProps {
  wrapLabel: boolean | undefined;
  labelOffset: Point | undefined;
  onToggleWrap: (checked: boolean) => void;
  onResetOffset: () => void;
}

const LabelOptionsRow: React.FC<LabelOptionsRowProps> = ({
  wrapLabel,
  labelOffset,
  onToggleWrap,
  onResetOffset,
}) => {
  const hasOffset = Boolean(labelOffset && (labelOffset.x !== 0 || labelOffset.y !== 0));
  return (
    <div className="label-options-row">
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={Boolean(wrapLabel)}
          onChange={(e) => onToggleWrap(e.target.checked)}
        />
        <span>Wrap label</span>
      </label>
      {hasOffset && (
        <button type="button" className="text-btn" onClick={onResetOffset}>
          Reset label position
        </button>
      )}
    </div>
  );
};

function stratumToKind(stratum: VerticalStratum): ExistingFeatureKind {
  switch (stratum) {
    case 'Tree':
      return 'tree';
    case 'Shrub':
      return 'shrub';
    case 'Perennial':
    case 'Groundcover':
      return 'perennial';
  }
}

export const SiteFixtureInspector: React.FC<SiteFixtureInspectorProps> = ({
  selectedItem,
  obstacles,
  existingFeatures,
  slopeZones = [],
  units,
  hasChipBar = false,
  onUpdateObstacle,
  onDeleteObstacle,
  onUpdateExisting,
  onDeleteExisting,
  onUpdateSlopeZone,
  onDeleteSlopeZone,
  onClose,
}) => {
  const idPrefix = useId();
  const popupClass = hasChipBar
    ? 'floating-card right-popup has-chip-bar'
    : 'floating-card right-popup';

  if (selectedItem.kind === 'obstacle') {
    const obs = obstacles.find((o) => o.id === selectedItem.id);
    if (!obs) return null;

    const currentFill = getObstacleFill(obs);
    const adaptiveInk = getReadableInkForFill(currentFill);

    return (
      <aside
        className={popupClass}
        data-hud="inspector-popup"
        aria-label={`Edit Obstacle: ${obs.name}`}
      >
        <header className="popup-head">
          <div className="inspector-heading-group">
            <Building2 size={15} aria-hidden="true" />
            <h3>Edit Structure / Obstacle</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close fixture inspector"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </header>

        <p className="micro-caption">
          Drag corner handles to reshape, click <strong>(+)</strong> midpoints to insert vertices,
          press Delete / right-click a vertex to remove, or drag the label to reposition it.
        </p>

        <div className="control-row">
          <label htmlFor={`${idPrefix}-obs-name`} className="control-label">
            Fixture Name
          </label>
          <input
            id={`${idPrefix}-obs-name`}
            type="text"
            value={obs.name}
            onChange={(e) => onUpdateObstacle(obs.id, { name: e.target.value })}
          />
        </div>

        {obs.kind !== 'fence' && (
          <LabelOptionsRow
            wrapLabel={obs.wrapLabel}
            labelOffset={obs.labelOffset}
            onToggleWrap={(checked) =>
              onUpdateObstacle(obs.id, { wrapLabel: checked || undefined })
            }
            onResetOffset={() => onUpdateObstacle(obs.id, { labelOffset: undefined })}
          />
        )}

        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor={`${idPrefix}-obs-kind`} className="control-label">
              Category
            </label>
            <select
              id={`${idPrefix}-obs-kind`}
              value={obs.kind}
              onChange={(e) => {
                const kind = e.target.value as ObstacleKind;
                onUpdateObstacle(obs.id, {
                  kind,
                  isFoundation: kind === 'house' || kind === 'porch',
                  isHardscape: kind === 'hardscape',
                  castsShadow: kind !== 'hardscape' && obs.heightFt > 0,
                });
              }}
            >
              <option value="house">House / Building</option>
              <option value="porch">Porch / Deck</option>
              <option value="hardscape">Driveway / Patio / Walk</option>
              <option value="fence">Fence / Wall</option>
            </select>
          </div>

          <div className="control-row">
            <div className="control-label-row">
              <label htmlFor={`${idPrefix}-obs-height`} className="control-label">
                Height (ft)
              </label>
              <span className="mono-val control-val">{formatLength(obs.heightFt, units, 0)}</span>
            </div>
            <input
              id={`${idPrefix}-obs-height`}
              type="number"
              min={0}
              max={60}
              step={1}
              value={obs.heightFt}
              onChange={(e) => {
                const h = Math.max(0, Number.parseFloat(e.target.value) || 0);
                onUpdateObstacle(obs.id, { heightFt: h, castsShadow: h > 0 });
              }}
            />
          </div>
        </div>

        <div className="control-row">
          <div className="control-label-row">
            <span className="control-label">Fixture Color</span>
            <span className="color-contrast-preview mono-val" style={{ backgroundColor: currentFill, color: adaptiveInk }}>
              Aa
            </span>
            {obs.color && (
              <button
                type="button"
                className="text-btn"
                aria-label="Reset fixture color"
                onClick={() => onUpdateObstacle(obs.id, { color: undefined })}
              >
                Reset
              </button>
            )}
          </div>
          <div className="color-swatch-row">
            {STRUCTURE_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                className={obs.color === sw.hex ? 'color-swatch-btn active' : 'color-swatch-btn'}
                style={{ backgroundColor: sw.hex }}
                title={sw.label}
                aria-label={`Set color to ${sw.label}`}
                aria-pressed={obs.color === sw.hex}
                onClick={() => onUpdateObstacle(obs.id, { color: sw.hex })}
              />
            ))}
            <input
              type="color"
              className="color-picker-input"
              aria-label="Custom fixture color"
              value={currentFill}
              onChange={(e) => onUpdateObstacle(obs.id, { color: e.target.value })}
            />
          </div>
        </div>

        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={obs.castsShadow}
            onChange={(e) => onUpdateObstacle(obs.id, { castsShadow: e.target.checked })}
          />
          <span>Casts shadows on Sun Map</span>
        </label>

        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={Boolean(obs.isFoundation)}
            onChange={(e) =>
              onUpdateObstacle(obs.id, {
                isFoundation: e.target.checked,
                isHardscape: e.target.checked ? false : obs.isHardscape,
              })
            }
          />
          <span>Enforce foundation clearance buffer</span>
        </label>

        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={Boolean(obs.isHardscape)}
            onChange={(e) =>
              onUpdateObstacle(obs.id, {
                isHardscape: e.target.checked,
                isFoundation: e.target.checked ? false : obs.isFoundation,
              })
            }
          />
          <span>Enforce hardscape clearance buffer</span>
        </label>

        <footer className="inspector-footer">
          <button
            type="button"
            className="hud-btn danger"
            onClick={() => onDeleteObstacle(obs.id)}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>Delete Fixture</span>
          </button>
        </footer>
      </aside>
    );
  }

  if (selectedItem.kind === 'slope-zone') {
    const zone = slopeZones.find((z) => z.id === selectedItem.id);
    if (!zone) return null;

    const normalizedFlow = Math.round(normalizeDegrees(zone.flowAngleDeg));

    return (
      <aside
        className={popupClass}
        data-hud="inspector-popup"
        aria-label={`Edit Slope Zone: ${zone.name}`}
      >
        <header className="popup-head">
          <div className="inspector-heading-group">
            <TrendingDown size={15} aria-hidden="true" />
            <h3>Edit Slope Zone</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close fixture inspector"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </header>

        <p className="micro-caption">
          Drag corner handles to reshape, click <strong>(+)</strong> midpoints to insert vertices, or
          press Delete / right-click a vertex to remove.
        </p>

        <div className="control-row">
          <label htmlFor={`${idPrefix}-sz-name`} className="control-label">
            Zone Name
          </label>
          <input
            id={`${idPrefix}-sz-name`}
            type="text"
            value={zone.name}
            onChange={(e) => onUpdateSlopeZone?.(zone.id, { name: e.target.value })}
          />
        </div>

        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor={`${idPrefix}-sz-steepness`} className="control-label">
              Steepness
            </label>
            <select
              id={`${idPrefix}-sz-steepness`}
              value={zone.steepness}
              onChange={(e) =>
                onUpdateSlopeZone?.(zone.id, { steepness: e.target.value as Steepness })
              }
            >
              <option value="Flat">Flat</option>
              <option value="Gentle">Gentle</option>
              <option value="Moderate">Moderate</option>
              <option value="Steep">Steep</option>
            </select>
          </div>

          <div className="control-row">
            <label htmlFor={`${idPrefix}-sz-drainage`} className="control-label">
              Drainage
            </label>
            <select
              id={`${idPrefix}-sz-drainage`}
              value={zone.drainage}
              onChange={(e) =>
                onUpdateSlopeZone?.(zone.id, { drainage: e.target.value as SlopeDrainage })
              }
            >
              <option value="Dry">Dry</option>
              <option value="Average">Average</option>
              <option value="Wet">Wet</option>
            </select>
          </div>
        </div>

        <div className="control-row">
          <div className="control-label-row">
            <label htmlFor={`${idPrefix}-sz-flow`} className="control-label">
              Downslope Direction
            </label>
            <span className="mono-val control-val">
              {formatFlowCompassLabel(normalizedFlow)}
            </span>
          </div>
          <input
            id={`${idPrefix}-sz-flow`}
            type="range"
            min={0}
            max={359}
            step={1}
            value={normalizedFlow}
            onChange={(e) =>
              onUpdateSlopeZone?.(zone.id, { flowAngleDeg: Number.parseInt(e.target.value, 10) })
            }
          />
        </div>

        <div className="notes-field">
          <label htmlFor={`${idPrefix}-sz-notes`} className="section-label">
            Notes
          </label>
          <textarea
            id={`${idPrefix}-sz-notes`}
            className="hud-textarea"
            rows={3}
            placeholder="Add grade, runoff, or drainage observations…"
            value={zone.notes}
            onChange={(e) => onUpdateSlopeZone?.(zone.id, { notes: e.target.value })}
          />
        </div>

        <footer className="inspector-footer">
          <button
            type="button"
            className="hud-btn danger"
            onClick={() => onDeleteSlopeZone?.(zone.id)}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>Delete Slope Zone</span>
          </button>
        </footer>
      </aside>
    );
  }

  const feat = existingFeatures.find((f) => f.id === selectedItem.id);
  if (!feat) return null;

  return (
    <aside
      className={popupClass}
      data-hud="inspector-popup"
      aria-label={`Edit Existing Feature: ${feat.name}`}
    >
      <header className="popup-head">
        <div className="inspector-heading-group">
          <Trees size={15} aria-hidden="true" />
          <h3>Edit Existing Feature</h3>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close fixture inspector"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      <p className="micro-caption">
        Drag the feature or its label directly on the canvas to reposition. Locks automatically
        when leaving Site Review.
      </p>

      <div className="control-row">
        <label htmlFor={`${idPrefix}-ex-name`} className="control-label">
          Name
        </label>
        <input
          id={`${idPrefix}-ex-name`}
          type="text"
          value={feat.name}
          onChange={(e) => onUpdateExisting(feat.id, { name: e.target.value })}
        />
      </div>

      <LabelOptionsRow
        wrapLabel={feat.wrapLabel}
        labelOffset={feat.labelOffset}
        onToggleWrap={(checked) =>
          onUpdateExisting(feat.id, { wrapLabel: checked || undefined })
        }
        onResetOffset={() => onUpdateExisting(feat.id, { labelOffset: undefined })}
      />

      <div className="inline-inputs">
        <div className="control-row">
          <label htmlFor={`${idPrefix}-ex-stratum`} className="control-label">
            Vertical Stratum
          </label>
          <select
            id={`${idPrefix}-ex-stratum`}
            value={feat.stratum}
            onChange={(e) => {
              const stratum = e.target.value as VerticalStratum;
              onUpdateExisting(feat.id, {
                stratum,
                kind: stratumToKind(stratum),
              });
            }}
          >
            <option value="Tree">Tree</option>
            <option value="Shrub">Shrub</option>
            <option value="Perennial">Perennial</option>
            <option value="Groundcover">Groundcover</option>
          </select>
        </div>

        <div className="control-row">
          <label htmlFor={`${idPrefix}-ex-trans`} className="control-label">
            Light Transmission
          </label>
          <select
            id={`${idPrefix}-ex-trans`}
            value={feat.transmission}
            onChange={(e) =>
              onUpdateExisting(feat.id, { transmission: e.target.value as LightTransmission })
            }
          >
            <option value="Dappled">Dappled</option>
            <option value="Full Shade">Full Shade</option>
          </select>
        </div>
      </div>

      <div className="control-row">
        <div className="control-label-row">
          <label htmlFor={`${idPrefix}-ex-canopy`} className="control-label">
            Canopy Radius
          </label>
          <span className="mono-val control-val">{formatLength(feat.canopyRadiusFt, units, 1)}</span>
        </div>
        <input
          id={`${idPrefix}-ex-canopy`}
          type="range"
          min={1}
          max={26}
          step={0.5}
          value={feat.canopyRadiusFt}
          onChange={(e) =>
            onUpdateExisting(feat.id, { canopyRadiusFt: Number.parseFloat(e.target.value) })
          }
        />
      </div>

      <div className="inline-inputs">
        <div className="control-row">
          <div className="control-label-row">
            <label htmlFor={`${idPrefix}-ex-height`} className="control-label">
              Height (ft)
            </label>
            <span className="mono-val control-val">{formatLength(feat.heightFt, units, 0)}</span>
          </div>
          <input
            id={`${idPrefix}-ex-height`}
            type="number"
            min={1}
            max={80}
            step={1}
            value={feat.heightFt}
            onChange={(e) =>
              onUpdateExisting(feat.id, {
                heightFt: Math.max(1, Number.parseFloat(e.target.value) || 1),
              })
            }
          />
        </div>

        <div className="control-row">
          <div className="control-label-row">
            <label htmlFor={`${idPrefix}-ex-trunk`} className="control-label">
              Trunk Radius (ft)
            </label>
            <span className="mono-val control-val">{formatLength(feat.trunkRadiusFt, units, 1)}</span>
          </div>
          <input
            id={`${idPrefix}-ex-trunk`}
            type="number"
            min={0.2}
            max={5}
            step={0.1}
            value={feat.trunkRadiusFt}
            onChange={(e) =>
              onUpdateExisting(feat.id, {
                trunkRadiusFt: Math.max(0.2, Number.parseFloat(e.target.value) || 0.3),
              })
            }
          />
        </div>
      </div>

      <div className="control-row">
        <div className="control-label-row">
          <span className="control-label">Wireframe Accent Color</span>
          {feat.color && (
            <button
              type="button"
              className="text-btn"
              aria-label="Reset wireframe color"
              onClick={() => onUpdateExisting(feat.id, { color: undefined })}
            >
              Reset
            </button>
          )}
        </div>
        <div className="color-swatch-row">
          {EXISTING_PLANT_SWATCHES.map((sw) => (
            <button
              key={sw.hex}
              type="button"
              className={feat.color === sw.hex ? 'color-swatch-btn active' : 'color-swatch-btn'}
              style={{ backgroundColor: sw.hex }}
              title={sw.label}
              aria-label={`Set wireframe color to ${sw.label}`}
              aria-pressed={feat.color === sw.hex}
              onClick={() => onUpdateExisting(feat.id, { color: sw.hex })}
            />
          ))}
          <input
            type="color"
            className="color-picker-input"
            aria-label="Custom wireframe color"
            value={feat.color ?? BOTANICAL_ATLAS_THEME.canvas.fixedTreeStroke}
            onChange={(e) => onUpdateExisting(feat.id, { color: e.target.value })}
          />
        </div>
      </div>

      <footer className="inspector-footer">
        <button
          type="button"
          className="hud-btn danger"
          onClick={() => onDeleteExisting(feat.id)}
        >
          <Trash2 size={13} aria-hidden="true" />
          <span>Delete Existing Planting</span>
        </button>
      </footer>
    </aside>
  );
};
