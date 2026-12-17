import React from 'react';
import { Compass } from 'lucide-react';
import type { DesignScenario, Point, UnitSystem } from '../../types/domain';
import { formatLength } from '../../utils/units';

export interface StatusFooterProps {
  activeScenario: DesignScenario;
  units: UnitSystem;
  snapToGrid: boolean;
  cursorWorld: Point | null;
}

export const StatusFooter: React.FC<StatusFooterProps> = ({
  activeScenario,
  units,
  snapToGrid,
  cursorWorld,
}) => {
  const snapLabel = snapToGrid
    ? units === 'imperial'
      ? 'Snap 1 ft'
      : 'Snap 0.5 m'
    : 'Free';

  return (
    <footer className="status-bar">
      <div className="status-group">
        <Compass size={13} aria-hidden="true" />
        <span>
          {activeScenario.name} · {activeScenario.gardenBeds.length} beds ·{' '}
          {activeScenario.plantPlacements.length} plants
        </span>
      </div>

      <div className="status-group mono-val">
        {cursorWorld ? (
          <span data-testid="cursor-coords">
            {formatLength(cursorWorld.x, units, 1)}, {formatLength(cursorWorld.y, units, 1)}
          </span>
        ) : (
          <span data-testid="cursor-coords">Scroll to zoom · Shift+drag to pan</span>
        )}
        <span className="status-sep" aria-hidden="true">
          |
        </span>
        <span className="snap-chip">{snapLabel}</span>
      </div>
    </footer>
  );
};
