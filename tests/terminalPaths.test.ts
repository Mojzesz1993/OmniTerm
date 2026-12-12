import { describe, expect, it } from 'vitest';
import {
  detectTerminalFilePaths,
  inferCwdFromPromptLines,
} from '../src/shared/terminalPaths';

describe('Terminal Clickable File Paths', () => {
  it('detects Windows absolute paths, quoted paths with spaces, and :line:col suffixes', () => {
    const line =
      'Opened C:\\Users\\jan\\report.pdf and "D:\\Books\\My Book.epub" at src/App.tsx:42:10';
    const matches = detectTerminalFilePaths(line);
    expect(matches.map((m) => m.cleanedPath)).toEqual([
      'C:\\Users\\jan\\report.pdf',
      'D:\\Books\\My Book.epub',
      'src/App.tsx',
    ]);
  });

  it('detects POSIX paths and bare filenames from dir/ls output while ignoring URLs and domains', () => {
    const line =
      'See https://example.com/docs/index.html or /var/log/nginx.log and package.json (not google.com or v1.2.3)';
    const matches = detectTerminalFilePaths(line);
    expect(matches.map((m) => m.cleanedPath)).toEqual([
      '/var/log/nginx.log',
      'package.json',
    ]);
  });

  it('infers CWD from CMD, PowerShell, and POSIX prompt lines', () => {
    expect(
      inferCwdFromPromptLines(['Microsoft Windows', 'C:\\Users\\horganisciak\\Desktop>dir'])
    ).toBe('C:\\Users\\horganisciak\\Desktop');

    expect(
      inferCwdFromPromptLines(['PS D:\\Projects\\OmniTerm> ls'])
    ).toBe('D:\\Projects\\OmniTerm');

    expect(
      inferCwdFromPromptLines(['user@devbox:~/workspace/app$ ls -la'])
    ).toBe('~/workspace/app');
  });
});
