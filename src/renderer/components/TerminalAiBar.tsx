import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ChevronDown,
  Copy,
  Loader2,
  Play,
  Send,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { AiGenerateResponse, PaneLeaf } from '../../shared/types';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

interface TerminalAiBarProps {
  leaf: PaneLeaf;
  focusSignal: number;
  onFocusTerminal: () => void;
  onHide: () => void;
}

export const TerminalAiBar: React.FC<TerminalAiBarProps> = ({
  leaf,
  focusSignal,
  onFocusTerminal,
  onHide,
}) => {
  const { settings, aiConfig, setSidebarView, addHistoryEntry, pushToast } =
    useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const inputRef = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState('');
  const [lastSubmittedPrompt, setLastSubmittedPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiGenerateResponse | null>(null);
  const [showChips, setShowChips] = useState(false);

  const canAcceptWithEnter = Boolean(
    !loading &&
      result?.command &&
      prompt.trim() === lastSubmittedPrompt
  );

  // Focus prompt input whenever Ctrl+K triggers focusSignal
  useEffect(() => {
    if (focusSignal > 0) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [focusSignal]);

  const runPrompt = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setLastSubmittedPrompt(clean);
    setShowChips(false);
    try {
      const res = await window.omniterm.ai.generate({
        prompt: clean,
        sessionId: leaf.sessionId,
        shellName: leaf.title,
        sessionKind: leaf.kind,
      });
      setResult(res);
      if (res.command) {
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleInsert = (execute: boolean) => {
    if (!result?.command) return;
    window.omniterm.terminal.write(
      leaf.sessionId,
      execute ? `${result.command}\r` : result.command
    );
    if (execute) {
      addHistoryEntry(result.command, leaf.title, leaf.kind === 'ssh' ? 'ssh' : 'local', 'ai');
      setResult(null);
      setPrompt('');
      onFocusTerminal();
    } else {
      pushToast('Wstawiono komendę do terminala', 'info');
      onFocusTerminal();
    }
  };

  const handleCopy = () => {
    if (!result?.command) return;
    navigator.clipboard.writeText(result.command).catch(() => {});
    pushToast('Skopiowano komendę', 'info');
  };

  const quickChips = [
    t.ai.quickExplainError,
    t.ai.quickBigFiles,
    t.ai.quickPorts,
    t.ai.quickGitStatus,
  ];

  return (
    <div
      className="terminal-ai-dock"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Expanded response / error / quick chips area directly above the bottom input row */}
      {(result || error || showChips || (!aiConfig?.hasApiKey && (prompt.length > 0 || showChips))) && (
        <div className="ai-dock-expanded">
          {!aiConfig?.hasApiKey && (
            <div className="ai-setup-notice">
              <span>{t.ai.notConfigured}</span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setSidebarView('ai')}
              >
                {t.ai.configure}
              </button>
            </div>
          )}

          {showChips && !result && !loading && (
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="ai-chip-btn"
                  onClick={() => {
                    setPrompt(chip);
                    runPrompt(chip);
                  }}
                >
                  ✨ {chip}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="card-row" style={{ color: 'var(--danger)', fontSize: 12 }}>
              <span>{error}</span>
              <button
                type="button"
                className="icon-btn"
                style={{ height: 22, minWidth: 22, padding: 0 }}
                onClick={() => setError(null)}
              >
                <X size={12} />
              </button>
            </div>
          )}

          {result && (
            <div className="ai-result-card">
              <div className="card-row" style={{ alignItems: 'flex-start' }}>
                <div style={{ fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                  {result.explanation}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ height: 22, minWidth: 22, padding: 0 }}
                  onClick={() => setResult(null)}
                >
                  <X size={12} />
                </button>
              </div>

              {result.isDangerous && (
                <div className="ai-danger-box">
                  <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                  <span>
                    {t.ai.dangerWarning}
                    {result.dangerReason ? ` (${result.dangerReason})` : ''}
                  </span>
                </div>
              )}

              {result.command && (
                <div className="ai-command-box">
                  <code className="mono">{result.command}</code>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleInsert(false)}
                    >
                      <ArrowDownToLine size={12} /> {t.ai.insert}
                      {canAcceptWithEnter && (
                        <span style={{ opacity: 0.7, fontSize: 10 }}>⇧↵</span>
                      )}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${result.isDangerous ? 'btn-danger' : 'btn-primary'}`}
                      onClick={() => handleInsert(true)}
                    >
                      <Play size={12} /> {t.ai.run}
                      {canAcceptWithEnter && !result.isDangerous && (
                        <span style={{ opacity: 0.85, fontSize: 10 }}>↵</span>
                      )}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={handleCopy}>
                      <Copy size={12} /> {t.ai.copy}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Always-integrated sleek bottom prompt input row */}
      <form
        className="ai-dock-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (canAcceptWithEnter && result?.command) {
            handleInsert(!result.isDangerous);
            return;
          }
          runPrompt(prompt);
        }}
      >
        <div
          className="ai-dock-badge"
          title={
            aiConfig
              ? `${aiConfig.provider} • ${aiConfig.model}`
              : t.ai.configure
          }
          onClick={() => setShowChips((v) => !v)}
        >
          <Sparkles size={13} />
          <span>AI</span>
        </div>

        <input
          ref={inputRef}
          className="ai-dock-input"
          value={prompt}
          placeholder={`${t.ai.promptPlaceholder} (Ctrl+K)`}
          onFocus={() => {
            if (!result && !error) setShowChips(true);
          }}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setShowChips(false);
              onFocusTerminal();
            } else if (e.key === 'Enter' && e.shiftKey && canAcceptWithEnter) {
              e.preventDefault();
              handleInsert(false);
            }
          }}
        />

        <button
          type="button"
          className="icon-btn"
          style={{ height: 26, minWidth: 26, padding: 0 }}
          title={t.ai.configure}
          onClick={() => setSidebarView('ai')}
        >
          <Settings size={13} />
        </button>

        <button
          className="btn btn-primary btn-sm"
          type="submit"
          disabled={loading || !prompt.trim()}
          style={{ height: 26 }}
        >
          {loading ? <Loader2 size={12} className="spin" /> : <Send size={12} />}
          <span>{loading ? '...' : t.ai.send}</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          style={{ height: 26, minWidth: 26, padding: 0 }}
          title="Ukryj pasek AI (Ctrl+K przywraca)"
          onClick={onHide}
        >
          <ChevronDown size={14} />
        </button>
      </form>
    </div>
  );
};
