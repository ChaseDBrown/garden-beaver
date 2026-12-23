import React, { useSyncExternalStore } from 'react';
import { Compass } from 'lucide-react';
import { classifySunBand, sampleSunHoursAt } from '../../engine/solarEngine';
import type { DesignScenario, Point, SunMapGrid, UnitSystem } from '../../types/domain';
import type { CursorStore } from '../../utils/cursorStore';
import { formatLength, FT_TO_M } from '../../utils/units';

const NOOP_SUBSCRIBE = () => () => {};
const NOOP_SNAPSHOT = (): Point | null => null;

export interface StatusFooterProps {
  activeScenario: DesignScenario;
  units: UnitSystem;
  snapToGrid: boolean;
  gridStepFt: number;
  cursorWorld?: Point | null;
  cursorStore?: CursorStore;
  sunMapGrid?: SunMapGrid;
}

function formatSnapStep(gridStepFt: number, units: UnitSystem): string {
  const safeStep = Number.isFinite(gridStepFt) && gridStepFt > 0 ? gridStepFt : 2;
  if (units === 'metric') {
    const meters = Number((safeStep * FT_TO_M).toFixed(2));
    return `Snap ${meters} m`;
  }
  const feet = Number(safeStep.toFixed(2));
  return `Snap ${feet} ft`;
}

export const StatusFooter: React.FC<StatusFooterProps> = ({
  activeScenario,
  units,
  snapToGrid,
  gridStepFt,
  cursorWorld,
  cursorStore,
  sunMapGrid,
}) => {
  const storeCursor = useSyncExternalStore(
    cursorStore ? cursorStore.subscribe : NOOP_SUBSCRIBE,
    cursorStore ? cursorStore.getSnapshot : NOOP_SNAPSHOT,
  );
  const effectiveCursor = cursorStore ? storeCursor : (cursorWorld ?? null);

  const snapLabel = snapToGrid ? formatSnapStep(gridStepFt, units) : 'Free';

  const cursorSun =
    effectiveCursor && sunMapGrid ? sampleSunHoursAt(sunMapGrid, effectiveCursor) : null;
  const cursorSunBand = cursorSun !== null ? classifySunBand(cursorSun) : null;

  return (
    <footer className="status-bar">
      <div className="status-group">
        <Compass size={13} aria-hidden="true" />
        <span className="status-summary">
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
        {effectiveCursor ? (
          <>
            <span data-testid="cursor-coords">
              {formatLength(effectiveCursor.x, units, 1)},{' '}
              {formatLength(effectiveCursor.y, units, 1)}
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
