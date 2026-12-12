import net from 'net';
import type { Client } from 'ssh2';
import type { TunnelRuntimeStatus } from '../../shared/types';
import { SshManager } from '../terminal/sshManager';
import { VaultManager } from '../vault/vaultManager';

interface ActiveTunnel {
  tunnelId: string;
  client: Client;
  jumpClient?: Client;
  server?: net.Server;
  activeConnections: number;
  direction: 'local' | 'remote';
  bindHost: string;
  bindPort: number;
}

export class TunnelManager {
  private activeTunnels = new Map<string, ActiveTunnel>();
  private vaultManager: VaultManager;
  private sshManager: SshManager;
  private onStatusChange: (status: TunnelRuntimeStatus) => void;

  constructor(
    vaultManager: VaultManager,
    sshManager: SshManager,
    onStatusChange: (status: TunnelRuntimeStatus) => void
  ) {
    this.vaultManager = vaultManager;
    this.sshManager = sshManager;
    this.onStatusChange = onStatusChange;
  }

  private emitStatus(tunnelId: string, error?: string): TunnelRuntimeStatus {
    const active = this.activeTunnels.get(tunnelId);
    const status: TunnelRuntimeStatus = {
      tunnelId,
      active: Boolean(active),
      activeConnections: active?.activeConnections ?? 0,
      error,
    };
    this.onStatusChange(status);
    return status;
  }

  listStatuses(): TunnelRuntimeStatus[] {
    return Array.from(this.activeTunnels.values()).map((t) => ({
      tunnelId: t.tunnelId,
      active: true,
      activeConnections: t.activeConnections,
    }));
  }

  async start(tunnelId: string): Promise<TunnelRuntimeStatus> {
    if (this.activeTunnels.has(tunnelId)) {
      return this.emitStatus(tunnelId);
    }

    const tunnel = this.vaultManager.getTunnel(tunnelId);
    if (!tunnel) {
      throw new Error('Tunnel configuration not found in vault.');
    }

    const { client, jumpClient } = await this.sshManager.connectClient(
      tunnel.sshConnectionId,
      `tunnel-${tunnelId}`
    );

    const record: ActiveTunnel = {
      tunnelId,
      client,
      jumpClient,
      activeConnections: 0,
      direction: tunnel.direction,
      bindHost: tunnel.bindHost || '127.0.0.1',
      bindPort: tunnel.bindPort,
    };

    client.on('close', () => {
      if (this.activeTunnels.has(tunnelId)) {
        this.cleanupRecord(record);
        this.activeTunnels.delete(tunnelId);
        this.emitStatus(tunnelId);
      }
    });

    client.on('error', (err) => {
      this.cleanupRecord(record);
      this.activeTunnels.delete(tunnelId);
      this.emitStatus(tunnelId, err.message);
    });

    try {
      if (tunnel.direction === 'local') {
        const server = net.createServer((socket) => {
          record.activeConnections += 1;
          this.emitStatus(tunnelId);

          client.forwardOut(
            socket.remoteAddress || '127.0.0.1',
            socket.remotePort || 0,
            tunnel.targetHost,
            tunnel.targetPort,
            (err, stream) => {
              if (err) {
                socket.destroy();
                record.activeConnections = Math.max(0, record.activeConnections - 1);
                this.emitStatus(tunnelId, err.message);
                return;
              }
              socket.pipe(stream).pipe(socket);
              const done = () => {
                record.activeConnections = Math.max(0, record.activeConnections - 1);
                this.emitStatus(tunnelId);
              };
              socket.once('close', done);
            }
          );
        });

        await new Promise<void>((resolve, reject) => {
          server.once('error', reject);
          server.listen(tunnel.bindPort, record.bindHost, () => {
            server.removeListener('error', reject);
            resolve();
          });
        });

        record.server = server;
      } else {
        // Remote port forwarding (-R)
        await new Promise<void>((resolve, reject) => {
          client.forwardIn(record.bindHost, tunnel.bindPort, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });

        client.on('tcp connection', (_info, accept) => {
          const remoteStream = accept();
          const localSocket = net.connect(tunnel.targetPort, tunnel.targetHost);
          record.activeConnections += 1;
          this.emitStatus(tunnelId);

          remoteStream.pipe(localSocket).pipe(remoteStream);
          localSocket.on('error', () => remoteStream.close());
          remoteStream.on('error', () => localSocket.destroy());
          remoteStream.once('close', () => {
            localSocket.destroy();
            record.activeConnections = Math.max(0, record.activeConnections - 1);
            this.emitStatus(tunnelId);
          });
        });
      }

      this.activeTunnels.set(tunnelId, record);
      return this.emitStatus(tunnelId);
    } catch (err) {
      this.cleanupRecord(record);
      const msg = err instanceof Error ? err.message : String(err);
      this.emitStatus(tunnelId, msg);
      throw err;
    }
  }

  private cleanupRecord(record: ActiveTunnel): void {
    try {
      record.server?.close();
    } catch {
      // ignore
    }
    try {
      if (record.direction === 'remote') {
        record.client.unforwardIn(record.bindHost, record.bindPort);
      }
      record.client.end();
      record.jumpClient?.end();
    } catch {
      // ignore
    }
  }

  stop(tunnelId: string): TunnelRuntimeStatus {
    const record = this.activeTunnels.get(tunnelId);
    if (record) {
      this.cleanupRecord(record);
      this.activeTunnels.delete(tunnelId);
    }
    return this.emitStatus(tunnelId);
  }

  stopAll(): void {
    for (const id of Array.from(this.activeTunnels.keys())) {
      this.stop(id);
    }
  }
}
