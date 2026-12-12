import fs from 'fs';
import os from 'os';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { SshConnection } from '../../shared/types';
import { TAB_COLORS } from '../../shared/themes';

interface ParsedHostBlock {
  alias: string;
  hostName?: string;
  port?: number;
  user?: string;
  identityFile?: string;
}

function expandHome(filePath: string): string {
  if (filePath.startsWith('~/') || filePath.startsWith('~\\')) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

export function parseSshConfigText(configText: string): ParsedHostBlock[] {
  const results: ParsedHostBlock[] = [];
  const lines = configText.split(/\r?\n/);
  let currentHosts: ParsedHostBlock[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    // Strip trailing inline comments
    const cleaned = line.replace(/\s+#.*$/, '').trim();
    const match = cleaned.match(/^([A-Za-z0-9_-]+)(?:\s*=?\s*)(.+)$/);
    if (!match) continue;

    const key = match[1].toLowerCase();
    const value = match[2].trim().replace(/^["']|["']$/g, '');

    if (key === 'host') {
      const patterns = value
        .split(/\s+/)
        .filter((p) => p && !p.includes('*') && !p.includes('?') && !p.startsWith('!'));
      currentHosts = patterns.map((alias) => ({ alias }));
      results.push(...currentHosts);
    } else if (currentHosts.length > 0) {
      for (const block of currentHosts) {
        if (key === 'hostname' && !block.hostName) {
          block.hostName = value;
        } else if (key === 'port' && !block.port) {
          const parsedPort = parseInt(value, 10);
          if (!Number.isNaN(parsedPort) && parsedPort > 0 && parsedPort <= 65535) {
            block.port = parsedPort;
          }
        } else if (key === 'user' && !block.user) {
          block.user = value;
        } else if (key === 'identityfile' && !block.identityFile) {
          block.identityFile = expandHome(value);
        }
      }
    }
  }

  return results.filter((b) => Boolean(b.hostName || b.alias));
}

export function loadSystemSshConfig(existing: SshConnection[]): SshConnection[] {
  const configPath = path.join(os.homedir(), '.ssh', 'config');
  if (!fs.existsSync(configPath)) {
    return [];
  }

  const text = fs.readFileSync(configPath, 'utf8');
  const parsed = parseSshConfigText(text);
  const now = new Date().toISOString();

  const existingKeys = new Set(
    existing.map((c) => `${c.host}:${c.port}:${c.username}`.toLowerCase())
  );

  const imported: SshConnection[] = [];
  parsed.forEach((block, idx) => {
    const host = block.hostName || block.alias;
    const port = block.port ?? 22;
    const username = block.user || os.userInfo().username || 'root';
    const dedupeKey = `${host}:${port}:${username}`.toLowerCase();
    if (existingKeys.has(dedupeKey)) {
      return;
    }
    existingKeys.add(dedupeKey);

    let privateKey: string | undefined;
    let authMethod: 'password' | 'privateKey' = 'password';
    if (block.identityFile && fs.existsSync(block.identityFile)) {
      try {
        privateKey = fs.readFileSync(block.identityFile, 'utf8');
        authMethod = 'privateKey';
      } catch {
        // Fallback to storing path if unreadable
      }
    }

    imported.push({
      id: uuidv4(),
      name: block.alias,
      group: 'Imported (~/.ssh/config)',
      tags: ['imported'],
      color: TAB_COLORS[idx % TAB_COLORS.length],
      host,
      port,
      username,
      authMethod,
      privateKey,
      privateKeyPath: block.identityFile,
      keepAliveIntervalSec: 30,
      createdAt: now,
      updatedAt: now,
    });
  });

  return imported;
}
