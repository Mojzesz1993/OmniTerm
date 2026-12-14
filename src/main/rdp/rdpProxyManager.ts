import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import path from 'path';
import tls from 'tls';
import { WebSocketServer, WebSocket } from 'ws';
import type { Client, ClientChannel } from 'ssh2';
import {
  buildRDCleanPathError,
  buildRDCleanPathResponse,
  parseRDCleanPathRequest,
  parseRdpDestination,
} from './rdCleanPath';
import type { RdpConnection } from '../../shared/types';
import { VaultManager } from '../vault/vaultManager';
import { SshManager } from '../terminal/sshManager';
import { AppLogger } from '../logging/appLogger';

interface AuthorizedRdpSession {
  token: string;
  connectionId: string;
  host: string;
  port: number;
  jumpHostId?: string;
  createdAt: number;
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

function extractCertChain(peerCert: tls.DetailedPeerCertificate): Buffer[] {
  const certs: Buffer[] = [];
  const seen = new Set<string>();
  let current: tls.DetailedPeerCertificate | undefined = peerCert;

  while (current && current.raw && Buffer.isBuffer(current.raw)) {
    const fp = current.fingerprint256 || current.raw.toString('base64').slice(0, 32);
    if (seen.has(fp)) break;
    seen.add(fp);
    certs.push(Buffer.from(current.raw));
    if (current.issuerCertificate && current.issuerCertificate !== current) {
      current = current.issuerCertificate;
    } else {
      break;
    }
  }
  return certs;
}

export class RdpProxyManager {
  private wss: WebSocketServer | null = null;
  private port = 0;
  private pendingTokens = new Map<string, AuthorizedRdpSession>();
  private activeSockets = new Set<WebSocket>();
  private vaultManager: VaultManager;
  private sshManager: SshManager;
  private logger: AppLogger;

  constructor(vaultManager: VaultManager, sshManager: SshManager, logger: AppLogger) {
    this.vaultManager = vaultManager;
    this.sshManager = sshManager;
    this.logger = logger;
  }

  getWasmBytes(): Uint8Array {
    const pkgDir = path.dirname(require.resolve('ironrdp-wasm'));
    const wasmPath = path.join(pkgDir, 'rdp_client_bg.wasm');
    return new Uint8Array(fs.readFileSync(wasmPath));
  }

  async ensureStarted(): Promise<number> {
    if (this.wss && this.port > 0) {
      return this.port;
    }

    return new Promise<number>((resolve, reject) => {
      const wss = new WebSocketServer({
        host: '127.0.0.1',
        port: 0,
      });

      wss.once('error', reject);
      wss.once('listening', () => {
        wss.removeListener('error', reject);
        const addr = wss.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to bind local RDP proxy port.'));
          return;
        }
        this.wss = wss;
        this.port = addr.port;
        this.logger.info('app', `Uruchomiono lokalny mostek RDCleanPath na 127.0.0.1:${this.port}`);

        wss.on('connection', (ws) => {
          this.handleClientConnection(ws);
        });

        resolve(this.port);
      });
    });
  }

  async createSessionTicket(connectionId: string): Promise<RdpLaunchTicket> {
    const conn = this.vaultManager.getRdpConnection(connectionId);
    if (!conn) {
      throw new Error('RDP connection not found in vault.');
    }

    const port = await this.ensureStarted();
    const token = crypto.randomBytes(32).toString('hex');

    // Prune stale unconsumed tokens older than 2 minutes
    const now = Date.now();
    for (const [k, v] of this.pendingTokens.entries()) {
      if (now - v.createdAt > 120_000) {
        this.pendingTokens.delete(k);
      }
    }

    this.pendingTokens.set(token, {
      token,
      connectionId: conn.id,
      host: conn.host,
      port: conn.port || 3389,
      jumpHostId: conn.jumpHostId,
      createdAt: now,
    });

    const destination = conn.host.includes(':') && !conn.host.startsWith('[')
      ? `[${conn.host}]:${conn.port || 3389}`
      : `${conn.host}:${conn.port || 3389}`;

    this.logger.info('ssh', `Przygotowano sesję RDP: ${conn.name}`, destination);

    return {
      proxyAddress: `ws://127.0.0.1:${port}`,
      authToken: token,
      destination,
      username: conn.username,
      password: conn.password || '',
      domain: conn.domain || '',
      width: conn.width || 1280,
      height: conn.height || 720,
      enableCredssp: conn.enableCredssp ?? true,
      title: conn.name || `${conn.username}@${conn.host}`,
    };
  }

  private async openUpstreamSocket(
    host: string,
    port: number,
    jumpHostId?: string
  ): Promise<{
    socket: net.Socket | ClientChannel;
    cleanupJump: () => void;
  }> {
    if (jumpHostId) {
      const { client, jumpClient } = await this.sshManager.connectClient(
        jumpHostId,
        `rdp-jump-${Date.now()}`
      );
      const stream = await new Promise<ClientChannel>((resolve, reject) => {
        client.forwardOut('127.0.0.1', 0, host, port, (err, ch) => {
          if (err) reject(err);
          else resolve(ch);
        });
      });
      return {
        socket: stream,
        cleanupJump: () => {
          try {
            client.end();
            jumpClient?.end();
          } catch {
            // ignore
          }
        },
      };
    }

    const tcpSocket = await new Promise<net.Socket>((resolve, reject) => {
      const sock = net.createConnection({ host, port }, () => {
        sock.removeListener('error', onErr);
        resolve(sock);
      });
      const onErr = (err: Error) => reject(err);
      sock.once('error', onErr);
      sock.setTimeout(15000, () => {
        sock.destroy();
        reject(new Error(`TCP connection timed out (${host}:${port})`));
      });
    });
    tcpSocket.setTimeout(0);

    return {
      socket: tcpSocket,
      cleanupJump: () => {},
    };
  }

