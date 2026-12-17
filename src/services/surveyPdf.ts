import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { normalizeImageOrientation } from '../utils/imageProcessing';

let workerConfigured = false;

function ensurePdfWorkerConfigured(): void {
  if (!workerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerConfigured = true;
  }
}

export const SUPPORTED_SURVEY_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export interface PdfViewportLike {
  width: number;
  height: number;
}

export interface PdfPageLike {
  getViewport: (params: { scale: number }) => PdfViewportLike;
  render: (params: {
    canvasContext: CanvasRenderingContext2D;
    canvas?: HTMLCanvasElement;
    viewport: PdfViewportLike;
  }) => { promise: Promise<void> };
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
}

const defaultDeps: PdfServiceDeps = {
  loadPdfDocument: async (data: Uint8Array) => {
    ensurePdfWorkerConfigured();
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
