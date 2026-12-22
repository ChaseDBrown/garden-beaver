import { normalizeImageOrientation } from '../utils/imageProcessing';

// pdfjs-dist is imported lazily so modules that merely depend on surveyPdf (and their tests)
// don't pay its load cost or trigger its Node "legacy build" warning.
async function loadPdfjs() {
  return import('pdfjs-dist');
}

let workerConfigured = false;

async function ensurePdfWorkerConfigured(pdfjsLib: Awaited<ReturnType<typeof loadPdfjs>>): Promise<void> {
  if (!workerConfigured) {
    const { default: pdfWorkerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerConfigured = true;
  }
}

export const SUPPORTED_SURVEY_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export interface PdfViewportLike {
  width: number;
  height: number;
  transform?: readonly number[];
}

export interface PdfPageLike {
  getViewport: (params: { scale: number }) => PdfViewportLike;
  render: (params: {
    canvasContext: CanvasRenderingContext2D;
    canvas?: HTMLCanvasElement;
    viewport: PdfViewportLike;
  }) => { promise: Promise<void> };
  getOperatorList?: () => Promise<{ fnArray: number[]; argsArray: unknown[] }>;
}

export interface CadSegmentPx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lineWidthPt: number;
}

export interface PdfDocumentLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
  destroy?: () => Promise<void>;
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext: (contextId: '2d') => CanvasRenderingContext2D | null;
  toBlob: (callback: (blob: Blob | null) => void, type?: string, quality?: number) => void;
}

export interface PdfServiceDeps {
  loadPdfDocument: (data: Uint8Array) => Promise<PdfDocumentLike>;
  createCanvas: (width: number, height: number) => CanvasLike;
}

export interface RenderSurveyPdfOptions {
  targetMaxDimensionPx?: number;
  deps?: PdfServiceDeps;
}

export interface RenderedSurveyPage {
  blob: Blob;
  mimeType: 'image/png';
  pageCount: number;
  pageNumber: number;
  widthPx: number;
  heightPx: number;
  renderScale: number;
}

export interface ProcessedSurveyUpload {
  sourceType: 'image' | 'pdf';
  fileName: string;
  rasterBlob: Blob;
  mimeType: string;
  pdfBlob?: Blob;
  pageCount: number;
  selectedPage: number;
  widthPx: number;
  heightPx: number;
  pdfRenderScale?: number;
}

const defaultDeps: PdfServiceDeps = {
  loadPdfDocument: async (data: Uint8Array) => {
    const pdfjsLib = await loadPdfjs();
    await ensurePdfWorkerConfigured(pdfjsLib);
    const loadingTask = pdfjsLib.getDocument({ data });
    const doc = await loadingTask.promise;
    return doc as unknown as PdfDocumentLike;
  },
  createCanvas: (width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  },
};

export function isPdfFile(file: { type?: string; name?: string }): boolean {
  if (file.type === 'application/pdf') return true;
  return typeof file.name === 'string' && /\.pdf$/i.test(file.name.trim());
}

export function isSupportedSurveyFile(file: { type?: string; name?: string }): boolean {
  if (isPdfFile(file)) return true;
  if (
    typeof file.type === 'string' &&
    (SUPPORTED_SURVEY_IMAGE_TYPES as readonly string[]).includes(file.type)
  ) {
    return true;
  }
  return typeof file.name === 'string' && /\.(png|jpe?g|webp)$/i.test(file.name.trim());
}

export function computeSurveyRenderScale(
  baseWidthPx: number,
  baseHeightPx: number,
  targetMaxDimensionPx = 2600,
): number {
  const maxBase = Math.max(1, baseWidthPx, baseHeightPx);
  const idealScale = targetMaxDimensionPx / maxBase;
  return Math.max(0.75, Math.min(3.0, Math.round(idealScale * 100) / 100));
}

async function toUint8Array(input: Blob | ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (typeof input.arrayBuffer === 'function') {
    return new Uint8Array(await input.arrayBuffer());
  }
  const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error('Failed to read survey file buffer.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read survey file.'));
    reader.readAsArrayBuffer(input);
  });
  return new Uint8Array(buf);
}

