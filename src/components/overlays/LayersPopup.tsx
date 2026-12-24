import React, { useEffect, useId, useState } from 'react';
import { Layers, X } from 'lucide-react';
import type { CanvasViewPrefs } from '../../services/appPrefs';
import {
  IMPERIAL_GRID_PRESETS_FT,
  MAX_GRID_STEP_FT,
  MAX_GRID_STEP_M,
  METRIC_GRID_PRESETS_M,
  MIN_GRID_STEP_FT,
  MIN_GRID_STEP_M,
} from '../../state/projectModel';
import type { UnitSystem, WorkflowTab } from '../../types/domain';
import { FT_TO_M } from '../../utils/units';

export interface LayersPopupProps {
  activeTab: WorkflowTab;
  prefs: CanvasViewPrefs;
  units: UnitSystem;
  gridStepFt: number;
  onChangePrefs: (patch: Partial<CanvasViewPrefs>) => void;
  onChangeGridStep: (gridStepFt: number) => void;
  onClose: () => void;
}

function formatGridDisplayValue(gridStepFt: number, units: UnitSystem): string {
  const val = units === 'metric' ? gridStepFt * FT_TO_M : gridStepFt;
  return String(Number(val.toFixed(2)));
}

export const LayersPopup: React.FC<LayersPopupProps> = ({
  activeTab,
  prefs,
  units,
  gridStepFt,
  onChangePrefs,
  onChangeGridStep,
  onClose,
}) => {
  const gridId = useId();
  const sunMapId = useId();
  const slopeZonesId = useId();
  const rulersId = useId();
  const plantsId = useId();
  const structuresId = useId();
  const areasId = useId();
  const customGridInputId = useId();

  const [customInput, setCustomInput] = useState(() =>
    formatGridDisplayValue(gridStepFt, units),
  );

  useEffect(() => {
    setCustomInput(formatGridDisplayValue(gridStepFt, units));
  }, [gridStepFt, units]);

  const unitSuffix = units === 'metric' ? 'm' : 'ft';
  const minVal = units === 'metric' ? MIN_GRID_STEP_M : MIN_GRID_STEP_FT;
  const maxVal = units === 'metric' ? MAX_GRID_STEP_M : MAX_GRID_STEP_FT;
  const currentDisplayVal = Number(
    (units === 'metric' ? gridStepFt * FT_TO_M : gridStepFt).toFixed(2),
  );

  const presets =
    units === 'metric'
      ? METRIC_GRID_PRESETS_M.map((m) => ({
          label: `${m} m`,
          displayVal: m,
          stepFt: m / FT_TO_M,
        }))
      : IMPERIAL_GRID_PRESETS_FT.map((ft) => ({
          label: `${ft} ft`,
          displayVal: ft,
          stepFt: ft,
        }));

  const handleCustomChange = (raw: string) => {
    setCustomInput(raw);
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      onChangeGridStep(units === 'metric' ? parsed / FT_TO_M : parsed);
    }
  };

  const handleCustomBlur = () => {
    setCustomInput(formatGridDisplayValue(gridStepFt, units));
  };

  return (
    <section
      className={
        activeTab === 'site-review'
          ? 'floating-card dock-popover layers-popover in-site-review'
          : 'floating-card dock-popover layers-popover'
      }
      data-hud="layers-popover"
      aria-label="Canvas layers and labels"
    >
      <header className="popover-header">
        <div className="popover-title-row">
          <Layers size={15} aria-hidden="true" />
          <h2>Layers</h2>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close Layers controls"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="popover-body">
        <div className="layers-group">
          <span className="section-label">Overlays</span>
          <label className="check-row" htmlFor={gridId}>
            <input
              id={gridId}
              type="checkbox"
              checked={prefs.showGrid}
              onChange={() => onChangePrefs({ showGrid: !prefs.showGrid })}
            />
            <span>Coordinate Grid</span>
          </label>
          {activeTab !== 'site-review' && (
            <label className="check-row" htmlFor={sunMapId}>
              <input
                id={sunMapId}
                type="checkbox"
                checked={prefs.showSunMap}
                onChange={() => onChangePrefs({ showSunMap: !prefs.showSunMap })}
              />
              <span>Sun Map</span>
            </label>
          )}
          <label className="check-row" htmlFor={slopeZonesId}>
            <input
              id={slopeZonesId}
              type="checkbox"
              checked={prefs.showSlopeZones}
              onChange={() => onChangePrefs({ showSlopeZones: !prefs.showSlopeZones })}
            />
            <span>Slope Zones</span>
          </label>
          {activeTab === 'planting' && (
            <label className="check-row" htmlFor={rulersId}>
              <input
                id={rulersId}
                type="checkbox"
                checked={prefs.showRulers}
                onChange={() => onChangePrefs({ showRulers: !prefs.showRulers })}
              />
              <span>Rulers</span>
            </label>
          )}
        </div>

        <div className="layers-group">
          <span className="section-label">Grid Size</span>
          <div className="grid-size-presets" role="group" aria-label="Grid size presets">
            {presets.map((preset) => {
              const isActive = Math.abs(currentDisplayVal - preset.displayVal) < 1e-4;
              return (
                <button
                  key={preset.label}
                  type="button"
                  className="grid-size-pill"
                  aria-pressed={isActive}
                  onClick={() => onChangeGridStep(preset.stepFt)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <div className="grid-size-custom-row">
            <label className="grid-size-custom-label" htmlFor={customGridInputId}>
              Custom
            </label>
            <div className="grid-size-input-wrap">
              <input
                id={customGridInputId}
                type="number"
                className="grid-size-input mono-val"
                min={minVal}
                max={maxVal}
                step="any"
                value={customInput}
                onChange={(e) => handleCustomChange(e.target.value)}
                onBlur={handleCustomBlur}
              />
              <span className="grid-size-unit mono-val">{unitSuffix}</span>
            </div>
          </div>
        </div>

        <div className="layers-group">
          <span className="section-label">Labels</span>
          <label className="check-row" htmlFor={plantsId}>
            <input
              id={plantsId}
              type="checkbox"
              checked={prefs.showPlantLabels}
              onChange={() => onChangePrefs({ showPlantLabels: !prefs.showPlantLabels })}
            />
            <span>Plants</span>
          </label>
          <label className="check-row" htmlFor={structuresId}>
            <input
              id={structuresId}
              type="checkbox"
              checked={prefs.showStructureLabels}
              onChange={() => onChangePrefs({ showStructureLabels: !prefs.showStructureLabels })}
            />
            <span>Structures</span>
          </label>
          <label className="check-row" htmlFor={areasId}>
            <input
              id={areasId}
              type="checkbox"
              checked={prefs.showAreaLabels}
              onChange={() => onChangePrefs({ showAreaLabels: !prefs.showAreaLabels })}
            />
            <span>Areas</span>
          </label>
        </div>

        <p className="layers-popover-note">
          Hovered or selected items always display their label.
        </p>
      </div>
    </section>
  );
};
