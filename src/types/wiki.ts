export type PageKind = 'collection' | 'page';
export type AuthMode = 'loading' | 'signed-out' | 'firebase' | 'guest';
export type ThemeMode = 'light' | 'dark';

// Verbatim blueprint constraints synchronized with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  MAX_ID_LEN: 128,
  MAX_WORKSPACE_NAME_LEN: 120,
  MAX_TITLE_LEN: 200,
  MAX_ICON_LEN: 16,
  MAX_HTML_LEN: 500000,
  MAX_PLAIN_TEXT_LEN: 200000,
  MAX_LINKED_IDS: 200,
  MAX_REVISION_SUMMARY_LEN: 200,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
} as const;

export interface WorkspaceProfile {
  ownerId: string;
  workspaceName: string;
  seeded: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WikiPage {
  id: string;
  ownerId: string;
  title: string;
  icon: string;
  kind: PageKind;
  parentId: string; // "" for root level
  order: number;
  contentHtml: string;
  plainText: string;
  linkedPageIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface PageRevision {
  id: string;
  pageId: string;
  ownerId: string;
  title: string;
  contentHtml: string;
  summary: string;
  createdAt: number;
}

export interface WikiTreeNode {
  page: WikiPage;
  children: WikiTreeNode[];
  depth: number;
}

export interface HeaderColorPreset {
  id: string;
  label: string;
  bg: string;
  text: string;
  swatchClass: string;
}

export const TABLE_HEADER_PRESETS: HeaderColorPreset[] = [
  {
    id: 'royal-blue',
    label: 'Royal Blue',
    bg: '#1a73e8',
    text: '#ffffff',
    swatchClass: 'bg-[#1a73e8]',
  },
  {
    id: 'slate',
    label: 'Slate',
    bg: '#334155',
    text: '#ffffff',
    swatchClass: 'bg-slate-700',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    bg: '#059669',
    text: '#ffffff',
    swatchClass: 'bg-emerald-600',
  },
  {
    id: 'crimson',
    label: 'Crimson',
    bg: '#dc2626',
    text: '#ffffff',
    swatchClass: 'bg-red-600',
  },
  {
    id: 'amber',
    label: 'Amber',
    bg: '#d97706',
    text: '#ffffff',
    swatchClass: 'bg-amber-600',
  },
  {
    id: 'clear',
    label: 'Clear',
    bg: 'clear',
    text: '',
    swatchClass: 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600',
  },
];

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  usedFullWikiContext?: boolean;
}

export interface InlineRewriteRequest {
  selectedText: string;
  from: number;
  to: number;
}

export interface InlineDiffPreview {
  originalText: string;
  rewrittenMarkdown: string;
  rewrittenHtml: string;
  instruction: string;
  from: number;
  to: number;
}
