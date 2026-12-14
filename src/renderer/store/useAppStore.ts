import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type {
  AiChatMessage,
  AiConfigPublic,
  AppLogEntry,
  AppSettings,
  HistoryEntry,
  HistorySource,
  HostKeyPromptEvent,
  PaneLeaf,
  RdpConnection,
  SecretItem,
  ShellProfile,
  SnippetItem,
  SplitDirection,
  SshConnection,
  SshTunnel,
  TerminalTab,
  TunnelRuntimeStatus,
  VaultPayload,
  VaultStatus,
} from '../../shared/types';
import { TAB_COLORS } from '../../shared/themes';
import {
  collectLeaves,
  findLeaf,
  removeLeaf,
  splitLeaf,
  updateLeaf,
  updateLeafBySessionId,
  updateSplitRatio,
} from './splitTree';

export type SidebarView = 'ssh' | 'rdp' | 'files' | 'ai' | 'secrets' | 'snippets' | 'tunnels' | 'history' | 'settings';

export interface ToastItem {
  id: string;
  message: string;
  variant: 'info' | 'success' | 'warning' | 'danger';
}

interface AppState {
  ready: boolean;
  settings: AppSettings | null;
  shells: ShellProfile[];
  vaultStatus: VaultStatus | null;
  vaultData: VaultPayload | null;
  tunnelStatuses: Record<string, TunnelRuntimeStatus>;
  history: HistoryEntry[];
  appLogs: AppLogEntry[];
  logFilePath: string;
  aiConfig: AiConfigPublic | null;
  aiMessages: AiChatMessage[];
  aiDockVisible: boolean;
  aiFocusCounter: number;

  tabs: TerminalTab[];
  activeTabId: string | null;

  sidebarOpen: boolean;
  sidebarView: SidebarView;
  commandPaletteOpen: boolean;

  hostKeyPrompt: HostKeyPromptEvent | null;
  editingSsh: SshConnection | 'new' | null;
  editingRdp: RdpConnection | 'new' | null;
  editingSecret: SecretItem | 'new' | null;
  editingSnippet: SnippetItem | 'new' | null;
  runningSnippet: SnippetItem | null;
  editingTunnel: SshTunnel | 'new' | null;

  toasts: ToastItem[];

  // Actions
  bootstrap: () => Promise<void>;
  pushToast: (message: string, variant?: ToastItem['variant']) => void;
  removeToast: (id: string) => void;

  setSidebarView: (view: SidebarView) => void;
  toggleSidebar: () => void;
  setCommandPaletteOpen: (open: boolean) => void;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  refreshVault: () => Promise<void>;
  setVaultStatus: (status: VaultStatus) => void;
  setVaultData: (data: VaultPayload | null) => void;
  lockVault: () => Promise<void>;

  openLocalTab: (profile?: ShellProfile) => Promise<void>;
  openSshTab: (conn: SshConnection) => Promise<void>;
  openRdpTab: (conn: RdpConnection) => void;
  splitActivePane: (direction: SplitDirection, profile?: ShellProfile) => Promise<void>;
  splitActivePaneWithSsh: (direction: SplitDirection, conn: SshConnection) => Promise<void>;
  splitActivePaneWithRdp: (direction: SplitDirection, conn: RdpConnection) => void;
  closePane: (tabId: string, paneId: string) => Promise<void>;
  closeTab: (tabId: string) => Promise<void>;
  setActiveTab: (tabId: string) => void;
  setActivePane: (tabId: string, paneId: string) => void;
  renameTab: (tabId: string, title: string) => void;
  setTabColor: (tabId: string, color: string) => void;
  toggleBroadcast: (tabId: string) => void;
  setSplitRatio: (tabId: string, splitId: string, ratio: number) => void;
  togglePaneSftp: (tabId: string, paneId: string) => void;
  togglePaneLogging: (tabId: string, paneId: string) => Promise<void>;
  updateSessionStatus: (
    sessionId: string,
    status: PaneLeaf['status'],
    message?: string
  ) => void;

  sendCommandToActiveTerminal: (
    command: string,
    execute?: boolean,
    source?: HistorySource
  ) => void;
  addHistoryEntry: (
    command: string,
    sessionTitle: string,
    sessionType: 'local' | 'ssh',
    source?: HistorySource
  ) => void;
  togglePinHistory: (id: string) => Promise<void>;
  deleteHistoryItem: (id: string) => Promise<void>;
  clearHistory: (keepPinned?: boolean) => Promise<void>;
  appendAppLog: (entry: AppLogEntry) => void;
  clearAppLogs: () => Promise<void>;

