import type { Connect, Plugin } from 'vite';
import {
  buildOfflineFixtureExtraction,
  buildOfflineFixturePhotoAnalysis,
} from './src/services/offlineFixtures';
import {
  extractTextFromProviderResponse,
  formatProviderPlantLookupRequest,
  formatProviderTestRequest,
  type ByokProvider,
  type ProviderTargetConfig,
  type VisionExtractionRequestPayload,
  type VisionPlantLookupRequestPayload,
  type VisionTestRequestPayload,
} from './src/services/providerTransport';
import { formatProviderExtractRequest } from './src/services/visionProviders';

export interface ProxyRequest {
  url?: string;
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  on(event: 'data', listener: (chunk: Uint8Array | string) => void): unknown;
  on(event: 'end', listener: () => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
}

export interface ProxyResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(chunk?: string | Uint8Array): unknown;
}

export type ProxyNext = (err?: unknown) => void;

export type VisionProxyMiddleware = (
  req: ProxyRequest,
  res: ProxyResponse,
  next: ProxyNext,
) => void;

export interface VisionProxyOptions {
  fetchImpl?: typeof fetch;
  maxBodyBytes?: number;
  enableLogging?: boolean;
}

const VISION_ROUTES = new Set([
  '/api/vision/extract',
  '/api/vision/test',
  '/api/vision/plant-lookup',
]);

const DEFAULT_MAX_BODY_BYTES = 25 * 1024 * 1024;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

class PayloadTooLargeError extends Error {
  readonly status = 413 as const;

  constructor(maxBytes: number) {
    super(`Request payload exceeds ${maxBytes} bytes limit.`);
    this.name = 'PayloadTooLargeError';
  }
}

function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

function getProcessEnv(): Record<string, string | undefined> | undefined {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
}

function assertAllowedLocalUpstreamUrl(rawUrl: string): void {
  if (getProcessEnv()?.GARDENBEAVER_ALLOW_REMOTE_LOCAL_VLM === '1') {
    return;
  }
  const parsed = new URL(rawUrl);
  if (!isLoopbackHostname(parsed.hostname)) {
    throw new Error(
      `Local VLM endpoint host "${parsed.hostname}" is not a loopback address. Use localhost, 127.0.0.1, or [::1], or set GARDENBEAVER_ALLOW_REMOTE_LOCAL_VLM=1 to allow remote hosts.`,
    );
  }
}

function sendJson(res: ProxyResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

function sendProxyError(
  res: ProxyResponse,
  statusCode: number,
  code: string,
  message: string,
  provider?: string,
): void {
  sendJson(res, statusCode, {
    ok: false,
    error: {
      code,
      status: statusCode,
      message,
      ...(provider ? { provider } : {}),
    },
  });
}

function getUpstreamProviderLabel(
  provider: Exclude<ProviderTargetConfig, { mode: 'offline-fixture' }>,
): 'local-openai' | ByokProvider {
  if (provider.mode === 'local-openai') return 'local-openai';
  return provider.byokProvider;
}

function getProviderModel(provider: ProviderTargetConfig): string {
  if (provider.mode === 'offline-fixture') return 'deterministic-fixture-v1';
  return provider.model;
}

function readJsonBody(
  req: ProxyRequest,
  maxBytes: number,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let exceeded = false;
    let settled = false;

    req.on('data', (chunk: Uint8Array | string) => {
      if (exceeded || settled) return;
      const bytes =
        typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk;
      totalBytes += bytes.byteLength;
      if (totalBytes > maxBytes) {
        exceeded = true;
        chunks.length = 0;
        settled = true;
        reject(new PayloadTooLargeError(maxBytes));
        return;
      }
      chunks.push(bytes);
    });

    req.on('end', () => {
      if (exceeded || settled) return;
      settled = true;
      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const raw = new TextDecoder().decode(combined).trim();
      if (!raw) {
        reject(new Error('Request body must be a JSON object.'));
        return;
      }
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('Request body must be a JSON object.'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new Error('Request body contains invalid JSON.'));
      }
    });

    req.on('error', (err: Error) => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      reject(err);
    });
  });
}

