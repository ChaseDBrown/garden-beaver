import * as exifr from 'exifr';
import type { Point } from '../types/domain';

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

function paintCoordinateGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  options: { step?: number; majorStep?: number } = {},
): void {
  const step = Math.max(10, options.step ?? 50);
  const majorStep = Math.max(step, options.majorStep ?? 100);
  const fineStep = options.step === undefined ? 25 : step;
  const minDim = Math.min(w, h);
  const fineWidth = Math.max(0.75, minDim / 1300);
  const minorWidth = Math.max(1, minDim / 1000);
  const majorWidth = Math.max(1.25, minDim / 750);

  for (let norm = fineStep; norm < 1000; norm += fineStep) {
    const isMajor = norm % majorStep === 0;
    const isMinor = !isMajor && norm % step === 0;
    const x = (norm / 1000) * w;
    const y = (norm / 1000) * h;

    ctx.strokeStyle = isMajor
      ? 'rgba(0, 120, 215, 0.30)'
      : isMinor
        ? 'rgba(0, 120, 215, 0.16)'
        : 'rgba(0, 120, 215, 0.07)';
    ctx.lineWidth = isMajor ? majorWidth : isMinor ? minorWidth : fineWidth;

    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const fontPx = Math.max(11, Math.min(20, Math.round(minDim / 60)));
  ctx.font = `600 ${fontPx}px sans-serif`;
  const padX = 4;
  const padY = 2;

  const drawEdgeLabel = (
    text: string,
    x: number,
    y: number,
    align: CanvasTextAlign,
    baseline: CanvasTextBaseline,
  ) => {
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    const metrics = ctx.measureText(text);
    const textW = metrics.width;
    const boxW = textW + padX * 2;
    const boxH = fontPx + padY * 2;
    const boxX =
      align === 'center' ? x - boxW / 2 : align === 'right' ? x - boxW : x;
    const boxY =
      baseline === 'middle' ? y - boxH / 2 : baseline === 'bottom' ? y - boxH : y;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.fillStyle = 'rgba(0, 80, 165, 0.92)';
    ctx.fillText(text, x, y);
  };

  for (let norm = majorStep; norm < 1000; norm += majorStep) {
    const label = String(norm);
    const x = (norm / 1000) * w;
    const y = (norm / 1000) * h;

    drawEdgeLabel(label, x, 4, 'center', 'top');
    drawEdgeLabel(label, x, h - 4, 'center', 'bottom');
    drawEdgeLabel(label, 4, y, 'left', 'middle');
    drawEdgeLabel(label, w - 4, y, 'right', 'middle');
  }
}

/**
 * Draws a temporary faint blue 0..1000 Coordinate Grid with labeled outer tick marks
 * onto a raster Property Survey Blob for vision extraction without mutating the original.
 */
export async function drawCoordinateGridOverlay(
  blob: Blob,
  options: { step?: number; majorStep?: number } = {},
): Promise<Blob> {
  if (typeof document === 'undefined') {
    return blob;
  }

  const decoded = await decodeImageRaw(blob, false);
  if (!decoded) {
    return blob;
  }

  try {
    const w = decoded.width;
    const h = decoded.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return blob;
    }

    ctx.drawImage(decoded.source, 0, 0, w, h);
    paintCoordinateGrid(ctx, w, h, options);

    const encoded = await canvasToBlob(canvas, 'image/png');
    return encoded ?? blob;
  } finally {
    decoded.close();
  }
}

const HARDSCAPE_VERIFY_PALETTE: ReadonlyArray<{ fill: string; stroke: string }> = [
  { fill: 'rgba(30, 110, 220, 0.28)', stroke: 'rgba(20, 90, 200, 0.95)' },
  { fill: 'rgba(0, 155, 135, 0.28)', stroke: 'rgba(0, 130, 115, 0.95)' },
  { fill: 'rgba(110, 75, 210, 0.28)', stroke: 'rgba(85, 55, 185, 0.95)' },
  { fill: 'rgba(165, 105, 45, 0.28)', stroke: 'rgba(135, 80, 30, 0.95)' },
];

