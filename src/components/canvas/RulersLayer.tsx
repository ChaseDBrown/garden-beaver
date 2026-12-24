import React, { useCallback, useRef, useState } from 'react';
import { snapPoint } from '../../engine/geometry';
import {
  computeRulerMetrics,
  computeRulerTicks,
  findSnapPlantCenter,
  formatRulerReadout,
  resolveRulerDisplayLabel,
} from '../../engine/rulers';
import type {
  MeasurementRuler,
  PlantPlacement,
  PlantSpecies,
  Point,
  UnitSystem,
} from '../../types/domain';
import { HandleCenterDot, HandleCircleHalo } from './HandleMarks';
import {
  getHandleFillOpacity,
  getHandleStrokeOpacity,
} from './handleStyles';

export interface RulersLayerProps {
  rulers: readonly MeasurementRuler[];
  placements: readonly PlantPlacement[];
  speciesMap: ReadonlyMap<string, PlantSpecies>;
  units: UnitSystem;
  selectedRulerId?: string | null;
  snapToGrid?: boolean;
  gridStepFt?: number;
  interactive?: boolean;
  onSelectRuler?: (rulerId: string | null) => void;
  onUpdateRuler?: (rulerId: string, patch: Partial<MeasurementRuler>) => void;
}

type ActiveRulerDrag =
  | {
      kind: 'endpoint';
      rulerId: string;
      which: 'p1' | 'p2';
      pointerId: number;
    }
  | {
      kind: 'body';
      rulerId: string;
      pointerId: number;
      startWorld: Point;
      origP1: Point;
      origP2: Point;
    };

function clientToSvgPoint(svg: SVGSVGElement, clientX: number, clientY: number): Point | null {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const transformed = pt.matrixTransform(ctm.inverse());
  return { x: transformed.x, y: transformed.y };
}

