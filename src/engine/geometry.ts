import type { BedVertex, GardenBed, Point } from '../types/domain';
import { CUFT_TO_CUM } from '../utils/units';

export interface SiteBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface MulchEstimate {
  cuFt: number;
  cuYd: number;
  cuM: number;
  bags2CuFt: number;
}

export function snapValue(value: number, stepFt = 1): number {
  if (stepFt <= 0) return value;
  return Math.round(value / stepFt) * stepFt;
}

export function snapPoint(pt: Point, enabled: boolean, stepFt = 1): Point {
  if (!enabled) return pt;
  return {
    x: snapValue(pt.x, stepFt),
    y: snapValue(pt.y, stepFt),
  };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function polygonArea(points: readonly Point[]): number {
  const n = points.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const curr = points[i];
    const next = points[(i + 1) % n];
    if (!curr || !next) continue;
    sum += curr.x * next.y - next.x * curr.y;
  }
  return Math.abs(sum) / 2;
}

export function polygonCentroid(points: readonly Point[]): Point {
  const n = points.length;
  if (n === 0) return { x: 0, y: 0 };
  let sumX = 0;
  let sumY = 0;
  for (const pt of points) {
    sumX += pt.x;
    sumY += pt.y;
  }
  return { x: sumX / n, y: sumY / n };
}

export function pointInPolygon(pt: Point, polygon: readonly Point[]): boolean {
  const n = polygon.length;
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (!pi || !pj) continue;
    const intersects =
      pi.y > pt.y !== pj.y > pt.y &&
      pt.x < ((pj.x - pi.x) * (pt.y - pi.y)) / (pj.y - pi.y || 1e-12) + pi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function distancePointToSegment(pt: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return distance(pt, a);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

export function distancePointToPolygonEdges(pt: Point, polygon: readonly Point[]): number {
  const n = polygon.length;
  if (n === 0) return Infinity;
  if (n === 1) return distance(pt, polygon[0]!);
  let minDist = Infinity;
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    if (!a || !b) continue;
    const d = distancePointToSegment(pt, a, b);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export function signedDistanceToPolygon(pt: Point, polygon: readonly Point[]): number {
  const edgeDist = distancePointToPolygonEdges(pt, polygon);
  return pointInPolygon(pt, polygon) ? -edgeDist : edgeDist;
}

export function sampleBedOutline(vertices: readonly BedVertex[], curveSteps = 8): Point[] {
  const n = vertices.length;
  if (n < 3) return vertices.map((v) => ({ x: v.x, y: v.y }));

  const sampled: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = vertices[(i - 1 + n) % n];
    const curr = vertices[i];
    const next = vertices[(i + 1) % n];
    if (!prev || !curr || !next) continue;

    if (!curr.smooth) {
      sampled.push({ x: curr.x, y: curr.y });
      continue;
    }

    const p0 = midpoint(prev, curr);
    const p2 = midpoint(curr, next);
    const endStep = next.smooth ? curveSteps - 1 : curveSteps;
    for (let s = 0; s <= endStep; s++) {
      const t = s / curveSteps;
      const inv = 1 - t;
      sampled.push({
        x: inv * inv * p0.x + 2 * inv * t * curr.x + t * t * p2.x,
        y: inv * inv * p0.y + 2 * inv * t * curr.y + t * t * p2.y,
      });
    }
  }
  return sampled;
}

export function bedToSvgPath(vertices: readonly BedVertex[], cutouts: readonly Point[][] = []): string {
  const n = vertices.length;
  if (n < 3) return '';

  const parts: string[] = [];
  const first = vertices[0]!;
  const last = vertices[n - 1]!;
  const startPt = first.smooth ? midpoint(last, first) : { x: first.x, y: first.y };
  parts.push(`M ${startPt.x} ${startPt.y}`);

  for (let i = 0; i < n; i++) {
    const curr = vertices[i]!;
    const next = vertices[(i + 1) % n]!;
    if (curr.smooth) {
      const endPt = midpoint(curr, next);
      parts.push(`Q ${curr.x} ${curr.y} ${endPt.x} ${endPt.y}`);
      if (!next.smooth) {
        parts.push(`L ${next.x} ${next.y}`);
      }
    } else {
      const nextPt = next.smooth ? midpoint(curr, next) : { x: next.x, y: next.y };
      parts.push(`L ${nextPt.x} ${nextPt.y}`);
    }
  }
  parts.push('Z');

  for (const cutout of cutouts) {
    if (cutout.length < 3) continue;
    const c0 = cutout[0]!;
    parts.push(`M ${c0.x} ${c0.y}`);
    for (let i = 1; i < cutout.length; i++) {
      const c = cutout[i]!;
      parts.push(`L ${c.x} ${c.y}`);
    }
    parts.push('Z');
  }

  return parts.join(' ');
}

export function pointInBed(pt: Point, bed: GardenBed): boolean {
  const outer = sampleBedOutline(bed.vertices);
  if (!pointInPolygon(pt, outer)) return false;
  for (const cutout of bed.cutouts) {
    if (pointInPolygon(pt, cutout)) return false;
  }
  return true;
}

export function bedAreaSqFt(bed: GardenBed): number {
  const outerArea = polygonArea(sampleBedOutline(bed.vertices));
  let cutoutArea = 0;
  for (const cutout of bed.cutouts) {
    cutoutArea += polygonArea(cutout);
  }
  return Math.max(0, outerArea - cutoutArea);
}

export function estimateMulch(areaSqFt: number, depthInches: number): MulchEstimate {
  if (areaSqFt <= 0 || depthInches <= 0) {
    return { cuFt: 0, cuYd: 0, cuM: 0, bags2CuFt: 0 };
  }
  const cuFt = areaSqFt * (depthInches / 12);
  return {
    cuFt,
    cuYd: cuFt / 27,
    cuM: cuFt * CUFT_TO_CUM,
    bags2CuFt: Math.max(1, Math.ceil(cuFt / 2)),
  };
}

export function raySegmentIntersect(origin: Point, dir: Point, a: Point, b: Point): number | null {
  const rx = dir.x;
  const ry = dir.y;
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-9) return null;

  const qpx = a.x - origin.x;
  const qpy = a.y - origin.y;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;

  if (t >= 0 && u >= 0 && u <= 1) {
    return t;
  }
  return null;
}

export function rayPolygonMinDistance(
  origin: Point,
  dir: Point,
  polygon: readonly Point[],
): number | null {
  const n = polygon.length;
  if (n < 2) return null;
  let minT: number | null = null;
  for (let i = 0; i < n; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % n]!;
    const t = raySegmentIntersect(origin, dir, a, b);
    if (t !== null && (minT === null || t < minT)) {
      minT = t;
    }
  }
  return minT;
}

export function computeSiteBounds(
  lotWidthFt: number,
  lotHeightFt: number,
  lotBoundary: readonly Point[],
): SiteBounds {
  let minX = 0;
  let minY = 0;
  let maxX = lotWidthFt;
  let maxY = lotHeightFt;

  for (const pt of lotBoundary) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/** Formats an array of 2D world points into an SVG polygon/polyline `points` attribute string. */
export function pointsToAttr(points: readonly Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}
