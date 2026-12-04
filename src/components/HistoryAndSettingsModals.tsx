import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  FileJson,
  FileText,
  History,
  Palette,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  formatRelativeTime,
  getPagePathString,
  htmlToMarkdown,
  sanitizeWikiHtml,
} from '../lib/wikiUtils';
import {
  WIKI_THEMES,
  type PageRevision,
  type ThemeId,
  type WikiPage,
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
  onRenameWorkspace: (name: string) => void;
  theme: ThemeId;
  serverDefaultTheme: ThemeId;
  hasCustomTheme: boolean;
  onSelectTheme: (theme: ThemeId) => void;
  onResetThemeToDefault: () => void;
  pages: WikiPage[];
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  workspaceName,
  onRenameWorkspace,
  theme,
  serverDefaultTheme,
  hasCustomTheme,
  onSelectTheme,
  onResetThemeToDefault,
  pages,
}) => {
  const [nameInput, setNameInput] = useState(workspaceName);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setNameInput(workspaceName);
  }, [workspaceName]);

  if (!open) return null;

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

  const defaultThemeLabel =
    WIKI_THEMES.find((t) => t.id === serverDefaultTheme)?.label || 'Daylight';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl max-h-[88vh] rounded-2xl border cx-canvas cx-border shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b cx-border flex items-center justify-between shrink-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Workspace &amp; Theme Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {/* 1. Theme Selection (Cached per browser, falls back to server default) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Palette className="w-4 h-4 text-[var(--cx-accent)]" />
                <span>Appearance &amp; Theme</span>
              </div>
              {hasCustomTheme ? (
                <button
                  type="button"
                  onClick={onResetThemeToDefault}
                  className="text-xs font-medium text-[var(--cx-link)] hover:underline"
                >
                  Use Server Default ({defaultThemeLabel})
                </button>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Following server default ({defaultThemeLabel})
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Your theme selection is saved locally in this browser, so every reader can pick the
              look they prefer without changing it for anyone else.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {WIKI_THEMES.map((option) => {
                const isSelected = theme === option.id;
                const isServerDefault = serverDefaultTheme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onSelectTheme(option.id)}
                    className={`text-left p-3 rounded-xl border transition-all flex items-start gap-3 ${
                      isSelected
                        ? 'border-[var(--cx-accent)] ring-2 ring-[var(--cx-accent)]/25 cx-surface'
                        : 'cx-border hover:border-[var(--cx-accent)]/60'
                    }`}
                  >
                    {/* Live Mini Swatch Preview */}
                    <div
                      className="w-11 h-9 rounded-lg border border-black/10 dark:border-white/10 overflow-hidden flex shrink-0 mt-0.5 shadow-xs"
                      style={{ backgroundColor: option.swatches.bg }}
                      aria-hidden="true"
                    >
                      <div
                        className="w-3.5 h-full border-r border-black/10"
                        style={{ backgroundColor: option.swatches.sidebar }}
                      />
                      <div className="flex-1 p-1.5 flex flex-col justify-between">
                        <div
                          className="h-1.5 w-4 rounded-full"
                          style={{ backgroundColor: option.swatches.accent }}
                        />
                        <div
                          className="h-1 w-full rounded-full opacity-35"
                          style={{ backgroundColor: option.swatches.text }}
                        />
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {option.label}
                        </span>
                        {isSelected ? (
                          <Check className="w-3.5 h-3.5 text-[var(--cx-accent)] shrink-0" />
                        ) : isServerDefault ? (
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                            Default
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {option.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Workspace Title */}
          <section className="pt-4 border-t cx-border space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Workspace Title
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="flex-1 px-3 py-2 text-sm rounded-lg border cx-border cx-surface text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--cx-accent)]"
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
                className="px-4 py-2 text-xs font-semibold cx-accent-btn rounded-lg min-h-[40px]"
              >
                {savedNotice ? 'Saved' : 'Save'}
              </button>
            </div>
          </section>

          {/* 3. Export Workspace Backup */}
          <section className="pt-4 border-t cx-border space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-[var(--cx-accent)]" />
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
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border cx-border cx-surface hover:border-[var(--cx-accent)] text-slate-800 dark:text-slate-100 transition-colors min-h-[44px]"
              >
                <FileText className="w-4 h-4 text-[var(--cx-accent)]" />
                <span>Export to Markdown (.md)</span>
              </button>
              <button
                type="button"
                onClick={exportAsJson}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border cx-border cx-surface hover:border-[var(--cx-accent)] text-slate-800 dark:text-slate-100 transition-colors min-h-[44px]"
              >
                <FileJson className="w-4 h-4 text-[var(--cx-accent)]" />
                <span>Export to JSON (.json)</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
