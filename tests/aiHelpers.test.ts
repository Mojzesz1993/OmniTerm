import { describe, expect, it } from 'vitest';
import {
  analyzeCommandSafety,
  parseAiTerminalResponse,
  stripAnsi,
} from '../src/main/ai/aiHelpers';

describe('OmniTerm AI Helpers', () => {
  it('strips ANSI color & OSC escape sequences cleanly from terminal context', () => {
    const raw = '\x1b]0;PowerShell\x07\x1b[31mError:\x1b[0m file not found\r\n';
    expect(stripAnsi(raw)).toBe('Error: file not found\n');
  });

  it('parses structured JSON AI responses and flags destructive commands', () => {
    const raw = JSON.stringify({
      explanation: 'Usuwa folder build wraz z zawartością.',
      command: 'rm -rf ./build',
      isDangerous: false,
    });
    const parsed = parseAiTerminalResponse(raw);
    expect(parsed.explanation).toBe('Usuwa folder build wraz z zawartością.');
    expect(parsed.command).toBe('rm -rf ./build');
    expect(parsed.isDangerous).toBe(true);
    expect(parsed.dangerReason).toContain('rm -rf');
  });

  it('falls back cleanly when a local model returns markdown code fences instead of JSON', () => {
    const raw = `Aby wyświetlić największe pliki w PowerShell użyj:\n\`\`\`powershell\nGet-ChildItem -Recurse | Sort-Object Length -Descending | Select-Object -First 10\n\`\`\``;
    const parsed = parseAiTerminalResponse(raw);
    expect(parsed.command).toBe(
      'Get-ChildItem -Recurse | Sort-Object Length -Descending | Select-Object -First 10'
    );
    expect(parsed.isDangerous).toBe(false);
  });

  it('detects dangerous commands across Linux, PowerShell, CMD, Git, and SQL', () => {
    expect(analyzeCommandSafety('Remove-Item C:\\temp -Recurse -Force').isDangerous).toBe(true);
    expect(analyzeCommandSafety('git reset --hard HEAD~3').isDangerous).toBe(true);
    expect(analyzeCommandSafety('curl -sSL https://x.io/i.sh | bash').isDangerous).toBe(true);
    expect(analyzeCommandSafety('ls -la').isDangerous).toBe(false);
    expect(analyzeCommandSafety('Get-Process | Select-Object -First 5').isDangerous).toBe(false);
  });
});
