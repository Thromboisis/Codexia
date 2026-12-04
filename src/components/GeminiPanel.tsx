import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  BookMarked,
  BookOpenCheck,
  Check,
  Cpu,
  FileCheck2,
  FilePlus2,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchLoreIndexStatus,
  refreshAiLoreIndex,
  sendAiChat,
} from '../lib/geminiClient';
import {
  detectRequestedHeaderColor,
  extractSuggestedTitleFromMarkdown,
  getPagePathString,
  markdownToRichHtml,
} from '../lib/wikiUtils';
import type {
  ActiveAiConfigInfo,
  AiLookupMode,
  ChatMessage,
  LoreIndexStatus,
  WikiPage,
} from '../types/wiki';

interface GeminiPanelProps {
  open: boolean;
  onClose: () => void;
  currentPage: WikiPage | null;
  allPages: WikiPage[];
  aiInfo: ActiveAiConfigInfo | null;
  selectedModel: string | null;
  onChangeModel: (model: string | null) => void;
  useFullWikiContext: boolean;
  onToggleFullWikiContext: (val: boolean) => void;
  lookupMode: AiLookupMode;
  onChangeLookupMode: (mode: AiLookupMode) => void;
  onInsertIntoCurrentPage: (richHtml: string) => void;
  onReplaceCurrentPage: (richHtml: string) => void;
  onNavigatePage: (pageId: string) => void;
  onCreatePageFromAi: (params: {
    title: string;
    icon: string;
    parentId: string;
    contentHtml: string;
  }) => Promise<void>;
}

const STARTER_PROMPTS = [
  'Audit my wiki for lore contradictions between factions and realms.',
  'Draft a rival merchant guild with a royal-blue comparison table matching existing factions.',
  'Create a new volcanic biome entry connected to The Glass Archipelago and Aether Resonance.',
];

function formatCharEstimate(chars: number): string {
  if (chars >= 1000) {
    return `~${(chars / 1000).toFixed(1)}k chars`;
  }
  return `${chars} chars`;
}