function canvasToPngBlob(canvas: CanvasLike): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode Property Survey page to PNG.'));
      }
    }, 'image/png');
  });
}

export async function getSurveyPdfPageCount(
  pdfInput: Blob | ArrayBuffer | Uint8Array,
  deps: PdfServiceDeps = defaultDeps,
): Promise<number> {
  const bytes = await toUint8Array(pdfInput);
  const doc = await deps.loadPdfDocument(bytes);
  try {
    return doc.numPages;
  } finally {
    await doc.destroy?.();
  }
}

export async function getSurveyPdfPageDimensions(
  pdfInput: Blob | ArrayBuffer | Uint8Array,
  pageNumber = 1,
  deps: PdfServiceDeps = defaultDeps,
): Promise<{ widthPt: number; heightPt: number }> {
  const bytes = await toUint8Array(pdfInput);
  const doc = await deps.loadPdfDocument(bytes);
  try {
    const pageCount = Math.max(1, doc.numPages);
    const clampedPage = Math.max(1, Math.min(pageCount, Math.floor(pageNumber)));
    const page = await doc.getPage(clampedPage);
    const baseViewport = page.getViewport({ scale: 1 });
    return {
      widthPt: baseViewport.width,
      heightPt: baseViewport.height,
    };
  } finally {
    await doc.destroy?.();
  }
}

type AffineMatrix = [number, number, number, number, number, number];

function mulAffine(m1: readonly number[], m2: readonly number[]): AffineMatrix {
  return [
    m1[0]! * m2[0]! + m1[2]! * m2[1]!,
    m1[1]! * m2[0]! + m1[3]! * m2[1]!,
    m1[0]! * m2[2]! + m1[2]! * m2[3]!,
    m1[1]! * m2[2]! + m1[3]! * m2[3]!,
    m1[0]! * m2[4]! + m1[2]! * m2[5]! + m1[4]!,
    m1[1]! * m2[4]! + m1[3]! * m2[5]! + m1[5]!,
  ];
}

function applyAffine(m: readonly number[], x: number, y: number): [number, number] {
  return [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!];
}

/**
 * Removes thin PDF dimension-line segments that have tip-meeting or base-attached V-shaped
 * triangular arrowhead strokes at either endpoint (along with matched arrowhead strokes and
 * any thin CAD layer where >=40% of long strokes carry dimension arrowheads).
 */
