import React, { useId } from 'react';
import { pointsToAttr, polygonCentroid } from '../../engine/geometry';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type { Point, SlopeDrainage, SlopeZone } from '../../types/domain';

export interface SlopeZonesLayerProps {
  slopeZones: readonly SlopeZone[];
  interactive?: boolean;
  selectedSlopeZoneId?: string | null;
  translucentOverlay?: boolean;
  onSelectSlopeZone?: (zoneId: string) => void;
}

const DRAINAGE_STROKE: Record<SlopeDrainage, string> = {
  Wet: '#1A65B0',
  Average: '#4A5950',
  Dry: '#B85D3B',
};

export const SlopeZonesLayer: React.FC<SlopeZonesLayerProps> = ({
  slopeZones,
  interactive = false,
  selectedSlopeZoneId = null,
  translucentOverlay = false,
  onSelectSlopeZone,
}) => {
  const patternId = useId();
  const { canvas } = BOTANICAL_ATLAS_THEME;

  if (slopeZones.length === 0) return null;

  return (
    <g
      data-layer="slope-zones"
      data-interactive={interactive ? 'true' : 'false'}
      opacity={translucentOverlay ? 0.75 : undefined}
      pointerEvents={interactive ? 'auto' : 'none'}
    >
      <defs>
        <pattern
          id={patternId}
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(30)"
        >
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="3"
            stroke="#1A65B0"
            strokeOpacity={0.22}
            strokeWidth={0.25}
          />
        </pattern>
      </defs>

      {slopeZones.map((zone) => {
        if (zone.points.length < 3) return null;
        const center = polygonCentroid(zone.points);
        const stroke = DRAINAGE_STROKE[zone.drainage];
        const isSelected = interactive && selectedSlopeZoneId === zone.id;
        const pts = pointsToAttr(zone.points);

        return (
          <g
            key={zone.id}
            data-slope-zone-id={zone.id}
            style={{ cursor: interactive ? 'pointer' : undefined }}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectSlopeZone?.(zone.id);
            }}
          >
            <polygon
              points={pts}
              fill={`url(#${patternId})`}
              fillOpacity={translucentOverlay ? 0.35 : 1}
              stroke={isSelected ? 'var(--accent)' : stroke}
              strokeWidth={isSelected ? 0.55 : 0.28}
              strokeDasharray="1.4 0.9"
            />

            {/* Flow direction arrow (0 deg = North / screen up, clockwise) */}
            <g
              data-slope-arrow={zone.id}
              transform={`translate(${center.x}, ${center.y - 2.1}) rotate(${zone.flowAngleDeg})`}
              pointerEvents="none"
            >
              <line
                x1="0"
                y1="2.1"
                x2="0"
                y2="-2.1"
                stroke={stroke}
                strokeWidth={0.42}
                strokeLinecap="round"
              />
              <polygon points="0,-2.9 -1.1,-1.1 1.1,-1.1" fill={stroke} />
            </g>

            <text
              x={center.x}
              y={center.y + 1.8}
              textAnchor="middle"
              dominantBaseline="central"
              fill={stroke}
              fontSize={1.35}
              fontWeight={700}
              paintOrder="stroke"
              stroke={canvas.labelHalo}
              strokeWidth={0.38}
              pointerEvents="none"
            >
              Slope: {zone.steepness} · {zone.drainage}
            </text>
          </g>
        );
      })}
    </g>
  );
};

export interface SlopeZoneHandlesLayerProps {
  selectedZone: SlopeZone | null;
  interactive: boolean;
  onStartVertexDrag?: (zoneId: string, index: number, e: React.PointerEvent) => void;
  onInsertVertex?: (zoneId: string, afterIndex: number, pt: Point) => void;
  onDeleteVertex?: (zoneId: string, index: number) => void;
}

export const SlopeZoneHandlesLayer: React.FC<SlopeZoneHandlesLayerProps> = ({
  selectedZone,
  interactive,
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
                stroke="#B85D3B"
                strokeWidth={0.22}
                opacity={0.94}
              />
              <line x1={-0.42} y1={0} x2={0.42} y2={0} stroke="#B85D3B" strokeWidth={0.22} />
              <line x1={0} y1={-0.42} x2={0} y2={0.42} stroke="#B85D3B" strokeWidth={0.22} />
            </g>

            <circle
              cx={pt.x}
              cy={pt.y}
              r={1.15}
              fill="#B85D3B"
              stroke="#F7F5EE"
              strokeWidth={0.32}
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
          </React.Fragment>
        );
      })}
    </g>
  );
};
