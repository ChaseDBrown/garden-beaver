import React from 'react';
import { Check, Hand, Magnet, PenTool, X } from 'lucide-react';
import type { CanvasTool, WorkflowTab } from '../../types/domain';

export interface BottomDockProps {
  activeTab: WorkflowTab;
  canvasTool: CanvasTool;
  snapToGrid: boolean;
  draftPointsCount?: number;
  onTogglePan: () => void;
  onToggleSnap: () => void;
  onSetCanvasTool?: (tool: CanvasTool) => void;
  onFinishDraft?: () => void;
  onCancelDraft?: () => void;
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
  draftPointsCount = 0,
  onTogglePan,
  onToggleSnap,
  onSetCanvasTool,
  onFinishDraft,
  onCancelDraft,
}) => {
  const isDrawing =
    activeTab === 'sun-beds' && (canvasTool === 'draw-bed' || canvasTool === 'draw-cutout');

  return (
    <div className="dock-cluster" data-hud="bottom-dock">
      {isDrawing && (
        <div className="floating-chip-bar accent">
          <span>
            {canvasTool === 'draw-cutout'
              ? `Click inside bed to punch cutout (${draftPointsCount} placed)`
              : `Click canvas to add vertices (${draftPointsCount} placed)`}
          </span>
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

      <div className="floating-dock" role="toolbar" aria-label="Canvas navigation tools">
        {activeTab === 'sun-beds' && onSetCanvasTool && (
          <>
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
