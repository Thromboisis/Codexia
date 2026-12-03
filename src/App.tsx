import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ChevronRight,
  History,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  createCloudPage,
  deleteCloudPageTree,
  ensureCloudWorkspaceSeeded,
  loadGuestRevisions,
  loadGuestWorkspace,
  reorderCloudPages,
  saveCloudRevision,
  saveGuestRevision,
  saveGuestWorkspace,
  subscribeCloudPages,
  subscribeCloudRevisions,
  updateCloudPageContent,
  updateCloudWorkspaceName,
} from './lib/storageService';
import { buildStarterPages } from './lib/seedData';
import {
  extractLinkedPageIds,
  extractPlainText,
  formatRelativeTime,
  generateSafeId,
  getPageBreadcrumbs,
  isDescendant,
  sanitizeWikiHtml,
} from './lib/wikiUtils';
import { LoginScreen } from './components/LoginScreen';
import { Sidebar } from './components/Sidebar';
import { WikiEditor, type WikiEditorHandle } from './components/editor/WikiEditor';
import { GeminiPanel } from './components/GeminiPanel';
import {
  EmojiPickerPopover,
  RevisionHistoryModal,
  SettingsModal,
} from './components/HistoryAndSettingsModals';
import type {
  AuthMode,
  PageKind,
  PageRevision,
  ThemeMode,
  WikiPage,
  WorkspaceProfile,
} from './types/wiki';

