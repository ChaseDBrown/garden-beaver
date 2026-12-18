import React from 'react';
import {
  HANDLE_CENTER_DOT_OPACITY,
  HANDLE_CENTER_DOT_RADIUS,
  HANDLE_HALO_COLOR,
  HANDLE_HALO_STROKE_OPACITY,
} from './handleStyles';

export interface HandleCenterDotProps {
  cx: number;
  cy: number;
  color: string;
  r?: number;
}

export const HandleCenterDot: React.FC<HandleCenterDotProps> = ({
  cx,
  cy,
  color,
  r = HANDLE_CENTER_DOT_RADIUS,
}) => (
  <circle
    cx={cx}
    cy={cy}
    r={r}
    fill={color}
    fillOpacity={HANDLE_CENTER_DOT_OPACITY}
    pointerEvents="none"
    data-handle-center="true"
  />
);

export interface HandleCircleHaloProps {
  cx: number;
  cy: number;
  r: number;
  strokeWidth?: number;
  color?: string;
}

export const HandleCircleHalo: React.FC<HandleCircleHaloProps> = ({
  cx,
  cy,
  r,
  strokeWidth = 0.24,
  color = HANDLE_HALO_COLOR,
}) => (
  <circle
    cx={cx}
    cy={cy}
    r={r + strokeWidth * 0.65}
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeOpacity={HANDLE_HALO_STROKE_OPACITY}
    pointerEvents="none"
  />
);

export interface HandleRectHaloProps {
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number;
  strokeWidth?: number;
  color?: string;
}

export const HandleRectHalo: React.FC<HandleRectHaloProps> = ({
  x,
  y,
  width,
  height,
  rx = 0,
  strokeWidth = 0.24,
  color = HANDLE_HALO_COLOR,
}) => (
  <rect
    x={x - strokeWidth * 0.65}
    y={y - strokeWidth * 0.65}
    width={width + strokeWidth * 1.3}
    height={height + strokeWidth * 1.3}
    rx={rx}
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeOpacity={HANDLE_HALO_STROKE_OPACITY}
    pointerEvents="none"
  />
);