export function filterDimensionArrowSegments(
  segments: readonly CadSegmentPx[],
  scale = 1,
): CadSegmentPx[] {
  if (segments.length === 0) return [];
  const safeScale = Math.max(0.25, scale);
  const minLongLen = 8 * safeScale;
  const minArrowLen = 1.2 * safeScale;
  const maxArrowLen = 10 * safeScale;
  const endpointTol = 2.0 * safeScale;
  const toDeg = 180 / Math.PI;

  const lengths = segments.map((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1));
  const arrowCandidateIndices: number[] = [];
  for (let i = 0; i < segments.length; i++) {
    const len = lengths[i]!;
    if (len >= minArrowLen && len <= maxArrowLen) {
      arrowCandidateIndices.push(i);
    }
  }

  const removeSet = new Set<number>();
  const dimLwHits = new Map<string, number>();
  const longLwCount = new Map<string, number>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    const len = lengths[i]!;
    if (seg.lineWidthPt > 0.6 || len < minLongLen) continue;

    const lwKey = seg.lineWidthPt.toFixed(2);
    longLwCount.set(lwKey, (longLwCount.get(lwKey) ?? 0) + 1);

    const endpoints: Array<{ ex: number; ey: number; ux: number; uy: number }> = [
      {
        ex: seg.x1,
        ey: seg.y1,
        ux: (seg.x2 - seg.x1) / len,
        uy: (seg.y2 - seg.y1) / len,
      },
      {
        ex: seg.x2,
        ey: seg.y2,
        ux: (seg.x1 - seg.x2) / len,
        uy: (seg.y1 - seg.y2) / len,
      },
    ];

    let matchedArrow = false;

    for (const end of endpoints) {
      const posTipMatches: number[] = [];
      const negTipMatches: number[] = [];
      const posBaseMatches: Array<{ idx: number; fx: number; fy: number }> = [];
      const negBaseMatches: Array<{ idx: number; fx: number; fy: number }> = [];

      for (const j of arrowCandidateIndices) {
        if (j === i) continue;
        const cand = segments[j]!;
        if (Math.abs(cand.lineWidthPt - seg.lineWidthPt) > 0.02) continue;
        const cLen = lengths[j]!;

        const d1 = Math.hypot(cand.x1 - end.ex, cand.y1 - end.ey);
        const d2 = Math.hypot(cand.x2 - end.ex, cand.y2 - end.ey);
        let vx: number;
        let vy: number;
        let fx: number;
        let fy: number;
        if (d1 <= endpointTol && d1 <= d2) {
          vx = (cand.x2 - cand.x1) / cLen;
          vy = (cand.y2 - cand.y1) / cLen;
          fx = cand.x2;
          fy = cand.y2;
        } else if (d2 <= endpointTol) {
          vx = (cand.x1 - cand.x2) / cLen;
          vy = (cand.y1 - cand.y2) / cLen;
          fx = cand.x1;
          fy = cand.y1;
        } else {
          continue;
        }

        const dot = end.ux * vx + end.uy * vy;
        const cross = end.ux * vy - end.uy * vx;
        const angleDeg = Math.atan2(cross, dot) * toDeg;

        if (angleDeg >= 6 && angleDeg <= 40) {
          posTipMatches.push(j);
        } else if (angleDeg <= -6 && angleDeg >= -40) {
          negTipMatches.push(j);
        } else if (angleDeg >= 140 && angleDeg <= 174) {
          posBaseMatches.push({ idx: j, fx, fy });
        } else if (angleDeg <= -140 && angleDeg >= -174) {
          negBaseMatches.push({ idx: j, fx, fy });
        }
      }

      if (posTipMatches.length > 0 && negTipMatches.length > 0) {
        matchedArrow = true;
        removeSet.add(i);
        for (const idx of posTipMatches) removeSet.add(idx);
        for (const idx of negTipMatches) removeSet.add(idx);
      }

      for (const pos of posBaseMatches) {
        for (const neg of negBaseMatches) {
          if (Math.hypot(pos.fx - neg.fx, pos.fy - neg.fy) <= endpointTol) {
            matchedArrow = true;
            removeSet.add(i);
            removeSet.add(pos.idx);
            removeSet.add(neg.idx);
          }
        }
      }
    }

    if (matchedArrow) {
      dimLwHits.set(lwKey, (dimLwHits.get(lwKey) ?? 0) + 1);
    }
  }

  const dropLineWidths = new Set<string>();
  for (const [lwKey, hits] of dimLwHits.entries()) {
    const totalLong = longLwCount.get(lwKey) ?? 0;
    if (Number(lwKey) <= 0.5 && hits >= 2 && totalLong > 0 && hits / totalLong >= 0.4) {
      dropLineWidths.add(lwKey);
    }
  }

  return segments.filter(
    (seg, idx) => !removeSet.has(idx) && !dropLineWidths.has(seg.lineWidthPt.toFixed(2)),
  );
}

export interface ExtractSurveyPdfSegmentsOptions {
  cropBoxPx?: { x: number; y: number; width: number; height: number };
  cropPadPx?: number;
  includeThinFills?: boolean;
  minKeepLenPx?: number;
  maxRawSegments?: number;
  deps?: PdfServiceDeps;
}

/**
 * Extracts vector line segments from a PDF Property Survey page in rendered PNG pixel space,
 * filtering out arrowhead dimension lines and tiny glyph strokes.
 */
