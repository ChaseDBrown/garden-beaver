import React, { useId } from 'react';
import { Hand, Magnet, Paintbrush, RotateCcw, Sun, TreePine } from 'lucide-react';
import type { CanvasTool, UnitSystem, WorkflowTab } from '../../types/domain';
import { formatLength } from '../../utils/units';

export type SunBedsDockPopover = 'none' | 'sun' | 'trees';

export interface BottomDockProps {
  activeTab: WorkflowTab;
  canvasTool: CanvasTool;
  snapToGrid: boolean;
  units?: UnitSystem;
  activeDockPopover?: SunBedsDockPopover;
  brushHours?: number;
  brushRadiusFt?: number;
  overrideCount?: number;
  onTogglePan: () => void;
  onToggleSnap: () => void;
  onToggleSunPopover?: () => void;
  onToggleTreesPopover?: () => void;
  onToggleSunBrush?: () => void;
  onChangeBrushHours?: (hours: number) => void;
  onChangeBrushRadius?: (radiusFt: number) => void;
  onResetSunOverrides?: () => void;
}

const MODE_LABELS: Record<WorkflowTab, string> = {
  'site-review': 'Site Review · Fixtures Unlocked',
  'sun-beds': 'Sun & Beds · Fixtures Locked',
  planting: 'Planting · Fixtures Locked',
};

export const BottomDock: React.FC<BottomDockProps> = ({
  activeTab,
  canvasTool,
  snapToGrid,
  units = 'imperial',
  activeDockPopover = 'none',
  brushHours = 6,
  brushRadiusFt = 6,
  overrideCount = 0,
  onTogglePan,
  onToggleSnap,
  onToggleSunPopover,
  onToggleTreesPopover,
  onToggleSunBrush,
  onChangeBrushHours,
  onChangeBrushRadius,
  onResetSunOverrides,
}) => {
  const hoursId = useId();
  const radiusId = useId();

  return (
    <div className="dock-cluster" data-hud="bottom-dock">
      {activeTab === 'sun-beds' && canvasTool === 'sun-brush' && (
        <div className="floating-chip-bar" role="region" aria-label="Manual Sun Override Brush settings">
          <label className="chip-control" htmlFor={hoursId}>
            <span>Brush target hours</span>
            <input
              id={hoursId}
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={brushHours}
              onChange={(e) => onChangeBrushHours?.(Number(e.target.value))}
            />
            <span className="mono-val slider-value">{brushHours.toFixed(1)}h</span>
          </label>

          <label className="chip-control" htmlFor={radiusId}>
            <span>Brush radius</span>
            <input
              id={radiusId}
              type="range"
              min={2}
              max={18}
              step={1}
              value={brushRadiusFt}
              onChange={(e) => onChangeBrushRadius?.(Number(e.target.value))}
            />
            <span className="mono-val slider-value">{formatLength(brushRadiusFt, units, 0)}</span>
          </label>

          {onResetSunOverrides && (
            <button
              type="button"
              className="chip-action-btn"
              disabled={overrideCount === 0}
              onClick={onResetSunOverrides}
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Reset Brush</span>
            </button>
          )}

          {onToggleSunBrush && (
            <button
              type="button"
              className="chip-action-btn primary"
              onClick={onToggleSunBrush}
            >
              Done
            </button>
          )}
        </div>
      )}

      <div className="floating-dock" role="toolbar" aria-label="Canvas navigation and Sun Map tools">
        {activeTab === 'sun-beds' && (
          <>
            {onToggleSunPopover && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Sun Map controls"
                aria-pressed={activeDockPopover === 'sun'}
                onClick={onToggleSunPopover}
              >
                <Sun size={14} aria-hidden="true" />
                <span>Sun Map</span>
              </button>
            )}
            {onToggleTreesPopover && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Existing Features & Heights"
                aria-pressed={activeDockPopover === 'trees'}
                onClick={onToggleTreesPopover}
              >
                <TreePine size={14} aria-hidden="true" />
                <span>Existing Features</span>
              </button>
            )}
            {onToggleSunBrush && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Manual Sun Override Brush"
                aria-pressed={canvasTool === 'sun-brush'}
                onClick={onToggleSunBrush}
              >
                <Paintbrush size={14} aria-hidden="true" />
                <span>Sun Brush</span>
              </button>
            )}
            <span className="dock-sep" aria-hidden="true" />
          </>
        )}

        <button
          type="button"
          className="dock-btn"
          aria-label="Pan canvas"
          aria-pressed={canvasTool === 'pan'}
          onClick={onTogglePan}
        >
          <Hand size={14} aria-hidden="true" />
          <span>Pan</span>
        </button>

        <button
          type="button"
          className="dock-btn"
          aria-label="Coordinate Grid snap"
          aria-pressed={snapToGrid}
          onClick={onToggleSnap}
        >
          <Magnet size={14} aria-hidden="true" />
          <span>Snap: {snapToGrid ? 'On' : 'Off'}</span>
        </button>

        <span className="dock-sep" aria-hidden="true" />

        <span className="dock-mode-badge">{MODE_LABELS[activeTab]}</span>
      </div>
    </div>
  );
};
