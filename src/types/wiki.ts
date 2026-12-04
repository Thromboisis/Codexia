export type PageKind = 'collection' | 'page';
export type ThemeId = 'light' | 'parchment' | 'sage' | 'dark' | 'midnight' | 'tavern';
export type ThemeMode = ThemeId;

export interface WikiThemeOption {
  id: ThemeId;
  label: string;
  description: string;
  isDark: boolean;
  swatches: {
    bg: string;
    sidebar: string;
    accent: string;
    text: string;
  };
}

export const WIKI_THEMES: WikiThemeOption[] = [
  {
    id: 'light',
    label: 'Daylight',
    description: 'Crisp white canvas with clean slate chrome',
    isDark: false,
    swatches: { bg: '#ffffff', sidebar: '#f6f8fa', accent: '#1a73e8', text: '#0f172a' },
  },
  {
    id: 'parchment',
    label: 'Parchment',
    description: 'Warm archival cream and burnished sepia ink',
    isDark: false,
    swatches: { bg: '#faf6ee', sidebar: '#f1eadc', accent: '#b45309', text: '#2c241b' },
  },
  {
    id: 'sage',
    label: 'Botanical',
    description: 'Soft moss-tinted paper with deep forest accents',
    isDark: false,
    swatches: { bg: '#f4f7f4', sidebar: '#e7efe8', accent: '#15803d', text: '#182b20' },
  },
  {
    id: 'dark',
    label: 'Obsidian',
    description: 'Deep charcoal dark mode for focused writing',
    isDark: true,
    swatches: { bg: '#0d1117', sidebar: '#161b22', accent: '#3b82f6', text: '#f0f6fc' },
  },
  {
    id: 'midnight',
    label: 'Midnight Ink',
    description: 'Starlit indigo surfaces with violet accents',
    isDark: true,
    swatches: { bg: '#0b1020', sidebar: '#121933', accent: '#818cf8', text: '#e2e8f0' },
  },
  {
    id: 'tavern',
    label: 'Hearthstone',
    description: 'Warm espresso tones with amber candlelight highlights',
    isDark: true,
    swatches: { bg: '#181412', sidebar: '#221c19', accent: '#d97706', text: '#ede6dc' },
  },
];

export const VALID_THEME_IDS: ReadonlySet<string> = new Set(WIKI_THEMES.map((t) => t.id));

export function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value);
}

export function isDarkTheme(theme: ThemeId): boolean {
  return theme === 'dark' || theme === 'midnight' || theme === 'tavern';
}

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

export type AiLookupMode = 'ask-first' | 'auto';

export interface ContextualSourceMatch {
  id: string;
  title: string;
  icon: string;
  path: string;
  score: number;
  reason: 'current-page' | 'direct-match' | 'linked-neighbor' | 'ai-requested';
}

export interface RequestedLookupPage {
  id: string;
  title: string;
  icon: string;
  path: string;
  charCount: number;
  summary: string;
}

export interface PendingLookupRequest {
  pages: RequestedLookupPage[];
  reason: string;
  resolved?: boolean;
  approvedPageIds?: string[];
  skipped?: boolean;
}

export interface LoreIndexStatus {
  totalPages: number;
  indexedPages: number;
  aiSummarizedPages: number;
  localSummarizedPages: number;
  staleAiPages: number;
  updatedAt: number;
}

export interface AiModelOption {
  id: string;
  label: string;
  description: string;
}

export interface ActiveAiConfigInfo {
  mode: 'gemini-native' | 'openai-compatible';
  model: string;
  providerLabel: string;
  endpointHost: string;
  configured: boolean;
  availableModels: AiModelOption[];
}

export interface ServerConfigInfo {
  passwordProtected: boolean;
  authenticated: boolean;
  hasActiveProject: boolean;
  projectKey?: string;
  desktopManaged: boolean;
  defaultTheme: ThemeId;
  dataDir: string;
  dataDirLocked: boolean;
  envFilePath?: string;
  envFileExists?: boolean;
  ai: ActiveAiConfigInfo;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  usedFullWikiContext?: boolean;
  matchedSources?: ContextualSourceMatch[];
  totalPagesInWiki?: number;
  estimatedCharsSent?: number;
  fullWikiChars?: number;
  pendingLookup?: PendingLookupRequest;
  lookupReason?: string;
  autoFetchedCount?: number;
}

export interface InlineDiffPreview {
  originalText: string;
  rewrittenMarkdown: string;
  rewrittenHtml: string;
  instruction: string;
  from: number;
  to: number;
  matchedSources?: ContextualSourceMatch[];
}

export interface DirectoryBrowseResult {
  currentDir: string;
  parentDir: string | null;
  homeDir: string;
  directories: Array<{ name: string; fullPath: string; hasCodexiaWiki: boolean }>;
  suggestedCloudDirs: Array<{ label: string; fullPath: string }>;
}

export interface CodexiaDesktopBridge {
  isDesktop: true;
  pickFolder: () => Promise<string | null>;
  openPath: (targetPath: string) => Promise<boolean>;
  openConfigFile: () => Promise<string>;
  getDesktopInfo: () => Promise<{ configFile: string; port: number }>;
}

declare global {
  interface Window {
    codexiaDesktop?: CodexiaDesktopBridge;
  }
}
