import type { VisionExtractionOutput } from './visionExtraction';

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
  capturedNote?: string;
}

export interface VisionSiteContext {
  propertyName?: string;
  address?: string;
  lotWidthFt?: number;
  lotHeightFt?: number;
  surveyWidthPx?: number;
  surveyHeightPx?: number;
  sitePhotoIds?: Array<{ id: string; title: string }>;
}

export interface VisionExtractionRequestPayload {
  provider: ProviderTargetConfig;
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

export function buildExtractionSystemPrompt(hasSurvey = true): string {
  const coordInstruction = hasSurvey
    ? [
        'Return all 2D point coordinates ("lotBoundary", "obstacles[*].points", "existingFeatures[*].center", "slopeZones[*].points", and "calibration.p1"/"calibration.p2") in normalized image coordinates 0..1000, where (0, 0) is the top-left corner of the Property Survey image and (1000, 1000) is the bottom-right corner.',
        'Set "coordinateSpace": "normalized-1000".',
        'Return linear dimensions ("lotWidthFt", "lotHeightFt", "calibration.knownDistanceFt", "heightFt", "canopyRadiusFt", "trunkRadiusFt") in real-world feet.',
        'If the Property Survey shows a scale bar or a labeled property line dimension, place "calibration.p1" and "calibration.p2" on its endpoints (in 0..1000 coordinates) and put its real-world length in "calibration.knownDistanceFt".',
      ].join(' ')
    : [
        'Set "coordinateSpace": "feet".',
        'Return all 2D point coordinates ("lotBoundary", "obstacles[*].points", "existingFeatures[*].center", "slopeZones[*].points", and "calibration.p1"/"calibration.p2") in real-world feet with origin top-left.',
      ].join(' ');

  return [
    'You are an architectural landscape site analyst for GardenBeaver.',
    'Analyze the uploaded Property Survey and any supporting Site Photos.',
    'Strip extraneous survey clutter such as utility easements, setback lines, surveyor stamps, metes-and-bounds bearings, and topographic contour labels—record their names in "strippedClutter".',
    coordInstruction,
    'Return ONLY a single valid JSON object matching this schema:',
    '{',
    '  "coordinateSpace"?: "normalized-1000" | "feet",',
    '  "propertyName"?: string,',
    '  "address"?: string,',
    '  "latitude"?: number,',
    '  "longitude"?: number,',
    '  "usdaZone"?: integer 3..11,',
    '  "usdaSubzone"?: "a" | "b",',
    '  "lotWidthFt": number > 0,',
    '  "lotHeightFt": number > 0,',
    '  "northAngleDeg": number (-180..360, clockwise from top of survey),',
    '  "calibration"?: { "p1": {"x": number, "y": number}, "p2": {"x": number, "y": number}, "knownDistanceFt": number > 0 },',
    '  "lotBoundary": [{"x": number, "y": number}, ...] (>= 3 points),',
    '  "obstacles": [{ "id"?: string, "name": string, "kind": "house"|"porch"|"hardscape"|"fence", "points": [{"x":number,"y":number},...], "heightFt": number >= 0, "castsShadow"?: boolean, "isFoundation"?: boolean, "isHardscape"?: boolean }],',
    '  "existingFeatures": [{ "id"?: string, "name": string, "kind": "tree"|"shrub"|"perennial"|"existing-bed", "stratum": "Groundcover"|"Perennial"|"Shrub"|"Tree", "center": {"x":number,"y":number}, "canopyRadiusFt": number > 0, "trunkRadiusFt": number >= 0, "heightFt": number > 0, "transmission": "Full Shade"|"Dappled", "sourcePhotoId"?: string, "notes"?: string }],',
    '  "slopeZones": [{ "id"?: string, "name": string, "points": [{"x":number,"y":number},...], "steepness": "Flat"|"Gentle"|"Moderate"|"Steep", "drainage": "Dry"|"Average"|"Wet", "flowAngleDeg": number, "notes"?: string }],',
    '  "strippedClutter": string[]',
    '}',
  ].join('\n');
}

export function buildExtractionUserPrompt(
  siteContext?: VisionSiteContext,
  sitePhotos?: VisionSitePhotoInput[],
): string {
  const lines = ['Extract clean Site Base geometry from the attached Property Survey and Site Photos.'];
  if (siteContext?.propertyName) {
    lines.push(`Current property name hint: ${siteContext.propertyName}`);
  }
  if (siteContext?.address) {
    lines.push(`Current address hint: ${siteContext.address}`);
  }
  if (siteContext?.surveyWidthPx && siteContext?.surveyHeightPx) {
    lines.push(
      `Property Survey image dimensions: ${siteContext.surveyWidthPx} × ${siteContext.surveyHeightPx} px.`,
    );
  }
  if (siteContext?.lotWidthFt && siteContext?.lotHeightFt) {
    lines.push(
      `Estimated canvas bounds: ${siteContext.lotWidthFt} ft wide × ${siteContext.lotHeightFt} ft deep.`,
    );
  }
  if (sitePhotos && sitePhotos.length > 0) {
    lines.push('Attached Site Photos (reference matching sourcePhotoId in existingFeatures):');
    for (const photo of sitePhotos) {
      lines.push(
        `- ${photo.id}: ${photo.title ?? photo.label}${photo.headingDeg !== undefined ? ` (heading ${Math.round(photo.headingDeg)}°)` : ''}${photo.capturedNote ? ` — ${photo.capturedNote}` : ''}`,
      );
    }
  }
  return lines.join('\n');
}

function collectAllImages(payload: VisionExtractionRequestPayload): VisionImageInput[] {
  const images: VisionImageInput[] = [];
  if (payload.surveyImage) {
    images.push(payload.surveyImage);
  }
  if (payload.sitePhotos) {
    for (const photo of payload.sitePhotos) {
      images.push(photo);
    }
  }
  return images;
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

function formatMultimodalRequest(
  provider: Exclude<ProviderTargetConfig, { mode: 'offline-fixture' }>,
  systemPrompt: string,
  userPrompt: string,
  images: VisionImageInput[],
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
      { text: `${systemPrompt}\n\n${userPrompt}` },
      ...images.map((img) => ({
        inline_data: {
          mime_type: img.mimeType,
          data: img.base64Data,
        },
      })),
    ];

    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: {
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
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

export function formatProviderExtractRequest(
  payload: VisionExtractionRequestPayload,
): FormattedUpstreamRequest {
  if (payload.provider.mode === 'offline-fixture') {
    throw new Error('Offline fixture provider runs locally without an upstream HTTP request.');
  }

  const systemPrompt = buildExtractionSystemPrompt(Boolean(payload.surveyImage));
  const userPrompt = buildExtractionUserPrompt(payload.siteContext, payload.sitePhotos);
  const images = collectAllImages(payload);
  return formatMultimodalRequest(payload.provider, systemPrompt, userPrompt, images);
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

export function buildOfflineFixtureExtraction(
  siteContext?: VisionSiteContext,
): VisionExtractionOutput {
  const photos = siteContext?.sitePhotoIds ?? [];
  const photo1Id = photos[0]?.id ?? 'photo-1';
  const photo2Id = photos[1]?.id ?? photos[0]?.id ?? 'photo-2';
  const photo3Id = photos[2]?.id ?? photos[0]?.id ?? 'photo-3';

  return {
    coordinateSpace: 'feet',
    propertyName: siteContext?.propertyName?.trim() || '742 Maplewood Residence (Survey Extracted)',
    address: siteContext?.address?.trim() || '742 Maplewood Dr, Raleigh, NC 27607',
    latitude: 35.78,
    longitude: -78.64,
    usdaZone: 8,
    usdaSubzone: 'a',
    lotWidthFt: 80,
    lotHeightFt: 110,
    northAngleDeg: 18,
    calibration: {
      p1: { x: 4, y: 102 },
      p2: { x: 76, y: 102 },
      knownDistanceFt: 72,
    },
    lotBoundary: [
      { x: 4, y: 4 },
      { x: 76, y: 4 },
      { x: 76, y: 106 },
      { x: 4, y: 106 },
    ],
    obstacles: [
      {
        id: 'obs-extracted-house',
        name: 'Main Residence (2-Story)',
        kind: 'house',
        points: [
          { x: 18, y: 34 },
          { x: 56, y: 34 },
          { x: 56, y: 66 },
          { x: 18, y: 66 },
        ],
        heightFt: 24,
        castsShadow: true,
        isFoundation: true,
      },
      {
        id: 'obs-extracted-porch',
        name: 'Covered Front Porch',
        kind: 'porch',
        points: [
          { x: 25, y: 66 },
          { x: 45, y: 66 },
          { x: 45, y: 73 },
          { x: 25, y: 73 },
        ],
        heightFt: 11,
        castsShadow: true,
        isFoundation: true,
      },
      {
        id: 'obs-extracted-patio',
        name: 'Flagstone Back Patio',
        kind: 'hardscape',
        points: [
          { x: 24, y: 21 },
          { x: 48, y: 21 },
          { x: 48, y: 34 },
          { x: 24, y: 34 },
        ],
        heightFt: 0,
        castsShadow: false,
        isHardscape: true,
      },
      {
        id: 'obs-extracted-driveway',
        name: 'Concrete Driveway',
        kind: 'hardscape',
        points: [
          { x: 56, y: 40 },
          { x: 72, y: 40 },
          { x: 72, y: 106 },
          { x: 56, y: 106 },
        ],
        heightFt: 0,
        castsShadow: false,
        isHardscape: true,
      },
      {
        id: 'obs-extracted-fence-west',
        name: 'West Privacy Fence',
        kind: 'fence',
        points: [
          { x: 4, y: 4 },
          { x: 5.2, y: 4 },
          { x: 5.2, y: 64 },
          { x: 4, y: 64 },
        ],
        heightFt: 6,
        castsShadow: true,
      },
    ],
    existingFeatures: [
      {
        id: 'feat-extracted-maple',
        name: 'Mature Red Maple',
        kind: 'tree',
        stratum: 'Tree',
        center: { x: 18, y: 86 },
        canopyRadiusFt: 14,
        trunkRadiusFt: 1.5,
        heightFt: 34,
        transmission: 'Dappled',
        sourcePhotoId: photo1Id,
        notes: 'Extracted from Property Survey & Site Photo canopy silhouette.',
      },
      {
        id: 'feat-extracted-holly',
        name: 'Foundation Burford Holly',
        kind: 'shrub',
        stratum: 'Shrub',
        center: { x: 22, y: 71 },
        canopyRadiusFt: 3.5,
        trunkRadiusFt: 0.4,
        heightFt: 7,
        transmission: 'Full Shade',
        sourcePhotoId: photo1Id,
        notes: 'Photo-detected evergreen foundation shrub.',
      },
      {
        id: 'feat-extracted-cypress',
        name: 'West Screening Cypress',
        kind: 'tree',
        stratum: 'Tree',
        center: { x: 9, y: 42 },
        canopyRadiusFt: 7.5,
        trunkRadiusFt: 0.8,
        heightFt: 26,
        transmission: 'Full Shade',
        sourcePhotoId: photo2Id,
        notes: 'Detected along west fence line.',
      },
      {
        id: 'feat-extracted-hydrangea',
        name: 'Existing Oakleaf Hydrangea',
        kind: 'shrub',
        stratum: 'Shrub',
        center: { x: 50, y: 27 },
        canopyRadiusFt: 3.2,
        trunkRadiusFt: 0.3,
        heightFt: 5.5,
        transmission: 'Dappled',
        sourcePhotoId: photo3Id,
        notes: 'Photo-detected patio corner shrub.',
      },
    ],
    slopeZones: [
      {
        id: 'slope-extracted-front',
        name: 'Front Yard Street Grade',
        points: [
          { x: 4, y: 74 },
          { x: 76, y: 74 },
          { x: 76, y: 106 },
          { x: 4, y: 106 },
        ],
        steepness: 'Gentle',
        drainage: 'Average',
        flowAngleDeg: 180,
        notes: 'Survey grade arrows indicate gentle drainage toward street.',
      },
      {
        id: 'slope-extracted-rear',
        name: 'Rear Swale Pocket',
        points: [
          { x: 4, y: 4 },
          { x: 76, y: 4 },
          { x: 76, y: 24 },
          { x: 4, y: 24 },
        ],
        steepness: 'Moderate',
        drainage: 'Wet',
        flowAngleDeg: 10,
        notes: 'Low rear corner holds runoff after heavy rain.',
      },
    ],
    strippedClutter: [
      '10 ft Utility & Drainage Easement',
      '25 ft Front Building Setback Line',
      'Registered Land Surveyor Stamp & Seal',
      'Metes & Bounds Bearing Labels (N18°14\'E)',
      '2 ft Topographic Contour Lines',
    ],
  };
}