export const RulersLayer: React.FC<RulersLayerProps> = ({
  rulers,
  placements,
  speciesMap,
  units,
  selectedRulerId = null,
  snapToGrid = false,
  gridStepFt = 1,
  interactive = false,
  onSelectRuler,
  onUpdateRuler,
}) => {
  const dragRef = useRef<ActiveRulerDrag | null>(null);
  const [draggingState, setDraggingState] = useState<{
    rulerId: string;
    part: 'p1' | 'p2' | 'body';
  } | null>(null);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<SVGElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId || !onUpdateRuler) return;
      const svg = e.currentTarget.ownerSVGElement;
      if (!svg) return;
      const world = clientToSvgPoint(svg, e.clientX, e.clientY);
      if (!world) return;

      e.stopPropagation();

      if (drag.kind === 'endpoint') {
        let nextPt: Point = {
          x: Math.round(world.x * 100) / 100,
          y: Math.round(world.y * 100) / 100,
        };
        let snappedPlantId: string | undefined;

        if (snapToGrid) {
          const nearbyPlant = findSnapPlantCenter(world, placements, 1.6);
          if (nearbyPlant) {
            nextPt = { x: nearbyPlant.x, y: nearbyPlant.y };
            snappedPlantId = nearbyPlant.id;
          } else {
            nextPt = snapPoint(world, true, gridStepFt);
          }
        }

        if (drag.which === 'p1') {
          onUpdateRuler(drag.rulerId, {
            p1: nextPt,
            startPlacementId: snappedPlantId,
          });
        } else {
          onUpdateRuler(drag.rulerId, {
            p2: nextPt,
            endPlacementId: snappedPlantId,
          });
        }
      } else {
        const dx = world.x - drag.startWorld.x;
        const dy = world.y - drag.startWorld.y;
        const rawP1 = { x: drag.origP1.x + dx, y: drag.origP1.y + dy };
        const nextP1 = snapToGrid
          ? snapPoint(rawP1, true, gridStepFt)
          : { x: Math.round(rawP1.x * 100) / 100, y: Math.round(rawP1.y * 100) / 100 };
        const offsetX = nextP1.x - drag.origP1.x;
        const offsetY = nextP1.y - drag.origP1.y;
        const nextP2 = {
          x: Math.round((drag.origP2.x + offsetX) * 100) / 100,
          y: Math.round((drag.origP2.y + offsetY) * 100) / 100,
        };

        // Translating the whole ruler detaches plant center snaps
        onUpdateRuler(drag.rulerId, {
          p1: nextP1,
          p2: nextP2,
          startPlacementId: undefined,
          endPlacementId: undefined,
        });
      }
    },
    [gridStepFt, onUpdateRuler, placements, snapToGrid],
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<SVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture was already released
    }
    dragRef.current = null;
    setDraggingState(null);
  }, []);

  if (rulers.length === 0) return null;

  return (
    <g data-layer="measurement-rulers">
      {rulers.map((ruler, index) => {
        const metrics = computeRulerMetrics(ruler, placements, speciesMap);
        const readout = formatRulerReadout(metrics, units);
        const displayLabel = resolveRulerDisplayLabel(ruler, index);
        const isSelected = interactive && selectedRulerId === ruler.id;
        const hasCustomLabel = Boolean(ruler.label?.trim());
        const pillText = hasCustomLabel || !interactive ? `${displayLabel}: ${readout}` : readout;
        const ticks = computeRulerTicks(ruler.p1, ruler.p2, units);

        const strokeColor = isSelected ? '#1C3429' : '#2D5B4E';
        const pillWidth = Math.max(8, pillText.length * 0.8 + 2.4);
        const pillHeight = 2.6;

        // Place readout slightly above midpoint along perpendicular normal
        const len = metrics.lengthFt || 1;
        const nx = -(ruler.p2.y - ruler.p1.y) / len;
        const ny = (ruler.p2.x - ruler.p1.x) / len;
        // Keep label oriented above line (smaller Y)
        const flip = ny > 0 ? -1 : 1;
        const labelOffsetDist = 2.4;
        const pillX = metrics.mid.x + nx * flip * labelOffsetDist;
        const pillY = metrics.mid.y + ny * flip * labelOffsetDist;

        const isDraggingBody =
          draggingState?.rulerId === ruler.id && draggingState.part === 'body';

        return (
          <g
            key={ruler.id}
            data-ruler-id={ruler.id}
            data-selected={isSelected ? 'true' : undefined}
          >
            {/* Wide invisible hit target for easy dragging */}
            {interactive && (
              <line
                x1={ruler.p1.x}
                y1={ruler.p1.y}
                x2={ruler.p2.x}
                y2={ruler.p2.y}
                stroke="transparent"
                strokeWidth={2.4}
                pointerEvents="stroke"
                style={{ cursor: isDraggingBody ? 'grabbing' : 'grab' }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectRuler?.(ruler.id);
                  const svg = e.currentTarget.ownerSVGElement;
                  if (!svg) return;
                  const world = clientToSvgPoint(svg, e.clientX, e.clientY);
                  if (!world) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  dragRef.current = {
                    kind: 'body',
                    rulerId: ruler.id,
                    pointerId: e.pointerId,
                    startWorld: world,
                    origP1: { ...ruler.p1 },
                    origP2: { ...ruler.p2 },
                  };
                  setDraggingState({ rulerId: ruler.id, part: 'body' });
                }}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              />
            )}

            {/* White halo for contrast over beds/plants */}
            <line
              x1={ruler.p1.x}
              y1={ruler.p1.y}
              x2={ruler.p2.x}
              y2={ruler.p2.y}
              stroke="#FCFBF7"
              strokeWidth={isSelected ? 0.95 : 0.75}
              strokeLinecap="round"
              pointerEvents="none"
            />

            {/* Main ruler line */}
            <line
              x1={ruler.p1.x}
              y1={ruler.p1.y}
              x2={ruler.p2.x}
              y2={ruler.p2.y}
              stroke={strokeColor}
              strokeWidth={isSelected ? 0.42 : 0.34}
              strokeLinecap="round"
              pointerEvents="none"
            />

            {/* Graduated tick marks */}
            {ticks.map((tick, tIdx) => (
              <line
                key={tIdx}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={strokeColor}
                strokeWidth={tick.isMajor ? 0.24 : 0.14}
                strokeLinecap="round"
                pointerEvents="none"
              />
            ))}

            {/* Readout pill */}
            <g
              pointerEvents={interactive ? 'all' : 'none'}
              style={interactive ? { cursor: 'pointer' } : undefined}
              onPointerDown={
                interactive
                  ? (e) => {
                      e.stopPropagation();
                      onSelectRuler?.(ruler.id);
                    }
                  : undefined
              }
            >
              <rect
                x={pillX - pillWidth / 2}
                y={pillY - pillHeight / 2}
                width={pillWidth}
                height={pillHeight}
                rx={0.65}
                fill={isSelected ? '#1C3429' : '#FCFBF7'}
                fillOpacity={0.96}
                stroke={strokeColor}
                strokeWidth={isSelected ? 0.28 : 0.2}
              />
              <text
                x={pillX}
                y={pillY}
                textAnchor="middle"
                dominantBaseline="central"
                fill={isSelected ? '#FCFBF7' : '#1C3429'}
                fontFamily="'JetBrains Mono', ui-monospace, monospace"
                fontSize={1.25}
                fontWeight={700}
              >
                {pillText}
              </text>
            </g>

            {/* Endpoints */}
            {(['p1', 'p2'] as const).map((which) => {
              const pt = ruler[which];
              const isSnapped =
                which === 'p1'
                  ? Boolean(metrics.startPlacement)
                  : Boolean(metrics.endPlacement);

              if (!interactive) {
                return (
                  <circle
                    key={which}
                    cx={pt.x}
                    cy={pt.y}
                    r={isSnapped ? 0.52 : 0.42}
                    fill={isSnapped ? '#B85D3B' : '#FCFBF7'}
                    stroke={strokeColor}
                    strokeWidth={0.22}
                  />
                );
              }

              const isDraggingPt =
                draggingState?.rulerId === ruler.id && draggingState.part === which;
              const fillColor = isSnapped ? '#B85D3B' : strokeColor;

              return (
                <React.Fragment key={which}>
                  <HandleCircleHalo
                    cx={pt.x}
                    cy={pt.y}
                    r={1.05}
                    isDragging={isDraggingPt}
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 1.05 : 0.85}
                    fill={fillColor}
                    fillOpacity={getHandleFillOpacity(isDraggingPt)}
                    stroke={fillColor}
                    strokeOpacity={getHandleStrokeOpacity(isDraggingPt)}
                    strokeWidth={0.28}
                    pointerEvents="all"
                    data-ruler-handle={`${ruler.id}-${which}`}
                    style={{ cursor: isDraggingPt ? 'grabbing' : 'grab' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`${displayLabel} ${which === 'p1' ? 'start' : 'end'} handle`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectRuler?.(ruler.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      dragRef.current = {
                        kind: 'endpoint',
                        rulerId: ruler.id,
                        which,
                        pointerId: e.pointerId,
                      };
                      setDraggingState({ rulerId: ruler.id, part: which });
                    }}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                  />
                  <HandleCenterDot
                    cx={pt.x}
                    cy={pt.y}
                    color={fillColor}
                    isDragging={isDraggingPt}
                  />
                </React.Fragment>
              );
            })}
          </g>
        );
      })}
    </g>
  );
};
