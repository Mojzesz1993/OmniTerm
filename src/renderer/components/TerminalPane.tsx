import React, { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import '@xterm/xterm/css/xterm.css';
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  FileText,
  FolderOpen,
  Rows2,
  Search,
  Server,
  Sparkles,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import type { PaneLeaf } from '../../shared/types';
import { getThemeById } from '../../shared/themes';
import { getTranslations } from '../../shared/i18n';
import {
  detectTerminalFilePaths,
  inferCwdFromPromptLines,
} from '../../shared/terminalPaths';
import { useAppStore } from '../store/useAppStore';
import { collectLeaves } from '../store/splitTree';
import { FileBrowser } from './FileBrowser';
import { TerminalAiBar } from './TerminalAiBar';

interface TerminalPaneProps {
  tabId: string;
  leaf: PaneLeaf;
  isActive: boolean;
  isMultiPane: boolean;
  tabVisible: boolean;
}

export const TerminalPane: React.FC<TerminalPaneProps> = ({
  tabId,
  leaf,
  isActive,
  isMultiPane,
  tabVisible,
}) => {
  const {
    settings,
    aiDockVisible,
    aiFocusCounter,
    setAiDockVisible,
    setActivePane,
    closePane,
    splitActivePane,
    togglePaneSftp,
    togglePaneLogging,
    addHistoryEntry,
    pushToast,
  } = useAppStore();

  const showAiDock = aiDockVisible && isActive;

  const t = getTranslations(settings?.locale ?? 'pl');
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const searchRef = useRef<SearchAddon | null>(null);
  const lineBufferRef = useRef<string>('');

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const theme = getThemeById(settings?.themeId ?? 'tokyo-night');
    const term = new Terminal({
      fontFamily: settings?.fontFamily || "'Cascadia Code', Consolas, monospace",
      fontSize: settings?.fontSize || 14,
      lineHeight: settings?.lineHeight || 1.25,
      cursorStyle: settings?.cursorStyle || 'bar',
      cursorBlink: settings?.cursorBlink ?? true,
      scrollback: settings?.scrollback || 10000,
      theme: theme.terminal,
      allowProposedApi: true,
    });

    const fit = new FitAddon();
    const search = new SearchAddon();
    const links = new WebLinksAddon((_event, uri) => {
      window.omniterm.fs.openUrl(uri).then((res) => {
        if (res?.error) {
          pushToast(`Nie udało się otworzyć linku: ${res.error}`, 'danger');
        }
      });
    });
    term.loadAddon(fit);
    term.loadAddon(search);
    term.loadAddon(links);
    term.open(el);

    // Clickable local file paths & filenames in terminal output
    const fileLinkProviderDisposable = term.registerLinkProvider({
      provideLinks(bufferLineNumber, callback) {
        const line = term.buffer.active.getLine(bufferLineNumber - 1);
        if (!line) {
          callback(undefined);
          return;
        }
        const lineText = line.translateToString(true);
        const matches = detectTerminalFilePaths(lineText);
        if (matches.length === 0) {
          callback(undefined);
          return;
        }

        const xtermLinks = matches.map((m) => ({
          range: {
            start: { x: m.startIndex + 1, y: bufferLineNumber },
            end: { x: m.endIndex, y: bufferLineNumber },
          },
          text: m.rawMatch,
          decorations: {
            pointerCursor: true,
            underline: true,
          },
          activate: () => {
            // Collect recent lines up to current prompt to infer working directory for relative paths
            const buf = term.buffer.active;
            const total = buf.length;
            const startScan = Math.max(0, total - 80);
            const recentLines: string[] = [];
            for (let i = startScan; i < total; i++) {
              const l = buf.getLine(i);
              if (l) recentLines.push(l.translateToString(true));
            }
            const cwdHint = inferCwdFromPromptLines(recentLines);

            window.omniterm.fs
              .openTerminalPath(m.cleanedPath, cwdHint)
              .then((res) => {
                if (res?.error) {
                  pushToast(res.error, 'warning');
                }
              })
              .catch((err) => {
                pushToast(err instanceof Error ? err.message : String(err), 'danger');
              });
          },
        }));

        callback(xtermLinks);
      },
    });

    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => webgl.dispose());
      term.loadAddon(webgl);
    } catch {
      // Canvas renderer fallback is automatic
    }

    termRef.current = term;
    fitRef.current = fit;
    searchRef.current = search;

    const doFit = () => {
      try {
        fit.fit();
        if (term.cols > 1 && term.rows > 1) {
          window.omniterm.terminal.resize(leaf.sessionId, term.cols, term.rows);
        }
      } catch {
        // Ignore fit during hidden mount
      }
    };

    requestAnimationFrame(doFit);

    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(doFit);
    });
    resizeObserver.observe(el);

    // Output from main process
    const offOutput = window.omniterm.terminal.onOutput((ev) => {
      if (ev.sessionId === leaf.sessionId) {
        term.write(ev.data);
      }
    });

    // Keyboard input from user -> PTY/SSH (with Broadcast Input support)
    const onDataDisposable = term.onData((data) => {
      const state = useAppStore.getState();
      const tab = state.tabs.find((tb) => tb.id === tabId);
      if (tab?.broadcastMode) {
        const allLeaves = collectLeaves(tab.root);
        allLeaves.forEach((l) => window.omniterm.terminal.write(l.sessionId, data));
      } else {
        window.omniterm.terminal.write(leaf.sessionId, data);
      }

      // Lightweight command capture for OmniTerm global history
      if (data === '\r' || data === '\n') {
        const cmd = lineBufferRef.current.trim();
        if (cmd.length > 0 && !cmd.startsWith(' ')) {
          addHistoryEntry(cmd, leaf.title, leaf.kind === 'ssh' ? 'ssh' : 'local');
        }
        lineBufferRef.current = '';
      } else if (data === '\u007f' || data === '\b') {
        lineBufferRef.current = lineBufferRef.current.slice(0, -1);
      } else if (data === '\u0003') {
        lineBufferRef.current = '';
      } else if (!data.startsWith('\x1b') && data.length === 1 && data >= ' ') {
        lineBufferRef.current += data;
      }
    });

    // Copy on select
    const onSelectionDisposable = term.onSelectionChange(() => {
      const curSettings = useAppStore.getState().settings;
      if (curSettings?.copyOnSelect) {
        const sel = term.getSelection();
        if (sel) {
          navigator.clipboard.writeText(sel).catch(() => {});
        }
      }
    });

    // Custom key shortcuts inside terminal
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown') return true;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'f') {
        ev.preventDefault();
        setSearchOpen(true);
        return false;
      }
      if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && (ev.code === 'KeyK' || ev.key.toLowerCase() === 'k')) {
        // Let App's single global keydown handler focus the integrated bottom AI prompt bar
        return false;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'p') {
        return false; // Let App global handler open Command Palette
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'c') {
        const sel = term.getSelection();
        if (sel) {
          navigator.clipboard.writeText(sel).catch(() => {});
        }
        return false;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'v') {
        navigator.clipboard
          .readText()
          .then((txt) => {
            if (txt) window.omniterm.terminal.write(leaf.sessionId, txt);
          })
          .catch(() => {});
        return false;
      }
      return true;
    });

    return () => {
      offOutput();
      fileLinkProviderDisposable.dispose();
      onDataDisposable.dispose();
      onSelectionDisposable.dispose();
      resizeObserver.disconnect();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
      searchRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaf.sessionId]);

  // Live-update xterm appearance when settings or theme change
  useEffect(() => {
    const term = termRef.current;
    if (!term || !settings) return;
    const theme = getThemeById(settings.themeId);
    term.options.theme = theme.terminal;
    term.options.fontFamily = settings.fontFamily;
    term.options.fontSize = settings.fontSize;
    term.options.lineHeight = settings.lineHeight;
    term.options.cursorStyle = settings.cursorStyle;
    term.options.cursorBlink = settings.cursorBlink;
    term.options.scrollback = settings.scrollback;
    try {
      fitRef.current?.fit();
      if (term.cols > 1 && term.rows > 1) {
        window.omniterm.terminal.resize(leaf.sessionId, term.cols, term.rows);
      }
    } catch {
      // ignore
    }
  }, [settings, leaf.sessionId]);

  // Re-fit and focus when pane/tab becomes active or SFTP drawer toggles
  useEffect(() => {
    if (tabVisible && isActive) {
      requestAnimationFrame(() => {
        try {
          fitRef.current?.fit();
          const term = termRef.current;
          if (term && term.cols > 1 && term.rows > 1) {
            window.omniterm.terminal.resize(leaf.sessionId, term.cols, term.rows);
          }
          term?.focus();
        } catch {
          // ignore
        }
      });
    }
  }, [tabVisible, isActive, leaf.sftpOpen, aiDockVisible, leaf.sessionId]);

  const handleContextMenu = (e: React.MouseEvent) => {
    if (settings?.rightClickPaste) {
      e.preventDefault();
      navigator.clipboard
        .readText()
        .then((txt) => {
          if (txt) window.omniterm.terminal.write(leaf.sessionId, txt);
        })
        .catch(() => {});
    }
  };

  return (
    <div
      className={`terminal-pane ${isActive && isMultiPane ? 'active-multi' : ''}`}
      onMouseDown={() => setActivePane(tabId, leaf.paneId)}
      onContextMenu={handleContextMenu}
    >
      <div className="pane-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span className={`pane-status-dot ${leaf.status}`} />
          {leaf.kind === 'ssh' ? <Server size={12} /> : <TerminalIcon size={12} />}
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontWeight: 500,
              color: 'var(--text-primary)',
            }}
          >
            {leaf.title}
          </span>
          {leaf.loggingPath && (
            <span className="badge danger" title={leaf.loggingPath}>
              REC
            </span>
          )}
          {leaf.status === 'error' && leaf.statusMessage && (
            <span style={{ color: 'var(--danger)', fontSize: 11 }}>{leaf.statusMessage}</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            className={`icon-btn ${aiDockVisible ? 'active' : ''}`}
            style={{ height: 22, padding: '0 6px', fontSize: 11 }}
            title={t.openAi}
            onClick={() => setAiDockVisible(!aiDockVisible)}
          >
            <Sparkles size={12} />
            <span>AI</span>
          </button>
          {(leaf.kind === 'local' || leaf.status === 'connected') && (
            <button
              className={`icon-btn ${leaf.sftpOpen ? 'active' : ''}`}
              style={{ height: 22, padding: '0 6px', fontSize: 11 }}
              title={leaf.kind === 'ssh' ? t.openSftp : t.openFiles}
              onClick={() => togglePaneSftp(tabId, leaf.paneId)}
            >
              <FolderOpen size={12} />
              <span>{leaf.kind === 'ssh' ? 'SFTP' : t.sftp.modeLocal}</span>
            </button>
          )}
          <button
            className={`icon-btn ${searchOpen ? 'active' : ''}`}
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.searchTerminal}
            onClick={() => setSearchOpen((v) => !v)}
          >
            <Search size={12} />
          </button>
          <button
            className={`icon-btn ${leaf.loggingPath ? 'danger-active' : ''}`}
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={leaf.loggingPath ? t.stopLogging : t.startLogging}
            onClick={() => togglePaneLogging(tabId, leaf.paneId)}
          >
            <FileText size={12} />
          </button>
          <button
            className="icon-btn"
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.splitHorizontal}
            onClick={() => {
              setActivePane(tabId, leaf.paneId);
              splitActivePane('horizontal');
            }}
          >
            <Columns2 size={12} />
          </button>
          <button
            className="icon-btn"
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.splitVertical}
            onClick={() => {
              setActivePane(tabId, leaf.paneId);
              splitActivePane('vertical');
            }}
          >
            <Rows2 size={12} />
          </button>
          <button
            className="icon-btn"
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.closePane}
            onClick={() => closePane(tabId, leaf.paneId)}
          >
            <X size={12} />
          </button>
        </div>
      </div>

      <div className="terminal-canvas-wrap">
        {searchOpen && (
          <div className="terminal-search-bar">
            <input
              autoFocus
              value={searchQuery}
              placeholder={t.searchTerminal}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (e.target.value) searchRef.current?.findNext(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (e.shiftKey) searchRef.current?.findPrevious(searchQuery);
                  else searchRef.current?.findNext(searchQuery);
                } else if (e.key === 'Escape') {
                  setSearchOpen(false);
                  termRef.current?.focus();
                }
              }}
            />
            <button
              className="icon-btn"
              style={{ height: 22, minWidth: 22, padding: 0 }}
              onClick={() => searchRef.current?.findPrevious(searchQuery)}
            >
              <ChevronUp size={13} />
            </button>
            <button
              className="icon-btn"
              style={{ height: 22, minWidth: 22, padding: 0 }}
              onClick={() => searchRef.current?.findNext(searchQuery)}
            >
              <ChevronDown size={13} />
            </button>
            <button
              className="icon-btn"
              style={{ height: 22, minWidth: 22, padding: 0 }}
              onClick={() => {
                setSearchOpen(false);
                termRef.current?.focus();
              }}
            >
              <X size={13} />
            </button>
          </div>
        )}
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      </div>

      {showAiDock && (
        <TerminalAiBar
          leaf={leaf}
          focusSignal={aiFocusCounter}
          onFocusTerminal={() => termRef.current?.focus()}
          onHide={() => {
            setAiDockVisible(false);
            termRef.current?.focus();
          }}
        />
      )}

      {leaf.sftpOpen && (leaf.kind === 'local' || leaf.status === 'connected') && (
        <FileBrowser
          mode={leaf.kind === 'ssh' ? 'sftp' : 'local'}
          sessionId={leaf.sessionId}
          variant="drawer"
          onClose={() => togglePaneSftp(tabId, leaf.paneId)}
        />
      )}
    </div>
  );
};