  private performRdpHandshake(
    host: string,
    port: number,
    x224Request: Buffer,
    jumpHostId?: string
  ): Promise<{
    x224Response: Buffer;
    certChain: Buffer[];
    tlsSocket: tls.TLSSocket;
    cleanupJump: () => void;
  }> {
    return new Promise(async (resolve, reject) => {
      let cleanupJump = () => {};
      try {
        const upstream = await this.openUpstreamSocket(host, port, jumpHostId);
        cleanupJump = upstream.cleanupJump;
        const rawSocket = upstream.socket;

        const timer = setTimeout(() => {
          rawSocket.destroy();
          cleanupJump();
          reject(new Error(`RDP handshake timed out (${host}:${port})`));
        }, 15000);

        const onRawErr = (err: Error) => {
          clearTimeout(timer);
          cleanupJump();
          reject(new Error(`RDP TCP error: ${err.message}`));
        };
        rawSocket.once('error', onRawErr);

        rawSocket.once('data', (chunk: Buffer) => {
          const x224Response = Buffer.from(chunk);
          if (x224Response.length === 0) {
            clearTimeout(timer);
            rawSocket.destroy();
            cleanupJump();
            reject(new Error('RDP server closed connection before X.224 confirm.'));
            return;
          }

          rawSocket.removeListener('error', onRawErr);

          // Upgrade raw TCP / SSH channel to TLS for CredSSP/HYBRID RDP
          const tlsSocket = tls.connect(
            {
              socket: rawSocket as unknown as net.Socket,
              servername: net.isIP(host) ? undefined : host,
              rejectUnauthorized: false, // Standard Windows RDP servers use self-signed certificates
            },
            () => {
              clearTimeout(timer);
              const peerCert = tlsSocket.getPeerCertificate(true);
              const certChain = extractCertChain(peerCert);
              resolve({ x224Response, certChain, tlsSocket, cleanupJump });
            }
          );

          tlsSocket.once('error', (err) => {
            clearTimeout(timer);
            cleanupJump();
            reject(new Error(`RDP TLS handshake failed: ${err.message}`));
          });
        });

        rawSocket.write(x224Request);
      } catch (err) {
        cleanupJump();
        reject(err);
      }
    });
  }

  private handleClientConnection(ws: WebSocket): void {
    this.activeSockets.add(ws);
    let tlsSocket: tls.TLSSocket | null = null;
    let cleanupJump: (() => void) | null = null;
    let handshakeDone = false;

    const cleanupAll = () => {
      this.activeSockets.delete(ws);
      try {
        tlsSocket?.destroy();
      } catch {
        // ignore
      }
      try {
        cleanupJump?.();
      } catch {
        // ignore
      }
      tlsSocket = null;
      cleanupJump = null;
    };

    ws.on('message', async (rawData: Buffer | ArrayBuffer | Buffer[]) => {
      const data = Buffer.isBuffer(rawData)
        ? rawData
        : Array.isArray(rawData)
          ? Buffer.concat(rawData)
          : Buffer.from(rawData);

      if (!handshakeDone) {
        try {
          const req = parseRDCleanPathRequest(data);
          if (!req.proxyAuth || !this.pendingTokens.has(req.proxyAuth)) {
            this.logger.warn('ssh', 'Odrzucono nieautoryzowane połączenie do lokalnego mostka RDP');
            ws.send(buildRDCleanPathError(1, 403));
            ws.close(1008, 'Unauthorized');
            return;
          }

          const authorized = this.pendingTokens.get(req.proxyAuth)!;
          this.pendingTokens.delete(req.proxyAuth);

          const parsedDest = parseRdpDestination(req.destination);
          const targetHost = authorized.host || parsedDest.host;
          const targetPort = authorized.port || parsedDest.port;

          const result = await this.performRdpHandshake(
            targetHost,
            targetPort,
            req.x224ConnectionRequest,
            authorized.jumpHostId
          );

          tlsSocket = result.tlsSocket;
          cleanupJump = result.cleanupJump;
          handshakeDone = true;

          const serverAddr = `${targetHost}:${targetPort}`;
          const responsePdu = buildRDCleanPathResponse(
            serverAddr,
            result.x224Response,
            result.certChain
          );
          ws.send(responsePdu);

          this.logger.info('ssh', `Zestawiono sesję RDP (TLS/CredSSP)`, serverAddr);

          tlsSocket.on('data', (chunk: Buffer) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(chunk);
            }
          });

          tlsSocket.on('close', () => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.close(1000, 'RDP server disconnected');
            }
            cleanupAll();
          });

          tlsSocket.on('error', (err) => {
            this.logger.error('ssh', 'Błąd strumienia RDP', err.message);
            if (ws.readyState === WebSocket.OPEN) {
              ws.close(1011, err.message);
            }
            cleanupAll();
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.error('ssh', 'Błąd połączenia RDP (RDCleanPath)', msg);
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(buildRDCleanPathError(1, 502));
            } catch {
              // ignore
            }
            ws.close(1011, msg.slice(0, 120));
          }
          cleanupAll();
        }
      } else if (tlsSocket && !tlsSocket.destroyed) {
        tlsSocket.write(data);
      }
    });

    ws.on('close', cleanupAll);
    ws.on('error', cleanupAll);
  }

  shutdown(): void {
    for (const ws of this.activeSockets) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    this.activeSockets.clear();
    this.pendingTokens.clear();
    if (this.wss) {
      try {
        this.wss.close();
      } catch {
        // ignore
      }
      this.wss = null;
      this.port = 0;
    }
  }
}

export type { RdpConnection };
