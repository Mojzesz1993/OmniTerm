import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppLogger } from '../src/main/logging/appLogger';
import { SettingsStore } from '../src/main/settings/settingsStore';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omniterm-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors on Windows
    }
  }
});

describe('AppLogger', () => {
  it('writes structured entries to omniterm.log, reloads them, and exports cleanly', () => {
    const dir = createTempDir();
    const logger = new AppLogger(dir);

    logger.info('app', 'OmniTerm started', 'win32');
    logger.warn('vault', 'Invalid password attempt');
    logger.error('ssh', 'Connection refused', '10.0.0.5:22');

    expect(logger.getEntries()).toHaveLength(3);
    expect(logger.getEntries()[0].level).toBe('error');

    // Reload from disk in a fresh instance
    const reloaded = new AppLogger(dir);
    expect(reloaded.getEntries()).toHaveLength(3);
    expect(reloaded.getEntries()[0].message).toBe('Connection refused');
    expect(reloaded.getEntries()[0].details).toBe('10.0.0.5:22');

    // Export as JSON
    const exportJson = path.join(dir, 'export.json');
    reloaded.exportToFile(exportJson);
    const parsed = JSON.parse(fs.readFileSync(exportJson, 'utf8'));
    expect(parsed).toHaveLength(3);
    expect(parsed[0].message).toBe('OmniTerm started');
  });
});

describe('Enhanced Command History in SettingsStore', () => {
  it('tracks source, pins favorites at the top, and preserves pinned entries on clear', () => {
    const dir = createTempDir();
    const store = new SettingsStore(dir);

    store.addHistory({
      command: 'ls -la',
      sessionTitle: 'WSL: kali-linux',
      sessionType: 'local',
      source: 'manual',
    });
    const list = store.addHistory({
      command: 'docker ps -a',
      sessionTitle: 'prod-01',
      sessionType: 'ssh',
      source: 'ai',
    });

    expect(list).toHaveLength(2);
    const dockerEntry = list.find((h) => h.command === 'docker ps -a')!;
    expect(dockerEntry.source).toBe('ai');

    const afterPin = store.togglePinHistory(dockerEntry.id);
    expect(afterPin[0].command).toBe('docker ps -a');
    expect(afterPin[0].pinned).toBe(true);

    // Clear unpinned only
    const afterClear = store.clearHistory(true);
    expect(afterClear).toHaveLength(1);
    expect(afterClear[0].command).toBe('docker ps -a');
  });
});
