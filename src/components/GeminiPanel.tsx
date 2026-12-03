import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  BookMarked,
  Check,
  FilePlus2,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { sendGeminiChat } from '../lib/geminiClient';
import {
  detectRequestedHeaderColor,
  extractSuggestedTitleFromMarkdown,
  getPagePathString,
  markdownToRichHtml,
} from '../lib/wikiUtils';
import type { ChatMessage, WikiPage } from '../types/wiki';

interface GeminiPanelProps {
  open: boolean;
  onClose: () => void;
  currentPage: WikiPage | null;
  allPages: WikiPage[];
  useFullWikiContext: boolean;
  onToggleFullWikiContext: (val: boolean) => void;
  onInsertIntoCurrentPage: (richHtml: string) => void;
  onCreatePageFromAi: (params: {
    title: string;
    icon: string;
    parentId: string;
    contentHtml: string;
  }) => Promise<void>;
}

const STARTER_PROMPTS = [
  'Audit my entire wiki for any lore contradictions or timeline gaps.',
  'Draft a rival merchant guild with a royal-blue comparison table matching existing factions.',
  'Create a new volcanic biome entry connected to The Glass Archipelago and Aether Resonance.',
];

export const GeminiPanel: React.FC<GeminiPanelProps> = ({
  open,
  onClose,
  currentPage,
  allPages,
  useFullWikiContext,
  onToggleFullWikiContext,
  onInsertIntoCurrentPage,
  onCreatePageFromAi,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);

  // "Create as New Wiki Page" inline form state for a specific assistant message
  const [creatingForMsgId, setCreatingForMsgId] = useState<string | null>(null);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPageIcon, setNewPageIcon] = useState('📜');
  const [newPageParentId, setNewPageParentId] = useState('');
  const [creatingBusy, setCreatingBusy] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      content: text,
      createdAt: Date.now(),
      usedFullWikiContext: useFullWikiContext,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const reply = await sendGeminiChat({
        messages: nextHistory,
        currentPage,
        allPages,
        useFullWikiContext,
      });

      const assistantMsg: ChatMessage = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant',
        content: reply,
        createdAt: Date.now(),
        usedFullWikiContext: useFullWikiContext,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Gemini right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleInsertMessage = (msg: ChatMessage) => {
    const color = detectRequestedHeaderColor(msg.content);
    const html = markdownToRichHtml(msg.content, allPages, color);
    onInsertIntoCurrentPage(html);
    setInsertedId(msg.id);
    setTimeout(() => setInsertedId((curr) => (curr === msg.id ? null : curr)), 2000);
  };

  const openCreatePageForm = (msg: ChatMessage) => {
    setCreatingForMsgId(msg.id);
    setNewPageTitle(extractSuggestedTitleFromMarkdown(msg.content));
    setNewPageIcon('📜');
    // Default parent folder: current page's parent collection (or current page if it's a collection)
    if (currentPage) {
      setNewPageParentId(
        currentPage.kind === 'collection' ? currentPage.id : currentPage.parentId || ''
      );
    } else {
      setNewPageParentId('');
    }
  };

  const confirmCreateNewPage = async (msg: ChatMessage) => {
    if (!newPageTitle.trim() || creatingBusy) return;
    setCreatingBusy(true);
    try {
      const color = detectRequestedHeaderColor(msg.content);
      const html = markdownToRichHtml(msg.content, allPages, color);
      await onCreatePageFromAi({
        title: newPageTitle.trim(),
        icon: newPageIcon.trim() || '📜',
        parentId: newPageParentId,
        contentHtml: html,
      });
      setCreatingForMsgId(null);
    } finally {
      setCreatingBusy(false);
    }
  };

  if (!open) return null;

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/45 z-40 xl:hidden"
        onClick={onClose}
      />

      <aside className="fixed right-0 top-0 bottom-0 z-50 w-[92vw] max-w-[420px] xl:static xl:z-auto xl:w-[390px] shrink-0 h-full flex flex-col bg-[#f6f8fa] dark:bg-[#161b22] border-l border-slate-200 dark:border-slate-800/90 shadow-2xl xl:shadow-none">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#1a73e8] dark:text-blue-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Gemini AI Co-Writer
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError(null);
                  setCreatingForMsgId(null);
                }}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
                title="Clear conversation"
                aria-label="Clear chat conversation"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
              aria-label="Close Gemini AI Panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Full-Wiki Context Toggle */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#0d1117]/60">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <BookMarked className="w-3.5 h-3.5 text-[#1a73e8] dark:text-blue-400 shrink-0" />
                <span>Use Entire Wiki as Context</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                {useFullWikiContext
                  ? `Checking all ${allPages.length} pages for lore consistency`
                  : `Scoped to "${currentPage?.title || 'current page'}" only`}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={useFullWikiContext}
              onClick={() => onToggleFullWikiContext(!useFullWikiContext)}
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8] ${
                useFullWikiContext ? 'bg-[#1a73e8]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                  useFullWikiContext ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </label>
        </div>

        {/* Chat Transcript */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-2">
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Ask Gemini to verify continuity across your world, draft styled lore tables, or
                build new wiki entries you can save directly into any folder.
              </p>
              <div className="space-y-2">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Try asking
                </div>
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSend(prompt)}
                    className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1117] hover:border-[#1a73e8]/60 text-xs text-slate-700 dark:text-slate-300 leading-relaxed transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const renderedHtml = isUser
                ? ''
                : markdownToRichHtml(msg.content, allPages, detectRequestedHeaderColor(msg.content));

              return (
                <div
                  key={msg.id}
                  className={`rounded-xl p-3.5 text-xs leading-relaxed ${
                    isUser
                      ? 'bg-[#1a73e8] text-white ml-6'
                      : 'bg-white dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {isUser ? (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  ) : (
                    <>
                      <div
                        className="codexia-ai-prose overflow-x-auto"
                        dangerouslySetInnerHTML={{ __html: renderedHtml }}
                      />

                      {/* Direct Page Actions */}
                      <div className="mt-3.5 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleInsertMessage(msg)}
                          disabled={!currentPage}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161b22] hover:border-[#1a73e8] text-slate-700 dark:text-slate-200 text-[11px] font-medium transition-colors disabled:opacity-40 min-h-[34px]"
                        >
                          {insertedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Inserted</span>
                            </>
                          ) : (
                            <>
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                              <span>Insert into Current Page</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => openCreatePageForm(msg)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1a73e8]/10 dark:bg-[#1a73e8]/20 hover:bg-[#1a73e8]/20 text-[#1a73e8] dark:text-blue-400 text-[11px] font-semibold transition-colors min-h-[34px]"
                        >
                          <FilePlus2 className="w-3.5 h-3.5" />
                          <span>Create as New Wiki Page</span>
                        </button>
                      </div>

                      {/* Inline Parent Folder Picker for Creating New Page */}
                      {creatingForMsgId === msg.id && (
                        <div className="mt-3 p-3 rounded-lg border border-[#1a73e8]/40 bg-slate-50 dark:bg-[#161b22] space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                              Save as New Wiki Page
                            </span>
                            <button
                              type="button"
                              onClick={() => setCreatingForMsgId(null)}
                              className="text-slate-400 hover:text-slate-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newPageIcon}
                              onChange={(e) => setNewPageIcon(e.target.value.slice(0, 4))}
                              className="w-12 text-center py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1117]"
                              aria-label="Page emoji icon"
                            />
                            <input
                              type="text"
                              value={newPageTitle}
                              onChange={(e) => setNewPageTitle(e.target.value)}
                              placeholder="Page title"
                              className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                              Parent Folder / Collection
                            </label>
                            <select
                              value={newPageParentId}
                              onChange={(e) => setNewPageParentId(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                            >
                              <option value="">Top Level (Root)</option>
                              {allPages.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.icon} {getPagePathString(p.id, allPages)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setCreatingForMsgId(null)}
                              className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-md"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={creatingBusy || !newPageTitle.trim()}
                              onClick={() => void confirmCreateNewPage(msg)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] disabled:opacity-50 rounded-md"
                            >
                              {creatingBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>Save Page</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1a73e8]" />
              <span>Consulting your wiki lore…</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Prompt Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1117]"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Brainstorm lore, draft a table, or check continuity…"
              className="flex-1 resize-none px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161b22] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2.5 rounded-xl bg-[#1a73e8] hover:bg-[#155ec2] disabled:opacity-45 text-white transition-colors min-h-[42px] min-w-[42px] flex items-center justify-center shrink-0"
              aria-label="Send message to Gemini"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </aside>
    </>
  );
};
