import { extractLinkedPageIds, extractPlainText, sanitizeWikiHtml } from './wikiUtils';
import type {
  ActiveAiConfigInfo,
  PageKind,
  PageRevision,
  PageStyleSet,
  ServerConfigInfo,
  WikiPage,
  WorkspaceProfile,
} from '../types/wiki';

// In-memory session token (never stored in localStorage/sessionStorage)
let sessionToken = '';

export function setSessionToken(token: string): void {
  sessionToken = token;
}

export function getSessionToken(): string {
  return sessionToken;
}

export function clearSessionToken(): void {
  sessionToken = '';
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  return headers;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export async function fetchServerConfig(): Promise<ServerConfigInfo> {
  return apiRequest<ServerConfigInfo>('/api/config', { method: 'GET' });
}

export async function loginWithPassword(password: string): Promise<string> {
  const res = await apiRequest<{ ok: boolean; token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  setSessionToken(res.token || '');
  return res.token || '';
}

export interface LoadedWorkspacePayload {
  hasActiveProject: boolean;
  projectKey?: string;
  desktopManaged?: boolean;
  defaultTheme?: import('../types/wiki').ThemeId;
  customThemes?: import('../types/wiki').CustomThemeDefinition[];
  dataDir: string;
  dataDirLocked: boolean;
  envFilePath?: string;
  profile: WorkspaceProfile | null;
  pages: WikiPage[];
  ai: ActiveAiConfigInfo;
}

export async function loadLocalWorkspace(): Promise<LoadedWorkspacePayload> {
  return apiRequest<LoadedWorkspacePayload>('/api/workspace', { method: 'GET' });
}

export async function updateLocalWorkspaceStyles(params: {
  styleSets?: PageStyleSet[];
  defaultStyleSetId?: string;
}): Promise<WorkspaceProfile> {
  const res = await apiRequest<{ profile: WorkspaceProfile }>('/api/workspace/styles', {
    method: 'PUT',
    body: JSON.stringify(params),
  });
  return res.profile;
}

export async function createLocalPage(params: {
  id?: string;
  title: string;
  icon: string;
  kind: PageKind;
  parentId: string;
  order: number;
  contentHtml: string;
}): Promise<WikiPage> {
  const cleanHtml = sanitizeWikiHtml(params.contentHtml);
  const res = await apiRequest<{ page: WikiPage }>('/api/pages', {
    method: 'POST',
    body: JSON.stringify({
      ...params,
      contentHtml: cleanHtml,
      plainText: extractPlainText(cleanHtml),
      linkedPageIds: extractLinkedPageIds(cleanHtml),
    }),
  });
  return res.page;
}

export async function fetchLocalPage(pageId: string): Promise<WikiPage> {
  const res = await apiRequest<{ page: WikiPage }>(`/api/pages/${encodeURIComponent(pageId)}`, {
    method: 'GET',
  });
  return res.page;
}

export async function updateLocalPageContent(
  pageId: string,
  updates: {
    title?: string;
    icon?: string;
    contentHtml?: string;
    styleSetId?: string | null;
  }
): Promise<WikiPage> {
  const payload: Record<string, unknown> = {};
  if (updates.title !== undefined) payload.title = updates.title;
  if (updates.icon !== undefined) payload.icon = updates.icon;
  if (updates.styleSetId !== undefined) payload.styleSetId = updates.styleSetId;
  if (updates.contentHtml !== undefined) {
    const cleanHtml = sanitizeWikiHtml(updates.contentHtml);
    payload.contentHtml = cleanHtml;
    payload.plainText = extractPlainText(cleanHtml);
    payload.linkedPageIds = extractLinkedPageIds(cleanHtml);
  }
  const res = await apiRequest<{ page: WikiPage }>(`/api/pages/${encodeURIComponent(pageId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return res.page;
}

export async function reorderLocalPages(
  moves: Array<{ pageId: string; parentId: string; order: number }>
): Promise<void> {
  await apiRequest('/api/pages/reorder', {
    method: 'POST',
    body: JSON.stringify({ moves }),
  });
}

export async function deleteLocalPageTree(pageId: string, descendantIds: string[]): Promise<void> {
  await apiRequest(`/api/pages/${encodeURIComponent(pageId)}`, {
    method: 'DELETE',
    body: JSON.stringify({ descendantIds }),
  });
}

export async function fetchLocalRevisions(pageId: string): Promise<PageRevision[]> {
  const res = await apiRequest<{ revisions: PageRevision[] }>(
    `/api/pages/${encodeURIComponent(pageId)}/revisions`,
    { method: 'GET' }
  );
  return res.revisions;
}

export async function saveLocalRevision(
  pageId: string,
  title: string,
  contentHtml: string,
  summary: string
): Promise<PageRevision> {
  const res = await apiRequest<{ revision: PageRevision }>(
    `/api/pages/${encodeURIComponent(pageId)}/revisions`,
    {
      method: 'POST',
      body: JSON.stringify({
        title,
        contentHtml: sanitizeWikiHtml(contentHtml),
        summary,
      }),
    }
  );
  return res.revision;
}
