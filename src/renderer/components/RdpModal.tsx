import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { SshConnection } from '../../shared/types';
import { TAB_COLORS } from '../../shared/themes';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

const RESOLUTION_PRESETS = [
  { label: 'Auto (dopasuj do karty)', width: 0, height: 0 },
  { label: '1280 × 720 (HD)', width: 1280, height: 720 },
  { label: '1366 × 768', width: 1366, height: 768 },
  { label: '1600 × 900 (HD+)', width: 1600, height: 900 },
  { label: '1920 × 1080 (Full HD)', width: 1920, height: 1080 },
];

export const RdpModal: React.FC = () => {
  const {
    editingRdp,
    setEditingRdp,
    vaultData,
    setVaultData,
    settings,
    pushToast,
  } = useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const initial = editingRdp && editingRdp !== 'new' ? editingRdp : null;

  const [name, setName] = useState(initial?.name ?? '');
  const [group, setGroup] = useState(initial?.group ?? 'Windows Servers');
  const [host, setHost] = useState(initial?.host ?? '');
  const [port, setPort] = useState(String(initial?.port ?? 3389));
  const [domain, setDomain] = useState(initial?.domain ?? '');
  const [username, setUsername] = useState(initial?.username ?? 'Administrator');
  const [password, setPassword] = useState(initial?.password ?? '');
  const [resolutionKey, setResolutionKey] = useState(
    initial?.width && initial?.height ? `${initial.width}x${initial.height}` : '0x0'
  );
  const [enableCredssp, setEnableCredssp] = useState(initial?.enableCredssp ?? true);
  const [jumpHostId, setJumpHostId] = useState(initial?.jumpHostId ?? '');
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(', '));
  const [color, setColor] = useState(initial?.color ?? TAB_COLORS[5]);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);

  if (!editingRdp) return null;

  const sshBastions = vaultData?.sshConnections ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!host.trim() || !username.trim()) return;
    setSaving(true);
    try {
      const [wStr, hStr] = resolutionKey.split('x');
      const width = parseInt(wStr, 10) || 0;
      const height = parseInt(hStr, 10) || 0;

      const payload = await window.omniterm.vault.saveRdp({
        id: initial?.id,
        name: name.trim() || `${username.trim()}@${host.trim()}`,
        group: group.trim() || 'Default',
        tags: tagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        color,
        host: host.trim(),
        port: Math.max(1, Math.min(65535, parseInt(port, 10) || 3389)),
        domain: domain.trim() || undefined,
        username: username.trim(),
        password: password || undefined,
        width: width > 0 ? width : undefined,
        height: height > 0 ? height : undefined,
        enableCredssp,
        jumpHostId: jumpHostId || undefined,
        notes: notes.trim() || undefined,
      });
      setVaultData(payload);
      setEditingRdp(null);
      pushToast('Zapisano i zaszyfrowano serwer RDP', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={() => setEditingRdp(null)}>
      <div className="modal-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong>{initial ? `${t.ssh.edit}: ${initial.name}` : t.rdp.addNew}</strong>
          <button className="icon-btn" onClick={() => setEditingRdp(null)}>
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
                  placeholder="win-dc-01"
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.ssh.group}</label>
                <input
                  className="form-input"
                  value={group}
                  placeholder="Windows Servers"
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
                  placeholder="192.168.1.20 lub win.example.com"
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
                <label className="form-label">{t.rdp.domain}</label>
                <input
                  className="form-input mono"
                  value={domain}
                  placeholder="CORP"
                  onChange={(e) => setDomain(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t.ssh.password}</label>
              <input
                className="form-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.rdp.resolution}</label>
                <select
                  className="form-select"
                  value={resolutionKey}
                  onChange={(e) => setResolutionKey(e.target.value)}
                >
                  {RESOLUTION_PRESETS.map((p) => (
                    <option key={`${p.width}x${p.height}`} value={`${p.width}x${p.height}`}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">{t.rdp.jumpHost}</label>
                <select
                  className="form-select"
                  value={jumpHostId}
                  onChange={(e) => setJumpHostId(e.target.value)}
                >
                  <option value="">{t.ssh.noJumpHost}</option>
                  {sshBastions.map((c: SshConnection) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.username}@{c.host})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={enableCredssp}
                onChange={(e) => setEnableCredssp(e.target.checked)}
              />
              <span>{t.rdp.enableCredssp}</span>
            </label>

            <div className="form-group">
              <label className="form-label">{t.ssh.tags}</label>
              <input
                className="form-input"
                value={tagsText}
                placeholder="windows, ad, prod"
                onChange={(e) => setTagsText(e.target.value)}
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
                style={{ minHeight: 50 }}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={() => setEditingRdp(null)}>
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
