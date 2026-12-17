import { describe, expect, it, vi } from 'vitest';
import {
  computeSurveyRenderScale,
  getSurveyPdfPageCount,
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
  });

  it('clamps out-of-range page selection safely to [1, numPages]', async () => {
    const deps = createFakePdfDeps(2, 500, 500);
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

    const renderedHigh = await renderSurveyPdfPage(pdfBytes, 99, { deps });
    expect(renderedHigh.pageNumber).toBe(2);

    const renderedLow = await renderSurveyPdfPage(pdfBytes, 0, { deps });
    expect(renderedLow.pageNumber).toBe(1);
  });
});
