import { describe, expect, it } from 'vitest';
import {
  extractTextFromProviderResponse,
  formatMultimodalRequest,
  formatProviderPlantLookupRequest,
  formatProviderTestRequest,
  normalizeOpenAiEndpoint,
} from './providerTransport';

describe('ProviderTransport', () => {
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
    expect(() => normalizeOpenAiEndpoint('   ')).toThrow(/required/i);
  });

  it('formats multimodal requests across Local OpenAI, OpenAI, Gemini, and Anthropic', () => {
    const sampleImage = {
      id: 'img-1',
      label: 'Survey',
      mimeType: 'image/png',
      base64Data: 'QUJDRA==',
    };

    const localReq = formatMultimodalRequest(
      { mode: 'local-openai', endpointUrl: 'http://127.0.0.1:8080/v1', model: 'Qwen4-35B-A3B-GGUF' },
      'sys',
      'usr',
      [sampleImage],
    );
    expect(localReq.url).toBe('http://127.0.0.1:8080/v1/chat/completions');
    expect(localReq.body).toMatchObject({ model: 'Qwen4-35B-A3B-GGUF' });

    const openaiReq = formatMultimodalRequest(
      { mode: 'byok', byokProvider: 'openai', apiKey: 'sk-test-123', model: 'gpt-4.1-mini' },
      'sys',
      'usr',
      [sampleImage],
    );
    expect(openaiReq.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(openaiReq.headers.Authorization).toBe('Bearer sk-test-123');

    const geminiReq = formatMultimodalRequest(
      { mode: 'byok', byokProvider: 'gemini', apiKey: 'gem-key', model: 'gemini-helium' },
      'sys',
      'usr',
      [sampleImage],
      'MEDIA_RESOLUTION_HIGH',
    );
    expect(geminiReq.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent',
    );
    expect(geminiReq.headers['x-goog-api-key']).toBe('gem-key');
    expect(geminiReq.body).toMatchObject({
      generationConfig: { mediaResolution: 'MEDIA_RESOLUTION_HIGH' },
    });

    const anthropicReq = formatMultimodalRequest(
      {
        mode: 'byok',
        byokProvider: 'anthropic',
        apiKey: 'sk-ant-789',
        model: 'claude-sonnet-4-20250514',
      },
      'sys',
      'usr',
      [sampleImage],
    );
    expect(anthropicReq.url).toBe('https://api.anthropic.com/v1/messages');
    expect(anthropicReq.headers['x-api-key']).toBe('sk-ant-789');
    expect(anthropicReq.headers['anthropic-version']).toBe('2023-06-01');
  });

  it('formats test and plant-lookup requests and rejects offline-fixture or missing credentials', () => {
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

    expect(() =>
      formatProviderTestRequest({ provider: { mode: 'offline-fixture' } }),
    ).toThrow(/offline fixture/i);
    expect(() =>
      formatProviderPlantLookupRequest({
        provider: { mode: 'offline-fixture' },
        query: 'Hosta',
      }),
    ).toThrow(/offline fixture/i);
    expect(() =>
      formatProviderTestRequest({
        provider: { mode: 'byok', byokProvider: 'openai', apiKey: ' ', model: 'gpt-4.1-mini' },
      }),
    ).toThrow(/API key is required/i);
  });

  it('extracts text from OpenAI, Gemini (filtering thought parts), and Anthropic responses', () => {
    expect(
      extractTextFromProviderResponse('local-openai', {
        choices: [{ message: { content: '{"lotWidthFt":80}' } }],
      }),
    ).toBe('{"lotWidthFt":80}');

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

    expect(
      extractTextFromProviderResponse('anthropic', {
        content: [{ type: 'text', text: '{"lotWidthFt":75}' }],
      }),
    ).toBe('{"lotWidthFt":75}');

    expect(() => extractTextFromProviderResponse('openai', null)).toThrow(/non-object/i);
    expect(() => extractTextFromProviderResponse('openai', { choices: [] })).toThrow();
    expect(() => extractTextFromProviderResponse('gemini', { candidates: [] })).toThrow();
    expect(() => extractTextFromProviderResponse('anthropic', { content: [] })).toThrow();
  });
});
