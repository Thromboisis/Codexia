import type { ChatMessage, WikiPage } from '../types/wiki';
import { getPagePathString } from './wikiUtils';

interface WikiContextPayloadItem {
  id: string;
  title: string;
  path: string;
  kind: string;
  content: string;
}

function buildContextPayload(pages: WikiPage[]): WikiContextPayloadItem[] {
  return pages.map((page) => ({
    id: page.id,
    title: page.title,
    path: getPagePathString(page.id, pages),
    kind: page.kind,
    content: page.plainText,
  }));
}

export async function sendGeminiChat(params: {
  messages: ChatMessage[];
  currentPage: WikiPage | null;
  allPages: WikiPage[];
  useFullWikiContext: boolean;
}): Promise<string> {
  const response = await fetch('/api/gemini/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: params.messages.map((m) => ({ role: m.role, content: m.content })),
      currentPage: params.currentPage
        ? {
            id: params.currentPage.id,
            title: params.currentPage.title,
            contentText: params.currentPage.plainText,
          }
        : undefined,
      wikiContext: params.useFullWikiContext ? buildContextPayload(params.allPages) : [],
      useFullWikiContext: params.useFullWikiContext,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as { reply?: string; error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Gemini request failed (${response.status})`);
  }
  if (!data.reply) {
    throw new Error('Gemini returned an empty response.');
  }
  return data.reply;
}

export async function requestGeminiInlineRewrite(params: {
  selectedText: string;
  instruction: string;
  currentPage: WikiPage | null;
  allPages: WikiPage[];
  useFullWikiContext: boolean;
}): Promise<string> {
  const response = await fetch('/api/gemini/inline', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      selectedText: params.selectedText,
      instruction: params.instruction,
      currentPageTitle: params.currentPage?.title || 'Untitled Page',
      wikiContext: params.useFullWikiContext ? buildContextPayload(params.allPages) : [],
      useFullWikiContext: params.useFullWikiContext,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    rewrittenMarkdown?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || `Inline rewrite failed (${response.status})`);
  }
  if (!data.rewrittenMarkdown) {
    throw new Error('Gemini returned an empty rewrite.');
  }
  return data.rewrittenMarkdown;
}
