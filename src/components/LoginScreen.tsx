import React, { useState } from 'react';
import { BookOpen, Lock, Moon, Sun } from 'lucide-react';
import { isDarkTheme, type CustomThemeDefinition, type ThemeId } from '../types/wiki';

interface LoginScreenProps {
  theme: ThemeId;
  customThemes?: CustomThemeDefinition[];
  onToggleTheme: () => void;
  onUnlock: (password: string) => Promise<void>;
  unlocking: boolean;
  authError: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  theme,
  customThemes = [],
  onToggleTheme,
  onUnlock,
  unlocking,
  authError,
}) => {
  const [password, setPassword] = useState('');
  const darkActive = isDarkTheme(theme, customThemes);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || unlocking) return;
    void onUnlock(password);
  };

  return (
    <div className="min-h-screen cx-canvas flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b cx-border">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BookOpen className="w-5 h-5 text-[var(--cx-accent)]" />
          <span className="font-display text-xl font-semibold tracking-tight">Codexia</span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border cx-border hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          aria-label="Toggle color theme"
        >
          {darkActive ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{darkActive ? 'Light Theme' : 'Dark Theme'}</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm rounded-2xl border cx-surface cx-border p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--cx-accent)]">
              <Lock className="w-3.5 h-3.5" />
              <span>Workspace Access</span>
            </div>
            <h1 className="font-display text-2xl font-semibold cx-heading">
              Unlock Your Codex
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Enter the workspace password to view and edit this wiki.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Workspace password"
              autoFocus
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border cx-border cx-canvas focus:outline-none focus:ring-2 focus:ring-[var(--cx-accent)]"
            />

            {authError && (
              <p className="text-xs text-red-600 dark:text-red-400">{authError}</p>
            )}

            <button
              type="submit"
              disabled={unlocking || !password.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold cx-accent-btn disabled:opacity-50 rounded-xl transition-colors min-h-[44px]"
            >
              <span>{unlocking ? 'Unlocking…' : 'Unlock Workspace'}</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
