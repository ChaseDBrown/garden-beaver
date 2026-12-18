import React from 'react';
import {
  getHandleCenterDotOpacity,
  getHandleHaloOpacity,
  HANDLE_CENTER_DOT_RADIUS,
  HANDLE_HALO_COLOR,
} from './handleStyles';

export interface HandleCenterDotProps {
  cx: number;
  cy: number;
  color: string;
  r?: number;
  isDragging?: boolean;
}

export const HandleCenterDot: React.FC<HandleCenterDotProps> = ({
  cx,
  cy,
  color,
  r = HANDLE_CENTER_DOT_RADIUS,
  isDragging = false,
}) => (
  <circle
    cx={cx}
    cy={cy}
    r={r}
    fill={color}
    fillOpacity={getHandleCenterDotOpacity(isDragging)}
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
  isDragging?: boolean;
}

export const HandleCircleHalo: React.FC<HandleCircleHaloProps> = ({
  cx,
  cy,
  r,
  strokeWidth = 0.24,
  color = HANDLE_HALO_COLOR,
  isDragging = false,
}) => (
  <circle
    cx={cx}
    cy={cy}
    r={r + strokeWidth * 0.65}
    fill="none"
    stroke={color}
    strokeWidth={strokeWidth}
    strokeOpacity={getHandleHaloOpacity(isDragging)}
    pointerEvents="none"
    data-handle-halo="true"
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
  isDragging?: boolean;
}

export const HandleRectHalo: React.FC<HandleRectHaloProps> = ({
  x,
  y,
  width,
  height,
  rx = 0,
  strokeWidth = 0.24,
  color = HANDLE_HALO_COLOR,
  isDragging = false,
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
    strokeOpacity={getHandleHaloOpacity(isDragging)}
    pointerEvents="none"
    data-handle-halo="true"
  />
);