export const GeminiPanel: React.FC<GeminiPanelProps> = ({
  open,
  onClose,
  currentPage,
  allPages,
  aiInfo,
  selectedModel,
  onChangeModel,
  useFullWikiContext,
  onToggleFullWikiContext,
  lookupMode,
  onChangeLookupMode,
  onInsertIntoCurrentPage,
  onReplaceCurrentPage,
  onNavigatePage,
  onCreatePageFromAi,
}) => {
  const availableModels = aiInfo?.availableModels || [];
  const serverDefaultModel = aiInfo?.model || '';
  const validSelectedModel =
    selectedModel && availableModels.some((m) => m.id === selectedModel) ? selectedModel : null;
  const effectiveModel = validSelectedModel || serverDefaultModel;
  const activeModelOption = availableModels.find((m) => m.id === effectiveModel);
  const serverDefaultOption = availableModels.find((m) => m.id === serverDefaultModel);
  const defaultModelDisplay = serverDefaultOption?.label || serverDefaultModel || 'Default';
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState('Reviewing summarized lore index…');
  const [error, setError] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);
  const [confirmReplaceMsgId, setConfirmReplaceMsgId] = useState<string | null>(null);
  const [replacedId, setReplacedId] = useState<string | null>(null);

  // Checked page IDs per pending lookup message ID
  const [selectedLookupIds, setSelectedLookupIds] = useState<Record<string, string[]>>({});

  // Summarized Lore Index state
  const [indexStatus, setIndexStatus] = useState<LoreIndexStatus | null>(null);
  const [indexingBusy, setIndexingBusy] = useState(false);
  const [indexNotice, setIndexNotice] = useState<string | null>(null);

  const [creatingForMsgId, setCreatingForMsgId] = useState<string | null>(null);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPageIcon, setNewPageIcon] = useState('📜');
  const [newPageParentId, setNewPageParentId] = useState('');
  const [creatingBusy, setCreatingBusy] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!open || !useFullWikiContext) return;
    let active = true;
    void fetchLoreIndexStatus()
      .then((status) => {
        if (active) setIndexStatus(status);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [open, useFullWikiContext, allPages.length]);

  const handleRefreshAiSummaries = async () => {
    if (indexingBusy) return;
    setIndexingBusy(true);
    setIndexNotice(null);
    setError(null);
    try {
      const res = await refreshAiLoreIndex(false);
      setIndexStatus(res.status);
      setIndexNotice(
        res.updatedCount > 0
          ? `AI-summarized ${res.updatedCount} updated ${res.updatedCount === 1 ? 'page' : 'pages'}.`
          : 'All pages are already AI-summarized.'
      );
      setTimeout(() => setIndexNotice(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh AI summaries.');
    } finally {
      setIndexingBusy(false);
    }
  };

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

    // Clear any unresolved old approval cards when user starts a new message
    const baseMessages = messages.filter((m) => !m.pendingLookup);
    const nextHistory = [...baseMessages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    setLoadingStage(
      useFullWikiContext
        ? lookupMode === 'auto'
          ? 'Checking lore summaries & fetching needed details…'
          : 'Checking summarized lore index…'
        : 'Drafting response…'
    );
    setError(null);

    try {
      const result = await sendAiChat({
        messages: nextHistory,
        currentPage,
        useFullWikiContext,
        lookupMode,
        model: effectiveModel || undefined,
      });

      if (result.status === 'needs_approval' && result.lookupRequest) {
        const pendingId = `msg-${Date.now()}-lookup`;
        const defaultIds = result.lookupRequest.pages.map((p) => p.id);
        setSelectedLookupIds((prev) => ({ ...prev, [pendingId]: defaultIds }));

        const approvalMsg: ChatMessage = {
          id: pendingId,
          role: 'assistant',
          content: '',
          createdAt: Date.now(),
          usedFullWikiContext: useFullWikiContext,
          totalPagesInWiki: result.totalPagesInWiki,
          estimatedCharsSent: result.estimatedCharsSent,
          fullWikiChars: result.fullWikiChars,
          pendingLookup: result.lookupRequest,
        };
        setMessages((prev) => [...prev, approvalMsg]);
      } else {
        const assistantMsg: ChatMessage = {
          id: `msg-${Date.now()}-a`,
          role: 'assistant',
          content: result.reply,
          createdAt: Date.now(),
          usedFullWikiContext: useFullWikiContext,
          matchedSources: result.matchedSources,
          totalPagesInWiki: result.totalPagesInWiki,
          estimatedCharsSent: result.estimatedCharsSent,
          fullWikiChars: result.fullWikiChars,
          lookupReason: result.lookupReason,
          autoFetchedCount: result.autoFetchedCount,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI provider right now.');
    } finally {
      setLoading(false);
    }
  };

  const toggleLookupPage = (msgId: string, pageId: string) => {
    setSelectedLookupIds((prev) => {
      const current = prev[msgId] || [];
      const next = current.includes(pageId)
        ? current.filter((id) => id !== pageId)
        : [...current, pageId];
      return { ...prev, [msgId]: next };
    });
  };

  const handleResolveLookup = async (
    pendingMsg: ChatMessage,
    decision: 'send-selected' | 'summaries-only'
  ) => {
    if (loading || !pendingMsg.pendingLookup) return;
    const chosenIds =
      decision === 'send-selected' ? selectedLookupIds[pendingMsg.id] || [] : [];
    const skipLookup = decision === 'summaries-only' || chosenIds.length === 0;

    setLoading(true);
    setLoadingStage(
      skipLookup
        ? 'Answering using summarized index only…'
        : `Sending ${chosenIds.length} full ${chosenIds.length === 1 ? 'page' : 'pages'} & drafting…`
    );
    setError(null);

    const historyWithoutPending = messages.filter((m) => m.id !== pendingMsg.id);

    try {
      const result = await sendAiChat({
        messages: historyWithoutPending,
        currentPage,
        useFullWikiContext,
        lookupMode,
        approvedPageIds: skipLookup ? undefined : chosenIds,
        skipLookup,
        model: effectiveModel || undefined,
      });

      const finalMsg: ChatMessage = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant',
        content: result.reply,
        createdAt: Date.now(),
        usedFullWikiContext: useFullWikiContext,
        matchedSources: result.matchedSources,
        totalPagesInWiki: result.totalPagesInWiki,
        estimatedCharsSent: result.estimatedCharsSent,
        fullWikiChars: result.fullWikiChars,
        lookupReason: skipLookup ? undefined : pendingMsg.pendingLookup.reason,
      };

      setMessages((prev) => prev.map((m) => (m.id === pendingMsg.id ? finalMsg : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete lookup request.');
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

  const handleConfirmReplacePage = (msg: ChatMessage) => {
    if (!currentPage) return;
    const color = detectRequestedHeaderColor(msg.content);
    const html = markdownToRichHtml(msg.content, allPages, color);
    onReplaceCurrentPage(html);
    setConfirmReplaceMsgId(null);
    setReplacedId(msg.id);
    setTimeout(() => setReplacedId((curr) => (curr === msg.id ? null : curr)), 2200);
  };

  const openCreatePageForm = (msg: ChatMessage) => {
    setConfirmReplaceMsgId(null);
    setCreatingForMsgId(msg.id);
    setNewPageTitle(extractSuggestedTitleFromMarkdown(msg.content));
    setNewPageIcon('📜');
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
      <div className="fixed inset-0 bg-slate-950/45 z-40 xl:hidden" onClick={onClose} />

      <aside className="fixed right-0 top-0 bottom-0 z-50 w-[92vw] max-w-[420px] xl:static xl:z-auto xl:w-[390px] shrink-0 h-full flex flex-col bg-[#f6f8fa] dark:bg-[#161b22] border-l border-slate-200 dark:border-slate-800/90 shadow-2xl xl:shadow-none">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#1a73e8] dark:text-blue-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                AI Co-Writer
              </h2>
            </div>
            {aiInfo && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {aiInfo.providerLabel} ·{' '}
                <span className="font-mono">{effectiveModel || aiInfo.model}</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setSelectedLookupIds({});
                  setError(null);
                  setCreatingForMsgId(null);
                  setConfirmReplaceMsgId(null);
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
              aria-label="Close AI Co-Writer panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Model Selector & Context Controls */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#0d1117]/60 space-y-2.5">
          {availableModels.length > 0 && (
            <div className="pb-2.5 border-b border-slate-200/80 dark:border-slate-800/80 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="ai-cowriter-model-select"
                  className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 shrink-0"
                >
                  <Cpu className="w-3.5 h-3.5 text-[#1a73e8] dark:text-blue-400 shrink-0" />
                  <span>Model</span>
                </label>
                <select
                  id="ai-cowriter-model-select"
                  value={validSelectedModel || ''}
                  onChange={(e) => onChangeModel(e.target.value ? e.target.value : null)}
                  className="min-w-0 max-w-[235px] px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161b22] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                >
                  <option value="">Server Default ({defaultModelDisplay})</option>
                  {availableModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              {activeModelOption?.description && (
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
                  {validSelectedModel
                    ? `${activeModelOption.description} · Saved in this browser`
                    : `${activeModelOption.description} · Using server default`}
                </p>
              )}
            </div>
          )}

          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <BookMarked className="w-3.5 h-3.5 text-[#1a73e8] dark:text-blue-400 shrink-0" />
                <span>Use Entire Wiki as Context</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {useFullWikiContext
                  ? `Sends compact summaries of all ${allPages.length} pages first to save tokens`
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

          {useFullWikiContext && (
            <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
              {/* Ask-First vs Auto-Fetch Toggle */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <BookOpenCheck className="w-3.5 h-3.5 text-[#1a73e8] dark:text-blue-400 shrink-0" />
                    <span>When AI Needs Full Pages</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                    {lookupMode === 'ask-first'
                      ? 'Ask before sending full text of requested pages'
                      : 'Automatically fetch requested full pages'}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Full page lookup mode"
                  className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#161b22] p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => onChangeLookupMode('ask-first')}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      lookupMode === 'ask-first'
                        ? 'bg-white dark:bg-[#0d1117] text-[#1a73e8] dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Ask First
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeLookupMode('auto')}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      lookupMode === 'auto'
                        ? 'bg-white dark:bg-[#0d1117] text-[#1a73e8] dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Auto
                  </button>
                </div>
              </div>

              {/* Lore Summary Index Status + Optional AI Enhancement */}
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate">
                  Index:{' '}
                  <strong className="font-medium text-slate-700 dark:text-slate-300">
                    {indexStatus
                      ? `${indexStatus.aiSummarizedPages} AI · ${indexStatus.localSummarizedPages} auto-local`
                      : `${allPages.length} local summaries`}
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={indexingBusy}
                  onClick={() => void handleRefreshAiSummaries()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1a73e8] dark:text-blue-400 hover:underline disabled:opacity-50 shrink-0"
                  title="Ask your AI provider to write concise canon summaries for pages not yet AI-indexed"
                >
                  <RefreshCw className={`w-3 h-3 ${indexingBusy ? 'animate-spin' : ''}`} />
                  <span>
                    {indexingBusy
                      ? 'Indexing…'
                      : indexStatus && indexStatus.staleAiPages > 0
                        ? `AI-Summarize (${indexStatus.staleAiPages})`
                        : 'Refresh AI Index'}
                  </span>
                </button>
              </div>
              {indexNotice && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{indexNotice}</p>
              )}
            </div>
          )}
        </div>

        {/* Chat Transcript */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-2">
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Ask your AI co-writer to check continuity, draft styled lore tables, or build new
                wiki pages. It reads your compact <strong>summarized lore index</strong> first and
                asks for full page text only when deeper detail is needed.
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

              // Interactive Ask-First Lookup Approval Card
              if (!isUser && msg.pendingLookup) {
                const checkedIds = selectedLookupIds[msg.id] || [];
                const totalSelectedChars = msg.pendingLookup.pages
                  .filter((p) => checkedIds.includes(p.id))
                  .reduce((sum, p) => sum + p.charCount, 0);

                return (
                  <div
                    key={msg.id}
                    className="rounded-xl p-3.5 text-xs bg-white dark:bg-[#0d1117] border border-[#1a73e8]/50 shadow-xs space-y-3"
                  >
                    <div className="flex items-start gap-2">
                      <BookOpenCheck className="w-4 h-4 text-[#1a73e8] dark:text-blue-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-1">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          AI requested full text for {msg.pendingLookup.pages.length}{' '}
                          {msg.pendingLookup.pages.length === 1 ? 'page' : 'pages'}
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                          {msg.pendingLookup.reason}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {msg.pendingLookup.pages.map((reqPage) => {
                        const checked = checkedIds.includes(reqPage.id);
                        return (
                          <div
                            key={reqPage.id}
                            className={`flex items-start gap-2.5 p-2 rounded-lg border transition-colors ${
                              checked
                                ? 'border-[#1a73e8]/40 bg-blue-50/50 dark:bg-blue-950/20'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#161b22]/60 opacity-75'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={loading}
                              onChange={() => toggleLookupPage(msg.id, reqPage.id)}
                              className="mt-0.5 rounded border-slate-300 text-[#1a73e8] focus:ring-[#1a73e8]"
                              aria-label={`Include full text of ${reqPage.title}`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => onNavigatePage(reqPage.id)}
                                  className="font-medium text-slate-900 dark:text-slate-100 hover:text-[#1a73e8] dark:hover:text-blue-400 truncate text-left"
                                >
                                  {reqPage.icon ? `${reqPage.icon} ` : ''}
                                  {reqPage.title}
                                </button>
                                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                                  {formatCharEstimate(reqPage.charCount)}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                                {reqPage.summary}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-col gap-2 pt-1">
                      <button
                        type="button"
                        disabled={loading || checkedIds.length === 0}
                        onClick={() => void handleResolveLookup(msg, 'send-selected')}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] disabled:opacity-45 rounded-lg transition-colors min-h-[38px]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          Send {checkedIds.length}{' '}
                          {checkedIds.length === 1 ? 'Page' : 'Pages'} (
                          {formatCharEstimate(totalSelectedChars)}) &amp; Answer
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleResolveLookup(msg, 'summaries-only')}
                        className="w-full inline-flex items-center justify-center px-3 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors min-h-[34px]"
                      >
                        Answer Using Summaries Only
                      </button>
                    </div>
                  </div>
                );
              }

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

                      {/* Full Pages Read / Context Summary */}
                      {msg.matchedSources && msg.matchedSources.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                          <div>
                            <span className="font-medium text-slate-600 dark:text-slate-300">
                              {msg.autoFetchedCount
                                ? `Auto-fetched ${msg.autoFetchedCount} full ${msg.autoFetchedCount === 1 ? 'page' : 'pages'} · `
                                : ''}
                              Full text used ({msg.matchedSources.length} of{' '}
                              {msg.totalPagesInWiki || allPages.length}):{' '}
                            </span>
                            {msg.matchedSources.map((src, idx) => (
                              <React.Fragment key={src.id}>
                                {idx > 0 && <span aria-hidden="true"> · </span>}
                                <button
                                  type="button"
                                  onClick={() => onNavigatePage(src.id)}
                                  className="text-[#1a73e8] dark:text-blue-400 hover:underline"
                                >
                                  {src.title}
                                </button>
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Direct Page Actions */}
                      <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleInsertMessage(msg)}
                          disabled={!currentPage}
                          title="Insert into the current page at your cursor position"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161b22] hover:border-[#1a73e8] text-slate-700 dark:text-slate-200 text-[11px] font-medium transition-colors disabled:opacity-40 min-h-[34px]"
                        >
                          {insertedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Inserted at Cursor</span>
                            </>
                          ) : (
                            <>
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                              <span>Insert at Cursor</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCreatingForMsgId(null);
                            setConfirmReplaceMsgId((curr) => (curr === msg.id ? null : msg.id));
                          }}
                          disabled={!currentPage}
                          title="Replace the entire current page with this response (saves a revision backup first)"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#161b22] hover:border-amber-500 text-slate-700 dark:text-slate-200 text-[11px] font-medium transition-colors disabled:opacity-40 min-h-[34px]"
                        >
                          {replacedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Replaced Page</span>
                            </>
                          ) : (
                            <>
                              <FileCheck2 className="w-3.5 h-3.5" />
                              <span>Replace Current Page</span>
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

                      {confirmReplaceMsgId === msg.id && currentPage && (
                        <div className="mt-3 p-3 rounded-lg border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/25 space-y-2.5">
                          <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed">
                            Replace all content in{' '}
                            <strong className="font-semibold">“{currentPage.title}”</strong> with
                            this response? A revision backup will be saved in History automatically
                            first.
                          </p>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmReplaceMsgId(null)}
                              className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-md"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmReplacePage(msg)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md"
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              <span>Replace Page</span>
                            </button>
                          </div>
                        </div>
                      )}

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
              <span>{loadingStage}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Composer */}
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
              aria-label="Send message to AI Co-Writer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </aside>
    </>
  );
};
