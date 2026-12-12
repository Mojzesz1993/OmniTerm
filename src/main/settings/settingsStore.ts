import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { AliasItem, AppSettings, HistoryEntry, SnippetItem } from '../../shared/types';

const DEFAULT_SNIPPETS: SnippetItem[] = [
  {
    id: 'snip-sysinfo',
    name: 'Disk & Memory Overview',
    category: 'System',
    command: 'df -h && free -m',
    description: 'Shows Linux/macOS disk usage and RAM overview',
    autoExecute: true,
  },
  {
    id: 'snip-ports',
    name: 'Listening Ports (Linux)',
    category: 'Network',
    command: 'ss -tulpn',
    description: 'Lists listening TCP/UDP ports with process info',
    autoExecute: true,
  },
  {
    id: 'snip-docker-logs',
    name: 'Docker Follow Logs',
    category: 'Docker',
    command: 'docker logs -f --tail {{lines:100}} {{container}}',
    description: 'Stream logs for a Docker container',
    autoExecute: true,
  },
  {
    id: 'snip-git-log',
    name: 'Git Pretty Graph',
    category: 'Git',
    command: 'git log --oneline --graph --decorate -n {{count:20}}',
    description: 'Compact visual commit history',
    autoExecute: true,
  },
  {
    id: 'snip-find-text',
    name: 'Recursive Grep',
    category: 'Search',
    command: 'grep -rnw "{{path:.}}" -e "{{pattern}}"',
    description: 'Find exact text across directory tree',
    autoExecute: false,
  },
];

const DEFAULT_ALIASES: AliasItem[] = [
  {
    id: 'alias-gs',
    name: 'gs',
    command: 'git status -sb',
    description: 'Short git status',
    shells: ['all'],
  },
  {
    id: 'alias-gp',
    name: 'gp',
    command: 'git pull --rebase',
    description: 'Git pull with rebase',
    shells: ['all'],
  },
  {
    id: 'alias-ll',
    name: 'll',
    command: 'ls -la',
    description: 'Detailed directory listing',
    shells: ['posix'],
  },
  {
    id: 'alias-dps',
    name: 'dps',
    command: 'docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"',
    description: 'Clean Docker running containers table',
    shells: ['all'],
  },
];

export function createDefaultSettings(): AppSettings {
  return {
    themeId: 'tokyo-night',
    locale: 'pl',
    fontFamily: "'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
    fontSize: 14,
    lineHeight: 1.25,
    cursorStyle: 'bar',
    cursorBlink: true,
    scrollback: 10000,
    copyOnSelect: false,
    rightClickPaste: true,
    autoLockMinutes: 15,
    clipboardClearSeconds: 20,
    enableKeychainUnlock: false,
    sidebarVisible: true,
    sidebarWidth: 300,
    customProfiles: [],
    snippets: DEFAULT_SNIPPETS,
    aliases: DEFAULT_ALIASES,
  };
}

export class SettingsStore {
  private settingsPath: string;
  private historyPath: string;
  private settings: AppSettings;
  private history: HistoryEntry[];

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.historyPath = path.join(userDataDir, 'history.json');
    this.settings = this.loadSettings();
    this.history = this.loadHistory();
  }

  private loadSettings(): AppSettings {
    const defaults = createDefaultSettings();
    if (!fs.existsSync(this.settingsPath)) {
      return defaults;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8'));
      return {
        ...defaults,
        ...raw,
        customProfiles: Array.isArray(raw.customProfiles) ? raw.customProfiles : defaults.customProfiles,
        snippets: Array.isArray(raw.snippets) ? raw.snippets : defaults.snippets,
        aliases: Array.isArray(raw.aliases) ? raw.aliases : defaults.aliases,
      };
    } catch {
      return defaults;
    }
  }

  private saveSettings(): void {
    const tmp = `${this.settingsPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.settings, null, 2), 'utf8');
    fs.renameSync(tmp, this.settingsPath);
  }

  private loadHistory(): HistoryEntry[] {
    if (!fs.existsSync(this.historyPath)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveHistory(): void {
    const tmp = `${this.historyPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.history, null, 2), 'utf8');
    fs.renameSync(tmp, this.historyPath);
  }

  getSettings(): AppSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.settings = {
      ...this.settings,
      ...patch,
    };
    this.saveSettings();
    return this.getSettings();
  }

  getHistory(): HistoryEntry[] {
    return [...this.history];
  }

  addHistory(entry: Omit<HistoryEntry, 'id' | 'timestamp'>): HistoryEntry[] {
    const trimmed = entry.command.trim();
    if (!trimmed) return this.getHistory();

    // Avoid duplicating immediately consecutive identical command
    if (this.history.length > 0 && this.history[0].command === trimmed) {
      this.history[0].timestamp = new Date().toISOString();
      if (entry.source) this.history[0].source = entry.source;
      this.saveHistory();
      return this.getHistory();
    }

    const next: HistoryEntry = {
      id: uuidv4(),
      command: trimmed,
      sessionTitle: entry.sessionTitle,
      sessionType: entry.sessionType,
      source: entry.source ?? 'manual',
      pinned: Boolean(entry.pinned),
      timestamp: new Date().toISOString(),
    };
    const pinned = this.history.filter((h) => h.pinned);
    const unpinned = this.history.filter((h) => !h.pinned);
    this.history = [next, ...pinned, ...unpinned].slice(0, 1000);
    // Keep pinned at top or sorted cleanly by pinned flag on read
    this.history.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.timestamp.localeCompare(a.timestamp);
    });
    this.saveHistory();
    return this.getHistory();
  }

  togglePinHistory(id: string): HistoryEntry[] {
    const item = this.history.find((h) => h.id === id);
    if (item) {
      item.pinned = !item.pinned;
      this.history.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.timestamp.localeCompare(a.timestamp);
      });
      this.saveHistory();
    }
    return this.getHistory();
  }

  deleteHistoryItem(id: string): HistoryEntry[] {
    this.history = this.history.filter((h) => h.id !== id);
    this.saveHistory();
    return this.getHistory();
  }

  clearHistory(keepPinned = true): HistoryEntry[] {
    this.history = keepPinned ? this.history.filter((h) => h.pinned) : [];
    this.saveHistory();
    return this.getHistory();
  }

  exportHistoryToFile(destPath: string): void {
    if (destPath.toLowerCase().endsWith('.json')) {
      fs.writeFileSync(destPath, JSON.stringify(this.history, null, 2), 'utf8');
    } else {
      const lines = this.history.map(
        (h) =>
          `[${h.timestamp}] [${h.sessionType.toUpperCase()}:${h.sessionTitle}] [${h.source ?? 'manual'}] ${h.command}`
      );
      fs.writeFileSync(destPath, lines.join('\n') + '\n', 'utf8');
    }
  }
}
