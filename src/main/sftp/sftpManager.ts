import path from 'path';
import type { SFTPWrapper } from 'ssh2';
import type { SftpEntry } from '../../shared/types';
import { SshManager } from '../terminal/sshManager';

function formatPermissions(mode: number): string {
  const perms = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx'];
  const owner = perms[(mode >> 6) & 7] ?? '---';
  const group = perms[(mode >> 3) & 7] ?? '---';
  const other = perms[mode & 7] ?? '---';
  const isDir = (mode & 0o40000) === 0o40000;
  const isLink = (mode & 0o120000) === 0o120000;
  const prefix = isLink ? 'l' : isDir ? 'd' : '-';
  return `${prefix}${owner}${group}${other}`;
}

export class SftpManager {
  private sftpCache = new Map<string, SFTPWrapper>();
  private sshManager: SshManager;

  constructor(sshManager: SshManager) {
    this.sshManager = sshManager;
  }

  private async getSftp(sessionId: string): Promise<SFTPWrapper> {
    const existing = this.sftpCache.get(sessionId);
    if (existing) return existing;

    const client = this.sshManager.getClient(sessionId);
    if (!client) {
      throw new Error('Active SSH session not found for SFTP.');
    }

    const sftp = await new Promise<SFTPWrapper>((resolve, reject) => {
      client.sftp((err, wrapper) => {
        if (err) reject(err);
        else resolve(wrapper);
      });
    });

    sftp.on('close', () => {
      this.sftpCache.delete(sessionId);
    });
    this.sftpCache.set(sessionId, sftp);
    return sftp;
  }

  clearSession(sessionId: string): void {
    const sftp = this.sftpCache.get(sessionId);
    if (sftp) {
      try {
        sftp.end();
      } catch {
        // ignore
      }
      this.sftpCache.delete(sessionId);
    }
  }

  async list(
    sessionId: string,
    remotePath: string
  ): Promise<{ cwd: string; entries: SftpEntry[] }> {
    const sftp = await this.getSftp(sessionId);
    const target = remotePath && remotePath.trim() ? remotePath.trim() : '.';

    const resolvedPath = await new Promise<string>((resolve) => {
      sftp.realpath(target, (err, absPath) => {
        if (err || !absPath) resolve(target === '.' ? '/' : target);
        else resolve(absPath);
      });
    });

    const list = await new Promise<SftpEntry[]>((resolve, reject) => {
      sftp.readdir(resolvedPath, (err, items) => {
        if (err) {
          reject(err);
          return;
        }
        const entries: SftpEntry[] = items
          .map((item) => {
            const isDirectory = item.attrs.isDirectory();
            const isSymlink = item.attrs.isSymbolicLink();
            const fullPath = path.posix.join(resolvedPath, item.filename);
            return {
              name: item.filename,
              fullPath,
              isDirectory,
              isSymlink,
              size: item.attrs.size ?? 0,
              modifyTime: (item.attrs.mtime ?? 0) * 1000,
              permissions: formatPermissions(item.attrs.mode ?? 0),
            };
          })
          .sort((a, b) => {
            if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
            return a.name.localeCompare(b.name);
          });
        resolve(entries);
      });
    });

    return { cwd: resolvedPath, entries: list };
  }

  async mkdir(sessionId: string, remotePath: string): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    await new Promise<void>((resolve, reject) => {
      sftp.mkdir(remotePath, (err) => (err ? reject(err) : resolve()));
    });
  }

  async delete(
    sessionId: string,
    remotePath: string,
    isDirectory: boolean
  ): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    if (isDirectory) {
      await new Promise<void>((resolve, reject) => {
        sftp.rmdir(remotePath, (err) => (err ? reject(err) : resolve()));
      });
    } else {
      await new Promise<void>((resolve, reject) => {
        sftp.unlink(remotePath, (err) => (err ? reject(err) : resolve()));
      });
    }
  }

  async rename(
    sessionId: string,
    oldPath: string,
    newPath: string
  ): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    await new Promise<void>((resolve, reject) => {
      sftp.rename(oldPath, newPath, (err) => (err ? reject(err) : resolve()));
    });
  }

  async uploadFile(
    sessionId: string,
    localPath: string,
    remoteDir: string
  ): Promise<string> {
    const sftp = await this.getSftp(sessionId);
    const fileName = path.basename(localPath);
    const remoteFile = path.posix.join(remoteDir, fileName);
    await new Promise<void>((resolve, reject) => {
      sftp.fastPut(localPath, remoteFile, (err) => (err ? reject(err) : resolve()));
    });
    return remoteFile;
  }

  async downloadFile(
    sessionId: string,
    remotePath: string,
    localPath: string
  ): Promise<void> {
    const sftp = await this.getSftp(sessionId);
    await new Promise<void>((resolve, reject) => {
      sftp.fastGet(remotePath, localPath, (err) => (err ? reject(err) : resolve()));
    });
  }

  async readPreview(
    sessionId: string,
    remotePath: string,
    maxBytes = 65536
  ): Promise<{ content: string; truncated: boolean }> {
    const sftp = await this.getSftp(sessionId);
    const chunks: Buffer[] = [];
    let total = 0;
    let truncated = false;

    await new Promise<void>((resolve, reject) => {
      const stream = sftp.createReadStream(remotePath, {
        start: 0,
        end: maxBytes,
      });
      stream.on('data', (chunk: Buffer) => {
        if (total + chunk.length > maxBytes) {
          const remaining = maxBytes - total;
          if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
          total = maxBytes;
          truncated = true;
          stream.destroy();
          resolve();
        } else {
          chunks.push(chunk);
          total += chunk.length;
        }
      });
      stream.on('end', () => resolve());
      stream.on('error', (err: Error) => reject(err));
    });

    const buf = Buffer.concat(chunks);
    if (buf.includes(0)) {
      return { content: `[Binary file — preview unavailable]`, truncated: false };
    }
    return { content: buf.toString('utf8'), truncated };
  }
}
