import type {
  AiConfigPublic,
  AiConfigUpdate,
  AiGenerateRequest,
  AiGenerateResponse,
  AppLogEntry,
  AppSettings,
  CreateLocalSessionRequest,
  CreateSshSessionRequest,
  HistoryEntry,
  HostKeyPromptEvent,
  LocalDirListing,
  RdpConnection,
  RdpLaunchTicket,
  SecretItem,
  SessionOutputEvent,
  SessionStatusEvent,
  SftpEntry,
  ShellProfile,
  SshConnection,
  SshTunnel,
  TunnelRuntimeStatus,
  VaultPayload,
  VaultStatus,
} from './types';

export const IPC = {
  // Window controls
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE: 'window:maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:isMaximized',

  // Shells & local PTY
  SHELLS_DETECT: 'shells:detect',
  TERMINAL_CREATE_LOCAL: 'terminal:createLocal',
  TERMINAL_CREATE_SSH: 'terminal:createSsh',
  TERMINAL_WRITE: 'terminal:write',
  TERMINAL_RESIZE: 'terminal:resize',
  TERMINAL_KILL: 'terminal:kill',
  TERMINAL_START_LOG: 'terminal:startLog',
  TERMINAL_STOP_LOG: 'terminal:stopLog',
  TERMINAL_OUTPUT: 'terminal:output',
  TERMINAL_STATUS: 'terminal:status',
  TERMINAL_HOST_KEY_PROMPT: 'terminal:hostKeyPrompt',
  TERMINAL_HOST_KEY_RESPONSE: 'terminal:hostKeyResponse',

  // Vault & Encryption
  VAULT_STATUS: 'vault:status',
  VAULT_INITIALIZE: 'vault:initialize',
  VAULT_UNLOCK: 'vault:unlock',
  VAULT_UNLOCK_KEYCHAIN: 'vault:unlockKeychain',
  VAULT_LOCK: 'vault:lock',
  VAULT_GET_DATA: 'vault:getData',
  VAULT_SAVE_SSH: 'vault:saveSsh',
  VAULT_DELETE_SSH: 'vault:deleteSsh',
  VAULT_SAVE_RDP: 'vault:saveRdp',
  VAULT_DELETE_RDP: 'vault:deleteRdp',
  VAULT_SAVE_SECRET: 'vault:saveSecret',
  VAULT_DELETE_SECRET: 'vault:deleteSecret',
  VAULT_SAVE_TUNNEL: 'vault:saveTunnel',
  VAULT_DELETE_TUNNEL: 'vault:deleteTunnel',
  VAULT_DELETE_HOST_KEY: 'vault:deleteHostKey',
  VAULT_IMPORT_SSH_CONFIG: 'vault:importSshConfig',
  VAULT_CHANGE_MASTER_PASSWORD: 'vault:changeMasterPassword',
  VAULT_SET_KEYCHAIN_ENABLED: 'vault:setKeychainEnabled',
  VAULT_EXPORT_BACKUP: 'vault:exportBackup',
  VAULT_IMPORT_BACKUP: 'vault:importBackup',
  VAULT_SELECT_CUSTOM_PATH: 'vault:selectCustomPath',
  VAULT_RESET_PATH: 'vault:resetPath',
  VAULT_LOCKED_EVENT: 'vault:lockedEvent',
  VAULT_COPY_SECRET: 'vault:copySecret',
  VAULT_READ_KEY_FILE: 'vault:readKeyFile',

  // SFTP
  SFTP_LIST: 'sftp:list',
  SFTP_MKDIR: 'sftp:mkdir',
  SFTP_DELETE: 'sftp:delete',
  SFTP_RENAME: 'sftp:rename',
  SFTP_UPLOAD: 'sftp:upload',
  SFTP_DOWNLOAD: 'sftp:download',
  SFTP_READ_PREVIEW: 'sftp:readPreview',

  // Local Filesystem
  FS_LIST: 'fs:list',
  FS_HOME: 'fs:home',
  FS_MKDIR: 'fs:mkdir',
  FS_CREATE_FILE: 'fs:createFile',
  FS_DELETE: 'fs:delete',
  FS_RENAME: 'fs:rename',
  FS_READ_PREVIEW: 'fs:readPreview',
  FS_OPEN_EXTERNAL: 'fs:openExternal',
  FS_OPEN_URL: 'fs:openUrl',
  FS_OPEN_TERMINAL_PATH: 'fs:openTerminalPath',
  FS_REVEAL: 'fs:reveal',

  // SSH Tunnels
  TUNNEL_START: 'tunnel:start',
  TUNNEL_STOP: 'tunnel:stop',
  TUNNEL_LIST_STATUS: 'tunnel:listStatus',
  TUNNEL_STATUS_EVENT: 'tunnel:statusEvent',

  // Embedded RDP
  RDP_CREATE_TICKET: 'rdp:createTicket',
  RDP_GET_WASM_BYTES: 'rdp:getWasmBytes',

  // Settings & History
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  HISTORY_GET: 'history:get',
  HISTORY_ADD: 'history:add',
  HISTORY_TOGGLE_PIN: 'history:togglePin',
  HISTORY_DELETE: 'history:delete',
  HISTORY_CLEAR: 'history:clear',
  HISTORY_EXPORT: 'history:export',

  // Application Logs
  LOGS_GET: 'logs:get',
  LOGS_CLEAR: 'logs:clear',
  LOGS_EXPORT: 'logs:export',
  LOGS_OPEN_FOLDER: 'logs:openFolder',
  LOGS_EVENT: 'logs:event',

  // AI Assistant
  AI_GET_CONFIG: 'ai:getConfig',
  AI_SAVE_CONFIG: 'ai:saveConfig',
  AI_GENERATE: 'ai:generate',
  AI_LIST_OLLAMA_MODELS: 'ai:listOllamaModels',
} as const;

