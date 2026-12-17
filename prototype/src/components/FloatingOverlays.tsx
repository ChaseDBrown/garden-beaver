import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brush,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Eraser,
  Grid,
  Hand,
  Info,
  Mountain,
  Palette,
  PenTool,
  Plus,
  Printer,
  Scissors,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
  Trees,
  X,
} from 'lucide-react';
import {
  ClearanceSettings,
  DesignScenario,
  FeatureStatus,
  GardenBed,
  MoistureLevel,
  PlacementDiagnostics,
  PlantColorMode,
  PlantPlacement,
  PlantSpecies,
  SiteBase,
  SpacingMode,
  SunTimeframe,
  UnitSystem,
  VerticalStratum,
} from '../types';
import { bedAreaSqFt, estimateMulch, formatArea, formatLength, formatMulchBulk } from '../engine/geometry';
import { TIMEFRAME_LABELS } from '../engine/solarEngine';
import { getPlantColor, SUN_NEED_COLORS } from '../utils/plantColors';
import { ColorTheme } from '../utils/themes';
import { CanvasTool } from './SiteCanvas';

/* ============================================================================
   1. Floating Plant Color Legend (Bottom-Left in Planting Mode)
   ============================================================================ */
interface PlantLegendProps {
  mode: PlantColorMode;
  theme: ColorTheme;
  onChangeMode: (m: PlantColorMode) => void;
}

export const PlantColorLegend: React.FC<PlantLegendProps> = ({ mode, theme, onChangeMode }) => {
  return (
    <div className="floating-legend" role="region" aria-label="Plant color coding legend">
      <div className="legend-top">
        <span className="legend-title">
          <Palette size={12} /> Color Code
        </span>
        <div className="legend-mode-pills">
          {(['stratum', 'bloom', 'sun'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={mode === m ? 'legend-pill active' : 'legend-pill'}
              onClick={() => onChangeMode(m)}
            >
              {m === 'stratum' ? 'Layer' : m === 'bloom' ? 'Bloom' : 'Sun'}
            </button>
          ))}
        </div>
      </div>

      <div className="legend-items">
        {mode === 'stratum' &&
          (['Tree', 'Shrub', 'Perennial', 'Groundcover'] as VerticalStratum[]).map((st) => (
            <span key={st} className="legend-item">
              <span className="legend-swatch" style={{ backgroundColor: theme.stratumColors[st].fill }} />
              {st}
            </span>
          ))}
        {mode === 'sun' &&
          SUN_NEED_COLORS.map((s) => (
            <span key={s.key} className="legend-item">
              <span className="legend-swatch" style={{ backgroundColor: s.fill }} />
              {s.label}
            </span>
          ))}
        {mode === 'bloom' && (
          <span className="legend-item muted">Colored by seasonal bloom hue</span>
        )}
        <span className="legend-sep">|</span>
        <span className="legend-item muted">
          <span className="legend-swatch fixed" /> Existing (Fixed)
        </span>
      </div>
    </div>
  );
};

/* ============================================================================
   2. Floating Plant Inspector Pop-up (Right Edge — ONLY when a plant is selected)
   ============================================================================ */
