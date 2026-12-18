export const HANDLE_FILL_OPACITY = 0.16;
export const HANDLE_DRAG_FILL_OPACITY = 0.08;
export const HANDLE_STROKE_OPACITY = 0.55;
export const HANDLE_DRAG_STROKE_OPACITY = 0.35;
export const HANDLE_HALO_STROKE_OPACITY = 0.3;
export const HANDLE_DRAG_HALO_STROKE_OPACITY = 0.18;
export const HANDLE_CENTER_DOT_RADIUS = 0.22;
export const HANDLE_CENTER_DOT_OPACITY = 0.5;
export const HANDLE_DRAG_CENTER_DOT_OPACITY = 0.32;
export const HANDLE_HALO_COLOR = '#F7F5EE';

export function getHandleFillOpacity(isDragging: boolean): number {
  return isDragging ? HANDLE_DRAG_FILL_OPACITY : HANDLE_FILL_OPACITY;
}

export function getHandleStrokeOpacity(isDragging: boolean): number {
  return isDragging ? HANDLE_DRAG_STROKE_OPACITY : HANDLE_STROKE_OPACITY;
}

export function getHandleHaloOpacity(isDragging: boolean): number {
  return isDragging ? HANDLE_DRAG_HALO_STROKE_OPACITY : HANDLE_HALO_STROKE_OPACITY;
}

export function getHandleCenterDotOpacity(isDragging: boolean): number {
  return isDragging ? HANDLE_DRAG_CENTER_DOT_OPACITY : HANDLE_CENTER_DOT_OPACITY;
}

export type FixtureDraggingHandle =
  | { kind: 'lot'; index: number }
  | { kind: 'obstacle'; obstacleId: string; index: number }
  | null;

export type BedDraggingHandle =
  | { kind: 'bed-vertex'; index: number }
  | { kind: 'cutout-vertex'; cutoutIndex: number; vertexIndex: number }
  | null;
