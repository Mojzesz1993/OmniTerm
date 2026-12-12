import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileArchive,
  FileCode2,
  FileImage,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderTree,
  HardDrive,
  Home,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Server,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { FileEntry } from '../../shared/types';
import { getTranslations } from '../../shared/i18n';
import { useAppStore } from '../store/useAppStore';

type FileViewMode = 'tree' | 'tiles' | 'list';

interface FileBrowserProps {
  mode: 'local' | 'sftp';
  sessionId?: string;
  variant: 'sidebar' | 'drawer';
  onClose?: () => void;
  onModeChange?: (mode: 'local' | 'sftp') => void;
  canSwitchToSftp?: boolean;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function joinChildPath(base: string, name: string, isPosix: boolean): string {
  if (isPosix) {
    return base.endsWith('/') ? `${base}${name}` : `${base}/${name}`;
  }
  const sep = base.includes('\\') ? '\\' : '/';
  return base.endsWith(sep) ? `${base}${name}` : `${base}${sep}${name}`;
}

function getParentPath(fullPath: string, isPosix: boolean): string {
  if (isPosix) {
    const idx = fullPath.lastIndexOf('/');
    return idx <= 0 ? '/' : fullPath.slice(0, idx);
  }
  const sep = fullPath.includes('\\') ? '\\' : '/';
  const idx = fullPath.lastIndexOf(sep);
  return idx <= 0 ? fullPath : fullPath.slice(0, idx);
}

function escapeCdPath(targetPath: string): string {
  const escaped = targetPath.replace(/"/g, '\\"');
  return `cd "${escaped}"`;
}

function isTextPreviewable(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (/^\.(env|gitignore|dockerignore|editorconfig|bashrc|zshrc|profile|npmrc|gitconfig)$/.test(lower)) {
    return true;
  }
  return /\.(txt|md|markdown|log|json|jsonc|yml|yaml|toml|ini|cfg|conf|env|xml|csv|tsv|ts|tsx|js|jsx|mjs|cjs|py|rs|go|c|cpp|h|hpp|java|cs|rb|php|sh|bash|zsh|fish|ps1|bat|cmd|sql|html|htm|css|scss|less|dockerfile|makefile)$/.test(
    lower
  );
}

function renderEntryIcon(entry: FileEntry, size: number, expanded = false): React.ReactNode {
  if (entry.isDirectory) {
    return expanded ? (
      <FolderOpen size={size} style={{ color: 'var(--accent)', flexShrink: 0 }} />
    ) : (
      <Folder size={size} style={{ color: 'var(--accent)', flexShrink: 0 }} />
    );
  }
  const lower = entry.name.toLowerCase();
  if (/\.(ts|tsx|js|jsx|py|rs|go|c|cpp|h|java|cs|sh|ps1|bat|cmd|json|yml|yaml|toml|xml|html|css|sql)$/.test(lower)) {
    return <FileCode2 size={size} style={{ color: '#7dcfff', flexShrink: 0 }} />;
  }
  if (/\.(png|jpg|jpeg|gif|webp|svg|ico|bmp)$/.test(lower)) {
    return <FileImage size={size} style={{ color: '#bb9af7', flexShrink: 0 }} />;
  }
  if (/\.(zip|tar|gz|tgz|7z|rar|bz2|xz)$/.test(lower)) {
    return <FileArchive size={size} style={{ color: '#e0af68', flexShrink: 0 }} />;
  }
  if (/\.(md|txt|log|conf|cfg|ini|env|csv)$/.test(lower)) {
    return <FileText size={size} style={{ color: '#9ece6a', flexShrink: 0 }} />;
  }
  return <File size={size} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />;
}

export const FileBrowser: React.FC<FileBrowserProps> = ({
  mode,
  sessionId,
  variant,
  onClose,
  onModeChange,
  canSwitchToSftp,
}) => {
  const { settings, sendCommandToActiveTerminal, pushToast } = useAppStore();
  const t = getTranslations(settings?.locale ?? 'pl');

  const [viewMode, setViewMode] = useState<FileViewMode>(
    variant === 'sidebar' ? 'tree' : 'tiles'
  );
  const [cwd, setCwd] = useState(mode === 'sftp' ? '.' : '~');
  const [pathInput, setPathInput] = useState(mode === 'sftp' ? '.' : '~');
  const [parentDir, setParentDir] = useState<string | null>(null);
  const [roots, setRoots] = useState<string[]>([]);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [showHidden, setShowHidden] = useState(false);

  // Tree expansion state
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [treeChildren, setTreeChildren] = useState<Record<string, FileEntry[]>>({});
  const [loadingDirs, setLoadingDirs] = useState<Record<string, boolean>>({});

  // Resizable drawer height
  const [drawerHeight, setDrawerHeight] = useState(290);
  const [resizingDrawer, setResizingDrawer] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  // Preview modal
  const [previewFile, setPreviewFile] = useState<{
    name: string;
    fullPath: string;
    content: string;
    truncated: boolean;
  } | null>(null);

  const fetchDirectoryEntries = useCallback(
    async (targetPath: string): Promise<FileEntry[]> => {
      if (mode === 'sftp') {
        if (!sessionId) throw new Error('Brak aktywnej sesji SSH.');
        const res = await window.omniterm.sftp.list(sessionId, targetPath);
        return res.entries;
      }
      const res = await window.omniterm.fs.list(targetPath);
      return res.entries;
    },
    [mode, sessionId]
  );

  const loadDir = useCallback(
    async (targetPath: string) => {
      setLoading(true);
      setError(null);
      try {
        if (mode === 'sftp') {
          if (!sessionId) {
            setEntries([]);
            setError('Brak aktywnej sesji SSH.');
            return;
          }
          const res = await window.omniterm.sftp.list(sessionId, targetPath);
          setCwd(res.cwd);
          setPathInput(res.cwd);
          if (res.cwd === '/' || !res.cwd) {
            setParentDir(null);
          } else {
            const parts = res.cwd.split('/').filter(Boolean);
            parts.pop();
            setParentDir('/' + parts.join('/'));
          }
          setRoots(['/']);
          setEntries(res.entries);
        } else {
          const res = await window.omniterm.fs.list(targetPath);
          setCwd(res.cwd);
          setPathInput(res.cwd);
          setParentDir(res.parent);
          setRoots(res.roots);
          setEntries(res.entries);
        }
        setExpandedDirs({});
        setTreeChildren({});
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [mode, sessionId]
  );

  useEffect(() => {
    loadDir(mode === 'sftp' ? '.' : '~');
  }, [mode, sessionId, loadDir]);

  const toggleTreeDir = async (dirPath: string) => {
    const isCurrentlyOpen = Boolean(expandedDirs[dirPath]);
    if (isCurrentlyOpen) {
      setExpandedDirs((prev) => ({ ...prev, [dirPath]: false }));
      return;
    }

    setExpandedDirs((prev) => ({ ...prev, [dirPath]: true }));
    if (!treeChildren[dirPath]) {
      setLoadingDirs((prev) => ({ ...prev, [dirPath]: true }));
      try {
        const kids = await fetchDirectoryEntries(dirPath);
        setTreeChildren((prev) => ({ ...prev, [dirPath]: kids }));
      } catch (err) {
        pushToast(err instanceof Error ? err.message : String(err), 'danger');
        setExpandedDirs((prev) => ({ ...prev, [dirPath]: false }));
      } finally {
        setLoadingDirs((prev) => ({ ...prev, [dirPath]: false }));
      }
    }
  };

  const refreshDirectoryOrTree = async (affectedParent?: string) => {
    if (affectedParent && affectedParent !== cwd && treeChildren[affectedParent]) {
      try {
        const kids = await fetchDirectoryEntries(affectedParent);
        setTreeChildren((prev) => ({ ...prev, [affectedParent]: kids }));
        return;
      } catch {
        // Fallback to full reload
      }
    }
    await loadDir(cwd);
  };

  const filterList = useCallback(
    (list: FileEntry[]) => {
      const q = filter.trim().toLowerCase();
      return list.filter((e) => {
        if (!showHidden && e.name.startsWith('.')) return false;
        if (q && !e.name.toLowerCase().includes(q)) return false;
        return true;
      });
    },
    [filter, showHidden]
  );

  const visibleEntries = useMemo(() => filterList(entries), [entries, filterList]);

  const handleGoUp = () => {
    if (parentDir) loadDir(parentDir);
  };

  const handleGoHome = async () => {
    if (mode === 'sftp') {
      loadDir('.');
    } else {
      const home = await window.omniterm.fs.home();
      loadDir(home);
    }
  };

  const handleCdIntoTerminal = (dirPath: string) => {
    const cmd = escapeCdPath(dirPath);
    if (sessionId && mode === 'sftp') {
      window.omniterm.terminal.write(sessionId, `${cmd}\r`);
    } else {
      sendCommandToActiveTerminal(cmd, true, 'files');
    }
    pushToast(`Terminal: ${cmd}`, 'info');
  };

  const handleNewFolder = async (baseDir = cwd) => {
    const name = window.prompt(t.sftp.folderPrompt);
    if (!name || !name.trim()) return;
    const full = joinChildPath(baseDir, name.trim(), mode === 'sftp');
    try {
      if (mode === 'sftp' && sessionId) {
        await window.omniterm.sftp.mkdir(sessionId, full);
      } else {
        await window.omniterm.fs.mkdir(full);
      }
      await refreshDirectoryOrTree(baseDir);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleNewFile = async (baseDir = cwd) => {
    if (mode !== 'local') return;
    const name = window.prompt(t.sftp.filePrompt);
    if (!name || !name.trim()) return;
    const full = joinChildPath(baseDir, name.trim(), false);
    try {
      await window.omniterm.fs.createFile(full);
      await refreshDirectoryOrTree(baseDir);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleRename = async (entry: FileEntry) => {
    const next = window.prompt(t.sftp.renamePrompt, entry.name);
    if (!next || !next.trim() || next.trim() === entry.name) return;
    const parent = getParentPath(entry.fullPath, mode === 'sftp');
    const newFull = joinChildPath(parent, next.trim(), mode === 'sftp');
    try {
      if (mode === 'sftp' && sessionId) {
        await window.omniterm.sftp.rename(sessionId, entry.fullPath, newFull);
      } else {
        await window.omniterm.fs.rename(entry.fullPath, newFull);
      }
      await refreshDirectoryOrTree(parent);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleDelete = async (entry: FileEntry) => {
    if (!window.confirm(`${t.sftp.confirmDelete} "${entry.name}"?`)) return;
    const parent = getParentPath(entry.fullPath, mode === 'sftp');
    try {
      if (mode === 'sftp' && sessionId) {
        await window.omniterm.sftp.delete(sessionId, entry.fullPath, entry.isDirectory);
      } else {
        await window.omniterm.fs.delete(entry.fullPath, entry.isDirectory);
      }
      await refreshDirectoryOrTree(parent);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleUpload = async () => {
    if (mode !== 'sftp' || !sessionId) return;
    try {
      const res = await window.omniterm.sftp.upload(sessionId, cwd);
      if (!res.canceled && res.uploaded?.length) {
        pushToast(`SFTP: wysłano ${res.uploaded.length} plik(ów)`, 'success');
        await loadDir(cwd);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleDownload = async (entry: FileEntry) => {
    if (mode !== 'sftp' || !sessionId) return;
    try {
      const res = await window.omniterm.sftp.download(sessionId, entry.fullPath, entry.name);
      if (!res.canceled && res.savedTo) {
        pushToast(`Pobrano: ${res.savedTo}`, 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handlePreview = async (entry: FileEntry) => {
    if (entry.isDirectory) return;
    try {
      const res =
        mode === 'sftp' && sessionId
          ? await window.omniterm.sftp.readPreview(sessionId, entry.fullPath)
          : await window.omniterm.fs.readPreview(entry.fullPath);
      setPreviewFile({
        name: entry.name,
        fullPath: entry.fullPath,
        content: res.content,
        truncated: res.truncated,
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleOpenExternal = async (fullPath: string) => {
    try {
      const res = await window.omniterm.fs.openExternal(fullPath);
      if (res?.error) {
        pushToast(`Nie udało się otworzyć pliku: ${res.error}`, 'danger');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'danger');
    }
  };

  const handleFileDoubleClick = (entry: FileEntry) => {
    if (entry.isDirectory) {
      loadDir(entry.fullPath);
      return;
    }
    if (mode === 'local' && !isTextPreviewable(entry.name)) {
      handleOpenExternal(entry.fullPath);
    } else {
      handlePreview(entry);
    }
  };

  const handleCopyPath = (fullPath: string) => {
    navigator.clipboard.writeText(fullPath).catch(() => {});
    pushToast(`Skopiowano ścieżkę: ${fullPath}`, 'info');
  };

  // Drag resize for bottom drawer height
  const startDrawerResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizingDrawer(true);
    const startY = e.clientY;
    const startH = drawerHeight;

    const onMove = (ev: MouseEvent) => {
      const delta = startY - ev.clientY;
      const maxH = Math.max(260, Math.floor(window.innerHeight * 0.72));
      const next = Math.max(140, Math.min(maxH, startH + delta));
      setDrawerHeight(next);
    };

    const onUp = () => {
      setResizingDrawer(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.dispatchEvent(new Event('resize'));
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const renderViewSwitcher = () => (
    <div className="view-switcher">
      <button
        type="button"
        className={`view-switch-btn ${viewMode === 'tree' ? 'active' : ''}`}
        title={t.sftp.viewTree}
        onClick={() => setViewMode('tree')}
      >
        <FolderTree size={12} />
        {variant === 'drawer' && <span>{t.sftp.viewTree}</span>}
      </button>
      <button
        type="button"
        className={`view-switch-btn ${viewMode === 'tiles' ? 'active' : ''}`}
        title={t.sftp.viewTiles}
        onClick={() => setViewMode('tiles')}
      >
        <LayoutGrid size={12} />
        {variant === 'drawer' && <span>{t.sftp.viewTiles}</span>}
      </button>
      <button
        type="button"
        className={`view-switch-btn ${viewMode === 'list' ? 'active' : ''}`}
        title={t.sftp.viewList}
        onClick={() => setViewMode('list')}
      >
        <List size={12} />
        {variant === 'drawer' && <span>{t.sftp.viewList}</span>}
      </button>
    </div>
  );

  const renderQuickActions = (entry: FileEntry, compact = false) => (
    <>
      {entry.isDirectory ? (
        <button
          className="icon-btn"
          style={{ height: 22, minWidth: 22, padding: 0 }}
          title={t.sftp.cdHere}
          onClick={(e) => {
            e.stopPropagation();
            handleCdIntoTerminal(entry.fullPath);
          }}
        >
          <Terminal size={11} />
        </button>
      ) : (
        <>
          <button
            className="icon-btn"
            style={{ height: 22, minWidth: 22, padding: 0 }}
            title={t.sftp.preview}
            onClick={(e) => {
              e.stopPropagation();
              handlePreview(entry);
            }}
          >
            <Eye size={11} />
          </button>
          {mode === 'sftp' ? (
            <button
              className="icon-btn"
              style={{ height: 22, minWidth: 22, padding: 0 }}
              title={t.sftp.download}
              onClick={(e) => {
                e.stopPropagation();
                handleDownload(entry);
              }}
            >
              <Download size={11} />
            </button>
          ) : (
            <button
              className="icon-btn"
              style={{ height: 22, minWidth: 22, padding: 0 }}
              title={t.sftp.openExternal}
              onClick={(e) => {
                e.stopPropagation();
                handleOpenExternal(entry.fullPath);
              }}
            >
              <ExternalLink size={11} />
            </button>
          )}
        </>
      )}
      {!compact && (
        <button
          className="icon-btn"
          style={{ height: 22, minWidth: 22, padding: 0 }}
          title={t.sftp.copyPath}
          onClick={(e) => {
            e.stopPropagation();
            handleCopyPath(entry.fullPath);
          }}
        >
          <Copy size={11} />
        </button>
      )}
      <button
        className="icon-btn"
        style={{ height: 22, minWidth: 22, padding: 0 }}
        title={t.sftp.rename}
        onClick={(e) => {
          e.stopPropagation();
          handleRename(entry);
        }}
      >
        <Edit3 size={11} />
      </button>
      <button
        className="icon-btn"
        style={{ height: 22, minWidth: 22, padding: 0 }}
        title={t.sftp.delete}
        onClick={(e) => {
          e.stopPropagation();
          handleDelete(entry);
        }}
      >
        <Trash2 size={11} />
      </button>
    </>
  );

  // Recursive Tree Renderer
  const renderTreeNodes = (nodes: FileEntry[], depth: number): React.ReactNode => {
    const filtered = depth === 0 ? visibleEntries : filterList(nodes);
    return filtered.map((entry) => {
      const isExpanded = Boolean(expandedDirs[entry.fullPath]);
      const isLoadingNode = Boolean(loadingDirs[entry.fullPath]);
      const kids = treeChildren[entry.fullPath] ?? [];

      return (
        <React.Fragment key={entry.fullPath}>
          <div
            className="file-tree-row"
            style={{ paddingLeft: 6 + depth * 16 }}
            onClick={() => {
              if (entry.isDirectory) {
                toggleTreeDir(entry.fullPath);
              }
            }}
            onDoubleClick={() => handleFileDoubleClick(entry)}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
              <span className="tree-chevron">
                {entry.isDirectory ? (
                  isExpanded ? (
                    <ChevronDown size={13} />
                  ) : (
                    <ChevronRight size={13} />
                  )
                ) : null}
              </span>
              {renderEntryIcon(entry, 14, isExpanded)}
              <span
                className="mono"
                style={{
                  fontSize: 12,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  color: entry.isDirectory ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontWeight: entry.isDirectory ? 600 : 400,
                }}
                title={entry.fullPath}
              >
                {entry.name}
              </span>
              {!entry.isDirectory && variant === 'drawer' && (
                <span className="text-muted mono" style={{ fontSize: 10.5, marginLeft: 6 }}>
                  {formatSize(entry.size)}
                </span>
              )}
            </div>

            <div className="file-row-actions">
              {renderQuickActions(entry, variant === 'sidebar')}
            </div>
          </div>

          {entry.isDirectory && isExpanded && (
            <div>
              {isLoadingNode ? (
                <div
                  className="text-muted"
                  style={{ paddingLeft: 28 + depth * 16, paddingTop: 3, paddingBottom: 3, fontSize: 11 }}
                >
                  Loading...
                </div>
              ) : kids.length === 0 ? (
                <div
                  className="text-muted"
                  style={{ paddingLeft: 28 + depth * 16, paddingTop: 3, paddingBottom: 3, fontSize: 11 }}
                >
                  ({t.sftp.emptyDir})
                </div>
              ) : (
                renderTreeNodes(kids, depth + 1)
              )}
            </div>
          )}
        </React.Fragment>
      );
    });
  };

  // Tiles Grid Renderer (larger cards)
  const renderTilesView = () => (
    <div
      className="file-tiles-grid"
      style={{
        gridTemplateColumns:
          variant === 'drawer'
            ? 'repeat(auto-fill, minmax(132px, 1fr))'
            : 'repeat(auto-fill, minmax(108px, 1fr))',
      }}
    >
      {visibleEntries.map((entry) => (
        <div
          key={entry.fullPath}
          className="file-tile-card"
          title={entry.fullPath}
          onDoubleClick={() => handleFileDoubleClick(entry)}
        >
          <div className="file-tile-actions">{renderQuickActions(entry, true)}</div>
          <div className="file-tile-icon-wrap">{renderEntryIcon(entry, 26)}</div>
          <div className="file-tile-name mono">{entry.name}</div>
          <div className="file-tile-meta mono">
            {entry.isDirectory ? 'Folder' : formatSize(entry.size)}
          </div>
        </div>
      ))}
    </div>
  );

  // List / Table Renderer
  const renderListView = () => {
    if (variant === 'drawer') {
      return (
        <table className="sftp-table">
          <thead>
            <tr>
              <th>{t.sftp.name}</th>
              <th style={{ width: 90 }}>{t.sftp.size}</th>
              <th style={{ width: 96 }}>{t.sftp.permissions}</th>
              <th style={{ width: 150 }}></th>
            </tr>
          </thead>
          <tbody>
            {visibleEntries.map((entry) => (
              <tr key={entry.fullPath}>
                <td>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      cursor: 'pointer',
                      color: entry.isDirectory ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                    onDoubleClick={() => handleFileDoubleClick(entry)}
                  >
                    {renderEntryIcon(entry, 14)}
                    <span className="mono">{entry.name}</span>
                  </div>
                </td>
                <td className="mono text-secondary">
                  {entry.isDirectory ? '—' : formatSize(entry.size)}
                </td>
                <td className="mono text-muted">{entry.permissions}</td>
                <td>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
                    {renderQuickActions(entry, false)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {visibleEntries.map((entry) => (
          <div
            key={entry.fullPath}
            className="file-row-item"
            onDoubleClick={() => handleFileDoubleClick(entry)}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                minWidth: 0,
                flex: 1,
                cursor: 'pointer',
              }}
              onClick={() => {
                if (entry.isDirectory) loadDir(entry.fullPath);
              }}
            >
              {renderEntryIcon(entry, 14)}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  className="mono"
                  style={{
                    fontSize: 12,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: entry.isDirectory ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontWeight: entry.isDirectory ? 600 : 400,
                  }}
                  title={entry.name}
                >
                  {entry.name}
                </div>
                {!entry.isDirectory && (
                  <div className="text-muted" style={{ fontSize: 10.5 }}>
                    {formatSize(entry.size)}
                  </div>
                )}
              </div>
            </div>
            <div className="file-row-actions">{renderQuickActions(entry, true)}</div>
          </div>
        ))}
      </div>
    );
  };

  const renderBodyContent = () => {
    if (error) {
      return (
        <div className="empty-state" style={{ color: 'var(--danger)', margin: 8 }}>
          {error}
        </div>
      );
    }
    if (loading) {
      return (
        <div className="empty-state" style={{ margin: 8 }}>
          Loading...
        </div>
      );
    }
    if (visibleEntries.length === 0) {
      return (
        <div className="empty-state" style={{ margin: 8 }}>
          {t.sftp.emptyDir}
        </div>
      );
    }
    if (viewMode === 'tree') {
      return <div className="file-tree-list">{renderTreeNodes(visibleEntries, 0)}</div>;
    }
    if (viewMode === 'tiles') {
      return renderTilesView();
    }
    return renderListView();
  };

  const previewModal = previewFile && (
    <div className="modal-backdrop" onMouseDown={() => setPreviewFile(null)}>
      <div
        className="modal-panel"
        style={{ maxWidth: 740 }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ minWidth: 0 }}>
            <strong>{previewFile.name}</strong>
            <div
              className="mono text-muted"
              style={{
                fontSize: 11,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {previewFile.fullPath}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            {mode === 'local' && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => handleOpenExternal(previewFile.fullPath)}
              >
                <ExternalLink size={12} /> {t.sftp.openExternal}
              </button>
            )}
            <button
              className="btn btn-sm"
              onClick={() => handleCopyPath(previewFile.fullPath)}
            >
              <Copy size={12} /> {t.sftp.copyPath}
            </button>
            <button className="icon-btn" onClick={() => setPreviewFile(null)}>
              <X size={15} />
            </button>
          </div>
        </div>
        <div className="modal-body" style={{ padding: 0 }}>
          <pre
            className="mono"
            style={{
              margin: 0,
              padding: 14,
              fontSize: 12,
              lineHeight: 1.5,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              background: 'var(--bg-primary)',
              color: 'var(--text-primary)',
              maxHeight: '62vh',
              overflow: 'auto',
              userSelect: 'text',
            }}
          >
            {previewFile.content}
          </pre>
          {previewFile.truncated && (
            <div
              className="text-muted"
              style={{ padding: '6px 14px', fontSize: 11, borderTop: '1px solid var(--border)' }}
            >
              Podgląd ograniczony do pierwszych 64 KB.
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // DRAWER LAYOUT (resizable height below any Local or SSH terminal)
  if (variant === 'drawer') {
    return (
      <>
        <div
          ref={drawerRef}
          className="sftp-drawer"
          style={{ height: drawerHeight }}
        >
          <div
            className={`drawer-resize-handle ${resizingDrawer ? 'dragging' : ''}`}
            title={t.sftp.resizeHint}
            onMouseDown={startDrawerResize}
          />
          <div className="sftp-header">
            <div className="sftp-path-bar">
              <strong
                style={{
                  fontSize: 11.5,
                  color: mode === 'sftp' ? 'var(--accent)' : 'var(--success)',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {mode === 'sftp' ? <Server size={12} /> : <HardDrive size={12} />}
                {mode === 'sftp' ? 'SFTP' : 'LOCAL'}
              </strong>

              {mode === 'local' && roots.length > 1 && (
                <select
                  className="form-select"
                  style={{ width: 64, padding: '2px 4px', fontSize: 11.5 }}
                  value={
                    roots.find((r) => cwd.toUpperCase().startsWith(r.toUpperCase())) || roots[0]
                  }
                  onChange={(e) => loadDir(e.target.value)}
                >
                  {roots.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              )}

              <button
                className="icon-btn"
                style={{ height: 24 }}
                title={t.sftp.home}
                onClick={handleGoHome}
              >
                <Home size={13} />
              </button>
              <button
                className="icon-btn"
                style={{ height: 24 }}
                title={t.sftp.up}
                disabled={!parentDir}
                onClick={handleGoUp}
              >
                <ArrowUp size={13} />
              </button>
              <form
                style={{ flex: 1, display: 'flex' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  loadDir(pathInput);
                }}
              >
                <input
                  className="sftp-path-input"
                  value={pathInput}
                  onChange={(e) => setPathInput(e.target.value)}
                />
              </form>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {renderViewSwitcher()}

              <button
                className="btn btn-sm"
                title={t.sftp.cdHere}
                onClick={() => handleCdIntoTerminal(cwd)}
              >
                <Terminal size={12} /> cd
              </button>
              {mode === 'sftp' ? (
                <button className="btn btn-sm" onClick={handleUpload}>
                  <Upload size={12} /> {t.sftp.upload}
                </button>
              ) : (
                <button
                  className="btn btn-sm"
                  title={t.sftp.newFile}
                  onClick={() => handleNewFile(cwd)}
                >
                  <FilePlus size={12} />
                </button>
              )}
              <button
                className="btn btn-sm"
                title={t.sftp.newFolder}
                onClick={() => handleNewFolder(cwd)}
              >
                <FolderPlus size={12} />
              </button>
              <button
                className={`icon-btn ${showHidden ? 'active' : ''}`}
                style={{ height: 24 }}
                title={t.sftp.showHidden}
                onClick={() => setShowHidden((v) => !v)}
              >
                {showHidden ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
              <button
                className="icon-btn"
                style={{ height: 24 }}
                title={t.sftp.refresh}
                onClick={() => loadDir(cwd)}
              >
                <RefreshCw size={13} />
              </button>
              {onClose && (
                <button className="icon-btn" style={{ height: 24 }} onClick={onClose}>
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div
            className="sftp-table-wrap"
            style={{ padding: viewMode === 'list' ? 0 : '8px 10px' }}
          >
            {renderBodyContent()}
          </div>
        </div>
        {previewModal}
      </>
    );
  }

  // SIDEBAR LAYOUT
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', minHeight: 0 }}>
        {onModeChange && (
          <div style={{ display: 'flex', gap: 5 }}>
            <button
              className={`btn btn-sm ${mode === 'local' ? 'btn-primary' : ''}`}
              style={{ flex: 1 }}
              onClick={() => onModeChange('local')}
            >
              <HardDrive size={12} /> {t.sftp.modeLocal}
            </button>
            <button
              className={`btn btn-sm ${mode === 'sftp' ? 'btn-primary' : ''}`}
              style={{ flex: 1 }}
              disabled={!canSwitchToSftp}
              onClick={() => onModeChange('sftp')}
            >
              <Server size={12} /> {t.sftp.modeSftp}
            </button>
          </div>
        )}

        {mode === 'local' && roots.length > 1 && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {roots.map((r) => {
              const active = cwd.toUpperCase().startsWith(r.toUpperCase());
              return (
                <button
                  key={r}
                  className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                  style={{ padding: '2px 7px', fontSize: 11 }}
                  onClick={() => loadDir(r)}
                >
                  {r}
                </button>
              );
            })}
          </div>
        )}

        {/* Path navigation bar */}
        <form
          style={{ display: 'flex', gap: 4 }}
          onSubmit={(e) => {
            e.preventDefault();
            loadDir(pathInput);
          }}
        >
          <button
            type="button"
            className="icon-btn"
            style={{ height: 28 }}
            title={t.sftp.home}
            onClick={handleGoHome}
          >
            <Home size={13} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ height: 28 }}
            title={t.sftp.up}
            disabled={!parentDir}
            onClick={handleGoUp}
          >
            <ArrowUp size={13} />
          </button>
          <input
            className="sftp-path-input"
            style={{ height: 28 }}
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
          />
        </form>

        {/* Quick action toolbar + View switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          {renderViewSwitcher()}

          <button
            className="btn btn-sm"
            title={t.sftp.cdHere}
            onClick={() => handleCdIntoTerminal(cwd)}
          >
            <Terminal size={12} /> cd
          </button>
          <button
            className="btn btn-sm"
            title={t.sftp.newFolder}
            onClick={() => handleNewFolder(cwd)}
          >
            <FolderPlus size={12} />
          </button>
          {mode === 'local' ? (
            <>
              <button
                className="btn btn-sm"
                title={t.sftp.newFile}
                onClick={() => handleNewFile(cwd)}
              >
                <FilePlus size={12} />
              </button>
              <button
                className="btn btn-sm"
                title={t.sftp.revealExplorer}
                onClick={() => window.omniterm.fs.reveal(cwd)}
              >
                <FolderOpen size={12} />
              </button>
            </>
          ) : (
            <button className="btn btn-sm" title={t.sftp.upload} onClick={handleUpload}>
              <Upload size={12} />
            </button>
          )}
          <button
            className={`icon-btn ${showHidden ? 'active' : ''}`}
            style={{ height: 26 }}
            title={t.sftp.showHidden}
            onClick={() => setShowHidden((v) => !v)}
          >
            {showHidden ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          <button
            className="icon-btn"
            style={{ height: 26, marginLeft: 'auto' }}
            title={t.sftp.refresh}
            onClick={() => loadDir(cwd)}
          >
            <RefreshCw size={13} />
          </button>
        </div>

        {/* Filter */}
        <div className="search-box">
          <Search size={13} className="text-muted" />
          <input
            value={filter}
            placeholder={t.sftp.filterPlaceholder}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>

        {/* Content: Tree / Tiles / List */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 2 }}>
          {renderBodyContent()}
        </div>
      </div>
      {previewModal}
    </>
  );
};
