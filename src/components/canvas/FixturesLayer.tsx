import React from 'react';
import { polygonCentroid } from '../../engine/geometry';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type {
  ExistingFeature,
  FeatureStatus,
  Obstacle,
  Point,
  WorkflowTab,
} from '../../types/domain';

export interface FixturesLayerProps {
  lotBoundary: readonly Point[];
  obstacles: readonly Obstacle[];
  existingFeatures: readonly ExistingFeature[];
  featureStatuses: Readonly<Record<string, FeatureStatus>>;
  activeTab: WorkflowTab;
}

function pointsToAttr(points: readonly Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

function getObstacleFill(obstacle: Obstacle): string {
  if (obstacle.color) return obstacle.color;
  const { canvas } = BOTANICAL_ATLAS_THEME;
  switch (obstacle.kind) {
    case 'house':
      return canvas.houseFill;
    case 'porch':
      return canvas.porchFill;
    case 'hardscape':
      return canvas.hardscapeFill;
    case 'fence':
      return canvas.fenceFill;
  }
}

export const FixturesLayer: React.FC<FixturesLayerProps> = ({
  lotBoundary,
  obstacles,
  existingFeatures,
  featureStatuses,
  activeTab,
}) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;
  const isSiteReview = activeTab === 'site-review';
  const fixturesInteractive = isSiteReview;

  return (
    <g data-layer="site-fixtures">
      <defs>
        <pattern
          id="house-roof-hatch"
          width="2.4"
          height="2.4"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(35)"
        >
          <line x1="0" y1="0" x2="0" y2="2.4" stroke={canvas.structureStroke} strokeOpacity={0.14} strokeWidth={0.28} />
        </pattern>
        <pattern
          id="fixed-canopy-hatch"
          width="2.2"
          height="2.2"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-45)"
        >
          <line x1="0" y1="0" x2="0" y2="2.2" stroke={canvas.fixedTreeStroke} strokeOpacity={0.28} strokeWidth={0.22} />
        </pattern>
      </defs>

      {/* Lot Boundary */}
      {lotBoundary.length >= 3 && (
        <polygon
          data-layer="lot-boundary"
          points={pointsToAttr(lotBoundary)}
          fill="none"
          stroke={canvas.lotStroke}
          strokeWidth={0.4}
          strokeDasharray="2.8 1.2 0.5 1.2"
          pointerEvents="none"
        />
      )}

      {/* Architectural Obstacles (House, Porch, Hardscape, Fences) */}
      <g
        data-layer="obstacles"
        data-interactive={fixturesInteractive ? 'true' : 'false'}
        pointerEvents={fixturesInteractive ? 'auto' : 'none'}
      >
        {obstacles.map((obs) => {
          const centroid = polygonCentroid(obs.points);
          const fill = getObstacleFill(obs);
          const showLabel = obs.kind !== 'fence';
          return (
            <g key={obs.id} data-obstacle-id={obs.id}>
              <polygon
                points={pointsToAttr(obs.points)}
                fill={fill}
                stroke={canvas.structureStroke}
                strokeWidth={obs.kind === 'fence' ? 0.22 : 0.34}
              />
              {obs.kind === 'house' && (
                <polygon
                  points={pointsToAttr(obs.points)}
                  fill="url(#house-roof-hatch)"
                  pointerEvents="none"
                />
              )}
              {showLabel && (
                <text
                  x={centroid.x}
                  y={centroid.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={canvas.structureText}
                  fontSize={obs.kind === 'house' ? 1.8 : 1.35}
                  fontWeight={600}
                  paintOrder="stroke"
                  stroke={canvas.labelHalo}
                  strokeWidth={0.35}
                >
                  {obs.name}
                </text>
              )}
            </g>
          );
        })}
      </g>

      {/* Existing Features: muted monochrome Fixed wireframes, non-interactive in everyday modes */}
      <g
        data-layer="existing-features"
        data-interactive={fixturesInteractive ? 'true' : 'false'}
        pointerEvents={fixturesInteractive ? 'auto' : 'none'}
      >
        {existingFeatures.map((feat) => {
          const status = featureStatuses[feat.id] ?? 'Keep';
          const isRemoved = status === 'Remove';
          const strokeColor = feat.color ?? canvas.fixedTreeStroke;
          const labelSuffix = isRemoved ? 'Removed' : 'Fixed';

          return (
            <g
              key={feat.id}
              data-feature-id={feat.id}
              data-fixed={fixturesInteractive ? 'false' : 'true'}
              opacity={isRemoved ? 0.36 : 0.88}
            >
              {/* Monochrome hatched canopy */}
              <circle
                cx={feat.center.x}
                cy={feat.center.y}
                r={feat.canopyRadiusFt}
                fill="url(#fixed-canopy-hatch)"
                stroke={strokeColor}
                strokeWidth={0.28}
                strokeDasharray={isRemoved || feat.transmission === 'Dappled' ? '1.2 0.8' : undefined}
              />

              {/* Trunk circle & crosshair */}
              <circle
                cx={feat.center.x}
                cy={feat.center.y}
                r={Math.max(0.35, feat.trunkRadiusFt)}
                fill={canvas.backdrop}
                stroke={strokeColor}
                strokeWidth={0.26}
              />
              <line
                x1={feat.center.x - 0.8}
                y1={feat.center.y}
                x2={feat.center.x + 0.8}
                y2={feat.center.y}
                stroke={strokeColor}
                strokeWidth={0.18}
              />
              <line
                x1={feat.center.x}
                y1={feat.center.y - 0.8}
                x2={feat.center.x}
                y2={feat.center.y + 0.8}
                stroke={strokeColor}
                strokeWidth={0.18}
              />

              <text
                x={feat.center.x}
                y={feat.center.y + feat.canopyRadiusFt + 1.65}
                textAnchor="middle"
                fill={canvas.fixedTreeText}
                fontSize={1.3}
                fontWeight={600}
                paintOrder="stroke"
                stroke={canvas.labelHalo}
                strokeWidth={0.35}
              >
                {feat.name} · {labelSuffix}
              </text>
            </g>
          );
        })}
      </g>
    </g>
  );
};