export async function extractSurveyPdfSegments(
  pdfInput: Blob | ArrayBuffer | Uint8Array,
  pageNumber: number,
  renderScale: number,
  options: ExtractSurveyPdfSegmentsOptions = {},
): Promise<CadSegmentPx[]> {
  const deps = options.deps ?? defaultDeps;
  const maxRawSegments = options.maxRawSegments ?? 20_000;
  const cropPadPx = options.cropPadPx ?? 20;
  const includeThinFills = options.includeThinFills ?? false;
  const safeScale = Math.max(0.25, renderScale);

  const bytes = await toUint8Array(pdfInput);
  const doc = await deps.loadPdfDocument(bytes);
  try {
    const pageCount = Math.max(1, doc.numPages);
    const clampedPage = Math.max(1, Math.min(pageCount, Math.floor(pageNumber)));
    const page = await doc.getPage(clampedPage);
    if (typeof page.getOperatorList !== 'function') {
      return [];
    }

    const viewport = page.getViewport({ scale: renderScale });
    const baseTransform: AffineMatrix =
      viewport.transform && viewport.transform.length >= 6
        ? [
            viewport.transform[0]!,
            viewport.transform[1]!,
            viewport.transform[2]!,
            viewport.transform[3]!,
            viewport.transform[4]!,
            viewport.transform[5]!,
          ]
        : [renderScale, 0, 0, -renderScale, 0, viewport.height];

    const ops = await page.getOperatorList();
    const { OPS } = await loadPdfjs();
    const stack: AffineMatrix[] = [baseTransform];
    let curLineWidth = 1;
    const rawSegments: CadSegmentPx[] = [];
    const minRawLenPx = (includeThinFills ? 0.2 : 1.2) * Math.max(0.5, renderScale);
    const cropBox = options.cropBoxPx;

    const pushSegPx = (x1: number, y1: number, x2: number, y2: number, lineWidthPt: number) => {
      if (cropBox) {
        const minX = Math.min(x1, x2);
        const maxX = Math.max(x1, x2);
        const minY = Math.min(y1, y2);
        const maxY = Math.max(y1, y2);
        if (
          maxX < cropBox.x - cropPadPx ||
          minX > cropBox.x + cropBox.width + cropPadPx ||
          maxY < cropBox.y - cropPadPx ||
          minY > cropBox.y + cropBox.height + cropPadPx
        ) {
          return;
        }
      }
      if (rawSegments.length >= maxRawSegments) return;
      if (Math.hypot(x2 - x1, y2 - y1) >= minRawLenPx) {
        rawSegments.push({ x1, y1, x2, y2, lineWidthPt });
      }
    };

    for (let i = 0; i < ops.fnArray.length && rawSegments.length < maxRawSegments; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i] as unknown[];
      if (fn === OPS.save) {
        const top = stack[stack.length - 1] ?? baseTransform;
        stack.push([...top]);
      } else if (fn === OPS.restore) {
        if (stack.length > 1) stack.pop();
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        const top = stack[stack.length - 1] ?? baseTransform;
        stack[stack.length - 1] = mulAffine(top, args as number[]);
      } else if (fn === OPS.setLineWidth && Array.isArray(args) && typeof args[0] === 'number') {
        curLineWidth = args[0];
      } else if (fn === OPS.constructPath && Array.isArray(args)) {
        const paintOp = args[0];
        const isStroke =
          paintOp === OPS.stroke ||
          paintOp === OPS.closeStroke ||
          paintOp === OPS.fillStroke ||
          paintOp === OPS.eoFillStroke;
        const isThinFill =
          includeThinFills && (paintOp === OPS.fill || paintOp === OPS.eoFill);
        if (!isStroke && !isThinFill) {
          continue;
        }
        const pathPayload = Array.isArray(args[1]) ? (args[1][0] as ArrayLike<number> | undefined) : undefined;
        if (!pathPayload || typeof pathPayload.length !== 'number') continue;

        const ctm = stack[stack.length - 1] ?? baseTransform;
        const ctmScalePt = Math.hypot(ctm[0], ctm[1]) / safeScale;
        const effLineWidthPt = Math.round(curLineWidth * ctmScalePt * 100) / 100;

        let sub: Array<[number, number]> = [];
        let hasCur = false;

        const flushSubpath = (closed: boolean) => {
          if (sub.length < 2) {
            sub = [];
            return;
          }
          if (isStroke) {
            for (let j = 1; j < sub.length; j++) {
              const prev = sub[j - 1]!;
              const curr = sub[j]!;
              pushSegPx(prev[0], prev[1], curr[0], curr[1], effLineWidthPt);
            }
            if (closed && sub.length >= 2) {
              const last = sub[sub.length - 1]!;
              const first = sub[0]!;
              pushSegPx(last[0], last[1], first[0], first[1], effLineWidthPt);
            }
          } else if (isThinFill && sub.length >= 3) {
            const first = sub[0]!;
            const last = sub[sub.length - 1]!;
            if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.01) {
              sub.pop();
            }
            if (sub.length >= 3) {
              const m = sub.length;
              let signedArea2 = 0;
              let perim = 0;
              for (let j = 0; j < m; j++) {
                const a = sub[j]!;
                const b = sub[(j + 1) % m]!;
                signedArea2 += a[0] * b[1] - b[0] * a[1];
                perim += Math.hypot(b[0] - a[0], b[1] - a[1]);
              }
              const trueArea = Math.abs(signedArea2) / 2;
              const thickness = perim > 0 ? (2 * trueArea) / perim : Infinity;
              if (perim >= 5 * safeScale && thickness <= 1.5 * safeScale) {
                const capTol = Math.max(2, thickness * 2.5);
                let capIdx = -1;
                for (let j = 0; j < m; j++) {
                  const a = sub[j]!;
                  const b = sub[(j + 1) % m]!;
                  if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= capTol) {
                    capIdx = (j + 1) % m;
                    break;
                  }
                }
                if (capIdx >= 0) {
                  const sideLineWidthPt = Math.round((thickness / safeScale) * 100) / 100;
                  const halfCount = Math.floor(m / 2) - 1;
                  for (let s = 0; s < halfCount; s++) {
                    const a = sub[(capIdx + s) % m]!;
                    const b = sub[(capIdx + s + 1) % m]!;
                    pushSegPx(a[0], a[1], b[0], b[1], sideLineWidthPt);
                  }
                }
              }
            }
          }
          sub = [];
        };

        for (let k = 0; k < pathPayload.length; ) {
          const op = pathPayload[k++]!;
          if (op === 0 && k + 1 < pathPayload.length) {
            flushSubpath(false);
            const [px, py] = applyAffine(ctm, pathPayload[k++]!, pathPayload[k++]!);
            sub.push([px, py]);
            hasCur = true;
          } else if (op === 1 && k + 1 < pathPayload.length) {
            const [px, py] = applyAffine(ctm, pathPayload[k++]!, pathPayload[k++]!);
            if (hasCur) {
              sub.push([px, py]);
            }
          } else if (op === 2 && k + 5 < pathPayload.length) {
            const [c1x, c1y] = applyAffine(ctm, pathPayload[k++]!, pathPayload[k++]!);
            const [c2x, c2y] = applyAffine(ctm, pathPayload[k++]!, pathPayload[k++]!);
            const [nx, ny] = applyAffine(ctm, pathPayload[k++]!, pathPayload[k++]!);
            if (hasCur && sub.length > 0) {
              const [sx, sy] = sub[sub.length - 1]!;
              if (Math.hypot(nx - sx, ny - sy) > 4 * safeScale) {
                for (const t of [0.25, 0.5, 0.75, 1]) {
                  const u = 1 - t;
                  const bx = u * u * u * sx + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * nx;
                  const by = u * u * u * sy + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ny;
                  sub.push([bx, by]);
                }
              } else {
                sub.push([nx, ny]);
              }
            }
          } else if (op === 3 && k + 3 < pathPayload.length) {
            k += 2;
            const [nx, ny] = applyAffine(ctm, pathPayload[k++]!, pathPayload[k++]!);
            if (hasCur) {
              sub.push([nx, ny]);
            }
          } else if (op === 4) {
            flushSubpath(true);
            hasCur = false;
          } else {
            break;
          }
        }
        flushSubpath(false);
      }
    }

    const withoutDimLines = filterDimensionArrowSegments(rawSegments, renderScale);
    const minKeepLenPx = options.minKeepLenPx ?? 3 * Math.max(0.5, renderScale);
    return withoutDimLines.filter((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= minKeepLenPx);
  } finally {
    await doc.destroy?.();
  }
}

