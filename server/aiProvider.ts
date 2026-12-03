import { GoogleGenAI } from '@google/genai';

export interface AiChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ActiveAiConfigInfo {
  mode: 'gemini-native' | 'openai-compatible';
  model: string;
  providerLabel: string;
  endpointHost: string;
  configured: boolean;
}

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

function isOpenAiCompatibleMode(): boolean {
  return Boolean(process.env.AI_BASE_URL && process.env.AI_BASE_URL.trim());
}

export function getActiveAiInfo(): ActiveAiConfigInfo {
  if (isOpenAiCompatibleMode()) {
    const rawUrl = (process.env.AI_BASE_URL || '').trim();
    let host = rawUrl;
    try {
      host = new URL(rawUrl).host;
    } catch {
      // keep raw string
    }
    const model = (process.env.AI_MODEL || 'gpt-4o-mini').trim();
    const isLocalHost =
      host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('0.0.0.0');
    const hasKey = Boolean(
      (process.env.AI_API_KEY && process.env.AI_API_KEY.trim()) ||
        (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim())
    );
    return {
      mode: 'openai-compatible',
      model,
      providerLabel: isLocalHost ? `Local OpenAI-Compatible (${host})` : `OpenAI-Compatible (${host})`,
      endpointHost: host,
      configured: isLocalHost || hasKey,
    };
  }

  const model = (process.env.AI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  return {
    mode: 'gemini-native',
    model,
    providerLabel: 'Google Gemini (Default)',
    endpointHost: 'generativelanguage.googleapis.com',
    configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Set GEMINI_API_KEY in your .env file (or configure AI_BASE_URL + AI_MODEL for another OpenAI-compatible provider).'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callOpenAiCompatibleEndpoint(params: {
  systemInstruction: string;
  messages: AiChatTurn[];
}): Promise<string> {
  const rawBaseUrl = (process.env.AI_BASE_URL || '').trim().replace(/\/+$/, '');
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawBaseUrl);
  } catch {
    throw new Error('AI_BASE_URL in .env is not a valid URL.');
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('AI_BASE_URL must use http:// or https://.');
  }

  const endpoint = rawBaseUrl.endsWith('/chat/completions')
    ? rawBaseUrl
    : `${rawBaseUrl}/chat/completions`;
  const model = (process.env.AI_MODEL || 'gpt-4o-mini').trim();
  const apiKey = (process.env.AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const payload = {
    model,
    messages: [
      { role: 'system', content: params.systemInstruction },
      ...params.messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
    ],
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const bodyText = await response.text();
  if (!response.ok) {
    let errMsg = `AI provider error (${response.status})`;
    try {
      const parsedErr = JSON.parse(bodyText) as { error?: { message?: string } | string };
      if (typeof parsedErr.error === 'string') errMsg = parsedErr.error;
      else if (parsedErr.error?.message) errMsg = parsedErr.error.message;
    } catch {
      if (bodyText) errMsg = `${errMsg}: ${bodyText.slice(0, 240)}`;
    }
    throw new Error(errMsg);
  }

  const data = JSON.parse(bodyText) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content;
  if (typeof rawContent === 'string' && rawContent.trim()) {
    return rawContent.trim();
  }
  if (Array.isArray(rawContent)) {
    const joined = rawContent
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
    if (joined) return joined;
  }
  throw new Error('The configured AI provider returned an empty response.');
}

export async function generateAiCompletion(params: {
  systemInstruction: string;
  messages: AiChatTurn[];
}): Promise<string> {
  if (isOpenAiCompatibleMode()) {
    return callOpenAiCompatibleEndpoint(params);
  }

  const ai = getGeminiClient();
  const model = (process.env.AI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  const contents = params.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: params.systemInstruction,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return text;
}

export function formatAiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('is not configured')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('401') || raw.includes('403')) {
    return {
      status: 403,
      message: 'AI API key was rejected. Check your GEMINI_API_KEY or AI_API_KEY in .env (or Settings > Secrets).',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'AI rate limit or quota exceeded. Please try again shortly.',
    };
  }
  return { status: 500, message: raw || 'Unexpected error contacting AI provider.' };
}
