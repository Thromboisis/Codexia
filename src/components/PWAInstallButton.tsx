import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  const handleInstallClick = async () => {
    setInstalling(true);
    try {
      await install();
    } finally {
      setInstalling(false);
    }
  };

  if (variant === 'card') {
    if (isInstalled) {
      return (
        <div className="flex items-center gap-2.5 p-3 rounded-xl border cx-border cx-surface text-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold cx-heading">App Installed</div>
            <p className="text-[11px] cx-muted mt-0.5">
              Codexia is running in standalone app mode on this device.
            </p>
          </div>
        </div>
      );
    }

    if (isInstallable) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border cx-border cx-surface">
          <div className="min-w-0">
            <div className="text-xs font-semibold cx-heading">Install Codexia on this device</div>
            <p className="text-[11px] cx-muted mt-0.5">
              Launch Codexia in its own app window from your desktop or home screen.
            </p>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            disabled={installing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cx-accent-btn transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{installing ? 'Installing…' : 'Install App'}</span>
          </button>
        </div>
      );
    }

    if (isIOS) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border cx-border cx-surface">
          <div className="min-w-0">
            <div className="text-xs font-semibold cx-heading">Add Codexia to Home Screen</div>
            <p className="text-[11px] cx-muted mt-0.5">
              In Safari, tap <strong>Share</strong> then choose <strong>Add to Home Screen</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cx-border cx-canvas cx-heading hover:border-[var(--cx-accent)] transition-colors whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>How to Install</span>
          </button>

          {showIOSGuide && (
            <IOSInstallModal onClose={() => setShowIOSGuide(false)} />
          )}
        </div>
      );
    }

    return (
      <div className="p-3 rounded-xl border cx-border cx-surface text-xs">
        <div className="font-semibold cx-heading">Install as Desktop or Mobile App</div>
        <p className="text-[11px] cx-muted mt-0.5 leading-relaxed">
          Use your browser&apos;s address bar install icon or menu (<strong>Install Codexia</strong>{' '}
          / <strong>Add to Home Screen</strong>) in Chrome, Edge, or Safari to install Codexia as a
          standalone app.
        </p>
      </div>
    );
  }

  // Header variant: suppress when already running in standalone/desktop mode
  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={handleInstallClick}
        disabled={installing}
        className="cx-header-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[38px] disabled:opacity-60"
        title="Install Codexia as an app on this device"
        aria-label="Install Codexia app"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{installing ? 'Installing…' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="cx-header-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
          title="Install Codexia on iPhone or iPad"
          aria-label="Install Codexia on iOS"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Install</span>
        </button>

        {showIOSGuide && <IOSInstallModal onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  return null;
};

const IOSInstallModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div
    className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
    onClick={onClose}
  >
    <div
      className="w-full max-w-sm rounded-2xl border cx-border cx-canvas p-5 shadow-2xl"
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-title"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id="ios-install-title" className="text-sm font-semibold cx-heading">
          Install Codexia on iPhone / iPad
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg cx-muted hover:text-[var(--cx-heading)] hover:bg-black/5 dark:hover:bg-white/10"
          aria-label="Close install instructions"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <ol className="mt-3 space-y-2.5 text-xs cx-muted leading-relaxed list-decimal list-inside">
        <li>
          Tap the{' '}
          <span className="inline-flex items-center gap-1 font-semibold cx-heading">
            <Share className="w-3.5 h-3.5 inline text-[var(--cx-accent)]" />
            Share
          </span>{' '}
          button in Safari&apos;s toolbar.
        </li>
        <li>
          Scroll down and tap <strong className="cx-heading">Add to Home Screen</strong>.
        </li>
        <li>
          Tap <strong className="cx-heading">Add</strong> in the top corner to install Codexia.
        </li>
      </ol>

      <button
        type="button"
        onClick={onClose}
        className="mt-4 w-full rounded-lg py-2 text-xs font-semibold cx-accent-btn transition-colors"
      >
        Got it
      </button>
    </div>
  </div>
);
