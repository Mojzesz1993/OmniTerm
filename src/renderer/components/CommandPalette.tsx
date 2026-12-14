import React, { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  Columns2,
  FolderOpen,
  Lock,
  Monitor,
  Palette,
  Radio,
  Rows2,
  Search,
  Server,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { THEMES } from '../../shared/themes';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';
import { extractSnippetParams } from './SnippetModals';

interface PaletteAction {
  id: string;
  label: string;
  sublabel?: string;
  category: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    shells,
    vaultData,
    vaultStatus,
    settings,
    activeTabId,
    openLocalTab,
    openSshTab,
    openRdpTab,
    splitActivePane,
    toggleBroadcast,
    setSidebarView,
    focusActivePaneAiDock,
    updateSettings,
    lockVault,
    sendCommandToActiveTerminal,
    setRunningSnippet,
    pushToast,
  } = useAppStore();

  const t = getTranslations(settings?.locale ?? 'pl');
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [];

    shells.forEach((sh) => {
      list.push({
        id: `shell-${sh.id}`,
        label: `${t.newTab}: ${sh.name}`,
        sublabel: sh.executable,
        category: 'Shell',
        icon: <Terminal size={14} />,
        run: () => openLocalTab(sh),
      });
    });

    (vaultData?.sshConnections ?? []).forEach((conn) => {
      list.push({
        id: `ssh-${conn.id}`,
        label: `SSH: ${conn.name}`,
        sublabel: `${conn.username}@${conn.host}:${conn.port}`,
        category: 'SSH',
        icon: <Server size={14} />,
        run: () => openSshTab(conn),
      });
    });

    (vaultData?.rdpConnections ?? []).forEach((conn) => {
      list.push({
        id: `rdp-${conn.id}`,
        label: `RDP: ${conn.name}`,
        sublabel: `${conn.username}@${conn.host}:${conn.port}`,
        category: 'RDP',
        icon: <Monitor size={14} />,
        run: () => openRdpTab(conn),
      });
    });

    (settings?.snippets ?? []).forEach((snip) => {
      list.push({
        id: `snip-${snip.id}`,
        label: `Snippet: ${snip.name}`,
        sublabel: snip.command,
        category: 'Snippet',
        icon: <Code2 size={14} />,
        run: () => {
          const params = extractSnippetParams(snip.command);
          if (params.length > 0) {
            setRunningSnippet(snip);
          } else {
            sendCommandToActiveTerminal(snip.command, snip.autoExecute);
          }
        },
      });
    });

    list.push(
      {
        id: 'toggle-inline-ai',
        label: t.openAi,
        category: 'AI',
        icon: <Sparkles size={14} />,
        run: () => focusActivePaneAiDock(),
      },
      {
        id: 'open-ai-sidebar',
        label: t.ai.title,
        category: 'AI',
        icon: <Sparkles size={14} />,
        run: () => setSidebarView('ai'),
      },
      {
        id: 'open-files-sidebar',
        label: t.sidebar.files,
        category: 'Files',
        icon: <FolderOpen size={14} />,
        run: () => setSidebarView('files'),
      },
      {
        id: 'split-h',
        label: t.splitHorizontal,
        category: 'Layout',
        icon: <Columns2 size={14} />,
        run: () => splitActivePane('horizontal'),
      },
      {
        id: 'split-v',
        label: t.splitVertical,
        category: 'Layout',
        icon: <Rows2 size={14} />,
        run: () => splitActivePane('vertical'),
      }
    );

    if (activeTabId) {
      list.push({
        id: 'toggle-broadcast',
        label: t.broadcastOff,
        category: 'Layout',
        icon: <Radio size={14} />,
        run: () => toggleBroadcast(activeTabId),
      });
    }

    if (vaultStatus?.unlocked) {
      list.push({
        id: 'lock-vault',
        label: t.sidebar.lockVault,
        category: 'Vault',
        icon: <Lock size={14} />,
        run: () => {
          lockVault();
          pushToast(t.vault.vaultLockedToast, 'info');
        },
      });
    }

    THEMES.forEach((theme) => {
      list.push({
        id: `theme-${theme.id}`,
        label: `${t.settings.theme}: ${theme.name}`,
        category: 'Theme',
        icon: <Palette size={14} />,
        run: () => updateSettings({ themeId: theme.id }),
      });
    });

    return list;
  }, [
    shells,
    vaultData,
    vaultStatus,
    settings,
    activeTabId,
    t,
    openLocalTab,
    openSshTab,
    openRdpTab,
    splitActivePane,
    toggleBroadcast,
    setSidebarView,
    focusActivePaneAiDock,
    updateSettings,
    lockVault,
    sendCommandToActiveTerminal,
    setRunningSnippet,
    pushToast,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        (a.sublabel && a.sublabel.toLowerCase().includes(q)) ||
        a.category.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, commandPaletteOpen]);

  if (!commandPaletteOpen) return null;

  const execute = (action: PaletteAction | undefined) => {
    if (!action) return;
    setCommandPaletteOpen(false);
    setQuery('');
    action.run();
  };

  return (
    <div
      className="palette-backdrop"
      onMouseDown={() => setCommandPaletteOpen(false)}
    >
      <div className="palette-box" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input-wrap">
          <Search size={16} className="text-muted" />
          <input
            autoFocus
            value={query}
            placeholder={t.commandPalettePlaceholder}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCommandPaletteOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[selectedIdx]);
              }
            }}
          />
        </div>

        <div className="palette-list">
          {filtered.length === 0 ? (
            <div className="empty-state" style={{ border: 'none' }}>
              {t.noResults}
            </div>
          ) : (
            filtered.slice(0, 25).map((item, idx) => (
              <div
                key={item.id}
                className={`palette-item ${idx === selectedIdx ? 'selected' : ''}`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => execute(item)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                  <span style={{ color: 'var(--accent)', flexShrink: 0 }}>{item.icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{item.label}</div>
                    {item.sublabel && (
                      <div
                        className="mono text-muted"
                        style={{
                          fontSize: 11,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                </div>
                <span className="badge">{item.category}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
