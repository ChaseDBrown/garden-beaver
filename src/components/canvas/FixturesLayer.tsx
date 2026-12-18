import React from 'react';
import {
  pointInPolygon,
  pointsToAttr,
  polygonLabelAnchor,
} from '../../engine/geometry';
import {
  BOTANICAL_ATLAS_THEME,
  getObstacleFill,
} from '../../theme/botanicalAtlas';
import type {
  CanvasTool,
  ExistingFeature,
  FeatureStatus,
  Obstacle,
  Point,
  SelectedSiteItem,
  WorkflowTab,
} from '../../types/domain';
import {
  computeFeatureLabelMaxWidthFt,
  computeObstacleLabelMaxWidthFt,
  resolveObstacleLabelColors,
  wrapLabelLines,
} from '../../utils/labelLayout';
import { HandleCenterDot, HandleCircleHalo } from './HandleMarks';
import {
  type FixtureDraggingHandle,
  getHandleFillOpacity,
  getHandleStrokeOpacity,
  HANDLE_FILL_OPACITY,
  HANDLE_STROKE_OPACITY,
} from './handleStyles';
import { SvgWrappedLabel } from './SvgWrappedLabel';

export interface FixturesLayerProps {
  lotBoundary: readonly Point[];
  obstacles: readonly Obstacle[];
  existingFeatures: readonly ExistingFeature[];
  featureStatuses: Readonly<Record<string, FeatureStatus>>;
  activeTab: WorkflowTab;
  canvasTool?: CanvasTool;
  selectedSiteItem?: SelectedSiteItem | null;
  showStructureLabels?: boolean;
  showPlantLabels?: boolean;
  hoveredObstacleId?: string | null;
  hoveredFeatureId?: string | null;
  draggingLabel?: { kind: 'obstacle' | 'existing'; id: string } | null;
  draggingHandle?: FixtureDraggingHandle;
  translucentOverlay?: boolean;
  onSelectSiteItem?: (item: SelectedSiteItem | null) => void;
  onStartObstacleVertexDrag?: (obstacleId: string, index: number, e: React.PointerEvent) => void;
  onInsertObstacleVertex?: (obstacleId: string, afterIndex: number, pt: Point) => void;
  onDeleteObstacleVertex?: (obstacleId: string, index: number) => void;
  onStartExistingFeatureDrag?: (featureId: string, e: React.PointerEvent) => void;
  onStartObstacleLabelDrag?: (obstacleId: string, e: React.PointerEvent<SVGElement>) => void;
  onStartExistingFeatureLabelDrag?: (featureId: string, e: React.PointerEvent<SVGElement>) => void;
  onStartLotVertexDrag?: (index: number, e: React.PointerEvent) => void;
}

