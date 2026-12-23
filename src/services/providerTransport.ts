export type VisionProviderMode = 'offline-fixture' | 'local-openai' | 'byok';

export type ByokProvider = 'gemini' | 'openai' | 'anthropic';

export type ProviderTargetConfig =
  | { mode: 'offline-fixture' }
  | { mode: 'local-openai'; endpointUrl: string; model: string }
  | { mode: 'byok'; byokProvider: ByokProvider; apiKey: string; model: string };

export interface VisionImageInput {
  id: string;
  label: string;
  mimeType: string;
  base64Data: string;
}

export interface VisionSitePhotoInput extends VisionImageInput {
  title?: string;
  headingDeg?: number;
  fovDeg?: number;
  positionFt?: { x: number; y: number };
  exifClamped?: boolean;
  capturedNote?: string;
}

export type VisionExtractionTask = 'locate-lot' | 'extract' | 'refine' | 'analyze-photos';

export type VisionMediaResolution = 'MEDIA_RESOLUTION_HIGH';

export interface ExistingSiteSummaryObstacle {
  id: string;
  name: string;
  kind: string;
  heightFt: number;
  points: Array<{ x: number; y: number }>;
}

export interface ExistingSiteSummaryFeature {
  id: string;
  name: string;
  kind: string;
  center: { x: number; y: number };
}

export interface ExistingSiteSummary {
  lotBoundary: Array<{ x: number; y: number }>;
  lotWidthFt: number;
  lotHeightFt: number;
  northAngleDeg: number;
  obstacles: ExistingSiteSummaryObstacle[];
  existingFeatures: ExistingSiteSummaryFeature[];
  slopeZones: Array<{ id: string; name: string }>;
}

export interface VisionSiteContext {
  propertyName?: string;
  address?: string;
  lotWidthFt?: number;
  lotHeightFt?: number;
  surveyWidthPx?: number;
  surveyHeightPx?: number;
  scaleText?: string;
  northAngleDegHint?: number;
  isCroppedSurvey?: boolean;
  hasGridOverlay?: boolean;
  draftExtractionJson?: string;
  existingSiteSummary?: ExistingSiteSummary;
  sitePhotoIds?: Array<{ id: string; title: string }>;
}

export interface VisionExtractionRequestPayload {
  provider: ProviderTargetConfig;
  task?: VisionExtractionTask;
  mediaResolution?: VisionMediaResolution;
  surveyImage?: VisionImageInput;
  sitePhotos?: VisionSitePhotoInput[];
  siteContext?: VisionSiteContext;
}

export interface VisionTestRequestPayload {
  provider: ProviderTargetConfig;
}

export interface VisionPlantLookupRequestPayload {
  provider: ProviderTargetConfig;
  query: string;
}

export interface FormattedUpstreamRequest {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: unknown;
}

export function normalizeOpenAiEndpoint(rawUrl: string): {
  chatCompletionsUrl: string;
  modelsUrl: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Local VLM endpoint URL is required.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid endpoint URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Local VLM endpoint URL must use http:// or https://.');
  }

  let cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (cleanPath.endsWith('/chat/completions')) {
    cleanPath = cleanPath.slice(0, -'/chat/completions'.length);
  }
  if (!cleanPath.endsWith('/v1')) {
    cleanPath = `${cleanPath}/v1`;
  }

  const base = `${parsed.origin}${cleanPath}`;
  return {
    chatCompletionsUrl: `${base}/chat/completions`,
    modelsUrl: `${base}/models`,
  };
}

function formatOpenAiChatBody(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  images: VisionImageInput[],
  includeResponseFormat: boolean,
): Record<string, unknown> {
  const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: userPrompt }];
  for (const img of images) {
    userContent.push({
      type: 'image_url',
      image_url: {
        url: `data:${img.mimeType};base64,${img.base64Data}`,
      },
    });
  }

  const body: Record<string, unknown> = {
    model,
    temperature: 0.1,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
  };

  if (includeResponseFormat) {
    body.response_format = { type: 'json_object' };
  }

  return body;
}

export function formatMultimodalRequest(
  provider: Exclude<ProviderTargetConfig, { mode: 'offline-fixture' }>,
  systemPrompt: string,
  userPrompt: string,
  images: VisionImageInput[],
  mediaResolution?: VisionMediaResolution,
): FormattedUpstreamRequest {
  if (provider.mode === 'local-openai') {
    const { chatCompletionsUrl } = normalizeOpenAiEndpoint(provider.endpointUrl);
    if (!provider.model.trim()) {
      throw new Error('Local VLM model name is required.');
    }
    return {
      url: chatCompletionsUrl,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: formatOpenAiChatBody(provider.model.trim(), systemPrompt, userPrompt, images, false),
    };
  }

  const apiKey = provider.apiKey.trim();
  const model = provider.model.trim();
  if (!apiKey) {
    throw new Error(`API key is required for ${provider.byokProvider}.`);
  }
  if (!model) {
    throw new Error(`Model name is required for ${provider.byokProvider}.`);
  }

  if (provider.byokProvider === 'openai') {
    return {
      url: 'https://api.openai.com/v1/chat/completions',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: formatOpenAiChatBody(model, systemPrompt, userPrompt, images, true),
    };
  }

  if (provider.byokProvider === 'gemini') {
    const parts: Array<Record<string, unknown>> = [
      ...images.map((img) => ({
        inline_data: {
          mime_type: img.mimeType,
          data: img.base64Data,
        },
      })),
      { text: userPrompt },
    ];

    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: {
        system_instruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          ...(mediaResolution ? { mediaResolution } : {}),
        },
      },
    };
  }

  // Anthropic Messages API
  const content: Array<Record<string, unknown>> = [
    ...images.map((img) => ({
      type: 'image',
      source: {
        type: 'base64',
        media_type: img.mimeType,
        data: img.base64Data,
      },
    })),
    { type: 'text', text: userPrompt },
  ];

  return {
    url: 'https://api.anthropic.com/v1/messages',
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: {
      model,
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: 'user', content }],
    },
  };
}

