import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Code2,
  Columns2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileDown,
  FolderOpen,
  History,
  KeyRound,
  Lock,
  Monitor,
  Play,
  Plus,
  Search,
  Server,
  Settings,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Unlock,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { getTranslations } from '../../shared/i18n';
import type { AliasItem, RdpConnection, SshConnection } from '../../shared/types';
import { useAppStore, type SidebarView } from '../store/useAppStore';
import { findLeaf } from '../store/splitTree';
import { VaultLockPanel } from './VaultLockPanel';
import { SettingsPanel } from './SettingsPanel';
import { FileBrowser } from './FileBrowser';
import { AiSidebarPanel } from './AiSidebarPanel';
import { HistoryAndLogsPanel } from './HistoryAndLogsPanel';
import { extractSnippetParams } from './SnippetModals';

export const Sidebar: React.FC = () => {
  const {
    sidebarOpen,
    sidebarView,
    setSidebarView,
    settings,
    shells,
    vaultStatus,
    vaultData,
    tunnelStatuses,
    history,
    tabs,
    activeTabId,
    openLocalTab,
    openSshTab,
    openRdpTab,
    splitActivePaneWithSsh,
    splitActivePaneWithRdp,
    lockVault,
    setVaultData,
    setEditingSsh,
    setEditingRdp,
    setEditingSecret,
    setEditingSnippet,
    setRunningSnippet,
    setEditingTunnel,
    setTunnelStatus,
    sendCommandToActiveTerminal,
    updateSettings,
    clearHistory,
    pushToast,
  } = useAppStore();

  const t = getTranslations(settings?.locale ?? 'pl');

  const [sshFilter, setSshFilter] = useState('');
  const [rdpFilter, setRdpFilter] = useState('');
  const [secretFilter, setSecretFilter] = useState('');
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [snippetSubTab, setSnippetSubTab] = useState<'snippets' | 'aliases'>('snippets');
  const [newAliasName, setNewAliasName] = useState('');
  const [newAliasCmd, setNewAliasCmd] = useState('');
  const [newAliasShell, setNewAliasShell] = useState<'all' | 'posix' | 'powershell' | 'cmd'>('all');
  const [fileBrowserMode, setFileBrowserMode] = useState<'local' | 'sftp'>('local');
  const [sidebarWidth, setSidebarWidth] = useState<number>(settings?.sidebarWidth ?? 310);
  const [resizingSidebar, setResizingSidebar] = useState(false);

  useEffect(() => {
    if (settings?.sidebarWidth) {
      setSidebarWidth(settings.sidebarWidth);
    }
  }, [settings?.sidebarWidth]);

  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizingSidebar(true);
    const startX = e.clientX;
    const startW = sidebarWidth;
    let latestW = startW;

    const onMove = (ev: MouseEvent) => {
      const maxW = Math.min(780, Math.floor(window.innerWidth * 0.65));
      latestW = Math.max(240, Math.min(maxW, startW + (ev.clientX - startX)));
      setSidebarWidth(latestW);
    };

    const onUp = () => {
      setResizingSidebar(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      updateSettings({ sidebarWidth: latestW });
      window.dispatchEvent(new Event('resize'));
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const activeTab = tabs.find((tb) => tb.id === activeTabId);
  const activeLeaf = activeTab ? findLeaf(activeTab.root, activeTab.activePaneId) : null;
  const activeSshConnected = Boolean(
    activeLeaf && activeLeaf.kind === 'ssh' && activeLeaf.status === 'connected'
  );
  const effectiveFileMode: 'local' | 'sftp' =
    fileBrowserMode === 'sftp' && activeSshConnected ? 'sftp' : 'local';

  const navItems: Array<{ id: SidebarView; icon: React.ReactNode; label: string }> = [
    { id: 'ssh', icon: <Server size={18} />, label: t.sidebar.ssh },
    { id: 'rdp', icon: <Monitor size={18} />, label: t.sidebar.rdp },
    { id: 'files', icon: <FolderOpen size={18} />, label: t.sidebar.files },
    { id: 'ai', icon: <Sparkles size={18} />, label: t.sidebar.ai },
    { id: 'secrets', icon: <KeyRound size={18} />, label: t.sidebar.secrets },
    { id: 'snippets', icon: <Code2 size={18} />, label: t.sidebar.snippets },
    { id: 'tunnels', icon: <ArrowRightLeft size={18} />, label: t.sidebar.tunnels },
    { id: 'history', icon: <History size={18} />, label: t.sidebar.history },
    { id: 'settings', icon: <Settings size={18} />, label: t.sidebar.settings },
  ];

  const groupedSsh = useMemo(() => {
    const list = vaultData?.sshConnections ?? [];
    const q = sshFilter.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.host.toLowerCase().includes(q) ||
            c.username.toLowerCase().includes(q) ||
            c.group.toLowerCase().includes(q) ||
            c.tags.some((tg) => tg.toLowerCase().includes(q))
        )
      : list;

    const groups = new Map<string, SshConnection[]>();
    filtered.forEach((c) => {
      const g = c.group || 'Default';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(c);
    });
    return Array.from(groups.entries());
  }, [vaultData, sshFilter]);

  const groupedRdp = useMemo(() => {
    const list = vaultData?.rdpConnections ?? [];
    const q = rdpFilter.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.host.toLowerCase().includes(q) ||
            c.username.toLowerCase().includes(q) ||
            c.group.toLowerCase().includes(q) ||
            c.tags.some((tg) => tg.toLowerCase().includes(q))
        )
      : list;

    const groups = new Map<string, RdpConnection[]>();
    filtered.forEach((c) => {
      const g = c.group || 'Windows Servers';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(c);
    });
    return Array.from(groups.entries());
  }, [vaultData, rdpFilter]);

  const filteredSecrets = useMemo(() => {
    const list = vaultData?.secrets ?? [];
    const q = secretFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.hostOrUrl && s.hostOrUrl.toLowerCase().includes(q)) ||
        (s.username && s.username.toLowerCase().includes(q)) ||
        s.group.toLowerCase().includes(q) ||
        s.tags.some((tg) => tg.toLowerCase().includes(q))
    );
  }, [vaultData, secretFilter]);

  const copySecret = async (val: string | undefined) => {
    if (!val) return;
    const res = await window.omniterm.vault.copySecret(val);
    pushToast(
      t.vault.copiedToast.replace('{sec}', String(res.clearAfterSeconds)),
      'success'
    );
  };

  const handleImportSshConfig = async () => {
    try {
      const res = await window.omniterm.vault.importSshConfig();
      setVaultData(res.payload);
      pushToast(
        t.ssh.importedCount.replace('{count}', String(res.imported)),
        res.imported > 0 ? 'success' : 'info'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleDeleteSsh = async (conn: SshConnection) => {
    if (!window.confirm(`Usunąć połączenie "${conn.name}"?`)) return;
    const payload = await window.omniterm.vault.deleteSsh(conn.id);
    setVaultData(payload);
  };

  const handleDeleteRdp = async (conn: RdpConnection) => {
    if (!window.confirm(`Usunąć serwer RDP "${conn.name}"?`)) return;
    const payload = await window.omniterm.vault.deleteRdp(conn.id);
    setVaultData(payload);
  };

  const handleDeleteSecret = async (id: string, title: string) => {
    if (!window.confirm(`Usunąć wpis "${title}"?`)) return;
    const payload = await window.omniterm.vault.deleteSecret(id);
    setVaultData(payload);
  };

  const handleToggleTunnel = async (tunnelId: string, currentlyActive: boolean) => {
    try {
      const st = currentlyActive
        ? await window.omniterm.tunnels.stop(tunnelId)
        : await window.omniterm.tunnels.start(tunnelId);
      setTunnelStatus(st);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleAddAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || !newAliasName.trim() || !newAliasCmd.trim()) return;
    const next: AliasItem = {
      id: uuidv4(),
      name: newAliasName.trim(),
      command: newAliasCmd.trim(),
      shells: [newAliasShell],
    };
    await updateSettings({ aliases: [next, ...(settings.aliases ?? [])] });
    setNewAliasName('');
    setNewAliasCmd('');
    pushToast('Dodano alias cross-platform (aktywny w nowych kartach)', 'success');
  };

  const handleDeleteAlias = async (id: string) => {
    if (!settings) return;
    await updateSettings({
      aliases: (settings.aliases ?? []).filter((a) => a.id !== id),
    });
  };

  const handleDeleteSnippet = async (id: string) => {
    if (!settings) return;
    await updateSettings({
      snippets: (settings.snippets ?? []).filter((s) => s.id !== id),
    });
  };

  const vaultUnlocked = Boolean(vaultStatus?.unlocked);

  return (
    <>
      <div className="activity-bar">
        {navItems.map((item) => (
          <button
            key={item.id}
            className={`activity-btn ${sidebarOpen && sidebarView === item.id ? 'active' : ''}`}
            title={item.label}
            onClick={() => setSidebarView(item.id)}
          >
            {item.icon}
          </button>
        ))}

        <div className="activity-spacer" />

        <button
          className="activity-btn"
          style={{
            color: vaultUnlocked ? 'var(--success)' : 'var(--warning)',
          }}
          title={vaultUnlocked ? t.sidebar.lockVault : t.sidebar.unlockVault}
          onClick={() => {
            if (vaultUnlocked) {
              lockVault();
              pushToast(t.vault.vaultLockedToast, 'info');
            } else {
              setSidebarView('ssh');
            }
          }}
        >
          {vaultUnlocked ? <Unlock size={17} /> : <Lock size={17} />}
        </button>
      </div>

      {sidebarOpen && (
        <>
          <div className="sidebar-panel" style={{ width: sidebarWidth }}>
          <div className="sidebar-header">
            <div className="sidebar-title">
              {sidebarView === 'ssh' && t.ssh.title}
              {sidebarView === 'rdp' && t.rdp.title}
              {sidebarView === 'files' && t.sidebar.files}
              {sidebarView === 'ai' && t.ai.title}
              {sidebarView === 'secrets' && t.secrets.title}
              {sidebarView === 'snippets' && t.snippets.title}
              {sidebarView === 'tunnels' && t.tunnels.title}
              {sidebarView === 'history' && t.history.title}
              {sidebarView === 'settings' && t.settings.title}
            </div>

            {sidebarView === 'ssh' && vaultUnlocked && (
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  className="icon-btn"
                  title={t.ssh.importConfig}
                  onClick={handleImportSshConfig}
                >
                  <FileDown size={14} />
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => setEditingSsh('new')}
                >
                  <Plus size={13} />
                </button>
              </div>
            )}

            {sidebarView === 'rdp' && vaultUnlocked && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setEditingRdp('new')}
              >
                <Plus size={13} />
              </button>
            )}

            {sidebarView === 'secrets' && vaultUnlocked && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setEditingSecret('new')}
              >
                <Plus size={13} />
              </button>
            )}

            {sidebarView === 'snippets' && snippetSubTab === 'snippets' && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setEditingSnippet('new')}
              >
                <Plus size={13} />
              </button>
            )}

            {sidebarView === 'tunnels' && vaultUnlocked && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setEditingTunnel('new')}
              >
                <Plus size={13} />
              </button>
            )}
          </div>

          <div
            className="sidebar-content"
            style={
              sidebarView === 'files' || sidebarView === 'ai' || sidebarView === 'history'
                ? { overflowY: 'hidden' }
                : undefined
            }
          >
            {/* SSH CONNECTIONS + LOCAL SHELLS */}
            {sidebarView === 'ssh' && (
              <>
                <div className="section-label">{t.sidebar.shells}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {shells.map((sh) => (
                    <button
                      key={sh.id}
                      className="btn btn-sm"
                      onClick={() => openLocalTab(sh)}
                    >
                      <span
                        className="tab-color-dot"
                        style={{ background: sh.color }}
                      />
                      <Terminal size={11} />
                      <span>{sh.name}</span>
                    </button>
                  ))}
                </div>

                <div className="section-label" style={{ marginTop: 6 }}>
                  {t.ssh.title}
                </div>

                {!vaultUnlocked ? (
                  <VaultLockPanel />
                ) : (
                  <>
                    <div className="search-box">
                      <Search size={13} className="text-muted" />
                      <input
                        value={sshFilter}
                        placeholder={t.ssh.searchPlaceholder}
                        onChange={(e) => setSshFilter(e.target.value)}
                      />
                    </div>

                    {groupedSsh.length === 0 ? (
                      <div className="empty-state">{t.ssh.empty}</div>
                    ) : (
                      groupedSsh.map(([groupName, items]) => (
                        <div
                          key={groupName}
                          style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                        >
                          <div className="section-label">{groupName}</div>
                          {items.map((conn) => (
                            <div
                              key={conn.id}
                              className="card"
                              style={{ borderLeft: `3px solid ${conn.color}` }}
                            >
                              <div className="card-row">
                                <strong style={{ fontSize: 13 }}>{conn.name}</strong>
                                <span className="badge">
                                  {conn.authMethod === 'privateKey' ? 'KEY' : 'PWD'}
                                </span>
                              </div>
                              <div className="mono text-secondary" style={{ fontSize: 11.5 }}>
                                {conn.username}@{conn.host}:{conn.port}
                              </div>
                              {conn.tags.length > 0 && (
                                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                  {conn.tags.map((tg) => (
                                    <span key={tg} className="badge accent">
                                      #{tg}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="card-row" style={{ marginTop: 2 }}>
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <button
                                    className="btn btn-primary btn-sm"
                                    onClick={() => openSshTab(conn)}
                                  >
                                    <Play size={11} /> {t.ssh.connect}
                                  </button>
                                  <button
                                    className="btn btn-sm"
                                    title={t.splitHorizontal}
                                    onClick={() =>
                                      splitActivePaneWithSsh('horizontal', conn)
                                    }
                                  >
                                    <Columns2 size={11} />
                                  </button>
                                </div>
                                <div style={{ display: 'flex', gap: 2 }}>
                                  <button
                                    className="icon-btn"
                                    style={{ height: 24, minWidth: 24, padding: 0 }}
                                    title={t.ssh.edit}
                                    onClick={() => setEditingSsh(conn)}
                                  >
                                    <Edit3 size={12} />
                                  </button>
                                  <button
                                    className="icon-btn"
                                    style={{ height: 24, minWidth: 24, padding: 0 }}
                                    title={t.ssh.delete}
                                    onClick={() => handleDeleteSsh(conn)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ))
                    )}
                  </>
                )}
              </>
            )}

            {/* RDP REMOTE DESKTOP CONNECTIONS */}
            {sidebarView === 'rdp' && (
              <>
                {!vaultUnlocked ? (
                  <VaultLockPanel />
                ) : (
                  <>
                    <div className="search-box">
                      <Search size={13} className="text-muted" />
                      <input
                        value={rdpFilter}
                        placeholder={t.rdp.searchPlaceholder}
                        onChange={(e) => setRdpFilter(e.target.value)}
                      />
                    </div>

                    {groupedRdp.length === 0 ? (
                      <div className="empty-state">{t.rdp.empty}</div>
                    ) : (
                      groupedRdp.map(([groupName, items]) => (
                        <div
                          key={groupName}
                          style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                        >
                          <div className="section-label">{groupName}</div>
                          {items.map((conn) => (
                            <div
                              key={conn.id}
                              className="card"
                              style={{ borderLeft: `3px solid ${conn.color}` }}
                            >
                              <div className="card-row">
                                <strong style={{ fontSize: 13 }}>{conn.name}</strong>
                                <span className="badge accent">RDP</span>
                              </div>
                              <div className="mono text-secondary" style={{ fontSize: 11.5 }}>
                                {conn.domain ? `${conn.domain}\\` : ''}
                                {conn.username}@{conn.host}:{conn.port}
                              </div>
                              {conn.tags.length > 0 && (
                                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                  {conn.tags.map((tg) => (
                                    <span key={tg} className="badge">
                                      #{tg}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="card-row" style={{ marginTop: 2 }}>
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <button
                                    className="btn btn-primary btn-sm"
                                    onClick={() => openRdpTab(conn)}
                                  >
                                    <Monitor size={11} /> {t.rdp.connect}
                                  </button>
                                  <button
                                    className="btn btn-sm"
                                    title={t.splitHorizontal}
                                    onClick={() =>
                                      splitActivePaneWithRdp('horizontal', conn)
                                    }
                                  >
                                    <Columns2 size={11} />
                                  </button>
                                </div>
                                <div style={{ display: 'flex', gap: 2 }}>
                                  <button
                                    className="icon-btn"
                                    style={{ height: 24, minWidth: 24, padding: 0 }}
                                    title={t.ssh.edit}
                                    onClick={() => setEditingRdp(conn)}
                                  >
                                    <Edit3 size={12} />
                                  </button>
                                  <button
                                    className="icon-btn"
                                    style={{ height: 24, minWidth: 24, padding: 0 }}
                                    title={t.ssh.delete}
                                    onClick={() => handleDeleteRdp(conn)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ))
                    )}
                  </>
                )}
              </>
            )}

            {/* FILE BROWSER (LOCAL + SFTP) */}
            {sidebarView === 'files' && (
              <FileBrowser
                mode={effectiveFileMode}
                sessionId={activeSshConnected ? activeLeaf?.sessionId : undefined}
                variant="sidebar"
                onModeChange={(m) => setFileBrowserMode(m)}
                canSwitchToSftp={activeSshConnected}
              />
            )}

            {/* AI TERMINAL ASSISTANT */}
            {sidebarView === 'ai' && <AiSidebarPanel />}

            {/* SECRETS VAULT */}
            {sidebarView === 'secrets' && (
              <>
                {!vaultUnlocked ? (
                  <VaultLockPanel />
                ) : (
                  <>
                    <div className="search-box">
                      <Search size={13} className="text-muted" />
                      <input
                        value={secretFilter}
                        placeholder={t.secrets.searchPlaceholder}
                        onChange={(e) => setSecretFilter(e.target.value)}
                      />
                    </div>

                    {filteredSecrets.length === 0 ? (
                      <div className="empty-state">{t.secrets.empty}</div>
                    ) : (
                      filteredSecrets.map((sec) => {
                        const revealed = Boolean(revealedSecrets[sec.id]);
                        return (
                          <div key={sec.id} className="card">
                            <div className="card-row">
                              <strong>{sec.title}</strong>
                              <span className="badge accent">
                                {t.secrets.categories[sec.category]}
                              </span>
                            </div>

                            {sec.hostOrUrl && (
                              <div className="card-row">
                                <span
                                  className="mono text-secondary"
                                  style={{
                                    fontSize: 11.5,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {sec.hostOrUrl}
                                </span>
                                <button
                                  className="icon-btn"
                                  style={{ height: 22, minWidth: 22, padding: 0 }}
                                  title={t.secrets.copyHost}
                                  onClick={() => copySecret(sec.hostOrUrl)}
                                >
                                  <Copy size={11} />
                                </button>
                              </div>
                            )}

                            {sec.username && (
                              <div className="card-row">
                                <span className="mono text-secondary" style={{ fontSize: 11.5 }}>
                                  {sec.username}
                                </span>
                                <button
                                  className="icon-btn"
                                  style={{ height: 22, minWidth: 22, padding: 0 }}
                                  title={t.secrets.copyLogin}
                                  onClick={() => copySecret(sec.username)}
                                >
                                  <Copy size={11} />
                                </button>
                              </div>
                            )}

                            {sec.password && (
                              <div className="card-row">
                                <span className="mono" style={{ fontSize: 11.5 }}>
                                  {revealed ? sec.password : '••••••••••••'}
                                </span>
                                <div style={{ display: 'flex', gap: 2 }}>
                                  <button
                                    className="icon-btn"
                                    style={{ height: 22, minWidth: 22, padding: 0 }}
                                    title={revealed ? t.secrets.hide : t.secrets.reveal}
                                    onClick={() =>
                                      setRevealedSecrets((prev) => ({
                                        ...prev,
                                        [sec.id]: !prev[sec.id],
                                      }))
                                    }
                                  >
                                    {revealed ? <EyeOff size={11} /> : <Eye size={11} />}
                                  </button>
                                  <button
                                    className="icon-btn"
                                    style={{ height: 22, minWidth: 22, padding: 0 }}
                                    title={t.secrets.copyPassword}
                                    onClick={() => copySecret(sec.password)}
                                  >
                                    <Copy size={11} />
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="card-row" style={{ marginTop: 2 }}>
                              <span className="text-muted" style={{ fontSize: 11 }}>
                                {sec.group}
                              </span>
                              <div style={{ display: 'flex', gap: 2 }}>
                                <button
                                  className="icon-btn"
                                  style={{ height: 24, minWidth: 24, padding: 0 }}
                                  onClick={() => setEditingSecret(sec)}
                                >
                                  <Edit3 size={12} />
                                </button>
                                <button
                                  className="icon-btn"
                                  style={{ height: 24, minWidth: 24, padding: 0 }}
                                  onClick={() => handleDeleteSecret(sec.id, sec.title)}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                )}
              </>
            )}

            {/* SNIPPETS & UNIFIED ALIASES */}
            {sidebarView === 'snippets' && settings && (
              <>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className={`btn btn-sm ${snippetSubTab === 'snippets' ? 'btn-primary' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setSnippetSubTab('snippets')}
                  >
                    {t.snippets.tabSnippets}
                  </button>
                  <button
                    className={`btn btn-sm ${snippetSubTab === 'aliases' ? 'btn-primary' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setSnippetSubTab('aliases')}
                  >
                    {t.snippets.tabAliases}
                  </button>
                </div>

                {snippetSubTab === 'snippets' ? (
                  settings.snippets.length === 0 ? (
                    <div className="empty-state">{t.snippets.emptySnippets}</div>
                  ) : (
                    settings.snippets.map((snip) => (
                      <div key={snip.id} className="card">
                        <div className="card-row">
                          <strong>{snip.name}</strong>
                          <span className="badge">{snip.category}</span>
                        </div>
                        <div
                          className="mono text-secondary"
                          style={{
                            fontSize: 11.5,
                            background: 'var(--bg-primary)',
                            padding: '5px 7px',
                            borderRadius: 5,
                            wordBreak: 'break-all',
                          }}
                        >
                          {snip.command}
                        </div>
                        <div className="card-row">
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              const params = extractSnippetParams(snip.command);
                              if (params.length > 0) setRunningSnippet(snip);
                              else sendCommandToActiveTerminal(snip.command, snip.autoExecute, 'snippet');
                            }}
                          >
                            <Play size={11} /> {t.snippets.execute}
                          </button>
                          <div style={{ display: 'flex', gap: 2 }}>
                            <button
                              className="icon-btn"
                              style={{ height: 24, minWidth: 24, padding: 0 }}
                              onClick={() => setEditingSnippet(snip)}
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              className="icon-btn"
                              style={{ height: 24, minWidth: 24, padding: 0 }}
                              onClick={() => handleDeleteSnippet(snip.id)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )
                ) : (
                  <>
                    <div className="text-muted" style={{ fontSize: 11.5, lineHeight: 1.4 }}>
                      {t.snippets.aliasHint}
                    </div>
                    <form onSubmit={handleAddAlias} className="card" style={{ gap: 7 }}>
                      <input
                        className="form-input mono"
                        placeholder={t.snippets.aliasName}
                        value={newAliasName}
                        onChange={(e) => setNewAliasName(e.target.value)}
                      />
                      <input
                        className="form-input mono"
                        placeholder={t.snippets.aliasCommand}
                        value={newAliasCmd}
                        onChange={(e) => setNewAliasCmd(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select
                          className="form-select"
                          value={newAliasShell}
                          onChange={(e) =>
                            setNewAliasShell(
                              e.target.value as 'all' | 'posix' | 'powershell' | 'cmd'
                            )
                          }
                        >
                          <option value="all">All shells</option>
                          <option value="posix">Bash / ZSH / Git Bash</option>
                          <option value="powershell">PowerShell</option>
                          <option value="cmd">CMD</option>
                        </select>
                        <button className="btn btn-primary btn-sm" type="submit">
                          <Plus size={12} />
                        </button>
                      </div>
                    </form>

                    {settings.aliases.map((al) => (
                      <div key={al.id} className="card">
                        <div className="card-row">
                          <strong className="mono" style={{ color: 'var(--accent)' }}>
                            {al.name}
                          </strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span className="badge">{al.shells.join(',')}</span>
                            <button
                              className="icon-btn"
                              style={{ height: 22, minWidth: 22, padding: 0 }}
                              onClick={() => handleDeleteAlias(al.id)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                        <div className="mono text-secondary" style={{ fontSize: 11.5 }}>
                          {al.command}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}

            {/* SSH TUNNELS */}
            {sidebarView === 'tunnels' && (
              <>
                {!vaultUnlocked ? (
                  <VaultLockPanel />
                ) : (vaultData?.tunnels ?? []).length === 0 ? (
                  <div className="empty-state">{t.tunnels.empty}</div>
                ) : (
                  (vaultData?.tunnels ?? []).map((tun) => {
                    const st = tunnelStatuses[tun.id];
                    const active = Boolean(st?.active);
                    const hostObj = vaultData?.sshConnections.find(
                      (c) => c.id === tun.sshConnectionId
                    );
                    return (
                      <div key={tun.id} className="card">
                        <div className="card-row">
                          <strong>{tun.name}</strong>
                          <span className={`badge ${active ? 'success' : ''}`}>
                            {active ? t.tunnels.active : t.tunnels.inactive}
                          </span>
                        </div>
                        <div className="mono text-secondary" style={{ fontSize: 11 }}>
                          {tun.direction === 'local' ? '-L' : '-R'} {tun.bindHost}:
                          {tun.bindPort} → {tun.targetHost}:{tun.targetPort}
                        </div>
                        {hostObj && (
                          <div className="text-muted" style={{ fontSize: 11 }}>
                            via {hostObj.name} ({hostObj.host})
                          </div>
                        )}
                        {st?.error && (
                          <div style={{ color: 'var(--danger)', fontSize: 11 }}>{st.error}</div>
                        )}
                        <div className="card-row" style={{ marginTop: 2 }}>
                          <button
                            className={`btn btn-sm ${active ? 'btn-danger' : 'btn-primary'}`}
                            onClick={() => handleToggleTunnel(tun.id, active)}
                          >
                            {active ? <Square size={11} /> : <Play size={11} />}
                            {active ? t.tunnels.stop : t.tunnels.start}
                          </button>
                          <div style={{ display: 'flex', gap: 2 }}>
                            <button
                              className="icon-btn"
                              style={{ height: 24, minWidth: 24, padding: 0 }}
                              onClick={() => setEditingTunnel(tun)}
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              className="icon-btn"
                              style={{ height: 24, minWidth: 24, padding: 0 }}
                              onClick={async () => {
                                const payload = await window.omniterm.vault.deleteTunnel(tun.id);
                                setVaultData(payload);
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}

            {/* COMMAND HISTORY & APPLICATION LOGS */}
            {sidebarView === 'history' && <HistoryAndLogsPanel />}

            {/* SETTINGS */}
            {sidebarView === 'settings' && <SettingsPanel />}
          </div>
        </div>
        <div
          className={`sidebar-resize-handle ${resizingSidebar ? 'dragging' : ''}`}
          title={t.sftp.resizeHint}
          onMouseDown={startSidebarResize}
        />
        </>
      )}
    </>
  );
};
