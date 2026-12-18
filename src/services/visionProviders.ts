import type { SitePhotoAnalysisOutput, VisionExtractionOutput } from './visionExtraction';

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

export function buildLocateLotSystemPrompt(): string {
  return [
    'You are an architectural landscape site analyst for GardenBeaver.',
    'Inspect the full Property Survey sheet and locate ONLY the primary subject property lot.',
    'Coordinate convention: x is ALWAYS horizontal (0 = left edge, 1000 = right edge) and y is ALWAYS vertical (0 = top edge, 1000 = bottom edge). Do NOT swap x and y.',
    'For "lotBoundingBox", enclose ONLY the subject property lot boundary plus its edge dimension labels. Strictly exclude the compass rose, north arrow, title block, legend, notes, graphic scale bar, surveyor stamps/seals, vicinity inset, sheet border, streets, curbs, and neighboring lots.',
    'Read Compass North from the printed north arrow/compass rose as "northAngleDeg" (degrees clockwise from the top edge of the image, -180..360; 0 means North points straight up). If any lot edge has a printed metes-and-bounds bearing (e.g. N 25°58\'00" W along the "left" edge), record it in "lotEdgeBearing".',
    'Record stripped sheet clutter items (compass rose, title block, easements, setbacks, scale bar, stamps, neighboring lots) in "strippedClutter".',
    'Return ONLY a single valid JSON object matching this schema:',
    '{',
    '  "propertyName"?: string,',
    '  "address"?: string,',
    '  "latitude"?: number,',
    '  "longitude"?: number,',
    '  "usdaZone"?: integer 3..11,',
    '  "usdaSubzone"?: "a" | "b",',
    '  "northAngleDeg"?: number (-180..360, clockwise from top edge of sheet),',
    '  "lotEdgeBearing"?: { "edge": "left" | "right" | "top" | "bottom", "bearing": string },',
    '  "scaleText"?: string (e.g. 1" = 20\' or SCALE 1:200),',
    '  "lotBoundingBox": { "xMin": number 0..1000, "yMin": number 0..1000, "xMax": number 0..1000, "yMax": number 0..1000 },',
    '  "strippedClutter": string[]',
    '}',
  ].join('\n');
}

export function buildLocateLotUserPrompt(siteContext?: VisionSiteContext): string {
  const lines = [
    'Locate the subject property lot bounding box, Compass North angle, printed scale, and property address on this Property Survey sheet.',
  ];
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
  return lines.join('\n');
}