interface PlantInspectorPopupProps {
  placement: PlantPlacement;
  species: PlantSpecies;
  diag: PlacementDiagnostics;
  units: UnitSystem;
  colorMode: PlantColorMode;
  theme: ColorTheme;
  onUpdateSpacing: (id: string, mode?: SpacingMode) => void;
  onDuplicate: (placement: PlantPlacement) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export const PlantInspectorPopup: React.FC<PlantInspectorPopupProps> = ({
  placement,
  species,
  diag,
  units,
  colorMode,
  theme,
  onUpdateSpacing,
  onDuplicate,
  onDelete,
  onClose,
}) => {
  const { fill } = getPlantColor(species, colorMode, theme);

  return (
    <aside className="floating-card right-popup" aria-label="Selected plant details">
      <div className="popup-head">
        <span className="species-dot lg" style={{ backgroundColor: fill }} />
        <div className="title-block">
          <h3>{species.commonName}</h3>
          <span className="italic-sub">
            {species.botanicalName} · {species.stratum} ({species.foliage})
          </span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close plant popup">
          <X size={15} />
        </button>
      </div>

      <div className="metric-grid">
        <div className="metric-box">
          <span className="metric-label">Mature Size</span>
          <span className="metric-value mono-val">
            {formatLength(species.matureWidthFt, units, 1)} W ×{' '}
            {formatLength(species.matureHeightFt, units, 1)} H
          </span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Canopy Sun</span>
          <span className="metric-value mono-val">
            {diag.sunExposure.avgHours.toFixed(1)}h ({diag.sunExposure.primaryBand})
          </span>
        </div>
      </div>

      <div className="control-row">
        <label htmlFor="popup-spacing" className="control-label">
          Spacing Mode <span className="mono-val">{diag.effectiveSpacingMode}</span>
        </label>
        <select
          id="popup-spacing"
          value={placement.spacingMode ?? ''}
          onChange={(e) =>
            onUpdateSpacing(
              placement.id,
              (e.target.value || undefined) as SpacingMode | undefined,
            )
          }
        >
          <option value="">Inherit Bed Default</option>
          <option value="Strict">Strict (Airflow Gap)</option>
          <option value="Natural Touch">Natural Touch (Canopies Meet)</option>
          <option value="Massing Drift">Massing Drift (~20% Knit Overlap)</option>
        </select>
      </div>

      <div className="diagnostics-list">
        {diag.violations.length === 0 ? (
          <div className="diag-item ok">
            <CheckCircle2 size={14} />
            <span>Sun, spacing, clearances &amp; Zone {species.zoneMin}–{species.zoneMax} OK.</span>
          </div>
        ) : (
          diag.violations.map((v) => (
            <div
              key={v.id}
              className={v.severity === 'warning' ? 'diag-item warn' : 'diag-item info'}
            >
              {v.severity === 'warning' ? <AlertTriangle size={14} /> : <Info size={14} />}
              <span>{v.message}</span>
            </div>
          ))
        )}
      </div>

      <div className="tool-btn-row">
        <button
          type="button"
          className="btn-secondary flex-1"
          onClick={() => onDuplicate(placement)}
        >
          <Copy size={13} /> Duplicate
        </button>
        <button
          type="button"
          className="btn-danger-ghost flex-1"
          onClick={() => onDelete(placement.id)}
        >
          <Trash2 size={13} /> Remove
        </button>
      </div>
    </aside>
  );
};

/* ============================================================================
   3. Floating Plant Catalog Pop-up (Left Edge — ONLY when "+ Add Plant" is open)
   ============================================================================ */
interface PlantCatalogPopupProps {
  catalog: PlantSpecies[];
  units: UnitSystem;
  colorMode: PlantColorMode;
  theme: ColorTheme;
  armedSpeciesId: string | null;
  onArmSpecies: (id: string | null) => void;
  onOpenCustomModal: () => void;
  onClose: () => void;
}

const STRATA: Array<VerticalStratum | 'All'> = [
  'All',
  'Tree',
  'Shrub',
  'Perennial',
  'Groundcover',
];

export const PlantCatalogPopup: React.FC<PlantCatalogPopupProps> = ({
  catalog,
  units,
  colorMode,
  theme,
  armedSpeciesId,
  onArmSpecies,
  onOpenCustomModal,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [stratumFilter, setStratumFilter] = useState<VerticalStratum | 'All'>('All');
  const [sunFilter, setSunFilter] = useState<'all' | 'shade' | 'part' | 'full'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((sp) => {
      if (stratumFilter !== 'All' && sp.stratum !== stratumFilter) return false;
      if (sunFilter === 'shade' && sp.sunMinHours > 3) return false;
      if (sunFilter === 'part' && (sp.sunMaxHours < 3 || sp.sunMinHours > 6)) return false;
      if (sunFilter === 'full' && sp.sunMaxHours < 6) return false;
      if (q) {
        const hay = `${sp.commonName} ${sp.botanicalName} ${sp.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, search, stratumFilter, sunFilter]);

  return (
    <aside className="floating-card left-popup catalog-popup" aria-label="Plant catalog picker">
      <div className="popup-head">
        <h3>Add Plant ({filtered.length})</h3>
        <div className="tool-btn-row">
          <button type="button" className="btn-link" onClick={onOpenCustomModal}>
            <Plus size={13} /> Custom
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close catalog">
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="search-box">
        <Search size={14} />
        <input
          type="search"
          placeholder="Search plants…"
          aria-label="Search plants"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="filter-pills">
        {STRATA.map((st) => (
          <button
            key={st}
            type="button"
            className={stratumFilter === st ? 'filter-pill active' : 'filter-pill'}
            onClick={() => setStratumFilter(st)}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="filter-pills">
        {(
          [
            ['all', 'Any Sun'],
            ['shade', 'Shade'],
            ['part', 'Part'],
            ['full', 'Full Sun'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            className={sunFilter === k ? 'filter-pill active' : 'filter-pill'}
            onClick={() => setSunFilter(k)}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="catalog-list tall">
        {filtered.map((sp) => {
          const isArmed = armedSpeciesId === sp.id;
          const { fill, stroke } = getPlantColor(sp, colorMode, theme);
          return (
            <button
              key={sp.id}
              type="button"
              className={isArmed ? 'catalog-item armed' : 'catalog-item'}
              onClick={() => onArmSpecies(isArmed ? null : sp.id)}
            >
              <span
                className="catalog-swatch"
                style={{ backgroundColor: fill, borderColor: stroke }}
              >
                {sp.code}
              </span>
              <span className="catalog-body">
                <strong>{sp.commonName}</strong>
                <small>
                  {sp.stratum} · {formatLength(sp.matureWidthFt, units, 1)} W · {sp.sunMinHours}–
                  {sp.sunMaxHours}h
                </small>
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
};

/* ============================================================================
   4. Floating Bed Inspector Pop-up (Right Edge — ONLY when a bed is selected in Sun & Beds)
   ============================================================================ */
interface BedInspectorPopupProps {
  bed: GardenBed;
  units: UnitSystem;
  isCutoutActive: boolean;
  onToggleCutout: () => void;
  onUpdateBed: (bedId: string, patch: Partial<GardenBed>) => void;
  onDeleteBed: (bedId: string) => void;
  onClose: () => void;
}

export const BedInspectorPopup: React.FC<BedInspectorPopupProps> = ({
  bed,
  units,
  isCutoutActive,
  onToggleCutout,
  onUpdateBed,
  onDeleteBed,
  onClose,
}) => {
  const area = bedAreaSqFt(bed);
  const depthIn = bed.mulchDepthInches ?? 3;
  const mulch = estimateMulch(area, depthIn);
  const depthDisplay =
    units === 'metric' ? `${(depthIn * 2.54).toFixed(1)} cm` : `${depthIn}"`;
  return (
    <aside className="floating-card right-popup" aria-label="Selected garden bed details">
      <div className="popup-head">
        <h3>{bed.name}</h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close bed popup">
          <X size={15} />
        </button>
      </div>

      <p className="micro-caption">
        Drag vertices to reshape · click a handle to toggle <strong>curved (●)</strong> vs{' '}
        <strong>sharp (■)</strong> · click <strong>(+)</strong> to add points.
      </p>

      <div className="control-row">
        <label htmlFor="pop-bed-name" className="control-label">Bed Name</label>
        <input
          id="pop-bed-name"
          type="text"
          value={bed.name}
          onChange={(e) => onUpdateBed(bed.id, { name: e.target.value })}
        />
      </div>

      <div className="inline-inputs">
        <div className="control-row">
          <label htmlFor="pop-bed-mulch" className="control-label">Mulch / Edging</label>
          <input
            id="pop-bed-mulch"
            type="text"
            value={bed.mulchType}
            onChange={(e) => onUpdateBed(bed.id, { mulchType: e.target.value })}
          />
        </div>
        <div className="control-row" style={{ maxWidth: 108 }}>
          <label htmlFor="pop-bed-depth" className="control-label">
            Depth <span className="mono-val">{depthDisplay}</span>
          </label>
          <input
            id="pop-bed-depth"
            type="number"
            min={0.5}
            max={8}
            step={0.5}
            value={depthIn}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (!Number.isNaN(v) && v >= 0.5 && v <= 12) {
                onUpdateBed(bed.id, { mulchDepthInches: v });
              }
            }}
          />
        </div>
      </div>

      <div className="inline-inputs">
        <div className="control-row">
          <label htmlFor="pop-bed-spacing" className="control-label">Default Spacing</label>
          <select
            id="pop-bed-spacing"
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
          <label htmlFor="pop-bed-moisture" className="control-label">Moisture</label>
          <select
            id="pop-bed-moisture"
            value={bed.moistureOverride ?? ''}
            onChange={(e) =>
              onUpdateBed(bed.id, {
                moistureOverride: (e.target.value || undefined) as MoistureLevel | undefined,
              })
            }
          >
            <option value="">Auto (Slope)</option>
            <option value="Dry">Dry</option>
            <option value="Medium">Medium</option>
            <option value="Wet">Wet</option>
          </select>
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
            {formatMulchBulk(mulch, units)} · {mulch.bags2CuFt} bags
          </span>
        </div>
      </div>

      <div className="tool-btn-row">
        <button
          type="button"
          className={isCutoutActive ? 'btn-primary flex-1' : 'btn-secondary flex-1'}
          onClick={onToggleCutout}
        >
          <Scissors size={13} /> {isCutoutActive ? 'Drawing Cutout…' : 'Add Cutout'}
        </button>
        <button
          type="button"
          className="btn-danger-ghost"
          onClick={() => onDeleteBed(bed.id)}
          aria-label="Delete garden bed"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </aside>
  );
};

/* ============================================================================
   5. Floating Pop-ups for Sun Controls, Trees/Heights, and Buffers
   ============================================================================ */
const TIMEFRAMES: SunTimeframe[] = [
  'growing-season',
  'april',
  'may',
  'june-solstice',
  'july',
  'august',
  'september',
  'october',
];

interface SunControlsPopupProps {
  sunTimeframe: SunTimeframe;
  onChangeSunTimeframe: (tf: SunTimeframe) => void;
  showSunMap: boolean;
  onToggleSunMap: (v: boolean) => void;
  sunViewMode: 'heatmap' | 'bands';
  onChangeSunViewMode: (m: 'heatmap' | 'bands') => void;
  sunMapOpacity: number;
  onChangeSunMapOpacity: (v: number) => void;
  showSlopeZones: boolean;
  onToggleSlopeZones: (v: boolean) => void;
  onClose: () => void;
}

export const SunControlsPopup: React.FC<SunControlsPopupProps> = ({
  sunTimeframe,
  onChangeSunTimeframe,
  showSunMap,
  onToggleSunMap,
  sunViewMode,
  onChangeSunViewMode,
  sunMapOpacity,
  onChangeSunMapOpacity,
  showSlopeZones,
  onToggleSlopeZones,
  onClose,
}) => {
  const tfIndex = TIMEFRAMES.indexOf(sunTimeframe);
  return (
    <div className="floating-card dock-popover" role="dialog" aria-label="Sun Map settings">
      <div className="popup-head">
        <h3>Sun Map &amp; Layers</h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close sun settings">
          <X size={14} />
        </button>
      </div>

      <label className="toggle-row">
        <input
          type="checkbox"
          checked={showSunMap}
          onChange={(e) => onToggleSunMap(e.target.checked)}
        />
        <span>Show 2.5D Sun Map overlay</span>
      </label>

      <div className="segmented-row">
        <button
          type="button"
          className={sunViewMode === 'heatmap' ? 'seg-btn active' : 'seg-btn'}
          onClick={() => onChangeSunViewMode('heatmap')}
        >
          Continuous Hours
        </button>
        <button
          type="button"
          className={sunViewMode === 'bands' ? 'seg-btn active' : 'seg-btn'}
          onClick={() => onChangeSunViewMode('bands')}
        >
          Sun Bands
        </button>
      </div>

      <div className="sun-legend">
        <div className={sunViewMode === 'bands' ? 'sun-bar bands' : 'sun-bar heatmap'} />
        <div className="sun-bar-labels">
          <span>&lt;3h Shade</span>
          <span>3–4h Pt Shd</span>
          <span>4–6h Pt Sun</span>
          <span>6+h Full</span>
        </div>
      </div>

      <div className="control-row">
        <label htmlFor="pop-sun-tf" className="control-label">
          Solar Window <span className="mono-val">{TIMEFRAME_LABELS[sunTimeframe].split(' (')[0]}</span>
        </label>
        <input
          id="pop-sun-tf"
          type="range"
          min={0}
          max={TIMEFRAMES.length - 1}
          step={1}
          value={tfIndex}
          onChange={(e) => onChangeSunTimeframe(TIMEFRAMES[parseInt(e.target.value, 10)])}
        />
      </div>

      <div className="control-row">
        <label htmlFor="pop-sun-op" className="control-label">
          Opacity <span className="mono-val">{Math.round(sunMapOpacity * 100)}%</span>
        </label>
        <input
          id="pop-sun-op"
          type="range"
          min={0.15}
          max={0.9}
          step={0.05}
          value={sunMapOpacity}
          onChange={(e) => onChangeSunMapOpacity(parseFloat(e.target.value))}
        />
      </div>

      <label className="toggle-row">
        <input
          type="checkbox"
          checked={showSlopeZones}
          onChange={(e) => onToggleSlopeZones(e.target.checked)}
        />
        <span>
          <Mountain size={13} className="inline-icon" /> Show Slope &amp; Drainage Zones
        </span>
      </label>
    </div>
  );
};

interface ExistingTreesPopupProps {
  site: SiteBase;
  scenario: DesignScenario;
  units: UnitSystem;
  onToggleFeatureStatus: (id: string, status: FeatureStatus) => void;
  onChangeFeatureHeight: (id: string, ft: number) => void;
  onChangeObstacleHeight: (id: string, ft: number) => void;
  onClose: () => void;
}

export const ExistingTreesPopup: React.FC<ExistingTreesPopupProps> = ({
  site,
  scenario,
  units,
  onToggleFeatureStatus,
  onChangeFeatureHeight,
  onChangeObstacleHeight,
  onClose,
}) => (
  <div className="floating-card dock-popover wide-pop" role="dialog" aria-label="Shadow casters and existing trees">
    <div className="popup-head">
      <h3>Existing Plantings &amp; Shadow Heights</h3>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Close trees popup">
        <X size={14} />
      </button>
    </div>
    <div className="caster-list">
      {site.existingFeatures.map((feat) => {
        const status = scenario.featureStatuses[feat.id] ?? 'Keep';
        return (
          <div key={feat.id} className="caster-item">
            <div className="caster-top">
              <div>
                <strong>{feat.name}</strong>
                <small>
                  {feat.stratum}
                  {feat.sourcePhotoId ? ` · From Photo #${feat.sourcePhotoId.replace('photo-', '')}` : ''}
                  {' · '}
                  {formatLength(feat.heightFt, units, 0)} H
                </small>
              </div>
              <div className="keep-toggle">
                <button
                  type="button"
                  className={status === 'Keep' ? 'mini-seg active' : 'mini-seg'}
                  onClick={() => onToggleFeatureStatus(feat.id, 'Keep')}
                >
                  Keep
                </button>
                <button
                  type="button"
                  className={status === 'Remove' ? 'mini-seg danger active' : 'mini-seg'}
                  onClick={() => onToggleFeatureStatus(feat.id, 'Remove')}
                >
                  Remove
                </button>
              </div>
            </div>
            {status === 'Keep' && feat.stratum === 'Tree' && (
              <input
                type="range"
                aria-label={`${feat.name} height`}
                min={8}
                max={60}
                step={2}
                value={feat.heightFt}
                onChange={(e) => onChangeFeatureHeight(feat.id, parseInt(e.target.value, 10))}
              />
            )}
          </div>
        );
      })}
      {site.obstacles
        .filter((o) => o.castsShadow)
        .slice(0, 3)
        .map((obs) => (
          <div key={obs.id} className="caster-item compact">
            <div className="caster-top">
              <strong>{obs.name}</strong>
              <span className="mono-val">{formatLength(obs.heightFt, units, 0)}</span>
            </div>
            <input
              type="range"
              aria-label={`${obs.name} height`}
              min={4}
              max={36}
              step={1}
              value={obs.heightFt}
              onChange={(e) => onChangeObstacleHeight(obs.id, parseInt(e.target.value, 10))}
            />
          </div>
        ))}
    </div>
  </div>
);

interface BuffersPopupProps {
  clearance: ClearanceSettings;
  units: UnitSystem;
  onChangeClearance: (c: ClearanceSettings) => void;
  onClose: () => void;
}

export const BuffersPopup: React.FC<BuffersPopupProps> = ({
  clearance,
  units,
  onChangeClearance,
  onClose,
}) => (
  <div className="floating-card dock-popover" role="dialog" aria-label="Clearance buffer settings">
    <div className="popup-head">
      <h3>Clearance Buffers</h3>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Close buffer settings">
        <X size={14} />
      </button>
    </div>
    <div className="control-row">
      <label htmlFor="buf-fnd" className="control-label">
        House Foundation <span className="mono-val">{formatLength(clearance.foundationBufferFt, units)}</span>
      </label>
      <input
        id="buf-fnd"
        type="range"
        min={0}
        max={4}
        step={0.5}
        value={clearance.foundationBufferFt}
        onChange={(e) =>
          onChangeClearance({ ...clearance, foundationBufferFt: parseFloat(e.target.value) })
        }
      />
    </div>
    <div className="control-row">
      <label htmlFor="buf-hrd" className="control-label">
        Walkway / Driveway <span className="mono-val">{formatLength(clearance.hardscapeBufferFt, units)}</span>
      </label>
      <input
        id="buf-hrd"
        type="range"
        min={0}
        max={2}
        step={0.5}
        value={clearance.hardscapeBufferFt}
        onChange={(e) =>
          onChangeClearance({ ...clearance, hardscapeBufferFt: parseFloat(e.target.value) })
        }
      />
    </div>
  </div>
);

/* ============================================================================
   6. Floating Bottom-Center Action Docks (Minimal, Map-First Controls)
   ============================================================================ */
interface PlantingDockProps {
  catalogOpen: boolean;
  onToggleCatalog: () => void;
  growthStage: 'mature' | 'year1';
  onChangeGrowthStage: (s: 'mature' | 'year1') => void;
  showSunMap: boolean;
  onToggleSunMap: () => void;
  buffersOpen: boolean;
  onToggleBuffers: () => void;
  plantCount: number;
  onToggleSchedule: () => void;
  onOpenPlanModal: () => void;
  canvasTool: CanvasTool;
  onTogglePan: () => void;
  snapToGrid: boolean;
  onToggleSnap: () => void;
}

export const PlantingDock: React.FC<PlantingDockProps> = ({
  catalogOpen,
  onToggleCatalog,
  growthStage,
  onChangeGrowthStage,
  showSunMap,
  onToggleSunMap,
  buffersOpen,
  onToggleBuffers,
  plantCount,
  onToggleSchedule,
  onOpenPlanModal,
  canvasTool,
  onTogglePan,
  snapToGrid,
  onToggleSnap,
}) => (
  <div className="floating-dock" role="toolbar" aria-label="Planting actions">
    <button
      type="button"
      className={catalogOpen ? 'dock-btn primary active' : 'dock-btn primary'}
      onClick={onToggleCatalog}
    >
      <Plus size={15} /> Add Plant
    </button>

    <div className="dock-sep" />

    <div className="dock-seg" role="group" aria-label="Growth stage">
      <button
        type="button"
        className={growthStage === 'mature' ? 'dock-seg-btn active' : 'dock-seg-btn'}
        onClick={() => onChangeGrowthStage('mature')}
      >
        Mature
      </button>
      <button
        type="button"
        className={growthStage === 'year1' ? 'dock-seg-btn active' : 'dock-seg-btn'}
        onClick={() => onChangeGrowthStage('year1')}
      >
        Year 1
      </button>
    </div>

    <button
      type="button"
      className={showSunMap ? 'dock-btn active' : 'dock-btn'}
      onClick={onToggleSunMap}
      title="Toggle Sun Map underlay"
    >
      <Sun size={14} /> Sun
    </button>

    <button
      type="button"
      className={buffersOpen ? 'dock-btn active' : 'dock-btn'}
      onClick={onToggleBuffers}
      title="Clearance buffer settings"
    >
      <SlidersHorizontal size={14} /> Buffers
    </button>

    <div className="dock-sep" />

    <button type="button" className="dock-btn" onClick={onToggleSchedule}>
      <ClipboardList size={14} /> Schedule ({plantCount})
    </button>
    <button type="button" className="dock-btn" onClick={onOpenPlanModal}>
      <Printer size={14} /> Plan
    </button>

    <div className="dock-sep" />

    <button
      type="button"
      className={canvasTool === 'pan' ? 'dock-icon-btn active' : 'dock-icon-btn'}
      onClick={onTogglePan}
      title="Pan canvas (or Shift+drag)"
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
);

interface SunBedsDockProps {
  sunPopupOpen: boolean;
  onToggleSunPopup: () => void;
  treesPopupOpen: boolean;
  onToggleTreesPopup: () => void;
  canvasTool: CanvasTool;
  onChangeCanvasTool: (t: CanvasTool) => void;
  brushHours: number;
  onChangeBrushHours: (h: number) => void;
  brushRadiusFt: number;
  onChangeBrushRadius: (r: number) => void;
  overrideCount: number;
  onClearOverrides: () => void;
  draftPointsCount: number;
  onFinishDraft: () => void;
  onCancelDraft: () => void;
  snapToGrid: boolean;
  onToggleSnap: () => void;
}

export const SunBedsDock: React.FC<SunBedsDockProps> = ({
  sunPopupOpen,
  onToggleSunPopup,
  treesPopupOpen,
  onToggleTreesPopup,
  canvasTool,
  onChangeCanvasTool,
  brushHours,
  onChangeBrushHours,
  brushRadiusFt,
  onChangeBrushRadius,
  overrideCount,
  onClearOverrides,
  draftPointsCount,
  onFinishDraft,
  onCancelDraft,
  snapToGrid,
  onToggleSnap,
}) => (
  <div className="dock-cluster">
    {/* Inline brush strip when Sun Brush is active */}
    {canvasTool === 'sun-brush' && (
      <div className="floating-chip-bar">
        <span className="mono-val">Paint {brushHours.toFixed(1)}h</span>
        <input
          type="range"
          aria-label="Brush target sun hours"
          min={0.5}
          max={9.5}
          step={0.5}
          value={brushHours}
          onChange={(e) => onChangeBrushHours(parseFloat(e.target.value))}
        />
        <span className="mono-val">R {brushRadiusFt}ft</span>
        <input
          type="range"
          aria-label="Brush radius"
          min={3}
          max={16}
          step={1}
          value={brushRadiusFt}
          onChange={(e) => onChangeBrushRadius(parseInt(e.target.value, 10))}
        />
        {overrideCount > 0 && (
          <button type="button" className="btn-ghost" onClick={onClearOverrides}>
            <Eraser size={13} /> Clear
          </button>
        )}
      </div>
    )}

    {/* Inline draft strip when drawing a new bed or cutout */}
    {(canvasTool === 'draw-bed' || canvasTool === 'draw-cutout') && (
      <div className="floating-chip-bar accent">
        <span>
          Click canvas to place vertices ({draftPointsCount} placed)
        </span>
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

    <div className="floating-dock" role="toolbar" aria-label="Sun Map and Bed Layout actions">
      <button
        type="button"
        className={sunPopupOpen ? 'dock-btn active' : 'dock-btn'}
        onClick={onToggleSunPopup}
      >
        <Sun size={14} /> Sun &amp; Layers
      </button>

      <button
        type="button"
        className={canvasTool === 'sun-brush' ? 'dock-btn primary active' : 'dock-btn'}
        onClick={() => onChangeCanvasTool(canvasTool === 'sun-brush' ? 'select' : 'sun-brush')}
      >
        <Brush size={14} /> Sun Brush
      </button>

      <button
        type="button"
        className={treesPopupOpen ? 'dock-btn active' : 'dock-btn'}
        onClick={onToggleTreesPopup}
      >
        <Trees size={14} /> Existing &amp; Heights
      </button>

      <div className="dock-sep" />

      <button
        type="button"
        className={canvasTool === 'draw-bed' ? 'dock-btn primary active' : 'dock-btn primary'}
        onClick={() => onChangeCanvasTool(canvasTool === 'draw-bed' ? 'select' : 'draw-bed')}
      >
        <PenTool size={14} /> New Bed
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