const THEME_STORAGE_KEY = 'codexia_theme_v1';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // default light
  }
  return 'light';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [authMode, setAuthMode] = useState<AuthMode>('loading');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [profile, setProfile] = useState<WorkspaceProfile | null>(null);
  const [pages, setPages] = useState<WikiPage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<PageRevision[]>([]);

  // Layout panels & modals
  const [sidebarDesktopOpen, setSidebarDesktopOpen] = useState(true);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [geminiPanelOpen, setGeminiPanelOpen] = useState(false);
  const [useFullWikiContext, setUseFullWikiContext] = useState(true);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  // Local title editing state for instant responsiveness
  const [titleDraft, setTitleDraft] = useState('');
  const editorRef = useRef<WikiEditorHandle>(null);
  const saveTimerRef = useRef<number | null>(null);
  const titleTimerRef = useRef<number | null>(null);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setFirebaseUser(user);
        setAuthError(null);
        setSyncError(null);
        try {
          const wsProfile = await ensureCloudWorkspaceSeeded(user.uid, user.displayName);
          setProfile(wsProfile);
          setAuthMode('firebase');
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : 'Failed to initialize cloud workspace.');
          setAuthMode('firebase');
        }
      } else {
        setFirebaseUser(null);
        setAuthMode((prev) => (prev === 'guest' ? 'guest' : 'signed-out'));
      }
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to real-time Cloud Firestore pages when in Firebase mode
  useEffect(() => {
    if (authMode !== 'firebase' || !firebaseUser) return;
    const unsub = subscribeCloudPages(
      firebaseUser.uid,
      (cloudPages) => {
        setPages(cloudPages);
        setActivePageId((curr) => {
          if (curr && cloudPages.some((p) => p.id === curr)) return curr;
          const preferred = cloudPages.find((p) => p.id === 'page-major-factions');
          return preferred?.id || cloudPages[0]?.id || null;
        });
      },
      (err) => {
        setSyncError(err.message);
      }
    );
    return () => unsub();
  }, [authMode, firebaseUser]);

  // Subscribe to revisions for the active page
  useEffect(() => {
    if (!activePageId) {
      setRevisions([]);
      return;
    }
    if (authMode === 'guest') {
      setRevisions(loadGuestRevisions(activePageId));
      return;
    }
    if (authMode === 'firebase' && firebaseUser) {
      const unsub = subscribeCloudRevisions(
        firebaseUser.uid,
        activePageId,
        (revs) => setRevisions(revs),
        (err) => setSyncError(err.message)
      );
      return () => unsub();
    }
  }, [authMode, firebaseUser, activePageId]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) || null,
    [pages, activePageId]
  );

  // Keep title input synced when switching pages
  useEffect(() => {
    setTitleDraft(activePage?.title || '');
    setEmojiPickerOpen(false);
  }, [activePage?.id, activePage?.title]);

  const breadcrumbs = useMemo(
    () => (activePage ? getPageBreadcrumbs(activePage.id, pages) : []),
    [activePage, pages]
  );

  // Enter Guest / Local Demo Mode
  const enterGuestMode = useCallback(() => {
    const loaded = loadGuestWorkspace();
    setProfile(loaded.profile);
    setPages(loaded.pages);
    const preferred = loaded.pages.find((p) => p.id === 'page-major-factions');
    setActivePageId(preferred?.id || loaded.pages[0]?.id || null);
    setAuthMode('guest');
    setAuthError(null);
    setSyncError(null);
  }, []);

  const handleSignInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in window was closed before completing.');
      } else {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignOutOrSwitch = useCallback(async () => {
    if (authMode === 'firebase') {
      await signOut(auth);
      setPages([]);
      setProfile(null);
      setActivePageId(null);
      setAuthMode('signed-out');
    } else {
      await handleSignInWithGoogle();
    }
  }, [authMode, handleSignInWithGoogle]);

  // Persist Guest mode helper
  const updateGuestPages = useCallback(
    (updater: (prev: WikiPage[]) => WikiPage[]) => {
      setPages((prev) => {
        const next = updater(prev);
        if (profile) {
          saveGuestWorkspace(profile, next);
        }
        return next;
      });
    },
    [profile]
  );

  // Create Page or Collection
  const handleCreatePage = useCallback(
    async (
      parentId: string,
      kind: PageKind,
      custom?: { title?: string; icon?: string; contentHtml?: string }
    ): Promise<WikiPage | null> => {
      const siblings = pages.filter((p) => p.parentId === parentId);
      const nextOrder = siblings.length > 0 ? Math.max(...siblings.map((s) => s.order)) + 1 : 0;
      const title =
        custom?.title?.trim() || (kind === 'collection' ? 'New Collection' : 'Untitled Lore Page');
      const icon = custom?.icon || (kind === 'collection' ? '📁' : '📄');
      const contentHtml = custom?.contentHtml ?? '<p></p>';

      if (authMode === 'firebase' && firebaseUser) {
        const newId = await createCloudPage(firebaseUser.uid, {
          title,
          icon,
          kind,
          parentId,
          order: nextOrder,
          contentHtml,
        });
        setActivePageId(newId);
        const now = Date.now();
        return {
          id: newId,
          ownerId: firebaseUser.uid,
          title,
          icon,
          kind,
          parentId,
          order: nextOrder,
          contentHtml: sanitizeWikiHtml(contentHtml),
          plainText: extractPlainText(contentHtml),
          linkedPageIds: extractLinkedPageIds(contentHtml),
          createdAt: now,
          updatedAt: now,
        };
      }

      // Guest Mode
      const now = Date.now();
      const newPage: WikiPage = {
        id: generateSafeId(kind === 'collection' ? 'col' : 'page'),
        ownerId: 'guest-local',
        title,
        icon,
        kind,
        parentId,
        order: nextOrder,
        contentHtml: sanitizeWikiHtml(contentHtml),
        plainText: extractPlainText(contentHtml),
        linkedPageIds: extractLinkedPageIds(contentHtml),
        createdAt: now,
        updatedAt: now,
      };
      updateGuestPages((prev) => [...prev, newPage]);
      setActivePageId(newPage.id);
      return newPage;
    },
    [authMode, firebaseUser, pages, updateGuestPages]
  );

  // Content Change (debounced for Cloud Firestore, immediate for local state)
  const handleContentChange = useCallback(
    (html: string) => {
      if (!activePageId) return;
      const cleanHtml = sanitizeWikiHtml(html);
      const plain = extractPlainText(cleanHtml);
      const links = extractLinkedPageIds(cleanHtml);

      setPages((prev) => {
        const next = prev.map((p) =>
          p.id === activePageId
            ? {
                ...p,
                contentHtml: cleanHtml,
                plainText: plain,
                linkedPageIds: links,
                updatedAt: Date.now(),
              }
            : p
        );
        if (authMode === 'guest' && profile) {
          saveGuestWorkspace(profile, next);
        }
        return next;
      });

      if (authMode === 'firebase' && firebaseUser) {
        const targetId = activePageId;
        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = window.setTimeout(() => {
          void updateCloudPageContent(firebaseUser.uid, targetId, { contentHtml: cleanHtml }).catch(
            (err) => setSyncError(err instanceof Error ? err.message : String(err))
          );
        }, 550);
      }
    },
    [activePageId, authMode, firebaseUser, profile]
  );

  // Title Change
  const handleTitleChange = (nextTitle: string) => {
    setTitleDraft(nextTitle);
    if (!activePageId) return;
    const safeTitle = nextTitle.trim() || 'Untitled Page';

    setPages((prev) => {
      const next = prev.map((p) =>
        p.id === activePageId ? { ...p, title: safeTitle, updatedAt: Date.now() } : p
      );
      if (authMode === 'guest' && profile) {
        saveGuestWorkspace(profile, next);
      }
      return next;
    });

    if (authMode === 'firebase' && firebaseUser) {
      const targetId = activePageId;
      if (titleTimerRef.current) window.clearTimeout(titleTimerRef.current);
      titleTimerRef.current = window.setTimeout(() => {
        void updateCloudPageContent(firebaseUser.uid, targetId, { title: safeTitle }).catch(
          (err) => setSyncError(err instanceof Error ? err.message : String(err))
        );
      }, 450);
    }
  };

  // Icon Change
  const handleIconChange = (emoji: string) => {
    if (!activePageId) return;
    setPages((prev) => {
      const next = prev.map((p) =>
        p.id === activePageId ? { ...p, icon: emoji, updatedAt: Date.now() } : p
      );
      if (authMode === 'guest' && profile) {
        saveGuestWorkspace(profile, next);
      }
      return next;
    });

    if (authMode === 'firebase' && firebaseUser) {
      void updateCloudPageContent(firebaseUser.uid, activePageId, { icon: emoji }).catch((err) =>
        setSyncError(err instanceof Error ? err.message : String(err))
      );
    }
  };

  // Drag-and-Drop Reorder / Nest
  const handleMovePage = useCallback(
    (draggedId: string, targetId: string, position: 'before' | 'inside' | 'after') => {
      if (draggedId === targetId) return;
      if (targetId && isDescendant(targetId, draggedId, pages)) return;

      const dragged = pages.find((p) => p.id === draggedId);
      if (!dragged) return;

      let newParentId = '';
      if (position === 'inside') {
        newParentId = targetId; // "" if dropped at root
      } else {
        const target = pages.find((p) => p.id === targetId);
        newParentId = target ? target.parentId : '';
      }

      const targetSiblings = pages
        .filter((p) => p.parentId === newParentId && p.id !== draggedId)
        .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);

      let insertIdx = targetSiblings.length;
      if (position !== 'inside') {
        const targetIdx = targetSiblings.findIndex((p) => p.id === targetId);
        if (targetIdx >= 0) {
          insertIdx = position === 'before' ? targetIdx : targetIdx + 1;
        }
      }

      const reordered = [...targetSiblings];
      reordered.splice(insertIdx, 0, { ...dragged, parentId: newParentId });

      const moves = reordered.map((p, idx) => ({
        pageId: p.id,
        parentId: newParentId,
        order: idx,
      }));

      const moveMap = new Map(moves.map((m) => [m.pageId, m]));

      setPages((prev) => {
        const next = prev.map((p) => {
          const mv = moveMap.get(p.id);
          return mv ? { ...p, parentId: mv.parentId, order: mv.order, updatedAt: Date.now() } : p;
        });
        if (authMode === 'guest' && profile) {
          saveGuestWorkspace(profile, next);
        }
        return next;
      });

      if (authMode === 'firebase' && firebaseUser) {
        void reorderCloudPages(firebaseUser.uid, moves).catch((err) =>
          setSyncError(err instanceof Error ? err.message : String(err))
        );
      }
    },
    [authMode, firebaseUser, pages, profile]
  );

  // Delete Page & Descendants
  const handleDeletePage = useCallback(
    (pageId: string) => {
      const toDelete = new Set<string>([pageId]);
      let added = true;
      while (added) {
        added = false;
        for (const p of pages) {
          if (p.parentId && toDelete.has(p.parentId) && !toDelete.has(p.id)) {
            toDelete.add(p.id);
            added = true;
          }
        }
      }

      const idsArr = Array.from(toDelete);
      const remaining = pages.filter((p) => !toDelete.has(p.id));

      if (authMode === 'guest') {
        updateGuestPages(() => remaining);
      } else if (authMode === 'firebase' && firebaseUser) {
        void deleteCloudPageTree(firebaseUser.uid, idsArr).catch((err) =>
          setSyncError(err instanceof Error ? err.message : String(err))
        );
      }

      if (activePageId && toDelete.has(activePageId)) {
        setActivePageId(remaining[0]?.id || null);
      }
    },
    [activePageId, authMode, firebaseUser, pages, updateGuestPages]
  );

  // Save Revision Snapshot
  const handleSaveSnapshot = useCallback(
    (summary: string) => {
      if (!activePage) return;
      if (authMode === 'firebase' && firebaseUser) {
        void saveCloudRevision(
          firebaseUser.uid,
          activePage.id,
          activePage.title,
          activePage.contentHtml,
          summary
        ).catch((err) => setSyncError(err instanceof Error ? err.message : String(err)));
      } else {
        const rev: PageRevision = {
          id: generateSafeId('rev'),
          pageId: activePage.id,
          ownerId: 'guest-local',
          title: activePage.title,
          contentHtml: activePage.contentHtml,
          summary,
          createdAt: Date.now(),
        };
        const updatedList = saveGuestRevision(rev);
        setRevisions(updatedList);
      }
    },
    [activePage, authMode, firebaseUser]
  );

  // Restore Revision
  const handleRestoreRevision = useCallback(
    (rev: PageRevision) => {
      if (!activePage) return;
      handleSaveSnapshot(`Auto-backup before restoring "${rev.summary}"`);
      const cleanHtml = sanitizeWikiHtml(rev.contentHtml);
      const plain = extractPlainText(cleanHtml);
      const links = extractLinkedPageIds(cleanHtml);

      setPages((prev) => {
        const next = prev.map((p) =>
          p.id === activePage.id
            ? {
                ...p,
                title: rev.title,
                contentHtml: cleanHtml,
                plainText: plain,
                linkedPageIds: links,
                updatedAt: Date.now(),
              }
            : p
        );
        if (authMode === 'guest' && profile) {
          saveGuestWorkspace(profile, next);
        }
        return next;
      });
      setTitleDraft(rev.title);

      if (authMode === 'firebase' && firebaseUser) {
        void updateCloudPageContent(firebaseUser.uid, activePage.id, {
          title: rev.title,
          contentHtml: cleanHtml,
        }).catch((err) => setSyncError(err instanceof Error ? err.message : String(err)));
      }
    },
    [activePage, authMode, firebaseUser, handleSaveSnapshot, profile]
  );

  // Rename Workspace
  const handleRenameWorkspace = useCallback(
    (newName: string) => {
      if (!profile) return;
      const updated: WorkspaceProfile = {
        ...profile,
        workspaceName: newName,
        updatedAt: Date.now(),
      };
      setProfile(updated);
      if (authMode === 'guest') {
        saveGuestWorkspace(updated, pages);
      } else if (authMode === 'firebase' && firebaseUser) {
        void updateCloudWorkspaceName(firebaseUser.uid, newName).catch((err) =>
          setSyncError(err instanceof Error ? err.message : String(err))
        );
      }
    },
    [authMode, firebaseUser, pages, profile]
  );

  // Reset Guest Demo Data
  const handleResetGuestDemo = useCallback(() => {
    const now = Date.now();
    const freshProfile: WorkspaceProfile = {
      ownerId: 'guest-local',
      workspaceName: 'Aethelgard Codex',
      seeded: true,
      createdAt: now,
      updatedAt: now,
    };
    const freshPages: WikiPage[] = buildStarterPages('guest-local').map((p) => ({
      ...p,
      createdAt: now,
      updatedAt: now,
    }));
    saveGuestWorkspace(freshProfile, freshPages);
    setProfile(freshProfile);
    setPages(freshPages);
    setActivePageId('page-major-factions');
  }, []);

  // Loading auth state
  if (authMode === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#0d1117] text-slate-600 dark:text-slate-300 text-sm">
        Loading Codexia…
      </div>
    );
  }

  // Login / Welcome Screen
  if (authMode === 'signed-out') {
    return (
      <LoginScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        onSignInWithGoogle={() => void handleSignInWithGoogle()}
        onEnterGuestMode={enterGuestMode}
        signingIn={signingIn}
        authError={authError}
      />
    );
  }

  const wordCount = activePage?.plainText
    ? activePage.plainText.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100">
      {/* Left Collapsible Navigation Sidebar */}
      {(sidebarDesktopOpen || sidebarMobileOpen) && (
        <Sidebar
          workspaceName={profile?.workspaceName || 'Codexia'}
          authMode={authMode}
          userDisplayName={firebaseUser?.displayName || firebaseUser?.email}
          pages={pages}
          activePageId={activePageId}
          theme={theme}
          mobileOpen={sidebarMobileOpen}
          onCloseMobile={() => setSidebarMobileOpen(false)}
          onSelectPage={(id) => setActivePageId(id)}
          onCreatePage={(parentId, kind) => {
            void handleCreatePage(parentId, kind);
          }}
          onDeletePage={handleDeletePage}
          onMovePage={handleMovePage}
          onToggleTheme={toggleTheme}
          onOpenSettings={() => setSettingsModalOpen(true)}
          onSignOutOrSwitchToGoogle={() => void handleSignOutOrSwitch()}
        />
      )}

      {/* Center Editor Viewport */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Clean Contextual Top Workspace Bar */}
        <header className="h-14 shrink-0 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-4 bg-white dark:bg-[#0d1117]">
          <div className="flex items-center gap-2 min-w-0">
            {/* Mobile Sidebar Trigger */}
            <button
              type="button"
              onClick={() => setSidebarMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Desktop Sidebar Collapse Toggle */}
            <button
              type="button"
              onClick={() => setSidebarDesktopOpen((v) => !v)}
              className="hidden lg:flex p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[38px] min-w-[38px] items-center justify-center shrink-0"
              title={sidebarDesktopOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              aria-label={sidebarDesktopOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              {sidebarDesktopOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            {/* Breadcrumbs */}
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 min-w-0 overflow-hidden"
            >
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={crumb.id}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />}
                    <button
                      type="button"
                      onClick={() => setActivePageId(crumb.id)}
                      className={`truncate max-w-[140px] sm:max-w-[200px] hover:text-slate-900 dark:hover:text-slate-100 transition-colors ${
                        isLast ? 'font-medium text-slate-900 dark:text-slate-100' : ''
                      }`}
                    >
                      {crumb.icon} {crumb.title}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          {/* Right Primary Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              disabled={!activePage}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
              title="View page revision history"
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">History</span>
            </button>

            <button
              type="button"
              onClick={() => setGeminiPanelOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                geminiPanelOpen
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-[#1a73e8] hover:bg-[#155ec2] text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Gemini AI</span>
            </button>
          </div>
        </header>

        {/* Sync error banner if Firestore reports an issue */}
        {syncError && (
          <div className="px-5 py-2.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900/60 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
            <span className="truncate">{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Scrollable Editorial Page Canvas */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-12 py-8 sm:py-10">
          {activePage ? (
            <div className="max-w-4xl mx-auto pb-24">
              {/* Page Icon + Editable Display Title */}
              <div className="mb-6">
                <div className="flex items-start gap-3">
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setEmojiPickerOpen((v) => !v)}
                      className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161b22] hover:border-[#1a73e8]/60 flex items-center justify-center text-2xl transition-colors"
                      title="Change page icon"
                      aria-label="Change page emoji icon"
                    >
                      {activePage.icon || '📄'}
                    </button>
                    {emojiPickerOpen && (
                      <EmojiPickerPopover
                        currentIcon={activePage.icon}
                        onSelect={handleIconChange}
                        onClose={() => setEmojiPickerOpen(false)}
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <input
                      type="text"
                      value={titleDraft}
                      onChange={(e) => handleTitleChange(e.target.value)}
                      placeholder="Untitled Page"
                      className="w-full font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-950 dark:text-white bg-transparent border-none outline-none placeholder:text-slate-300 dark:placeholder:text-slate-700"
                    />
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{activePage.kind === 'collection' ? 'Collection' : 'Lore Page'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{wordCount} words</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Updated {formatRelativeTime(activePage.updatedAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{authMode === 'firebase' ? 'Synced to Cloud' : 'Saved Locally'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Rich TipTap Block & Table Editor */}
              <WikiEditor
                ref={editorRef}
                page={activePage}
                allPages={pages}
                useFullWikiContext={useFullWikiContext}
                onContentChange={handleContentChange}
                onNavigatePage={(targetId) => setActivePageId(targetId)}
                onQuickCreateLinkedPage={async (title) => {
                  const parentId =
                    activePage.kind === 'collection' ? activePage.id : activePage.parentId;
                  return handleCreatePage(parentId, 'page', {
                    title,
                    icon: '📄',
                    contentHtml: `<p>Lore entry linked from <span data-wiki-link="true" data-page-id="${activePage.id}">${activePage.title}</span>.</p>`,
                  });
                }}
                onSnapshotBeforeRewrite={handleSaveSnapshot}
              />
            </div>
          ) : (
            <div className="max-w-md mx-auto py-24 text-center space-y-4">
              <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                Your Codex is Empty
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Create your first worldbuilding collection or lore page to start writing.
              </p>
              <button
                type="button"
                onClick={() => void handleCreatePage('', 'collection')}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] rounded-xl"
              >
                Create First Collection
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Collapsible Right-Hand Gemini AI Co-Writer Side Panel */}
      <GeminiPanel
        open={geminiPanelOpen}
        onClose={() => setGeminiPanelOpen(false)}
        currentPage={activePage}
        allPages={pages}
        useFullWikiContext={useFullWikiContext}
        onToggleFullWikiContext={setUseFullWikiContext}
        onInsertIntoCurrentPage={(richHtml) => {
          handleSaveSnapshot('Before inserting Gemini draft');
          editorRef.current?.insertRichHtmlAtEnd(richHtml);
        }}
        onCreatePageFromAi={async ({ title, icon, parentId, contentHtml }) => {
          await handleCreatePage(parentId, 'page', { title, icon, contentHtml });
        }}
      />

      {/* Mobile Floating Gemini AI Button (when panel is closed) */}
      {!geminiPanelOpen && (
        <button
          type="button"
          onClick={() => setGeminiPanelOpen(true)}
          className="fixed bottom-5 right-5 z-30 xl:hidden inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#1a73e8] hover:bg-[#155ec2] text-white text-xs font-semibold shadow-lg min-h-[46px]"
          aria-label="Open Gemini AI Co-Writer"
        >
          <Sparkles className="w-4 h-4" />
          <span>Gemini AI</span>
        </button>
      )}

      {/* Modals */}
      <RevisionHistoryModal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        page={activePage}
        revisions={revisions}
        onSaveSnapshot={handleSaveSnapshot}
        onRestoreRevision={handleRestoreRevision}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        workspaceName={profile?.workspaceName || 'Codexia'}
        onRenameWorkspace={handleRenameWorkspace}
        theme={theme}
        onToggleTheme={toggleTheme}
        authMode={authMode}
        pages={pages}
        onResetGuestDemo={authMode === 'guest' ? handleResetGuestDemo : undefined}
      />
    </div>
  );
}
