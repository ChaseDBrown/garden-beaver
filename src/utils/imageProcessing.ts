import * as exifr from 'exifr';

export const DEFAULT_VISION_MAX_JSON_BYTES = 22 * 1024 * 1024;
export const HARD_VISION_MAX_JSON_BYTES = Math.floor(24.5 * 1024 * 1024);

const PHOTO_RESIZE_PRESETS: ReadonlyArray<{ maxDim: number; quality: number }> = [
  { maxDim: 1600, quality: 0.82 },
  { maxDim: 1200, quality: 0.7 },
  { maxDim: 960, quality: 0.58 },
  { maxDim: 720, quality: 0.45 },
  { maxDim: 512, quality: 0.4 },
];

const SURVEY_RESIZE_PRESETS: ReadonlyArray<{ maxDim: number; mimeType: string; quality: number }> = [
  { maxDim: 2600, mimeType: 'image/jpeg', quality: 0.86 },
  { maxDim: 2048, mimeType: 'image/jpeg', quality: 0.8 },
  { maxDim: 1600, mimeType: 'image/jpeg', quality: 0.72 },
  { maxDim: 1280, mimeType: 'image/jpeg', quality: 0.65 },
];

export interface DecodedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

export interface NormalizedBoundingBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

export interface CropImageResult {
  blob: Blob;
  widthPx: number;
  heightPx: number;
  cropBoxPx: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface FitImagesToPayloadBudgetInput {
  surveyBlob?: Blob | null;
  photoBlobs: ReadonlyArray<{ id: string; blob: Blob }>;
  basePayloadBytes?: number;
  maxJsonBytes?: number;
  hardMaxJsonBytes?: number;
  resizeImpl?: (
    blob: Blob,
    maxDimensionPx: number,
    mimeType: string,
    quality: number,
  ) => Promise<Blob>;
}

export interface FitImagesToPayloadBudgetResult {
  surveyBlob: Blob | null;
  photoBlobs: Array<{ id: string; blob: Blob }>;
  wasResized: boolean;
  resizedCount: number;
  originalTotalBytes: number;
  finalJsonBytes: number;
  exceedsHardLimit: boolean;
}

/**
 * Estimates base64-encoded character/byte length for a binary buffer.
 */
export function estimateBase64Bytes(byteLength: number): number {
  if (byteLength <= 0) return 0;
  return Math.ceil(byteLength / 3) * 4;
}

/**
 * Reads the EXIF Orientation tag (1-8) from a raster Blob, returning undefined if absent.
 */
export async function readExifOrientation(blob: Blob): Promise<number | undefined> {
  try {
    const orient = await exifr.orientation(blob);
    if (typeof orient === 'number' && Number.isInteger(orient) && orient >= 1 && orient <= 8) {
      return orient;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

async function decodeImageRaw(
  blob: Blob,
  preserveExifPixels: boolean,
): Promise<DecodedImageSource | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = preserveExifPixels
        ? await createImageBitmap(blob, { imageOrientation: 'none' })
        : await createImageBitmap(blob);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  if (
    typeof Image !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const width = img.naturalWidth;
        const height = img.naturalHeight;
        if (width > 0 && height > 0) {
          resolve({
            source: img,
            width,
            height,
            close: () => URL.revokeObjectURL(url),
          });
        } else {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  return null;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (result) => resolve(result),
        mimeType,
        mimeType === 'image/jpeg' || mimeType === 'image/webp' ? quality : undefined,
      );
    } catch {
      resolve(null);
    }
  });
}

function resolveWritableMimeType(rawMimeType: string): string {
  const lower = rawMimeType.toLowerCase();
  if (lower === 'image/png' || lower === 'image/webp' || lower === 'image/jpeg') {
    return lower;
  }
  return 'image/jpeg';
}

/**
 * Bakes EXIF pixel orientation (2-8) upright into the stored image Blob.
 * Leaves images without EXIF rotation (missing or Orientation === 1) byte-identical.
 */
export async function normalizeImageOrientation(
  blob: Blob,
  orientation?: number,
): Promise<{ blob: Blob; rotated: boolean }> {
  const orient = orientation ?? (await readExifOrientation(blob));
  if (!orient || orient <= 1 || orient > 8) {
    return { blob, rotated: false };
  }
  if (typeof document === 'undefined') {
    return { blob, rotated: false };
  }

  const decoded = await decodeImageRaw(blob, true);
  if (!decoded) {
    return { blob, rotated: false };
  }

  try {
    const w = decoded.width;
    const h = decoded.height;
    const swapDims = orient >= 5 && orient <= 8;
    const canvas = document.createElement('canvas');
    canvas.width = swapDims ? h : w;
    canvas.height = swapDims ? w : h;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob, rotated: false };
    }