export function buildExtractionSystemPrompt(
  hasSurvey = true,
  isCroppedSurvey = false,
  hasGridOverlay = false,
): string {
  const gridInstruction =
    hasSurvey && hasGridOverlay
      ? 'A temporary faint blue 0..1000 Coordinate Grid is overlaid on the image (sub-lines every 25, minor lines every 50, major lines every 100 labeled along the edges). Read exact coordinates directly from those blue lines, and NEVER emit the blue lines as geometry.'
      : '';

  const coordInstruction = hasSurvey
    ? [
        `Return all 2D point coordinates ("lotBoundary", "obstacles[*].points", "existingFeatures[*].center", "slopeZones[*].points", and "calibration.p1"/"calibration.p2") in normalized image coordinates 0..1000${isCroppedSurvey ? ' of the cropped Property Survey image' : ''}.`,
        'Coordinate convention: x is ALWAYS horizontal (0 = left edge, 1000 = right edge) and y is ALWAYS vertical (0 = top edge, 1000 = bottom edge). Do NOT swap x and y.',
        ...(gridInstruction ? [gridInstruction] : []),
        'Set "coordinateSpace": "normalized-1000".',
        'Return linear dimensions ("lotWidthFt", "lotHeightFt", "calibration.knownDistanceFt", "heightFt", "canopyRadiusFt", "trunkRadiusFt") in real-world feet.',
        'For "calibration", place "p1" and "p2" on the endpoints of the LONGEST clearly labeled property line (prefer a printed lot-edge foot dimension over a small graphic scale bar) and put its exact length in "calibration.knownDistanceFt".',
        'Match lot boundary corners precisely to printed property-line dimensions and lot-line intersections.',
        'Explicitly inventory EVERY labeled on-property structure and hardscape inside the lot boundary: main house/dwelling (including L-shapes, bay-window angles, or bump-outs), covered/open porches, decks, garages, sheds, driveways (trace actual width/apron/curves; NEVER overlap a driveway through the house footprint; when a driveway or walkway runs flush along a property line, set its outer edge equal to that property line\'s coordinate instead of offsetting inward), paver/concrete/flagstone patios, concrete/stone walkways and pads, retaining walls (closed thin ~0.8–1.5 ft ribbon polygons following any double-line, U-shaped, or angled wall outline — including front lot-line retaining walls or curbs such as "WALL ON LINE±" drawn along the front property edge — rather than wide solid blocks, kept inside the lot boundary unless explicitly shown straddling it), and fences (dashed or X lines on the property or shared lot edges as closed 4-point thin "fence" rectangle strips; EXCLUDE fences explicitly drawn outside the property line or labeled "FENCE CLEAR" on a neighbor\'s side). Every "obstacles[*].points" array MUST contain at least 3–4 polygon corners — never emit a 2-point line segment.',
        'IGNORE surveyor measurement/dimension lines: thin extension/leader lines with triangular arrowheads at their ends and a numeric setback/dimension label (such as 50.1\', 65.4\', 46.6\', 11.0\', 8.0\') are annotations, NOT driveway boundaries, walkways, or house walls.',
        'Trace every polygon in clean continuous clockwise or counter-clockwise vertex order with NO self-intersecting, bow-tie, or backtracking edges.',
        'Keep labeled areas (such as "PAVER PATIO") strictly inside their own bounded polygon/rectangle — if distinct adjacent unlabeled paved or terraced rectangles sit next to them, emit those separately (e.g. "Rear Terrace" or "Unlabeled Hardscape") rather than merging them.',
        'Sample 6–12 polyline vertices along sweeping or curved edges (curved driveways, curved walkway corners, rounded concrete aprons, rounded retaining wall ends), and preserve angled edges and bay windows.',
        'Anchor house and porch walls using exact printed numeric setbacks from the rear, front, left, and right lot lines (e.g., place a rear wall at rearSetback / lotDepth of the lot depth from the rear lot line) AND populate "setbacks": { "rearFt"?: number, "frontFt"?: number, "leftFt"?: number, "rightFt"?: number } on "house" and "porch" obstacles with ONLY the printed setback dimensions directly measured from each lot edge.',
        'If a lot edge shows a printed metes-and-bounds bearing (e.g. N 25°58\'00" W along the "left" edge), include "lotEdgeBearing": { "edge": "left"|"right"|"top"|"bottom", "bearing": "..." }.',
        'Emit "slopeZones" ONLY when topographic contour lines, spot elevations, or grade arrows are visibly drawn on the Property Survey — never invent a generic slope zone.',
        'Emit "existingFeatures" ONLY for trees, shrubs, or planted beds explicitly drawn or labeled on the Property Survey, and NEVER place one inside a house or porch footprint.',
      ].join(' ')
    : [
        'Set "coordinateSpace": "feet".',
        'Return all 2D point coordinates ("lotBoundary", "obstacles[*].points", "existingFeatures[*].center", "slopeZones[*].points", and "calibration.p1"/"calibration.p2") in real-world feet with origin top-left.',
      ].join(' ');

  return [
    'You are an architectural landscape site analyst for GardenBeaver.',
    'Analyze the uploaded Property Survey to extract clean vector Site Base geometry.',
    'STRICTLY EXCLUDE from "lotBoundary", "obstacles", "existingFeatures", and "slopeZones": any printed compass rose, north arrow, title block, legend, graphic scale bar, notes, signatures, surveyor stamps/seals, vicinity inset, sheet border, utility easements, setback lines, contour labels, public streets/roads/curbs/sidewalks, and neighboring lots or buildings outside the property line. Record stripped items in "strippedClutter".',
    'Include ONLY the subject property lot boundary, on-property Obstacles (house, porch, garage, shed, driveway, patio, walkways, retaining walls, fences), on-property Existing Features (trees, shrubs, perennials, existing beds), and verified Slope Zones.',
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
    '  "scaleText"?: string (e.g. 1" = 30\' or 1/4" = 1\'-0"),',
    '  "lotWidthFt": number > 0,',
    '  "lotHeightFt": number > 0,',
    '  "northAngleDeg": number (-180..360, clockwise from top of survey),',
    '  "lotEdgeBearing"?: { "edge": "left"|"right"|"top"|"bottom", "bearing": string },',
    '  "calibration"?: { "p1": {"x": number, "y": number}, "p2": {"x": number, "y": number}, "knownDistanceFt": number > 0 },',
    '  "lotBoundary": [{"x": number, "y": number}, ...] (>= 3 points),',
    '  "obstacles": [{ "id"?: string, "name": string, "kind": "house"|"porch"|"hardscape"|"fence", "points": [{"x":number,"y":number},...], "heightFt": number >= 0, "setbacks"?: { "rearFt"?: number, "frontFt"?: number, "leftFt"?: number, "rightFt"?: number }, "castsShadow"?: boolean, "isFoundation"?: boolean, "isHardscape"?: boolean }],',
    '  "existingFeatures": [{ "id"?: string, "name": string, "kind": "tree"|"shrub"|"perennial"|"existing-bed", "stratum": "Groundcover"|"Perennial"|"Shrub"|"Tree", "center": {"x":number,"y":number}, "canopyRadiusFt": number > 0, "trunkRadiusFt": number >= 0, "heightFt": number > 0, "transmission": "Full Shade"|"Dappled", "sourcePhotoId"?: string, "notes"?: string }],',
    '  "slopeZones": [{ "id"?: string, "name": string, "points": [{"x":number,"y":number},...], "steepness": "Flat"|"Gentle"|"Moderate"|"Steep", "drainage": "Dry"|"Average"|"Wet", "flowAngleDeg": number, "notes"?: string }],',
    '  "strippedClutter": string[]',
    '}',
  ].join('\n');
}

