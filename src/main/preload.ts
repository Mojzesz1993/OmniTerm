import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type OmniTermAPI } from '../shared/ipc';
import type {
  AiConfigUpdate,
  AiGenerateRequest,
  AppLogEntry,
  AppSettings,
  CreateLocalSessionRequest,
  CreateSshSessionRequest,
  HistoryEntry,
  HostKeyPromptEvent,
  RdpConnection,
  SecretItem,
  SessionOutputEvent,
  SessionStatusEvent,
  SshConnection,
  SshTunnel,
  TunnelRuntimeStatus,
  VaultStatus,
} from '../shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: OmniTermAPI = {
  platform: process.platform,
  window: {
    minimize: () => ipcRenderer.invoke(IPC.WINDOW_MINIMIZE),
    maximize: () => ipcRenderer.invoke(IPC.WINDOW_MAXIMIZE),
    close: () => ipcRenderer.invoke(IPC.WINDOW_CLOSE),
    isMaximized: () => ipcRenderer.invoke(IPC.WINDOW_IS_MAXIMIZED),
  },
  shells: {
    detect: () => ipcRenderer.invoke(IPC.SHELLS_DETECT),
  },
  terminal: {
    createLocal: (req: CreateLocalSessionRequest) =>
      ipcRenderer.invoke(IPC.TERMINAL_CREATE_LOCAL, req),
    createSsh: (req: CreateSshSessionRequest) =>
      ipcRenderer.invoke(IPC.TERMINAL_CREATE_SSH, req),
    write: (sessionId: string, data: string) =>
      ipcRenderer.send(IPC.TERMINAL_WRITE, { sessionId, data }),
    resize: (sessionId: string, cols: number, rows: number) =>
      ipcRenderer.send(IPC.TERMINAL_RESIZE, { sessionId, cols, rows }),
    kill: (sessionId: string) => ipcRenderer.invoke(IPC.TERMINAL_KILL, sessionId),
    startLog: (sessionId: string) => ipcRenderer.invoke(IPC.TERMINAL_START_LOG, sessionId),
    stopLog: (sessionId: string) => ipcRenderer.invoke(IPC.TERMINAL_STOP_LOG, sessionId),
    respondHostKey: (promptId: string, accept: boolean) =>
      ipcRenderer.invoke(IPC.TERMINAL_HOST_KEY_RESPONSE, { promptId, accept }),
    onOutput: (cb: (ev: SessionOutputEvent) => void) => subscribe(IPC.TERMINAL_OUTPUT, cb),
    onStatus: (cb: (ev: SessionStatusEvent) => void) => subscribe(IPC.TERMINAL_STATUS, cb),
    onHostKeyPrompt: (cb: (ev: HostKeyPromptEvent) => void) =>
      subscribe(IPC.TERMINAL_HOST_KEY_PROMPT, cb),
  },
  vault: {
    status: () => ipcRenderer.invoke(IPC.VAULT_STATUS),
    initialize: (masterPassword: string, enableKeychain: boolean) =>
      ipcRenderer.invoke(IPC.VAULT_INITIALIZE, { masterPassword, enableKeychain }),
    unlock: (masterPassword: string, rememberKeychain?: boolean) =>
      ipcRenderer.invoke(IPC.VAULT_UNLOCK, { masterPassword, rememberKeychain }),
    unlockKeychain: () => ipcRenderer.invoke(IPC.VAULT_UNLOCK_KEYCHAIN),
    lock: () => ipcRenderer.invoke(IPC.VAULT_LOCK),
    getData: () => ipcRenderer.invoke(IPC.VAULT_GET_DATA),
    saveSsh: (conn: Omit<SshConnection, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) =>
      ipcRenderer.invoke(IPC.VAULT_SAVE_SSH, conn),
    deleteSsh: (id: string) => ipcRenderer.invoke(IPC.VAULT_DELETE_SSH, id),
    saveRdp: (conn: Omit<RdpConnection, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) =>
      ipcRenderer.invoke(IPC.VAULT_SAVE_RDP, conn),
    deleteRdp: (id: string) => ipcRenderer.invoke(IPC.VAULT_DELETE_RDP, id),
    saveSecret: (item: Omit<SecretItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) =>
      ipcRenderer.invoke(IPC.VAULT_SAVE_SECRET, item),
    deleteSecret: (id: string) => ipcRenderer.invoke(IPC.VAULT_DELETE_SECRET, id),
    saveTunnel: (tunnel: SshTunnel) => ipcRenderer.invoke(IPC.VAULT_SAVE_TUNNEL, tunnel),
    deleteTunnel: (id: string) => ipcRenderer.invoke(IPC.VAULT_DELETE_TUNNEL, id),
    deleteHostKey: (hostPort: string) =>
      ipcRenderer.invoke(IPC.VAULT_DELETE_HOST_KEY, hostPort),
    importSshConfig: () => ipcRenderer.invoke(IPC.VAULT_IMPORT_SSH_CONFIG),
    changeMasterPassword: (currentPassword: string, newPassword: string) =>
      ipcRenderer.invoke(IPC.VAULT_CHANGE_MASTER_PASSWORD, {
        currentPassword,
        newPassword,
      }),
    setKeychainEnabled: (enabled: boolean) =>
      ipcRenderer.invoke(IPC.VAULT_SET_KEYCHAIN_ENABLED, enabled),
    exportBackup: () => ipcRenderer.invoke(IPC.VAULT_EXPORT_BACKUP),
    importBackup: (backupPassword: string) =>
      ipcRenderer.invoke(IPC.VAULT_IMPORT_BACKUP, backupPassword),
    selectCustomPath: () => ipcRenderer.invoke(IPC.VAULT_SELECT_CUSTOM_PATH),
    resetPath: () => ipcRenderer.invoke(IPC.VAULT_RESET_PATH),
    copySecret: (value: string) => ipcRenderer.invoke(IPC.VAULT_COPY_SECRET, value),
    readKeyFile: () => ipcRenderer.invoke(IPC.VAULT_READ_KEY_FILE),
    onLocked: (cb: (status: VaultStatus) => void) =>
      subscribe(IPC.VAULT_LOCKED_EVENT, cb),
  },
  sftp: {
    list: (sessionId: string, remotePath: string) =>
      ipcRenderer.invoke(IPC.SFTP_LIST, { sessionId, remotePath }),
    mkdir: (sessionId: string, remotePath: string) =>
      ipcRenderer.invoke(IPC.SFTP_MKDIR, { sessionId, remotePath }),
    delete: (sessionId: string, remotePath: string, isDirectory: boolean) =>
      ipcRenderer.invoke(IPC.SFTP_DELETE, { sessionId, remotePath, isDirectory }),
    rename: (sessionId: string, oldPath: string, newPath: string) =>
      ipcRenderer.invoke(IPC.SFTP_RENAME, { sessionId, oldPath, newPath }),
    upload: (sessionId: string, remoteDir: string) =>
      ipcRenderer.invoke(IPC.SFTP_UPLOAD, { sessionId, remoteDir }),
    download: (sessionId: string, remotePath: string, fileName: string) =>
      ipcRenderer.invoke(IPC.SFTP_DOWNLOAD, { sessionId, remotePath, fileName }),
    readPreview: (sessionId: string, remotePath: string) =>
      ipcRenderer.invoke(IPC.SFTP_READ_PREVIEW, { sessionId, remotePath }),
  },
  fs: {
    home: () => ipcRenderer.invoke(IPC.FS_HOME),
    list: (dirPath: string) => ipcRenderer.invoke(IPC.FS_LIST, dirPath),
    mkdir: (targetPath: string) => ipcRenderer.invoke(IPC.FS_MKDIR, targetPath),
    createFile: (targetPath: string) => ipcRenderer.invoke(IPC.FS_CREATE_FILE, targetPath),
    delete: (targetPath: string, isDirectory: boolean) =>
      ipcRenderer.invoke(IPC.FS_DELETE, { targetPath, isDirectory }),
    rename: (oldPath: string, newPath: string) =>
      ipcRenderer.invoke(IPC.FS_RENAME, { oldPath, newPath }),
    readPreview: (targetPath: string) => ipcRenderer.invoke(IPC.FS_READ_PREVIEW, targetPath),
    openExternal: (targetPath: string) => ipcRenderer.invoke(IPC.FS_OPEN_EXTERNAL, targetPath),
    openUrl: (url: string) => ipcRenderer.invoke(IPC.FS_OPEN_URL, url),
    openTerminalPath: (rawPath: string, cwdHint?: string) =>
      ipcRenderer.invoke(IPC.FS_OPEN_TERMINAL_PATH, { rawPath, cwdHint }),
    reveal: (targetPath: string) => ipcRenderer.invoke(IPC.FS_REVEAL, targetPath),
  },
  tunnels: {
    start: (tunnelId: string) => ipcRenderer.invoke(IPC.TUNNEL_START, tunnelId),
    stop: (tunnelId: string) => ipcRenderer.invoke(IPC.TUNNEL_STOP, tunnelId),
    listStatus: () => ipcRenderer.invoke(IPC.TUNNEL_LIST_STATUS),
    onStatus: (cb: (status: TunnelRuntimeStatus) => void) =>
      subscribe(IPC.TUNNEL_STATUS_EVENT, cb),
  },
  rdp: {
    createTicket: (connectionId: string) =>
      ipcRenderer.invoke(IPC.RDP_CREATE_TICKET, connectionId),
    getWasmBytes: () => ipcRenderer.invoke(IPC.RDP_GET_WASM_BYTES),
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.SETTINGS_GET),
    update: (patch: Partial<AppSettings>) => ipcRenderer.invoke(IPC.SETTINGS_UPDATE, patch),
  },
  history: {
    get: () => ipcRenderer.invoke(IPC.HISTORY_GET),
    add: (entry: Omit<HistoryEntry, 'id' | 'timestamp'>) =>
      ipcRenderer.invoke(IPC.HISTORY_ADD, entry),
    togglePin: (id: string) => ipcRenderer.invoke(IPC.HISTORY_TOGGLE_PIN, id),
    deleteItem: (id: string) => ipcRenderer.invoke(IPC.HISTORY_DELETE, id),
    clear: (keepPinned?: boolean) => ipcRenderer.invoke(IPC.HISTORY_CLEAR, keepPinned),
    exportToFile: () => ipcRenderer.invoke(IPC.HISTORY_EXPORT),
  },
  logs: {
    get: () => ipcRenderer.invoke(IPC.LOGS_GET),
    clear: () => ipcRenderer.invoke(IPC.LOGS_CLEAR),
    exportToFile: () => ipcRenderer.invoke(IPC.LOGS_EXPORT),
    openFolder: () => ipcRenderer.invoke(IPC.LOGS_OPEN_FOLDER),
    onEntry: (cb: (entry: AppLogEntry) => void) => subscribe(IPC.LOGS_EVENT, cb),
  },
  ai: {
    getConfig: () => ipcRenderer.invoke(IPC.AI_GET_CONFIG),
    saveConfig: (update: AiConfigUpdate) => ipcRenderer.invoke(IPC.AI_SAVE_CONFIG, update),
    generate: (req: AiGenerateRequest) => ipcRenderer.invoke(IPC.AI_GENERATE, req),
    listOllamaModels: (baseUrl?: string) =>
      ipcRenderer.invoke(IPC.AI_LIST_OLLAMA_MODELS, baseUrl),
  },
};

contextBridge.exposeInMainWorld('omniterm', api);
