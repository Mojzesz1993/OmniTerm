import fs from 'fs';
import path from 'path';
import { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } from 'electron';
import { IPC } from '../shared/ipc';
import type {
  AiConfigUpdate,
  AiGenerateRequest,
  AppSettings,
  CreateLocalSessionRequest,
  CreateSshSessionRequest,
  HistoryEntry,
  RdpConnection,
  SecretItem,
  SshConnection,
  SshTunnel,
} from '../shared/types';
import { SettingsStore } from './settings/settingsStore';
import { VaultManager } from './vault/vaultManager';
import { detectLocalShells } from './terminal/shellDetector';
import { PtyManager } from './terminal/ptyManager';
import { SshManager } from './terminal/sshManager';
import { SftpManager } from './sftp/sftpManager';
import { LocalFsManager } from './files/localFsManager';
import { TunnelManager } from './tunnels/tunnelManager';
import { RdpProxyManager } from './rdp/rdpProxyManager';
import { AiManager } from './ai/aiManager';
import { AppLogger } from './logging/appLogger';

let mainWindow: BrowserWindow | null = null;
let settingsStore: SettingsStore;
let vaultManager: VaultManager;
let ptyManager: PtyManager;
let sshManager: SshManager;
let sftpManager: SftpManager;
let localFsManager: LocalFsManager;
let tunnelManager: TunnelManager;
let rdpProxyManager: RdpProxyManager;
let aiManager: AiManager;
let appLogger: AppLogger;

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function resolveWindowIcon(): Electron.NativeImage | undefined {
  const candidates = [
    path.join(__dirname, '../../build/icon.png'),
    path.join(__dirname, '../../build/icon.ico'),
    path.join(process.resourcesPath || '', 'build/icon.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function createWindow(): void {
  const appIcon = resolveWindowIcon();
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 920,
    minHeight: 580,
    icon: appIcon,
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    backgroundColor: '#13151f',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  const distIndex = path.join(__dirname, '../../dist/index.html');

  if (!app.isPackaged && !fs.existsSync(distIndex)) {
    mainWindow.loadURL(devUrl);
  } else if (process.env.OMNITERM_DEV === '1') {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(distIndex);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  // Window controls
  ipcMain.handle(IPC.WINDOW_MINIMIZE, () => {
    mainWindow?.minimize();
  });
  ipcMain.handle(IPC.WINDOW_MAXIMIZE, () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle(IPC.WINDOW_CLOSE, () => {
    mainWindow?.close();
  });
  ipcMain.handle(IPC.WINDOW_IS_MAXIMIZED, () => {
    return mainWindow?.isMaximized() ?? false;
  });

  // Shells & terminals
  ipcMain.handle(IPC.SHELLS_DETECT, () => {
    const custom = settingsStore.getSettings().customProfiles;
    return detectLocalShells(custom);
  });

  ipcMain.handle(IPC.TERMINAL_CREATE_LOCAL, (_e, req: CreateLocalSessionRequest) => {
    const res = ptyManager.createSession(req);
    appLogger.info('terminal', `Uruchomiono lokalną powłokę: ${res.title}`, `sessionId=${res.sessionId.slice(0, 8)}`);
    return res;
  });

  ipcMain.handle(IPC.TERMINAL_CREATE_SSH, async (_e, req: CreateSshSessionRequest) => {
    const res = await sshManager.createSession(req);
    appLogger.info('ssh', `Rozpoczęto sesję SSH: ${res.title}`, `sessionId=${res.sessionId.slice(0, 8)}`);
    return res;
  });

  ipcMain.on(IPC.TERMINAL_WRITE, (_e, { sessionId, data }: { sessionId: string; data: string }) => {
    if (ptyManager.hasSession(sessionId)) {
      ptyManager.write(sessionId, data);
    } else if (sshManager.hasSession(sessionId)) {
      sshManager.write(sessionId, data);
    }
  });

  ipcMain.on(
    IPC.TERMINAL_RESIZE,
    (_e, { sessionId, cols, rows }: { sessionId: string; cols: number; rows: number }) => {
      if (ptyManager.hasSession(sessionId)) {
        ptyManager.resize(sessionId, cols, rows);
      } else if (sshManager.hasSession(sessionId)) {
        sshManager.resize(sessionId, cols, rows);
      }
    }
  );

  ipcMain.handle(IPC.TERMINAL_KILL, (_e, sessionId: string) => {
    sftpManager.clearSession(sessionId);
    aiManager.clearTerminalContext(sessionId);
    if (ptyManager.hasSession(sessionId)) {
      ptyManager.kill(sessionId);
    }
    if (sshManager.hasSession(sessionId)) {
      sshManager.kill(sessionId);
    }
  });

  ipcMain.handle(IPC.TERMINAL_START_LOG, async (_e, sessionId: string) => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'OmniTerm — Save Session Log',
      defaultPath: `omniterm-session-${new Date().toISOString().replace(/[:.]/g, '-')}.log`,
      filters: [
        { name: 'Log Files', extensions: ['log', 'txt'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }
    if (ptyManager.hasSession(sessionId)) {
      ptyManager.startLogging(sessionId, res.filePath);
    } else if (sshManager.hasSession(sessionId)) {
      sshManager.startLogging(sessionId, res.filePath);
    }
    return { path: res.filePath };
  });

  ipcMain.handle(IPC.TERMINAL_STOP_LOG, (_e, sessionId: string) => {
    ptyManager.stopLogging(sessionId);
    sshManager.stopLogging(sessionId);
  });

  ipcMain.handle(
    IPC.TERMINAL_HOST_KEY_RESPONSE,
    (_e, { promptId, accept }: { promptId: string; accept: boolean }) => {
      sshManager.respondHostKey(promptId, accept);
    }
  );

  // Vault
  ipcMain.handle(IPC.VAULT_STATUS, () => vaultManager.getStatus());

  ipcMain.handle(
    IPC.VAULT_INITIALIZE,
    (_e, { masterPassword, enableKeychain }: { masterPassword: string; enableKeychain: boolean }) => {
      const st = vaultManager.initialize(masterPassword, enableKeychain);
      appLogger.info('vault', 'Utworzono i zaszyfrowano nowy sejf (AES-256-GCM)');
      return st;
    }
  );

  ipcMain.handle(
    IPC.VAULT_UNLOCK,
    (_e, { masterPassword, rememberKeychain }: { masterPassword: string; rememberKeychain?: boolean }) => {
      try {
        const st = vaultManager.unlock(masterPassword, rememberKeychain);
        appLogger.info('vault', 'Odblokowano sejf hasłem głównym');
        return st;
      } catch (err) {
        appLogger.warn('vault', 'Nieudana próba odblokowania sejfu');
        throw err;
      }
    }
  );

  ipcMain.handle(IPC.VAULT_UNLOCK_KEYCHAIN, () => {
    const st = vaultManager.unlockWithKeychain();
    appLogger.info('vault', 'Odblokowano sejf przez pęk kluczy systemu');
    return st;
  });

  ipcMain.handle(IPC.VAULT_LOCK, () => {
    const st = vaultManager.lock();
    appLogger.info('vault', 'Zablokowano sejf i wyzerowano klucz w pamięci');
    return st;
  });

  ipcMain.handle(IPC.VAULT_GET_DATA, () => vaultManager.getData());

  ipcMain.handle(
    IPC.VAULT_SAVE_SSH,
    (_e, conn: Omit<SshConnection, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      return vaultManager.saveSshConnection(conn);
    }
  );

  ipcMain.handle(IPC.VAULT_DELETE_SSH, (_e, id: string) => {
    return vaultManager.deleteSshConnection(id);
  });

  ipcMain.handle(
    IPC.VAULT_SAVE_RDP,
    (_e, conn: Omit<RdpConnection, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      return vaultManager.saveRdpConnection(conn);
    }
  );

  ipcMain.handle(IPC.VAULT_DELETE_RDP, (_e, id: string) => {
    return vaultManager.deleteRdpConnection(id);
  });

  ipcMain.handle(
    IPC.VAULT_SAVE_SECRET,
    (_e, item: Omit<SecretItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      return vaultManager.saveSecret(item);
    }
  );

  ipcMain.handle(IPC.VAULT_DELETE_SECRET, (_e, id: string) => {
    return vaultManager.deleteSecret(id);
  });

  ipcMain.handle(IPC.VAULT_SAVE_TUNNEL, (_e, tunnel: SshTunnel) => {
    return vaultManager.saveTunnel(tunnel);
  });

  ipcMain.handle(IPC.VAULT_DELETE_TUNNEL, (_e, id: string) => {
    tunnelManager.stop(id);
    return vaultManager.deleteTunnel(id);
  });

  ipcMain.handle(IPC.VAULT_DELETE_HOST_KEY, (_e, hostPort: string) => {
    return vaultManager.deleteHostKey(hostPort);
  });

  ipcMain.handle(IPC.VAULT_IMPORT_SSH_CONFIG, () => {
    return vaultManager.importSshConfig();
  });

  ipcMain.handle(
    IPC.VAULT_CHANGE_MASTER_PASSWORD,
    (_e, { currentPassword, newPassword }: { currentPassword: string; newPassword: string }) => {
      vaultManager.changeMasterPassword(currentPassword, newPassword);
    }
  );

  ipcMain.handle(IPC.VAULT_SET_KEYCHAIN_ENABLED, (_e, enabled: boolean) => {
    return vaultManager.setKeychainEnabled(enabled);
  });

  ipcMain.handle(IPC.VAULT_EXPORT_BACKUP, async () => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'OmniTerm — Export Encrypted Vault',
      defaultPath: `omniterm-backup-${new Date().toISOString().slice(0, 10)}.vault`,
      filters: [{ name: 'OmniTerm Encrypted Vault', extensions: ['vault'] }],
    });
    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }
    vaultManager.exportBackupTo(res.filePath);
    return { path: res.filePath };
  });

  ipcMain.handle(IPC.VAULT_IMPORT_BACKUP, async (_e, backupPassword: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'OmniTerm — Import Encrypted Vault',
      properties: ['openFile'],
      filters: [{ name: 'OmniTerm Encrypted Vault', extensions: ['vault'] }],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true };
    }
    const payload = vaultManager.importBackupFrom(res.filePaths[0], backupPassword);
    return { payload };
  });

  ipcMain.handle(IPC.VAULT_SELECT_CUSTOM_PATH, async () => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'OmniTerm — Select Vault File Location (e.g. OneDrive / Syncthing)',
      defaultPath: 'omniterm.vault',
      filters: [{ name: 'OmniTerm Encrypted Vault', extensions: ['vault'] }],
    });
    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }
    const status = vaultManager.setCustomVaultPath(res.filePath);
    return { status };
  });

  ipcMain.handle(IPC.VAULT_RESET_PATH, () => {
    return vaultManager.resetVaultPath();
  });

  ipcMain.handle(IPC.VAULT_COPY_SECRET, (_e, value: string) => {
    return vaultManager.copySecretWithAutoClear(value);
  });

  ipcMain.handle(IPC.VAULT_READ_KEY_FILE, async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select SSH Private Key',
      properties: ['openFile', 'showHiddenFiles'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true };
    }
    const filePath = res.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf8');
    return { content, path: filePath };
  });

  // SFTP
  ipcMain.handle(
    IPC.SFTP_LIST,
    (_e, { sessionId, remotePath }: { sessionId: string; remotePath: string }) => {
      return sftpManager.list(sessionId, remotePath);
    }
  );
  ipcMain.handle(
    IPC.SFTP_MKDIR,
    (_e, { sessionId, remotePath }: { sessionId: string; remotePath: string }) => {
      return sftpManager.mkdir(sessionId, remotePath);
    }
  );
  ipcMain.handle(
    IPC.SFTP_DELETE,
    (
      _e,
      {
        sessionId,
        remotePath,
        isDirectory,
      }: { sessionId: string; remotePath: string; isDirectory: boolean }
    ) => {
      return sftpManager.delete(sessionId, remotePath, isDirectory);
    }
  );
  ipcMain.handle(
    IPC.SFTP_RENAME,
    (
      _e,
      {
        sessionId,
        oldPath,
        newPath,
      }: { sessionId: string; oldPath: string; newPath: string }
    ) => {
      return sftpManager.rename(sessionId, oldPath, newPath);
    }
  );
  ipcMain.handle(
    IPC.SFTP_UPLOAD,
    async (_e, { sessionId, remoteDir }: { sessionId: string; remoteDir: string }) => {
      const res = await dialog.showOpenDialog(mainWindow!, {
        title: 'SFTP Upload Files',
        properties: ['openFile', 'multiSelections'],
      });
      if (res.canceled || res.filePaths.length === 0) {
        return { canceled: true };
      }
      const uploaded: string[] = [];
      for (const localFile of res.filePaths) {
        const dest = await sftpManager.uploadFile(sessionId, localFile, remoteDir);
        uploaded.push(dest);
      }
      return { uploaded };
    }
  );
  ipcMain.handle(
    IPC.SFTP_DOWNLOAD,
    async (
      _e,
      {
        sessionId,
        remotePath,
        fileName,
      }: { sessionId: string; remotePath: string; fileName: string }
    ) => {
      const res = await dialog.showSaveDialog(mainWindow!, {
        title: 'SFTP Download File',
        defaultPath: fileName,
      });
      if (res.canceled || !res.filePath) {
        return { canceled: true };
      }
      await sftpManager.downloadFile(sessionId, remotePath, res.filePath);
      return { savedTo: res.filePath };
    }
  );
  ipcMain.handle(
    IPC.SFTP_READ_PREVIEW,
    (_e, { sessionId, remotePath }: { sessionId: string; remotePath: string }) => {
      return sftpManager.readPreview(sessionId, remotePath);
    }
  );

  // Local Filesystem
  ipcMain.handle(IPC.FS_HOME, () => localFsManager.getHomeDir());
  ipcMain.handle(IPC.FS_LIST, (_e, dirPath: string) => localFsManager.list(dirPath));
  ipcMain.handle(IPC.FS_MKDIR, (_e, targetPath: string) => localFsManager.mkdir(targetPath));
  ipcMain.handle(IPC.FS_CREATE_FILE, (_e, targetPath: string) =>
    localFsManager.createFile(targetPath)
  );
  ipcMain.handle(
    IPC.FS_DELETE,
    (_e, { targetPath, isDirectory }: { targetPath: string; isDirectory: boolean }) =>
      localFsManager.delete(targetPath, isDirectory)
  );
  ipcMain.handle(
    IPC.FS_RENAME,
    (_e, { oldPath, newPath }: { oldPath: string; newPath: string }) =>
      localFsManager.rename(oldPath, newPath)
  );
  ipcMain.handle(IPC.FS_READ_PREVIEW, (_e, targetPath: string) =>
    localFsManager.readPreview(targetPath)
  );
  ipcMain.handle(IPC.FS_OPEN_EXTERNAL, (_e, targetPath: string) =>
    localFsManager.openExternal(targetPath)
  );
  ipcMain.handle(IPC.FS_OPEN_URL, (_e, url: string) => localFsManager.openUrl(url));
  ipcMain.handle(
    IPC.FS_OPEN_TERMINAL_PATH,
    (_e, { rawPath, cwdHint }: { rawPath: string; cwdHint?: string }) =>
      localFsManager.openTerminalPath(rawPath, cwdHint)
  );
  ipcMain.handle(IPC.FS_REVEAL, (_e, targetPath: string) =>
    localFsManager.revealInExplorer(targetPath)
  );

  // Tunnels
  ipcMain.handle(IPC.TUNNEL_START, (_e, tunnelId: string) => tunnelManager.start(tunnelId));
  ipcMain.handle(IPC.TUNNEL_STOP, (_e, tunnelId: string) => tunnelManager.stop(tunnelId));
  ipcMain.handle(IPC.TUNNEL_LIST_STATUS, () => tunnelManager.listStatuses());

  // Embedded RDP
  ipcMain.handle(IPC.RDP_CREATE_TICKET, (_e, connectionId: string) =>
    rdpProxyManager.createSessionTicket(connectionId)
  );
  ipcMain.handle(IPC.RDP_GET_WASM_BYTES, () => rdpProxyManager.getWasmBytes());

  // Settings & History
  ipcMain.handle(IPC.SETTINGS_GET, () => settingsStore.getSettings());
  ipcMain.handle(IPC.SETTINGS_UPDATE, (_e, patch: Partial<AppSettings>) => {
    const updated = settingsStore.updateSettings(patch);
    vaultManager.touchActivity();
    return updated;
  });

  ipcMain.handle(IPC.HISTORY_GET, () => settingsStore.getHistory());
  ipcMain.handle(
    IPC.HISTORY_ADD,
    (_e, entry: Omit<HistoryEntry, 'id' | 'timestamp'>) => {
      const updated = settingsStore.addHistory(entry);
      appLogger.info(
        'terminal',
        `Polecenie [${entry.sessionTitle}]: ${entry.command.slice(0, 120)}`,
        `source=${entry.source ?? 'manual'}`
      );
      return updated;
    }
  );
  ipcMain.handle(IPC.HISTORY_TOGGLE_PIN, (_e, id: string) =>
    settingsStore.togglePinHistory(id)
  );
  ipcMain.handle(IPC.HISTORY_DELETE, (_e, id: string) =>
    settingsStore.deleteHistoryItem(id)
  );
  ipcMain.handle(IPC.HISTORY_CLEAR, (_e, keepPinned?: boolean) => {
    const res = settingsStore.clearHistory(keepPinned ?? true);
    appLogger.info('app', 'Wyczyszczono historię poleceń');
    return res;
  });
  ipcMain.handle(IPC.HISTORY_EXPORT, async () => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'OmniTerm — Export Command History',
      defaultPath: `omniterm-history-${new Date().toISOString().slice(0, 10)}.txt`,
      filters: [
        { name: 'Text Log', extensions: ['txt'] },
        { name: 'JSON', extensions: ['json'] },
      ],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    settingsStore.exportHistoryToFile(res.filePath);
    appLogger.info('app', `Wyeksportowano historię poleceń`, res.filePath);
    return { path: res.filePath };
  });

  // Application Logs
  ipcMain.handle(IPC.LOGS_GET, () => ({
    logFilePath: appLogger.getLogFilePath(),
    entries: appLogger.getEntries(),
  }));
  ipcMain.handle(IPC.LOGS_CLEAR, () => {
    appLogger.clear();
    appLogger.info('app', 'Wyczyszczono logi aplikacji');
  });
  ipcMain.handle(IPC.LOGS_EXPORT, async () => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: 'OmniTerm — Export Application Logs',
      defaultPath: `omniterm-logs-${new Date().toISOString().slice(0, 10)}.log`,
      filters: [
        { name: 'Log File', extensions: ['log', 'txt'] },
        { name: 'JSON', extensions: ['json'] },
      ],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    appLogger.exportToFile(res.filePath);
    return { path: res.filePath };
  });
  ipcMain.handle(IPC.LOGS_OPEN_FOLDER, () => {
    shell.openPath(appLogger.getLogsDir());
  });

  // AI Assistant
  ipcMain.handle(IPC.AI_GET_CONFIG, () => aiManager.getPublicConfig());
  ipcMain.handle(IPC.AI_SAVE_CONFIG, (_e, update: AiConfigUpdate) => {
    const cfg = aiManager.saveConfig(update);
    appLogger.info('ai', `Zapisano konfigurację AI (${cfg.provider} / ${cfg.model})`);
    return cfg;
  });
  ipcMain.handle(IPC.AI_GENERATE, async (_e, req: AiGenerateRequest) => {
    const cfg = aiManager.getPublicConfig();
    try {
      const res = await aiManager.generate(req);
      appLogger.info(
        'ai',
        `AI (${cfg.provider}/${cfg.model}) wygenerowało odpowiedź`,
        res.command ? `cmd: ${res.command.slice(0, 100)}` : 'wyjaśnienie'
      );
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appLogger.error('ai', `Błąd AI (${cfg.provider}/${cfg.model})`, msg);
      throw err;
    }
  });
  ipcMain.handle(IPC.AI_LIST_OLLAMA_MODELS, (_e, baseUrl?: string) =>
    aiManager.listOllamaModels(baseUrl)
  );
}