  setHostKeyPrompt: (prompt: HostKeyPromptEvent | null) => void;
  setEditingSsh: (val: SshConnection | 'new' | null) => void;
  setEditingRdp: (val: RdpConnection | 'new' | null) => void;
  setEditingSecret: (val: SecretItem | 'new' | null) => void;
  setEditingSnippet: (val: SnippetItem | 'new' | null) => void;
  setRunningSnippet: (val: SnippetItem | null) => void;
  setEditingTunnel: (val: SshTunnel | 'new' | null) => void;
  setTunnelStatus: (status: TunnelRuntimeStatus) => void;
  setAiConfig: (cfg: AiConfigPublic) => void;
  addAiMessage: (msg: AiChatMessage) => void;
  clearAiMessages: () => void;
  setAiDockVisible: (visible: boolean) => void;
  focusActivePaneAiDock: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  settings: null,
  shells: [],
  vaultStatus: null,
  vaultData: null,
  tunnelStatuses: {},
  history: [],
  appLogs: [],
  logFilePath: '',
  aiConfig: null,
  aiMessages: [],
  aiDockVisible: true,
  aiFocusCounter: 0,

  tabs: [],
  activeTabId: null,

  sidebarOpen: true,
  sidebarView: 'ssh',
  commandPaletteOpen: false,

  hostKeyPrompt: null,
  editingSsh: null,
  editingRdp: null,
  editingSecret: null,
  editingSnippet: null,
  runningSnippet: null,
  editingTunnel: null,

  toasts: [],

  pushToast: (message, variant = 'info') => {
    const id = uuidv4();
    set((s) => ({ toasts: [...s.toasts, { id, message, variant }] }));
    setTimeout(() => {
      get().removeToast(id);
    }, 3600);
  },

  removeToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  bootstrap: async () => {
    const [settings, shells, vaultStatus, history, tunnelList, aiConfig, logsRes] = await Promise.all([
      window.omniterm.settings.get(),
      window.omniterm.shells.detect(),
      window.omniterm.vault.status(),
      window.omniterm.history.get(),
      window.omniterm.tunnels.listStatus(),
      window.omniterm.ai.getConfig(),
      window.omniterm.logs.get(),
    ]);

    const tunnelStatuses: Record<string, TunnelRuntimeStatus> = {};
    tunnelList.forEach((t) => {
      tunnelStatuses[t.tunnelId] = t;
    });

    let currentVaultStatus = vaultStatus;
    let vaultData: VaultPayload | null = null;

    // Auto-unlock via OS Keychain if user opted in
    if (vaultStatus.initialized && !vaultStatus.unlocked && vaultStatus.keychainEnabled) {
      try {
        currentVaultStatus = await window.omniterm.vault.unlockKeychain();
      } catch {
        // User will enter Master Password manually
      }
    }

    if (currentVaultStatus.unlocked) {
      try {
        vaultData = await window.omniterm.vault.getData();
      } catch {
        vaultData = null;
      }
    }

    set({
      ready: true,
      settings,
      shells,
      vaultStatus: currentVaultStatus,
      vaultData,
      history,
      appLogs: logsRes.entries,
      logFilePath: logsRes.logFilePath,
      tunnelStatuses,
      aiConfig,
      sidebarOpen: settings.sidebarVisible,
    });

    // Open initial default local terminal tab
    if (get().tabs.length === 0) {
      await get().openLocalTab();
    }
  },

  setSidebarView: (view) => {
    const { sidebarOpen, sidebarView } = get();
    if (sidebarOpen && sidebarView === view) {
      set({ sidebarOpen: false });
      window.omniterm.settings.update({ sidebarVisible: false });
    } else {
      set({ sidebarOpen: true, sidebarView: view });
      window.omniterm.settings.update({ sidebarVisible: true });
    }
  },

  toggleSidebar: () => {
    const next = !get().sidebarOpen;
    set({ sidebarOpen: next });
    window.omniterm.settings.update({ sidebarVisible: next });
  },

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  updateSettings: async (patch) => {
    const updated = await window.omniterm.settings.update(patch);
    const shells = await window.omniterm.shells.detect();
    set({ settings: updated, shells });
  },

