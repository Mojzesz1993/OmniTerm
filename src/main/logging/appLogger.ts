import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { AppLogCategory, AppLogEntry, AppLogLevel } from '../../shared/types';

export class AppLogger {
  private logsDir: string;
  private logFilePath: string;
  private entries: AppLogEntry[] = [];
  private readonly maxEntries = 1000;
  private readonly maxFileBytes = 2 * 1024 * 1024; // 2 MB rotation threshold
  private onEntryCallback?: (entry: AppLogEntry) => void;

  constructor(userDataDir: string) {
    this.logsDir = path.join(userDataDir, 'logs');
    fs.mkdirSync(this.logsDir, { recursive: true });
    this.logFilePath = path.join(this.logsDir, 'omniterm.log');
    this.loadRecentFromDisk();
  }

  setOnEntry(cb: (entry: AppLogEntry) => void): void {
    this.onEntryCallback = cb;
  }

  getLogFilePath(): string {
    return this.logFilePath;
  }

  getLogsDir(): string {
    return this.logsDir;
  }

  private loadRecentFromDisk(): void {
    if (!fs.existsSync(this.logFilePath)) return;
    try {
      const content = fs.readFileSync(this.logFilePath, 'utf8');
      const lines = content
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(-300);

      for (const line of lines) {
        // Format: [ISO] [LEVEL] [category] message | details
        const match = line.match(
          /^\[([^\]]+)\]\s+\[(INFO|WARN|ERROR|DEBUG)\]\s+\[([^\]]+)\]\s+(.+)$/
        );
        if (match) {
          const [, timestamp, lvl, cat, rest] = match;
          const sepIdx = rest.indexOf(' | ');
          const message = sepIdx >= 0 ? rest.slice(0, sepIdx) : rest;
          const details = sepIdx >= 0 ? rest.slice(sepIdx + 3) : undefined;
          this.entries.push({
            id: uuidv4(),
            timestamp,
            level: lvl.toLowerCase() as AppLogLevel,
            category: cat as AppLogCategory,
            message,
            details,
          });
        }
      }
      // Keep newest first in memory
      this.entries.reverse();
    } catch {
      // Ignore unreadable historical log file
    }
  }

  private rotateIfNeeded(): void {
    try {
      if (!fs.existsSync(this.logFilePath)) return;
      const stat = fs.statSync(this.logFilePath);
      if (stat.size >= this.maxFileBytes) {
        const backup = `${this.logFilePath}.1`;
        if (fs.existsSync(backup)) {
          fs.unlinkSync(backup);
        }
        fs.renameSync(this.logFilePath, backup);
      }
    } catch {
      // ignore rotation errors
    }
  }

  private formatLine(entry: AppLogEntry): string {
    const base = `[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.category}] ${entry.message}`;
    return entry.details ? `${base} | ${entry.details}` : base;
  }

  log(
    level: AppLogLevel,
    category: AppLogCategory,
    message: string,
    details?: string
  ): AppLogEntry {
    const entry: AppLogEntry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
      details,
    };

    this.entries.unshift(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }

    try {
      this.rotateIfNeeded();
      fs.appendFileSync(this.logFilePath, this.formatLine(entry) + '\n', 'utf8');
    } catch {
      // Never crash app on log disk write error
    }

    this.onEntryCallback?.(entry);
    return entry;
  }

  info(category: AppLogCategory, message: string, details?: string): AppLogEntry {
    return this.log('info', category, message, details);
  }

  warn(category: AppLogCategory, message: string, details?: string): AppLogEntry {
    return this.log('warn', category, message, details);
  }

  error(category: AppLogCategory, message: string, details?: string): AppLogEntry {
    return this.log('error', category, message, details);
  }

  getEntries(): AppLogEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
    try {
      fs.writeFileSync(this.logFilePath, '', 'utf8');
    } catch {
      // ignore
    }
  }

  exportToFile(destPath: string): void {
    const chronological = [...this.entries].reverse();
    if (destPath.toLowerCase().endsWith('.json')) {
      fs.writeFileSync(destPath, JSON.stringify(chronological, null, 2), 'utf8');
    } else {
      const text = chronological.map((e) => this.formatLine(e)).join('\n') + '\n';
      fs.writeFileSync(destPath, text, 'utf8');
    }
  }
}
