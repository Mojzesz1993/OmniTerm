import fs from 'fs';
import os from 'os';
import path from 'path';
import * as pty from 'node-pty';
import { v4 as uuidv4 } from 'uuid';
import type {
  AliasItem,
  CreateLocalSessionRequest,
  ShellKind,
  ShellProfile,
} from '../../shared/types';
import { detectLocalShells } from './shellDetector';
import { SettingsStore } from '../settings/settingsStore';

interface PtySession {
  id: string;
  process: pty.IPty;
  logStream?: fs.WriteStream;
  logPath?: string;
}

function escapeSingleQuotedPosix(str: string): string {
  return str.replace(/'/g, `'\\''`);
}

function sanitizeAliasName(name: string): string {
  return name.replace(/[^A-Za-z0-9_-]/g, '');
}

function buildUnifiedAliasBootstrap(
  shellKind: ShellKind,
  aliases: AliasItem[],
  runtimeDir: string
): { argsOverride?: string[]; envExtra?: Record<string, string>; initWrite?: string } {
  const active = aliases.filter((a) => sanitizeAliasName(a.name).length > 0 && a.command.trim());
  if (active.length === 0) return {};

  fs.mkdirSync(runtimeDir, { recursive: true });

  if (shellKind === 'pwsh' || shellKind === 'powershell') {
    const applicable = active.filter(
      (a) => a.shells.includes('all') || a.shells.includes('powershell')
    );
    if (applicable.length === 0) return {};

    const lines = [
      '# OmniTerm Unified Cross-Platform Aliases',
      ...applicable.map((a) => {
        const fnName = sanitizeAliasName(a.name);
        return `function global:${fnName} { ${a.command} @args }`;
      }),
    ];
    const scriptPath = path.join(runtimeDir, 'omniterm-aliases.ps1');
    fs.writeFileSync(scriptPath, lines.join('\r\n'), 'utf8');
    // Dot-source silently on startup
    return {
      argsOverride: ['-NoLogo', '-NoExit', '-Command', `. '${scriptPath.replace(/'/g, "''")}'`],
    };
  }

  if (shellKind === 'cmd') {
    const applicable = active.filter(
      (a) => a.shells.includes('all') || a.shells.includes('cmd')
    );
    if (applicable.length === 0) return {};

    const macroLines = applicable.map((a) => `${sanitizeAliasName(a.name)}=${a.command} $*`);
    const macroPath = path.join(runtimeDir, 'omniterm-macros.doskey');
    fs.writeFileSync(macroPath, macroLines.join('\r\n'), 'utf8');

    const initCmdPath = path.join(runtimeDir, 'omniterm-init.cmd');
    fs.writeFileSync(
      initCmdPath,
      `@echo off\r\ndoskey /macrofile="${macroPath}" >nul 2>&1\r\n`,
      'utf8'
    );
    return {
      argsOverride: ['/K', initCmdPath],
    };
  }

  if (shellKind === 'bash' || shellKind === 'gitbash' || shellKind === 'zsh') {
    const applicable = active.filter(
      (a) => a.shells.includes('all') || a.shells.includes('posix')
    );
    if (applicable.length === 0) return {};

    const lines = applicable.map(
      (a) => `alias ${sanitizeAliasName(a.name)}='${escapeSingleQuotedPosix(a.command)}'`
    );
    const rcFile = path.join(runtimeDir, 'omniterm-aliases.sh');
    fs.writeFileSync(rcFile, lines.join('\n') + '\n', 'utf8');

    // For Bash we can use ENV or source cleanly; sending a clean silent source avoids overriding user's ~/.bashrc or ~/.zshrc
    const posixPath = rcFile.replace(/\\/g, '/');
    return {
      envExtra: {
        OMNITERM_ALIASES_FILE: posixPath,
      },
      initWrite: ` [ -f "$OMNITERM_ALIASES_FILE" ] && source "$OMNITERM_ALIASES_FILE"; clear\n`,
    };
  }

  return {};
}

