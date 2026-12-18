import { describe, expect, it } from 'vitest';
import {
  extractClosedCadLoopsByLineWidth,
  matchPolygonToClosedCadLoop,
} from './cadRegions';
import type { CadSegmentPx } from '../services/surveyPdf';

describe('PDF CAD vector closed-loop extraction', () => {
  it('extracts closed single-weight house loops and ignores thinner hardscape linework', () => {
    const houseSegments: CadSegmentPx[] = [
      { x1: 200, y1: 300, x2: 400, y2: 300, lineWidthPt: 0.6 },
      { x1: 400, y1: 300, x2: 400, y2: 380, lineWidthPt: 0.6 },
      { x1: 400, y1: 380, x2: 340, y2: 380, lineWidthPt: 0.6 },
      { x1: 340, y1: 380, x2: 340, y2: 440, lineWidthPt: 0.6 },
      { x1: 340, y1: 440, x2: 200, y2: 440, lineWidthPt: 0.6 },
      { x1: 200, y1: 440, x2: 200, y2: 300, lineWidthPt: 0.6 },
      // Thin driveway segment (0.24 pt) should be excluded
      { x1: 100, y1: 100, x2: 100, y2: 500, lineWidthPt: 0.24 },
      { x1: 100, y1: 500, x2: 180, y2: 500, lineWidthPt: 0.24 },
      { x1: 180, y1: 500, x2: 180, y2: 100, lineWidthPt: 0.24 },
      { x1: 180, y1: 100, x2: 100, y2: 100, lineWidthPt: 0.24 },
    ];

    const loops = extractClosedCadLoopsByLineWidth(houseSegments);
    expect(loops).toHaveLength(1);
    expect(loops[0]!.lineWidthPt).toBe(0.6);
    expect(loops[0]!.pointsPx).toHaveLength(6);
    expect(loops[0]!.areaPx2).toBeCloseTo(24400, 0);
  });

  it('matches an aligned house polygon to its closed CAD loop and rejects misaligned or unrelated loops', () => {
    const segments: CadSegmentPx[] = [
      { x1: 180, y1: 350, x2: 420, y2: 350, lineWidthPt: 0.6 },
      { x1: 420, y1: 350, x2: 420, y2: 550, lineWidthPt: 0.6 },
      { x1: 420, y1: 550, x2: 180, y2: 550, lineWidthPt: 0.6 },
      { x1: 180, y1: 550, x2: 180, y2: 350, lineWidthPt: 0.6 },
    ];
    const loops = extractClosedCadLoopsByLineWidth(segments);
    expect(loops).toHaveLength(1);

    // Slightly jittered house polygon within bbox/area tolerance matches exact closed loop
    const matched = matchPolygonToClosedCadLoop(
      [
        { x: 184, y: 352 },
        { x: 417, y: 352 },
        { x: 417, y: 547 },
        { x: 184, y: 547 },
      ],
      loops,
      3,
    );
    expect(matched).not.toBeNull();
    expect(matched!.areaPx2).toBeCloseTo(48000, 0);

    // Unrelated box far away or much smaller does not match
    const unmatched = matchPolygonToClosedCadLoop(
      [
        { x: 50, y: 50 },
        { x: 120, y: 50 },
        { x: 120, y: 120 },
        { x: 50, y: 120 },
      ],
      loops,
      3,
    );
    expect(unmatched).toBeNull();
  });
});
