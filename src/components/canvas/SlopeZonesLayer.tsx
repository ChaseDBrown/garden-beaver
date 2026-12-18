import React, { useId } from 'react';
import { pointInPolygon, pointsToAttr, polygonCentroid } from '../../engine/geometry';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type { Point, SlopeDrainage, SlopeZone, Steepness } from '../../types/domain';
import { HandleCenterDot, HandleCircleHalo } from './HandleMarks';
import {
  getHandleFillOpacity,
  getHandleStrokeOpacity,
  HANDLE_FILL_OPACITY,
  HANDLE_STROKE_OPACITY,
} from './handleStyles';

export interface SlopeZonesLayerProps {
  slopeZones: readonly SlopeZone[];
  interactive?: boolean;
  selectedSlopeZoneId?: string | null;
  translucentOverlay?: boolean;
  onSelectSlopeZone?: (zoneId: string) => void;
}

export interface SlopeZonesCuesLayerProps {
  slopeZones: readonly SlopeZone[];
  selectedSlopeZoneId?: string | null;
  hoveredSlopeZoneId?: string | null;
  showAreaLabels?: boolean;
  translucentOverlay?: boolean;
}

const DRAINAGE_STROKE: Record<SlopeDrainage, string> = {
  Wet: '#1A65B0',
  Average: '#4A5950',
  Dry: '#B85D3B',
};

const DRAINAGE_TINT_OPACITY: Record<SlopeDrainage, number> = {
  Wet: 0.14,
  Average: 0.1,
  Dry: 0.12,
};

const STEEPNESS_STYLE: Record<
  Steepness,
  { hatchSpacing: number; hatchWidth: number; hatchOpacity: number; borderWidth: number }
> = {
  Flat: { hatchSpacing: 5.5, hatchWidth: 0.2, hatchOpacity: 0.28, borderWidth: 0.3 },
  Gentle: { hatchSpacing: 4.0, hatchWidth: 0.26, hatchOpacity: 0.36, borderWidth: 0.36 },
  Moderate: { hatchSpacing: 2.8, hatchWidth: 0.34, hatchOpacity: 0.46, borderWidth: 0.46 },
  Steep: { hatchSpacing: 1.9, hatchWidth: 0.42, hatchOpacity: 0.58, borderWidth: 0.62 },
};

function patternKey(drainage: SlopeDrainage, steepness: Steepness): string {
  return `${drainage}-${steepness}`;
}

function getPolygonBounds(points: readonly Point[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function getArrowPositions(points: readonly Point[], center: Point): Point[] {
  const positions: Point[] = [{ x: center.x, y: center.y - 1.2 }];
  const bounds = getPolygonBounds(points);
  if (bounds.width < 22 && bounds.height < 22) {
    return positions;
  }
  const dx = bounds.width >= 22 ? bounds.width * 0.26 : 0;
  const dy = bounds.height >= 22 ? bounds.height * 0.24 : 0;
  const candidates: Point[] = [
    { x: center.x - dx, y: center.y - dy },
    { x: center.x + dx, y: center.y + dy },
  ];
  for (const candidate of candidates) {
    if (pointInPolygon(candidate, points)) {
      positions.push(candidate);
    }
  }
  return positions;
}

export const SlopeZonesLayer: React.FC<SlopeZonesLayerProps> = React.memo(({
  slopeZones,
  interactive = false,
  selectedSlopeZoneId = null,
  translucentOverlay = false,
  onSelectSlopeZone,
}) => {
  const patternPrefix = useId();

  if (slopeZones.length === 0) return null;

  const patternConfigs = new Map<
    string,
    { drainage: SlopeDrainage; steepness: Steepness }
  >();
  for (const zone of slopeZones) {
    if (zone.points.length >= 3) {
      patternConfigs.set(patternKey(zone.drainage, zone.steepness), {
        drainage: zone.drainage,
        steepness: zone.steepness,
      });
    }
  }

  return (
    <g
      data-layer="slope-zones"
      data-interactive={interactive ? 'true' : 'false'}
      opacity={translucentOverlay ? 0.78 : undefined}
      pointerEvents={interactive ? 'auto' : 'none'}
    >
      <defs>
        {Array.from(patternConfigs.entries()).map(([key, cfg]) => {
          const style = STEEPNESS_STYLE[cfg.steepness];
          const stroke = DRAINAGE_STROKE[cfg.drainage];
          return (
            <pattern
              key={key}
              id={`${patternPrefix}-${key}`}
              width={style.hatchSpacing}
              height={style.hatchSpacing}
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(30)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2={style.hatchSpacing}
                stroke={stroke}
                strokeOpacity={style.hatchOpacity}
                strokeWidth={style.hatchWidth}
              />
            </pattern>
          );
        })}
      </defs>

      {slopeZones.map((zone) => {
        if (zone.points.length < 3) return null;
        const stroke = DRAINAGE_STROKE[zone.drainage];
        const tintOpacity = DRAINAGE_TINT_OPACITY[zone.drainage];
        const style = STEEPNESS_STYLE[zone.steepness];
        const isSelected = interactive && selectedSlopeZoneId === zone.id;
        const pts = pointsToAttr(zone.points);
        const pId = `${patternPrefix}-${patternKey(zone.drainage, zone.steepness)}`;

        return (
          <g
            key={zone.id}
            data-slope-zone-id={zone.id}
            data-steepness={zone.steepness}
            data-drainage={zone.drainage}
            style={{ cursor: interactive ? 'pointer' : undefined }}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectSlopeZone?.(zone.id);
            }}
          >
            <polygon
              points={pts}
              fill={stroke}
              fillOpacity={translucentOverlay ? tintOpacity * 0.55 : tintOpacity}
              stroke="none"
            />
            <polygon
              points={pts}
              fill={`url(#${pId})`}
              fillOpacity={translucentOverlay ? 0.55 : 1}
              stroke={isSelected ? 'var(--accent)' : stroke}
              strokeWidth={isSelected ? Math.max(0.65, style.borderWidth + 0.2) : style.borderWidth}
              strokeDasharray="1.4 0.9"
              pointerEvents="none"
            />
          </g>
        );
      })}
    </g>
  );
});

