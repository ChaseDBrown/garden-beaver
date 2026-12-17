import { describe, expect, it, vi } from 'vitest';
import {
  createVisionProxyMiddleware,
  visionProxyPlugin,
  type ProxyRequest,
  type ProxyResponse,
  type VisionProxyMiddleware,
} from '../../vite-plugin-vision-proxy';

interface MockResResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  json: () => Record<string, unknown>;
}

function createFakeRequest(method: string, url: string) {
  const listeners = new Map<string, Array<(...args: never[]) => void>>();

  const req: ProxyRequest & { emit: (event: string, ...args: unknown[]) => void } = {
    method,
    url,
    headers: { 'content-type': 'application/json' },
    on(event: string, listener: (...args: never[]) => void) {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
      return req;
    },
    emit(event: string, ...args: unknown[]) {
      for (const fn of listeners.get(event) ?? []) {
        (fn as (...a: unknown[]) => void)(...args);
      }
    },
  };

  return req;
}

function runMiddleware(
  middleware: VisionProxyMiddleware,
  method: string,
  url: string,
  body?: unknown,
): Promise<{ nextCalled: boolean; res: MockResResult }> {
  return new Promise((resolve) => {
    const req = createFakeRequest(method, url);
    const headers: Record<string, string> = {};
    const chunks: string[] = [];
    const decoder = new TextDecoder();
    let statusCode = 200;

    const res: ProxyResponse = {
      get statusCode() {
        return statusCode;
      },
      set statusCode(code: number) {
        statusCode = code;
      },
      setHeader(name: string, value: string) {
        headers[name.toLowerCase()] = value;
        return res;
      },
      end(chunk?: string | Uint8Array) {
        if (chunk !== undefined) {
          chunks.push(typeof chunk === 'string' ? chunk : decoder.decode(chunk));
        }
        const rawBody = chunks.join('');
        resolve({
          nextCalled: false,
          res: {
            statusCode,
            headers,
            body: rawBody,
            json: () => JSON.parse(rawBody) as Record<string, unknown>,
          },
        });
      },
    };

    middleware(req, res, () => {
      resolve({
        nextCalled: true,
        res: {
          statusCode,
          headers,
          body: '',
          json: () => ({}),
        },
      });
    });

    queueMicrotask(() => {
      if (body !== undefined) {
        const serialized = typeof body === 'string' ? body : JSON.stringify(body);
        req.emit('data', new TextEncoder().encode(serialized));
      }
      req.emit('end');
    });
  });
}

