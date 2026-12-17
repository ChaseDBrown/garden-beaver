import React from 'react';
import { Hand, Magnet } from 'lucide-react';
import type { CanvasTool, WorkflowTab } from '../../types/domain';

export interface BottomDockProps {
  activeTab: WorkflowTab;
  canvasTool: CanvasTool;
  snapToGrid: boolean;
  onTogglePan: () => void;
  onToggleSnap: () => void;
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
  onTogglePan,
  onToggleSnap,
}) => {
  return (
    <div className="dock-cluster" data-hud="bottom-dock">
      <div className="floating-dock" role="toolbar" aria-label="Canvas navigation tools">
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
