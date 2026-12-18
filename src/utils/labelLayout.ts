import {
  pointInPolygon,
  polygonHorizontalSpanAtY,
} from '../engine/geometry';
import { getReadableInkForFill } from '../theme/botanicalAtlas';
import type { Point } from '../types/domain';

function polygonBoundingWidth(points: readonly Point[]): number {
  if (points.length === 0) return 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
  }
  return Math.max(0, maxX - minX);
}

/**
 * Computes the available wrap width (ft) for an Obstacle label at `labelPos`.
 * Uses the interior horizontal polygon span at `labelPos.y` when inside,
 * falling back to bounding-box width when positioned outside.
 */
export function computeObstacleLabelMaxWidthFt(
  points: readonly Point[],
  labelPos: Point,
): number {
  let rawWidth: number | null = null;
  if (pointInPolygon(labelPos, points)) {
    rawWidth = polygonHorizontalSpanAtY(points, labelPos.y, labelPos.x);
  }
  if (rawWidth === null) {
    rawWidth = polygonBoundingWidth(points);
  }
  return Math.max(5, rawWidth - 1.6);
}

/** Computes the available wrap width (ft) for an Existing Feature label. */
export function computeFeatureLabelMaxWidthFt(canopyRadiusFt: number): number {
  return Math.max(8, canopyRadiusFt * 2 - 1.2);
}

/**
 * Wraps `text` on whole word boundaries to fit within `maxWidthFt` at `fontSizeFt`.
 * Single words exceeding the line budget stay intact on their own line.
 */
export function wrapLabelLines(
  text: string,
  maxWidthFt: number,
  fontSizeFt: number,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [''];

  const charWidth = Math.max(0.1, fontSizeFt * 0.56);
  const maxChars = Math.max(4, Math.floor(maxWidthFt / charWidth));
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

/** Estimates an SVG bounding box (world ft) around a wrapped or single-line label. */
export function estimateLabelBox(
  lines: readonly string[],
  fontSizeFt: number,
): { width: number; height: number; lineHeight: number } {
  const lineHeight = fontSizeFt * 1.18;
  const maxLen = lines.reduce((m, l) => Math.max(m, l.length), 1);
  return {
    width: maxLen * fontSizeFt * 0.56 + fontSizeFt * 0.9,
    height: lines.length * lineHeight + fontSizeFt * 0.6,
    lineHeight,
  };
}

/**
 * Resolves fill and halo colors for an Obstacle label, keeping adaptive contrast
 * when inside a custom-colored obstacle and standard backdrop ink when outside.
 */
export function resolveObstacleLabelColors(
  obstacleColor: string | undefined,
  isInsideObstacle: boolean,
  defaultFill: string,
  defaultHalo: string,
): { fill: string; halo: string } {
  if (obstacleColor && isInsideObstacle) {
    return {
      fill: getReadableInkForFill(obstacleColor),
      halo: obstacleColor,
    };
  }
  return { fill: defaultFill, halo: defaultHalo };
}