export interface OmniTermAPI {
  platform: NodeJS.Platform;
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
  };
  shells: {
    detect: () => Promise<ShellProfile[]>;
  };
  terminal: {
    createLocal: (req: CreateLocalSessionRequest) => Promise<{ sessionId: string; title: string }>;
    createSsh: (req: CreateSshSessionRequest) => Promise<{ sessionId: string; title: string }>;
    write: (sessionId: string, data: string) => void;
    resize: (sessionId: string, cols: number, rows: number) => void;
    kill: (sessionId: string) => Promise<void>;
    startLog: (sessionId: string) => Promise<{ path?: string; canceled?: boolean }>;
    stopLog: (sessionId: string) => Promise<void>;
    respondHostKey: (promptId: string, accept: boolean) => Promise<void>;
    onOutput: (cb: (ev: SessionOutputEvent) => void) => () => void;
    onStatus: (cb: (ev: SessionStatusEvent) => void) => () => void;
    onHostKeyPrompt: (cb: (ev: HostKeyPromptEvent) => void) => () => void;
  };
  vault: {
    status: () => Promise<VaultStatus>;
    initialize: (masterPassword: string, enableKeychain: boolean) => Promise<VaultStatus>;
    unlock: (masterPassword: string, rememberKeychain?: boolean) => Promise<VaultStatus>;
    unlockKeychain: () => Promise<VaultStatus>;
    lock: () => Promise<VaultStatus>;
    getData: () => Promise<VaultPayload>;
    saveSsh: (conn: Omit<SshConnection, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<VaultPayload>;
    deleteSsh: (id: string) => Promise<VaultPayload>;
    saveRdp: (conn: Omit<RdpConnection, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<VaultPayload>;
    deleteRdp: (id: string) => Promise<VaultPayload>;
    saveSecret: (item: Omit<SecretItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<VaultPayload>;
    deleteSecret: (id: string) => Promise<VaultPayload>;
    saveTunnel: (tunnel: SshTunnel) => Promise<VaultPayload>;
    deleteTunnel: (id: string) => Promise<VaultPayload>;
    deleteHostKey: (hostPort: string) => Promise<VaultPayload>;
    importSshConfig: () => Promise<{ imported: number; payload: VaultPayload }>;
    changeMasterPassword: (currentPassword: string, newPassword: string) => Promise<void>;
    setKeychainEnabled: (enabled: boolean) => Promise<VaultStatus>;
    exportBackup: () => Promise<{ canceled?: boolean; path?: string }>;
    importBackup: (backupPassword: string) => Promise<{ canceled?: boolean; payload?: VaultPayload }>;
    selectCustomPath: () => Promise<{ canceled?: boolean; status?: VaultStatus }>;
    resetPath: () => Promise<VaultStatus>;
    copySecret: (value: string) => Promise<{ clearAfterSeconds: number }>;
    readKeyFile: () => Promise<{ canceled?: boolean; content?: string; path?: string }>;
    onLocked: (cb: (status: VaultStatus) => void) => () => void;
  };
  sftp: {
    list: (sessionId: string, remotePath: string) => Promise<{ cwd: string; entries: SftpEntry[] }>;
    mkdir: (sessionId: string, remotePath: string) => Promise<void>;
    delete: (sessionId: string, remotePath: string, isDirectory: boolean) => Promise<void>;
    rename: (sessionId: string, oldPath: string, newPath: string) => Promise<void>;
    upload: (sessionId: string, remoteDir: string) => Promise<{ canceled?: boolean; uploaded?: string[] }>;
    download: (sessionId: string, remotePath: string, fileName: string) => Promise<{ canceled?: boolean; savedTo?: string }>;
    readPreview: (sessionId: string, remotePath: string) => Promise<{ content: string; truncated: boolean }>;
  };
  fs: {
    home: () => Promise<string>;
    list: (dirPath: string) => Promise<LocalDirListing>;
    mkdir: (targetPath: string) => Promise<void>;
    createFile: (targetPath: string) => Promise<void>;
    delete: (targetPath: string, isDirectory: boolean) => Promise<void>;
    rename: (oldPath: string, newPath: string) => Promise<void>;
    readPreview: (targetPath: string) => Promise<{ content: string; truncated: boolean; error?: string }>;
    openExternal: (targetPath: string) => Promise<{ error?: string }>;
    openUrl: (url: string) => Promise<{ error?: string }>;
    openTerminalPath: (rawPath: string, cwdHint?: string) => Promise<{ opened?: string; error?: string }>;
    reveal: (targetPath: string) => Promise<void>;
  };
  tunnels: {
    start: (tunnelId: string) => Promise<TunnelRuntimeStatus>;
    stop: (tunnelId: string) => Promise<TunnelRuntimeStatus>;
    listStatus: () => Promise<TunnelRuntimeStatus[]>;
    onStatus: (cb: (status: TunnelRuntimeStatus) => void) => () => void;
  };
  rdp: {
    createTicket: (connectionId: string) => Promise<RdpLaunchTicket>;
    getWasmBytes: () => Promise<Uint8Array>;
  };
  settings: {
    get: () => Promise<AppSettings>;
    update: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  };
  history: {
    get: () => Promise<HistoryEntry[]>;
    add: (entry: Omit<HistoryEntry, 'id' | 'timestamp'>) => Promise<HistoryEntry[]>;
    togglePin: (id: string) => Promise<HistoryEntry[]>;
    deleteItem: (id: string) => Promise<HistoryEntry[]>;
    clear: (keepPinned?: boolean) => Promise<HistoryEntry[]>;
    exportToFile: () => Promise<{ canceled?: boolean; path?: string }>;
  };
  logs: {
    get: () => Promise<{ logFilePath: string; entries: AppLogEntry[] }>;
    clear: () => Promise<void>;
    exportToFile: () => Promise<{ canceled?: boolean; path?: string }>;
    openFolder: () => Promise<void>;
    onEntry: (cb: (entry: AppLogEntry) => void) => () => void;
  };
  ai: {
    getConfig: () => Promise<AiConfigPublic>;
    saveConfig: (update: AiConfigUpdate) => Promise<AiConfigPublic>;
    generate: (req: AiGenerateRequest) => Promise<AiGenerateResponse>;
    listOllamaModels: (baseUrl?: string) => Promise<string[]>;
  };
}

declare global {
  interface Window {
    omniterm: OmniTermAPI;
  }
}
