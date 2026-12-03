import React, { useEffect, useState } from 'react';
import {
  ArrowUp,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  History,
  Loader2,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { browseHostDirectories } from '../lib/storageService';
import {
  formatRelativeTime,
  getPagePathString,
  htmlToMarkdown,
  sanitizeWikiHtml,
} from '../lib/wikiUtils';
import type {
  ActiveAiConfigInfo,
  DirectoryBrowseResult,
  PageRevision,
  ThemeMode,
  WikiPage,
} from '../types/wiki';

const EMOJI_CHOICES = [
  '📚', '🛡️', '⚔️', '🗺️', '⚙️', '💠', '✒️', '🏝️',
  '🏰', '📜', '🧭', '👑', '🐉', '⛵', '🔥', '🌙',
  '⭐', '🧪', '🕯️', '🏔️', '🌲', '🏛️', '⚖️', '🗝️',
  '🪙', '🪶', '🔮', '📖', '🌋', '🌊', '🦊', '📄',
];

export const EmojiPickerPopover: React.FC<{
  currentIcon: string;
  onSelect: (emoji: string) => void;
  onClose: () => void;
}> = ({ currentIcon, onSelect, onClose }) => {
  const [custom, setCustom] = useState(currentIcon);

  return (
    <div className="absolute left-0 top-full mt-2 z-40 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161b22] shadow-xl p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Page Icon
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-slate-400 hover:text-slate-600"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-8 gap-1 mb-2.5">
        {EMOJI_CHOICES.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              onSelect(emoji);
              onClose();
            }}
            className={`w-7 h-7 rounded-md flex items-center justify-center text-base hover:bg-slate-100 dark:hover:bg-slate-800 ${
              currentIcon === emoji ? 'bg-blue-50 dark:bg-blue-950/60 ring-1 ring-[#1a73e8]' : ''
            }`}
          >
            {emoji}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (custom.trim()) {
            onSelect(custom.trim().slice(0, 4));
            onClose();
          }
        }}
        className="flex gap-1.5"
      >
        <input
          type="text"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          placeholder="Any emoji…"
          className="flex-1 px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117]"
        />
        <button
          type="submit"
          className="px-2.5 py-1 text-xs font-medium bg-[#1a73e8] text-white rounded-md"
        >
          Set
        </button>
      </form>
    </div>
  );
};

interface RevisionHistoryModalProps {
  open: boolean;
  onClose: () => void;
  page: WikiPage | null;
  revisions: PageRevision[];
  onSaveSnapshot: (summary: string) => void;
  onRestoreRevision: (rev: PageRevision) => void;
}

