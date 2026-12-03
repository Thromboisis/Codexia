import React from 'react';
import { BookOpen, Cloud, Compass, Layers, Moon, Sparkles, Sun, Table2 } from 'lucide-react';
import type { ThemeMode } from '../types/wiki';

interface LoginScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSignInWithGoogle: () => void;
  onEnterGuestMode: () => void;
  signingIn: boolean;
  authError: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  theme,
  onToggleTheme,
  onSignInWithGoogle,
  onEnterGuestMode,
  signingIn,
  authError,
}) => {
  return (
    <div className="min-h-screen bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Clean 3-zone header */}
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BookOpen className="w-5 h-5 text-[#1a73e8] dark:text-blue-400" />
          <span className="font-display text-xl font-semibold tracking-tight">Codexia</span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm text-slate-500 dark:text-slate-400">
          <span className="whitespace-nowrap">Real-Time Cloud Sync</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">Block &amp; Table Editor</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">Full-Wiki Gemini Co-Writer</span>
        </nav>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          aria-label="Toggle color theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </header>

      {/* Main split workspace entrance */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        {/* Left column: Value proposition & auth actions */}
        <div className="lg:col-span-6 space-y-6">
          <p className="text-xs font-medium text-[#1a73e8] dark:text-blue-400">
            Worldbuilding Wiki · Desktop &amp; Mobile Ready
          </p>
          <h1
            className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-slate-950 dark:text-white leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Build living worlds with structured lore and an AI co-writer that remembers every page.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
            Organize infinite nested realms, factions, and magic mechanics with instant internal
            backlinks, rich royal-blue tables, revision history, and real-time Cloud Firestore sync.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row gap-3 max-w-md">
            <button
              type="button"
              onClick={onSignInWithGoogle}
              disabled={signingIn}
              className="flex-1 inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] disabled:opacity-60 rounded-xl transition-colors min-h-[48px] whitespace-nowrap"
            >
              <Cloud className="w-4 h-4 shrink-0" />
              <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
            </button>

            <button
              type="button"
              onClick={onEnterGuestMode}
              disabled={signingIn}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-[#161b22] hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors min-h-[48px] whitespace-nowrap"
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>Guest / Local Demo Mode</span>
            </button>
          </div>

          {authError && (
            <div className="max-w-md p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 leading-relaxed">
              {authError}
            </div>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sign in with Google to sync collections, pages, and revision snapshots across desktop
            and mobile. Guest Mode saves locally in your browser so you can explore right away.
          </p>
        </div>

        {/* Right column: Architectural preview of Codexia workspace */}
        <div className="lg:col-span-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161b22] p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Guilds &amp; Factions / Major Factions of the Meridian
                </div>
                <div className="font-display text-xl font-semibold text-slate-900 dark:text-white mt-0.5">
                  ⚔️ Major Factions of the Meridian
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                4 backlinks
              </span>
            </div>

            {/* Preview of the signature styled royal-blue table */}
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1117]">
              <table className="w-full text-left text-xs border-collapse font-sans tabular-nums">
                <thead>
                  <tr className="bg-[#1a73e8] text-white">
                    <th className="px-3 py-2.5 font-semibold">Faction</th>
                    <th className="px-3 py-2.5 font-semibold">Seat of Power</th>
                    <th className="px-3 py-2.5 font-semibold">Posture</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                      Order of the Cobalt Quill
                    </td>
                    <td className="px-3 py-2">Spire of Vaelen</td>
                    <td className="px-3 py-2">Neutral Arbiter</td>
                  </tr>
                  <tr className="bg-slate-50/70 dark:bg-slate-900/40">
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                      Gilded Lantern Syndicate
                    </td>
                    <td className="px-3 py-2">Port Caldris</td>
                    <td className="px-3 py-2">Expansionist</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                      Tidewarden Compact
                    </td>
                    <td className="px-3 py-2">Reef Bastion</td>
                    <td className="px-3 py-2">Defensive</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Capability summary grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Layers className="w-3.5 h-3.5 text-[#1a73e8] dark:text-blue-400" />
                  <span>Nested Tree</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Infinite sub-pages, drag-and-drop, and [[ backlinks.
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Table2 className="w-3.5 h-3.5 text-[#1a73e8] dark:text-blue-400" />
                  <span>Rich Tables</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Header swatches, cell merge/split, and slash blocks.
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Sparkles className="w-3.5 h-3.5 text-[#1a73e8] dark:text-blue-400" />
                  <span>Lore Co-Writer</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Full-wiki consistency checks and 1-click page creation.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
