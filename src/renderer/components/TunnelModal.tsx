import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { TunnelDirection } from '../../shared/types';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

export const TunnelModal: React.FC = () => {
  const {
    editingTunnel,
    setEditingTunnel,
    vaultData,
    setVaultData,
    settings,
    pushToast,
  } = useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const initial = editingTunnel && editingTunnel !== 'new' ? editingTunnel : null;
  const connections = vaultData?.sshConnections ?? [];

  const [name, setName] = useState(initial?.name ?? '');
  const [sshConnectionId, setSshConnectionId] = useState(
    initial?.sshConnectionId ?? connections[0]?.id ?? ''
  );
  const [direction, setDirection] = useState<TunnelDirection>(
    initial?.direction ?? 'local'
  );
  const [bindHost, setBindHost] = useState(initial?.bindHost ?? '127.0.0.1');
  const [bindPort, setBindPort] = useState(String(initial?.bindPort ?? 5432));
  const [targetHost, setTargetHost] = useState(initial?.targetHost ?? '127.0.0.1');
  const [targetPort, setTargetPort] = useState(String(initial?.targetPort ?? 5432));
  const [notes, setNotes] = useState(initial?.notes ?? '');

  if (!editingTunnel) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sshConnectionId) return;
    try {
      const payload = await window.omniterm.vault.saveTunnel({
        id: initial?.id ?? '',
        name: name.trim() || `${direction.toUpperCase()} :${bindPort} -> ${targetHost}:${targetPort}`,
        sshConnectionId,
        direction,
        bindHost: bindHost.trim() || '127.0.0.1',
        bindPort: parseInt(bindPort, 10) || 8080,
        targetHost: targetHost.trim() || '127.0.0.1',
        targetPort: parseInt(targetPort, 10) || 8080,
        notes: notes.trim() || undefined,
      });
      setVaultData(payload);
      setEditingTunnel(null);
      pushToast('Zapisano konfigurację tunelu SSH', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={() => setEditingTunnel(null)}>
      <div className="modal-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <strong>{initial ? initial.name : t.tunnels.addNew}</strong>
          <button className="icon-btn" onClick={() => setEditingTunnel(null)}>
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">{t.ssh.name}</label>
              <input
                className="form-input"
                value={name}
                placeholder="Postgres Production Tunnel"
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-group">
              <label className="form-label">{t.tunnels.sshHost} *</label>
              <select
                className="form-select"
                required
                value={sshConnectionId}
                onChange={(e) => setSshConnectionId(e.target.value)}
              >
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.username}@{c.host}:{c.port})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">{t.tunnels.direction}</label>
              <select
                className="form-select"
                value={direction}
                onChange={(e) => setDirection(e.target.value as TunnelDirection)}
              >
                <option value="local">{t.tunnels.local}</option>
                <option value="remote">{t.tunnels.remote}</option>
              </select>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.tunnels.bindHost}</label>
                <input
                  className="form-input mono"
                  value={bindHost}
                  onChange={(e) => setBindHost(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.tunnels.bindPort}</label>
                <input
                  className="form-input mono"
                  type="number"
                  value={bindPort}
                  onChange={(e) => setBindPort(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">{t.tunnels.targetHost}</label>
                <input
                  className="form-input mono"
                  value={targetHost}
                  onChange={(e) => setTargetHost(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{t.tunnels.targetPort}</label>
                <input
                  className="form-input mono"
                  type="number"
                  value={targetPort}
                  onChange={(e) => setTargetPort(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{t.ssh.notes}</label>
              <input
                className="form-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={() => setEditingTunnel(null)}>
              {t.ssh.cancel}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!sshConnectionId}
            >
              {t.ssh.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
