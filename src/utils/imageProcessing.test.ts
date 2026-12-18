import { describe, expect, it, vi } from 'vitest';
import {
  estimateBase64Bytes,
  fitImagesToPayloadBudget,
  isUsableLotBoundingBox,
  normalizeImageOrientation,
} from './imageProcessing';

describe('imageProcessing orientation and payload budget helpers', () => {
  it('leaves images without rotation untouched (byte-identical)', async () => {
    const rawBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
    const res1 = await normalizeImageOrientation(rawBlob, 1);
    expect(res1.rotated).toBe(false);
    expect(res1.blob).toBe(rawBlob);

    const resMissing = await normalizeImageOrientation(rawBlob, undefined);
    expect(resMissing.rotated).toBe(false);
    expect(resMissing.blob).toBe(rawBlob);
  });

  it('keeps images untouched when already under the payload budget', async () => {
    const survey = new Blob([new Uint8Array(1000)], { type: 'image/png' });
    const photo = new Blob([new Uint8Array(500)], { type: 'image/jpeg' });
    const resizeImpl = vi.fn(async (blob: Blob) => blob);

    const result = await fitImagesToPayloadBudget({
      surveyBlob: survey,
      photoBlobs: [{ id: 'p1', blob: photo }],
      maxJsonBytes: 100_000,
      resizeImpl,
    });

    expect(resizeImpl).not.toHaveBeenCalled();
    expect(result.wasResized).toBe(false);
    expect(result.resizedCount).toBe(0);
    expect(result.exceedsHardLimit).toBe(false);
    expect(result.surveyBlob).toBe(survey);
    expect(result.photoBlobs[0]?.blob).toBe(photo);
  });

  it('shrinks Site Photos before touching the Property Survey and flags hard-limit overflow', async () => {
    const makeBlob = (bytes: number, type = 'image/jpeg') =>
      new Blob([new Uint8Array(bytes)], { type });

    const survey = makeBlob(10_000_000, 'image/png');
    const photo1 = makeBlob(8_000_000);
    const photo2 = makeBlob(8_000_000);

    // Total raw = 26 MB -> ~34.7 MB base64 JSON (> 22 MiB budget)
    // Shrinking photo1 alone drops raw to 19 MB (~25.3 MB base64, still > 22 MiB), so both Site Photos shrink
    // down to 1 MB each -> total raw 12 MB (~16 MB base64 <= 22 MiB), leaving the Property Survey untouched!
    const resizeImpl = vi.fn(async (blob: Blob, maxDim: number) => {
      if (blob === survey) {
        return makeBlob(Math.min(blob.size, maxDim * 1500));
      }
      return makeBlob(1_000_000);
    });

    const photoFirstResult = await fitImagesToPayloadBudget({
      surveyBlob: survey,
      photoBlobs: [
        { id: 'p1', blob: photo1 },
        { id: 'p2', blob: photo2 },
      ],
      maxJsonBytes: 22 * 1024 * 1024,
      resizeImpl,
    });

    expect(photoFirstResult.wasResized).toBe(true);
    expect(photoFirstResult.resizedCount).toBe(2);
    expect(photoFirstResult.surveyBlob).toBe(survey);
    expect(photoFirstResult.exceedsHardLimit).toBe(false);
    expect(photoFirstResult.finalJsonBytes).toBeLessThanOrEqual(22 * 1024 * 1024);

    // If shrinking photos is insufficient, Property Survey is shrunk next; if still too large, exceedsHardLimit is true
    const stubbornResize = vi.fn(async (blob: Blob) => blob);
    const overflowResult = await fitImagesToPayloadBudget({
      surveyBlob: makeBlob(10_000),
      photoBlobs: [{ id: 'p1', blob: makeBlob(10_000) }],
      maxJsonBytes: 1_000,
      hardMaxJsonBytes: 2_000,
      resizeImpl: stubbornResize,
    });

    expect(overflowResult.exceedsHardLimit).toBe(true);
    expect(estimateBase64Bytes(3)).toBe(4);
    expect(estimateBase64Bytes(6)).toBe(8);
  });

  it('validates normalized lot bounding boxes against degenerate and full-sheet areas', () => {
    expect(isUsableLotBoundingBox({ xMin: 350, yMin: 120, xMax: 850, yMax: 780 })).toBe(true);
    expect(isUsableLotBoundingBox({ xMin: 100, yMin: 100, xMax: 150, yMax: 150 })).toBe(false); // too small (<5%)
    expect(isUsableLotBoundingBox({ xMin: 10, yMin: 10, xMax: 990, yMax: 990 })).toBe(false); // almost whole sheet (>92%)
    expect(isUsableLotBoundingBox({ xMin: 800, yMin: 100, xMax: 200, yMax: 700 })).toBe(false); // inverted
    expect(isUsableLotBoundingBox(undefined)).toBe(false);
  });
});
