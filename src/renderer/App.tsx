import React, { useEffect } from 'react';
import { Radio, Terminal } from 'lucide-react';
import { getThemeById } from '../shared/themes';
import { getTranslations } from '../shared/i18n';
import { useAppStore } from './store/useAppStore';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { SplitContainer } from './components/SplitContainer';
import { SshModal } from './components/SshModal';
import { RdpModal } from './components/RdpModal';
import { SecretModal } from './components/SecretModal';
import { SnippetEditorModal, SnippetRunnerModal } from './components/SnippetModals';
import { TunnelModal } from './components/TunnelModal';
import { HostKeyModal } from './components/HostKeyModal';
import { CommandPalette } from './components/CommandPalette';
import { ToastContainer } from './components/ToastContainer';

export const App: React.FC = () => {
  const {
    ready,
    settings,
    tabs,
    activeTabId,
    editingSsh,
    editingRdp,
    editingSecret,
    editingSnippet,
    runningSnippet,
    editingTunnel,
    hostKeyPrompt,
    bootstrap,
    openLocalTab,
    closeTab,
    setActiveTab,
    splitActivePane,
    toggleBroadcast,
    toggleSidebar,
    focusActivePaneAiDock,
    setCommandPaletteOpen,
    updateSessionStatus,
    setHostKeyPrompt,
    setVaultStatus,
    setVaultData,
    setTunnelStatus,
    appendAppLog,
    pushToast,
  } = useAppStore();

  const t = getTranslations(settings?.locale ?? 'pl');

  // Bootstrap app state & subscribe to Electron IPC events
  useEffect(() => {
    bootstrap();

    const offStatus = window.omniterm.terminal.onStatus((ev) => {
      updateSessionStatus(ev.sessionId, ev.status, ev.message);
    });

    const offHostKey = window.omniterm.terminal.onHostKeyPrompt((ev) => {
      setHostKeyPrompt(ev);
    });

    const offVaultLocked = window.omniterm.vault.onLocked((status) => {
      setVaultStatus(status);
      setVaultData(null);
      pushToast('Sejf został automatycznie zablokowany', 'warning');
    });

    const offTunnel = window.omniterm.tunnels.onStatus((st) => {
      setTunnelStatus(st);
    });

    const offLog = window.omniterm.logs.onEntry((entry) => {
      appendAppLog(entry);
    });

    return () => {
      offStatus();
      offHostKey();
      offVaultLocked();
      offTunnel();
      offLog();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Apply active theme CSS custom properties
  useEffect(() => {
    const theme = getThemeById(settings?.themeId ?? 'tokyo-night');
    const root = document.documentElement.style;
    root.setProperty('--bg-primary', theme.ui.bgPrimary);
    root.setProperty('--bg-secondary', theme.ui.bgSecondary);
    root.setProperty('--bg-tertiary', theme.ui.bgTertiary);
    root.setProperty('--bg-elevated', theme.ui.bgElevated);
    root.setProperty('--bg-hover', theme.ui.bgHover);
    root.setProperty('--border', theme.ui.border);
    root.setProperty('--border-strong', theme.ui.borderStrong);
    root.setProperty('--text-primary', theme.ui.textPrimary);
    root.setProperty('--text-secondary', theme.ui.textSecondary);
    root.setProperty('--text-muted', theme.ui.textMuted);
    root.setProperty('--accent', theme.ui.accent);
    root.setProperty('--accent-hover', theme.ui.accentHover);
    root.setProperty('--accent-soft', theme.ui.accentSoft);
    root.setProperty('--success', theme.ui.success);
    root.setProperty('--warning', theme.ui.warning);
    root.setProperty('--danger', theme.ui.danger);
  }, [settings?.themeId]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();

      if (e.shiftKey && (e.code === 'KeyP' || key === 'p')) {
        e.preventDefault();
        setCommandPaletteOpen(true);
      } else if (!e.shiftKey && (e.code === 'KeyK' || key === 'k')) {
        e.preventDefault();
        focusActivePaneAiDock();
      } else if (e.shiftKey && key === 't') {
        e.preventDefault();
        openLocalTab();
      } else if (e.shiftKey && key === 'd') {
        e.preventDefault();
        splitActivePane('horizontal');
      } else if (e.shiftKey && key === 'e') {
        e.preventDefault();
        splitActivePane('vertical');
      } else if (e.shiftKey && key === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (e.shiftKey && key === 'w') {
        e.preventDefault();
        const cur = useAppStore.getState().activeTabId;
        if (cur) closeTab(cur);
      } else if (key >= '1' && key <= '9' && e.altKey) {
        e.preventDefault();
        const list = useAppStore.getState().tabs;
        const target = list[parseInt(key, 10) - 1];
        if (target) setActiveTab(target.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openLocalTab, closeTab, setActiveTab, splitActivePane, toggleSidebar, focusActivePaneAiDock, setCommandPaletteOpen]);

  const activeTab = tabs.find((tb) => tb.id === activeTabId);

  if (!ready) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center', gap: 10 }}
      >
        <div className="brand-logo" style={{ width: 40, height: 40, fontSize: 16 }}>
          &gt;_
        </div>
        <div className="text-secondary">OmniTerm...</div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TitleBar />

      <div className="workspace-body">
        <Sidebar />

        <div className="terminal-stage">
          {activeTab?.broadcastMode && (
            <div className="broadcast-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Radio size={14} />
                <span>{t.broadcastOn}</span>
              </div>
              <button
                className="btn btn-sm btn-danger"
                onClick={() => toggleBroadcast(activeTab.id)}
              >
                Wyłącz
              </button>
            </div>
          )}

          {tabs.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                color: 'var(--text-muted)',
              }}
            >
              <Terminal size={42} style={{ opacity: 0.45 }} />
              <div style={{ fontSize: 14 }}>OmniTerm</div>
              <button className="btn btn-primary" onClick={() => openLocalTab()}>
                {t.newTab}
              </button>
            </div>
          ) : (
            tabs.map((tab) => {
              const visible = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  style={{
                    display: visible ? 'flex' : 'none',
                    flex: 1,
                    minHeight: 0,
                    minWidth: 0,
                  }}
                >
                  <SplitContainer
                    tabId={tab.id}
                    node={tab.root}
                    activePaneId={tab.activePaneId}
                    isMultiPane={tab.root.type === 'split'}
                    tabVisible={visible}
                  />
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modals & Overlays */}
      {editingSsh && (
        <SshModal key={editingSsh === 'new' ? 'new' : editingSsh.id} />
      )}
      {editingRdp && (
        <RdpModal key={editingRdp === 'new' ? 'new' : editingRdp.id} />
      )}
      {editingSecret && (
        <SecretModal key={editingSecret === 'new' ? 'new' : editingSecret.id} />
      )}
      {editingSnippet && (
        <SnippetEditorModal
          key={editingSnippet === 'new' ? 'new' : editingSnippet.id}
        />
      )}
      {runningSnippet && <SnippetRunnerModal key={runningSnippet.id} />}
      {editingTunnel && (
        <TunnelModal key={editingTunnel === 'new' ? 'new' : editingTunnel.id} />
      )}
      {hostKeyPrompt && <HostKeyModal key={hostKeyPrompt.promptId} />}
      <CommandPalette />
      <ToastContainer />
    </div>
  );
};
