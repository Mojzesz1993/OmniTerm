import type { AiGenerateResponse, AiProvider } from '../../shared/types';

export const DEFAULT_AI_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
  ollama: 'qwen2.5-coder:7b',
  custom: 'gpt-4o-mini',
};

export const DEFAULT_AI_BASE_URLS: Record<AiProvider, string> = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  ollama: 'http://127.0.0.1:11434',
  custom: 'http://127.0.0.1:1234/v1',
};

/**
 * Strips ANSI escape codes (CSI, OSC, control chars) so terminal output
 * sent as LLM context is clean and token-efficient.
 */
export function stripAnsi(text: string): string {
  return text
    // OSC sequences (e.g. window title)
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    // CSI sequences (colors, cursor movement)
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    // Other 2-byte ESC sequences
    .replace(/\x1b[@-Z\\-_]/g, '')
    .replace(/\r/g, '');
}

const DANGER_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  { regex: /\brm\s+-[^\s]*r[^\s]*f|\brm\s+-rf\b|\brm\s+-fr\b/i, reason: 'Recursive force delete (rm -rf)' },
  { regex: /\bremove-item\b[^\n]*(-recurse|-r)\b[^\n]*(-force|-f)\b/i, reason: 'PowerShell recursive force delete' },
  { regex: /\b(del|erase|rmdir|rd)\b[^\n]*\/[sqf]/i, reason: 'Windows recursive/quiet delete' },
  { regex: /\b(mkfs|fdisk|parted|diskpart|format\s+[a-z]:)\b/i, reason: 'Disk formatting / partitioning' },
  { regex: /\bdd\s+if=[^\n]*of=\/dev\//i, reason: 'Raw disk overwrite (dd)' },
  { regex: /\b(shutdown|reboot|poweroff|halt|init\s+0|stop-computer|restart-computer)\b/i, reason: 'System shutdown or reboot' },
  { regex: /\bchmod\s+-R\s+777\s+\//i, reason: 'Recursive insecure permissions on root' },
  { regex: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, reason: 'Fork bomb' },
  { regex: /\b(drop\s+database|drop\s+table|truncate\s+table)\b/i, reason: 'Destructive SQL operation' },
  { regex: /\bgit\s+push\b[^\n]*--force|\bgit\s+reset\s+--hard\b/i, reason: 'Destructive Git history overwrite' },
  { regex: /\bcurl\b[^\n]*\|\s*(sh|bash|zsh|pwsh|powershell)\b/i, reason: 'Piping remote script directly into shell' },
];

export function analyzeCommandSafety(command?: string): {
  isDangerous: boolean;
  dangerReason?: string;
} {
  if (!command || !command.trim()) {
    return { isDangerous: false };
  }
  for (const rule of DANGER_PATTERNS) {
    if (rule.regex.test(command)) {
      return { isDangerous: true, dangerReason: rule.reason };
    }
  }
  return { isDangerous: false };
}

/**
 * Parses LLM output into structured { explanation, command, isDangerous, dangerReason }.
 * Supports strict JSON responses as well as resilient fallback for fenced markdown blocks.
 */
export function parseAiTerminalResponse(rawText: string): AiGenerateResponse {
  const trimmed = rawText.trim();

  // 1. Try direct JSON or JSON inside ```json ... ```
  const jsonFence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidateJson = jsonFence ? jsonFence[1].trim() : trimmed;

  if (candidateJson.startsWith('{') && candidateJson.endsWith('}')) {
    try {
      const parsed = JSON.parse(candidateJson) as {
        explanation?: string;
        command?: string | null;
        dangerReason?: string | null;
        isDangerous?: boolean;
      };
      const command =
        typeof parsed.command === 'string' && parsed.command.trim().length > 0
          ? parsed.command.trim()
          : undefined;
      const safety = analyzeCommandSafety(command);
      const isDangerous = Boolean(parsed.isDangerous) || safety.isDangerous;
      const dangerReason = safety.dangerReason || parsed.dangerReason || undefined;
      return {
        explanation:
          (typeof parsed.explanation === 'string' && parsed.explanation.trim()) ||
          (command ? 'Gotowe polecenie:' : trimmed),
        command,
        isDangerous,
        dangerReason,
      };
    } catch {
      // Fall through to markdown extraction
    }
  }

  // 2. Fallback: extract first shell/code fence from markdown
  const codeBlockMatch = trimmed.match(
    /```(?:bash|sh|zsh|powershell|pwsh|ps1|cmd|bat|shell|console)?\s*\n([\s\S]*?)```/i
  );
  if (codeBlockMatch) {
    const command = codeBlockMatch[1].trim();
    const explanation = trimmed.replace(codeBlockMatch[0], '').trim() || 'Proponowane polecenie:';
    const safety = analyzeCommandSafety(command);
    return {
      explanation,
      command: command || undefined,
      isDangerous: safety.isDangerous,
      dangerReason: safety.dangerReason,
    };
  }

  return {
    explanation: trimmed,
    isDangerous: false,
  };
}