export class PtyManager {
  private sessions = new Map<string, PtySession>();
  private settingsStore: SettingsStore;
  private runtimeDir: string;
  private onOutput: (sessionId: string, data: string) => void;
  private onStatus: (
    sessionId: string,
    status: 'connected' | 'closed' | 'error',
    message?: string,
    exitCode?: number
  ) => void;

  constructor(
    userDataDir: string,
    settingsStore: SettingsStore,
    onOutput: (sessionId: string, data: string) => void,
    onStatus: (
      sessionId: string,
      status: 'connected' | 'closed' | 'error',
      message?: string,
      exitCode?: number
    ) => void
  ) {
    this.runtimeDir = path.join(userDataDir, 'shell-init');
    this.settingsStore = settingsStore;
    this.onOutput = onOutput;
    this.onStatus = onStatus;
  }

  hasSession(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  createSession(req: CreateLocalSessionRequest): { sessionId: string; title: string } {
    const settings = this.settingsStore.getSettings();
    const detected = detectLocalShells(settings.customProfiles);

    let profile: ShellProfile | undefined;
    if (req.profileId) {
      profile = detected.find((p) => p.id === req.profileId);
    }
    if (!profile && settings.defaultProfileId) {
      profile = detected.find((p) => p.id === settings.defaultProfileId);
    }
    if (!profile) {
      profile = detected.find((p) => p.isDefault) ?? detected[0];
    }

    const executable =
      req.executable ||
      profile?.executable ||
      (process.platform === 'win32' ? 'powershell.exe' : process.env.SHELL || '/bin/sh');
    const shellKind: ShellKind = req.shellKind || profile?.kind || 'custom';
    const cwd = req.cwd || profile?.cwd || os.homedir();
    const baseArgs = req.args ?? profile?.args ?? [];

    const aliasBootstrap = buildUnifiedAliasBootstrap(
      shellKind,
      settings.aliases,
      this.runtimeDir
    );
    const finalArgs = aliasBootstrap.argsOverride ?? baseArgs;

    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined) env[k] = v;
    }
    Object.assign(
      env,
      {
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        OMNITERM: '1',
      },
      profile?.env ?? {},
      req.env ?? {},
      aliasBootstrap.envExtra ?? {}
    );

    const sessionId = uuidv4();
    const ptyProc = pty.spawn(executable, finalArgs, {
      name: 'xterm-256color',
      cols: Math.max(20, req.cols || 80),
      rows: Math.max(5, req.rows || 24),
      cwd: fs.existsSync(cwd) ? cwd : os.homedir(),
      env,
      useConpty: process.platform === 'win32',
    });

    const session: PtySession = {
      id: sessionId,
      process: ptyProc,
    };
    this.sessions.set(sessionId, session);

    ptyProc.onData((data) => {
      if (session.logStream) {
        session.logStream.write(data);
      }
      this.onOutput(sessionId, data);
    });

    ptyProc.onExit(({ exitCode }) => {
      this.stopLogging(sessionId);
      this.sessions.delete(sessionId);
      this.onStatus(sessionId, 'closed', undefined, exitCode);
    });

    this.onStatus(sessionId, 'connected');

    if (aliasBootstrap.initWrite) {
      setTimeout(() => {
        if (this.sessions.has(sessionId)) {
          ptyProc.write(aliasBootstrap.initWrite!);
        }
      }, 250);
    }

    return {
      sessionId,
      title: profile?.name || path.basename(executable),
    };
  }

  write(sessionId: string, data: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.process.write(data);
    }
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const session = this.sessions.get(sessionId);
    if (session && cols > 1 && rows > 1) {
      try {
        session.process.resize(cols, rows);
      } catch {
        // Ignore transient resize errors while process exits
      }
    }
  }

  startLogging(sessionId: string, filePath: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.stopLogging(sessionId);
    session.logPath = filePath;
    session.logStream = fs.createWriteStream(filePath, { flags: 'a', encoding: 'utf8' });
    session.logStream.write(
      `\n=== OmniTerm session log started at ${new Date().toISOString()} ===\n`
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
      session.logPath = undefined;
    }
  }

  kill(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.stopLogging(sessionId);
    try {
      session.process.kill();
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
