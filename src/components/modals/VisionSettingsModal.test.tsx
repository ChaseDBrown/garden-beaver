import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  getDefaultVisionSettings,
  type VisionSettings,
  type VisionTestResult,
} from '../../services/visionExtraction';
import { VisionSettingsModal } from './VisionSettingsModal';

beforeAll(() => {
  // JSDOM may lack full HTMLDialogElement.showModal/close implementation
  if (typeof HTMLDialogElement !== 'undefined') {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close(returnValue?: string) {
        this.removeAttribute('open');
        if (returnValue !== undefined) {
          this.returnValue = returnValue;
        }
        this.dispatchEvent(new Event('close'));
      };
    }
  }
});

describe('VisionSettingsModal', () => {
  it('configures Local VLM and BYOK providers, tests connection, and saves updated VisionSettings', async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    const testProvider = vi.fn<(settings: VisionSettings) => Promise<VisionTestResult>>(
      async () => ({
      ok: true,
      provider: 'local-openai',
      model: 'Qwen4-35B-A3B-GGUF',
      latencyMs: 18,
      message: 'Connected to local-openai (Qwen4-35B-A3B-GGUF).',
    }));

    render(
      <VisionSettingsModal
        open={true}
        settings={getDefaultVisionSettings()}
        onSave={onSave}
        onClose={onClose}
        testProvider={testProvider}
      />,
    );

    const dialog = document.querySelector('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-labelledby');
    expect(screen.getByRole('heading', { name: /Vision Provider Settings/i })).toBeInTheDocument();

    // Switch to Local OpenAI VLM mode
    fireEvent.click(screen.getByRole('radio', { name: /Local OpenAI-Compatible VLM/i }));
    const urlInput = screen.getByLabelText(/Local VLM Endpoint URL/i);
    const modelInput = screen.getByLabelText(/Local VLM Model/i);
    fireEvent.change(urlInput, { target: { value: 'http://127.0.0.1:8080/v1' } });
    fireEvent.change(modelInput, { target: { value: 'Qwen4-35B-A3B-GGUF' } });

    // Test connection
    fireEvent.click(screen.getByRole('button', { name: /Test Connection/i }));
    await waitFor(() => expect(testProvider).toHaveBeenCalledTimes(1));
    expect(testProvider.mock.calls[0]![0]).toMatchObject({
      mode: 'local-openai',
      localEndpointUrl: 'http://127.0.0.1:8080/v1',
      localModel: 'Qwen4-35B-A3B-GGUF',
    });
    expect(await screen.findByText(/Connected to local-openai/i)).toBeInTheDocument();

    // Switch to BYOK Gemini and configure API key
    fireEvent.click(screen.getByRole('radio', { name: /Cloud BYOK/i }));
    fireEvent.change(screen.getByLabelText(/Cloud Provider/i), { target: { value: 'anthropic' } });
    fireEvent.change(screen.getByLabelText(/^API Key$/i), { target: { value: 'sk-ant-test' } });

    fireEvent.click(screen.getByRole('button', { name: /Save Settings/i }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'byok',
        byokProvider: 'anthropic',
        byokApiKeys: expect.objectContaining({ anthropic: 'sk-ant-test' }),
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('offers Gemini presets (gemini-3.5-flash-lite, gemini-3.8-flash, and default gemini-4-hydrogen) and custom model ID entry', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <VisionSettingsModal
        open={true}
        settings={{ ...getDefaultVisionSettings(), mode: 'byok', byokProvider: 'gemini' }}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    const modelSelect = screen.getByLabelText(/^Model Name$/i) as HTMLSelectElement;
    expect(modelSelect.value).toBe('gemini-4-hydrogen');

    const presetValues = Array.from(modelSelect.options).map((opt) => opt.value);
    expect(presetValues).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
      '__custom__',
    ]);
    expect(presetValues).not.toContain('gemini-3.1-flash-lite');
    expect(presetValues).not.toContain('gemini-3.6-flash');

    // Switch to Gemini 3.8 Flash preset
    fireEvent.change(modelSelect, { target: { value: 'gemini-3.8-flash' } });
    expect(modelSelect.value).toBe('gemini-3.8-flash');

    // Switch to Custom model ID
    fireEvent.change(modelSelect, { target: { value: '__custom__' } });
    const customInput = screen.getByLabelText(/Custom Model ID/i);
    fireEvent.change(customInput, { target: { value: 'gemini-4-custom' } });

    fireEvent.click(screen.getByRole('button', { name: /Save Settings/i }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'byok',
        byokProvider: 'gemini',
        byokModels: expect.objectContaining({ gemini: 'gemini-4-custom' }),
      }),
    );
  });
});
