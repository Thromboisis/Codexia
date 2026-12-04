import { getAuthHeaders } from './storageService';
import type {
  AiLookupMode,
  ChatMessage,
  ContextualSourceMatch,
  LoreIndexStatus,
  PendingLookupRequest,
  WikiPage,
} from '../types/wiki';

export interface AiChatResponse {
  status: 'final' | 'needs_approval';
  reply: string;
  lookupRequest?: PendingLookupRequest;
  matchedSources: ContextualSourceMatch[];
  totalPagesInWiki: number;
  estimatedCharsSent: number;
  fullWikiChars: number;
  providerLabel: string;
  model: string;
  lookupReason?: string;
  autoFetchedCount?: number;
}

export interface AiInlineResponse {
  rewrittenMarkdown: string;
  matchedSources: ContextualSourceMatch[];
}

export async function sendAiChat(params: {
  messages: ChatMessage[];
  currentPage: WikiPage | null;
  useFullWikiContext: boolean;
  lookupMode?: AiLookupMode;
  approvedPageIds?: string[];
  skipLookup?: boolean;
  model?: string;
}): Promise<AiChatResponse> {
  const cleanTurns = params.messages
    .filter((m) => !m.pendingLookup && m.content.trim().length > 0)
    .map((m) => ({ role: m.role, content: m.content }));

  const response = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      messages: cleanTurns,
      currentPageId: params.currentPage?.id || null,
      useFullWikiContext: params.useFullWikiContext,
      lookupMode: params.lookupMode || 'ask-first',
      approvedPageIds: params.approvedPageIds,
      skipLookup: params.skipLookup,
      model: params.model || undefined,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<AiChatResponse> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `AI request failed (${response.status})`);
  }

  if (data.status === 'needs_approval' && data.lookupRequest) {
    return {
      status: 'needs_approval',
      reply: '',
      lookupRequest: data.lookupRequest,
      matchedSources: data.matchedSources || [],
      totalPagesInWiki: data.totalPagesInWiki || 0,
      estimatedCharsSent: data.estimatedCharsSent || 0,
      fullWikiChars: data.fullWikiChars || 0,
      providerLabel: data.providerLabel || 'AI Co-Writer',
      model: data.model || '',
    };
  }

  if (!data.reply) {
    throw new Error('The AI provider returned an empty response.');
  }
  return {
    status: 'final',
    reply: data.reply,
    matchedSources: data.matchedSources || [],
    totalPagesInWiki: data.totalPagesInWiki || 0,
    estimatedCharsSent: data.estimatedCharsSent || 0,
    fullWikiChars: data.fullWikiChars || 0,
    providerLabel: data.providerLabel || 'AI Co-Writer',
    model: data.model || '',
    lookupReason: data.lookupReason,
    autoFetchedCount: data.autoFetchedCount,
  };
}

export async function requestAiInlineRewrite(params: {
  selectedText: string;
  surroundingContext?: string;
  instruction: string;
  currentPage: WikiPage | null;
  useFullWikiContext: boolean;
  model?: string;
}): Promise<AiInlineResponse> {
  const response = await fetch('/api/ai/inline', {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({
      selectedText: params.selectedText,
      surroundingContext: params.surroundingContext || undefined,
      instruction: params.instruction,
      currentPageId: params.currentPage?.id || null,
      currentPageTitle: params.currentPage?.title || 'Untitled Page',
      useFullWikiContext: params.useFullWikiContext,
      model: params.model || undefined,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<AiInlineResponse> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Inline rewrite failed (${response.status})`);
  }
  if (!data.rewrittenMarkdown) {
    throw new Error('The AI provider returned an empty rewrite.');
  }
  return {
    rewrittenMarkdown: data.rewrittenMarkdown,
    matchedSources: data.matchedSources || [],
  };
}

export async function fetchLoreIndexStatus(): Promise<LoreIndexStatus> {
  const response = await fetch('/api/index', {
    headers: getAuthHeaders(),
  });
  const data = (await response.json().catch(() => ({}))) as {
    status?: LoreIndexStatus;
    error?: string;
  };
  if (!response.ok || !data.status) {
    throw new Error(data.error || `Failed to load lore index (${response.status})`);
  }
  return data.status;
}

export async function refreshAiLoreIndex(force = false): Promise<{
  updatedCount: number;
  status: LoreIndexStatus;
}> {
  const response = await fetch('/api/index/refresh', {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ force }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    updatedCount?: number;
    status?: LoreIndexStatus;
    error?: string;
  };
  if (!response.ok || !data.status) {
    throw new Error(data.error || `Failed to refresh AI summaries (${response.status})`);
  }
  return {
    updatedCount: data.updatedCount || 0,
    status: data.status,
  };
}
