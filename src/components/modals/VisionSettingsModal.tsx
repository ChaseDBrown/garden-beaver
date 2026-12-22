import React, { useEffect, useId, useState } from 'react';
import { CheckCircle2, Cloud, Cpu, Eye, EyeOff, FlaskConical, Loader2, X, XCircle } from 'lucide-react';
import { useLightDismissDialog } from '../../hooks/useLightDismissDialog';
import {
  BYOK_MODEL_PRESETS,
  DEFAULT_BYOK_MODELS,
  testVisionProvider,
  type VisionSettings,
  type VisionTestResult,
} from '../../services/visionExtraction';
import type { ByokProvider, VisionProviderMode } from '../../services/visionProviders';

export interface VisionSettingsModalProps {
  open: boolean;
  settings: VisionSettings;
  onSave: (nextSettings: VisionSettings) => void;
  onClose: () => void;
  testProvider?: (settings: VisionSettings) => Promise<VisionTestResult>;
}

export const VisionSettingsModal: React.FC<VisionSettingsModalProps> = ({
  open,
  settings,
  onSave,
  onClose,
  testProvider = testVisionProvider,
}) => {
  const titleId = useId();
  const modeGroupName = useId();
  const localUrlId = useId();
  const localModelId = useId();
  const byokProviderId = useId();
  const byokKeyId = useId();
  const byokModelId = useId();
  const byokCustomModelId = useId();

  const [draft, setDraft] = useState<VisionSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [isCustomModelSelected, setIsCustomModelSelected] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<VisionTestResult | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setTestResult(null);
      setShowKey(false);
      const presets = BYOK_MODEL_PRESETS[settings.byokProvider];
      const currentModel = settings.byokModels[settings.byokProvider];
      setIsCustomModelSelected(
        Boolean(presets && !presets.some((preset) => preset.id === currentModel)),
      );
    }
  }, [open, settings]);

  const { dialogRef } = useLightDismissDialog({ isOpen: open, onClose, lightDismiss: true });

  const handleModeChange = (mode: VisionProviderMode) => {
    setDraft((prev) => ({ ...prev, mode }));
    setTestResult(null);
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await testProvider(draft);
      setTestResult(result);
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  const activeByok = draft.byokProvider;
  const activePresets = BYOK_MODEL_PRESETS[activeByok];
  const activeModel = draft.byokModels[activeByok];
  const matchesPreset = Boolean(activePresets?.some((preset) => preset.id === activeModel));
  const showCustomModelInput = Boolean(activePresets && (isCustomModelSelected || !matchesPreset));

  return (
    <dialog
      ref={dialogRef}
      className="gb-modal vision-settings-modal"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <form className="modal-card" onSubmit={handleSave}>
        <header className="modal-header">
          <div>
            <h1 id={titleId} className="modal-title">
              Vision Provider Settings
            </h1>
            <p className="modal-subtitle">
              Requests route through the local companion proxy to avoid browser CORS errors.
            </p>
          </div>
          <button
            type="button"
            className="icon-close-btn"
            aria-label="Close Vision Provider Settings"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="modal-body">
          <fieldset className="provider-mode-fieldset">
            <legend className="section-label">Extraction Provider Mode</legend>

            <label className={draft.mode === 'offline-fixture' ? 'mode-option active' : 'mode-option'}>
              <input
                type="radio"
                name={modeGroupName}
                value="offline-fixture"
                checked={draft.mode === 'offline-fixture'}
                autoFocus={draft.mode === 'offline-fixture'}
                onChange={() => handleModeChange('offline-fixture')}
              />
              <FlaskConical size={16} aria-hidden="true" />
              <span className="mode-option-text">
                <strong>Offline Deterministic Fixture</strong>
                <small>Zero-key sample extraction for offline testing and demos.</small>
              </span>
            </label>

            <label className={draft.mode === 'local-openai' ? 'mode-option active' : 'mode-option'}>
              <input
                type="radio"
                name={modeGroupName}
                value="local-openai"
                checked={draft.mode === 'local-openai'}
                autoFocus={draft.mode === 'local-openai'}
                onChange={() => handleModeChange('local-openai')}
              />
              <Cpu size={16} aria-hidden="true" />
              <span className="mode-option-text">
                <strong>Local OpenAI-Compatible VLM</strong>
                <small>Unsloth, llama-server, or Ollama (e.g. Qwen4-35B-A3B-GGUF).</small>
              </span>
            </label>

            <label className={draft.mode === 'byok' ? 'mode-option active' : 'mode-option'}>
              <input
                type="radio"
                name={modeGroupName}
                value="byok"
                checked={draft.mode === 'byok'}
                autoFocus={draft.mode === 'byok'}
                onChange={() => handleModeChange('byok')}
              />
              <Cloud size={16} aria-hidden="true" />
              <span className="mode-option-text">
                <strong>Cloud BYOK Multimodal API</strong>
                <small>Gemini, OpenAI, or Anthropic using your own locally stored API key.</small>
              </span>
            </label>
          </fieldset>

          {draft.mode === 'local-openai' && (
            <div className="modal-section">
              <div className="control-row">
                <label htmlFor={localUrlId} className="control-label">
                  Local VLM Endpoint URL
                </label>
                <input
                  id={localUrlId}
                  type="url"
                  className="hud-input"
                  placeholder="http://127.0.0.1:8080/v1"
                  value={draft.localEndpointUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, localEndpointUrl: e.target.value }))
                  }
                />
              </div>

              <div className="control-row">
                <label htmlFor={localModelId} className="control-label">
                  Local VLM Model
                </label>
                <input
                  id={localModelId}
                  type="text"
                  className="hud-input"
                  placeholder="Qwen4-35B-A3B-GGUF"
                  value={draft.localModel}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, localModel: e.target.value }))
                  }
                />
              </div>
            </div>
          )}

          {draft.mode === 'byok' && (
            <div className="modal-section">
              <div className="control-row">
                <label htmlFor={byokProviderId} className="control-label">
                  Cloud Provider
                </label>
                <select
                  id={byokProviderId}
                  className="hud-select"
                  value={activeByok}
                  onChange={(e) => {
                    const nextProvider = e.target.value as ByokProvider;
                    const nextModel =
                      draft.byokModels[nextProvider] || DEFAULT_BYOK_MODELS[nextProvider];
                    const nextPresets = BYOK_MODEL_PRESETS[nextProvider];
                    setIsCustomModelSelected(
                      Boolean(nextPresets && !nextPresets.some((p) => p.id === nextModel)),
                    );
                    setDraft((prev) => ({
                      ...prev,
                      byokProvider: nextProvider,
                      byokModels: {
                        ...prev.byokModels,
                        [nextProvider]:
                          prev.byokModels[nextProvider] || DEFAULT_BYOK_MODELS[nextProvider],
                      },
                    }));
                    setTestResult(null);
                  }}
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                </select>
              </div>

              <div className="control-row">
                <label htmlFor={byokKeyId} className="control-label">
                  API Key
                </label>
                <div className="key-input-row">
                  <input
                    id={byokKeyId}
                    type={showKey ? 'text' : 'password'}
                    className="hud-input"
                    autoComplete="off"
                    placeholder={`Enter ${activeByok} API key`}
                    value={draft.byokApiKeys[activeByok]}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        byokApiKeys: {
                          ...prev.byokApiKeys,
                          [activeByok]: e.target.value,
                        },
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="hud-btn"
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    onClick={() => setShowKey((v) => !v)}
                  >
                    {showKey ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                  </button>
                </div>
                <span className="drawer-hint">
                  Stored locally in your browser; sent only to your chosen provider via the local proxy.
                </span>
              </div>

              <div className="control-row">
                <label htmlFor={byokModelId} className="control-label">
                  Model Name
                </label>
                {activePresets ? (
                  <>
                    <select
                      id={byokModelId}
                      className="hud-select"
                      value={showCustomModelInput ? '__custom__' : activeModel}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '__custom__') {
                          setIsCustomModelSelected(true);
                        } else {
                          setIsCustomModelSelected(false);
                          setDraft((prev) => ({
                            ...prev,
                            byokModels: {
                              ...prev.byokModels,
                              [activeByok]: value,
                            },
                          }));
                        }
                        setTestResult(null);
                      }}
                    >
                      {activePresets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                      <option value="__custom__">Custom model ID…</option>
                    </select>
                    {showCustomModelInput && (
                      <div className="control-row">
                        <label htmlFor={byokCustomModelId} className="control-label">
                          Custom Model ID
                        </label>
                        <input
                          id={byokCustomModelId}
                          type="text"
                          className="hud-input"
                          placeholder={`e.g. ${DEFAULT_BYOK_MODELS[activeByok]}`}
                          value={activeModel}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              byokModels: {
                                ...prev.byokModels,
                                [activeByok]: e.target.value,
                              },
                            }))
                          }
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <input
                    id={byokModelId}
                    type="text"
                    className="hud-input"
                    value={activeModel}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        byokModels: {
                          ...prev.byokModels,
                          [activeByok]: e.target.value,
                        },
                      }))
                    }
                  />
                )}
              </div>
            </div>
          )}

          {testResult && (
            <div
              className={testResult.ok ? 'drawer-banner ok' : 'drawer-banner warn'}
              role={testResult.ok ? 'status' : 'alert'}
            >
              <span className="test-status-content">
                {testResult.ok ? (
                  <CheckCircle2 size={14} aria-hidden="true" />
                ) : (
                  <XCircle size={14} aria-hidden="true" />
                )}
                <span>
                  {testResult.message}
                  {testResult.ok && testResult.latencyMs !== undefined
                    ? ` (${testResult.latencyMs} ms)`
                    : ''}
                </span>
              </span>
            </div>
          )}
        </div>

        <footer className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            disabled={isTesting}
            onClick={() => {
              void handleTest();
            }}
          >
            {isTesting && <Loader2 size={13} className="spin" aria-hidden="true" />}
            <span>{isTesting ? 'Testing…' : 'Test Connection'}</span>
          </button>

          <div className="modal-footer-actions">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save Settings
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
};
