import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  Play,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import type { AiProvider } from '../../shared/types';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';
import { findLeaf } from '../store/splitTree';

const PROVIDER_DEFAULTS: Record<AiProvider, { model: string; baseUrl: string; label: string }> = {
  gemini: {
    label: 'Google Gemini',
    model: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  openai: {
    label: 'OpenAI',
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
  },
  anthropic: {
    label: 'Anthropic Claude',
    model: 'claude-3-5-sonnet-latest',
    baseUrl: 'https://api.anthropic.com/v1',
  },
  ollama: {
    label: 'Ollama (Lokalne AI — bez klucza)',
    model: 'qwen2.5-coder:7b',
    baseUrl: 'http://127.0.0.1:11434',
  },
  custom: {
    label: 'Custom OpenAI-Compatible (OpenRouter / Groq / LM Studio)',
    model: 'gpt-4o-mini',
    baseUrl: 'http://127.0.0.1:1234/v1',
  },
};

export const AiSidebarPanel: React.FC = () => {
  const {
    settings,
    aiConfig,
    aiMessages,
    tabs,
    activeTabId,
    setAiConfig,
    addAiMessage,
    clearAiMessages,
    sendCommandToActiveTerminal,
    pushToast,
  } = useAppStore();

  const t = getTranslations(settings?.locale ?? 'pl');

  const [configOpen, setConfigOpen] = useState(!aiConfig?.hasApiKey);
  const [provider, setProvider] = useState<AiProvider>(aiConfig?.provider ?? 'gemini');
  const [model, setModel] = useState(aiConfig?.model ?? PROVIDER_DEFAULTS.gemini.model);
  const [baseUrl, setBaseUrl] = useState(aiConfig?.baseUrl ?? PROVIDER_DEFAULTS.gemini.baseUrl);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [includeContext, setIncludeContext] = useState(aiConfig?.includeTerminalContext ?? true);
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);

  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (aiConfig) {
      setProvider(aiConfig.provider);
      setModel(aiConfig.model);
      setBaseUrl(aiConfig.baseUrl);
      setIncludeContext(aiConfig.includeTerminalContext);
    }
  }, [aiConfig]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [aiMessages.length, loading]);

  const activeTab = tabs.find((tb) => tb.id === activeTabId);
  const activeLeaf = activeTab ? findLeaf(activeTab.root, activeTab.activePaneId) : null;

  const handleProviderChange = (next: AiProvider) => {
    setProvider(next);
    setModel(PROVIDER_DEFAULTS[next].model);
    setBaseUrl(PROVIDER_DEFAULTS[next].baseUrl);
    setApiKeyInput('');
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await window.omniterm.ai.saveConfig({
        provider,
        model: model.trim(),
        baseUrl: baseUrl.trim(),
        includeTerminalContext: includeContext,
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
      });
      setAiConfig(updated);
      setApiKeyInput('');
      setConfigOpen(false);
      pushToast(t.ai.configSaved, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleDetectOllama = async () => {
    try {
      const models = await window.omniterm.ai.listOllamaModels(baseUrl);
      setOllamaModels(models);
      if (models.length > 0) {
        setModel(models[0]);
        pushToast(`Wykryto ${models.length} modeli Ollama`, 'success');
      } else {
        pushToast('Ollama działa, ale nie ma zainstalowanych modeli', 'warning');
      }
    } catch (err) {
      pushToast(
        `Nie udało się połączyć z Ollamą: ${err instanceof Error ? err.message : String(err)}`,
        'danger'
      );
    }
  };

  const handleSend = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;

    const userMsg = {
      id: uuidv4(),
      role: 'user' as const,
      content: clean,
      timestamp: new Date().toISOString(),
    };
    addAiMessage(userMsg);
    setPrompt('');
    setLoading(true);

    try {
      const historyPayload = aiMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.command ? `${m.content}\nCommand: ${m.command}` : m.content,
      }));
      const res = await window.omniterm.ai.generate({
        prompt: clean,
        sessionId: activeLeaf?.sessionId,
        shellName: activeLeaf?.title,
        sessionKind: activeLeaf?.kind,
        history: historyPayload,
      });

      addAiMessage({
        id: uuidv4(),
        role: 'assistant',
        content: res.explanation,
        command: res.command,
        isDangerous: res.isDangerous,
        dangerReason: res.dangerReason,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      addAiMessage({
        id: uuidv4(),
        role: 'assistant',
        content: `Błąd: ${err instanceof Error ? err.message : String(err)}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setLoading(false);
    }
  };

  const quickChips = [
    t.ai.quickExplainError,
    t.ai.quickBigFiles,
    t.ai.quickPorts,
    t.ai.quickGitStatus,
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, height: '100%', minHeight: 0 }}>
      {/* Collapsible AI configuration */}
      <div className="card" style={{ padding: '8px 10px', gap: 8, flexShrink: 0 }}>
        <div
          className="card-row"
          style={{ cursor: 'pointer' }}
          onClick={() => setConfigOpen((v) => !v)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <Settings size={13} style={{ color: 'var(--accent)' }} />
            <strong style={{ fontSize: 12 }}>{t.ai.configure}</strong>
            {aiConfig && (
              <span className={`badge ${aiConfig.hasApiKey ? 'success' : 'danger'}`}>
                {aiConfig.provider}
              </span>
            )}
          </div>
          {configOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </div>

        {configOpen && (
          <form
            onSubmit={handleSaveConfig}
            style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 2 }}
          >
            <div className="form-group">
              <label className="form-label">{t.ai.provider}</label>
              <select
                className="form-select"
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value as AiProvider)}
              >
                {Object.entries(PROVIDER_DEFAULTS).map(([id, meta]) => (
                  <option key={id} value={id}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <div className="card-row">
                <label className="form-label">{t.ai.model}</label>
                {provider === 'ollama' && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleDetectOllama}
                  >
                    <RefreshCw size={11} /> {t.ai.detectOllama}
                  </button>
                )}
              </div>
              {provider === 'ollama' && ollamaModels.length > 0 ? (
                <select
                  className="form-select mono"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                >
                  {ollamaModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="form-input mono"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
              )}
            </div>

            <div className="form-group">
              <label className="form-label">{t.ai.baseUrl}</label>
              <input
                className="form-input mono"
                style={{ fontSize: 11.5 }}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>

            {provider === 'ollama' ? (
              <div className="text-muted" style={{ fontSize: 11 }}>
                {t.ai.apiKeyNotRequired}
              </div>
            ) : (
              <div className="form-group">
                <label className="form-label">{t.ai.apiKey}</label>
                <input
                  className="form-input"
                  type="password"
                  value={apiKeyInput}
                  placeholder={
                    aiConfig?.hasApiKey && aiConfig.provider === provider
                      ? t.ai.apiKeySavedPlaceholder
                      : t.ai.apiKeyEmptyPlaceholder
                  }
                  onChange={(e) => setApiKeyInput(e.target.value)}
                />
              </div>
            )}

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 11.5,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
              />
              <span>{t.ai.includeContext}</span>
            </label>

            <button className="btn btn-primary btn-sm" type="submit">
              {t.ai.saveConfig}
            </button>
          </form>
        )}
      </div>

      {/* Chat message list */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          paddingRight: 2,
        }}
      >
        {aiMessages.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="empty-state" style={{ padding: '16px 12px' }}>
              <Sparkles
                size={22}
                style={{ color: 'var(--accent)', marginBottom: 6, opacity: 0.9 }}
              />
              <div>{t.ai.promptPlaceholder}</div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 6 }}>
                Skrót w terminalu: <span className="mono">Ctrl+K</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  className="ai-chip-btn"
                  style={{ textAlign: 'left', padding: '6px 9px' }}
                  onClick={() => handleSend(chip)}
                >
                  ✨ {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          aiMessages.map((msg) => (
            <div
              key={msg.id}
              className={`ai-chat-bubble ${msg.role === 'user' ? 'user' : 'assistant'}`}
            >
              <div style={{ fontSize: 12, lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                {msg.content}
              </div>

              {msg.isDangerous && (
                <div className="ai-danger-box" style={{ marginTop: 6 }}>
                  <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                  <span>
                    {t.ai.dangerWarning}
                    {msg.dangerReason ? ` (${msg.dangerReason})` : ''}
                  </span>
                </div>
              )}

              {msg.command && (
                <div className="ai-command-box" style={{ marginTop: 6 }}>
                  <code className="mono">{msg.command}</code>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        sendCommandToActiveTerminal(msg.command!, false);
                        pushToast('Wstawiono komendę do terminala', 'info');
                      }}
                    >
                      <ArrowDownToLine size={11} /> {t.ai.insert}
                    </button>
                    <button
                      className={`btn btn-sm ${msg.isDangerous ? 'btn-danger' : 'btn-primary'}`}
                      onClick={() => sendCommandToActiveTerminal(msg.command!, true, 'ai')}
                    >
                      <Play size={11} /> {t.ai.run}
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        navigator.clipboard.writeText(msg.command!).catch(() => {});
                        pushToast('Skopiowano komendę', 'info');
                      }}
                    >
                      <Copy size={11} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="ai-chat-bubble assistant" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Loader2 size={13} className="spin" />
            <span className="text-secondary">{t.ai.thinking}</span>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Prompt input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend(prompt);
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}
      >
        <textarea
          className="form-textarea"
          style={{ minHeight: 54, fontFamily: 'var(--font-ui)', fontSize: 12.5 }}
          value={prompt}
          placeholder={t.ai.promptPlaceholder}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend(prompt);
            }
          }}
        />
        <div className="card-row">
          {aiMessages.length > 0 ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => clearAiMessages()}
            >
              <Trash2 size={12} /> {t.ai.clearChat}
            </button>
          ) : (
            <span className="text-muted" style={{ fontSize: 11 }}>
              {activeLeaf ? `→ ${activeLeaf.title}` : ''}
            </span>
          )}
          <button
            className="btn btn-primary btn-sm"
            type="submit"
            disabled={loading || !prompt.trim()}
          >
            <Send size={12} /> {t.ai.send}
          </button>
        </div>
      </form>
    </div>
  );
};