export function buildExtractionUserPrompt(
  siteContext?: VisionSiteContext,
  _sitePhotos?: VisionSitePhotoInput[],
  hasSurvey = true,
): string {
  const lines = [
    hasSurvey
      ? 'Extract clean Site Base geometry from the attached Property Survey.'
      : 'Extract clean Site Base geometry from the provided site context.',
  ];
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
  if (siteContext?.scaleText) {
    lines.push(`Printed survey scale from sheet: ${siteContext.scaleText}.`);
  }
  if (siteContext?.northAngleDegHint !== undefined) {
    lines.push(
      `Detected Compass North angle from sheet: ${siteContext.northAngleDegHint}° clockwise from top.`,
    );
  }
  if (siteContext?.hasGridOverlay) {
    lines.push(
      'Use the temporary faint blue 0..1000 Coordinate Grid overlay to read exact polygon and setback coordinates.',
    );
  }
  if (!hasSurvey && siteContext?.lotWidthFt && siteContext?.lotHeightFt) {
    lines.push(
      `Estimated canvas bounds: ${siteContext.lotWidthFt} ft wide × ${siteContext.lotHeightFt} ft deep.`,
    );
  }
  return lines.join('\n');
}

export function buildRefineExtractionSystemPrompt(): string {
  return [
    'You are performing a visual quality-control refinement pass for GardenBeaver.',
    'The attached image shows the cropped Property Survey overlaid with a faint blue 0..1000 Coordinate Grid, a green "lotBoundary", and translucent colored draft obstacle polygons labeled #0, #1, #2, ...',
    'Inspect EVERY numbered obstacle against the underlying black survey linework and fix every visual discrepancy:',
    '1. Remove false extensions caused by surveyor dimension lines: thin lines with triangular arrowheads and a measurement label (like 50.1\', 65.4\', 46.6\') are annotations, NOT driveway edges or house walls.',
    '2. Fix self-intersecting, bow-tie, or backtracking polygon loops so every obstacle vertex list walks cleanly in one continuous clockwise or counter-clockwise order.',
    '3. Keep labeled rectangles (like PAVER PATIO) strictly inside their own bounded rectangle; split distinct adjacent unlabeled paved/terraced strips into separate "hardscape" obstacles rather than merging them.',
    '4. Trace curved edges (curved driveway sweeps, rounded walkway corners, rounded concrete aprons, rounded retaining-wall ends) accurately using 6–12 polyline vertices, and preserve angled walls and bay windows.',
    '5. Trace retaining walls as thin closed ribbons (~0.8–1.5 ft thick) following their actual U-shaped, angled, or double-line outline inside the property line (not wide solid blocks), and preserve front lot-line retaining walls/curbs (such as WALL ON LINE±) while keeping outside/neighbor FENCE CLEAR lines excluded.',
    '6. Keep "coordinateSpace": "normalized-1000" (x horizontal 0..1000, y vertical 0..1000), keep "lotBoundary" unchanged, preserve valid "setbacks" on house/porch obstacles, and add any missed on-property structures or drop duplicate/false ones.',
    'Return ONLY a single valid JSON object matching the full Site Base extraction schema ("coordinateSpace": "normalized-1000", "lotWidthFt", "lotHeightFt", "northAngleDeg", "lotBoundary", "obstacles", "existingFeatures", "slopeZones", "strippedClutter").',
  ].join('\n');
}

