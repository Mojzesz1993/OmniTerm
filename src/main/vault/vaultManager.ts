import fs from 'fs';
import path from 'path';
import { clipboard, safeStorage } from 'electron';
import { v4 as uuidv4 } from 'uuid';
import {
  createEmptyVaultPayload,
  decryptVaultWithKey,
  decryptVaultWithPassword,
  DEFAULT_SCRYPT_PARAMS,
  encryptVaultWithKey,
  encryptVaultWithPassword,
  validateEnvelope,
  zeroBuffer,
  type EncryptedVaultEnvelope,
} from '../crypto/vaultCrypto';
import type {
  RdpConnection,
  SecretItem,
  SshConnection,
  SshTunnel,
  TrustedHostKey,
  VaultPayload,
  VaultStatus,
} from '../../shared/types';
import { SettingsStore } from '../settings/settingsStore';
import { loadSystemSshConfig } from './sshConfigParser';

export class VaultManager {
  private defaultVaultPath: string;
  private keychainBlobPath: string;
  private settingsStore: SettingsStore;

  private derivedKey: Buffer | null = null;
  private currentSalt: Buffer | null = null;
  private payload: VaultPayload | null = null;
  private autoLockTimer: NodeJS.Timeout | null = null;
  private clipboardTimer: NodeJS.Timeout | null = null;
  private lastCopiedSecret: string | null = null;
  private onLockedCallback?: (status: VaultStatus) => void;