export const SlopeZonesCuesLayer: React.FC<SlopeZonesCuesLayerProps> = React.memo(({
  slopeZones,
  selectedSlopeZoneId = null,
  hoveredSlopeZoneId = null,
  showAreaLabels = false,
  translucentOverlay = false,
}) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;

  if (slopeZones.length === 0) return null;

  return (
    <g
      data-layer="slope-zones-cues"
      opacity={translucentOverlay ? 0.8 : undefined}
      pointerEvents="none"
    >
      {slopeZones.map((zone) => {
        if (zone.points.length < 3) return null;
        const center = polygonCentroid(zone.points);
        const stroke = DRAINAGE_STROKE[zone.drainage];
        const style = STEEPNESS_STYLE[zone.steepness];
        const isSelected = selectedSlopeZoneId === zone.id;
        const isHovered = hoveredSlopeZoneId === zone.id;
        const showLabel = showAreaLabels || isSelected || isHovered;
        const pts = pointsToAttr(zone.points);
        const arrowPositions = getArrowPositions(zone.points, center);

        return (
          <g key={`cues-${zone.id}`} data-slope-cue-id={zone.id}>
            {/* Crisp perimeter outline above Garden Beds so slope boundaries remain legible */}
            <polygon
              points={pts}
              fill="none"
              stroke={isSelected ? 'var(--accent)' : stroke}
              strokeOpacity={translucentOverlay ? 0.55 : 0.85}
              strokeWidth={isSelected ? Math.max(0.65, style.borderWidth + 0.2) : style.borderWidth}
              strokeDasharray="1.6 0.9"
            />

            {/* Higher-contrast flow direction arrows (0 deg = North / screen up, clockwise) */}
            {arrowPositions.map((pos, idx) => (
              <g
                key={`arrow-${zone.id}-${idx}`}
                data-slope-arrow={zone.id}
                transform={`translate(${pos.x}, ${pos.y}) rotate(${zone.flowAngleDeg}) scale(${idx === 0 ? 1.25 : 0.95})`}
              >
                <line
                  x1="0"
                  y1="2.4"
                  x2="0"
                  y2="-2.2"
                  stroke={canvas.labelHalo}
                  strokeWidth={1.05}
                  strokeLinecap="round"
                />
                <polygon
                  points="0,-3.2 -1.35,-0.95 1.35,-0.95"
                  fill={canvas.labelHalo}
                  stroke={canvas.labelHalo}
                  strokeWidth={0.55}
                  strokeLinejoin="round"
                />
                <line
                  x1="0"
                  y1="2.4"
                  x2="0"
                  y2="-2.2"
                  stroke={stroke}
                  strokeWidth={0.52}
                  strokeLinecap="round"
                />
                <polygon points="0,-3.1 -1.2,-1.0 1.2,-1.0" fill={stroke} />
              </g>
            ))}

            {showLabel && (
              <g>
                <text
                  x={center.x}
                  y={center.y + 3.0}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={stroke}
                  fontSize={1.45}
                  fontWeight={700}
                  paintOrder="stroke"
                  stroke={canvas.labelHalo}
                  strokeWidth={0.44}
                >
                  {zone.name}
                </text>
                <text
                  x={center.x}
                  y={center.y + 4.75}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={stroke}
                  fontSize={1.25}
                  fontWeight={700}
                  paintOrder="stroke"
                  stroke={canvas.labelHalo}
                  strokeWidth={0.4}
                >
                  Slope: {zone.steepness} · {zone.drainage}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
});

export interface SlopeZoneHandlesLayerProps {
  selectedZone: SlopeZone | null;
  interactive: boolean;
  draggingVertexIndex?: number | null;
  onStartVertexDrag?: (zoneId: string, index: number, e: React.PointerEvent) => void;
  onInsertVertex?: (zoneId: string, afterIndex: number, pt: Point) => void;
  onDeleteVertex?: (zoneId: string, index: number) => void;
}

export const SlopeZoneHandlesLayer: React.FC<SlopeZoneHandlesLayerProps> = React.memo(({
  selectedZone,
  interactive,
  draggingVertexIndex = null,
  onStartVertexDrag,
  onInsertVertex,
  onDeleteVertex,
}) => {
  if (!interactive || !selectedZone || selectedZone.points.length < 3) {
    return null;
  }

  return (
    <g data-layer="slope-zone-handles">
      {selectedZone.points.map((pt, idx) => {
        const next = selectedZone.points[(idx + 1) % selectedZone.points.length]!;
        const mx = (pt.x + next.x) / 2;
        const my = (pt.y + next.y) / 2;

        return (
          <React.Fragment key={`${selectedZone.id}-v-${idx}`}>
            <g
              transform={`translate(${mx}, ${my})`}
              style={{ cursor: 'copy' }}
              role="button"
              tabIndex={0}
              aria-label={`Insert slope zone vertex on edge ${idx + 1}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onInsertVertex?.(selectedZone.id, idx, { x: mx, y: my });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onInsertVertex?.(selectedZone.id, idx, { x: mx, y: my });
                }
              }}
            >
              <circle
                r={0.95}
                fill="#F7F5EE"
                fillOpacity={HANDLE_FILL_OPACITY}
                stroke="#B85D3B"
                strokeOpacity={HANDLE_STROKE_OPACITY}
                strokeWidth={0.22}
                pointerEvents="all"
              />
              <line
                x1={-0.42}
                y1={0}
                x2={0.42}
                y2={0}
                stroke="#B85D3B"
                strokeOpacity={HANDLE_STROKE_OPACITY}
                strokeWidth={0.22}
              />
              <line
                x1={0}
                y1={-0.42}
                x2={0}
                y2={0.42}
                stroke="#B85D3B"
                strokeOpacity={HANDLE_STROKE_OPACITY}
                strokeWidth={0.22}
              />
            </g>

            {(() => {
              const isDragging = draggingVertexIndex === idx;
              return (
                <>
                  <HandleCircleHalo cx={pt.x} cy={pt.y} r={1.15} isDragging={isDragging} />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={1.15}
                    fill="#B85D3B"
                    fillOpacity={getHandleFillOpacity(isDragging)}
                    stroke="#B85D3B"
                    strokeOpacity={getHandleStrokeOpacity(isDragging)}
                    strokeWidth={0.32}
                    pointerEvents="all"
                    data-dragging={isDragging ? 'true' : undefined}
                    style={{ cursor: 'move' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Slope zone vertex ${idx + 1}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onStartVertexDrag?.(selectedZone.id, idx, e);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onDeleteVertex?.(selectedZone.id, idx);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Delete' || e.key === 'Backspace') {
                        e.preventDefault();
                        onDeleteVertex?.(selectedZone.id, idx);
                      }
                    }}
                  />
                  <HandleCenterDot cx={pt.x} cy={pt.y} color="#B85D3B" isDragging={isDragging} />
                </>
              );
            })()}
          </React.Fragment>
        );
      })}
    </g>
  );
});