  refreshVault: async () => {
    const status = await window.omniterm.vault.status();
    let data: VaultPayload | null = null;
    if (status.unlocked) {
      try {
        data = await window.omniterm.vault.getData();
      } catch {
        data = null;
      }
    }
    set({ vaultStatus: status, vaultData: data });
  },

  setVaultStatus: (status) => set({ vaultStatus: status }),
  setVaultData: (data) => set({ vaultData: data }),

  lockVault: async () => {
    const status = await window.omniterm.vault.lock();
    set({ vaultStatus: status, vaultData: null });
  },

  openLocalTab: async (profile) => {
    const { shells, settings, tabs } = get();
    const chosen =
      profile ||
      shells.find((s) => s.id === settings?.defaultProfileId) ||
      shells.find((s) => s.isDefault) ||
      shells[0];

    const res = await window.omniterm.terminal.createLocal({
      profileId: chosen?.id,
      executable: chosen?.executable,
      args: chosen?.args,
      cwd: chosen?.cwd,
      shellKind: chosen?.kind,
      cols: 100,
      rows: 28,
    });

    const paneId = uuidv4();
    const tabId = uuidv4();
    const color = chosen?.color || TAB_COLORS[tabs.length % TAB_COLORS.length];

    const leaf: PaneLeaf = {
      type: 'leaf',
      paneId,
      sessionId: res.sessionId,
      kind: 'local',
      title: chosen?.name || res.title,
      color,
      profileId: chosen?.id,
      status: 'connected',
    };

    const tab: TerminalTab = {
      id: tabId,
      title: leaf.title,
      color,
      root: leaf,
      activePaneId: paneId,
      broadcastMode: false,
    };

    set((s) => ({
      tabs: [...s.tabs, tab],
      activeTabId: tabId,
    }));
  },

  openSshTab: async (conn) => {
    const res = await window.omniterm.terminal.createSsh({
      connectionId: conn.id,
      cols: 100,
      rows: 28,
    });

    const paneId = uuidv4();
    const tabId = uuidv4();
    const color = conn.color || '#bb9af7';

    const leaf: PaneLeaf = {
      type: 'leaf',
      paneId,
      sessionId: res.sessionId,
      kind: 'ssh',
      title: conn.name || `${conn.username}@${conn.host}`,
      color,
      sshConnectionId: conn.id,
      status: 'connecting',
    };

    const tab: TerminalTab = {
      id: tabId,
      title: leaf.title,
      color,
      root: leaf,
      activePaneId: paneId,
      broadcastMode: false,
    };

    set((s) => ({
      tabs: [...s.tabs, tab],
      activeTabId: tabId,
    }));
  },

  openRdpTab: (conn) => {
    const paneId = uuidv4();
    const tabId = uuidv4();
    const sessionId = `rdp-${uuidv4()}`;
    const color = conn.color || '#7dcfff';

    const leaf: PaneLeaf = {
      type: 'leaf',
      paneId,
      sessionId,
      kind: 'rdp',
      title: conn.name || `${conn.username}@${conn.host}`,
      color,
      rdpConnectionId: conn.id,
      status: 'connecting',
    };

    const tab: TerminalTab = {
      id: tabId,
      title: leaf.title,
      color,
      root: leaf,
      activePaneId: paneId,
      broadcastMode: false,
    };

    set((s) => ({
      tabs: [...s.tabs, tab],
      activeTabId: tabId,
    }));
  },

  splitActivePane: async (direction, profile) => {
    const { tabs, activeTabId, shells, settings } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) {
      await get().openLocalTab(profile);
      return;
    }

    const chosen =
      profile ||
      shells.find((s) => s.id === settings?.defaultProfileId) ||
      shells.find((s) => s.isDefault) ||
      shells[0];

    const res = await window.omniterm.terminal.createLocal({
      profileId: chosen?.id,
      executable: chosen?.executable,
      args: chosen?.args,
      cwd: chosen?.cwd,
      shellKind: chosen?.kind,
      cols: 80,
      rows: 24,
    });

