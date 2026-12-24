import React, { useId } from 'react';
import {
  Building2,
  Check,
  ClipboardList,
  FileSpreadsheet,
  Flower2,
  Hand,
  Layers,
  Magnet,
  MousePointer2,
  Paintbrush,
  PenTool,
  RotateCcw,
  Ruler,
  ShieldAlert,
  Sprout,
  Sun,
  TreePine,
  Trees,
  TrendingDown,
  X,
} from 'lucide-react';
import type { CanvasTool, UnitSystem, WorkflowTab } from '../../types/domain';
import { formatLength } from '../../utils/units';
import type { CanopyViewMode } from '../canvas/PlacementsLayer';

export type SunBedsDockPopover = 'none' | 'sun' | 'trees' | 'layers';

export interface BottomDockProps {
  activeTab: WorkflowTab;
  canvasTool: CanvasTool;
  snapToGrid: boolean;
  units?: UnitSystem;
  activeDockPopover?: SunBedsDockPopover;
  showCatalog?: boolean;
  canopyViewMode?: CanopyViewMode;
  showBuffersPopover?: boolean;
  showScheduleDrawer?: boolean;
  brushHours?: number;
  brushRadiusFt?: number;
  overrideCount?: number;
  draftPointsCount?: number;
  drawBedSmooth?: boolean;
  onSetDrawBedSmooth?: (smooth: boolean) => void;
  showCalibrationRuler?: boolean;
  onTogglePan: () => void;
  onToggleSnap: () => void;
  onToggleCalibrationRuler?: () => void;
  onSetCanvasTool?: (tool: CanvasTool) => void;
  onFinishDraft?: () => void;
  onCancelDraft?: () => void;
  onToggleSunPopover?: () => void;
  onToggleTreesPopover?: () => void;
  onToggleLayersPopover?: () => void;
  onToggleSunBrush?: () => void;
  onToggleCatalog?: () => void;
  onAddRuler?: () => void;
  onToggleCanopyViewMode?: () => void;
  onToggleBuffersPopover?: () => void;
  onToggleScheduleDrawer?: () => void;
  onOpenPlantingPlan?: () => void;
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
  showCatalog = false,
  canopyViewMode = 'mature',
  showBuffersPopover = false,
  showScheduleDrawer = false,
  brushHours = 6,
  brushRadiusFt = 6,
  overrideCount = 0,
  draftPointsCount = 0,
  drawBedSmooth = true,
  onSetDrawBedSmooth,
  showCalibrationRuler = true,
  onTogglePan,
  onToggleSnap,
  onToggleCalibrationRuler,
  onSetCanvasTool,
  onFinishDraft,
  onCancelDraft,
  onToggleSunPopover,
  onToggleTreesPopover,
  onToggleLayersPopover,
  onToggleSunBrush,
  onToggleCatalog,
  onAddRuler,
  onToggleCanopyViewMode,
  onToggleBuffersPopover,
  onToggleScheduleDrawer,
  onOpenPlantingPlan,
  onChangeBrushHours,
  onChangeBrushRadius,
  onResetSunOverrides,
}) => {
  const hoursId = useId();
  const radiusId = useId();
  const isDrawingBed =
    activeTab === 'sun-beds' && (canvasTool === 'draw-bed' || canvasTool === 'draw-cutout');
  const isDrawingObstacle = activeTab === 'site-review' && canvasTool === 'draw-obstacle';
  const isDrawingSlopeZone = activeTab === 'site-review' && canvasTool === 'draw-slope-zone';
  const isAddingExisting = activeTab === 'site-review' && canvasTool === 'add-existing';

  return (
    <div className="dock-cluster" data-hud="bottom-dock">
      {isDrawingBed && (
        <div className="floating-chip-bar accent">
          <span>
            {canvasTool === 'draw-cutout'
              ? `Click inside bed to punch cutout (${draftPointsCount} placed)`
              : `Click canvas to add vertices (${draftPointsCount} placed)`}
          </span>
          {canvasTool === 'draw-bed' && onSetDrawBedSmooth && (
            <div className="chip-mode-group" role="group" aria-label="New vertex line style">
              <button
                type="button"
                className={drawBedSmooth ? 'chip-action-btn primary' : 'chip-action-btn'}
                aria-pressed={drawBedSmooth}
                onClick={() => onSetDrawBedSmooth(true)}
              >
                Curved
              </button>
              <button
                type="button"
                className={!drawBedSmooth ? 'chip-action-btn primary' : 'chip-action-btn'}
                aria-pressed={!drawBedSmooth}
                onClick={() => onSetDrawBedSmooth(false)}
              >
                Straight
              </button>
            </div>
          )}
          <button
            type="button"
            className="btn-primary"
            disabled={draftPointsCount < 3}
            onClick={onFinishDraft}
          >
            <Check size={13} aria-hidden="true" />
            <span>Finish</span>
          </button>
          <button type="button" className="btn-ghost" onClick={onCancelDraft}>
            <X size={13} aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      )}

      {isDrawingObstacle && (
        <div className="floating-chip-bar accent">
          <span>Click canvas to trace structure ({draftPointsCount} placed)</span>
          <button
            type="button"
            className="btn-primary"
            disabled={draftPointsCount < 3}
            onClick={onFinishDraft}
          >
            <Check size={13} aria-hidden="true" />
            <span>Finish</span>
          </button>
          <button type="button" className="btn-ghost" onClick={onCancelDraft}>
            <X size={13} aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      )}

      {isDrawingSlopeZone && (
        <div className="floating-chip-bar accent">
          <span>Click canvas to trace Slope Zone ({draftPointsCount} placed)</span>
          <button
            type="button"
            className="btn-primary"
            disabled={draftPointsCount < 3}
            onClick={onFinishDraft}
          >
            <Check size={13} aria-hidden="true" />
            <span>Finish</span>
          </button>
          <button type="button" className="btn-ghost" onClick={onCancelDraft}>
            <X size={13} aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      )}

      {isAddingExisting && (
        <div className="floating-chip-bar accent">
          <span>Click canvas to place an existing tree or shrub</span>
          <button type="button" className="btn-ghost" onClick={onCancelDraft}>
            <X size={13} aria-hidden="true" />
            <span>Done</span>
          </button>
        </div>
      )}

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
        {activeTab === 'site-review' && onSetCanvasTool && (
          <>
            <button
              type="button"
              className="dock-btn"
              aria-label="Edit Fixtures"
              aria-pressed={canvasTool === 'select'}
              onClick={() => onSetCanvasTool('select')}
            >
              <MousePointer2 size={14} aria-hidden="true" />
              <span>Edit Fixtures</span>
            </button>
            <button
              type="button"
              className="dock-btn primary"
              aria-label="Add Structure"
              aria-pressed={canvasTool === 'draw-obstacle'}
              onClick={() =>
                onSetCanvasTool(canvasTool === 'draw-obstacle' ? 'select' : 'draw-obstacle')
              }
            >
              <Building2 size={14} aria-hidden="true" />
              <span>+ Structure</span>
            </button>
            <button
              type="button"
              className="dock-btn primary"
              aria-label="Add Existing Plant"
              aria-pressed={canvasTool === 'add-existing'}
              onClick={() =>
                onSetCanvasTool(canvasTool === 'add-existing' ? 'select' : 'add-existing')
              }
            >
              <Trees size={14} aria-hidden="true" />
              <span>+ Existing Plant</span>
            </button>
            <button
              type="button"
              className="dock-btn primary"
              aria-label="Add Slope Zone"
              aria-pressed={canvasTool === 'draw-slope-zone'}
              title="Draw a Slope Zone"
              onClick={() =>
                onSetCanvasTool(canvasTool === 'draw-slope-zone' ? 'select' : 'draw-slope-zone')
              }
            >
              <TrendingDown size={14} aria-hidden="true" />
              <span>+ Slope</span>
            </button>
            {onToggleCalibrationRuler && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Toggle Scale Ruler"
                aria-pressed={showCalibrationRuler}
                onClick={onToggleCalibrationRuler}
              >
                <Ruler size={14} aria-hidden="true" />
                <span>Scale Ruler</span>
              </button>
            )}
            <span className="dock-sep" aria-hidden="true" />
          </>
        )}
        {activeTab === 'sun-beds' && (
          <>
            {onSetCanvasTool && (
              <button
                type="button"
                className="dock-btn primary"
                aria-label="New Garden Bed"
                aria-pressed={canvasTool === 'draw-bed'}
                onClick={() => onSetCanvasTool(canvasTool === 'draw-bed' ? 'select' : 'draw-bed')}
              >
                <PenTool size={14} aria-hidden="true" />
                <span>New Bed</span>
              </button>
            )}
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

        {activeTab === 'planting' && (
          <>
            {onToggleCatalog && (
              <button
                type="button"
                className="dock-btn primary"
                aria-label="Add Plant"
                aria-pressed={showCatalog}
                onClick={onToggleCatalog}
              >
                <Flower2 size={14} aria-hidden="true" />
                <span>Add Plant</span>
              </button>
            )}
            {onAddRuler && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Add Ruler"
                title="Add a draggable spacing ruler"
                onClick={onAddRuler}
              >
                <Ruler size={14} aria-hidden="true" />
                <span>Ruler</span>
              </button>
            )}
            {onToggleCanopyViewMode && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Mature vs Year 1 canopy preview"
                aria-pressed={canopyViewMode === 'year-1'}
                onClick={onToggleCanopyViewMode}
              >
                <Sprout size={14} aria-hidden="true" />
                <span>{canopyViewMode === 'year-1' ? 'Year 1' : 'Mature'}</span>
              </button>
            )}
            {onToggleBuffersPopover && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Clearance Buffers"
                aria-pressed={showBuffersPopover}
                onClick={onToggleBuffersPopover}
              >
                <ShieldAlert size={14} aria-hidden="true" />
                <span>Buffers</span>
              </button>
            )}
            {(onToggleScheduleDrawer || onOpenPlantingPlan) && (
              <span className="dock-sep" aria-hidden="true" />
            )}
            {onToggleScheduleDrawer && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Plant Schedule"
                aria-pressed={showScheduleDrawer}
                title="Open Plant Schedule table and mulch summary"
                onClick={onToggleScheduleDrawer}
              >
                <ClipboardList size={14} aria-hidden="true" />
                <span>Schedule</span>
              </button>
            )}
            {onOpenPlantingPlan && (
              <button
                type="button"
                className="dock-btn"
                aria-label="Planting Plan"
                title="Open printable 2D Planting Plan preview"
                onClick={onOpenPlantingPlan}
              >
                <FileSpreadsheet size={14} aria-hidden="true" />
                <span>Planting Plan</span>
              </button>
            )}
            <span className="dock-sep" aria-hidden="true" />
          </>
        )}

        {onToggleLayersPopover && (
          <button
            type="button"
            className="dock-btn"
            aria-label="Layers"
            aria-pressed={activeDockPopover === 'layers'}
            title="Toggle Sun Map, Slope Zones, and canvas labels"
            onClick={onToggleLayersPopover}
          >
            <Layers size={14} aria-hidden="true" />
            <span>Layers</span>
          </button>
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

        <span className="dock-sep dock-mode-sep" aria-hidden="true" />

        <span className="dock-mode-badge">{MODE_LABELS[activeTab]}</span>
      </div>
    </div>
  );
};