describe('vite-plugin-vision-proxy companion middleware', () => {
  it('registers middleware in both configureServer and configurePreviewServer and passes non-vision routes through', async () => {
    const plugin = visionProxyPlugin();
    const devUse = vi.fn();
    const previewUse = vi.fn();

    (plugin.configureServer as (server: unknown) => void)?.({
      middlewares: { use: devUse },
    });
    (plugin.configurePreviewServer as (server: unknown) => void)?.({
      middlewares: { use: previewUse },
    });

    expect(devUse).toHaveBeenCalledTimes(1);
    expect(previewUse).toHaveBeenCalledTimes(1);

    const middleware = createVisionProxyMiddleware();
    const passThrough = await runMiddleware(middleware, 'GET', '/src/main.tsx');
    expect(passThrough.nextCalled).toBe(true);
  });

  it('routes /api/vision/extract to Local OpenAI VLM and BYOK Gemini, returning extracted rawText', async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const target = String(url);
      if (target === 'http://127.0.0.1:8080/v1/chat/completions') {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"lotWidthFt":80,"lotHeightFt":110}' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (target.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"lotWidthFt":92}' }] } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const middleware = createVisionProxyMiddleware({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const localResult = await runMiddleware(middleware, 'POST', '/api/vision/extract', {
      provider: {
        mode: 'local-openai',
        endpointUrl: 'http://127.0.0.1:8080/v1',
        model: 'Qwen4-35B-A3B-GGUF',
      },
      surveyImage: {
        id: 'survey-1',
        label: 'Survey',
        mimeType: 'image/png',
        base64Data: 'QUJD',
      },
    });

    expect(localResult.res.statusCode).toBe(200);
    expect(localResult.res.json()).toMatchObject({
      ok: true,
      provider: 'local-openai',
      model: 'Qwen4-35B-A3B-GGUF',
      rawText: '{"lotWidthFt":80,"lotHeightFt":110}',
    });

    const geminiResult = await runMiddleware(middleware, 'POST', '/api/vision/extract', {
      provider: {
        mode: 'byok',
        byokProvider: 'gemini',
        apiKey: 'gem-secret',
        model: 'gemini-3.5-flash-lite',
      },
      surveyImage: {
        id: 'survey-1',
        label: 'Survey',
        mimeType: 'image/png',
        base64Data: 'QUJD',
      },
    });

    expect(geminiResult.res.statusCode).toBe(200);
    expect(geminiResult.res.json()).toMatchObject({
      ok: true,
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      rawText: '{"lotWidthFt":92}',
    });
  });

  it('returns structured HTTP JSON errors for unreachable local VLM, upstream 401, invalid URL, and wrong HTTP method', async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const target = String(url);
      if (target.includes('127.0.0.1:9999')) {
        throw new Error('connect ECONNREFUSED 127.0.0.1:9999');
      }
      return new Response(
        JSON.stringify({ error: { message: 'Invalid API key provided.' } }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      );
    });

    const middleware = createVisionProxyMiddleware({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    // Wrong HTTP method
    const getRes = await runMiddleware(middleware, 'GET', '/api/vision/test');
    expect(getRes.res.statusCode).toBe(405);
    expect(getRes.res.json()).toMatchObject({
      ok: false,
      error: { code: 'METHOD_NOT_ALLOWED' },
    });

    // Unreachable local VLM
    const unreachableRes = await runMiddleware(middleware, 'POST', '/api/vision/test', {
      provider: {
        mode: 'local-openai',
        endpointUrl: 'http://127.0.0.1:9999/v1',
        model: 'Qwen4-35B-A3B-GGUF',
      },
    });
    expect(unreachableRes.res.statusCode).toBe(502);
    expect(unreachableRes.res.json()).toMatchObject({
      ok: false,
      error: {
        code: 'UPSTREAM_UNREACHABLE',
      },
    });

    // Upstream 401 auth failure
    const authFailRes = await runMiddleware(middleware, 'POST', '/api/vision/test', {
      provider: {
        mode: 'byok',
        byokProvider: 'openai',
        apiKey: 'sk-bad',
        model: 'gpt-4.1-mini',
      },
    });
    expect(authFailRes.res.statusCode).toBe(401);
    expect(authFailRes.res.json()).toMatchObject({
      ok: false,
      error: {
        code: 'UPSTREAM_ERROR',
        message: 'Invalid API key provided.',
      },
    });

    // Invalid endpoint URL
    const invalidUrlRes = await runMiddleware(middleware, 'POST', '/api/vision/test', {
      provider: {
        mode: 'local-openai',
        endpointUrl: 'ftp://bad-protocol',
        model: 'Qwen4-35B-A3B-GGUF',
      },
    });
    expect(invalidUrlRes.res.statusCode).toBe(400);
    expect(invalidUrlRes.res.json()).toMatchObject({
      ok: false,
      error: { code: 'INVALID_REQUEST' },
    });
  });

  it('rejects non-loopback local-openai hosts with HTTP 400 unless GARDENBEAVER_ALLOW_REMOTE_LOCAL_VLM=1', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const middleware = createVisionProxyMiddleware({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    vi.stubEnv('GARDENBEAVER_ALLOW_REMOTE_LOCAL_VLM', '');

    try {
      for (const blockedUrl of [
        'http://169.254.169.254/latest/meta-data',
        'http://192.168.1.50:8080/v1',
        'http://example.com:8080/v1',
      ]) {
        const res = await runMiddleware(middleware, 'POST', '/api/vision/test', {
          provider: {
            mode: 'local-openai',
            endpointUrl: blockedUrl,
            model: 'llama3.2',
          },
        });
        expect(res.res.statusCode).toBe(400);
        expect(res.res.json()).toMatchObject({
          ok: false,
          error: { code: 'INVALID_REQUEST' },
        });
        expect(String((res.res.json().error as { message?: string })?.message)).toMatch(
          /loopback|localhost|remote/i,
        );
      }
      expect(fetchMock).not.toHaveBeenCalled();

      // Loopback IPv6 and localhost remain allowed
      for (const allowedUrl of [
        'http://localhost:8080/v1',
        'http://127.0.0.1:8080/v1',
        'http://[::1]:8080/v1',
      ]) {
        const okRes = await runMiddleware(middleware, 'POST', '/api/vision/test', {
          provider: {
            mode: 'local-openai',
            endpointUrl: allowedUrl,
            model: 'llama3.2',
          },
        });
        expect(okRes.res.statusCode).toBe(200);
      }
      expect(fetchMock).toHaveBeenCalledTimes(3);

      // Explicitly allowing remote local VLM bypasses loopback restriction
      vi.stubEnv('GARDENBEAVER_ALLOW_REMOTE_LOCAL_VLM', '1');
      const remoteOk = await runMiddleware(middleware, 'POST', '/api/vision/test', {
        provider: {
          mode: 'local-openai',
          endpointUrl: 'http://192.168.1.50:8080/v1',
          model: 'llama3.2',
        },
      });
      expect(remoteOk.res.statusCode).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('returns HTTP 413 Payload Too Large when request body exceeds maxBodyBytes without calling upstream', async () => {
    const fetchMock = vi.fn();
    const middleware = createVisionProxyMiddleware({
      fetchImpl: fetchMock as unknown as typeof fetch,
      maxBodyBytes: 64,
    });

    const oversized = JSON.stringify({
      provider: { mode: 'offline-fixture' },
      padding: 'x'.repeat(256),
    });

    const result = await runMiddleware(middleware, 'POST', '/api/vision/test', oversized);
    expect(result.res.statusCode).toBe(413);
    expect(result.res.json()).toMatchObject({
      ok: false,
      error: { code: 'PAYLOAD_TOO_LARGE', status: 413 },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
