import fs from 'fs';
import os from 'os';
import path from 'path';
import { safeStorage } from 'electron';
import type {
  AiConfigPublic,
  AiConfigUpdate,
  AiGenerateRequest,
  AiGenerateResponse,
  AiProvider,
} from '../../shared/types';
import { SettingsStore } from '../settings/settingsStore';
import {
  DEFAULT_AI_BASE_URLS,
  DEFAULT_AI_MODELS,
  parseAiTerminalResponse,
  stripAnsi,
} from './aiHelpers';

interface StoredAiConfig {
  provider: AiProvider;
  model: string;
  baseUrl: string;
  includeTerminalContext: boolean;
}

export class AiManager {
  private configPath: string;
  private keyBlobPath: string;
  private settingsStore: SettingsStore;
  private config: StoredAiConfig;
  private terminalContext = new Map<string, string>();
  private readonly maxContextChars = 4000;

  constructor(userDataDir: string, settingsStore: SettingsStore) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.configPath = path.join(userDataDir, 'ai-config.json');
    this.keyBlobPath = path.join(userDataDir, 'ai-keys.bin');
    this.settingsStore = settingsStore;
    this.config = this.loadConfig();
  }

  private loadConfig(): StoredAiConfig {
    const fallback: StoredAiConfig = {
      provider: 'gemini',
      model: DEFAULT_AI_MODELS.gemini,
      baseUrl: DEFAULT_AI_BASE_URLS.gemini,
      includeTerminalContext: true,
    };
    if (!fs.existsSync(this.configPath)) return fallback;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
      const provider: AiProvider = parsed.provider || 'gemini';
      return {
        provider,
        model: parsed.model || DEFAULT_AI_MODELS[provider],
        baseUrl: parsed.baseUrl || DEFAULT_AI_BASE_URLS[provider],
        includeTerminalContext: parsed.includeTerminalContext ?? true,
      };
    } catch {
      return fallback;
    }
  }

  private saveConfigFile(): void {
    const tmp = `${this.configPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), 'utf8');
    fs.renameSync(tmp, this.configPath);
  }

  private loadApiKeys(): Partial<Record<AiProvider, string>> {
    if (!fs.existsSync(this.keyBlobPath)) return {};
    try {
      if (!safeStorage.isEncryptionAvailable()) return {};
      const blob = fs.readFileSync(this.keyBlobPath);
      const plain = safeStorage.decryptString(blob);
      const parsed = JSON.parse(plain);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private saveApiKeys(keys: Partial<Record<AiProvider, string>>): void {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error(
        'OS Keychain / DPAPI encryption (safeStorage) is unavailable; refusing to save API key in plaintext.'
      );
    }
    const encrypted = safeStorage.encryptString(JSON.stringify(keys));
    fs.writeFileSync(this.keyBlobPath, encrypted, { mode: 0o600 });
  }

  appendTerminalOutput(sessionId: string, rawData: string): void {
    const clean = stripAnsi(rawData);
    if (!clean) return;
    const prev = this.terminalContext.get(sessionId) ?? '';
    const combined = prev + clean;
    this.terminalContext.set(
      sessionId,
      combined.length > this.maxContextChars
        ? combined.slice(-this.maxContextChars)
        : combined
    );
  }

  clearTerminalContext(sessionId: string): void {
    this.terminalContext.delete(sessionId);
  }

  getPublicConfig(): AiConfigPublic {
    const keys = this.loadApiKeys();
    const hasKey = Boolean(keys[this.config.provider]?.trim());
    return {
      ...this.config,
      hasApiKey: this.config.provider === 'ollama' ? true : hasKey,
    };
  }

  saveConfig(update: AiConfigUpdate): AiConfigPublic {
    const nextProvider = update.provider ?? this.config.provider;
    const providerChanged = nextProvider !== this.config.provider;

    this.config = {
      provider: nextProvider,
      model:
        update.model !== undefined
          ? update.model.trim() || DEFAULT_AI_MODELS[nextProvider]
          : providerChanged
            ? DEFAULT_AI_MODELS[nextProvider]
            : this.config.model,
      baseUrl:
        update.baseUrl !== undefined
          ? update.baseUrl.trim() || DEFAULT_AI_BASE_URLS[nextProvider]
          : providerChanged
            ? DEFAULT_AI_BASE_URLS[nextProvider]
            : this.config.baseUrl,
      includeTerminalContext:
        update.includeTerminalContext ?? this.config.includeTerminalContext,
    };
    this.saveConfigFile();

    if (update.apiKey !== undefined) {
      const keys = this.loadApiKeys();
      if (update.apiKey.trim() === '') {
        delete keys[nextProvider];
      } else {
        keys[nextProvider] = update.apiKey.trim();
      }
      this.saveApiKeys(keys);
    }

    return this.getPublicConfig();
  }

  async listOllamaModels(baseUrl?: string): Promise<string[]> {
    const url = (baseUrl || this.config.baseUrl || DEFAULT_AI_BASE_URLS.ollama).replace(/\/+$/, '');
    const res = await fetch(`${url}/api/tags`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      throw new Error(`Ollama returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    return (data.models ?? [])
      .map((m) => m.name)
      .filter((n): n is string => Boolean(n));
  }

  private buildSystemPrompt(req: AiGenerateRequest): string {
    const locale = this.settingsStore.getSettings().locale;
    const langInstruction =
      locale === 'pl'
        ? 'Odpowiadaj zwięźle po polsku.'
        : 'Respond concisely in English.';

    const osInfo =
      req.sessionKind === 'ssh'
        ? 'Remote SSH server (most likely Linux/POSIX shell unless terminal context indicates otherwise)'
        : `${process.platform} (${os.release()})`;
    const shellInfo = req.shellName || (req.sessionKind === 'ssh' ? 'SSH shell' : 'System shell');

    let contextSection = '';
    if (this.config.includeTerminalContext && req.sessionId) {
      const recent = this.terminalContext.get(req.sessionId);
      if (recent && recent.trim()) {
        contextSection = `\nRecent terminal output (last lines):\n---\n${recent.slice(-2200)}\n---`;
      }
    }

    return [
      'You are OmniTerm AI, an expert command-line and DevOps assistant embedded directly inside a terminal.',
      langInstruction,
      `Target Environment: ${osInfo}`,
      `Active Shell: ${shellInfo}`,
      contextSection,
      '',
      'Always respond with valid JSON ONLY (no extra prose outside JSON) using this schema:',
      '{"explanation": "brief explanation", "command": "exact ready-to-run single-line command for the active shell, or empty string if only explaining", "isDangerous": false, "dangerReason": ""}',
      'Rules:',
      '- Make sure the command syntax strictly matches the Active Shell (e.g. PowerShell cmdlets for PowerShell, cmd syntax for CMD, POSIX bash/zsh for Linux/macOS/WSL/SSH).',
      '- Set isDangerous=true if the command deletes data, modifies partitions, stops services, resets git history, or alters critical system state.',
    ].join('\n');
  }

  async generate(req: AiGenerateRequest): Promise<AiGenerateResponse> {
    const prompt = req.prompt.trim();
    if (!prompt) {
      throw new Error('Prompt cannot be empty.');
    }

    const keys = this.loadApiKeys();
    const apiKey = keys[this.config.provider] || '';
    if (this.config.provider !== 'ollama' && !apiKey) {
      throw new Error(
        'Brak klucza API. Otwórz konfigurację AI w panelu bocznym i wpisz klucz API lub wybierz lokalną Ollamę.'
      );
    }

    const systemPrompt = this.buildSystemPrompt(req);
    const messages = [
      ...(req.history ?? []).slice(-8),
      { role: 'user' as const, content: prompt },
    ];

    let rawText = '';
    switch (this.config.provider) {
      case 'gemini':
        rawText = await this.callGemini(apiKey, systemPrompt, messages);
        break;
      case 'anthropic':
        rawText = await this.callAnthropic(apiKey, systemPrompt, messages);
        break;
      case 'ollama':
        rawText = await this.callOllama(systemPrompt, messages);
        break;
      case 'openai':
      case 'custom':
      default:
        rawText = await this.callOpenAiCompatible(apiKey, systemPrompt, messages);
        break;
    }

    return parseAiTerminalResponse(rawText);
  }

  private async callOpenAiCompatible(
    apiKey: string,
    systemPrompt: string,
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
  ): Promise<string> {
    const base = (this.config.baseUrl || DEFAULT_AI_BASE_URLS.openai).replace(/\/+$/, '');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: this.config.model,
        temperature: 0.2,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`API Error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? '';
  }

  private async callAnthropic(
    apiKey: string,
    systemPrompt: string,
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
  ): Promise<string> {
    const base = (this.config.baseUrl || DEFAULT_AI_BASE_URLS.anthropic).replace(/\/+$/, '');
    const res = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.config.model,
        max_tokens: 1024,
        temperature: 0.2,
        system: systemPrompt,
        messages,
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Anthropic Error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    return data.content?.map((c) => c.text ?? '').join('\n') ?? '';
  }

  private async callGemini(
    apiKey: string,
    systemPrompt: string,
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
  ): Promise<string> {
    const base = (this.config.baseUrl || DEFAULT_AI_BASE_URLS.gemini).replace(/\/+$/, '');
    const url = `${base}/models/${encodeURIComponent(this.config.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini Error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n') ?? '';
  }

  private async callOllama(
    systemPrompt: string,
    messages: Array<{ role: 'user' | 'assistant'; content: string }>
  ): Promise<string> {
    const base = (this.config.baseUrl || DEFAULT_AI_BASE_URLS.ollama).replace(/\/+$/, '');
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.config.model,
        stream: false,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Ollama Error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as { message?: { content?: string } };
    return data.message?.content ?? '';
  }
}
