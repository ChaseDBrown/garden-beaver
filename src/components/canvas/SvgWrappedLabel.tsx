import React from 'react';
import { estimateLabelBox } from '../../utils/labelLayout';

export interface SvgWrappedLabelProps {
  x: number;
  y: number;
  lines: readonly string[];
  fontSize: number;
  fontWeight: number;
  fill: string;
  halo: string;
  strokeWidth?: number;
  opacity?: number;
  canDrag?: boolean;
  isDragging?: boolean;
  onStartDrag?: (e: React.PointerEvent<SVGElement>) => void;
  labelDataAttr?: 'obstacle' | 'feature';
  itemId?: string;
}

/**
 * Shared SVG label renderer for Obstacles and Existing Features across
 * the live canvas and printable Planting Plan, supporting multi-line wrapping
 * and optional drag-to-reposition handles.
 */
export const SvgWrappedLabel: React.FC<SvgWrappedLabelProps> = ({
  x,
  y,
  lines,
  fontSize,
  fontWeight,
  fill,
  halo,
  strokeWidth = 0.35,
  opacity = 1,
  canDrag = false,
  isDragging = false,
  onStartDrag,
  labelDataAttr,
  itemId,
}) => {
  const box = estimateLabelBox(lines, fontSize);
  const firstY = y - ((lines.length - 1) * box.lineHeight) / 2;
  const cursor = canDrag ? (isDragging ? 'grabbing' : 'grab') : undefined;
  const handlePointerDown = (e: React.PointerEvent<SVGElement>) => {
    if (!canDrag) return;
    e.stopPropagation();
    onStartDrag?.(e);
  };

  const boxProps =
    labelDataAttr && itemId
      ? labelDataAttr === 'obstacle'
        ? { 'data-obstacle-label-box': itemId }
        : { 'data-feature-label-box': itemId }
      : {};
  const textProps =
    labelDataAttr && itemId
      ? labelDataAttr === 'obstacle'
        ? { 'data-obstacle-label': itemId }
        : { 'data-feature-label': itemId }
      : {};

  return (
    <>
      {canDrag && (
        <rect
          {...boxProps}
          x={x - box.width / 2}
          y={y - box.height / 2}
          width={box.width}
          height={box.height}
          rx={0.5}
          fill="transparent"
          stroke="var(--accent)"
          strokeOpacity={0.75}
          strokeWidth={0.22}
          strokeDasharray="0.7 0.5"
          style={{ cursor }}
          onPointerDown={handlePointerDown}
        />
      )}
      <text
        {...textProps}
        x={x}
        y={y}
        textAnchor="middle"
        dominantBaseline="central"
        fill={fill}
        opacity={opacity}
        fontSize={fontSize}
        fontWeight={fontWeight}
        paintOrder="stroke"
        stroke={halo}
        strokeWidth={strokeWidth}
        pointerEvents={canDrag ? 'auto' : 'none'}
        style={canDrag ? { cursor, userSelect: 'none' } : undefined}
        onPointerDown={handlePointerDown}
      >
        {lines.length === 1
          ? lines[0]
          : lines.map((line, idx) => (
              <tspan
                key={idx}
                x={x}
                y={firstY + idx * box.lineHeight}
                dominantBaseline="central"
              >
                {line}
              </tspan>
            ))}
      </text>
    </>
  );
};
