import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { getTranslations } from '../../shared/i18n';

function scorePassword(pwd: string): number {
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)) score += 1;
  return score;
}

export const VaultLockPanel: React.FC = () => {
  const { settings, vaultStatus, refreshVault, pushToast } = useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [rememberKeychain, setRememberKeychain] = useState(
    Boolean(vaultStatus?.keychainEnabled)
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!vaultStatus) return null;

  const isSetup = !vaultStatus.initialized;
  const strength = scorePassword(password);
  const strengthLabels = [
    t.vault.strengthWeak,
    t.vault.strengthWeak,
    t.vault.strengthMedium,
    t.vault.strengthStrong,
    t.vault.strengthVeryStrong,
  ];
  const strengthColors = [
    'var(--danger)',
    'var(--danger)',
    'var(--warning)',
    'var(--accent)',
    'var(--success)',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup) {
      if (password.length < 8) {
        setError(t.vault.passwordTooShort);
        return;
      }
      if (password !== confirm) {
        setError(t.vault.passwordMismatch);
        return;
      }
    }

    setBusy(true);
    try {
      if (isSetup) {
        await window.omniterm.vault.initialize(password, rememberKeychain);
      } else {
        await window.omniterm.vault.unlock(password, rememberKeychain);
      }
      setPassword('');
      setConfirm('');
      await refreshVault();
      pushToast(t.vault.vaultUnlockedToast, 'success');
    } catch {
      setError(t.vault.wrongPassword);
    } finally {
      setBusy(false);
    }
  };

  const handleKeychainUnlock = async () => {
    setError(null);
    setBusy(true);
    try {
      await window.omniterm.vault.unlockKeychain();
      await refreshVault();
      pushToast(t.vault.vaultUnlockedToast, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.vault.wrongPassword);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vault-inline-card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 9,
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {isSetup ? <ShieldCheck size={18} /> : <Lock size={18} />}
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>
            {isSetup ? t.vault.setupTitle : t.vault.lockedTitle}
          </div>
          <div className="text-muted" style={{ fontSize: 11 }}>
            AES-256-GCM • scrypt KDF
          </div>
        </div>
      </div>

      <p className="text-secondary" style={{ fontSize: 12, lineHeight: 1.45 }}>
        {isSetup ? t.vault.setupSubtitle : t.vault.lockedSubtitle}
      </p>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        <div className="form-group">
          <label className="form-label">{t.vault.masterPassword}</label>
          <input
            className="form-input"
            type="password"
            value={password}
            placeholder={t.vault.passwordPlaceholder}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
          />
        </div>

        {isSetup && password.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="strength-bar">
              <div
                className="strength-fill"
                style={{
                  width: `${Math.max(15, (strength / 4) * 100)}%`,
                  background: strengthColors[strength],
                }}
              />
            </div>
            <span style={{ fontSize: 11, color: strengthColors[strength] }}>
              {strengthLabels[strength]}
            </span>
          </div>
        )}

        {isSetup && (
          <div className="form-group">
            <label className="form-label">{t.vault.confirmPassword}</label>
            <input
              className="form-input"
              type="password"
              value={confirm}
              placeholder={t.vault.passwordPlaceholder}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
        )}

        {vaultStatus.keychainAvailable && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 11.5,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={rememberKeychain}
              onChange={(e) => setRememberKeychain(e.target.checked)}
            />
            <span>{t.vault.rememberKeychain}</span>
          </label>
        )}

        {error && (
          <div style={{ fontSize: 12, color: 'var(--danger)', fontWeight: 500 }}>{error}</div>
        )}

        <button className="btn btn-primary" type="submit" disabled={busy}>
          <KeyRound size={14} />
          {busy ? '...' : isSetup ? t.vault.createButton : t.vault.unlockButton}
        </button>

        {!isSetup && vaultStatus.keychainEnabled && (
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={handleKeychainUnlock}
          >
            <ShieldCheck size={14} />
            {t.vault.unlockKeychainButton}
          </button>
        )}
      </form>
    </div>
  );
};
