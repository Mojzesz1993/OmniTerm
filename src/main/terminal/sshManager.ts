import fs from 'fs';
import { Client, type ClientChannel, type ConnectConfig } from 'ssh2';
import { v4 as uuidv4 } from 'uuid';
import type {
  CreateSshSessionRequest,
  HostKeyPromptEvent,
  SshConnection,
} from '../../shared/types';
import { computeHostKeyFingerprint } from '../crypto/vaultCrypto';
import { VaultManager } from '../vault/vaultManager';

interface SshSession {
  id: string;
  connectionId: string;
  client: Client;
  jumpClient?: Client;
  stream?: ClientChannel;
  logStream?: fs.WriteStream;
}

interface PendingHostKeyPrompt {
  resolve: (accepted: boolean) => void;
  hostPort: string;
  algorithm: string;
  fingerprintSha256: string;
}

export class SshManager {
  private sessions = new Map<string, SshSession>();
  private pendingPrompts = new Map<string, PendingHostKeyPrompt>();
  private vaultManager: VaultManager;
  private onOutput: (sessionId: string, data: string) => void;
  private onStatus: (
    sessionId: string,
    status: 'connecting' | 'connected' | 'closed' | 'error',
    message?: string
  ) => void;
  private onHostKeyPrompt: (ev: HostKeyPromptEvent) => void;

  constructor(
    vaultManager: VaultManager,
    onOutput: (sessionId: string, data: string) => void,
    onStatus: (
      sessionId: string,
      status: 'connecting' | 'connected' | 'closed' | 'error',
      message?: string
    ) => void,
    onHostKeyPrompt: (ev: HostKeyPromptEvent) => void
  ) {
    this.vaultManager = vaultManager;
    this.onOutput = onOutput;
    this.onStatus = onStatus;
    this.onHostKeyPrompt = onHostKeyPrompt;
  }

