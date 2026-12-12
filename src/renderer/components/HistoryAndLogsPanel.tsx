import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Copy,
  Download,
  FolderOpen,
  History,
  Play,
  ScrollText,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type { AppLogCategory, AppLogLevel } from '../../shared/types';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

type HistoryFilter = 'all' | 'pinned' | 'local' | 'ssh' | 'ai';

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const HistoryAndLogsPanel: React.FC = () => {
  const {
    settings,
    history,
    appLogs,
    logFilePath,
    sendCommandToActiveTerminal,
    togglePinHistory,
    deleteHistoryItem,
    clearHistory,
    clearAppLogs,
    pushToast,
  } = useAppStore();

  const t = getTranslations(settings?.locale ?? 'pl');

  const [subTab, setSubTab] = useState<'history' | 'logs'>('history');
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  const [logQuery, setLogQuery] = useState('');
  const [logLevel, setLogLevel] = useState<'all' | AppLogLevel>('all');
  const [logCategory, setLogCategory] = useState<'all' | AppLogCategory>('all');

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (historyFilter === 'pinned' && !item.pinned) return false;
      if (historyFilter === 'local' && item.sessionType !== 'local') return false;
      if (historyFilter === 'ssh' && item.sessionType !== 'ssh') return false;
      if (historyFilter === 'ai' && item.source !== 'ai') return false;
      if (
        q &&
        !item.command.toLowerCase().includes(q) &&
        !item.sessionTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [history, historyQuery, historyFilter]);

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return appLogs.filter((entry) => {
      if (logLevel !== 'all' && entry.level !== logLevel) return false;
      if (logCategory !== 'all' && entry.category !== logCategory) return false;
      if (
        q &&
        !entry.message.toLowerCase().includes(q) &&
        !(entry.details && entry.details.toLowerCase().includes(q)) &&
        !entry.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [appLogs, logQuery, logLevel, logCategory]);

  const handleExportHistory = async () => {
    const res = await window.omniterm.history.exportToFile();
    if (!res.canceled && res.path) {
      pushToast(`Wyeksportowano historię: ${res.path}`, 'success');
    }
  };

  const handleExportLogs = async () => {
    const res = await window.omniterm.logs.exportToFile();
    if (!res.canceled && res.path) {
      pushToast(`Wyeksportowano logi: ${res.path}`, 'success');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, height: '100%', minHeight: 0 }}>
      {/* Top 2-tab switch: Command History | Application Logs */}
      <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
        <button
          className={`btn btn-sm ${subTab === 'history' ? 'btn-primary' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setSubTab('history')}
        >
          <History size={12} /> {t.history.tabHistory} ({history.length})
        </button>
        <button
          className={`btn btn-sm ${subTab === 'logs' ? 'btn-primary' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setSubTab('logs')}
        >
          <ScrollText size={12} /> {t.history.tabLogs} ({appLogs.length})
        </button>
      </div>

      {subTab === 'history' ? (
        <>
          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            <div className="search-box" style={{ flex: 1 }}>
              <Search size={13} className="text-muted" />
              <input
                value={historyQuery}
                placeholder={t.history.searchPlaceholder}
                onChange={(e) => setHistoryQuery(e.target.value)}
              />
            </div>
            <button
              className="icon-btn"
              title={t.history.exportHistory}
              onClick={handleExportHistory}
            >
              <Download size={14} />
            </button>
            <button
              className="icon-btn"
              title={t.history.clear}
              onClick={() => clearHistory(true)}
            >
              <Trash2 size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', flexShrink: 0 }}>
            {(
              [
                ['all', t.history.filterAll],
                ['pinned', t.history.filterPinned],
                ['local', t.history.filterLocal],
                ['ssh', t.history.filterSsh],
                ['ai', t.history.filterAi],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className={`ai-chip-btn ${historyFilter === key ? 'active-filter' : ''}`}
                onClick={() => setHistoryFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
              paddingRight: 2,
            }}
          >
            {filteredHistory.length === 0 ? (
              <div className="empty-state">{t.history.empty}</div>
            ) : (
              filteredHistory.map((item) => (
                <div
                  key={item.id}
                  className="card"
                  style={{
                    padding: '8px 10px',
                    borderColor: item.pinned ? 'rgba(224, 175, 104, 0.5)' : undefined,
                  }}
                >
                  <div
                    className="mono"
                    style={{
                      fontSize: 12,
                      wordBreak: 'break-all',
                      color: 'var(--text-primary)',
                      userSelect: 'text',
                    }}
                  >
                    {item.command}
                  </div>

                  <div className="card-row" style={{ marginTop: 2 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                      <span className="text-muted mono" style={{ fontSize: 10.5 }} title={item.timestamp}>
                        {formatTime(item.timestamp)}
                      </span>
                      <span className="badge">{item.sessionTitle}</span>
                      {item.source === 'ai' && <span className="badge accent">AI</span>}
                      {item.source === 'snippet' && <span className="badge">Snippet</span>}
                      {item.source === 'files' && <span className="badge">Files</span>}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <button
                        className="icon-btn"
                        style={{ height: 22, minWidth: 22, padding: 0 }}
                        title={t.history.runAgain}
                        onClick={() => sendCommandToActiveTerminal(item.command, false)}
                      >
                        <ArrowDownToLine size={11} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ height: 22, minWidth: 22, padding: 0, color: 'var(--success)' }}
                        title={t.history.executeNow}
                        onClick={() => sendCommandToActiveTerminal(item.command, true)}
                      >
                        <Play size={11} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ height: 22, minWidth: 22, padding: 0 }}
                        title={t.history.copyCmd}
                        onClick={() => {
                          navigator.clipboard.writeText(item.command).catch(() => {});
                          pushToast('Skopiowano komendę', 'info');
                        }}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{
                          height: 22,
                          minWidth: 22,
                          padding: 0,
                          color: item.pinned ? 'var(--warning)' : undefined,
                        }}
                        title={item.pinned ? t.history.unpin : t.history.pin}
                        onClick={() => togglePinHistory(item.id)}
                      >
                        <Star size={11} fill={item.pinned ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        className="icon-btn"
                        style={{ height: 22, minWidth: 22, padding: 0 }}
                        onClick={() => deleteHistoryItem(item.id)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            <div className="search-box" style={{ flex: 1 }}>
              <Search size={13} className="text-muted" />
              <input
                value={logQuery}
                placeholder={t.history.searchLogsPlaceholder}
                onChange={(e) => setLogQuery(e.target.value)}
              />
            </div>
            <button
              className="icon-btn"
              title={t.history.exportLogs}
              onClick={handleExportLogs}
            >
              <Download size={14} />
            </button>
            <button
              className="icon-btn"
              title={t.history.openLogsFolder}
              onClick={() => window.omniterm.logs.openFolder()}
            >
              <FolderOpen size={14} />
            </button>
            <button
              className="icon-btn"
              title={t.history.clearLogs}
              onClick={() => clearAppLogs()}
            >
              <Trash2 size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
            <select
              className="form-select"
              style={{ fontSize: 11.5, padding: '4px 6px' }}
              value={logLevel}
              onChange={(e) => setLogLevel(e.target.value as 'all' | AppLogLevel)}
            >
              <option value="all">Level: ALL</option>
              <option value="info">INFO</option>
              <option value="warn">WARN</option>
              <option value="error">ERROR</option>
            </select>

            <select
              className="form-select"
              style={{ fontSize: 11.5, padding: '4px 6px' }}
              value={logCategory}
              onChange={(e) => setLogCategory(e.target.value as 'all' | AppLogCategory)}
            >
              <option value="all">Category: ALL</option>
              <option value="app">app</option>
              <option value="terminal">terminal</option>
              <option value="ssh">ssh</option>
              <option value="sftp">sftp</option>
              <option value="vault">vault</option>
              <option value="ai">ai</option>
              <option value="tunnel">tunnel</option>
              <option value="fs">fs</option>
            </select>
          </div>

          {logFilePath && (
            <div
              className="mono text-muted"
              style={{
                fontSize: 10.5,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
              title={logFilePath}
            >
              {logFilePath}
            </div>
          )}

          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
              paddingRight: 2,
            }}
          >
            {filteredLogs.length === 0 ? (
              <div className="empty-state">{t.history.emptyLogs}</div>
            ) : (
              filteredLogs.map((entry) => (
                <div key={entry.id} className={`log-entry-row level-${entry.level}`}>
                  <div className="card-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span className={`log-level-pill ${entry.level}`}>
                        {entry.level.toUpperCase()}
                      </span>
                      <span className="badge">{entry.category}</span>
                    </div>
                    <span className="mono text-muted" style={{ fontSize: 10.5 }} title={entry.timestamp}>
                      {formatTime(entry.timestamp)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-primary)', lineHeight: 1.35 }}>
                    {entry.message}
                  </div>
                  {entry.details && (
                    <div
                      className="mono text-muted"
                      style={{ fontSize: 11, wordBreak: 'break-all' }}
                    >
                      {entry.details}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