export async function renderSurveyPdfPage(
  pdfInput: Blob | ArrayBuffer | Uint8Array,
  pageNumber: number,
  options: RenderSurveyPdfOptions = {},
): Promise<RenderedSurveyPage> {
  const deps = options.deps ?? defaultDeps;
  const bytes = await toUint8Array(pdfInput);
  const doc = await deps.loadPdfDocument(bytes);

  try {
    const pageCount = Math.max(1, doc.numPages);
    const clampedPage = Math.max(1, Math.min(pageCount, Math.floor(pageNumber)));
    const page = await doc.getPage(clampedPage);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = computeSurveyRenderScale(
      baseViewport.width,
      baseViewport.height,
      options.targetMaxDimensionPx,
    );
    const viewport = page.getViewport({ scale });
    const widthPx = Math.max(1, Math.round(viewport.width));
    const heightPx = Math.max(1, Math.round(viewport.height));

    const canvas = deps.createCanvas(widthPx, heightPx);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context is unavailable for rendering Property Survey PDF.');
    }

    await page.render({
      canvasContext: ctx,
      canvas: canvas as unknown as HTMLCanvasElement,
      viewport,
    }).promise;

    const blob = await canvasToPngBlob(canvas);
    return {
      blob,
      mimeType: 'image/png',
      pageCount,
      pageNumber: clampedPage,
      widthPx,
      heightPx,
      renderScale: scale,
    };
  } finally {
    await doc.destroy?.();
  }
}

