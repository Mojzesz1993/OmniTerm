import React, { useState } from 'react';
import {
  Download,
  FolderSync,
  KeyRound,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { THEMES } from '../../shared/themes';
import { getTranslations } from '../../shared/i18n';
import type { CursorStyle, Locale } from '../../shared/types';
import { useAppStore } from '../store/useAppStore';

export const SettingsPanel: React.FC = () => {
  const {
    settings,
    shells,
    vaultStatus,
    updateSettings,
    refreshVault,
    setVaultStatus,
    setVaultData,
    pushToast,
  } = useAppStore();

  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [importPwd, setImportPwd] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);

  if (!settings) return null;
  const t = getTranslations(settings.locale);

  const handleChangeMasterPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 8) {
      pushToast(t.vault.passwordTooShort, 'danger');
      return;
    }
    try {
      await window.omniterm.vault.changeMasterPassword(curPwd, newPwd);
      setCurPwd('');
      setNewPwd('');
      pushToast('Hasło główne zostało zmienione, sejf zaszyfrowany ponownie!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t.vault.wrongPassword, 'danger');
    }
  };

  const handleExport = async () => {
    try {
      const res = await window.omniterm.vault.exportBackup();
      if (!res.canceled && res.path) {
        pushToast(`Wyeksportowano zaszyfrowany sejf: ${res.path}`, 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importPwd) return;
    try {
      const res = await window.omniterm.vault.importBackup(importPwd);
      if (!res.canceled && res.payload) {
        setVaultData(res.payload);
        setImportPwd('');
        setShowImportBox(false);
        pushToast('Zaimportowano i scalono zaszyfrowaną kopię sejfu!', 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t.vault.wrongPassword, 'danger');
    }
  };

  const handleCustomPath = async () => {
    try {
      const res = await window.omniterm.vault.selectCustomPath();
      if (!res.canceled && res.status) {
        setVaultStatus(res.status);
        await refreshVault();
        pushToast('Zaktualizowano ścieżkę pliku sejfu', 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleResetPath = async () => {
    const status = await window.omniterm.vault.resetPath();
    setVaultStatus(status);
    await refreshVault();
    pushToast('Przywrócono domyślną ścieżkę sejfu', 'info');
  };

  const handleToggleKeychain = async (enabled: boolean) => {
    try {
      const status = await window.omniterm.vault.setKeychainEnabled(enabled);
      setVaultStatus(status);
      pushToast(
        enabled ? 'Włączono pęk kluczy systemu' : 'Wyłączono pęk kluczy systemu',
        'info'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Appearance */}
      <div className="section-label">{t.settings.appearance}</div>
      <div className="card" style={{ gap: 10 }}>
        <div className="form-group">
          <label className="form-label">{t.settings.language}</label>
          <select
            className="form-select"
            value={settings.locale}
            onChange={(e) => updateSettings({ locale: e.target.value as Locale })}
          >
            <option value="pl">Polski (PL)</option>
            <option value="en">English (EN)</option>
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">{t.settings.theme}</label>
          <select
            className="form-select"
            value={settings.themeId}
            onChange={(e) => updateSettings({ themeId: e.target.value })}
          >
            {THEMES.map((th) => (
              <option key={th.id} value={th.id}>
                {th.name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">{t.settings.defaultShell}</label>
          <select
            className="form-select"
            value={settings.defaultProfileId ?? ''}
            onChange={(e) =>
              updateSettings({ defaultProfileId: e.target.value || undefined })
            }
          >
            <option value="">Auto</option>
            {shells.map((sh) => (
              <option key={sh.id} value={sh.id}>
                {sh.name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">{t.settings.fontFamily}</label>
          <input
            className="form-input mono"
            style={{ fontSize: 11.5 }}
            value={settings.fontFamily}
            onChange={(e) => updateSettings({ fontFamily: e.target.value })}
          />
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">{t.settings.fontSize}</label>
            <input
              className="form-input"
              type="number"
              min={10}
              max={24}
              value={settings.fontSize}
              onChange={(e) =>
                updateSettings({ fontSize: Math.max(10, parseInt(e.target.value, 10) || 14) })
              }
            />
          </div>
          <div className="form-group">
            <label className="form-label">{t.settings.cursorStyle}</label>
            <select
              className="form-select"
              value={settings.cursorStyle}
              onChange={(e) =>
                updateSettings({ cursorStyle: e.target.value as CursorStyle })
              }
            >
              <option value="bar">Bar</option>
              <option value="block">Block</option>
              <option value="underline">Underline</option>
            </select>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">{t.settings.scrollback}</label>
          <input
            className="form-input"
            type="number"
            min={500}
            max={100000}
            step={500}
            value={settings.scrollback}
            onChange={(e) =>
              updateSettings({ scrollback: parseInt(e.target.value, 10) || 10000 })
            }
          />
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={settings.cursorBlink}
            onChange={(e) => updateSettings({ cursorBlink: e.target.checked })}
          />
          <span>{t.settings.cursorBlink}</span>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={settings.copyOnSelect}
            onChange={(e) => updateSettings({ copyOnSelect: e.target.checked })}
          />
          <span>{t.settings.copyOnSelect}</span>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={settings.rightClickPaste}
            onChange={(e) => updateSettings({ rightClickPaste: e.target.checked })}
          />
          <span>{t.settings.rightClickPaste}</span>
        </label>
      </div>

      {/* Security & Vault */}
      <div className="section-label">{t.settings.security}</div>
      <div className="card" style={{ gap: 10 }}>
        {vaultStatus && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--success)' }}>
            <ShieldCheck size={14} />
            <span>{vaultStatus.kdfAlgorithm}</span>
          </div>
        )}

        <div className="form-group">
          <label className="form-label">{t.settings.vaultLocation}</label>
          <div
            className="mono text-secondary"
            style={{
              fontSize: 11,
              background: 'var(--bg-primary)',
              padding: '6px 8px',
              borderRadius: 6,
              border: '1px solid var(--border)',
              wordBreak: 'break-all',
            }}
          >
            {vaultStatus?.vaultPath}
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
            <button className="btn btn-sm" style={{ flex: 1 }} onClick={handleCustomPath}>
              <FolderSync size={12} /> {t.settings.changePath}
            </button>
            <button className="btn btn-sm" onClick={handleResetPath} title={t.settings.resetPath}>
              <RotateCcw size={12} />
            </button>
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">{t.settings.autoLock}</label>
            <input
              className="form-input"
              type="number"
              min={0}
              max={240}
              value={settings.autoLockMinutes}
              onChange={(e) =>
                updateSettings({ autoLockMinutes: Math.max(0, parseInt(e.target.value, 10) || 0) })
              }
            />
          </div>
          <div className="form-group">
            <label className="form-label">{t.settings.clipboardClear}</label>
            <input
              className="form-input"
              type="number"
              min={5}
              max={120}
              value={settings.clipboardClearSeconds}
              onChange={(e) =>
                updateSettings({
                  clipboardClearSeconds: Math.max(5, parseInt(e.target.value, 10) || 20),
                })
              }
            />
          </div>
        </div>

        {vaultStatus?.unlocked && vaultStatus.keychainAvailable && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={vaultStatus.keychainEnabled}
              onChange={(e) => handleToggleKeychain(e.target.checked)}
            />
            <span>{t.settings.keychainUnlock}</span>
          </label>
        )}

        {vaultStatus?.unlocked && (
          <>
            <div className="section-label" style={{ marginTop: 4 }}>
              {t.settings.backupSection}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn btn-sm" style={{ flex: 1 }} onClick={handleExport}>
                <Download size={12} /> {t.settings.exportVault}
              </button>
              <button
                className="btn btn-sm"
                style={{ flex: 1 }}
                onClick={() => setShowImportBox((v) => !v)}
              >
                <Upload size={12} /> {t.settings.importVault}
              </button>
            </div>

            {showImportBox && (
              <form
                onSubmit={handleImport}
                style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}
              >
                <label className="form-label">{t.settings.importVaultPasswordPrompt}</label>
                <input
                  className="form-input"
                  type="password"
                  value={importPwd}
                  onChange={(e) => setImportPwd(e.target.value)}
                />
                <button className="btn btn-primary btn-sm" type="submit">
                  {t.settings.importVault}
                </button>
              </form>
            )}

            <div className="section-label" style={{ marginTop: 6 }}>
              {t.settings.changeMasterPassword}
            </div>
            <form
              onSubmit={handleChangeMasterPassword}
              style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
            >
              <input
                className="form-input"
                type="password"
                placeholder={t.settings.currentPassword}
                value={curPwd}
                onChange={(e) => setCurPwd(e.target.value)}
              />
              <input
                className="form-input"
                type="password"
                placeholder={t.settings.newPassword}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
              />
              <button className="btn btn-sm" type="submit">
                <KeyRound size={12} /> {t.settings.updatePasswordBtn}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
