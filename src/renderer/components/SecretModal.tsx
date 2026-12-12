import React, { useState } from 'react';
import { Plus, RefreshCw, Trash2, X } from 'lucide-react';
import type { SecretCategory, SecretCustomField } from '../../shared/types';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

function generateStrongPassword(len = 22): string {
  const chars =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()-_=+[]{}';
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export const SecretModal: React.FC = () => {
  const { editingSecret, setEditingSecret, setVaultData, settings, pushToast } =
    useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const initial = editingSecret && editingSecret !== 'new' ? editingSecret : null;

  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState<SecretCategory>(
    initial?.category ?? 'password'
  );
  const [group, setGroup] = useState(initial?.group ?? 'General');
  const [hostOrUrl, setHostOrUrl] = useState(initial?.hostOrUrl ?? '');
  const [username, setUsername] = useState(initial?.username ?? '');
  const [password, setPassword] = useState(initial?.password ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(', '));
  const [customFields, setCustomFields] = useState<SecretCustomField[]>(
    initial?.customFields ?? []
  );

  if (!editingSecret) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const payload = await window.omniterm.vault.saveSecret({
        id: initial?.id,
        title: title.trim(),
        category,
        group: group.trim() || 'General',
        tags: tagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        hostOrUrl: hostOrUrl.trim() || undefined,
        username: username.trim() || undefined,
        password: password || undefined,
        notes: notes.trim() || undefined,
        customFields: customFields.filter((f) => f.key.trim()),
      });
      setVaultData(payload);
      setEditingSecret(null);
      pushToast('Zapisano i zaszyfrowano wpis w sejfie', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={() => setEditingSecret(null)}>
      <div className="modal-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong>{initial ? initial.title : t.secrets.addNew}</strong>
          <button className="icon-btn" onClick={() => setEditingSecret(null)}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.secrets.titleLabel} *</label>
                <input
                  className="form-input"
                  value={title}
                  required
                  placeholder="PostgreSQL Prod / GitHub Token"
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.secrets.category}</label>
                <select
                  className="form-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SecretCategory)}
                >
                  <option value="password">{t.secrets.categories.password}</option>
                  <option value="database">{t.secrets.categories.database}</option>
                  <option value="api_token">{t.secrets.categories.api_token}</option>
                  <option value="ssh_key">{t.secrets.categories.ssh_key}</option>
                  <option value="note">{t.secrets.categories.note}</option>
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.ssh.group}</label>
                <input
                  className="form-input"
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.ssh.tags}</label>
                <input
                  className="form-input"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t.secrets.hostOrUrl}</label>
              <input
                className="form-input mono"
                value={hostOrUrl}
                placeholder="db.internal:5432 lub https://..."
                onChange={(e) => setHostOrUrl(e.target.value)}
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.secrets.username}</label>
                <input
                  className="form-input mono"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="form-group">
                <div className="card-row">
                  <label className="form-label">{t.secrets.password}</label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setPassword(generateStrongPassword())}
                  >
                    <RefreshCw size={11} /> {t.secrets.generatePassword}
                  </button>
                </div>
                <input
                  className="form-input mono"
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <div className="card-row">
                <label className="form-label">{t.secrets.customFields}</label>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setCustomFields((prev) => [
                      ...prev,
                      { key: '', value: '', secret: false },
                    ])
                  }
                >
                  <Plus size={12} /> {t.secrets.addField}
                </button>
              </div>
              {customFields.map((field, idx) => (
                <div
                  key={idx}
                  style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr auto', gap: 6 }}
                >
                  <input
                    className="form-input"
                    placeholder="Key (np. DB_NAME)"
                    value={field.key}
                    onChange={(e) =>
                      setCustomFields((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, key: e.target.value } : f))
                      )
                    }
                  />
                  <input
                    className="form-input mono"
                    placeholder="Value"
                    value={field.value}
                    onChange={(e) =>
                      setCustomFields((prev) =>
                        prev.map((f, i) =>
                          i === idx ? { ...f, value: e.target.value } : f
                        )
                      )
                    }
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() =>
                      setCustomFields((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="form-group">
              <label className="form-label">{t.ssh.notes}</label>
              <textarea
                className="form-textarea"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={() => setEditingSecret(null)}>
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
