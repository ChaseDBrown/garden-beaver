import type { Point } from '../types/domain';
import type { SiteBounds } from './geometry';

export const MIN_ZOOM = 0.65;
export const MAX_ZOOM = 4.0;
export const DEFAULT_VIEW_PADDING_FT = 10;

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

export function computeFitViewBox(
  bounds: SiteBounds,
  containerWidth: number,
  containerHeight: number,
  paddingFt = DEFAULT_VIEW_PADDING_FT,
  leftInsetPx = 0,
): ViewBox {
  const paddedW = Math.max(20, bounds.width + paddingFt * 2);
  const paddedH = Math.max(20, bounds.height + paddingFt * 2);
  const centerX = bounds.minX + bounds.width / 2;
  const centerY = bounds.minY + bounds.height / 2;

  if (containerWidth <= 0 || containerHeight <= 0) {
    return {
      x: centerX - paddedW / 2,
      y: centerY - paddedH / 2,
      width: paddedW,
      height: paddedH,
    };
  }

  const effectiveInset =
    containerWidth > leftInsetPx + 240 ? Math.max(0, leftInsetPx) : 0;
  const availableWidth = containerWidth - effectiveInset;
  const containerAspect = availableWidth / containerHeight;
  const boundsAspect = paddedW / paddedH;

  let width = paddedW;
  let height = paddedH;
  if (containerAspect > boundsAspect) {
    width = paddedH * containerAspect;
  } else {
    height = paddedW / containerAspect;
  }

  const fullWidth = width * (containerWidth / availableWidth);
  const centerFracX = (effectiveInset + availableWidth / 2) / containerWidth;

  return {
    x: centerX - centerFracX * fullWidth,
    y: centerY - height / 2,
    width: fullWidth,
    height,
  };
}

export function computeZoomAtCursor(
  currentView: ViewBox,
  baseWidth: number,
  baseHeight: number,
  targetZoom: number,
  cursorFracX: number,
  cursorFracY: number,
): { viewBox: ViewBox; zoom: number } {
  const zoom = clampZoom(targetZoom);
  const newWidth = baseWidth / zoom;
  const newHeight = baseHeight / zoom;
  const anchorWorldX = currentView.x + cursorFracX * currentView.width;
  const anchorWorldY = currentView.y + cursorFracY * currentView.height;

  return {
    zoom,
    viewBox: {
      x: anchorWorldX - cursorFracX * newWidth,
      y: anchorWorldY - cursorFracY * newHeight,
      width: newWidth,
      height: newHeight,
    },
  };
}

export function panViewBox(
  currentView: ViewBox,
  deltaPxX: number,
  deltaPxY: number,
  containerWidth: number,
  containerHeight: number,
): ViewBox {
  if (containerWidth <= 0 || containerHeight <= 0) return currentView;
  const worldDx = (deltaPxX / containerWidth) * currentView.width;
  const worldDy = (deltaPxY / containerHeight) * currentView.height;
  return {
    ...currentView,
    x: currentView.x - worldDx,
    y: currentView.y - worldDy,
  };
}

export function clientToWorld(
  clientX: number,
  clientY: number,
  rect: ViewportRect,
  viewBox: ViewBox,
): Point {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: viewBox.x, y: viewBox.y };
  }
  const fracX = (clientX - rect.left) / rect.width;
  const fracY = (clientY - rect.top) / rect.height;
  return {
    x: viewBox.x + fracX * viewBox.width,
    y: viewBox.y + fracY * viewBox.height,
  };
}