export function buildRefineExtractionUserPrompt(siteContext?: VisionSiteContext): string {
  const lines = [
    'Visually inspect the numbered draft polygons (#0, #1, #2...) against the Property Survey lines underneath and return the corrected JSON in normalized 0..1000 coordinates.',
  ];
  if (siteContext?.propertyName) {
    lines.push(`Property: ${siteContext.propertyName}`);
  }
  if (siteContext?.surveyWidthPx && siteContext?.surveyHeightPx) {
    lines.push(`Image dimensions: ${siteContext.surveyWidthPx} × ${siteContext.surveyHeightPx} px.`);
  }
  if (siteContext?.scaleText) {
    lines.push(`Printed survey scale: ${siteContext.scaleText}.`);
  }
  if (siteContext?.draftExtractionJson) {
    lines.push(`Pass 2 draft JSON (0..1000 coords) to refine: ${siteContext.draftExtractionJson}`);
  }
  return lines.join('\n');
}

export function buildAnalyzePhotosSystemPrompt(): string {
  return [
    'You are an architectural landscape site analyst for GardenBeaver.',
    'Analyze the attached placed Site Photos together with the already-calibrated Site Base geometry.',
    'The property lotBoundary, dimensions, north angle, and existing structure footprints are LOCKED — NEVER return or modify lotBoundary, dimensions, or new "house" obstacles.',
    'All 2D point coordinates ("newObstacles[*].points", "newExistingFeatures[*].center", "newSlopeZones[*].points") MUST be in real-world FEET matching the provided Site Base bounds (origin top-left, +x east/right, +y south/down).',
    'Using each Site Photo\'s pinned (x, y) location, camera heading (0° = screen top, 90° = right), FOV, and caption:',
    '1. Refine heights (in feet) of existing Obstacles via "heightUpdates" when story count, roof height, fence height, or wall height is visible (reference the exact "obstacleId").',
    '2. Add ONLY missing minor Obstacles (fences, retaining walls, sheds, patios, walkways, decks with kind "fence", "hardscape", or "porch") in "newObstacles" — NEVER emit kind "house", and always represent thin fences/walls as closed 3–4 corner polygons (never 2-point lines).',
    '3. Identify trees, shrubs, perennials, or existing beds visible in the photos in "newExistingFeatures", linking each to its matching "sourcePhotoId", with realistic canopy radii, heights, and centers strictly inside the lotBoundary and OUTSIDE any house footprint.',
    '4. Add observed grading/drainage regions in "newSlopeZones" only where clear slope or drainage cues appear in the photos.',
    'Return ONLY a single valid JSON object matching this schema:',
    '{',
    '  "heightUpdates": [{ "obstacleId": string, "heightFt": number >= 0, "notes"?: string }],',
    '  "newObstacles": [{ "id"?: string, "name": string, "kind": "porch"|"hardscape"|"fence", "points": [{"x":number,"y":number},...], "heightFt": number >= 0, "castsShadow"?: boolean, "isHardscape"?: boolean }],',
    '  "newExistingFeatures": [{ "id"?: string, "name": string, "kind": "tree"|"shrub"|"perennial"|"existing-bed", "stratum": "Groundcover"|"Perennial"|"Shrub"|"Tree", "center": {"x":number,"y":number}, "canopyRadiusFt": number > 0, "trunkRadiusFt": number >= 0, "heightFt": number > 0, "transmission": "Full Shade"|"Dappled", "sourcePhotoId"?: string, "notes"?: string }],',
    '  "newSlopeZones": [{ "id"?: string, "name": string, "points": [{"x":number,"y":number},...], "steepness": "Flat"|"Gentle"|"Moderate"|"Steep", "drainage": "Dry"|"Average"|"Wet", "flowAngleDeg": number, "notes"?: string }]',
    '}',
  ].join('\n');
}