    switch (orient) {
      case 2:
        ctx.transform(-1, 0, 0, 1, w, 0);
        break;
      case 3:
        ctx.transform(-1, 0, 0, -1, w, h);
        break;
      case 4:
        ctx.transform(1, 0, 0, -1, 0, h);
        break;
      case 5:
        ctx.transform(0, 1, 1, 0, 0, 0);
        break;
      case 6:
        ctx.transform(0, 1, -1, 0, h, 0);
        break;
      case 7:
        ctx.transform(0, -1, -1, 0, h, w);
        break;
      case 8:
        ctx.transform(0, -1, 1, 0, 0, w);
        break;
      default:
        break;
    }

    ctx.drawImage(decoded.source, 0, 0);
    const outMime = resolveWritableMimeType(blob.type);
    const encoded = await canvasToBlob(canvas, outMime, outMime === 'image/jpeg' ? 0.92 : 0.9);
    if (!encoded) {
      return { blob, rotated: false };
    }
    return { blob: encoded, rotated: true };
  } finally {
    decoded.close();
  }
}

/**
 * Downscales and/or re-encodes an image Blob to stay within `maxDimensionPx`,
 * returning the original Blob if encoding is unavailable or does not shrink the file.
 */
export async function resizeImageBlob(
  blob: Blob,
  maxDimensionPx: number,
  mimeType = 'image/jpeg',
  quality = 0.82,
): Promise<Blob> {
  if (typeof document === 'undefined') {
    return blob;
  }

  const decoded = await decodeImageRaw(blob, false);
  if (!decoded) {
    return blob;
  }

  try {
    const longest = Math.max(decoded.width, decoded.height);
    const scale = longest > maxDimensionPx ? maxDimensionPx / longest : 1;
    const targetW = Math.max(1, Math.round(decoded.width * scale));
    const targetH = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return blob;
    }

    // Fill white background before JPEG encoding in case source has alpha transparency
    if (mimeType === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);

    const encoded = await canvasToBlob(canvas, mimeType, quality);
    if (!encoded || encoded.size >= blob.size) {
      return blob;
    }
    return encoded;
  } finally {
    decoded.close();
  }
}

/**
 * Validates that a normalized 0..1000 bounding box meaningfully isolates a property lot
 * without collapsing to noise (<5% area) or wrapping almost the entire sheet (>92% area).
 */
export function isUsableLotBoundingBox(
  box: NormalizedBoundingBox | undefined,
): box is NormalizedBoundingBox {
  if (!box) return false;
  const { xMin, yMin, xMax, yMax } = box;
  if (
    !Number.isFinite(xMin) ||
    !Number.isFinite(yMin) ||
    !Number.isFinite(xMax) ||
    !Number.isFinite(yMax)
  ) {
    return false;
  }
  if (xMin < 0 || yMin < 0 || xMax > 1000 || yMax > 1000) {
    return false;
  }
  const w = xMax - xMin;
  const h = yMax - yMin;
  if (w < 100 || h < 100) {
    return false;
  }
  const areaFrac = (w * h) / 1_000_000;
  return areaFrac >= 0.05 && areaFrac <= 0.92;
}

/**
 * Crops a raster Property Survey Blob to a normalized 0..1000 bounding box expanded by
 * `marginFraction` so perimeter dimension labels stay legible.
 */
export async function cropImageBlob(
  blob: Blob,
  box: NormalizedBoundingBox,
  marginFraction = 0.07,
): Promise<CropImageResult | null> {
  if (typeof document === 'undefined' || !isUsableLotBoundingBox(box)) {
    return null;
  }

  const decoded = await decodeImageRaw(blob, false);
  if (!decoded) {
    return null;
  }

  try {
    const rawXMin = (box.xMin / 1000) * decoded.width;
    const rawYMin = (box.yMin / 1000) * decoded.height;
    const rawXMax = (box.xMax / 1000) * decoded.width;
    const rawYMax = (box.yMax / 1000) * decoded.height;
    const marginPx = marginFraction * Math.max(rawXMax - rawXMin, rawYMax - rawYMin);

    const sx = Math.max(0, Math.floor(rawXMin - marginPx));
    const sy = Math.max(0, Math.floor(rawYMin - marginPx));
    const ex = Math.min(decoded.width, Math.ceil(rawXMax + marginPx));
    const ey = Math.min(decoded.height, Math.ceil(rawYMax + marginPx));
    const cropW = ex - sx;
    const cropH = ey - sy;

    if (cropW < 16 || cropH < 16) {
      return null;
    }

    const canvas = document.createElement('canvas');
    canvas.width = cropW;
    canvas.height = cropH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }

    ctx.drawImage(decoded.source, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
    const outMime = resolveWritableMimeType(blob.type);
    const encoded = await canvasToBlob(
      canvas,
      outMime,
      outMime === 'image/jpeg' ? 0.92 : undefined,
    );
    if (!encoded) {
      return null;
    }

    return {
      blob: encoded,
      widthPx: cropW,
      heightPx: cropH,
      cropBoxPx: { x: sx, y: sy, width: cropW, height: cropH },
    };
  } finally {
    decoded.close();
  }
}

