import { extractLinkedPageIds, extractPlainText, sanitizeWikiHtml } from './wikiUtils';
import type {
  ActiveAiConfigInfo,
  DirectoryBrowseResult,
  PageKind,
  PageRevision,
  ServerConfigInfo,
  WikiPage,
  WorkspaceProfile,
} from '../types/wiki';

// In-memory session token (never stored in localStorage/sessionStorage)
let sessionToken = '';

export function setSessionToken(token: string): void {
  sessionToken = token;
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

export async function reloadServerEnv(): Promise<{
  ok: boolean;
  envFilePath: string;
  envFileExists: boolean;
  passwordProtected: boolean;
  dataDirLocked: boolean;
  ai: ActiveAiConfigInfo;
}> {
  return apiRequest('/api/config/reload-env', { method: 'POST' });
}

export async function loginWithPassword(password: string): Promise<string> {
  const res = await apiRequest<{ ok: boolean; token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  setSessionToken(res.token || '');
  return res.token || '';
}

export async function loadLocalWorkspace(): Promise<{
  dataDir: string;
  dataDirLocked: boolean;
  envFilePath?: string;
  profile: WorkspaceProfile;
  pages: WikiPage[];
  ai: ActiveAiConfigInfo;
}> {
  return apiRequest('/api/workspace', { method: 'GET' });
}

export async function updateLocalWorkspaceName(workspaceName: string): Promise<WorkspaceProfile> {
  const res = await apiRequest<{ profile: WorkspaceProfile }>('/api/workspace/meta', {
    method: 'PUT',
    body: JSON.stringify({ workspaceName }),
  });
  return res.profile;
}

export async function browseHostDirectories(dir?: string): Promise<DirectoryBrowseResult> {
  const query = dir ? `?dir=${encodeURIComponent(dir)}` : '';
  return apiRequest<DirectoryBrowseResult>(`/api/fs/browse${query}`, { method: 'GET' });
}

export async function switchProjectFolder(params: {
  targetDir: string;
  copyExistingData: boolean;
}): Promise<{
  dataDir: string;
  profile: WorkspaceProfile;
  pages: WikiPage[];
  copiedCount: number;
}> {
  return apiRequest('/api/workspace/folder', {
    method: 'POST',
    body: JSON.stringify(params),
  });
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

export async function updateLocalPageContent(
  pageId: string,
  updates: {
    title?: string;
    icon?: string;
    contentHtml?: string;
  }
): Promise<WikiPage> {
  const payload: Record<string, unknown> = {};
  if (updates.title !== undefined) payload.title = updates.title;
  if (updates.icon !== undefined) payload.icon = updates.icon;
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
