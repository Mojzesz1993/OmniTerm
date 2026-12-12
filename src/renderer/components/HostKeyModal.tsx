import React from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

export const HostKeyModal: React.FC = () => {
  const { hostKeyPrompt, setHostKeyPrompt, settings } = useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  if (!hostKeyPrompt) return null;

  const respond = async (accept: boolean) => {
    await window.omniterm.terminal.respondHostKey(hostKeyPrompt.promptId, accept);
    setHostKeyPrompt(null);
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-panel" style={{ maxWidth: 500 }}>
        <div className="modal-header">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: hostKeyPrompt.mismatch ? 'var(--danger)' : 'var(--warning)',
            }}
          >
            {hostKeyPrompt.mismatch ? <AlertTriangle size={18} /> : <ShieldCheck size={18} />}
            <strong>
              {hostKeyPrompt.mismatch
                ? t.ssh.hostKeyMismatchTitle
                : t.ssh.hostKeyTitle}
            </strong>
          </div>
        </div>

        <div className="modal-body">
          <p className="text-secondary" style={{ lineHeight: 1.5 }}>
            {hostKeyPrompt.mismatch
              ? t.ssh.hostKeyMismatchDesc
              : t.ssh.hostKeyNewDesc}
          </p>

          <div
            className="card mono"
            style={{ fontSize: 12, gap: 6, background: 'var(--bg-primary)' }}
          >
            <div>
              <span className="text-muted">Host: </span>
              <span>{hostKeyPrompt.hostPort}</span>
            </div>
            <div>
              <span className="text-muted">Algorithm: </span>
              <span>{hostKeyPrompt.algorithm}</span>
            </div>
            <div style={{ wordBreak: 'break-all' }}>
              <span className="text-muted">Fingerprint: </span>
              <span style={{ color: 'var(--accent)' }}>
                {hostKeyPrompt.fingerprintSha256}
              </span>
            </div>
            {hostKeyPrompt.previousFingerprint && (
              <div style={{ wordBreak: 'break-all', color: 'var(--danger)' }}>
                <span>Previous: </span>
                <span>{hostKeyPrompt.previousFingerprint}</span>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-danger" onClick={() => respond(false)}>
            {t.ssh.rejectConnection}
          </button>
          <button className="btn btn-primary" onClick={() => respond(true)}>
            {t.ssh.trustAndConnect}
          </button>
        </div>
      </div>
    </div>
  );
};
