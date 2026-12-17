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
  rayPolygonMaxDistance,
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
    const sampled = sampleBedOutline(smoothSquare, 6);
    expect(sampled.length).toBeGreaterThan(16);
    const area = polygonArea(sampled);
    expect(area).toBeGreaterThan(75);
    expect(area).toBeLessThan(100);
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
    expect(rayPolygonMaxDistance({ x: 0, y: 5 }, { x: 1, y: 0 }, box)).toBeCloseTo(10, 5);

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
});
