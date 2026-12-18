import { OPS } from 'pdfjs-dist';
import { describe, expect, it, vi } from 'vitest';
import {
  computeSurveyRenderScale,
  extractSurveyPdfSegments,
  filterDimensionArrowSegments,
  getSurveyPdfPageCount,
  getSurveyPdfPageDimensions,
  isPdfFile,
  isSupportedSurveyFile,
  renderSurveyPdfPage,
  type PdfServiceDeps,
} from './surveyPdf';

function createFakePdfDeps(numPages: number, baseW = 800, baseH = 1000): PdfServiceDeps {
  return {
    loadPdfDocument: vi.fn(async () => ({
      numPages,
      getPage: vi.fn(async () => ({
        getViewport: ({ scale }: { scale: number }) => ({
          width: baseW * scale,
          height: baseH * scale,
        }),
        render: vi.fn(() => ({
          promise: Promise.resolve(),
        })),
      })),
      destroy: vi.fn(async () => {}),
    })),
    createCanvas: (width: number, height: number) => {
      const ctx = {} as CanvasRenderingContext2D;
      return {
        width,
        height,
        getContext: () => ctx,
        toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
          cb(new Blob(['fake-png-bytes'], { type: type ?? 'image/png' }));
        },
      };
    },
  };
}

describe('Property Survey PDF & raster upload service', () => {
  it('identifies supported Property Survey file types (PNG, JPG, WebP, PDF)', () => {
    expect(isPdfFile({ name: 'plat.PDF', type: '' })).toBe(true);
    expect(isPdfFile({ name: 'plat.bin', type: 'application/pdf' })).toBe(true);
    expect(isPdfFile({ name: 'survey.png', type: 'image/png' })).toBe(false);

    expect(isSupportedSurveyFile({ name: 'lot.png', type: 'image/png' })).toBe(true);
    expect(isSupportedSurveyFile({ name: 'lot.jpg', type: 'image/jpeg' })).toBe(true);
    expect(isSupportedSurveyFile({ name: 'lot.webp', type: 'image/webp' })).toBe(true);
    expect(isSupportedSurveyFile({ name: 'lot.pdf', type: 'application/pdf' })).toBe(true);
    expect(isSupportedSurveyFile({ name: 'lot.txt', type: 'text/plain' })).toBe(false);
  });

  it('computes a clamped high-resolution render scale within safe canvas dimensions', () => {
    // Standard US Letter 612x792 pt -> scale ~ 3.0 to hit crisp plat detail
    expect(computeSurveyRenderScale(612, 792, 2400)).toBeCloseTo(3.0, 1);
    // Huge architectural D-sheet 2592x1728 pt -> scaled down to fit targetMaxDimensionPx
    expect(computeSurveyRenderScale(2592, 1728, 2600)).toBeCloseTo(1.0, 1);
  });

  it('detects PDF page count and renders a selected page to a binary PNG Blob', async () => {
    const deps = createFakePdfDeps(3, 600, 800);
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

    const count = await getSurveyPdfPageCount(pdfBytes, deps);
    expect(count).toBe(3);

    const rendered = await renderSurveyPdfPage(pdfBytes, 2, { deps });
    expect(rendered.pageCount).toBe(3);
    expect(rendered.pageNumber).toBe(2);
    expect(rendered.mimeType).toBe('image/png');
    expect(rendered.blob).toBeInstanceOf(Blob);
    expect(rendered.widthPx).toBeGreaterThanOrEqual(1800);
    expect(rendered.heightPx).toBeGreaterThanOrEqual(2400);
    expect(rendered.renderScale).toBe(3);

    const dims = await getSurveyPdfPageDimensions(pdfBytes, 2, deps);
    expect(dims).toEqual({ widthPt: 600, heightPt: 800 });
  });

  it('clamps out-of-range page selection safely to [1, numPages]', async () => {
    const deps = createFakePdfDeps(2, 500, 500);
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

    const renderedHigh = await renderSurveyPdfPage(pdfBytes, 99, { deps });
    expect(renderedHigh.pageNumber).toBe(2);

    const renderedLow = await renderSurveyPdfPage(pdfBytes, 0, { deps });
    expect(renderedLow.pageNumber).toBe(1);
  });

  it('filters out thin dimension-line segments with V-shaped arrowheads while preserving plain wall lines', () => {
    const filtered = filterDimensionArrowSegments(
      [
        // Horizontal 50.1' dimension line (60 px long, 0.36 pt thin) with V arrowheads at left end (10, 50)
        { x1: 10, y1: 50, x2: 70, y2: 50, lineWidthPt: 0.36 },
        { x1: 10, y1: 50, x2: 16, y2: 48, lineWidthPt: 0.36 },
        { x1: 10, y1: 50, x2: 16, y2: 52, lineWidthPt: 0.36 },
        // Plain house wall segment (50 px long, no arrowheads)
        { x1: 10, y1: 100, x2: 60, y2: 100, lineWidthPt: 0.96 },
      ],
      1,
    );

    expect(filtered).toEqual([
      { x1: 10, y1: 100, x2: 60, y2: 100, lineWidthPt: 0.96 },
    ]);
  });

  it('strips base-attached hollow triangular arrowheads and drops thin split dimension layers wholesale', () => {
    const filtered = filterDimensionArrowSegments(
      [
        // Two 0.38pt split dimension shafts whose bases meet hollow triangular arrowheads
        { x1: 50, y1: 100, x2: 50, y2: 200, lineWidthPt: 0.38 },
        { x1: 49, y1: 100, x2: 50, y2: 94, lineWidthPt: 0.38 },
        { x1: 51, y1: 100, x2: 50, y2: 94, lineWidthPt: 0.38 },
        { x1: 51, y1: 100, x2: 49, y2: 100, lineWidthPt: 0.38 },
        { x1: 50, y1: 240, x2: 50, y2: 340, lineWidthPt: 0.38 },
        { x1: 49, y1: 340, x2: 50, y2: 346, lineWidthPt: 0.38 },
        { x1: 51, y1: 340, x2: 50, y2: 346, lineWidthPt: 0.38 },
        // Detached short 0.38pt glyph stroke on the same dimension layer should also be dropped
        { x1: 48, y1: 215, x2: 52, y2: 220, lineWidthPt: 0.38 },
        // 0.24pt driveway edge must be preserved
        { x1: 10, y1: 10, x2: 10, y2: 300, lineWidthPt: 0.24 },
      ],
      1,
    );

    expect(filtered).toEqual([
      { x1: 10, y1: 10, x2: 10, y2: 300, lineWidthPt: 0.24 },
    ]);
  });

  it('pre-filters extractSurveyPdfSegments by cropBoxPx before capping and extracts one side of thin eoFill ribbons', async () => {
    const ops: number[] = [];
    const args: unknown[] = [];

    // 5500 far-outside segments well before the lot box (would overflow the old 5000 cap)
    ops.push(OPS.setLineWidth, OPS.constructPath);
    args.push([0.6], [
      OPS.stroke,
      [new Float32Array(Array.from({ length: 5500 }, (_, i) => [0, 10, 10 + (i % 50), 1, 40, 10 + (i % 50)]).flat())],
    ]);

    // In-crop house stroke (50,50)->(150,50)
    ops.push(OPS.setLineWidth, OPS.constructPath);
    args.push([0.6], [OPS.stroke, [new Float32Array([0, 50, 50, 1, 150, 50])]]);

    // In-crop thin eoFill ribbon arc (100x2px closed loop -> emit only one side)
    ops.push(OPS.constructPath);
    args.push([
      OPS.eoFill,
      [new Float32Array([0, 60, 120, 1, 120, 120, 1, 120, 121.5, 1, 60, 121.5, 4])],
    ]);

    const deps: PdfServiceDeps = {
      loadPdfDocument: vi.fn(async () => ({
        numPages: 1,
        getPage: vi.fn(async () => ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 800 * scale,
            height: 1000 * scale,
            transform: [scale, 0, 0, scale, 0, 0],
          }),
          render: vi.fn(() => ({ promise: Promise.resolve() })),
          getOperatorList: async () => ({ fnArray: ops, argsArray: args }),
        })),
        destroy: vi.fn(async () => {}),
      })),
      createCanvas: (width: number, height: number) => ({
        width,
        height,
        getContext: () => ({}) as CanvasRenderingContext2D,
        toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['ok'])),
      }),
    };

    const segs = await extractSurveyPdfSegments(new Uint8Array([1, 2, 3]), 1, 2, {
      cropBoxPx: { x: 80, y: 80, width: 300, height: 300 },
      includeThinFills: true,
      deps,
    });

    // Scaled by renderScale = 2
    expect(segs).toContainEqual({ x1: 100, y1: 100, x2: 300, y2: 100, lineWidthPt: 0.6 });
    const arcSegs = segs.filter((s) => Math.abs(s.y1 - 240) < 5 && s.x1 >= 100);
    // Only one long side of the thin ribbon (120->240 px) is emitted, not both parallel sides
    expect(arcSegs).toHaveLength(1);
  });
});