function extractUpstreamErrorMessage(rawText: string, status: number): string {
  if (!rawText.trim()) {
    return `Upstream provider responded with HTTP ${status}.`;
  }
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const nestedError = parsed.error as Record<string, unknown> | undefined;
    if (typeof nestedError?.message === 'string' && nestedError.message.trim()) {
      return nestedError.message;
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message;
    }
  } catch {
    // Fall back to plain text excerpt
  }
  return rawText.slice(0, 300);
}

function isValidProviderConfig(value: unknown): value is ProviderTargetConfig {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (obj.mode === 'offline-fixture') return true;
  if (obj.mode === 'local-openai') {
    return typeof obj.endpointUrl === 'string' && typeof obj.model === 'string';
  }
  if (obj.mode === 'byok') {
    return (
      (obj.byokProvider === 'gemini' ||
        obj.byokProvider === 'openai' ||
        obj.byokProvider === 'anthropic') &&
      typeof obj.apiKey === 'string' &&
      typeof obj.model === 'string'
    );
  }
  return false;
}

export function createVisionProxyMiddleware(
  options: VisionProxyOptions = {},
): VisionProxyMiddleware {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const logEnabled = options.enableLogging ?? !getProcessEnv()?.VITEST;

  return (req, res, next) => {
    const pathname = (req.url ?? '').split('?')[0] ?? '';
    if (!VISION_ROUTES.has(pathname)) {
      next();
      return;
    }

    if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
      sendProxyError(
        res,
        405,
        'METHOD_NOT_ALLOWED',
        `Method ${req.method ?? 'GET'} not allowed; use POST.`,
      );
      return;
    }

    void (async () => {
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req, maxBodyBytes);
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          sendProxyError(res, err.status, 'PAYLOAD_TOO_LARGE', err.message);
          return;
        }
        sendProxyError(
          res,
          400,
          'INVALID_REQUEST',
          err instanceof Error ? err.message : 'Invalid request body.',
        );
        return;
      }

      if (!isValidProviderConfig(body.provider)) {
        sendProxyError(
          res,
          400,
          'INVALID_REQUEST',
          'Missing or invalid provider configuration.',
        );
        return;
      }

      const provider = body.provider;
      const model = getProviderModel(provider);

      if (provider.mode === 'offline-fixture') {
        if (pathname === '/api/vision/test') {
          sendJson(res, 200, {
            ok: true,
            provider: 'offline-fixture',
            model,
            latencyMs: 1,
            message: 'Offline deterministic fixture provider is ready.',
          });
          return;
        }
        if (pathname === '/api/vision/extract') {
          const siteContext = body.siteContext as VisionExtractionRequestPayload['siteContext'];
          const fixture =
            body.task === 'analyze-photos'
              ? buildOfflineFixturePhotoAnalysis(siteContext)
              : buildOfflineFixtureExtraction(siteContext);
          sendJson(res, 200, {
            ok: true,
            provider: 'offline-fixture',
            model,
            rawText: JSON.stringify(fixture),
          });
          return;
        }
        sendProxyError(
          res,
          400,
          'INVALID_REQUEST',
          'Plant lookup requires a configured Local VLM or BYOK provider.',
          'offline-fixture',
        );
        return;
      }

      const providerLabel = getUpstreamProviderLabel(provider);

      let upstream: ReturnType<typeof formatProviderTestRequest>;
      try {
        if (pathname === '/api/vision/test') {
          upstream = formatProviderTestRequest({
            provider,
          } satisfies VisionTestRequestPayload);
        } else if (pathname === '/api/vision/plant-lookup') {
          if (typeof body.query !== 'string' || !body.query.trim()) {
            sendProxyError(
              res,
              400,
              'INVALID_REQUEST',
              'Plant lookup query is required.',
              providerLabel,
            );
            return;
          }
          upstream = formatProviderPlantLookupRequest({
            provider,
            query: body.query,
          } satisfies VisionPlantLookupRequestPayload);
        } else {
          const task =
            body.task === 'locate-lot' ||
            body.task === 'extract' ||
            body.task === 'refine' ||
            body.task === 'analyze-photos'
              ? body.task
              : undefined;
          const mediaResolution =
            body.mediaResolution === 'MEDIA_RESOLUTION_HIGH'
              ? body.mediaResolution
              : undefined;
          upstream = formatProviderExtractRequest({
            provider,
            task,
            mediaResolution,
            surveyImage: body.surveyImage as VisionExtractionRequestPayload['surveyImage'],
            sitePhotos: body.sitePhotos as VisionExtractionRequestPayload['sitePhotos'],
            siteContext: body.siteContext as VisionExtractionRequestPayload['siteContext'],
          });
        }
        if (provider.mode === 'local-openai') {
          assertAllowedLocalUpstreamUrl(upstream.url);
        }
      } catch (err) {
        sendProxyError(
          res,
          400,
          'INVALID_REQUEST',
          err instanceof Error ? err.message : 'Invalid provider request parameters.',
          providerLabel,
        );
        return;
      }

      const timeoutMs = pathname === '/api/vision/test' ? 15_000 : 120_000;
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();

      try {
        const upstreamRes = await fetchImpl(upstream.url, {
          method: upstream.method,
          headers: upstream.headers,
          body: upstream.body !== undefined ? JSON.stringify(upstream.body) : undefined,
          signal: controller.signal,
        });

        const rawUpstreamText = await upstreamRes.text();
        const latencyMs = Math.max(1, Date.now() - startedAt);

        if (!upstreamRes.ok) {
          const message = extractUpstreamErrorMessage(rawUpstreamText, upstreamRes.status);
          if (logEnabled) {
            console.warn(
              `[vision-proxy] ${pathname} ${providerLabel}/${model} -> HTTP ${upstreamRes.status} (${latencyMs}ms): ${message}`,
            );
          }
          sendProxyError(
            res,
            upstreamRes.status >= 400 ? upstreamRes.status : 502,
            'UPSTREAM_ERROR',
            message,
            providerLabel,
          );
          return;
        }

        if (pathname === '/api/vision/test') {
          sendJson(res, 200, {
            ok: true,
            provider: providerLabel,
            model,
            latencyMs,
            message: `Connected to ${providerLabel} (${model}).`,
          });
          return;
        }

        let parsedUpstreamJson: unknown;
        try {
          parsedUpstreamJson = JSON.parse(rawUpstreamText);
        } catch {
          sendProxyError(
            res,
            502,
            'INVALID_UPSTREAM_RESPONSE',
            'Upstream vision provider returned non-JSON HTTP body.',
            providerLabel,
          );
          return;
        }

        const rawText = extractTextFromProviderResponse(providerLabel, parsedUpstreamJson);
        if (logEnabled) {
          const taskLabel = typeof body.task === 'string' ? ` task=${body.task}` : '';
          console.info(
            `[vision-proxy] ${pathname}${taskLabel} ${providerLabel}/${model} -> 200 (${latencyMs}ms, ${rawText.length} chars)`,
          );
        }
        sendJson(res, 200, {
          ok: true,
          provider: providerLabel,
          model,
          rawText,
        });
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        sendProxyError(
          res,
          isAbort ? 504 : 502,
          isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE',
          isAbort
            ? `Timed out waiting for ${providerLabel} endpoint.`
            : err instanceof Error
              ? `Could not reach ${providerLabel}: ${err.message}`
              : `Could not reach ${providerLabel}.`,
          providerLabel,
        );
      } finally {
        clearTimeout(timeoutHandle);
      }
    })();
  };
}

export function visionProxyPlugin(options: VisionProxyOptions = {}): Plugin {
  const middleware = createVisionProxyMiddleware(options);
  return {
    name: 'garden-beaver-vision-proxy',
    configureServer(server) {
      server.middlewares.use(middleware as unknown as Connect.NextHandleFunction);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware as unknown as Connect.NextHandleFunction);
    },
  };
}
