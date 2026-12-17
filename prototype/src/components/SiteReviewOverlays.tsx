import React from 'react';
import {
  Building2,
  Check,
  Grid,
  Hand,
  MousePointer2,
  Ruler,
  Trash2,
  Trees,
  X,
} from 'lucide-react';
import {
  ExistingFeature,
  LightTransmission,
  PolygonObstacle,
  UnitSystem,
  VerticalStratum,
} from '../types';
import { formatLength } from '../engine/geometry';
import { CanvasTool } from './SiteCanvas';

const STRUCTURE_SWATCHES = [
  { label: 'Warm Siding', hex: '#DFD9CB' },
  { label: 'Cool Concrete', hex: '#D4D8D5' },
  { label: 'Flagstone', hex: '#B9B2A3' },
  { label: 'Cedar Wood', hex: '#9B7554' },
  { label: 'Brick', hex: '#C68571' },
  { label: 'Slate Roof', hex: '#8A969C' },
  { label: 'Charcoal', hex: '#545E5A' },
];

const EXISTING_PLANT_SWATCHES = [
  { label: 'Slate Wireframe', hex: '#59665E' },
  { label: 'Deep Pine', hex: '#376148' },
  { label: 'Maple Russet', hex: '#8F4D3D' },
  { label: 'Olive Sage', hex: '#687C55' },
  { label: 'Warm Bronze', hex: '#7D634A' },
];

export type SelectedSiteItem =
  | { kind: 'obstacle'; id: string }
  | { kind: 'existing'; id: string };

interface SiteFixtureInspectorProps {
  selectedItem: SelectedSiteItem;
  obstacles: PolygonObstacle[];
  existingFeatures: ExistingFeature[];
  units: UnitSystem;
  onUpdateObstacle: (id: string, patch: Partial<PolygonObstacle>) => void;
  onDeleteObstacle: (id: string) => void;
  onUpdateExisting: (id: string, patch: Partial<ExistingFeature>) => void;
  onDeleteExisting: (id: string) => void;
  onClose: () => void;
}