export function formatProviderPlantLookupRequest(
  payload: VisionPlantLookupRequestPayload,
): FormattedUpstreamRequest {
  if (payload.provider.mode === 'offline-fixture') {
    throw new Error('Offline fixture provider runs locally without an upstream HTTP request.');
  }
  const systemPrompt =
    'You are a horticultural database assistant. Return ONLY valid JSON with fields: commonName, botanicalName, code (3 uppercase letters), stratum ("Groundcover"|"Perennial"|"Shrub"|"Tree"), foliage ("Evergreen"|"Deciduous"), matureWidthFt, yearOneWidthFt, matureHeightFt, sunMinHours, sunMaxHours, zoneMin, zoneMax, moisture (array of "Dry"|"Medium"|"Wet"), bloomSeason, bloomColor (hex), foliageColor (hex), notes.';
  const userPrompt = `Look up North American landscape Plant Species attributes for: "${payload.query.trim()}"`;
  return formatMultimodalRequest(payload.provider, systemPrompt, userPrompt, []);
}

export function formatProviderTestRequest(
  payload: VisionTestRequestPayload,
): FormattedUpstreamRequest {
  const { provider } = payload;
  if (provider.mode === 'offline-fixture') {
    throw new Error('Offline fixture provider runs locally without an upstream HTTP request.');
  }

  if (provider.mode === 'local-openai') {
    const { modelsUrl } = normalizeOpenAiEndpoint(provider.endpointUrl);
    if (!provider.model.trim()) {
      throw new Error('Local VLM model name is required.');
    }
    return {
      url: modelsUrl,
      method: 'GET',
      headers: {},
    };
  }

  const apiKey = provider.apiKey.trim();
  const model = provider.model.trim();
  if (!apiKey) {
    throw new Error(`API key is required for ${provider.byokProvider}.`);
  }
  if (!model) {
    throw new Error(`Model name is required for ${provider.byokProvider}.`);
  }

  if (provider.byokProvider === 'openai') {
    return {
      url: 'https://api.openai.com/v1/models',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    };
  }

  if (provider.byokProvider === 'gemini') {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`,
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
      },
    };
  }

  return {
    url: 'https://api.anthropic.com/v1/models',
    method: 'GET',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
  };
}

export function extractTextFromProviderResponse(
  providerKind: 'local-openai' | ByokProvider,
  responseBody: unknown,
): string {
  if (!responseBody || typeof responseBody !== 'object') {
    throw new Error('Upstream provider returned a non-object response.');
  }

  const body = responseBody as Record<string, unknown>;

  if (providerKind === 'local-openai' || providerKind === 'openai') {
    const choices = body.choices;
    if (Array.isArray(choices) && choices.length > 0) {
      const msg = (choices[0] as Record<string, unknown>)?.message as
        | Record<string, unknown>
        | undefined;
      if (typeof msg?.content === 'string') {
        return msg.content;
      }
      if (Array.isArray(msg?.content)) {
        const text = msg.content
          .map((part) =>
            part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string'
              ? ((part as Record<string, unknown>).text as string)
              : '',
          )
          .join('');
        if (text) return text;
      }
    }
    throw new Error('OpenAI-compatible response did not contain choices[0].message.content.');
  }

  if (providerKind === 'gemini') {
    const candidates = body.candidates;
    if (Array.isArray(candidates) && candidates.length > 0) {
      const content = (candidates[0] as Record<string, unknown>)?.content as
        | Record<string, unknown>
        | undefined;
      const parts = content?.parts;
      if (Array.isArray(parts)) {
        const text = parts
          .filter(
            (p): p is Record<string, unknown> =>
              Boolean(p) && typeof p === 'object' && (p as Record<string, unknown>).thought !== true,
          )
          .map((p) => (typeof p.text === 'string' ? p.text : ''))
          .join('');
        if (text) return text;
      }
    }
    throw new Error('Gemini response did not contain candidates[0].content.parts text.');
  }

  // Anthropic
  const contentBlocks = body.content;
  if (Array.isArray(contentBlocks)) {
    const text = contentBlocks
      .map((block) =>
        block &&
        typeof block === 'object' &&
        (block as Record<string, unknown>).type === 'text' &&
        typeof (block as Record<string, unknown>).text === 'string'
          ? ((block as Record<string, unknown>).text as string)
          : '',
      )
      .join('');
    if (text) return text;
  }
  throw new Error('Anthropic response did not contain text content blocks.');
}