export async function readImageDimensions(
  blob: Blob,
): Promise<{ widthPx: number; heightPx: number }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      const dims = { widthPx: bitmap.width, heightPx: bitmap.height };
      bitmap.close();
      return dims;
    } catch {
      // Fallback below
    }
  }
  if (typeof Image !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({
          widthPx: img.naturalWidth || 1600,
          heightPx: img.naturalHeight || 1200,
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ widthPx: 1600, heightPx: 1200 });
      };
      img.src = url;
    });
  }
  return { widthPx: 1600, heightPx: 1200 };
}

export async function processSurveyUpload(
  file: File | Blob,
  options: {
    fileName?: string;
    pageNumber?: number;
    targetMaxDimensionPx?: number;
    deps?: PdfServiceDeps;
  } = {},
): Promise<ProcessedSurveyUpload> {
  const fileName =
    options.fileName ?? (file instanceof File ? file.name : 'property-survey');
  const fileMeta = { type: file.type, name: fileName };

  if (!isSupportedSurveyFile(fileMeta)) {
    throw new Error(
      'Unsupported Property Survey format. Please upload a PNG, JPG, WebP, or PDF file.',
    );
  }

  if (isPdfFile(fileMeta)) {
    const rendered = await renderSurveyPdfPage(file, options.pageNumber ?? 1, {
      targetMaxDimensionPx: options.targetMaxDimensionPx,
      deps: options.deps,
    });
    return {
      sourceType: 'pdf',
      fileName,
      rasterBlob: rendered.blob,
      mimeType: rendered.mimeType,
      pdfBlob: file,
      pageCount: rendered.pageCount,
      selectedPage: rendered.pageNumber,
      widthPx: rendered.widthPx,
      heightPx: rendered.heightPx,
      pdfRenderScale: rendered.renderScale,
    };
  }

  const { blob: normalizedBlob } = await normalizeImageOrientation(file);
  const dims = await readImageDimensions(normalizedBlob);
  return {
    sourceType: 'image',
    fileName,
    rasterBlob: normalizedBlob,
    mimeType: normalizedBlob.type || file.type || 'image/png',
    pageCount: 1,
    selectedPage: 1,
    widthPx: dims.widthPx,
    heightPx: dims.heightPx,
  };
}
