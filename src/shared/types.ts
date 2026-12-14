export type Locale = 'pl' | 'en';

export type ShellKind =
  | 'pwsh'
  | 'powershell'
  | 'cmd'
  | 'wsl'
  | 'gitbash'
  | 'bash'
  | 'zsh'
  | 'fish'
  | 'sh'
  | 'custom';

export interface ShellProfile {
  id: string;
  name: string;
  kind: ShellKind;
  executable: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  color: string;
  isDetected?: boolean;
  isDefault?: boolean;
}

export type SshAuthMethod = 'password' | 'privateKey';

export interface SshConnection {
  id: string;
  name: string;
  group: string;
  tags: string[];
  color: string;
  host: string;
  port: number;
  username: string;
  authMethod: SshAuthMethod;
  password?: string;
  privateKey?: string;
  privateKeyPath?: string;
  passphrase?: string;
  jumpHostId?: string;
  startupCommand?: string;
  keepAliveIntervalSec?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RdpConnection {
  id: string;
  name: string;
  group: string;
  tags: string[];
  color: string;
  host: string;
  port: number;
  username: string;
  password?: string;
  domain?: string;
  width?: number;
  height?: number;
  enableCredssp?: boolean;
  jumpHostId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RdpLaunchTicket {
  proxyAddress: string;
  authToken: string;
  destination: string;
  username: string;
  password: string;
  domain: string;
  width: number;
  height: number;
  enableCredssp: boolean;
  title: string;
}

export type SecretCategory = 'password' | 'database' | 'api_token' | 'ssh_key' | 'note';

export interface SecretCustomField {
  key: string;
  value: string;
  secret: boolean;
}

export interface SecretItem {
  id: string;
  title: string;
  category: SecretCategory;
  group: string;
  tags: string[];
  hostOrUrl?: string;
  username?: string;
  password?: string;
  notes?: string;
  customFields: SecretCustomField[];
  createdAt: string;
  updatedAt: string;
}

export type TunnelDirection = 'local' | 'remote';

export interface SshTunnel {
  id: string;
  name: string;
  sshConnectionId: string;
  direction: TunnelDirection;
  bindHost: string;
  bindPort: number;
  targetHost: string;
  targetPort: number;
  autoStart?: boolean;
  notes?: string;
}

export interface TunnelRuntimeStatus {
  tunnelId: string;
  active: boolean;
  error?: string;
  activeConnections: number;
}

export interface TrustedHostKey {
  hostPort: string; // e.g. "192.168.1.10:22"
  algorithm: string;
  fingerprintSha256: string;
  trustedAt: string;
}

export interface VaultPayload {
  version: number;
  sshConnections: SshConnection[];
  rdpConnections: RdpConnection[];
  secrets: SecretItem[];
  tunnels: SshTunnel[];
  trustedHostKeys: TrustedHostKey[];
}

export interface VaultStatus {
  initialized: boolean;
  unlocked: boolean;
  vaultPath: string;
  keychainEnabled: boolean;
  keychainAvailable: boolean;
  autoLockMinutes: number;
  kdfAlgorithm?: string;
}

export interface SnippetItem {
  id: string;
  name: string;
  category: string;
  command: string; // Supports {{param}} or {{param:default}} placeholders
  description?: string;
  autoExecute: boolean;
}

export interface AliasItem {
  id: string;
  name: string;
  command: string;
  description?: string;
  shells: ('all' | 'posix' | 'powershell' | 'cmd')[];
}

export type HistorySource = 'manual' | 'ai' | 'snippet' | 'files';

export interface HistoryEntry {
  id: string;
  command: string;
  sessionTitle: string;
  sessionType: 'local' | 'ssh';
  source?: HistorySource;
  pinned?: boolean;
  timestamp: string;
}

export type AppLogLevel = 'info' | 'warn' | 'error' | 'debug';
export type AppLogCategory =
  | 'app'
  | 'terminal'
  | 'ssh'
  | 'sftp'
  | 'vault'
  | 'tunnel'
  | 'ai'
  | 'fs';

export interface AppLogEntry {
  id: string;
  timestamp: string;
  level: AppLogLevel;
  category: AppLogCategory;
  message: string;
  details?: string;
}

export type CursorStyle = 'block' | 'bar' | 'underline';

export interface AppSettings {
  themeId: string;
  locale: Locale;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  cursorStyle: CursorStyle;
  cursorBlink: boolean;
  scrollback: number;
  copyOnSelect: boolean;
  rightClickPaste: boolean;
  defaultProfileId?: string;
  customVaultPath?: string;
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  enableKeychainUnlock: boolean;
  sidebarVisible: boolean;
  sidebarWidth: number;
  customProfiles: ShellProfile[];
  snippets: SnippetItem[];
  aliases: AliasItem[];
}

export type SessionKind = 'local' | 'ssh' | 'rdp';

export interface CreateLocalSessionRequest {
  profileId?: string;
  executable?: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  cols: number;
  rows: number;
  shellKind?: ShellKind;
}

export interface CreateSshSessionRequest {
  connectionId: string;
  cols: number;
  rows: number;
}

export interface SessionOutputEvent {
  sessionId: string;
  data: string;
}

export interface SessionStatusEvent {
  sessionId: string;
  status: 'connecting' | 'connected' | 'closed' | 'error';
  message?: string;
  exitCode?: number;
}

export interface HostKeyPromptEvent {
  promptId: string;
  sessionId: string;
  hostPort: string;
  algorithm: string;
  fingerprintSha256: string;
  mismatch: boolean;
  previousFingerprint?: string;
}

export interface SftpEntry {
  name: string;
  fullPath: string;
  isDirectory: boolean;
  isSymlink: boolean;
  size: number;
  modifyTime: number;
  permissions: string;
}

export type FileEntry = SftpEntry;

export interface LocalDirListing {
  cwd: string;
  parent: string | null;
  roots: string[];
  entries: FileEntry[];
}

export type SplitDirection = 'horizontal' | 'vertical';

export interface PaneLeaf {
  type: 'leaf';
  paneId: string;
  sessionId: string;
  kind: SessionKind;
  title: string;
  color: string;
  profileId?: string;
  sshConnectionId?: string;
  rdpConnectionId?: string;
  status: 'connecting' | 'connected' | 'closed' | 'error';
  statusMessage?: string;
  loggingPath?: string;
  sftpOpen?: boolean;
}

export interface PaneSplit {
  type: 'split';
  id: string;
  direction: SplitDirection;
  ratio: number; // 0.15..0.85
  first: SplitNode;
  second: SplitNode;
}

export type SplitNode = PaneLeaf | PaneSplit;

export interface TerminalTab {
  id: string;
  title: string;
  color: string;
  root: SplitNode;
  activePaneId: string;
  broadcastMode: boolean;
}

export type AiProvider = 'gemini' | 'openai' | 'anthropic' | 'ollama' | 'custom';

export interface AiConfigPublic {
  provider: AiProvider;
  model: string;
  baseUrl: string;
  includeTerminalContext: boolean;
  hasApiKey: boolean;
}

export interface AiConfigUpdate {
  provider?: AiProvider;
  model?: string;
  baseUrl?: string;
  includeTerminalContext?: boolean;
  apiKey?: string; // Empty string clears key; undefined keeps existing
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  command?: string;
  isDangerous?: boolean;
  dangerReason?: string;
  timestamp: string;
}

export interface AiGenerateRequest {
  prompt: string;
  sessionId?: string;
  shellName?: string;
  sessionKind?: SessionKind;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AiGenerateResponse {
  explanation: string;
  command?: string;
  isDangerous: boolean;
  dangerReason?: string;
}
