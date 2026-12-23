import { describe, expect, it } from 'vitest';
import {
  extractTextFromProviderResponse,
  formatProviderPlantLookupRequest,
  formatProviderTestRequest,
  normalizeOpenAiEndpoint,
} from './providerTransport';
import { formatProviderExtractRequest } from './visionProviders';

describe('visionProviders adapter request and response formatting', () => {
  it('normalizes local OpenAI-compatible URLs and rejects unsafe protocols', () => {
    expect(normalizeOpenAiEndpoint('http://127.0.0.1:8080')).toEqual({
      chatCompletionsUrl: 'http://127.0.0.1:8080/v1/chat/completions',
      modelsUrl: 'http://127.0.0.1:8080/v1/models',
    });
    expect(normalizeOpenAiEndpoint('http://localhost:11434/v1/')).toEqual({
      chatCompletionsUrl: 'http://localhost:11434/v1/chat/completions',
      modelsUrl: 'http://localhost:11434/v1/models',
    });
    expect(normalizeOpenAiEndpoint('http://localhost:8080/v1/chat/completions')).toEqual({
      chatCompletionsUrl: 'http://localhost:8080/v1/chat/completions',
      modelsUrl: 'http://localhost:8080/v1/models',
    });

    expect(() => normalizeOpenAiEndpoint('file:///etc/passwd')).toThrow(/http/i);
    expect(() => normalizeOpenAiEndpoint('not-a-url')).toThrow();
  });

  it('formats multimodal extraction requests and extracts text across Local OpenAI, OpenAI, Gemini, and Anthropic', () => {
    const surveyImage = {
      id: 'survey-1',
      label: 'Property Survey',
      mimeType: 'image/png',
      base64Data: 'QUJDRA==',
    };
    const sitePhotos = [
      {
        id: 'photo-1',
        label: 'Front Yard',
        title: 'Front Maple',
        headingDeg: 18,
        mimeType: 'image/jpeg',
        base64Data: 'RUZHSA==',
      },
    ];

    // 1. Local OpenAI-compatible VLM
    const localReq = formatProviderExtractRequest({
      provider: {
        mode: 'local-openai',
        endpointUrl: 'http://127.0.0.1:8080/v1',
        model: 'Qwen4-35B-A3B-GGUF',
      },
      surveyImage,
      sitePhotos,
    });
    expect(localReq.url).toBe('http://127.0.0.1:8080/v1/chat/completions');
    expect(localReq.body).toMatchObject({
      model: 'Qwen4-35B-A3B-GGUF',
    });
    expect(
      extractTextFromProviderResponse('local-openai', {
        choices: [{ message: { content: '{"lotWidthFt":80}' } }],
      }),
    ).toBe('{"lotWidthFt":80}');

    // 2. BYOK OpenAI
    const openaiReq = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'openai',
        apiKey: 'sk-test-123',
        model: 'gpt-4.1-mini',
      },
      surveyImage,
    });
    expect(openaiReq.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(openaiReq.headers.Authorization).toBe('Bearer sk-test-123');

    // 3. BYOK Gemini
    const geminiReq = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'gemini',
        apiKey: 'gem-key-456',
        model: 'gemini-3.5-flash-lite',
      },
      surveyImage,
      sitePhotos,
    });
    expect(geminiReq.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(geminiReq.headers['x-goog-api-key']).toBe('gem-key-456');
    expect(
      extractTextFromProviderResponse('gemini', {
        candidates: [{ content: { parts: [{ text: '{"lotWidthFt":90}' }] } }],
      }),
    ).toBe('{"lotWidthFt":90}');

    // 4. BYOK Anthropic
    const anthropicReq = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'anthropic',
        apiKey: 'sk-ant-789',
        model: 'claude-sonnet-4-20250514',
      },
      surveyImage,
    });
    expect(anthropicReq.url).toBe('https://api.anthropic.com/v1/messages');
    expect(anthropicReq.headers['x-api-key']).toBe('sk-ant-789');
    expect(anthropicReq.headers['anthropic-version']).toBe('2023-06-01');
    expect(
      extractTextFromProviderResponse('anthropic', {
        content: [{ type: 'text', text: '{"lotWidthFt":75}' }],
      }),
    ).toBe('{"lotWidthFt":75}');

    // Test connection formatting
    const anthropicTest = formatProviderTestRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'anthropic',
        apiKey: 'sk-ant-789',
        model: 'claude-sonnet-4-20250514',
      },
    });
    expect(anthropicTest.url).toBe('https://api.anthropic.com/v1/models');
    expect(anthropicTest.headers['x-api-key']).toBe('sk-ant-789');

    // Plant lookup prompt includes 3-letter code field
    const lookupReq = formatProviderPlantLookupRequest({
      provider: {
        mode: 'local-openai',
        endpointUrl: 'http://127.0.0.1:8080/v1',
        model: 'Qwen4-35B-A3B-GGUF',
      },
      query: 'Native Pawpaw',
    });
    const lookupBody = lookupReq.body as { messages: Array<{ content: string }> };
    expect(lookupBody.messages[0]?.content).toMatch(/\bcode\b/i);
  });

  it('requests normalized-1000 coordinates when Property Survey is attached, formats Gemini system_instruction/image-first/mediaResolution, and filters thought parts', () => {
    const withSurvey = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'gemini',
        apiKey: 'gem-key',
        model: 'gemini-4-hydrogen',
      },
      task: 'extract',
      mediaResolution: 'MEDIA_RESOLUTION_HIGH',
      surveyImage: {
        id: 'survey-1',
        label: 'Plat',
        mimeType: 'image/png',
        base64Data: 'QUJD',
      },
      siteContext: {
        surveyWidthPx: 2000,
        surveyHeightPx: 1500,
        lotWidthFt: 80,
        lotHeightFt: 100,
        scaleText: '1" = 20\'',
        northAngleDegHint: 14,
        isCroppedSurvey: true,
        hasGridOverlay: true,
      },
    });
    const gemBody = withSurvey.body as {
      system_instruction: { parts: Array<{ text?: string }> };
      contents: Array<{ parts: Array<{ text?: string; inline_data?: unknown }> }>;
      generationConfig: { mediaResolution?: string };
    };
    const systemText = gemBody.system_instruction.parts[0]?.text ?? '';
    const contentParts = gemBody.contents[0]?.parts ?? [];
    const userText = contentParts[1]?.text ?? '';
    expect(systemText).toContain('normalized-1000');
    expect(systemText).toContain('cropped Property Survey');
    expect(systemText).toContain('Coordinate Grid');
    expect(contentParts[0]?.inline_data).toBeDefined();
    expect(userText).toContain('2000 × 1500 px');
    expect(userText).toContain('1" = 20\'');
    expect(userText).not.toContain('Estimated canvas bounds');
    expect(gemBody.generationConfig.mediaResolution).toBe('MEDIA_RESOLUTION_HIGH');

    const locateReq = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'gemini',
        apiKey: 'gem-key',
        model: 'gemini-3.5-flash-lite',
      },
      task: 'locate-lot',
      surveyImage: {
        id: 'survey-1',
        label: 'Plat',
        mimeType: 'image/png',
        base64Data: 'QUJD',
      },
    });
    const locateBody = locateReq.body as {
      system_instruction: { parts: Array<{ text?: string }> };
    };
    expect(locateBody.system_instruction.parts[0]?.text ?? '').toContain('lotBoundingBox');

    const withoutSurvey = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'gemini',
        apiKey: 'gem-key',
        model: 'gemini-3.5-flash-lite',
      },
      sitePhotos: [
        {
          id: 'p1',
          label: 'Yard',
          mimeType: 'image/jpeg',
          base64Data: 'QUJD',
        },
      ],
    });
    const photoOnlyBody = withoutSurvey.body as {
      system_instruction: { parts: Array<{ text?: string }> };
    };
    expect(photoOnlyBody.system_instruction.parts[0]?.text ?? '').toContain(
      '"coordinateSpace": "feet"',
    );

    // Thinking parts (thought: true) must be excluded from extracted JSON
    expect(
      extractTextFromProviderResponse('gemini', {
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'Let me think step by step...' },
                { text: '{"lotWidthFt":75}' },
              ],
            },
          },
        ],
      }),
    ).toBe('{"lotWidthFt":75}');
  });

  it('formats decoupled analyze-photos requests with locked Site Base summary and placed photo pins', () => {
    const analyzeReq = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'gemini',
        apiKey: 'gem-key',
        model: 'gemini-3.5-flash-lite',
      },
      task: 'analyze-photos',
      mediaResolution: 'MEDIA_RESOLUTION_HIGH',
      sitePhotos: [
        {
          id: 'photo-1',
          label: 'Front Yard',
          title: 'Front Maple',
          headingDeg: 45,
          fovDeg: 60,
          positionFt: { x: 22.5, y: 95 },
          capturedNote: 'Looking NE',
          mimeType: 'image/jpeg',
          base64Data: 'RUZHSA==',
        },
      ],
      siteContext: {
        propertyName: '15 Brandywine Boulevard',
        existingSiteSummary: {
          lotBoundary: [
            { x: 4, y: 4 },
            { x: 64, y: 4 },
            { x: 64, y: 154 },
            { x: 4, y: 154 },
          ],
          lotWidthFt: 68,
          lotHeightFt: 158,
          northAngleDeg: 27,
          obstacles: [
            {
              id: 'obs-house',
              name: 'Main House',
              kind: 'house',
              heightFt: 24,
              points: [
                { x: 15, y: 69 },
                { x: 56, y: 69 },
                { x: 56, y: 104 },
                { x: 15, y: 104 },
              ],
            },
          ],
          existingFeatures: [],
          slopeZones: [],
        },
      },
    });

    const body = analyzeReq.body as {
      system_instruction: { parts: Array<{ text?: string }> };
      contents: Array<{ parts: Array<{ text?: string; inline_data?: unknown }> }>;
    };
    const systemText = body.system_instruction.parts[0]?.text ?? '';
    const userText = body.contents[0]?.parts[1]?.text ?? '';

    expect(systemText).toContain('LOCKED');
    expect(systemText).toContain('heightUpdates');
    expect(systemText).toContain('newExistingFeatures');
    expect(body.contents[0]?.parts[0]?.inline_data).toBeDefined();
    expect(userText).toContain('obs-house');
    expect(userText).toContain('pin (22.5 ft, 95 ft)');
    expect(userText).toContain('FOV 60°');

    // Extraction prompt mentions dimension-line exclusion & curve polyline sampling
    const extractReq = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'gemini',
        apiKey: 'gem-key',
        model: 'gemini-3.6-flash',
      },
      task: 'extract',
      surveyImage: {
        id: 's1',
        label: 'Survey',
        mimeType: 'image/png',
        base64Data: 'QUJD',
      },
      siteContext: { isCroppedSurvey: true, hasGridOverlay: true },
    });
    const extractSys =
      (extractReq.body as { system_instruction: { parts: Array<{ text?: string }> } })
        .system_instruction.parts[0]?.text ?? '';
    expect(extractSys).toMatch(/measurement\/dimension lines/i);
    expect(extractSys).toContain('6–12 polyline vertices');
    expect(extractSys).toContain('WALL ON LINE±');
    expect(extractSys).toContain('FENCE CLEAR');

    // Refinement pass (task: 'refine') embeds draftExtractionJson and self-check instructions
    const refineReq = formatProviderExtractRequest({
      provider: {
        mode: 'byok',
        byokProvider: 'gemini',
        apiKey: 'gem-key',
        model: 'gemini-3.6-flash',
      },
      task: 'refine',
      mediaResolution: 'MEDIA_RESOLUTION_HIGH',
      surveyImage: {
        id: 's1-verify',
        label: 'Survey',
        mimeType: 'image/png',
        base64Data: 'QUJD',
      },
      siteContext: {
        propertyName: '15 Brandywine Boulevard',
        draftExtractionJson: '{"obstacles":[{"index":0,"name":"Driveway"}]}',
      },
    });
    const refineBody = refineReq.body as {
      system_instruction: { parts: Array<{ text?: string }> };
      contents: Array<{ parts: Array<{ text?: string; inline_data?: unknown }> }>;
    };
    const refineSys = refineBody.system_instruction.parts[0]?.text ?? '';
    const refineUser = refineBody.contents[0]?.parts[1]?.text ?? '';
    expect(refineSys).toMatch(/visual quality-control refinement/i);
    expect(refineSys).toContain('#0, #1, #2');
    expect(refineSys).toContain('WALL ON LINE±');
    expect(refineSys).toContain('FENCE CLEAR');
    expect(refineUser).toContain('{"obstacles":[{"index":0,"name":"Driveway"}]}');
  });
});