function estimateTotalJsonBytes(
  surveyBlob: Blob | null,
  photoBlobs: ReadonlyArray<{ id: string; blob: Blob }>,
  basePayloadBytes: number,
): number {
  let total = basePayloadBytes;
  if (surveyBlob) {
    total += estimateBase64Bytes(surveyBlob.size) + 256;
  }
  for (const entry of photoBlobs) {
    total += estimateBase64Bytes(entry.blob.size) + 256;
  }
  return total;
}

/**
 * Progressively downscales vision extraction payload images so the JSON body stays
 * below the companion proxy's 25 MiB cap, shrinking Site Photos before touching the
 * Property Survey so survey linework stays crisp as long as possible.
 */
export async function fitImagesToPayloadBudget({
  surveyBlob = null,
  photoBlobs,
  basePayloadBytes = 8192,
  maxJsonBytes = DEFAULT_VISION_MAX_JSON_BYTES,
  hardMaxJsonBytes = HARD_VISION_MAX_JSON_BYTES,
  resizeImpl = resizeImageBlob,
}: FitImagesToPayloadBudgetInput): Promise<FitImagesToPayloadBudgetResult> {
  const originalTotalBytes =
    (surveyBlob?.size ?? 0) + photoBlobs.reduce((sum, entry) => sum + entry.blob.size, 0);

  let workingSurvey: Blob | null = surveyBlob;
  const workingPhotos = photoBlobs.map((entry) => ({
    id: entry.id,
    original: entry.blob,
    blob: entry.blob,
    resized: false,
  }));
  let surveyResized = false;

  let currentJsonBytes = estimateTotalJsonBytes(workingSurvey, workingPhotos, basePayloadBytes);
  if (currentJsonBytes <= maxJsonBytes) {
    return {
      surveyBlob: workingSurvey,
      photoBlobs: workingPhotos.map(({ id, blob }) => ({ id, blob })),
      wasResized: false,
      resizedCount: 0,
      originalTotalBytes,
      finalJsonBytes: currentJsonBytes,
      exceedsHardLimit: currentJsonBytes > hardMaxJsonBytes,
    };
  }

  // Step A: Shrink Site Photos first so Property Survey linework stays sharp
  for (const preset of PHOTO_RESIZE_PRESETS) {
    for (const item of workingPhotos) {
      const candidate = await resizeImpl(item.original, preset.maxDim, 'image/jpeg', preset.quality);
      if (candidate.size < item.blob.size) {
        item.blob = candidate;
        item.resized = true;
      }
      currentJsonBytes = estimateTotalJsonBytes(workingSurvey, workingPhotos, basePayloadBytes);
      if (currentJsonBytes <= maxJsonBytes) {
        break;
      }
    }
    if (currentJsonBytes <= maxJsonBytes) {
      break;
    }
  }

  // Step B: Shrink Property Survey only if photos alone did not bring payload under budget
  if (workingSurvey && currentJsonBytes > maxJsonBytes) {
    const originalSurvey = workingSurvey;
    for (const preset of SURVEY_RESIZE_PRESETS) {
      const candidate = await resizeImpl(
        originalSurvey,
        preset.maxDim,
        preset.mimeType,
        preset.quality,
      );
      if (candidate.size < workingSurvey.size) {
        workingSurvey = candidate;
        surveyResized = true;
      }
      currentJsonBytes = estimateTotalJsonBytes(workingSurvey, workingPhotos, basePayloadBytes);
      if (currentJsonBytes <= maxJsonBytes) {
        break;
      }
    }
  }

  const resizedCount =
    (surveyResized ? 1 : 0) + workingPhotos.filter((item) => item.resized).length;

  return {
    surveyBlob: workingSurvey,
    photoBlobs: workingPhotos.map(({ id, blob }) => ({ id, blob })),
    wasResized: resizedCount > 0,
    resizedCount,
    originalTotalBytes,
    finalJsonBytes: currentJsonBytes,
    exceedsHardLimit: currentJsonBytes > hardMaxJsonBytes,
  };
}