export const SiteFixtureInspector: React.FC<SiteFixtureInspectorProps> = ({
  selectedItem,
  obstacles,
  existingFeatures,
  units,
  onUpdateObstacle,
  onDeleteObstacle,
  onUpdateExisting,
  onDeleteExisting,
  onClose,
}) => {
  if (selectedItem.kind === 'obstacle') {
    const obs = obstacles.find((o) => o.id === selectedItem.id);
    if (!obs) return null;

    return (
      <aside className="floating-card right-popup" aria-label="Edit extracted structure">
        <div className="popup-head">
          <div className="theme-eval-title">
            <Building2 size={15} />
            <h3>Edit Structure / Fixture</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector">
            <X size={15} />
          </button>
        </div>

        <p className="micro-caption">
          Drag terracotta corners on the canvas to reshape, or click <strong>(+)</strong> midpoints
          to add vertices.
        </p>

        <div className="control-row">
          <label htmlFor="obs-name" className="control-label">Fixture Name</label>
          <input
            id="obs-name"
            type="text"
            value={obs.name}
            onChange={(e) => onUpdateObstacle(obs.id, { name: e.target.value })}
          />
        </div>

        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor="obs-kind" className="control-label">Category</label>
            <select
              id="obs-kind"
              value={obs.kind}
              onChange={(e) => {
                const kind = e.target.value as PolygonObstacle['kind'];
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
            <label htmlFor="obs-height" className="control-label">
              Height <span className="mono-val">{formatLength(obs.heightFt, units, 0)}</span>
            </label>
            <input
              id="obs-height"
              type="number"
              min={0}
              max={60}
              step={1}
              value={obs.heightFt}
              onChange={(e) => {
                const h = Math.max(0, parseFloat(e.target.value) || 0);
                onUpdateObstacle(obs.id, { heightFt: h, castsShadow: h > 0 });
              }}
            />
          </div>
        </div>

        <div className="control-row">
          <div className="control-label">
            <span>Fixture Color</span>
            {obs.color && (
              <button
                type="button"
                className="btn-link"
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
                onClick={() => onUpdateObstacle(obs.id, { color: sw.hex })}
              />
            ))}
            <input
              type="color"
              className="color-picker-input"
              aria-label="Custom fixture color"
              value={obs.color ?? '#DBDFDC'}
              onChange={(e) => onUpdateObstacle(obs.id, { color: e.target.value })}
            />
          </div>
        </div>

        <label className="toggle-row">
          <input
            type="checkbox"
            checked={obs.castsShadow}
            onChange={(e) => onUpdateObstacle(obs.id, { castsShadow: e.target.checked })}
          />
          <span>Casts shadows on 2.5D Sun Map</span>
        </label>

        <label className="toggle-row">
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

        <label className="toggle-row">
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
          <span>Enforce hardscape overhang check</span>
        </label>

        <button
          type="button"
          className="btn-danger-ghost full-width"
          onClick={() => onDeleteObstacle(obs.id)}
        >
          <Trash2 size={14} /> Delete Fixture
        </button>
      </aside>
    );
  }

  const feat = existingFeatures.find((f) => f.id === selectedItem.id);
  if (!feat) return null;

  return (
    <aside className="floating-card right-popup" aria-label="Edit existing planting">
      <div className="popup-head">
        <div className="theme-eval-title">
          <Trees size={15} />
          <h3>Edit Existing Planting</h3>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector">
          <X size={15} />
        </button>
      </div>

      <p className="micro-caption">
        Drag directly on the canvas to reposition. Locks automatically once you leave Site Review.
      </p>

      <div className="control-row">
        <label htmlFor="ex-name" className="control-label">Name</label>
        <input
          id="ex-name"
          type="text"
          value={feat.name}
          onChange={(e) => onUpdateExisting(feat.id, { name: e.target.value })}
        />
      </div>

      <div className="inline-inputs">
        <div className="control-row">
          <label htmlFor="ex-stratum" className="control-label">Stratum</label>
          <select
            id="ex-stratum"
            value={feat.stratum}
            onChange={(e) => {
              const stratum = e.target.value as VerticalStratum;
              onUpdateExisting(feat.id, {
                stratum,
                kind: stratum === 'Tree' ? 'tree' : stratum === 'Shrub' ? 'shrub' : 'perennial',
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
          <label htmlFor="ex-trans" className="control-label">Shade Type</label>
          <select
            id="ex-trans"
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
        <label htmlFor="ex-canopy" className="control-label">
          Canopy Radius <span className="mono-val">{formatLength(feat.canopyRadiusFt, units, 1)}</span>
        </label>
        <input
          id="ex-canopy"
          type="range"
          min={1}
          max={26}
          step={0.5}
          value={feat.canopyRadiusFt}
          onChange={(e) => onUpdateExisting(feat.id, { canopyRadiusFt: parseFloat(e.target.value) })}
        />
      </div>

      <div className="inline-inputs">
        <div className="control-row">
          <label htmlFor="ex-height" className="control-label">
            Height <span className="mono-val">{formatLength(feat.heightFt, units, 0)}</span>
          </label>
          <input
            id="ex-height"
            type="number"
            min={1}
            max={80}
            step={1}
            value={feat.heightFt}
            onChange={(e) =>
              onUpdateExisting(feat.id, { heightFt: Math.max(1, parseFloat(e.target.value) || 1) })
            }
          />
        </div>
        <div className="control-row">
          <label htmlFor="ex-trunk" className="control-label">
            Trunk R <span className="mono-val">{formatLength(feat.trunkRadiusFt, units, 1)}</span>
          </label>
          <input
            id="ex-trunk"
            type="number"
            min={0.2}
            max={5}
            step={0.1}
            value={feat.trunkRadiusFt}
            onChange={(e) =>
              onUpdateExisting(feat.id, {
                trunkRadiusFt: Math.max(0.2, parseFloat(e.target.value) || 0.3),
              })
            }
          />
        </div>
      </div>

      <div className="control-row">
        <div className="control-label">
          <span>Wireframe Accent Color</span>
          {feat.color && (
            <button
              type="button"
              className="btn-link"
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
              onClick={() => onUpdateExisting(feat.id, { color: sw.hex })}
            />
          ))}
          <input
            type="color"
            className="color-picker-input"
            aria-label="Custom wireframe color"
            value={feat.color ?? '#59665E'}
            onChange={(e) => onUpdateExisting(feat.id, { color: e.target.value })}
          />
        </div>
      </div>

      <button
        type="button"
        className="btn-danger-ghost full-width"
        onClick={() => onDeleteExisting(feat.id)}
      >
        <Trash2 size={14} /> Delete Existing Planting
      </button>
    </aside>
  );
};

interface SiteReviewDockProps {
  canvasTool: CanvasTool;
  onChangeCanvasTool: (t: CanvasTool) => void;
  showCalibrationRuler: boolean;
  onToggleCalibrationRuler: () => void;
  draftPointsCount: number;
  onFinishDraft: () => void;
  onCancelDraft: () => void;
  snapToGrid: boolean;
  onToggleSnap: () => void;
}

export const SiteReviewDock: React.FC<SiteReviewDockProps> = ({
  canvasTool,
  onChangeCanvasTool,
  showCalibrationRuler,
  onToggleCalibrationRuler,
  draftPointsCount,
  onFinishDraft,
  onCancelDraft,
  snapToGrid,
  onToggleSnap,
}) => (
  <div className="dock-cluster">
    {canvasTool === 'draw-obstacle' && (
      <div className="floating-chip-bar accent">
        <span>Click canvas to trace new structure ({draftPointsCount} points)</span>
        <button
          type="button"
          className="btn-primary"
          disabled={draftPointsCount < 3}
          onClick={onFinishDraft}
        >
          <Check size={13} /> Finish
        </button>
        <button type="button" className="btn-ghost" onClick={onCancelDraft}>
          Cancel
        </button>
      </div>
    )}

    {canvasTool === 'add-existing' && (
      <div className="floating-chip-bar accent">
        <span>Click anywhere on the property to place an existing tree or shrub</span>
        <button type="button" className="btn-ghost" onClick={onCancelDraft}>
          Done
        </button>
      </div>
    )}

    <div className="floating-dock" role="toolbar" aria-label="Site Review fixture tools">
      <button
        type="button"
        className={canvasTool === 'select' ? 'dock-btn active' : 'dock-btn'}
        onClick={() => onChangeCanvasTool('select')}
      >
        <MousePointer2 size={14} /> Edit Fixtures
      </button>

      <button
        type="button"
        className={canvasTool === 'draw-obstacle' ? 'dock-btn primary active' : 'dock-btn primary'}
        onClick={() =>
          onChangeCanvasTool(canvasTool === 'draw-obstacle' ? 'select' : 'draw-obstacle')
        }
      >
        <Building2 size={14} /> + Structure
      </button>

      <button
        type="button"
        className={canvasTool === 'add-existing' ? 'dock-btn primary active' : 'dock-btn'}
        onClick={() =>
          onChangeCanvasTool(canvasTool === 'add-existing' ? 'select' : 'add-existing')
        }
      >
        <Trees size={14} /> + Existing Plant
      </button>

      <div className="dock-sep" />

      <button
        type="button"
        className={showCalibrationRuler ? 'dock-btn active' : 'dock-btn'}
        onClick={onToggleCalibrationRuler}
      >
        <Ruler size={14} /> Scale Ruler
      </button>

      <div className="dock-sep" />

      <button
        type="button"
        className={canvasTool === 'pan' ? 'dock-icon-btn active' : 'dock-icon-btn'}
        onClick={() => onChangeCanvasTool(canvasTool === 'pan' ? 'select' : 'pan')}
        title="Pan canvas"
        aria-label="Pan canvas"
      >
        <Hand size={14} />
      </button>
      <button
        type="button"
        className={snapToGrid ? 'dock-icon-btn active' : 'dock-icon-btn'}
        onClick={onToggleSnap}
        title="Snap to Coordinate Grid"
        aria-label="Toggle snap to grid"
      >
        <Grid size={14} />
      </button>
    </div>
  </div>
);