app.whenReady().then(() => {
  const userDataDir = app.getPath('userData');
  appLogger = new AppLogger(userDataDir);
  appLogger.setOnEntry((entry) => sendToRenderer(IPC.LOGS_EVENT, entry));
  appLogger.info('app', `Uruchomiono OmniTerm (${process.platform}, Electron ${process.versions.electron})`);

  settingsStore = new SettingsStore(userDataDir);
  vaultManager = new VaultManager(userDataDir, settingsStore);
  vaultManager.setOnLocked((status) => sendToRenderer(IPC.VAULT_LOCKED_EVENT, status));

  aiManager = new AiManager(userDataDir, settingsStore);

  ptyManager = new PtyManager(
    userDataDir,
    settingsStore,
    (sessionId, data) => {
      aiManager.appendTerminalOutput(sessionId, data);
      sendToRenderer(IPC.TERMINAL_OUTPUT, { sessionId, data });
    },
    (sessionId, status, message, exitCode) => {
      if (status === 'closed') {
        appLogger.info('terminal', `Zakończono sesję lokalną (kod: ${exitCode ?? 0})`, `sessionId=${sessionId.slice(0, 8)}`);
      } else if (status === 'error') {
        appLogger.error('terminal', 'Błąd sesji lokalnej', message);
      }
      sendToRenderer(IPC.TERMINAL_STATUS, { sessionId, status, message, exitCode });
    }
  );

  sshManager = new SshManager(
    vaultManager,
    (sessionId, data) => {
      aiManager.appendTerminalOutput(sessionId, data);
      sendToRenderer(IPC.TERMINAL_OUTPUT, { sessionId, data });
    },
    (sessionId, status, message) => {
      if (status === 'connected') {
        appLogger.info('ssh', 'Połączono z serwerem SSH', `sessionId=${sessionId.slice(0, 8)}`);
      } else if (status === 'closed') {
        appLogger.info('ssh', 'Zamknięto sesję SSH', `sessionId=${sessionId.slice(0, 8)}`);
      } else if (status === 'error') {
        appLogger.error('ssh', 'Błąd połączenia SSH', message);
      }
      sendToRenderer(IPC.TERMINAL_STATUS, { sessionId, status, message });
    },
    (ev) => {
      appLogger.warn('ssh', `Weryfikacja klucza hosta: ${ev.hostPort}`, ev.fingerprintSha256);
      sendToRenderer(IPC.TERMINAL_HOST_KEY_PROMPT, ev);
    }
  );

  sftpManager = new SftpManager(sshManager);
  localFsManager = new LocalFsManager();
  tunnelManager = new TunnelManager(vaultManager, sshManager, (status) =>
    sendToRenderer(IPC.TUNNEL_STATUS_EVENT, status)
  );
  rdpProxyManager = new RdpProxyManager(vaultManager, sshManager, appLogger);

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  rdpProxyManager?.shutdown();
  tunnelManager?.stopAll();
  ptyManager?.killAll();
  sshManager?.killAll();
  vaultManager?.lock();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
