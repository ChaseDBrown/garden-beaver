import { describe, expect, it } from 'vitest';
import type { GardenBed } from '../types/domain';
import {
  bedAreaSqFt,
  bedToSvgPath,
  computeSiteBounds,
  distance,
  estimateMulch,
  pointInBed,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
  polygonHorizontalSpanAtY,
  polygonLabelAnchor,
  rayPolygonMinDistance,
  raySegmentIntersect,
  sampleBedOutline,
  signedDistanceToPolygon,
  snapPoint,
  snapValue,
} from './geometry';

describe('geometry engine', () => {
  it('snaps coordinates to calibrated grid increments when enabled', () => {
    expect(snapValue(12.37, 1)).toBe(12);
    expect(snapValue(12.62, 1)).toBe(13);
    expect(snapValue(12.37, 0.5)).toBe(12.5);
    expect(snapPoint({ x: 4.3, y: 9.8 }, true, 1)).toEqual({ x: 4, y: 10 });
    expect(snapPoint({ x: 4.3, y: 9.8 }, false, 1)).toEqual({ x: 4.3, y: 9.8 });
  });

  it('computes Euclidean distance, polygon area, and centroid', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    const rect = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 6 },
      { x: 0, y: 6 },
    ];
    expect(polygonArea(rect)).toBe(60);
    expect(polygonCentroid(rect)).toEqual({ x: 5, y: 3 });
  });

  it('checks point-in-polygon and signed distance correctly', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true);
    expect(pointInPolygon({ x: 12, y: 5 }, square)).toBe(false);
    expect(signedDistanceToPolygon({ x: 2, y: 5 }, square)).toBeCloseTo(-2, 5);
    expect(signedDistanceToPolygon({ x: 13, y: 5 }, square)).toBeCloseTo(3, 5);
  });

  it('handles Garden Bed outlines, cutouts, containment, area, and mulch estimates', () => {
    const bed: GardenBed = {
      id: 'bed-1',
      name: 'Test Bed',
      vertices: [
        { x: 0, y: 0, smooth: false },
        { x: 10, y: 0, smooth: false },
        { x: 10, y: 10, smooth: false },
        { x: 0, y: 10, smooth: false },
      ],
      cutouts: [
        [
          { x: 4, y: 4 },
          { x: 6, y: 4 },
          { x: 6, y: 6 },
          { x: 4, y: 6 },
        ],
      ],
      mulchType: 'Shredded Hardwood Bark',
      mulchDepthInches: 3,
      defaultSpacingMode: 'Natural Touch',
    };

    expect(bedAreaSqFt(bed)).toBe(96);
    expect(pointInBed({ x: 2, y: 2 }, bed)).toBe(true);
    expect(pointInBed({ x: 5, y: 5 }, bed)).toBe(false);
    expect(pointInBed({ x: 12, y: 5 }, bed)).toBe(false);

    const path = bedToSvgPath(bed.vertices, bed.cutouts);
    expect(path).toContain('M 0 0');
    expect(path).toContain('M 4 4');

    const mulch = estimateMulch(96, 3);
    expect(mulch.cuFt).toBe(24);
    expect(mulch.bags2CuFt).toBe(12);
    expect(mulch.cuYd).toBeCloseTo(24 / 27, 5);
  });

  it('samples smooth Bezier vertices into a closed outline inside the corner bounds', () => {
    const smoothSquare = [
      { x: 0, y: 0, smooth: true },
      { x: 10, y: 0, smooth: true },
      { x: 10, y: 10, smooth: true },
      { x: 0, y: 10, smooth: true },
    ];
    const sampled = sampleBedOutline(smoothSquare, 12);
    expect(sampled.length).toBeGreaterThan(24);
    const area = polygonArea(sampled);
    // Four quadratic fillets each trim 25/6 sq ft from a 100 sq ft square -> 83.33 sq ft
    expect(area).toBeCloseTo(100 - (4 * 25) / 6, 0);
  });

  it('keeps sharp corners intact when mixed with smooth vertices in SVG path and outline sampling', () => {
    const mixedBed: GardenBed = {
      id: 'bed-mixed',
      name: 'Mixed Corner Bed',
      vertices: [
        { x: 0, y: 0, smooth: false },
        { x: 10, y: 0, smooth: true },
        { x: 10, y: 10, smooth: false },
        { x: 0, y: 10, smooth: false },
      ],
      cutouts: [
        [
          { x: 2, y: 2 },
          { x: 4, y: 2 },
          { x: 4, y: 4 },
          { x: 2, y: 4 },
        ],
        [
          { x: 6, y: 6 },
          { x: 8, y: 6 },
          { x: 8, y: 8 },
          { x: 6, y: 8 },
        ],
      ],
      mulchType: 'Pine Bark',
      mulchDepthInches: 2.5,
      defaultSpacingMode: 'Strict',
    };

    const svgPath = bedToSvgPath(mixedBed.vertices, mixedBed.cutouts);
    expect(svgPath).toContain('M 0 0');
    expect(svgPath).toContain('L 5 0');
    expect(svgPath).toContain('Q 10 0 10 5');
    expect(svgPath).toContain('L 10 10');
    expect(svgPath).toContain('L 0 10');
    expect(svgPath).toContain('M 2 2');
    expect(svgPath).toContain('M 6 6');

    const outline = sampleBedOutline(mixedBed.vertices, 12);
    expect(outline).toContainEqual({ x: 10, y: 10 });
    expect(outline).toContainEqual({ x: 0, y: 10 });
    expect(outline).toContainEqual({ x: 0, y: 0 });

    // Point (9.5, 0.5) is clipped outside the rounded (10,0) fillet; (7, 3) is inside
    expect(pointInBed({ x: 9.5, y: 0.5 }, mixedBed)).toBe(false);
    expect(pointInBed({ x: 7, y: 3 }, mixedBed)).toBe(true);
    // Point near sharp corner (9.5, 9.5) stays inside because (10,10) is sharp
    expect(pointInBed({ x: 9.5, y: 9.5 }, mixedBed)).toBe(true);
    // Points inside either cutout are excluded
    expect(pointInBed({ x: 3, y: 3 }, mixedBed)).toBe(false);
    expect(pointInBed({ x: 7, y: 7 }, mixedBed)).toBe(false);

    // Outer area = 100 - 25/6 = 95.833..., minus two 4 sq ft cutouts = 87.833...
    expect(bedAreaSqFt(mixedBed)).toBeCloseTo(100 - 25 / 6 - 8, 0);
  });

  it('computes signed distance accurately for concave polygons and boundary points', () => {
    const lShape = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 4 },
      { x: 4, y: 4 },
      { x: 4, y: 10 },
      { x: 0, y: 10 },
    ];
    // Inside bottom arm (2, 8) -> distance 2 to x=0, x=4, or y=10
    expect(signedDistanceToPolygon({ x: 2, y: 8 }, lShape)).toBeCloseTo(-2, 5);
    // Inside concave notch (6, 6) -> outside polygon, nearest edges are x=4 and y=4 (distance 2)
    expect(signedDistanceToPolygon({ x: 6, y: 6 }, lShape)).toBeCloseTo(2, 5);
    // Directly on boundary edge
    expect(signedDistanceToPolygon({ x: 5, y: 0 }, lShape)).toBeCloseTo(0, 5);
  });

  it('computes mulch volumes and 2 cu ft bag counts across configurable depths and edge cases', () => {
    expect(estimateMulch(0, 3)).toEqual({ cuFt: 0, cuYd: 0, cuM: 0, bags2CuFt: 0 });
    expect(estimateMulch(100, 0)).toEqual({ cuFt: 0, cuYd: 0, cuM: 0, bags2CuFt: 0 });

    const halfInch = estimateMulch(24, 0.5);
    expect(halfInch.cuFt).toBeCloseTo(1, 6);
    expect(halfInch.bags2CuFt).toBe(1);

    const deep = estimateMulch(108, 8);
    expect(deep.cuFt).toBeCloseTo(72, 6);
    expect(deep.cuYd).toBeCloseTo(72 / 27, 6);
    expect(deep.cuM).toBeCloseTo(72 * 0.3048 ** 3, 5);
    expect(deep.bags2CuFt).toBe(36);
  });

  it('computes ray-segment and ray-polygon intersections and site bounds', () => {
    const hit = raySegmentIntersect(
      { x: 0, y: 5 },
      { x: 1, y: 0 },
      { x: 7, y: 0 },
      { x: 7, y: 10 },
    );
    expect(hit).toBeCloseTo(7, 5);

    const box = [
      { x: 10, y: 2 },
      { x: 14, y: 2 },
      { x: 14, y: 8 },
      { x: 10, y: 8 },
    ];
    expect(rayPolygonMinDistance({ x: 0, y: 5 }, { x: 1, y: 0 }, box)).toBeCloseTo(10, 5);

    const bounds = computeSiteBounds(80, 110, [
      { x: 4, y: 4 },
      { x: 76, y: 4 },
      { x: 76, y: 106 },
      { x: 4, y: 106 },
    ]);
    expect(bounds).toEqual({
      minX: 0,
      minY: 0,
      maxX: 80,
      maxY: 110,
      width: 80,
      height: 110,
    });
  });

  it('keeps polygonLabelAnchor at centroid for convex polygons and snaps inside concave polygons', () => {
    const rect = [
      { x: 10, y: 10 },
      { x: 30, y: 10 },
      { x: 30, y: 20 },
      { x: 10, y: 20 },
    ];
    expect(polygonLabelAnchor(rect)).toEqual(polygonCentroid(rect));

    // Thin L-shape whose vertex centroid (10, 10) lies outside in the concave notch
    const lShape = [
      { x: 0, y: 0 },
      { x: 24, y: 0 },
      { x: 24, y: 6 },
      { x: 6, y: 6 },
      { x: 6, y: 24 },
      { x: 0, y: 24 },
    ];
    expect(pointInPolygon(polygonCentroid(lShape), lShape)).toBe(false);
    const anchor = polygonLabelAnchor(lShape);
    expect(pointInPolygon(anchor, lShape)).toBe(true);
  });

  it('computes polygonHorizontalSpanAtY for target interior points and misses', () => {
    const lShape = [
      { x: 0, y: 0 },
      { x: 24, y: 0 },
      { x: 24, y: 8 },
      { x: 10, y: 8 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ];
    expect(polygonHorizontalSpanAtY(lShape, 4, 15)).toBeCloseTo(24, 5);
    expect(polygonHorizontalSpanAtY(lShape, 14, 5)).toBeCloseTo(10, 5);
    expect(polygonHorizontalSpanAtY(lShape, 25, 5)).toBeNull();
  });
});
