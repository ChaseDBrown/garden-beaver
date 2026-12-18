import { pointInPolygon, polygonArea, polygonCentroid } from '../engine/geometry';
import type { Point } from '../types/domain';
import type { CadSegmentPx } from '../services/surveyPdf';

export interface ClosedCadLoop {
  lineWidthPt: number;
  pointsPx: Point[];
  areaPx2: number;
}

export interface ExtractClosedLoopsOptions {
  minLineWidthPt?: number;
  maxLineWidthPt?: number;
  endpointTolPx?: number;
  minAreaPx2?: number;
  maxBucketSegments?: number;
}

/**
 * Extracts clean closed polygon loops from dedicated medium-weight CAD linework layers
 * (such as building footprints drawn at 0.50–0.70 pt).
 */
export function extractClosedCadLoopsByLineWidth(
  segments: readonly CadSegmentPx[],
  options: ExtractClosedLoopsOptions = {},
): ClosedCadLoop[] {
  const minLineWidthPt = options.minLineWidthPt ?? 0.45;
  const maxLineWidthPt = options.maxLineWidthPt ?? 0.85;
  const endpointTolPx = options.endpointTolPx ?? 1.2;
  const minAreaPx2 = options.minAreaPx2 ?? 400;
  const maxBucketSegments = options.maxBucketSegments ?? 400;

  const buckets = new Map<string, CadSegmentPx[]>();
  for (const seg of segments) {
    if (seg.lineWidthPt < minLineWidthPt || seg.lineWidthPt > maxLineWidthPt) continue;
    const key = seg.lineWidthPt.toFixed(2);
    const list = buckets.get(key);
    if (list) {
      list.push(seg);
    } else {
      buckets.set(key, [seg]);
    }
  }

  const loops: ClosedCadLoop[] = [];

  for (const [lwKey, bucket] of buckets.entries()) {
    if (bucket.length < 3 || bucket.length > maxBucketSegments) continue;

    const vertices: Array<{ sumX: number; sumY: number; count: number; x: number; y: number }> = [];
    const getOrCreateVertex = (px: number, py: number): number => {
      let bestIdx = -1;
      let bestDist = endpointTolPx;
      for (let i = 0; i < vertices.length; i++) {
        const v = vertices[i]!;
        const d = Math.hypot(px - v.x, py - v.y);
        if (d <= bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const v = vertices[bestIdx]!;
        v.sumX += px;
        v.sumY += py;
        v.count += 1;
        v.x = v.sumX / v.count;
        v.y = v.sumY / v.count;
        return bestIdx;
      }
      vertices.push({ sumX: px, sumY: py, count: 1, x: px, y: py });
      return vertices.length - 1;
    };

    const rawEdges: Array<[number, number]> = [];
    for (const seg of bucket) {
      const u = getOrCreateVertex(seg.x1, seg.y1);
      const v = getOrCreateVertex(seg.x2, seg.y2);
      if (u !== v) {
        rawEdges.push([u, v]);
      }
    }

    const adj: number[][] = Array.from({ length: vertices.length }, () => []);
    for (const [u, v] of rawEdges) {
      if (!adj[u]!.includes(v)) adj[u]!.push(v);
      if (!adj[v]!.includes(u)) adj[v]!.push(u);
    }

    const visited = new Uint8Array(vertices.length);
    for (let start = 0; start < vertices.length; start++) {
      if (visited[start]) continue;
      const comp: number[] = [];
      const queue = [start];
      visited[start] = 1;
      let allDegreeTwo = true;

      while (queue.length > 0) {
        const u = queue.pop()!;
        comp.push(u);
        const neighbors = adj[u]!;
        if (neighbors.length !== 2) {
          allDegreeTwo = false;
        }
        for (const v of neighbors) {
          if (!visited[v]) {
            visited[v] = 1;
            queue.push(v);
          }
        }
      }

      if (!allDegreeTwo || comp.length < 4) continue;

      const pointsPx: Point[] = [];
      let prev = -1;
      let curr = comp[0]!;
      for (let step = 0; step < comp.length; step++) {
        const v = vertices[curr]!;
        pointsPx.push({ x: v.x, y: v.y });
        const neighbors = adj[curr]!;
        const next = neighbors[0] === prev ? neighbors[1]! : neighbors[0]!;
        prev = curr;
        curr = next;
        if (curr === comp[0] && step < comp.length - 1) {
          break;
        }
      }

      if (pointsPx.length !== comp.length) continue;
      const areaPx2 = polygonArea(pointsPx);
      if (areaPx2 >= minAreaPx2) {
        loops.push({
          lineWidthPt: Number(lwKey),
          pointsPx,
          areaPx2,
        });
      }
    }
  }

  return loops.sort((a, b) => b.areaPx2 - a.areaPx2);
}

/**
 * Matches an extracted building polygon (in cropped image pixels) to a clean closed
 * single-weight CAD vector loop when centroid containment, area, and bounding box align.
 */
export function matchPolygonToClosedCadLoop(
  pointsPx: readonly Point[],
  closedLoops: readonly ClosedCadLoop[],
  renderScale: number,
): ClosedCadLoop | null {
  if (pointsPx.length < 3 || closedLoops.length === 0) return null;
  const polyArea = polygonArea(pointsPx);
  if (polyArea <= 0) return null;

  const safeScale = Math.max(0.25, renderScale);
  const bboxTol = Math.max(12, 8 * safeScale);

  const pXs = pointsPx.map((p) => p.x);
  const pYs = pointsPx.map((p) => p.y);
  const pMinX = Math.min(...pXs);
  const pMaxX = Math.max(...pXs);
  const pMinY = Math.min(...pYs);
  const pMaxY = Math.max(...pYs);
  const polyCentroid = polygonCentroid(pointsPx);

  let bestLoop: ClosedCadLoop | null = null;
  let bestAreaDiff = Infinity;

  for (const loop of closedLoops) {
    if (loop.pointsPx.length < 3) continue;
    const areaDiff = Math.abs(loop.areaPx2 - polyArea) / Math.max(loop.areaPx2, polyArea, 1);
    if (areaDiff > 0.18) continue;

    const loopCentroid = polygonCentroid(loop.pointsPx);
    const centroidAligned =
      pointInPolygon(loopCentroid, pointsPx) || pointInPolygon(polyCentroid, loop.pointsPx);
    if (!centroidAligned) continue;

    const lXs = loop.pointsPx.map((p) => p.x);
    const lYs = loop.pointsPx.map((p) => p.y);
    const lMinX = Math.min(...lXs);
    const lMaxX = Math.max(...lXs);
    const lMinY = Math.min(...lYs);
    const lMaxY = Math.max(...lYs);

    if (
      Math.abs(lMinX - pMinX) <= bboxTol &&
      Math.abs(lMaxX - pMaxX) <= bboxTol &&
      Math.abs(lMinY - pMinY) <= bboxTol &&
      Math.abs(lMaxY - pMaxY) <= bboxTol &&
      areaDiff < bestAreaDiff
    ) {
      bestAreaDiff = areaDiff;
      bestLoop = loop;
    }
  }

  return bestLoop;
}
