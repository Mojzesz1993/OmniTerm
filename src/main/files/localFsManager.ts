import fs from 'fs';
import os from 'os';
import path from 'path';
import { shell } from 'electron';
import type { FileEntry } from '../../shared/types';

function formatPosixMode(mode: number, isDir: boolean, isLink: boolean): string {
  const perms = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx'];
  const owner = perms[(mode >> 6) & 7] ?? '---';
  const group = perms[(mode >> 3) & 7] ?? '---';
  const other = perms[mode & 7] ?? '---';
  const prefix = isLink ? 'l' : isDir ? 'd' : '-';
  return `${prefix}${owner}${group}${other}`;
}

function getWindowsRoots(): string[] {
  const roots: string[] = [];
  for (let code = 65; code <= 90; code++) {
    const drive = `${String.fromCharCode(code)}:\\`;
    try {
      if (fs.existsSync(drive)) {
        roots.push(drive);
      }
    } catch {
      // ignore inaccessible drives
    }
  }
  return roots.length > 0 ? roots : ['C:\\'];
}

export class LocalFsManager {
  getHomeDir(): string {
    return os.homedir();
  }

  getRoots(): string[] {
    if (process.platform === 'win32') {
      return getWindowsRoots();
    }
    return ['/'];
  }

  list(targetPath: string): {
    cwd: string;
    parent: string | null;
    roots: string[];
    entries: FileEntry[];
  } {
    const home = this.getHomeDir();
    let resolved = targetPath && targetPath.trim() ? targetPath.trim() : home;
    if (resolved === '~' || resolved.startsWith('~/') || resolved.startsWith('~\\')) {
      resolved = path.join(home, resolved.slice(1));
    }
    resolved = path.resolve(resolved);

    if (!fs.existsSync(resolved)) {
      throw new Error(`Path does not exist: ${resolved}`);
    }

    const dirents = fs.readdirSync(resolved, { withFileTypes: true });
    const entries: FileEntry[] = [];

    for (const d of dirents) {
      const fullPath = path.join(resolved, d.name);
      let size = 0;
      let modifyTime = 0;
      let isDirectory = d.isDirectory();
      const isSymlink = d.isSymbolicLink();
      let permissions = isDirectory ? 'drwxr-xr-x' : '-rw-r--r--';

      try {
        const st = fs.statSync(fullPath);
        isDirectory = st.isDirectory();
        size = st.size;
        modifyTime = st.mtimeMs;
        if (process.platform !== 'win32') {
          permissions = formatPosixMode(st.mode, isDirectory, isSymlink);
        } else {
          permissions = isDirectory ? 'DIR' : 'FILE';
        }
      } catch {
        // System/locked files on Windows (e.g. pagefile.sys) - still show gracefully
      }

      entries.push({
        name: d.name,
        fullPath,
        isDirectory,
        isSymlink,
        size,
        modifyTime,
        permissions,
      });
    }

    entries.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });

    const parsed = path.parse(resolved);
    const parent = parsed.root === resolved ? null : path.dirname(resolved);

    return {
      cwd: resolved,
      parent,
      roots: this.getRoots(),
      entries,
    };
  }

  mkdir(targetPath: string): void {
    fs.mkdirSync(targetPath, { recursive: true });
  }

  createFile(targetPath: string): void {
    if (fs.existsSync(targetPath)) {
      throw new Error('File already exists.');
    }
    fs.writeFileSync(targetPath, '', 'utf8');
  }

  rename(oldPath: string, newPath: string): void {
    fs.renameSync(oldPath, newPath);
  }

  async delete(targetPath: string, isDirectory: boolean): Promise<void> {
    try {
      await shell.trashItem(targetPath);
    } catch {
      fs.rmSync(targetPath, { recursive: isDirectory, force: true });
    }
  }

  async readPreview(
    targetPath: string,
    maxBytes = 65536
  ): Promise<{ content: string; truncated: boolean; error?: string }> {
    try {
      const stat = await fs.promises.stat(targetPath);
      if (stat.isDirectory()) {
        return { content: '', truncated: false, error: 'Cannot preview a directory.' };
      }

      const ext = path.extname(targetPath).toLowerCase();
      const binaryExts = new Set([
        '.pdf', '.epub', '.mobi', '.azw', '.azw3', '.djvu',
        '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt',
        '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.psd',
        '.mp3', '.wav', '.flac', '.ogg', '.mp4', '.mkv', '.avi', '.mov',
        '.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.iso',
        '.exe', '.dll', '.so', '.dylib', '.msi', '.dmg', '.appimage',
      ]);
      if (binaryExts.has(ext)) {
        return {
          content: `[Plik binarny / dokument (${ext}) — ${stat.size} B]\n\nUżyj przycisku „Otwórz w systemie”, aby otworzyć ten plik w domyślnej aplikacji.`,
          truncated: false,
        };
      }

      const bytesToRead = Math.min(stat.size, maxBytes);
      if (bytesToRead === 0) {
        return { content: '', truncated: false };
      }

      const handle = await fs.promises.open(targetPath, 'r');
      try {
        const buf = Buffer.alloc(bytesToRead);
        const { bytesRead } = await handle.read(buf, 0, bytesToRead, 0);
        const slice = buf.subarray(0, bytesRead);
        if (slice.includes(0)) {
          return {
            content: `[Plik binarny — ${stat.size} B]\n\nUżyj przycisku „Otwórz w systemie”, aby otworzyć ten plik.`,
            truncated: false,
          };
        }
        return {
          content: slice.toString('utf8'),
          truncated: stat.size > maxBytes,
        };
      } finally {
        await handle.close();
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'UNKNOWN' || /cloud|placeholder|read/i.test(msg)) {
        return {
          content:
            'Nie można odczytać podglądu tego pliku bezpośrednio (plik może znajdować się wyłącznie w chmurze, np. iCloud Drive / OneDrive, albo być zablokowany przez system).\n\nKliknij „Otwórz w systemie”, aby system pobrał i otworzył plik w domyślnej aplikacji.',
          truncated: false,
        };
      }
      return {
        content: `Nie udało się odczytać pliku: ${msg}`,
        truncated: false,
      };
    }
  }

  async openExternal(targetPath: string): Promise<{ error?: string }> {
    const errMsg = await shell.openPath(targetPath);
    return errMsg ? { error: errMsg } : {};
  }

  async openUrl(url: string): Promise<{ error?: string }> {
    if (!/^https?:\/\//i.test(url)) {
      return { error: 'Unsupported URL scheme' };
    }
    try {
      await shell.openExternal(url);
      return {};
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }

  async openTerminalPath(
    rawPath: string,
    cwdHint?: string
  ): Promise<{ opened?: string; error?: string }> {
    const home = this.getHomeDir();
    let candidate = rawPath.trim();

    if (candidate === '~' || candidate.startsWith('~/') || candidate.startsWith('~\\')) {
      candidate = path.join(home, candidate.slice(1));
    }

    const attempts: string[] = [];
    if (path.isAbsolute(candidate)) {
      attempts.push(path.normalize(candidate));
    } else {
      if (cwdHint) {
        const resolvedHint =
          cwdHint === '~' || cwdHint.startsWith('~/') || cwdHint.startsWith('~\\')
            ? path.join(home, cwdHint.slice(1))
            : cwdHint;
        attempts.push(path.resolve(resolvedHint, candidate));
      }
      attempts.push(path.resolve(home, candidate));
      attempts.push(path.resolve(process.cwd(), candidate));
    }

    const found = attempts.find((p) => {
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    });

    if (!found) {
      return { error: `Nie znaleziono pliku: ${rawPath}` };
    }

    const errMsg = await shell.openPath(found);
    if (errMsg) {
      return { error: errMsg };
    }
    return { opened: found };
  }

  revealInExplorer(targetPath: string): void {
    shell.showItemInFolder(targetPath);
  }
}
