import React, { useId } from 'react';
import { polygonCentroid } from '../../engine/geometry';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type { SlopeDrainage, SlopeZone } from '../../types/domain';

export interface SlopeZonesLayerProps {
  slopeZones: readonly SlopeZone[];
}

const DRAINAGE_STROKE: Record<SlopeDrainage, string> = {
  Wet: '#1A65B0',
  Average: '#4A5950',
  Dry: '#B85D3B',
};

export const SlopeZonesLayer: React.FC<SlopeZonesLayerProps> = ({ slopeZones }) => {
  const patternId = useId();
  const { canvas } = BOTANICAL_ATLAS_THEME;

  if (slopeZones.length === 0) return null;

  return (
    <g data-layer="slope-zones" pointerEvents="none">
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
        const pts = zone.points.map((p) => `${p.x},${p.y}`).join(' ');

        return (
          <g key={zone.id} data-slope-zone-id={zone.id}>
            <polygon
              points={pts}
              fill={`url(#${patternId})`}
              stroke={stroke}
              strokeWidth={0.28}
              strokeDasharray="1.4 0.9"
            />

            {/* Flow direction arrow (0 deg = North / screen up, clockwise) */}
            <g
              data-slope-arrow={zone.id}
              transform={`translate(${center.x}, ${center.y - 2.1}) rotate(${zone.flowAngleDeg})`}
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
            >
              Slope: {zone.steepness} · {zone.drainage}
            </text>
          </g>
        );
      })}
    </g>
  );
};
