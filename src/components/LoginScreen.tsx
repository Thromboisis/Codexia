import React, { useState } from 'react';
import { BookOpen, Lock, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types/wiki';

interface LoginScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUnlock: (password: string) => Promise<void>;
  unlocking: boolean;
  authError: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  theme,
  onToggleTheme,
  onUnlock,
  unlocking,
  authError,
}) => {
  const [password, setPassword] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || unlocking) return;
    void onUnlock(password);
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BookOpen className="w-5 h-5 text-[#1a73e8] dark:text-blue-400" />
          <span className="font-display text-xl font-semibold tracking-tight">Codexia</span>
        </div>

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

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161b22] p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1a73e8] dark:text-blue-400">
              <Lock className="w-3.5 h-3.5" />
              <span>Self-Hosted Workspace Lock</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
              Unlock Your Codex
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Enter your workspace password configured via <code className="font-mono">APP_PASSWORD</code> to access your local wiki and AI co-writer.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Workspace password"
              autoFocus
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
            />

            {authError && (
              <p className="text-xs text-red-600 dark:text-red-400">{authError}</p>
            )}

            <button
              type="submit"
              disabled={unlocking || !password.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#1a73e8] hover:bg-[#155ec2] disabled:opacity-50 rounded-xl transition-colors min-h-[44px]"
            >
              <span>{unlocking ? 'Unlocking…' : 'Unlock Workspace'}</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
