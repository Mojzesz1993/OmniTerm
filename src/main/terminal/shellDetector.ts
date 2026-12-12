import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import type { ShellProfile } from '../../shared/types';

function commandExistsWindows(cmd: string): string | null {
  try {
    const out = execFileSync('where.exe', [cmd], {
      encoding: 'utf8',
      timeout: 2000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const first = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && fs.existsSync(l));
    return first ?? null;
  } catch {
    return null;
  }
}

function commandExistsPosix(cmd: string): string | null {
  if (path.isAbsolute(cmd)) {
    return fs.existsSync(cmd) ? cmd : null;
  }
  const pathEnv = process.env.PATH || '/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin';
  for (const dir of pathEnv.split(':')) {
    const full = path.join(dir, cmd);
    if (fs.existsSync(full)) {
      return full;
    }
  }
  return null;
}

function detectWslDistros(): string[] {
  try {
    const raw = execFileSync('wsl.exe', ['-l', '-q'], {
      timeout: 2500,
      windowsHide: true,
    });
    // wsl.exe outputs UTF-16LE on Windows
    const text = raw.toString('utf16le').replace(/\0/g, '');
    return text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.toLowerCase().includes('docker-desktop'));
  } catch {
    return [];
  }
}

export function detectLocalShells(customProfiles: ShellProfile[] = []): ShellProfile[] {
  const profiles: ShellProfile[] = [];
  const homeDir = os.homedir();

  if (process.platform === 'win32') {
    const pwsh = commandExistsWindows('pwsh.exe');
    if (pwsh) {
      profiles.push({
        id: 'detected-pwsh',
        name: 'PowerShell 7',
        kind: 'pwsh',
        executable: pwsh,
        args: ['-NoLogo'],
        cwd: homeDir,
        color: '#7aa2f7',
        isDetected: true,
        isDefault: true,
      });
    }

    const winPs =
      commandExistsWindows('powershell.exe') ||
      path.join(
        process.env.SystemRoot || 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe'
      );
    if (fs.existsSync(winPs)) {
      profiles.push({
        id: 'detected-powershell',
        name: 'Windows PowerShell',
        kind: 'powershell',
        executable: winPs,
        args: ['-NoLogo'],
        cwd: homeDir,
        color: '#569cd6',
        isDetected: true,
        isDefault: profiles.length === 0,
      });
    }

    const cmdExe =
      process.env.COMSPEC ||
      path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
    if (fs.existsSync(cmdExe)) {
      profiles.push({
        id: 'detected-cmd',
        name: 'Command Prompt (CMD)',
        kind: 'cmd',
        executable: cmdExe,
        args: [],
        cwd: homeDir,
        color: '#e0af68',
        isDetected: true,
      });
    }

    const gitBashCandidates = [
      'C:\\Program Files\\Git\\bin\\bash.exe',
      'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
      path.join(homeDir, 'AppData', 'Local', 'Programs', 'Git', 'bin', 'bash.exe'),
    ];
    const gitBash = gitBashCandidates.find((p) => fs.existsSync(p));
    if (gitBash) {
      profiles.push({
        id: 'detected-gitbash',
        name: 'Git Bash',
        kind: 'gitbash',
        executable: gitBash,
        args: ['--login', '-i'],
        cwd: homeDir,
        color: '#f7768e',
        isDetected: true,
      });
    }

    const wslExe = commandExistsWindows('wsl.exe');
    if (wslExe) {
      const distros = detectWslDistros();
      if (distros.length > 0) {
        for (const distro of distros) {
          profiles.push({
            id: `detected-wsl-${distro.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
            name: `WSL: ${distro}`,
            kind: 'wsl',
            executable: wslExe,
            args: ['-d', distro],
            cwd: homeDir,
            color: '#9ece6a',
            isDetected: true,
          });
        }
      } else {
        profiles.push({
          id: 'detected-wsl-default',
          name: 'WSL (Linux)',
          kind: 'wsl',
          executable: wslExe,
          args: [],
          cwd: homeDir,
          color: '#9ece6a',
          isDetected: true,
        });
      }
    }
  } else {
    // macOS & Linux
    const defaultShellPath = process.env.SHELL || '';
    const candidates: Array<{
      id: string;
      name: string;
      kind: ShellProfile['kind'];
      bins: string[];
      args: string[];
      color: string;
    }> = [
      {
        id: 'detected-zsh',
        name: 'Zsh',
        kind: 'zsh',
        bins: ['/bin/zsh', '/usr/bin/zsh', 'zsh'],
        args: ['-l'],
        color: '#bb9af7',
      },
      {
        id: 'detected-bash',
        name: 'Bash',
        kind: 'bash',
        bins: ['/bin/bash', '/usr/bin/bash', 'bash'],
        args: ['-l'],
        color: '#9ece6a',
      },
      {
        id: 'detected-fish',
        name: 'Fish',
        kind: 'fish',
        bins: ['/opt/homebrew/bin/fish', '/usr/local/bin/fish', '/usr/bin/fish', 'fish'],
        args: ['-l'],
        color: '#7dcfff',
      },
      {
        id: 'detected-sh',
        name: 'POSIX sh',
        kind: 'sh',
        bins: ['/bin/sh'],
        args: [],
        color: '#e0af68',
      },
    ];

    for (const c of candidates) {
      const found = c.bins.map((b) => commandExistsPosix(b)).find(Boolean);
      if (found) {
        const isDefault =
          defaultShellPath &&
          path.basename(defaultShellPath) === path.basename(found);
        profiles.push({
          id: c.id,
          name: c.name,
          kind: c.kind,
          executable: found,
          args: c.args,
          cwd: homeDir,
          color: c.color,
          isDetected: true,
          isDefault: Boolean(isDefault),
        });
      }
    }

    if (profiles.length > 0 && !profiles.some((p) => p.isDefault)) {
      profiles[0].isDefault = true;
    }
  }

  return [...profiles, ...customProfiles];
}