export const FixturesLayer: React.FC<FixturesLayerProps> = React.memo(({
  lotBoundary,
  obstacles,
  existingFeatures,
  featureStatuses,
  activeTab,
  canvasTool = 'select',
  selectedSiteItem = null,
  showStructureLabels = false,
  showPlantLabels = false,
  hoveredObstacleId = null,
  hoveredFeatureId = null,
  draggingLabel = null,
  draggingHandle = null,
  translucentOverlay = false,
  onSelectSiteItem,
  onStartObstacleVertexDrag,
  onInsertObstacleVertex,
  onDeleteObstacleVertex,
  onStartExistingFeatureDrag,
  onStartObstacleLabelDrag,
  onStartExistingFeatureLabelDrag,
  onStartLotVertexDrag,
}) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;
  const isSiteReview = activeTab === 'site-review';
  const fixturesInteractive = isSiteReview && canvasTool === 'select';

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
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="2.4"
            stroke={canvas.structureStroke}
            strokeOpacity={0.14}
            strokeWidth={0.28}
          />
        </pattern>
        <pattern
          id="fixed-canopy-hatch"
          width="2.2"
          height="2.2"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-45)"
        >
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="2.2"
            stroke={canvas.fixedTreeStroke}
            strokeOpacity={0.28}
            strokeWidth={0.22}
          />
        </pattern>
      </defs>

      {/* Lot Boundary + Draggable Corners in Site Review */}
      {lotBoundary.length >= 3 && (
        <g data-layer="lot-boundary">
          <polygon
            points={pointsToAttr(lotBoundary)}
            fill="none"
            stroke={canvas.lotStroke}
            strokeWidth={0.4}
            strokeDasharray="2.8 1.2 0.5 1.2"
            pointerEvents="none"
          />
          {fixturesInteractive &&
            lotBoundary.map((pt, idx) => {
              const isDragging = draggingHandle?.kind === 'lot' && draggingHandle.index === idx;
              return (
                <React.Fragment key={`lot-corner-${idx}`}>
                  <rect
                    x={pt.x - 1.1}
                    y={pt.y - 1.1}
                    width={2.2}
                    height={2.2}
                    rx={0.3}
                    fill="#F7F5EE"
                    fillOpacity={getHandleFillOpacity(isDragging)}
                    stroke={canvas.lotStroke}
                    strokeOpacity={getHandleStrokeOpacity(isDragging)}
                    strokeWidth={0.35}
                    pointerEvents="all"
                    data-dragging={isDragging ? 'true' : undefined}
                    style={{ cursor: 'move' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Lot corner ${idx + 1}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onStartLotVertexDrag?.(idx, e);
                    }}
                  />
                  <HandleCenterDot cx={pt.x} cy={pt.y} color={canvas.lotStroke} isDragging={isDragging} />
                </React.Fragment>
              );
            })}
        </g>
      )}

      {/* Architectural Obstacles (House, Porch, Hardscape, Fences) */}
      <g
        data-layer="obstacles"
        data-interactive={fixturesInteractive ? 'true' : 'false'}
        data-translucent={translucentOverlay ? 'true' : undefined}
        pointerEvents={fixturesInteractive ? 'auto' : 'none'}
      >
        {obstacles.map((obs) => {
          const anchor = polygonLabelAnchor(obs.points);
          const labelX = anchor.x + (obs.labelOffset?.x ?? 0);
          const labelY = anchor.y + (obs.labelOffset?.y ?? 0);
          const fontSize = obs.kind === 'house' ? 1.8 : 1.35;
          const fill = getObstacleFill(obs);
          const isSelected =
            isSiteReview &&
            selectedSiteItem?.kind === 'obstacle' &&
            selectedSiteItem.id === obs.id;
          const isHovered = hoveredObstacleId === obs.id;
          const showLabel = obs.kind !== 'fence' && (showStructureLabels || isSelected || isHovered);
          const labelInside = pointInPolygon({ x: labelX, y: labelY }, obs.points);
          const { fill: labelFill, halo: labelHalo } = resolveObstacleLabelColors(
            obs.color,
            labelInside,
            canvas.structureText,
            canvas.labelHalo,
          );
          const lines = obs.wrapLabel
            ? wrapLabelLines(
                obs.name,
                computeObstacleLabelMaxWidthFt(obs.points, { x: labelX, y: labelY }),
                fontSize,
              )
            : [obs.name];
          const canDragLabel = isSelected && fixturesInteractive;
          const isDraggingThisLabel =
            draggingLabel?.kind === 'obstacle' && draggingLabel.id === obs.id;

          return (
            <g
              key={obs.id}
              data-obstacle-id={obs.id}
              style={{ cursor: fixturesInteractive ? 'pointer' : undefined }}
              onPointerDown={(e) => {
                if (!fixturesInteractive) return;
                e.stopPropagation();
                onSelectSiteItem?.({ kind: 'obstacle', id: obs.id });
              }}
            >
              <polygon
                points={pointsToAttr(obs.points)}
                fill={fill}
                fillOpacity={translucentOverlay ? 0.35 : 1}
                stroke={isSelected ? 'var(--accent)' : canvas.structureStroke}
                strokeWidth={isSelected ? 0.55 : obs.kind === 'fence' ? 0.22 : 0.34}
              />
              {obs.kind === 'house' && (
                <polygon
                  points={pointsToAttr(obs.points)}
                  fill="url(#house-roof-hatch)"
                  fillOpacity={translucentOverlay ? 0.35 : 1}
                  pointerEvents="none"
                />
              )}
              {showLabel && (
                <SvgWrappedLabel
                  labelDataAttr="obstacle"
                  itemId={obs.id}
                  x={labelX}
                  y={labelY}
                  lines={lines}
                  fontSize={fontSize}
                  fontWeight={600}
                  fill={labelFill}
                  halo={labelHalo}
                  opacity={translucentOverlay ? 0.72 : 1}
                  canDrag={canDragLabel}
                  isDragging={isDraggingThisLabel}
                  onStartDrag={(e) => onStartObstacleLabelDrag?.(obs.id, e)}
                />
              )}

              {isSelected && fixturesInteractive && (
                <g data-layer="obstacle-handles">
                  {obs.points.map((pt, idx) => {
                    const next = obs.points[(idx + 1) % obs.points.length]!;
                    const mx = (pt.x + next.x) / 2;
                    const my = (pt.y + next.y) / 2;
                    return (
                      <React.Fragment key={`${obs.id}-v-${idx}`}>
                        <g
                          transform={`translate(${mx}, ${my})`}
                          style={{ cursor: 'copy' }}
                          role="button"
                          tabIndex={0}
                          aria-label={`Insert obstacle vertex on edge ${idx + 1}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onInsertObstacleVertex?.(obs.id, idx, { x: mx, y: my });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onInsertObstacleVertex?.(obs.id, idx, { x: mx, y: my });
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
                          const isDragging =
                            draggingHandle?.kind === 'obstacle' &&
                            draggingHandle.obstacleId === obs.id &&
                            draggingHandle.index === idx;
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
                                aria-label={`Obstacle vertex ${idx + 1}`}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onStartObstacleVertexDrag?.(obs.id, idx, e);
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onDeleteObstacleVertex?.(obs.id, idx);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Delete' || e.key === 'Backspace') {
                                    e.preventDefault();
                                    onDeleteObstacleVertex?.(obs.id, idx);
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
              )}
            </g>
          );
        })}
      </g>

      {/* Existing Features: muted monochrome Fixed wireframes, unlocked only in Site Review */}
      <g
        data-layer="existing-features"
        data-interactive={fixturesInteractive ? 'true' : 'false'}
        pointerEvents={fixturesInteractive ? 'auto' : 'none'}
      >
        {existingFeatures.map((feat) => {
          const status = featureStatuses[feat.id] ?? 'Keep';
          const isRemoved = status === 'Remove';
          const isSelected =
            isSiteReview &&
            selectedSiteItem?.kind === 'existing' &&
            selectedSiteItem.id === feat.id;
          const isHovered = hoveredFeatureId === feat.id;
          const showLabel = showPlantLabels || isSelected || isHovered;
          const strokeColor = isSelected
            ? 'var(--accent)'
            : (feat.color ?? canvas.fixedTreeStroke);
          const labelColor = isSelected
            ? 'var(--accent)'
            : (feat.color ?? canvas.fixedTreeText);
          const labelSuffix = isRemoved
            ? 'Removed'
            : isSiteReview
              ? 'Editable'
              : 'Fixed';
          const anchorX = feat.center.x;
          const anchorY = feat.center.y + feat.canopyRadiusFt + 1.65;
          const labelX = anchorX + (feat.labelOffset?.x ?? 0);
          const labelY = anchorY + (feat.labelOffset?.y ?? 0);
          const fullText = `${feat.name} · ${labelSuffix}`;
          const lines = feat.wrapLabel
            ? wrapLabelLines(fullText, computeFeatureLabelMaxWidthFt(feat.canopyRadiusFt), 1.3)
            : [fullText];
          const canDragLabel = isSelected && fixturesInteractive;
          const isDraggingThisLabel =
            draggingLabel?.kind === 'existing' && draggingLabel.id === feat.id;

          return (
            <g
              key={feat.id}
              data-feature-id={feat.id}
              data-fixed={fixturesInteractive ? 'false' : 'true'}
              opacity={isRemoved && !isSiteReview ? 0.36 : translucentOverlay ? 0.65 : 0.88}
              style={{ cursor: fixturesInteractive ? 'grab' : undefined }}
              onPointerDown={(e) => {
                if (!fixturesInteractive) return;
                e.stopPropagation();
                onSelectSiteItem?.({ kind: 'existing', id: feat.id });
                onStartExistingFeatureDrag?.(feat.id, e);
              }}
            >
              {/* Canopy wireframe */}
              <circle
                cx={feat.center.x}
                cy={feat.center.y}
                r={feat.canopyRadiusFt}
                fill={feat.color ? feat.color : 'url(#fixed-canopy-hatch)'}
                fillOpacity={
                  feat.color
                    ? translucentOverlay
                      ? 0.08
                      : 0.14
                    : translucentOverlay
                      ? 0.45
                      : 1
                }
                stroke={strokeColor}
                strokeWidth={isSelected ? 0.5 : 0.28}
                strokeDasharray={
                  isSelected
                    ? undefined
                    : isRemoved || feat.transmission === 'Dappled'
                      ? '1.2 0.8'
                      : undefined
                }
              />

              {/* Trunk circle & crosshair */}
              <circle
                cx={feat.center.x}
                cy={feat.center.y}
                r={Math.max(0.35, feat.trunkRadiusFt)}
                fill={isSelected ? 'var(--accent)' : canvas.backdrop}
                stroke={isSelected ? '#FFFFFF' : strokeColor}
                strokeWidth={0.26}
              />
              <line
                x1={feat.center.x - 0.8}
                y1={feat.center.y}
                x2={feat.center.x + 0.8}
                y2={feat.center.y}
                stroke={isSelected ? '#FFFFFF' : strokeColor}
                strokeWidth={0.18}
              />
              <line
                x1={feat.center.x}
                y1={feat.center.y - 0.8}
                x2={feat.center.x}
                y2={feat.center.y + 0.8}
                stroke={isSelected ? '#FFFFFF' : strokeColor}
                strokeWidth={0.18}
              />

              {showLabel && (
                <SvgWrappedLabel
                  labelDataAttr="feature"
                  itemId={feat.id}
                  x={labelX}
                  y={labelY}
                  lines={lines}
                  fontSize={1.3}
                  fontWeight={isSelected ? 700 : 600}
                  fill={labelColor}
                  halo={canvas.labelHalo}
                  canDrag={canDragLabel}
                  isDragging={isDraggingThisLabel}
                  onStartDrag={(e) => onStartExistingFeatureLabelDrag?.(feat.id, e)}
                />
              )}
            </g>
          );
        })}
      </g>
    </g>
  );
});