export const RevisionHistoryModal: React.FC<RevisionHistoryModalProps> = ({
  open,
  onClose,
  page,
  revisions,
  onSaveSnapshot,
  onRestoreRevision,
}) => {
  const [selectedRev, setSelectedRev] = useState<PageRevision | null>(null);
  const [note, setNote] = useState('');

  if (!open || !page) return null;

  const activePreview = selectedRev || revisions[0] || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[1px]">
      <div className="w-full max-w-4xl max-h-[85vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1117] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#1a73e8] dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Revision History · {page.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161b22] flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Snapshot note (e.g., Before faction lore rewrite)…"
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
          />
          <button
            type="button"
            onClick={() => {
              onSaveSnapshot(note.trim() || 'Manual snapshot');
              setNote('');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] rounded-lg whitespace-nowrap min-h-[38px]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Snapshot Now</span>
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 overflow-y-auto p-3 space-y-1.5">
            {revisions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 p-3">
                No snapshots recorded yet for this page. Save a snapshot above or use inline AI
                rewrites to record automatic backups inside your project folder.
              </p>
            ) : (
              revisions.map((rev) => (
                <button
                  key={rev.id}
                  type="button"
                  onClick={() => setSelectedRev(rev)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    activePreview?.id === rev.id
                      ? 'border-[#1a73e8] bg-blue-50/70 dark:bg-blue-950/30'
                      : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {rev.summary}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                    <Clock className="w-3 h-3" />
                    <span>{formatRelativeTime(rev.createdAt)}</span>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="md:col-span-8 flex flex-col min-h-0 overflow-hidden">
            {activePreview ? (
              <>
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {activePreview.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {new Date(activePreview.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onRestoreRevision(activePreview);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] rounded-lg whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore This Version</span>
                  </button>
                </div>
                <div
                  className="flex-1 overflow-y-auto p-5 codexia-ai-prose text-sm text-slate-800 dark:text-slate-200"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeWikiHtml(activePreview.contentHtml),
                  }}
                />
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-500 p-6">
                Select a revision to preview its contents.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  workspaceName: string;
  dataDir: string;
  dataDirLocked: boolean;
  passwordProtected: boolean;
  envFilePath: string;
  aiInfo: ActiveAiConfigInfo | null;
  onReloadEnv: () => Promise<{
    ai: ActiveAiConfigInfo;
    envFilePath: string;
    envFileExists: boolean;
  }>;
  onRenameWorkspace: (name: string) => void;
  onChangeProjectFolder: (targetDir: string, copyExistingData: boolean) => Promise<void>;
  theme: ThemeMode;
  onToggleTheme: () => void;
  pages: WikiPage[];
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  workspaceName,
  dataDir,
  dataDirLocked,
  passwordProtected,
  envFilePath,
  aiInfo,
  onReloadEnv,
  onRenameWorkspace,
  onChangeProjectFolder,
  theme,
  onToggleTheme,
  pages,
}) => {
  const [nameInput, setNameInput] = useState(workspaceName);
  const [savedNotice, setSavedNotice] = useState(false);
  const [envReloading, setEnvReloading] = useState(false);
  const [envNotice, setEnvNotice] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null);

  // Project Folder Picker state
  const [folderInput, setFolderInput] = useState(dataDir);
  const [copyExisting, setCopyExisting] = useState(true);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderMessage, setFolderMessage] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browseData, setBrowseData] = useState<DirectoryBrowseResult | null>(null);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [desktopInfo, setDesktopInfo] = useState<{ configFile: string; port: number } | null>(null);

  const desktopBridge = typeof window !== 'undefined' ? window.codexiaDesktop : undefined;

  useEffect(() => {
    setNameInput(workspaceName);
  }, [workspaceName]);

  useEffect(() => {
    setFolderInput(dataDir);
  }, [dataDir]);

  useEffect(() => {
    if (!open || !desktopBridge?.isDesktop) return;
    let active = true;
    void desktopBridge.getDesktopInfo().then((info) => {
      if (active) setDesktopInfo(info);
    });
    return () => {
      active = false;
    };
  }, [open, desktopBridge]);

  if (!open) return null;

  const handleReloadEnvClick = async () => {
    if (envReloading) return;
    setEnvReloading(true);
    setEnvNotice(null);
    try {
      const res = await onReloadEnv();
      if (res.ai.configured) {
        setEnvNotice({
          kind: 'ok',
          text: `Reloaded .env — ${res.ai.providerLabel} (${res.ai.model}) is ready.`,
        });
      } else if (!res.envFileExists) {
        setEnvNotice({
          kind: 'warn',
          text: `No .env file found at ${res.envFilePath}.`,
        });
      } else {
        setEnvNotice({
          kind: 'warn',
          text: 'Reloaded .env, but no API key was detected yet. Check that the file is named ".env" (not ".env.txt") and has GEMINI_API_KEY=... with no leading #.',
        });
      }
    } catch (err) {
      setEnvNotice({
        kind: 'warn',
        text: err instanceof Error ? err.message : 'Failed to reload .env file.',
      });
    } finally {
      setEnvReloading(false);
    }
  };

  const handleNativeFolderPick = async () => {
    if (!desktopBridge?.pickFolder || folderBusy) return;
    setFolderError(null);
    setFolderMessage(null);
    try {
      const picked = await desktopBridge.pickFolder();
      if (!picked) return;
      setFolderInput(picked);
      setFolderBusy(true);
      await onChangeProjectFolder(picked, copyExisting);
      setFolderMessage('Project folder updated and loaded successfully.');
      setBrowserOpen(false);
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : 'Could not change project folder.');
    } finally {
      setFolderBusy(false);
    }
  };

  const loadDirectory = async (dir?: string) => {
    setBrowseLoading(true);
    setFolderError(null);
    try {
      const res = await browseHostDirectories(dir);
      setBrowseData(res);
      setFolderInput(res.currentDir);
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : 'Unable to browse folders.');
    } finally {
      setBrowseLoading(false);
    }
  };

  const applyFolderChange = async () => {
    if (!folderInput.trim() || folderBusy) return;
    setFolderBusy(true);
    setFolderError(null);
    setFolderMessage(null);
    try {
      await onChangeProjectFolder(folderInput.trim(), copyExisting);
      setFolderMessage('Project folder updated and loaded successfully.');
      setBrowserOpen(false);
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : 'Could not change project folder.');
    } finally {
      setFolderBusy(false);
    }
  };

  const triggerDownload = (filename: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportAsJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      workspaceName,
      pageCount: pages.length,
      pages,
    };
    const slug = workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'codexia-wiki';
    triggerDownload(
      `${slug}-backup.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  };

  const exportAsMarkdown = () => {
    const sections = pages.map((p) => {
      const pathStr = getPagePathString(p.id, pages);
      const mdBody = htmlToMarkdown(p.contentHtml);
      return `# ${p.icon ? `${p.icon} ` : ''}${p.title}\n\n*Path: ${pathStr}*\n\n${mdBody}`;
    });
    const fullDoc = `# ${workspaceName}\n\nExported on ${new Date().toLocaleString()} · ${pages.length} pages\n\n---\n\n${sections.join('\n\n---\n\n')}\n`;
    const slug = workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'codexia-wiki';
    triggerDownload(`${slug}-wiki.md`, fullDoc, 'text/markdown;charset=utf-8');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl max-h-[88vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1117] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Project Folder, AI Provider &amp; Export Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {/* 1. Local Project Folder Location (Google Drive / OneDrive / Local Disk) */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <FolderOpen className="w-4 h-4 text-[#1a73e8] dark:text-blue-400" />
                <span>Local Project Folder</span>
              </label>
              <div className="flex flex-wrap items-center gap-3">
                {desktopBridge?.isDesktop && dataDir && (
                  <button
                    type="button"
                    onClick={() => void desktopBridge.openPath(dataDir)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#1a73e8] dark:hover:text-blue-400"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in File Manager</span>
                  </button>
                )}
                {!dataDirLocked && desktopBridge?.isDesktop && (
                  <button
                    type="button"
                    disabled={folderBusy}
                    onClick={() => void handleNativeFolderPick()}
                    className="text-xs font-semibold text-[#1a73e8] dark:text-blue-400 hover:underline disabled:opacity-50"
                  >
                    Choose Folder (OS Picker)
                  </button>
                )}
                {!dataDirLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextOpen = !browserOpen;
                      setBrowserOpen(nextOpen);
                      if (nextOpen) void loadDirectory(folderInput);
                    }}
                    className="text-xs font-medium text-[#1a73e8] dark:text-blue-400 hover:underline"
                  >
                    {browserOpen ? 'Hide Folder Browser' : 'Browse Folders'}
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Every page and revision saves as an individual JSON file in this folder. Point it to
              a <strong>Google Drive</strong>, <strong>OneDrive</strong>, or <strong>Dropbox</strong>{' '}
              directory on your computer for automatic cloud backup and disaster recovery.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={folderInput}
                disabled={dataDirLocked}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder="~/Google Drive/CodexiaWiki or C:\Users\You\OneDrive\Codexia"
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161b22] text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
              />
              {!dataDirLocked && (
                <button
                  type="button"
                  disabled={folderBusy || !folderInput.trim() || folderInput.trim() === dataDir}
                  onClick={() => void applyFolderChange()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] disabled:opacity-50 rounded-lg min-h-[40px] whitespace-nowrap shrink-0"
                >
                  {folderBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Use Folder</span>
                </button>
              )}
            </div>

            {!dataDirLocked && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={copyExisting}
                  onChange={(e) => setCopyExisting(e.target.checked)}
                  className="rounded border-slate-300 text-[#1a73e8] focus:ring-[#1a73e8]"
                />
                <span>Copy current wiki pages &amp; revision history if target folder is empty</span>
              </label>
            )}

            {dataDirLocked && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Folder selection is locked via <code className="font-mono">LOCK_DATA_DIR=true</code>.
              </p>
            )}

            {/* Visual Directory Browser */}
            {browserOpen && !dataDirLocked && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161b22] p-3 space-y-2.5">
                {browseData && browseData.suggestedCloudDirs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 mr-1">Quick jump:</span>
                    {browseData.suggestedCloudDirs.map((shortcut) => (
                      <button
                        key={shortcut.fullPath}
                        type="button"
                        onClick={() => void loadDirectory(shortcut.fullPath)}
                        className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1117] hover:border-[#1a73e8] text-slate-700 dark:text-slate-200"
                      >
                        {shortcut.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    {browseData?.currentDir || folderInput}
                  </span>
                  {browseData?.parentDir && (
                    <button
                      type="button"
                      onClick={() => void loadDirectory(browseData.parentDir!)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
                    >
                      <ArrowUp className="w-3 h-3" />
                      <span>Up</span>
                    </button>
                  )}
                </div>

                {browseLoading ? (
                  <div className="py-4 text-center text-xs text-slate-500">Loading folders…</div>
                ) : (
                  <div className="max-h-44 overflow-y-auto space-y-0.5">
                    {browseData?.directories.length === 0 ? (
                      <p className="text-xs text-slate-500 py-2 px-1">
                        No subfolders here. You can append a new subfolder name to the path box above (e.g., <code className="font-mono">/CodexiaWiki</code>) and click Use Folder to create it.
                      </p>
                    ) : (
                      browseData?.directories.map((dir) => (
                        <button
                          key={dir.fullPath}
                          type="button"
                          onClick={() => void loadDirectory(dir.fullPath)}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{dir.name}</span>
                          </span>
                          {dir.hasCodexiaWiki && (
                            <span className="text-[11px] font-medium text-[#1a73e8] dark:text-blue-400 shrink-0">
                              Existing Wiki
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {folderMessage && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">{folderMessage}</p>
            )}
            {folderError && (
              <p className="text-xs text-red-600 dark:text-red-400">{folderError}</p>
            )}
          </section>

          {/* 2. Workspace Name & Theme */}
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-8 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Workspace Title
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161b22] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (nameInput.trim()) {
                      onRenameWorkspace(nameInput.trim());
                      setSavedNotice(true);
                      setTimeout(() => setSavedNotice(false), 1800);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] rounded-lg min-h-[40px]"
                >
                  {savedNotice ? 'Saved' : 'Save'}
                </button>
              </div>
            </div>

            <div className="sm:col-span-4">
              <button
                type="button"
                onClick={onToggleTheme}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
              </button>
            </div>
          </section>

          {/* 3. AI-Agnostic Universal Configuration Status */}
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-[#1a73e8] dark:text-blue-400" />
              <span>AI Co-Writer Configuration (AI-Agnostic)</span>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161b22] p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Active Provider</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {aiInfo?.providerLabel || 'Google Gemini (Default)'}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Active Model</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {aiInfo?.model || 'gemini-4-hydrogen'}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">API Key Status</span>
                <span
                  className={`font-medium ${
                    aiInfo?.configured
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {aiInfo?.configured ? 'Configured & Ready' : 'Not Detected Yet'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-200 dark:border-slate-800 leading-relaxed">
                Uses Google Gemini by default, or works with any <strong>OpenAI-compatible</strong>{' '}
                platform (OpenAI, OpenRouter, Ollama, LM Studio, Groq, etc.) by setting{' '}
                <code className="font-mono">AI_BASE_URL</code>,{' '}
                <code className="font-mono">AI_MODEL</code>, and{' '}
                <code className="font-mono">AI_API_KEY</code> in your <code className="font-mono">.env</code> file.
                Changes saved to <code className="font-mono">.env</code> hot-reload automatically without restarting.
              </p>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Active <code className="font-mono">.env</code> File Being Watched:
                  </div>
                  <div className="font-mono text-[11px] text-slate-700 dark:text-slate-200 break-all">
                    {desktopInfo?.configFile || envFilePath || '.env'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={envReloading}
                    onClick={() => void handleReloadEnvClick()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1a73e8] hover:bg-[#155ec2] disabled:opacity-50 text-white whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${envReloading ? 'animate-spin' : ''}`} />
                    <span>{envReloading ? 'Reloading…' : 'Reload .env Now'}</span>
                  </button>

                  {desktopBridge?.isDesktop && (
                    <button
                      type="button"
                      onClick={() => void desktopBridge.openConfigFile()}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1117] hover:border-[#1a73e8] text-slate-800 dark:text-slate-100 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Desktop .env Folder</span>
                    </button>
                  )}
                </div>

                {envNotice && (
                  <p
                    className={`text-[11px] leading-relaxed ${
                      envNotice.kind === 'ok'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {envNotice.text}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* 4. Self-Hosting Access Lock Status */}
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs">
            <ShieldCheck className="w-4 h-4 text-[#1a73e8] dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Self-Hosting Access Protection:{' '}
              </span>
              {passwordProtected
                ? 'Active — workspace requires your APP_PASSWORD before loading or modifying pages.'
                : 'Currently open for local use. Before forwarding port 3000 to the internet, set APP_PASSWORD (and optionally LOCK_DATA_DIR=true) in your .env file.'}
            </div>
          </section>

          {/* 5. Export Workspace Backup */}
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-[#1a73e8] dark:text-blue-400" />
                <span>Export Workspace Snapshot</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Download a portable archive of all {pages.length} collections and pages.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={exportAsMarkdown}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161b22] hover:border-[#1a73e8] text-slate-800 dark:text-slate-100 transition-colors min-h-[44px]"
              >
                <FileText className="w-4 h-4 text-[#1a73e8] dark:text-blue-400" />
                <span>Export to Markdown (.md)</span>
              </button>
              <button
                type="button"
                onClick={exportAsJson}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161b22] hover:border-[#1a73e8] text-slate-800 dark:text-slate-100 transition-colors min-h-[44px]"
              >
                <FileJson className="w-4 h-4 text-[#1a73e8] dark:text-blue-400" />
                <span>Export to JSON (.json)</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
