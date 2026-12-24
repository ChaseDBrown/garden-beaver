import { describe, expect, it, vi } from 'vitest';
import {
  createVisionProxyMiddleware,
  type ProxyRequest,
  type ProxyResponse,
} from '../../vite-plugin-vision-proxy';
import { lookupPlantSpeciesSpecs, lookupPlantSpeciesWithAi } from './plantLookup';
import { getDefaultVisionSettings } from './appPrefs';

function createMiddlewareFetch(upstreamFetchImpl: typeof fetch): typeof fetch {
  const middleware = createVisionProxyMiddleware({ fetchImpl: upstreamFetchImpl });

  return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    const rawBody = typeof init?.body === 'string' ? init.body : '';

    return new Promise<Response>((resolve, reject) => {
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
      const req: ProxyRequest = {
        method,
        url,
        headers: { 'content-type': 'application/json' },
        on(event: string, listener: (...args: never[]) => void) {
          const list = listeners.get(event) ?? [];
          list.push(listener as (...args: unknown[]) => void);
          listeners.set(event, list);
          return req;
        },
      };

      const headers: Record<string, string> = {};
      const chunks: Uint8Array[] = [];
      const res: ProxyResponse = {
        statusCode: 200,
        setHeader(name: string, value: string) {
          headers[name.toLowerCase()] = value;
        },
        end(chunk?: string | Uint8Array) {
          if (typeof chunk === 'string') {
            chunks.push(new TextEncoder().encode(chunk));
          } else if (chunk) {
            chunks.push(chunk);
          }
          const totalLength = chunks.reduce((sum, item) => sum + item.byteLength, 0);
          const bodyBytes = new Uint8Array(totalLength);
          let offset = 0;
          for (const item of chunks) {
            bodyBytes.set(item, offset);
            offset += item.byteLength;
          }
          resolve(
            new Response(bodyBytes, {
              status: res.statusCode,
              headers,
            }),
          );
        },
      };

      middleware(req, res, () => {
        reject(new Error(`Unhandled route in vision proxy middleware: ${method} ${url}`));
      });

      queueMicrotask(() => {
        if (rawBody) {
          const encoded = new TextEncoder().encode(rawBody);
          for (const fn of listeners.get('data') ?? []) {
            fn(encoded);
          }
        }
        for (const fn of listeners.get('end') ?? []) {
          fn();
        }
      });
    });
  }) as typeof fetch;
}

describe('plantLookup <-> visionProxyPlugin contract', () => {
  it('routes local-openai lookup through POST /api/vision/plant-lookup and parses 3-letter code', async () => {
    const upstreamFetch = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe('http://127.0.0.1:8080/v1/chat/completions');
      const parsedBody = JSON.parse(String(init?.body)) as {
        model: string;
        messages: Array<{ content: string }>;
      };
      expect(parsedBody.model).toBe('Qwen4-35B-A3B-GGUF');
      expect(parsedBody.messages.map((m) => m.content).join('\n')).toContain('code');

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  code: 'OAK',
                  commonName: 'Oakleaf Hydrangea',
                  botanicalName: 'Hydrangea quercifolia',
                  stratum: 'Shrub',
                  foliage: 'Deciduous',
                  matureWidthFt: 7,
                  yearOneWidthFt: 2.5,
                  matureHeightFt: 6,
                  sunMinHours: 3,
                  sunMaxHours: 6,
                  zoneMin: 5,
                  zoneMax: 9,
                  moisture: ['Medium'],
                  bloomSeason: 'Summer',
                  bloomColor: '#f5efe6',
                  foliageColor: '#3f6f44',
                  notes: 'Exfoliating bark and fall color.',
                }),
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    });

    const settings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai' as const,
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    };

    const result = await lookupPlantSpeciesSpecs('Zzyzx Hydrangea', {
      visionSettings: settings,
      fetchFn: createMiddlewareFetch(upstreamFetch),
    });

    expect(upstreamFetch).toHaveBeenCalledTimes(1);
    expect(result.source).toBe('ai-provider');
    expect(result.warning).toBeUndefined();
    expect(result.draft.code).toBe('OAK');
    expect(result.draft.botanicalName).toBe('Hydrangea quercifolia');
  });

  it('short-circuits exact Starter Catalog matches before calling the proxy, unless forced via lookupPlantSpeciesWithAi', async () => {
    const upstreamFetch = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  commonName: 'Oakleaf Hydrangea',
                  botanicalName: 'Hydrangea quercifolia',
                  code: 'OHY',
                  stratum: 'Shrub',
                  foliage: 'Deciduous',
                  matureWidthFt: 7,
                  yearOneWidthFt: 2.5,
                  matureHeightFt: 6,
                  sunMinHours: 3,
                  sunMaxHours: 6,
                  zoneMin: 5,
                  zoneMax: 9,
                  moisture: ['Medium'],
                  bloomSeason: 'Summer',
                  bloomColor: '#FFFFFF',
                  foliageColor: '#3E6B42',
                  notes: 'AI override result.',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const settings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai' as const,
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    };

    const localRes = await lookupPlantSpeciesSpecs("Oakleaf Hydrangea 'Alice'", {
      visionSettings: settings,
      fetchFn: createMiddlewareFetch(upstreamFetch),
    });
    expect(localRes.source).toBe('catalog-match');
    expect(upstreamFetch).not.toHaveBeenCalled();

    const forcedRes = await lookupPlantSpeciesWithAi("Oakleaf Hydrangea 'Alice'", {
      visionSettings: settings,
      fetchFn: createMiddlewareFetch(upstreamFetch),
    });
    expect(forcedRes.ok).toBe(true);
    expect(upstreamFetch).toHaveBeenCalledTimes(1);
    if (forcedRes.ok) {
      expect(forcedRes.draft.notes).toBe('AI override result.');
    }
  });

  it('surfaces a warning and falls back when upstream proxy returns HTTP 502', async () => {
    const upstreamFetch = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ error: { message: 'Upstream unavailable' } }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const settings = {
      ...getDefaultVisionSettings(),
      mode: 'local-openai' as const,
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    };

    const result = await lookupPlantSpeciesSpecs('Unlisted Midnight Fern', {
      visionSettings: settings,
      fetchFn: createMiddlewareFetch(upstreamFetch),
    });

    expect(result.source).toBe('offline-heuristic');
    expect(result.warning).toMatch(/502|Upstream unavailable/i);
  });
});
