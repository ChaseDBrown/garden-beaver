import React from 'react';
import { Compass } from 'lucide-react';
import { classifySunBand, sampleSunHoursAt } from '../../engine/solarEngine';
import type { DesignScenario, Point, SunMapGrid, UnitSystem } from '../../types/domain';
import { formatLength } from '../../utils/units';

export interface StatusFooterProps {
  activeScenario: DesignScenario;
  units: UnitSystem;
  snapToGrid: boolean;
  cursorWorld: Point | null;
  sunMapGrid?: SunMapGrid;
}

export const StatusFooter: React.FC<StatusFooterProps> = ({
  activeScenario,
  units,
  snapToGrid,
  cursorWorld,
  sunMapGrid,
}) => {
  const snapLabel = snapToGrid
    ? units === 'imperial'
      ? 'Snap 1 ft'
      : 'Snap 0.5 m'
    : 'Free';

  const cursorSun =
    cursorWorld && sunMapGrid ? sampleSunHoursAt(sunMapGrid, cursorWorld) : null;
  const cursorSunBand = cursorSun !== null ? classifySunBand(cursorSun) : null;

  return (
    <footer className="status-bar">
      <div className="status-group">
        <Compass size={13} aria-hidden="true" />
        <span>
          {activeScenario.name} · {activeScenario.gardenBeds.length} beds ·{' '}
          {activeScenario.plantPlacements.length} plants
        </span>
        {activeScenario.sunOverrides.length > 0 && (
          <span className="snap-chip" data-testid="override-count">
            {activeScenario.sunOverrides.length} sun brush{' '}
            {activeScenario.sunOverrides.length === 1 ? 'stroke' : 'strokes'}
          </span>
        )}
      </div>

      <div className="status-group mono-val">
        {cursorWorld ? (
          <>
            <span data-testid="cursor-coords">
              {formatLength(cursorWorld.x, units, 1)}, {formatLength(cursorWorld.y, units, 1)}
            </span>
            {cursorSun !== null && cursorSunBand !== null && (
              <>
                <span className="status-sep" aria-hidden="true">
                  ·
                </span>
                <span data-testid="cursor-sun">
                  {cursorSun.toFixed(1)}h · {cursorSunBand}
                </span>
              </>
            )}
          </>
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
