import React, { useMemo, useState } from 'react';
import { Play, X } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

export interface SnippetParamSpec {
  name: string;
  defaultValue: string;
}

export function extractSnippetParams(command: string): SnippetParamSpec[] {
  const regex = /\{\{([a-zA-Z0-9_-]+)(?::([^}]*))?\}\}/g;
  const seen = new Map<string, SnippetParamSpec>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(command)) !== null) {
    const name = match[1];
    const defaultValue = match[2] ?? '';
    if (!seen.has(name)) {
      seen.set(name, { name, defaultValue });
    }
  }
  return Array.from(seen.values());
}

export function interpolateSnippet(
  command: string,
  values: Record<string, string>
): string {
  return command.replace(
    /\{\{([a-zA-Z0-9_-]+)(?::([^}]*))?\}\}/g,
    (_full, name: string, defVal?: string) => values[name] ?? defVal ?? ''
  );
}

export const SnippetEditorModal: React.FC = () => {
  const { editingSnippet, setEditingSnippet, settings, updateSettings, pushToast } =
    useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const initial =
    editingSnippet && editingSnippet !== 'new' ? editingSnippet : null;

  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'General');
  const [command, setCommand] = useState(initial?.command ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [autoExecute, setAutoExecute] = useState(initial?.autoExecute ?? true);

  if (!editingSnippet || !settings) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !command.trim()) return;

    const existing = settings.snippets ?? [];
    const nextItem = {
      id: initial?.id ?? uuidv4(),
      name: name.trim(),
      category: category.trim() || 'General',
      command: command.trim(),
      description: description.trim() || undefined,
      autoExecute,
    };

    const nextList = initial
      ? existing.map((s) => (s.id === initial.id ? nextItem : s))
      : [nextItem, ...existing];

    await updateSettings({ snippets: nextList });
    setEditingSnippet(null);
    pushToast('Zapisano snippet', 'success');
  };

  return (
    <div className="modal-backdrop" onMouseDown={() => setEditingSnippet(null)}>
      <div className="modal-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong>{initial ? initial.name : t.snippets.addSnippet}</strong>
          <button className="icon-btn" onClick={() => setEditingSnippet(null)}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="modal-body">
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.snippets.name} *</label>
                <input
                  className="form-input"
                  required
                  value={name}
                  placeholder="Deploy Docker Stack"
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.snippets.category}</label>
                <input
                  className="form-input"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t.snippets.command} *</label>
              <textarea
                className="form-textarea"
                required
                value={command}
                placeholder="docker compose -f {{file:docker-compose.yml}} up -d {{service}}"
                onChange={(e) => setCommand(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">{t.snippets.description}</label>
              <input
                className="form-input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={autoExecute}
                onChange={(e) => setAutoExecute(e.target.checked)}
              />
              <span>{t.snippets.autoExecute}</span>
            </label>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn"
              onClick={() => setEditingSnippet(null)}
            >
              {t.ssh.cancel}
            </button>
            <button type="submit" className="btn btn-primary">
              {t.ssh.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const SnippetRunnerModal: React.FC = () => {
  const { runningSnippet, setRunningSnippet, sendCommandToActiveTerminal, settings } =
    useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const params = useMemo(
    () => (runningSnippet ? extractSnippetParams(runningSnippet.command) : []),
    [runningSnippet]
  );

  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    params.forEach((p) => {
      init[p.name] = p.defaultValue;
    });
    return init;
  });

  if (!runningSnippet) return null;

  const preview = interpolateSnippet(runningSnippet.command, values);

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    sendCommandToActiveTerminal(preview, runningSnippet.autoExecute, 'snippet');
    setRunningSnippet(null);
  };

  return (
    <div className="modal-backdrop" onMouseDown={() => setRunningSnippet(null)}>
      <div className="modal-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong>
            {t.snippets.fillParamsTitle}: {runningSnippet.name}
          </strong>
          <button className="icon-btn" onClick={() => setRunningSnippet(null)}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleRun}>
          <div className="modal-body">
            {params.map((p, idx) => (
              <div key={p.name} className="form-group">
                <label className="form-label mono">{`{{${p.name}}}`}</label>
                <input
                  className="form-input mono"
                  value={values[p.name] ?? p.defaultValue}
                  autoFocus={idx === 0}
                  onChange={(e) =>
                    setValues((prev) => ({ ...prev, [p.name]: e.target.value }))
                  }
                />
              </div>
            ))}

            <div className="form-group">
              <label className="form-label">Preview</label>
              <div
                className="mono"
                style={{
                  background: 'var(--bg-primary)',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                  padding: '8px 10px',
                  fontSize: 12,
                  color: 'var(--accent)',
                  wordBreak: 'break-all',
                }}
              >
                {preview}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn"
              onClick={() => setRunningSnippet(null)}
            >
              {t.ssh.cancel}
            </button>
            <button type="submit" className="btn btn-primary">
              <Play size={13} /> {t.snippets.execute}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