    const newPaneId = uuidv4();
    const newLeaf: PaneLeaf = {
      type: 'leaf',
      paneId: newPaneId,
      sessionId: res.sessionId,
      kind: 'local',
      title: chosen?.name || res.title,
      color: chosen?.color || tab.color,
      profileId: chosen?.id,
      status: 'connected',
    };

    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === tab.id
          ? {
              ...t,
              root: splitLeaf(t.root, t.activePaneId, direction, newLeaf, uuidv4()),
              activePaneId: newPaneId,
            }
          : t
      ),
    }));
  },

  splitActivePaneWithSsh: async (direction, conn) => {
    const { tabs, activeTabId } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) {
      await get().openSshTab(conn);
      return;
    }

    const res = await window.omniterm.terminal.createSsh({
      connectionId: conn.id,
      cols: 80,
      rows: 24,
    });

    const newPaneId = uuidv4();
    const newLeaf: PaneLeaf = {
      type: 'leaf',
      paneId: newPaneId,
      sessionId: res.sessionId,
      kind: 'ssh',
      title: conn.name || `${conn.username}@${conn.host}`,
      color: conn.color || '#bb9af7',
      sshConnectionId: conn.id,
      status: 'connecting',
    };

    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === tab.id
          ? {
              ...t,
              root: splitLeaf(t.root, t.activePaneId, direction, newLeaf, uuidv4()),
              activePaneId: newPaneId,
            }
          : t
      ),
    }));
  },

  splitActivePaneWithRdp: (direction, conn) => {
    const { tabs, activeTabId } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) {
      get().openRdpTab(conn);
      return;
    }

    const newPaneId = uuidv4();
    const newLeaf: PaneLeaf = {
      type: 'leaf',
      paneId: newPaneId,
      sessionId: `rdp-${uuidv4()}`,
      kind: 'rdp',
      title: conn.name || `${conn.username}@${conn.host}`,
      color: conn.color || '#7dcfff',
      rdpConnectionId: conn.id,
      status: 'connecting',
    };

    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === tab.id
          ? {
              ...t,
              root: splitLeaf(t.root, t.activePaneId, direction, newLeaf, uuidv4()),
              activePaneId: newPaneId,
            }
          : t
      ),
    }));
  },

  closePane: async (tabId, paneId) => {
    const tab = get().tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const leaf = findLeaf(tab.root, paneId);
    if (leaf && leaf.kind !== 'rdp') {
      await window.omniterm.terminal.kill(leaf.sessionId);
    }

    const nextRoot = removeLeaf(tab.root, paneId);
    if (!nextRoot) {
      await get().closeTab(tabId);
      return;
    }

    const remaining = collectLeaves(nextRoot);
    const nextActivePane =
      tab.activePaneId === paneId ? remaining[0].paneId : tab.activePaneId;

    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === tabId ? { ...t, root: nextRoot, activePaneId: nextActivePane } : t
      ),
    }));
  },

  closeTab: async (tabId) => {
    const tab = get().tabs.find((t) => t.id === tabId);
    if (!tab) return;

    const leaves = collectLeaves(tab.root);
    await Promise.all(
      leaves
        .filter((l) => l.kind !== 'rdp')
        .map((l) => window.omniterm.terminal.kill(l.sessionId))
    );

    set((s) => {
      const idx = s.tabs.findIndex((t) => t.id === tabId);
      const nextTabs = s.tabs.filter((t) => t.id !== tabId);
      let nextActive = s.activeTabId;
      if (s.activeTabId === tabId) {
        nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)]?.id ?? null;
      }
      return { tabs: nextTabs, activeTabId: nextActive };
    });
  },

  setActiveTab: (tabId) => set({ activeTabId: tabId }),

  setActivePane: (tabId, paneId) => {
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, activePaneId: paneId } : t)),
    }));
  },

  renameTab: (tabId, title) => {
    const clean = title.trim();
    if (!clean) return;
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, title: clean } : t)),
    }));
  },

  setTabColor: (tabId, color) => {
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, color } : t)),
    }));
  },

  toggleBroadcast: (tabId) => {
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === tabId ? { ...t, broadcastMode: !t.broadcastMode } : t
      ),
    }));
  },

  setSplitRatio: (tabId, splitId, ratio) => {
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === tabId ? { ...t, root: updateSplitRatio(t.root, splitId, ratio) } : t
      ),
    }));
  },

  togglePaneSftp: (tabId, paneId) => {
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              root: updateLeaf(t.root, paneId, (l) => ({
                ...l,
                sftpOpen: !l.sftpOpen,
              })),
            }
          : t
      ),
    }));
  },

  togglePaneLogging: async (tabId, paneId) => {
    const tab = get().tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const leaf = findLeaf(tab.root, paneId);
    if (!leaf) return;

    if (leaf.loggingPath) {
      await window.omniterm.terminal.stopLog(leaf.sessionId);
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === tabId
            ? {
                ...t,
                root: updateLeaf(t.root, paneId, (l) => ({
                  ...l,
                  loggingPath: undefined,
                })),
              }
            : t
        ),
      }));
      get().pushToast('Zatrzymano zapis logu sesji', 'info');
    } else {
      const res = await window.omniterm.terminal.startLog(leaf.sessionId);
      if (!res.canceled && res.path) {
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  root: updateLeaf(t.root, paneId, (l) => ({
                    ...l,
                    loggingPath: res.path,
                  })),
                }
              : t
          ),
        }));
        get().pushToast(`Logowanie sesji: ${res.path}`, 'success');
      }
    }
  },

  updateSessionStatus: (sessionId, status, message) => {
    set((s) => ({
      tabs: s.tabs.map((t) => ({
        ...t,
        root: updateLeafBySessionId(t.root, sessionId, (l) => ({
          ...l,
          status,
          statusMessage: message,
        })),
      })),
    }));
  },

  sendCommandToActiveTerminal: (command, execute = true, source = 'manual') => {
    const { tabs, activeTabId } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) return;

    const payload = execute ? `${command}\r` : command;
    if (tab.broadcastMode) {
      const leaves = collectLeaves(tab.root).filter((l) => l.kind !== 'rdp');
      leaves.forEach((l) => window.omniterm.terminal.write(l.sessionId, payload));
      if (execute && leaves[0]) {
        get().addHistoryEntry(
          command,
          `${tab.title} (Broadcast)`,
          leaves[0].kind === 'ssh' ? 'ssh' : 'local',
          source
        );
      }
    } else {
      const leaf = findLeaf(tab.root, tab.activePaneId);
      if (leaf && leaf.kind !== 'rdp') {
        window.omniterm.terminal.write(leaf.sessionId, payload);
        if (execute) {
          get().addHistoryEntry(
            command,
            leaf.title,
            leaf.kind === 'ssh' ? 'ssh' : 'local',
            source
          );
        }
      }
    }
  },

  addHistoryEntry: (command, sessionTitle, sessionType, source = 'manual') => {
    const trimmed = command.trim();
    if (!trimmed) return;
    window.omniterm.history
      .add({ command: trimmed, sessionTitle, sessionType, source })
      .then((history) => set({ history }))
      .catch(() => {});
  },

  togglePinHistory: async (id) => {
    const history = await window.omniterm.history.togglePin(id);
    set({ history });
  },

  deleteHistoryItem: async (id) => {
    const history = await window.omniterm.history.deleteItem(id);
    set({ history });
  },

  clearHistory: async (keepPinned = true) => {
    const history = await window.omniterm.history.clear(keepPinned);
    set({ history });
  },

  appendAppLog: (entry) =>
    set((s) => ({
      appLogs: [entry, ...s.appLogs].slice(0, 1000),
    })),

  clearAppLogs: async () => {
    await window.omniterm.logs.clear();
    const res = await window.omniterm.logs.get();
    set({ appLogs: res.entries });
  },

  setHostKeyPrompt: (prompt) => set({ hostKeyPrompt: prompt }),
  setEditingSsh: (val) => set({ editingSsh: val }),
  setEditingRdp: (val) => set({ editingRdp: val }),
  setEditingSecret: (val) => set({ editingSecret: val }),
  setEditingSnippet: (val) => set({ editingSnippet: val }),
  setRunningSnippet: (val) => set({ runningSnippet: val }),
  setEditingTunnel: (val) => set({ editingTunnel: val }),
  setTunnelStatus: (status) =>
    set((s) => ({
      tunnelStatuses: {
        ...s.tunnelStatuses,
        [status.tunnelId]: status,
      },
    })),
  setAiConfig: (cfg) => set({ aiConfig: cfg }),
  addAiMessage: (msg) => set((s) => ({ aiMessages: [...s.aiMessages, msg] })),
  clearAiMessages: () => set({ aiMessages: [] }),
  setAiDockVisible: (visible) => set({ aiDockVisible: visible }),
  focusActivePaneAiDock: () =>
    set((s) => ({
      aiDockVisible: true,
      aiFocusCounter: s.aiFocusCounter + 1,
    })),
}));
