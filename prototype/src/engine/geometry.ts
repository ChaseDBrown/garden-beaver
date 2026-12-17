import { BedVertex, GardenBed, Point, UnitSystem } from '../types';

export const FT_TO_M = 0.3048;

export function formatLength(ft: number, units: UnitSystem, decimals = 1): string {
  if (units === 'metric') {
    return `${(ft * FT_TO_M).toFixed(decimals)} m`;
  }
  return `${ft.toFixed(decimals)} ft`;
}

export function formatArea(sqFt: number, units: UnitSystem): string {
  if (units === 'metric') {
    return `${(sqFt * FT_TO_M * FT_TO_M).toFixed(1)} m²`;
  }
  return `${Math.round(sqFt)} sq ft`;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Generates an SVG path string for a hybrid straight + smooth-curve closed polygon.
 * Smooth vertices get quadratic Bezier fillets using neighboring edge midpoints.
 */
export function bedToSvgPath(vertices: BedVertex[]): string {
  const n = vertices.length;
  if (n < 3) return '';

  const mid = (a: Point, b: Point): Point => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });

  const start = vertices[0].smooth ? mid(vertices[n - 1], vertices[0]) : vertices[0];
  const parts: string[] = [`M ${start.x.toFixed(2)} ${start.y.toFixed(2)}`];

  for (let i = 0; i < n; i++) {
    const curr = vertices[i];
    const next = vertices[(i + 1) % n];

    if (curr.smooth) {
      const m = mid(curr, next);
      parts.push(`Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${m.x.toFixed(2)} ${m.y.toFixed(2)}`);
      if (!next.smooth) {
        parts.push(`L ${next.x.toFixed(2)} ${next.y.toFixed(2)}`);
      }
    } else {
      if (next.smooth) {
        const m = mid(curr, next);
        parts.push(`L ${m.x.toFixed(2)} ${m.y.toFixed(2)}`);
      } else {
        parts.push(`L ${next.x.toFixed(2)} ${next.y.toFixed(2)}`);
      }
    }
  }

  parts.push('Z');
  return parts.join(' ');
}

export function polygonToSvgPath(points: Point[]): string {
  if (points.length < 2) return '';
  return (
    `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} ` +
    points
      .slice(1)
      .map((p) => `L ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      .join(' ') +
    ' Z'
  );
}

/**
 * Samples a bed's hybrid straight/smooth outline into dense linear segments
 * so point-in-polygon, distance, and area calculations match the rendered curve.
 */
export function sampleBedOutline(vertices: BedVertex[], curveSteps = 8): Point[] {
  const n = vertices.length;
  if (n < 3) return vertices.map((v) => ({ x: v.x, y: v.y }));

  const mid = (a: Point, b: Point): Point => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });

  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = vertices[(i - 1 + n) % n];
    const curr = vertices[i];
    const next = vertices[(i + 1) % n];

    if (curr.smooth) {
      const p0 = mid(prev, curr);
      const p2 = mid(curr, next);
      for (let s = 0; s < curveSteps; s++) {
        const t = s / curveSteps;
        const inv = 1 - t;
        out.push({
          x: inv * inv * p0.x + 2 * inv * t * curr.x + t * t * p2.x,
          y: inv * inv * p0.y + 2 * inv * t * curr.y + t * t * p2.y,
        });
      }
    } else {
      out.push({ x: curr.x, y: curr.y });
    }
  }
  return out;
}

export function pointInPolygon(pt: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInBed(pt: Point, bed: GardenBed): boolean {
  const outer = sampleBedOutline(bed.vertices);
  if (!pointInPolygon(pt, outer)) return false;
  for (const hole of bed.cutouts) {
    if (pointInPolygon(pt, hole)) return false;
  }
  return true;
}

export function polygonArea(poly: Point[]): number {
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    sum += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  }
  return Math.abs(sum) / 2;
}

export function bedAreaSqFt(bed: GardenBed): number {
  const outer = polygonArea(sampleBedOutline(bed.vertices));
  const holes = bed.cutouts.reduce((acc, h) => acc + polygonArea(h), 0);
  return Math.max(0, outer - holes);
}

export interface MulchEstimate {
  cuFt: number;
  cuYd: number;
  cuM: number;
  bags2CuFt: number;
}

export function estimateMulch(areaSqFt: number, depthInches = 3): MulchEstimate {
  const cuFt = Math.max(0, areaSqFt) * (depthInches / 12);
  return {
    cuFt,
    cuYd: cuFt / 27,
    cuM: cuFt * 0.0283168,
    bags2CuFt: areaSqFt > 0 ? Math.max(1, Math.ceil(cuFt / 2)) : 0,
  };
}

export function formatMulchBulk(est: MulchEstimate, units: UnitSystem): string {
  if (units === 'metric') {
    return `${est.cuM.toFixed(2)} m³`;
  }
  return `${est.cuYd.toFixed(2)} cu yd`;
}

export function polygonCentroid(poly: Point[]): Point {
  if (poly.length === 0) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distancePointToPolygonEdges(p: Point, poly: Point[]): number {
  let minD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const d = distanceToSegment(p, a, b);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Signed distance to a closed polygon: negative if inside, positive if outside.
 */
export function signedDistanceToPolygon(p: Point, poly: Point[]): number {
  const d = distancePointToPolygonEdges(p, poly);
  return pointInPolygon(p, poly) ? -d : d;
}

/**
 * Ray-segment intersection in 2D.
 * Ray: origin + t * dir (t >= 0). Segment: a + u * (b - a) (0 <= u <= 1).
 * Returns smallest t >= 0 or null.
 */
export function raySegmentIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number | null {
  const sx = bx - ax;
  const sy = by - ay;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qpx = ax - ox;
  const qpy = ay - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;
  if (t >= 0 && u >= 0 && u <= 1) return t;
  return null;
}

export function rayPolygonMaxDistance(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  poly: Point[],
): number | null {
  let minT = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const t = raySegmentIntersect(ox, oy, dx, dy, a.x, a.y, b.x, b.y);
    if (t !== null && t < minT) {
      minT = t;
    }
  }
  return minT < Infinity ? minT : null;
}