export function buildAnalyzePhotosUserPrompt(
  siteContext?: VisionSiteContext,
  sitePhotos?: VisionSitePhotoInput[],
): string {
  const lines = [
    'Analyze these placed Site Photos against the calibrated Site Base to detect Existing Features, minor Obstacles, Slope Zones, and Obstacle height refinements.',
  ];
  if (siteContext?.propertyName) {
    lines.push(`Property: ${siteContext.propertyName}`);
  }
  if (siteContext?.address) {
    lines.push(`Address: ${siteContext.address}`);
  }
  const summary = siteContext?.existingSiteSummary;
  if (summary) {
    lines.push(`Locked Site Base summary (real-world feet): ${JSON.stringify(summary)}`);
  } else if (siteContext?.lotWidthFt && siteContext?.lotHeightFt) {
    lines.push(`Canvas bounds: ${siteContext.lotWidthFt} ft × ${siteContext.lotHeightFt} ft.`);
  }
  if (sitePhotos && sitePhotos.length > 0) {
    lines.push('Placed Site Photos (in the exact order attached):');
    for (const photo of sitePhotos) {
      const posText = photo.positionFt
        ? `pin (${photo.positionFt.x} ft, ${photo.positionFt.y} ft${photo.exifClamped ? ', clamped to edge' : ''})`
        : 'unpinned';
      const headingText =
        photo.headingDeg !== undefined ? `, heading ${Math.round(photo.headingDeg)}°` : '';
      const fovText = photo.fovDeg !== undefined ? `, FOV ${Math.round(photo.fovDeg)}°` : '';
      const noteText = photo.capturedNote ? ` — ${photo.capturedNote}` : '';
      lines.push(`- ${photo.id} (${photo.title ?? photo.label}): ${posText}${headingText}${fovText}${noteText}`);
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

export function formatProviderExtractRequest(
  payload: VisionExtractionRequestPayload,
): FormattedUpstreamRequest {
  if (payload.provider.mode === 'offline-fixture') {
    throw new Error('Offline fixture provider runs locally without an upstream HTTP request.');
  }

  if (payload.task === 'locate-lot') {
    const systemPrompt = buildLocateLotSystemPrompt();
    const userPrompt = buildLocateLotUserPrompt(payload.siteContext);
    const images = payload.surveyImage ? [payload.surveyImage] : [];
    return formatMultimodalRequest(
      payload.provider,
      systemPrompt,
      userPrompt,
      images,
      payload.mediaResolution,
    );
  }

  if (payload.task === 'refine') {
    const systemPrompt = buildRefineExtractionSystemPrompt();
    const userPrompt = buildRefineExtractionUserPrompt(payload.siteContext);
    const images = payload.surveyImage ? [payload.surveyImage] : [];
    return formatMultimodalRequest(
      payload.provider,
      systemPrompt,
      userPrompt,
      images,
      payload.mediaResolution,
    );
  }

  if (payload.task === 'analyze-photos') {
    const systemPrompt = buildAnalyzePhotosSystemPrompt();
    const userPrompt = buildAnalyzePhotosUserPrompt(payload.siteContext, payload.sitePhotos);
    const images = payload.sitePhotos ? [...payload.sitePhotos] : [];
    return formatMultimodalRequest(
      payload.provider,
      systemPrompt,
      userPrompt,
      images,
      payload.mediaResolution,
    );
  }

  const hasSurvey = Boolean(payload.surveyImage);
  const systemPrompt = buildExtractionSystemPrompt(
    hasSurvey,
    Boolean(payload.siteContext?.isCroppedSurvey),
    Boolean(payload.siteContext?.hasGridOverlay),
  );
  const userPrompt = buildExtractionUserPrompt(
    payload.siteContext,
    payload.sitePhotos,
    hasSurvey,
  );
  const images = collectAllImages(payload);
  return formatMultimodalRequest(
    payload.provider,
    systemPrompt,
    userPrompt,
    images,
    payload.mediaResolution,
  );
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

export function buildOfflineFixturePhotoAnalysis(
  siteContext?: VisionSiteContext,
): SitePhotoAnalysisOutput {
  const photos = siteContext?.sitePhotoIds ?? [];
  const photo1Id = photos[0]?.id ?? 'photo-1';
  const photo2Id = photos[1]?.id ?? photo1Id;
  const summary = siteContext?.existingSiteSummary;
  const firstHouse = summary?.obstacles.find((obs) => obs.kind === 'house') ?? summary?.obstacles[0];
  const lotW = summary?.lotWidthFt ?? siteContext?.lotWidthFt ?? 80;
  const lotH = summary?.lotHeightFt ?? siteContext?.lotHeightFt ?? 100;

  return {
    heightUpdates: firstHouse
      ? [
          {
            obstacleId: firstHouse.id,
            heightFt: Math.max(firstHouse.heightFt, 24),
            notes: 'Confirmed 2-story eave/ridge height from Site Photo perspective.',
          },
        ]
      : [],
    newObstacles: [
      {
        id: 'obs-photo-side-fence',
        name: 'East Wood Privacy Fence',
        kind: 'fence',
        points: [
          { x: Math.max(6, Math.round((lotW - 5.2) * 10) / 10), y: 8 },
          { x: Math.max(7, Math.round((lotW - 4) * 10) / 10), y: 8 },
          { x: Math.max(7, Math.round((lotW - 4) * 10) / 10), y: Math.round(lotH * 0.55) },
          { x: Math.max(6, Math.round((lotW - 5.2) * 10) / 10), y: Math.round(lotH * 0.55) },
        ],
        heightFt: 6,
        castsShadow: true,
        isHardscape: false,
      },
    ],
    newExistingFeatures: [
      {
        id: 'feat-photo-dogwood',
        name: 'Flowering Dogwood',
        kind: 'tree',
        stratum: 'Tree',
        center: {
          x: Math.round(Math.min(lotW - 8, Math.max(8, lotW * 0.22)) * 10) / 10,
          y: Math.round(Math.min(lotH - 8, Math.max(8, lotH * 0.82)) * 10) / 10,
        },
        canopyRadiusFt: 9,
        trunkRadiusFt: 0.7,
        heightFt: 18,
        transmission: 'Dappled',
        sourcePhotoId: photo1Id,
        notes: 'Observed in front yard Site Photo.',
      },
      {
        id: 'feat-photo-azalea-bed',
        name: 'Foundation Azalea Bed',
        kind: 'shrub',
        stratum: 'Shrub',
        center: {
          x: Math.round(Math.min(lotW - 8, Math.max(8, lotW * 0.76)) * 10) / 10,
          y: Math.round(Math.min(lotH - 8, Math.max(8, lotH * 0.78)) * 10) / 10,
        },
        canopyRadiusFt: 4,
        trunkRadiusFt: 0.4,
        heightFt: 5,
        transmission: 'Dappled',
        sourcePhotoId: photo2Id,
        notes: 'Observed along front walk edge in Site Photo.',
      },
    ],
    newSlopeZones: [],
  };
}