  constructor(userDataDir: string, settingsStore: SettingsStore) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.defaultVaultPath = path.join(userDataDir, 'omniterm.vault');
    this.keychainBlobPath = path.join(userDataDir, 'vault.keychain.bin');
    this.settingsStore = settingsStore;
  }

  setOnLocked(cb: (status: VaultStatus) => void): void {
    this.onLockedCallback = cb;
  }

  getVaultPath(): string {
    const custom = this.settingsStore.getSettings().customVaultPath;
    return custom && custom.trim() ? custom.trim() : this.defaultVaultPath;
  }

  private isKeychainAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  private hasKeychainBlob(): boolean {
    return fs.existsSync(this.keychainBlobPath);
  }

  getStatus(): VaultStatus {
    const vaultPath = this.getVaultPath();
    const initialized = fs.existsSync(vaultPath);
    const settings = this.settingsStore.getSettings();
    return {
      initialized,
      unlocked: this.derivedKey !== null && this.payload !== null,
      vaultPath,
      keychainEnabled: settings.enableKeychainUnlock && this.hasKeychainBlob(),
      keychainAvailable: this.isKeychainAvailable(),
      autoLockMinutes: settings.autoLockMinutes,
      kdfAlgorithm: 'scrypt (N=131072, r=8, p=1) + AES-256-GCM',
    };
  }

  private resetAutoLockTimer(): void {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
      this.autoLockTimer = null;
    }
    if (!this.derivedKey) return;
    const mins = this.settingsStore.getSettings().autoLockMinutes;
    if (mins > 0) {
      this.autoLockTimer = setTimeout(() => {
        this.lock();
      }, mins * 60 * 1000);
    }
  }

  touchActivity(): void {
    if (this.derivedKey) {
      this.resetAutoLockTimer();
    }
  }

  private writeEnvelopeAtomic(filePath: string, envelope: EncryptedVaultEnvelope): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(envelope, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmp, filePath);
  }

  private readEnvelope(filePath: string): EncryptedVaultEnvelope {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return validateEnvelope(raw);
  }

  private saveKeychainBlob(key: Buffer): void {
    if (!this.isKeychainAvailable()) return;
    const encrypted = safeStorage.encryptString(key.toString('base64'));
    fs.writeFileSync(this.keychainBlobPath, encrypted, { mode: 0o600 });
  }

  private clearKeychainBlob(): void {
    if (fs.existsSync(this.keychainBlobPath)) {
      try {
        fs.unlinkSync(this.keychainBlobPath);
      } catch {
        // ignore
      }
    }
  }

  initialize(masterPassword: string, enableKeychain: boolean): VaultStatus {
    if (!masterPassword || masterPassword.length < 8) {
      throw new Error('Master password must be at least 8 characters long.');
    }
    const vaultPath = this.getVaultPath();
    if (fs.existsSync(vaultPath)) {
      throw new Error('Vault file already exists at this location.');
    }

    const empty = createEmptyVaultPayload();
    const { envelope, derivedKey, salt } = encryptVaultWithPassword(
      empty,
      masterPassword,
      DEFAULT_SCRYPT_PARAMS
    );

    this.writeEnvelopeAtomic(vaultPath, envelope);

    zeroBuffer(this.derivedKey);
    zeroBuffer(this.currentSalt);
    this.derivedKey = derivedKey;
    this.currentSalt = salt;
    this.payload = empty;

    if (enableKeychain && this.isKeychainAvailable()) {
      this.saveKeychainBlob(derivedKey);
      this.settingsStore.updateSettings({ enableKeychainUnlock: true });
    } else {
      this.clearKeychainBlob();
      this.settingsStore.updateSettings({ enableKeychainUnlock: false });
    }

    this.resetAutoLockTimer();
    return this.getStatus();
  }

  unlock(masterPassword: string, rememberKeychain?: boolean): VaultStatus {
    const vaultPath = this.getVaultPath();
    if (!fs.existsSync(vaultPath)) {
      throw new Error('Vault is not initialized yet.');
    }
    const envelope = this.readEnvelope(vaultPath);
    const { payload, derivedKey, salt } = decryptVaultWithPassword(envelope, masterPassword);

    zeroBuffer(this.derivedKey);
    zeroBuffer(this.currentSalt);
    this.derivedKey = derivedKey;
    this.currentSalt = salt;
    this.payload = payload;

    if (rememberKeychain !== undefined) {
      if (rememberKeychain && this.isKeychainAvailable()) {
        this.saveKeychainBlob(derivedKey);
        this.settingsStore.updateSettings({ enableKeychainUnlock: true });
      } else if (!rememberKeychain) {
        this.clearKeychainBlob();
        this.settingsStore.updateSettings({ enableKeychainUnlock: false });
      }
    }

    this.resetAutoLockTimer();
    return this.getStatus();
  }

  unlockWithKeychain(): VaultStatus {
    const vaultPath = this.getVaultPath();
    if (!fs.existsSync(vaultPath)) {
      throw new Error('Vault is not initialized.');
    }
    if (!this.isKeychainAvailable() || !this.hasKeychainBlob()) {
      throw new Error('OS Keychain unlock is not configured.');
    }

    const encryptedBlob = fs.readFileSync(this.keychainBlobPath);
    const keyBase64 = safeStorage.decryptString(encryptedBlob);
    const key = Buffer.from(keyBase64, 'base64');

    try {
      const envelope = this.readEnvelope(vaultPath);
      const payload = decryptVaultWithKey(envelope, key);
      const salt = Buffer.from(envelope.kdf.salt, 'base64');

      zeroBuffer(this.derivedKey);
      zeroBuffer(this.currentSalt);
      this.derivedKey = key;
      this.currentSalt = salt;
      this.payload = payload;
      this.resetAutoLockTimer();
      return this.getStatus();
    } catch (err) {
      zeroBuffer(key);
      throw err;
    }
  }

  lock(): VaultStatus {
    if (this.autoLockTimer) {
      clearTimeout(this.autoLockTimer);
      this.autoLockTimer = null;
    }
    zeroBuffer(this.derivedKey);
    zeroBuffer(this.currentSalt);
    this.derivedKey = null;
    this.currentSalt = null;
    this.payload = null;
    const status = this.getStatus();
    this.onLockedCallback?.(status);
    return status;
  }

  private ensureUnlocked(): { payload: VaultPayload; key: Buffer; salt: Buffer } {
    if (!this.payload || !this.derivedKey || !this.currentSalt) {
      throw new Error('Vault is locked.');
    }
    this.touchActivity();
    return {
      payload: this.payload,
      key: this.derivedKey,
      salt: this.currentSalt,
    };
  }

  private persistUnlocked(): void {
    const { payload, key, salt } = this.ensureUnlocked();
    const envelope = encryptVaultWithKey(payload, key, salt, DEFAULT_SCRYPT_PARAMS);
    this.writeEnvelopeAtomic(this.getVaultPath(), envelope);
  }

  getData(): VaultPayload {
    const { payload } = this.ensureUnlocked();
    return JSON.parse(JSON.stringify(payload)) as VaultPayload;
  }

  getSshConnection(id: string): SshConnection | undefined {
    const { payload } = this.ensureUnlocked();
    return payload.sshConnections.find((c) => c.id === id);
  }

  getRdpConnection(id: string): RdpConnection | undefined {
    const { payload } = this.ensureUnlocked();
    return payload.rdpConnections.find((c) => c.id === id);
  }

  getTunnel(id: string): SshTunnel | undefined {
    const { payload } = this.ensureUnlocked();
    return payload.tunnels.find((t) => t.id === id);
  }

  getTrustedHostKey(hostPort: string): TrustedHostKey | undefined {
    const { payload } = this.ensureUnlocked();
    return payload.trustedHostKeys.find((k) => k.hostPort === hostPort);
  }

  trustHostKey(entry: TrustedHostKey): void {
    const { payload } = this.ensureUnlocked();
    const idx = payload.trustedHostKeys.findIndex((k) => k.hostPort === entry.hostPort);
    if (idx >= 0) {
      payload.trustedHostKeys[idx] = entry;
    } else {
      payload.trustedHostKeys.push(entry);
    }
    this.persistUnlocked();
  }

  deleteHostKey(hostPort: string): VaultPayload {
    const { payload } = this.ensureUnlocked();
    payload.trustedHostKeys = payload.trustedHostKeys.filter((k) => k.hostPort !== hostPort);
    this.persistUnlocked();
    return this.getData();
  }

  saveSshConnection(
    input: Omit<SshConnection, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): VaultPayload {
    const { payload } = this.ensureUnlocked();
    const now = new Date().toISOString();
    const idx = input.id
      ? payload.sshConnections.findIndex((c) => c.id === input.id)
      : -1;

    if (idx >= 0) {
      payload.sshConnections[idx] = {
        ...payload.sshConnections[idx],
        ...input,
        id: payload.sshConnections[idx].id,
        updatedAt: now,
      };
    } else {
      payload.sshConnections.push({
        ...input,
        id: input.id || uuidv4(),
        createdAt: now,
        updatedAt: now,
      });
    }
    this.persistUnlocked();
    return this.getData();
  }

  deleteSshConnection(id: string): VaultPayload {
    const { payload } = this.ensureUnlocked();
    payload.sshConnections = payload.sshConnections.filter((c) => c.id !== id);
    payload.tunnels = payload.tunnels.filter((t) => t.sshConnectionId !== id);
    this.persistUnlocked();
    return this.getData();
  }

  saveRdpConnection(
    input: Omit<RdpConnection, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): VaultPayload {
    const { payload } = this.ensureUnlocked();
    const now = new Date().toISOString();
    const idx = input.id
      ? payload.rdpConnections.findIndex((c) => c.id === input.id)
      : -1;

    if (idx >= 0) {
      payload.rdpConnections[idx] = {
        ...payload.rdpConnections[idx],
        ...input,
        id: payload.rdpConnections[idx].id,
        updatedAt: now,
      };
    } else {
      payload.rdpConnections.push({
        ...input,
        id: input.id || uuidv4(),
        createdAt: now,
        updatedAt: now,
      });
    }
    this.persistUnlocked();
    return this.getData();
  }

  deleteRdpConnection(id: string): VaultPayload {
    const { payload } = this.ensureUnlocked();
    payload.rdpConnections = payload.rdpConnections.filter((c) => c.id !== id);
    this.persistUnlocked();
    return this.getData();
  }

  saveSecret(
    input: Omit<SecretItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): VaultPayload {
    const { payload } = this.ensureUnlocked();
    const now = new Date().toISOString();
    const idx = input.id ? payload.secrets.findIndex((s) => s.id === input.id) : -1;

    if (idx >= 0) {
      payload.secrets[idx] = {
        ...payload.secrets[idx],
        ...input,
        id: payload.secrets[idx].id,
        updatedAt: now,
      };
    } else {
      payload.secrets.push({
        ...input,
        id: input.id || uuidv4(),
        createdAt: now,
        updatedAt: now,
      });
    }
    this.persistUnlocked();
    return this.getData();
  }

  deleteSecret(id: string): VaultPayload {
    const { payload } = this.ensureUnlocked();
    payload.secrets = payload.secrets.filter((s) => s.id !== id);
    this.persistUnlocked();
    return this.getData();
  }

  saveTunnel(tunnel: SshTunnel): VaultPayload {
    const { payload } = this.ensureUnlocked();
    const id = tunnel.id || uuidv4();
    const idx = payload.tunnels.findIndex((t) => t.id === id);
    if (idx >= 0) {
      payload.tunnels[idx] = { ...tunnel, id };
    } else {
      payload.tunnels.push({ ...tunnel, id });
    }
    this.persistUnlocked();
    return this.getData();
  }

  deleteTunnel(id: string): VaultPayload {
    const { payload } = this.ensureUnlocked();
    payload.tunnels = payload.tunnels.filter((t) => t.id !== id);
    this.persistUnlocked();
    return this.getData();
  }

  importSshConfig(): { imported: number; payload: VaultPayload } {
    const { payload } = this.ensureUnlocked();
    const importedConns = loadSystemSshConfig(payload.sshConnections);
    if (importedConns.length > 0) {
      payload.sshConnections.push(...importedConns);
      this.persistUnlocked();
    }
    return { imported: importedConns.length, payload: this.getData() };
  }

  changeMasterPassword(currentPassword: string, newPassword: string): void {
    if (!newPassword || newPassword.length < 8) {
      throw new Error('New master password must be at least 8 characters long.');
    }
    const vaultPath = this.getVaultPath();
    const envelope = this.readEnvelope(vaultPath);
    // Verify current password against stored vault
    const verified = decryptVaultWithPassword(envelope, currentPassword);
    zeroBuffer(verified.derivedKey);
    zeroBuffer(verified.salt);

    const { payload } = this.ensureUnlocked();
    const reencrypted = encryptVaultWithPassword(
      payload,
      newPassword,
      DEFAULT_SCRYPT_PARAMS
    );

    this.writeEnvelopeAtomic(vaultPath, reencrypted.envelope);
    zeroBuffer(this.derivedKey);
    zeroBuffer(this.currentSalt);
    this.derivedKey = reencrypted.derivedKey;
    this.currentSalt = reencrypted.salt;

    if (this.settingsStore.getSettings().enableKeychainUnlock && this.isKeychainAvailable()) {
      this.saveKeychainBlob(this.derivedKey);
    }
  }

  setKeychainEnabled(enabled: boolean): VaultStatus {
    if (enabled) {
      const { key } = this.ensureUnlocked();
      if (!this.isKeychainAvailable()) {
        throw new Error('OS Keychain encryption is unavailable on this system.');
      }
      this.saveKeychainBlob(key);
      this.settingsStore.updateSettings({ enableKeychainUnlock: true });
    } else {
      this.clearKeychainBlob();
      this.settingsStore.updateSettings({ enableKeychainUnlock: false });
    }
    return this.getStatus();
  }

  exportBackupTo(destPath: string): void {
    const { payload, key, salt } = this.ensureUnlocked();
    const envelope = encryptVaultWithKey(payload, key, salt, DEFAULT_SCRYPT_PARAMS);
    this.writeEnvelopeAtomic(destPath, envelope);
  }

  importBackupFrom(srcPath: string, backupPassword: string): VaultPayload {
    const { payload: current } = this.ensureUnlocked();
    const envelope = this.readEnvelope(srcPath);
    const decrypted = decryptVaultWithPassword(envelope, backupPassword);
    zeroBuffer(decrypted.derivedKey);
    zeroBuffer(decrypted.salt);

    const mergeById = <T extends { id: string }>(base: T[], incoming: T[]): T[] => {
      const map = new Map<string, T>();
      base.forEach((item) => map.set(item.id, item));
      incoming.forEach((item) => map.set(item.id, item));
      return Array.from(map.values());
    };

    current.sshConnections = mergeById(
      current.sshConnections,
      decrypted.payload.sshConnections
    );
    current.rdpConnections = mergeById(
      current.rdpConnections,
      decrypted.payload.rdpConnections
    );
    current.secrets = mergeById(current.secrets, decrypted.payload.secrets);
    current.tunnels = mergeById(current.tunnels, decrypted.payload.tunnels);

    const keyMap = new Map<string, TrustedHostKey>();
    current.trustedHostKeys.forEach((k) => keyMap.set(k.hostPort, k));
    decrypted.payload.trustedHostKeys.forEach((k) => keyMap.set(k.hostPort, k));
    current.trustedHostKeys = Array.from(keyMap.values());

    this.persistUnlocked();
    return this.getData();
  }

  setCustomVaultPath(newPath: string): VaultStatus {
    const wasUnlocked = this.derivedKey !== null && this.payload !== null;
    if (wasUnlocked && !fs.existsSync(newPath)) {
      // Copy current encrypted vault to new path automatically
      const { payload, key, salt } = this.ensureUnlocked();
      const envelope = encryptVaultWithKey(payload, key, salt, DEFAULT_SCRYPT_PARAMS);
      this.writeEnvelopeAtomic(newPath, envelope);
    } else {
      // Switching to an existing vault file requires re-unlocking it
      this.lock();
      this.clearKeychainBlob();
      this.settingsStore.updateSettings({ enableKeychainUnlock: false });
    }
    this.settingsStore.updateSettings({ customVaultPath: newPath });
    return this.getStatus();
  }

  resetVaultPath(): VaultStatus {
    this.lock();
    this.clearKeychainBlob();
    this.settingsStore.updateSettings({
      customVaultPath: undefined,
      enableKeychainUnlock: false,
    });
    return this.getStatus();
  }

  copySecretWithAutoClear(value: string): { clearAfterSeconds: number } {
    clipboard.writeText(value);
    this.lastCopiedSecret = value;
    if (this.clipboardTimer) {
      clearTimeout(this.clipboardTimer);
      this.clipboardTimer = null;
    }
    const seconds = Math.max(5, this.settingsStore.getSettings().clipboardClearSeconds || 20);
    this.clipboardTimer = setTimeout(() => {
      if (clipboard.readText() === this.lastCopiedSecret) {
        clipboard.clear();
      }
      this.lastCopiedSecret = null;
      this.clipboardTimer = null;
    }, seconds * 1000);
    return { clearAfterSeconds: seconds };
  }
}