/**
 * Renders the Pass 2 extracted polygons (normalized 0..1000) in translucent color with
 * numeric index pills (#0, #1, ...) over the cropped Property Survey + Coordinate Grid
 * so a self-check refinement pass can spot and correct visual misalignments.
 */
export async function drawVerificationOverlayImage(
  cleanBlob: Blob,
  draft: {
    lotBoundary?: readonly Point[];
    obstacles?: ReadonlyArray<{ name: string; kind: string; points: readonly Point[] }>;
  },
): Promise<Blob> {
  if (typeof document === 'undefined') {
    return cleanBlob;
  }

  const decoded = await decodeImageRaw(cleanBlob, false);
  if (!decoded) {
    return cleanBlob;
  }

  try {
    const w = decoded.width;
    const h = decoded.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return cleanBlob;
    }

    ctx.drawImage(decoded.source, 0, 0, w, h);
    paintCoordinateGrid(ctx, w, h);

    const toPx = (pt: Point): [number, number] => [(pt.x / 1000) * w, (pt.y / 1000) * h];
    const minDim = Math.min(w, h);
    const strokePx = Math.max(2, minDim / 380);

    if (draft.lotBoundary && draft.lotBoundary.length >= 3) {
      ctx.beginPath();
      draft.lotBoundary.forEach((pt, idx) => {
        const [px, py] = toPx(pt);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.strokeStyle = 'rgba(0, 175, 0, 0.92)';
      ctx.lineWidth = strokePx * 1.3;
      ctx.stroke();
    }

    let hardscapeIdx = 0;
    const obstacles = draft.obstacles ?? [];
    const labelFontPx = Math.max(12, Math.min(20, Math.round(minDim / 52)));
    ctx.font = `700 ${labelFontPx}px sans-serif`;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i]!;
      if (obs.points.length < 3) continue;

      let fill = 'rgba(100, 110, 120, 0.28)';
      let stroke = 'rgba(60, 70, 80, 0.95)';
      if (obs.kind === 'house') {
        fill = 'rgba(220, 40, 40, 0.28)';
        stroke = 'rgba(195, 25, 25, 0.95)';
      } else if (obs.kind === 'porch') {
        fill = 'rgba(235, 140, 0, 0.34)';
        stroke = 'rgba(205, 110, 0, 0.95)';
      } else if (obs.kind === 'fence') {
        fill = 'rgba(155, 0, 200, 0.45)';
        stroke = 'rgba(130, 0, 175, 0.95)';
      } else if (obs.kind === 'hardscape') {
        const entry = HARDSCAPE_VERIFY_PALETTE[hardscapeIdx % HARDSCAPE_VERIFY_PALETTE.length]!;
        fill = entry.fill;
        stroke = entry.stroke;
        hardscapeIdx += 1;
      }

      ctx.beginPath();
      let sumX = 0;
      let sumY = 0;
      obs.points.forEach((pt, idx) => {
        const [px, py] = toPx(pt);
        sumX += px;
        sumY += py;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = strokePx;
      ctx.stroke();

      const cx = sumX / obs.points.length;
      const cy = sumY / obs.points.length;
      const label = `#${i}`;
      const metrics = ctx.measureText(label);
      const boxW = metrics.width + 8;
      const boxH = labelFontPx + 6;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
      ctx.fillStyle = '#111111';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, cy);
    }

    const encoded = await canvasToBlob(canvas, 'image/png');
    return encoded ?? cleanBlob;
  } finally {
    decoded.close();
  }
}

/**
 * Finds the strongest dark horizontal or vertical line index in a grayscale buffer
 * around `center ± radius` across `[spanStart, spanEnd]`.
 */
