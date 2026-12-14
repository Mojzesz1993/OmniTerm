import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Command,
  Columns2,
  Minus,
  Monitor,
  Plus,
  Radio,
  Rows2,
  Server,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { getTranslations } from '../../shared/i18n';
import { TAB_COLORS } from '../../shared/themes';

export const TitleBar: React.FC = () => {
  const {
    tabs,
    activeTabId,
    shells,
    settings,
    vaultData,
    setActiveTab,
    closeTab,
    renameTab,
    setTabColor,
    openLocalTab,
    openSshTab,
    openRdpTab,
    splitActivePane,
    toggleBroadcast,
    setCommandPaletteOpen,
  } = useAppStore();

  const t = getTranslations(settings?.locale ?? 'pl');
  const activeTab = tabs.find((tb) => tb.id === activeTabId);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [newMenuPos, setNewMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [colorMenu, setColorMenu] = useState<{ tabId: string; x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const closeMenus = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setNewMenuPos(null);
        setColorMenu(null);
      }
    };
    window.addEventListener('mousedown', closeMenus);
    return () => window.removeEventListener('mousedown', closeMenus);
  }, []);

  const isMac = window.omniterm.platform === 'darwin';

  return (
    <div className={`titlebar ${isMac ? 'darwin' : ''}`}>
      <div className="brand-badge">
        <div className="brand-logo">&gt;_</div>
        <span>OmniTerm</span>
      </div>

      <div className="tabs-strip">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              className={`tab-item ${isActive ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              onDoubleClick={() => {
                setRenamingId(tab.id);
                setRenameText(tab.title);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setColorMenu({ tabId: tab.id, x: e.clientX, y: e.clientY });
              }}
            >
              <span
                className="tab-color-dot"
                style={{ background: tab.color }}
                title={t.ssh.color}
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = (e.target as HTMLElement).getBoundingClientRect();
                  setColorMenu({ tabId: tab.id, x: rect.left, y: rect.bottom + 6 });
                }}
              />
              {renamingId === tab.id ? (
                <input
                  className="tab-rename-input"
                  value={renameText}
                  autoFocus
                  onChange={(e) => setRenameText(e.target.value)}
                  onBlur={() => {
                    renameTab(tab.id, renameText);
                    setRenamingId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      renameTab(tab.id, renameText);
                      setRenamingId(null);
                    } else if (e.key === 'Escape') {
                      setRenamingId(null);
                    }
                  }}
                />
              ) : (
                <span className="tab-title">{tab.title}</span>
              )}
              {tab.broadcastMode && (
                <Radio size={12} style={{ color: 'var(--danger)', flexShrink: 0 }} />
              )}
              <button
                className="tab-close-btn"
                title={t.closeTab}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}

        <button
          className="icon-btn"
          title={t.newTab}
          onClick={() => openLocalTab()}
        >
          <Plus size={15} />
        </button>

        <button
          className="icon-btn"
          title={t.sidebar.shells}
          onClick={(e) => {
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            setNewMenuPos({ x: rect.left, y: rect.bottom + 4 });
          }}
        >
          <ChevronDown size={14} />
        </button>
      </div>

      <div className="titlebar-actions">
        <button
          className="icon-btn"
          title={t.splitHorizontal}
          onClick={() => splitActivePane('horizontal')}
        >
          <Columns2 size={14} />
        </button>
        <button
          className="icon-btn"
          title={t.splitVertical}
          onClick={() => splitActivePane('vertical')}
        >
          <Rows2 size={14} />
        </button>
        {activeTab && (
          <button
            className={`icon-btn ${activeTab.broadcastMode ? 'danger-active' : ''}`}
            title={activeTab.broadcastMode ? t.broadcastOn : t.broadcastOff}
            onClick={() => toggleBroadcast(activeTab.id)}
          >
            <Radio size={14} />
          </button>
        )}
        <button
          className="icon-btn"
          title={t.commandPalette}
          onClick={() => setCommandPaletteOpen(true)}
        >
          <Command size={14} />
        </button>
      </div>

      {!isMac && (
        <div className="win-controls">
          <button className="win-btn" onClick={() => window.omniterm.window.minimize()}>
            <Minus size={14} />
          </button>
          <button className="win-btn" onClick={() => window.omniterm.window.maximize()}>
            <Square size={12} />
          </button>
          <button className="win-btn close" onClick={() => window.omniterm.window.close()}>
            <X size={15} />
          </button>
        </div>
      )}

      {newMenuPos && (
        <div
          ref={menuRef}
          className="dropdown-menu"
          style={{ left: Math.min(newMenuPos.x, window.innerWidth - 250), top: newMenuPos.y }}
        >
          <div className="section-label" style={{ padding: '4px 8px' }}>
            {t.sidebar.shells}
          </div>
          {shells.map((sh) => (
            <button
              key={sh.id}
              className="dropdown-item"
              onClick={() => {
                setNewMenuPos(null);
                openLocalTab(sh);
              }}
            >
              <span className="tab-color-dot" style={{ background: sh.color }} />
              <Terminal size={13} />
              <span>{sh.name}</span>
            </button>
          ))}
          {vaultData && vaultData.sshConnections.length > 0 && (
            <>
              <div className="section-label" style={{ padding: '6px 8px 3px' }}>
                SSH
              </div>
              {vaultData.sshConnections.slice(0, 6).map((conn) => (
                <button
                  key={conn.id}
                  className="dropdown-item"
                  onClick={() => {
                    setNewMenuPos(null);
                    openSshTab(conn);
                  }}
                >
                  <span className="tab-color-dot" style={{ background: conn.color }} />
                  <Server size={13} />
                  <span>{conn.name}</span>
                </button>
              ))}
            </>
          )}
          {vaultData && vaultData.rdpConnections.length > 0 && (
            <>
              <div className="section-label" style={{ padding: '6px 8px 3px' }}>
                RDP
              </div>
              {vaultData.rdpConnections.slice(0, 6).map((conn) => (
                <button
                  key={conn.id}
                  className="dropdown-item"
                  onClick={() => {
                    setNewMenuPos(null);
                    openRdpTab(conn);
                  }}
                >
                  <span className="tab-color-dot" style={{ background: conn.color }} />
                  <Monitor size={13} />
                  <span>{conn.name}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {colorMenu && (
        <div
          ref={menuRef}
          className="dropdown-menu"
          style={{ left: Math.min(colorMenu.x, window.innerWidth - 220), top: colorMenu.y }}
        >
          <div className="section-label" style={{ padding: '4px 6px' }}>
            {t.ssh.color}
          </div>
          <div className="color-swatches" style={{ padding: '4px 6px 8px' }}>
            {TAB_COLORS.map((c) => (
              <button
                key={c}
                className="color-swatch"
                style={{ background: c }}
                onClick={() => {
                  setTabColor(colorMenu.tabId, c);
                  setColorMenu(null);
                }}
              />
            ))}
          </div>
          <button
            className="dropdown-item"
            onClick={() => {
              const target = tabs.find((tb) => tb.id === colorMenu.tabId);
              if (target) {
                setRenamingId(target.id);
                setRenameText(target.title);
              }
              setColorMenu(null);
            }}
          >
            {t.renameTab}
          </button>
        </div>
      )}
    </div>
  );
};