  hasSession(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  getClient(sessionId: string): Client | undefined {
    return this.sessions.get(sessionId)?.client;
  }

  respondHostKey(promptId: string, accept: boolean): void {
    const pending = this.pendingPrompts.get(promptId);
    if (!pending) return;
    this.pendingPrompts.delete(promptId);
    if (accept) {
      try {
        this.vaultManager.trustHostKey({
          hostPort: pending.hostPort,
          algorithm: pending.algorithm,
          fingerprintSha256: pending.fingerprintSha256,
          trustedAt: new Date().toISOString(),
        });
      } catch {
        // Vault might have been locked while user decided
      }
    }
    pending.resolve(accept);
  }

  private buildConnectConfig(
    conn: SshConnection,
    sessionId: string
  ): ConnectConfig {
    const hostPort = `${conn.host}:${conn.port}`;
    const config: ConnectConfig = {
      host: conn.host,
      port: conn.port || 22,
      username: conn.username,
      readyTimeout: 20000,
      keepaliveInterval: (conn.keepAliveIntervalSec ?? 30) * 1000,
      keepaliveCountMax: 4,
      hostVerifier: (key: Buffer | string, verify: (valid: boolean) => void) => {
        const keyBuf = Buffer.isBuffer(key) ? key : Buffer.from(key);
        const fingerprintSha256 = computeHostKeyFingerprint(keyBuf);
        const algorithm = this.parseKeyAlgorithm(keyBuf);

        try {
          const trusted = this.vaultManager.getTrustedHostKey(hostPort);
          if (trusted && trusted.fingerprintSha256 === fingerprintSha256) {
            verify(true);
            return;
          }

          const promptId = uuidv4();
          const mismatch = Boolean(trusted);
          this.pendingPrompts.set(promptId, {
            resolve: (accepted) => verify(accepted),
            hostPort,
            algorithm,
            fingerprintSha256,
          });
          this.onHostKeyPrompt({
            promptId,
            sessionId,
            hostPort,
            algorithm,
            fingerprintSha256,
            mismatch,
            previousFingerprint: trusted?.fingerprintSha256,
          });
        } catch {
          verify(false);
        }
      },
    };

    if (conn.authMethod === 'privateKey') {
      let keyContent = conn.privateKey;
      if (!keyContent && conn.privateKeyPath && fs.existsSync(conn.privateKeyPath)) {
        keyContent = fs.readFileSync(conn.privateKeyPath, 'utf8');
      }
      if (keyContent) {
        config.privateKey = keyContent;
      }
      if (conn.passphrase) {
        config.passphrase = conn.passphrase;
      }
    } else if (conn.password) {
      config.password = conn.password;
      config.tryKeyboard = true;
    }

    return config;
  }

  private parseKeyAlgorithm(keyBuf: Buffer): string {
    try {
      if (keyBuf.length >= 4) {
        const len = keyBuf.readUInt32BE(0);
        if (len > 0 && len < 64 && keyBuf.length >= 4 + len) {
          return keyBuf.subarray(4, 4 + len).toString('ascii');
        }
      }
    } catch {
      // ignore
    }
    return 'ssh-key';
  }

  /**
   * Opens a ready ssh2 Client (used both by interactive terminals and SSH tunnels),
   * transparently supporting Jump Host / Bastion chaining.
   */
  async connectClient(
    connectionId: string,
    sessionIdForPrompt: string,
    onProgress?: (msg: string) => void
  ): Promise<{ client: Client; jumpClient?: Client; connection: SshConnection }> {
    const conn = this.vaultManager.getSshConnection(connectionId);
    if (!conn) {
      throw new Error('SSH connection not found in vault.');
    }

    let jumpClient: Client | undefined;
    const targetConfig = this.buildConnectConfig(conn, sessionIdForPrompt);

    if (conn.jumpHostId && conn.jumpHostId !== conn.id) {
      const jumpConn = this.vaultManager.getSshConnection(conn.jumpHostId);
      if (!jumpConn) {
        throw new Error('Configured Jump Host was not found in vault.');
      }
      onProgress?.(
        `\x1b[36m[OmniTerm]\x1b[0m Connecting to Jump Host ${jumpConn.username}@${jumpConn.host}:${jumpConn.port}...\r\n`
      );
      jumpClient = await this.openRawClient(
        jumpConn,
        this.buildConnectConfig(jumpConn, sessionIdForPrompt)
      );

      onProgress?.(
        `\x1b[36m[OmniTerm]\x1b[0m Forwarding through bastion to ${conn.host}:${conn.port}...\r\n`
      );

      const stream = await new Promise<ClientChannel>((resolve, reject) => {
        jumpClient!.forwardOut('127.0.0.1', 0, conn.host, conn.port || 22, (err, ch) => {
          if (err) reject(err);
          else resolve(ch);
        });
      });

      targetConfig.sock = stream;
    }

    onProgress?.(
      `\x1b[36m[OmniTerm]\x1b[0m Authenticating as ${conn.username}@${conn.host}:${conn.port}...\r\n`
    );

    try {
      const client = await this.openRawClient(conn, targetConfig);
      return { client, jumpClient, connection: conn };
    } catch (err) {
      jumpClient?.end();
      throw err;
    }
  }

  private openRawClient(conn: SshConnection, config: ConnectConfig): Promise<Client> {
    return new Promise<Client>((resolve, reject) => {
      const client = new Client();
      let settled = false;

      client.on('keyboard-interactive', (_name, _instr, _lang, prompts, finish) => {
        if (prompts.length > 0 && conn.password) {
          finish(prompts.map(() => conn.password!));
        } else {
          finish([]);
        }
      });

      client.on('ready', () => {
        settled = true;
        resolve(client);
      });

      client.on('error', (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      client.on('close', () => {
        if (!settled) {
          settled = true;
          reject(new Error('SSH connection closed before authentication completed.'));
        }
      });

      client.connect(config);
    });
  }

  async createSession(
    req: CreateSshSessionRequest
  ): Promise<{ sessionId: string; title: string }> {
    const conn = this.vaultManager.getSshConnection(req.connectionId);
    if (!conn) {
      throw new Error('SSH connection not found in vault.');
    }

    const sessionId = uuidv4();
    const title = conn.name || `${conn.username}@${conn.host}`;

    // Start connection asynchronously so tab opens immediately with live status
    setImmediate(() => {
      this.startSshLifecycle(sessionId, req).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.onOutput(sessionId, `\r\n\x1b[31m[SSH Error] ${msg}\x1b[0m\r\n`);
        this.onStatus(sessionId, 'error', msg);
      });
    });

    return { sessionId, title };
  }

  private async startSshLifecycle(
    sessionId: string,
    req: CreateSshSessionRequest
  ): Promise<void> {
    this.onStatus(sessionId, 'connecting');
    const { client, jumpClient, connection } = await this.connectClient(
      req.connectionId,
      sessionId,
      (msg) => this.onOutput(sessionId, msg)
    );

    const session: SshSession = {
      id: sessionId,
      connectionId: req.connectionId,
      client,
      jumpClient,
    };
    this.sessions.set(sessionId, session);

    client.on('error', (err) => {
      this.onOutput(sessionId, `\r\n\x1b[31m[SSH Error] ${err.message}\x1b[0m\r\n`);
      this.onStatus(sessionId, 'error', err.message);
    });

    client.on('close', () => {
      this.stopLogging(sessionId);
      jumpClient?.end();
      this.sessions.delete(sessionId);
      this.onStatus(sessionId, 'closed');
    });

    client.shell(
      {
        term: 'xterm-256color',
        cols: Math.max(20, req.cols || 80),
        rows: Math.max(5, req.rows || 24),
      },
      (err, stream) => {
        if (err) {
          this.onOutput(sessionId, `\r\n\x1b[31m[SSH Shell Error] ${err.message}\x1b[0m\r\n`);
          this.onStatus(sessionId, 'error', err.message);
          client.end();
          return;
        }

        session.stream = stream;
        this.onStatus(sessionId, 'connected');

        stream.on('data', (chunk: Buffer) => {
          const text = chunk.toString('utf8');
          if (session.logStream) {
            session.logStream.write(text);
          }
          this.onOutput(sessionId, text);
        });

        stream.stderr?.on('data', (chunk: Buffer) => {
          const text = chunk.toString('utf8');
          if (session.logStream) {
            session.logStream.write(text);
          }
          this.onOutput(sessionId, text);
        });

        stream.on('close', () => {
          client.end();
        });

        if (connection.startupCommand && connection.startupCommand.trim()) {
          stream.write(connection.startupCommand.trim() + '\n');
        }
      }
    );
  }

  write(sessionId: string, data: string): void {
    const session = this.sessions.get(sessionId);
    if (session?.stream) {
      session.stream.write(data);
    }
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const session = this.sessions.get(sessionId);
    if (session?.stream && cols > 1 && rows > 1) {
      try {
        session.stream.setWindow(rows, cols, 0, 0);
      } catch {
        // ignore
      }
    }
  }

  startLogging(sessionId: string, filePath: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.stopLogging(sessionId);
    session.logStream = fs.createWriteStream(filePath, { flags: 'a', encoding: 'utf8' });
    session.logStream.write(
      `\n=== OmniTerm SSH session log started at ${new Date().toISOString()} ===\n`
    );
  }

  stopLogging(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session?.logStream) {
      try {
        session.logStream.end();
      } catch {
        // ignore
      }
      session.logStream = undefined;
    }
  }

  kill(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.stopLogging(sessionId);
    try {
      session.stream?.close();
      session.client.end();
      session.jumpClient?.end();
    } catch {
      // ignore
    }
    this.sessions.delete(sessionId);
  }

  killAll(): void {
    for (const id of Array.from(this.sessions.keys())) {
      this.kill(id);
    }
  }
}
