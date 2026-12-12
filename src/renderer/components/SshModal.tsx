import React, { useState } from 'react';
import { FolderOpen, X } from 'lucide-react';
import type { SshAuthMethod, SshConnection } from '../../shared/types';
import { TAB_COLORS } from '../../shared/themes';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

export const SshModal: React.FC = () => {
  const {
    editingSsh,
    setEditingSsh,
    vaultData,
    setVaultData,
    settings,
    pushToast,
  } = useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const initial = editingSsh && editingSsh !== 'new' ? editingSsh : null;

  const [name, setName] = useState(initial?.name ?? '');
  const [group, setGroup] = useState(initial?.group ?? 'Production');
  const [host, setHost] = useState(initial?.host ?? '');
  const [port, setPort] = useState(String(initial?.port ?? 22));
  const [username, setUsername] = useState(initial?.username ?? 'root');
  const [authMethod, setAuthMethod] = useState<SshAuthMethod>(
    initial?.authMethod ?? 'password'
  );
  const [password, setPassword] = useState(initial?.password ?? '');
  const [privateKey, setPrivateKey] = useState(initial?.privateKey ?? '');
  const [privateKeyPath, setPrivateKeyPath] = useState(initial?.privateKeyPath ?? '');
  const [passphrase, setPassphrase] = useState(initial?.passphrase ?? '');
  const [jumpHostId, setJumpHostId] = useState(initial?.jumpHostId ?? '');
  const [startupCommand, setStartupCommand] = useState(initial?.startupCommand ?? '');
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(', '));
  const [color, setColor] = useState(initial?.color ?? TAB_COLORS[0]);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);

  if (!editingSsh) return null;

  const jumpOptions = (vaultData?.sshConnections ?? []).filter(
    (c) => !initial || c.id !== initial.id
  );

  const handleLoadKeyFile = async () => {
    try {
      const res = await window.omniterm.vault.readKeyFile();
      if (!res.canceled && res.content) {
        setPrivateKey(res.content);
        if (res.path) setPrivateKeyPath(res.path);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!host.trim() || !username.trim()) return;
    setSaving(true);
    try {
      const payload = await window.omniterm.vault.saveSsh({
        id: initial?.id,
        name: name.trim() || `${username.trim()}@${host.trim()}`,
        group: group.trim() || 'Default',
        tags: tagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        color,
        host: host.trim(),
        port: Math.max(1, Math.min(65535, parseInt(port, 10) || 22)),
        username: username.trim(),
        authMethod,
        password: authMethod === 'password' ? password : undefined,
        privateKey: authMethod === 'privateKey' ? privateKey : undefined,
        privateKeyPath: authMethod === 'privateKey' ? privateKeyPath : undefined,
        passphrase: authMethod === 'privateKey' ? passphrase : undefined,
        jumpHostId: jumpHostId || undefined,
        startupCommand: startupCommand.trim() || undefined,
        keepAliveIntervalSec: 30,
        notes: notes.trim() || undefined,
      });
      setVaultData(payload);
      setEditingSsh(null);
      pushToast('Zapisano i zaszyfrowano host SSH', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={() => setEditingSsh(null)}>
      <div className="modal-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong>{initial ? `${t.ssh.edit}: ${initial.name}` : t.ssh.addNew}</strong>
          <button className="icon-btn" onClick={() => setEditingSsh(null)}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.ssh.name}</label>
                <input
                  className="form-input"
                  value={name}
                  placeholder="prod-api-01"
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.ssh.group}</label>
                <input
                  className="form-input"
                  value={group}
                  placeholder="Production / Dev"
                  onChange={(e) => setGroup(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row" style={{ gridTemplateColumns: '2fr 1fr' }}>
              <div className="form-group">
                <label className="form-label">{t.ssh.host} *</label>
                <input
                  className="form-input mono"
                  value={host}
                  required
                  placeholder="192.168.1.50 lub server.example.com"
                  onChange={(e) => setHost(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.ssh.port}</label>
                <input
                  className="form-input mono"
                  type="number"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.ssh.username} *</label>
                <input
                  className="form-input mono"
                  value={username}
                  required
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.ssh.authMethod}</label>
                <select
                  className="form-select"
                  value={authMethod}
                  onChange={(e) => setAuthMethod(e.target.value as SshAuthMethod)}
                >
                  <option value="password">{t.ssh.authPassword}</option>
                  <option value="privateKey">{t.ssh.authPrivateKey}</option>
                </select>
              </div>
            </div>

            {authMethod === 'password' ? (
              <div className="form-group">
                <label className="form-label">{t.ssh.password}</label>
                <input
                  className="form-input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            ) : (
              <>
                <div className="form-group">
                  <div className="card-row">
                    <label className="form-label">{t.ssh.privateKey}</label>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleLoadKeyFile}
                    >
                      <FolderOpen size={12} /> {t.ssh.loadKeyFile}
                    </button>
                  </div>
                  <textarea
                    className="form-textarea"
                    value={privateKey}
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                    onChange={(e) => setPrivateKey(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t.ssh.passphrase}</label>
                  <input
                    className="form-input"
                    type="password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                  />
                </div>
              </>
            )}

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.ssh.jumpHost}</label>
                <select
                  className="form-select"
                  value={jumpHostId}
                  onChange={(e) => setJumpHostId(e.target.value)}
                >
                  <option value="">{t.ssh.noJumpHost}</option>
                  {jumpOptions.map((c: SshConnection) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.username}@{c.host})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">{t.ssh.tags}</label>
                <input
                  className="form-input"
                  value={tagsText}
                  placeholder="aws, linux, docker"
                  onChange={(e) => setTagsText(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t.ssh.startupCommand}</label>
              <input
                className="form-input mono"
                value={startupCommand}
                placeholder="cd /var/www && ls -la"
                onChange={(e) => setStartupCommand(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">{t.ssh.color}</label>
              <div className="color-swatches">
                {TAB_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`color-swatch ${color === c ? 'selected' : ''}`}
                    style={{ background: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t.ssh.notes}</label>
              <textarea
                className="form-textarea"
                style={{ minHeight: 54 }}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={() => setEditingSsh(null)}>
              {t.ssh.cancel}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {t.ssh.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
