/**
 * Pure helper utilities for detecting and normalizing clickable file paths
 * inside terminal output lines (Windows, POSIX, quoted paths, bare filenames
 * from `dir`/`ls`, and optional :line:col suffixes).
 */

export interface DetectedTerminalPath {
  rawMatch: string;
  cleanedPath: string;
  startIndex: number; // 0-based inclusive
  endIndex: number; // 0-based exclusive
}

/**
 * Matches:
 * 1. Quoted paths (may include spaces): "C:\My Docs\book.pdf" or "/tmp/my file.txt"
 * 2. Unquoted Windows drive paths: C:\Users\foo\bar.txt or D:/proj/file.ts:12:4
 * 3. Unquoted POSIX paths: /var/log/syslog, ~/docs/report.pdf
 * 4. Relative paths with slashes: ./README.md, .\file.txt, src/App.tsx:42
 * 5. Bare filenames with letter-led extension (e.g. from `dir` / `ls`): package.json, report.pdf
 */
const TERMINAL_PATH_REGEX =
  /"((?:[A-Za-z]:[\\/]|\/|~\/|\.\.?[\\/])?[^"\r\n]+?\.[A-Za-z][A-Za-z0-9]{0,7})(?::\d+(?::\d+)?)?"|(?:^|[\s(\['`])((?:[A-Za-z]:[\\/]|~\/|\.\.?[\\/])[^\s"'<>|*?`()\[\]]+(?::\d+(?::\d+)?)?)|(?:^|[\s(\['`])((?:\/[A-Za-z0-9._-]+){2,}(?::\d+(?::\d+)?)?)|(?:^|[\s(\['`])((?:[A-Za-z0-9._-]+[\\/])+[A-Za-z0-9._-]+\.[A-Za-z][A-Za-z0-9]{0,7}(?::\d+(?::\d+)?)?)|(?:^|[\s(\['`])([A-Za-z0-9_][A-Za-z0-9._-]*\.[A-Za-z][A-Za-z0-9]{1,7}(?::\d+(?::\d+)?)?)/g;

const NON_FILE_DOMAIN_TLDS = new Set([
  'com', 'org', 'net', 'io', 'dev', 'app', 'gov', 'edu', 'co', 'pl', 'de', 'uk', 'fr', 'ai', 'gg',
]);

export function stripLineColAndQuotes(raw: string): string {
  let s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1);
  }
  s = s.replace(/[.,;]+$/, '');
  // Strip :line or :line:col suffix (preserve Windows drive letter like C:\)
  s = s.replace(/(?<=.{2}):\d+(?::\d+)?$/, '');
  return s;
}

export function detectTerminalFilePaths(lineText: string): DetectedTerminalPath[] {
  const results: DetectedTerminalPath[] = [];
  if (!lineText || lineText.trim().length === 0) return results;

  TERMINAL_PATH_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TERMINAL_PATH_REGEX.exec(lineText)) !== null) {
    const isBareFilename = Boolean(match[5]);
    const captured = match[1] || match[2] || match[3] || match[4] || match[5];
    if (!captured) continue;

    const matchOffsetInFull = match[0].indexOf(captured);
    const startIndex = match.index + matchOffsetInFull;
    const endIndex = startIndex + captured.length;

    // Skip anything that is part of an http(s):// or mailto/email token
    const leftContext = lineText.slice(Math.max(0, startIndex - 12), startIndex);
    if (/https?:\/\/\S*$/i.test(leftContext) || /@$/.test(leftContext)) {
      continue;
    }

    const cleanedPath = stripLineColAndQuotes(captured);
    if (cleanedPath.length < 3) continue;

    // For bare filenames (no slash/backslash), skip probable domains (example.com) and version strings
    if (isBareFilename) {
      const ext = cleanedPath.split('.').pop()?.toLowerCase() ?? '';
      if (NON_FILE_DOMAIN_TLDS.has(ext)) continue;
      if (/^v?\d+\.\d+/i.test(cleanedPath)) continue;
    }

    // Avoid overlapping with previous match
    if (results.length > 0 && startIndex < results[results.length - 1].endIndex) {
      continue;
    }

    results.push({
      rawMatch: captured,
      cleanedPath,
      startIndex,
      endIndex,
    });
  }

  return results;
}

/**
 * Infers the most recent working directory from visible terminal buffer lines
 * (supports CMD `C:\Users\foo>`, PowerShell `PS C:\Users\foo>`, Bash/ZSH `user@host:~/dir$`).
 */
export function inferCwdFromPromptLines(lines: string[]): string | undefined {
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;

    // PowerShell: "PS C:\Users\foo>" or CMD: "C:\Users\foo>"
    const winPrompt = line.match(/^(?:PS\s+)?([A-Za-z]:\\[^<>|"?*\r\n]*)>/);
    if (winPrompt?.[1]) {
      return winPrompt[1].trim();
    }

    // POSIX: "user@host:~/projects$" or "user@host:/var/www#"
    const posixPrompt = line.match(/:(~(?:\/[^\s$#]*)?|\/[^\s$#]*)\s*[$#]/);
    if (posixPrompt?.[1]) {
      return posixPrompt[1].trim();
    }
  }
  return undefined;
}