export function findStrongestAxisLine(
  grayscale: Uint8Array,
  width: number,
  height: number,
  orientation: 'horizontal' | 'vertical',
  spanStart: number,
  spanEnd: number,
  center: number,
  radius: number,
  options: { darkThreshold?: number; minDensity?: number; edgeMarginPx?: number } = {},
): number | null {
  const darkThreshold = options.darkThreshold ?? 160;
  const minDensity = options.minDensity ?? 0.35;
  const edgeMarginPx = options.edgeMarginPx ?? 3;

  const axisMax = orientation === 'horizontal' ? height : width;
  const spanMax = orientation === 'horizontal' ? width : height;

  const clampedSpanStart = Math.max(0, Math.floor(Math.min(spanStart, spanEnd)));
  const clampedSpanEnd = Math.min(spanMax - 1, Math.ceil(Math.max(spanStart, spanEnd)));
  const spanLen = clampedSpanEnd - clampedSpanStart + 1;
  if (spanLen < 10 || axisMax <= edgeMarginPx * 2) {
    return null;
  }

  const startIdx = Math.max(edgeMarginPx, Math.floor(center - radius));
  const endIdx = Math.min(axisMax - 1 - edgeMarginPx, Math.ceil(center + radius));
  if (startIdx > endIdx) {
    return null;
  }

  const candidates: Array<{ idx: number; density: number }> = [];
  for (let pos = startIdx; pos <= endIdx; pos++) {
    let darkCount = 0;
    for (let s = clampedSpanStart; s <= clampedSpanEnd; s++) {
      const pixelIdx = orientation === 'horizontal' ? pos * width + s : s * width + pos;
      const lum = grayscale[pixelIdx] ?? 255;
      if (lum < darkThreshold) {
        darkCount += 1;
      }
    }
    const density = darkCount / spanLen;
    if (density >= minDensity) {
      candidates.push({ idx: pos, density });
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  let maxDensity = 0;
  for (const c of candidates) {
    if (c.density > maxDensity) {
      maxDensity = c.density;
    }
  }

  const nearBest = candidates.filter(
    (c) => c.density >= maxDensity - 0.05 || (maxDensity >= 0.75 && c.density >= 0.75),
  );
  let best = nearBest[0]!;
  let bestDist = Math.abs(best.idx - center);
  for (let i = 1; i < nearBest.length; i++) {
    const candidate = nearBest[i]!;
    const dist = Math.abs(candidate.idx - center);
    if (dist < bestDist || (dist === bestDist && candidate.density > best.density)) {
      best = candidate;
      bestDist = dist;
    }
  }

  const bestPos = candidates.findIndex((c) => c.idx === best.idx);
  const minRunDensity = best.density - 0.1;
  let sumIdx = best.idx;
  let count = 1;

  for (let left = bestPos - 1; left >= 0; left--) {
    const prev = candidates[left]!;
    const next = candidates[left + 1]!;
    if (prev.idx !== next.idx - 1 || prev.density < minRunDensity) break;
    sumIdx += prev.idx;
    count += 1;
  }

  for (let right = bestPos + 1; right < candidates.length; right++) {
    const curr = candidates[right]!;
    const prev = candidates[right - 1]!;
    if (curr.idx !== prev.idx + 1 || curr.density < minRunDensity) break;
    sumIdx += curr.idx;
    count += 1;
  }

  return Math.round((sumIdx / count) * 10) / 10;
}

/**
 * Snaps the 4 edges of an axis-aligned rectangular `lotBoundary` (in normalized 0..1000
 * coordinates) onto the strongest dark linework in a clean cropped Property Survey image.
 * Leaves non-rectangular or tilted lot polygons untouched.
 */
export async function snapAxisAlignedLotBoundary(
  blob: Blob,
  lotBoundaryNorm: readonly Point[],
  searchRadiusNorm = 65,
): Promise<{ points: Point[]; snappedCount: number }> {
  const clonePoints = () => lotBoundaryNorm.map((pt) => ({ x: pt.x, y: pt.y }));
  if (typeof document === 'undefined' || lotBoundaryNorm.length !== 4) {
    return { points: clonePoints(), snappedCount: 0 };
  }

  const slopeLimit = Math.tan((2.5 * Math.PI) / 180);
  const edgeKinds: Array<'horizontal' | 'vertical'> = [];
  for (let i = 0; i < 4; i++) {
    const a = lotBoundaryNorm[i]!;
    const b = lotBoundaryNorm[(i + 1) % 4]!;
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    if (dx < 1 && dy < 1) {
      return { points: clonePoints(), snappedCount: 0 };
    }
    if (dx >= dy) {
      if (dy > dx * slopeLimit) {
        return { points: clonePoints(), snappedCount: 0 };
      }
      edgeKinds.push('horizontal');
    } else {
      if (dx > dy * slopeLimit) {
        return { points: clonePoints(), snappedCount: 0 };
      }
      edgeKinds.push('vertical');
    }
  }

  if (edgeKinds[0] === edgeKinds[1] || edgeKinds[0] !== edgeKinds[2] || edgeKinds[1] !== edgeKinds[3]) {
    return { points: clonePoints(), snappedCount: 0 };
  }

  const decoded = await decodeImageRaw(blob, false);
  if (!decoded) {
    return { points: clonePoints(), snappedCount: 0 };
  }

  try {
    const w = decoded.width;
    const h = decoded.height;
    if (w < 32 || h < 32) {
      return { points: clonePoints(), snappedCount: 0 };
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { points: clonePoints(), snappedCount: 0 };
    }

    ctx.drawImage(decoded.source, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const grayscale = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const offset = i * 4;
      const alpha = imgData[offset + 3] ?? 255;
      if (alpha < 64) {
        grayscale[i] = 255;
      } else {
        const r = imgData[offset] ?? 255;
        const g = imgData[offset + 1] ?? 255;
        const b = imgData[offset + 2] ?? 255;
        grayscale[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      }
    }

    const snapped = clonePoints();
    let snappedCount = 0;

    for (let i = 0; i < 4; i++) {
      const nextIdx = (i + 1) % 4;
      const a = snapped[i]!;
      const b = snapped[nextIdx]!;
      const kind = edgeKinds[i]!;

      if (kind === 'horizontal') {
        const centerY = (((a.y + b.y) / 2) / 1000) * h;
        const spanStart = (Math.min(a.x, b.x) / 1000) * w;
        const spanEnd = (Math.max(a.x, b.x) / 1000) * w;
        const inset = (spanEnd - spanStart) * 0.08;
        const radiusPx = (searchRadiusNorm / 1000) * h;
        const foundY = findStrongestAxisLine(
          grayscale,
          w,
          h,
          'horizontal',
          spanStart + inset,
          spanEnd - inset,
          centerY,
          radiusPx,
        );
        if (foundY !== null) {
          const normY = Math.round(((foundY / h) * 1000) * 10) / 10;
          a.y = normY;
          b.y = normY;
          snappedCount += 1;
        }
      } else {
        const centerX = (((a.x + b.x) / 2) / 1000) * w;
        const spanStart = (Math.min(a.y, b.y) / 1000) * h;
        const spanEnd = (Math.max(a.y, b.y) / 1000) * h;
        const inset = (spanEnd - spanStart) * 0.08;
        const radiusPx = (searchRadiusNorm / 1000) * w;
        const foundX = findStrongestAxisLine(
          grayscale,
          w,
          h,
          'vertical',
          spanStart + inset,
          spanEnd - inset,
          centerX,
          radiusPx,
        );
        if (foundX !== null) {
          const normX = Math.round(((foundX / w) * 1000) * 10) / 10;
          a.x = normX;
          b.x = normX;
          snappedCount += 1;
        }
      }
    }

    return { points: snapped, snappedCount };
  } finally {
    decoded.close();
  }
}

interface MatchedInfiniteLine {
  px: number;
  py: number;
  dx: number;
  dy: number;
  dist: number;
}

/**
 * Snaps straight polygon edges (in feet) onto nearby overlapping CAD vector linework,
 * recomputing corners via adjacent matched-line intersections while leaving curved or
 * unaligned edges untouched.
 */
export function snapPolygonEdgesToCadSegments(
  points: readonly Point[],
  cadSegments: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number }>,
  options: {
    maxDistFt?: number;
    maxAngleDeg?: number;
    minEdgeLenFt?: number;
    minOverlapRatio?: number;
  } = {},
): Point[] {
  const n = points.length;
  if (n < 3 || cadSegments.length === 0) {
    return points.map((pt) => ({ x: pt.x, y: pt.y }));
  }

  const maxDistFt = options.maxDistFt ?? 1.5;
  const maxAngleDeg = options.maxAngleDeg ?? 8;
  const minEdgeLenFt = options.minEdgeLenFt ?? 3;
  const minOverlapRatio = options.minOverlapRatio ?? 0.4;
  const minCosAngle = Math.cos((maxAngleDeg * Math.PI) / 180);

  const matchedLines: Array<MatchedInfiniteLine | null> = new Array(n).fill(null);

  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    const edx = b.x - a.x;
    const edy = b.y - a.y;
    const edgeLen = Math.hypot(edx, edy);
    if (edgeLen < minEdgeLenFt) continue;

    const eux = edx / edgeLen;
    const euy = edy / edgeLen;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    let bestMatch: MatchedInfiniteLine | null = null;
    for (const seg of cadSegments) {
      const sdx = seg.x2 - seg.x1;
      const sdy = seg.y2 - seg.y1;
      const sLen = Math.hypot(sdx, sdy);
      if (sLen < minEdgeLenFt * 0.5) continue;

      const sux = sdx / sLen;
      const suy = sdy / sLen;
      const dot = Math.abs(eux * sux + euy * suy);
      if (dot < minCosAngle) continue;

      const perpDist = Math.abs((midX - seg.x1) * -suy + (midY - seg.y1) * sux);
      if (perpDist > maxDistFt) continue;

      // Project edge endpoints onto CAD segment axis [0, sLen] and check overlap
      const tA = (a.x - seg.x1) * sux + (a.y - seg.y1) * suy;
      const tB = (b.x - seg.x1) * sux + (b.y - seg.y1) * suy;
      const eMin = Math.min(tA, tB);
      const eMax = Math.max(tA, tB);
      const overlap = Math.max(0, Math.min(sLen, eMax) - Math.max(0, eMin));
      if (overlap / edgeLen < minOverlapRatio) continue;

      if (!bestMatch || perpDist < bestMatch.dist) {
        bestMatch = { px: seg.x1, py: seg.y1, dx: sux, dy: suy, dist: perpDist };
      }
    }

    matchedLines[i] = bestMatch;
  }

  const maxVertexMove = maxDistFt * 1.5;
  const projectPointToLine = (pt: Point, line: MatchedInfiniteLine): Point => {
    const t = (pt.x - line.px) * line.dx + (pt.y - line.py) * line.dy;
    return { x: line.px + t * line.dx, y: line.py + t * line.dy };
  };

  return points.map((pt, i) => {
    const prevLine = matchedLines[(i - 1 + n) % n] ?? null;
    const currLine = matchedLines[i] ?? null;

    if (!prevLine && !currLine) {
      return { x: pt.x, y: pt.y };
    }

    let candidate: Point | null = null;
    if (prevLine && currLine) {
      const cross = prevLine.dx * currLine.dy - prevLine.dy * currLine.dx;
      if (Math.abs(cross) > 0.15) {
        const diffX = currLine.px - prevLine.px;
        const diffY = currLine.py - prevLine.py;
        const t = (diffX * currLine.dy - diffY * currLine.dx) / cross;
        candidate = {
          x: prevLine.px + t * prevLine.dx,
          y: prevLine.py + t * prevLine.dy,
        };
      } else {
        const closer = prevLine.dist <= currLine.dist ? prevLine : currLine;
        candidate = projectPointToLine(pt, closer);
      }
    } else {
      candidate = projectPointToLine(pt, (prevLine ?? currLine)!);
    }

    if (candidate && Math.hypot(candidate.x - pt.x, candidate.y - pt.y) <= maxVertexMove) {
      return {
        x: Math.round(candidate.x * 10) / 10,
        y: Math.round(candidate.y * 10) / 10,
      };
    }

    return { x: pt.x, y: pt.y };
  });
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
