import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Lock, Moon, RefreshCw, ShieldAlert, Sun } from 'lucide-react';
import type { AppLang, Translations } from '../i18n';

export interface AuthOwnerProfile {
  id: number;
  role: 'owner1' | 'owner2' | 'owner' | 'stranger';
  authorized: boolean;
  source?: 'env' | 'added';
  fullName: string | null;
  username: string | null;
  bio: string | null;
  avatarUrl?: string | null;
  profileSource: string;
}

interface LockScreenProps {
  lang: AppLang;
  onLangChange: (lang: AppLang) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  t: Translations['lock'];
  checking: boolean;
  bootstrapRequired: boolean;
  hasBotToken: boolean;
  botUsername: string | null;
  telegramDeniedError: string | null;
  onAuthenticated: (token: string, user: AuthOwnerProfile) => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  lang,
  onLangChange,
  darkMode,
  onToggleTheme,
  t,
  checking,
  bootstrapRequired,
  botUsername,
  telegramDeniedError,
  onAuthenticated,
}) => {
  const [telegramIdInput, setTelegramIdInput] = useState<string>('');
  const [requestId, setRequestId] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!requestId) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/auth/poll-request?requestId=${encodeURIComponent(requestId)}`);
        const data = (await res.json()) as {
          status?: 'pending' | 'approved' | 'denied' | 'expired';
          token?: string;
          currentUser?: AuthOwnerProfile;
        };
        if (!active) return;
        if (data.status === 'approved' && data.token && data.currentUser) {
          onAuthenticated(data.token, data.currentUser);
        } else if (data.status === 'denied') {
          setRequestId(null);
          setCodeInput('');
          setError('Kirish Telegram orqali rad etildi.');
        } else if (data.status === 'expired') {
          setRequestId(null);
          setCodeInput('');
          setError('Tasdiqlash kodi muddati tugadi. Qaytadan so‘rang.');
        }
      } catch {
        // Ignore transient poll error
      }
    }, 2000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [requestId, onAuthenticated]);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const numId = Number(telegramIdInput.trim());
    if (!Number.isInteger(numId) || numId <= 0) {
      setError(t.idPlaceholder);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telegramId: numId }),
      });
      const data = (await res.json()) as { ok?: boolean; requestId?: string; error?: string };
      if (!res.ok || !data.requestId) {
        throw new Error(data.error || 'Kod yuborib bo‘lmadi.');
      }
      setRequestId(data.requestId);
      setCodeInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, code: codeInput.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        currentUser?: AuthOwnerProfile;
        error?: string;
      };
      if (!res.ok || !data.token || !data.currentUser) {
        throw new Error(data.error || 'Kod noto‘g‘ri.');
      }
      onAuthenticated(data.token, data.currentUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    const numId = Number(telegramIdInput.trim());
    if (!Number.isInteger(numId) || numId <= 0) {
      setError(t.idPlaceholder);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telegramId: numId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        currentUser?: AuthOwnerProfile;
        error?: string;
      };
      if (!res.ok || !data.token || !data.currentUser) {
        throw new Error(data.error || 'Xatolik');
      }
      onAuthenticated(data.token, data.currentUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-display font-bold text-sm sm:text-base tracking-tight">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <span>NEXUS AI MANAGER</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700">
            {(['uz', 'ru', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={`px-2 py-1 text-[11px] font-semibold rounded uppercase transition-colors ${
                  lang === code
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center justify-center w-8 h-8 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                {t.title}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {t.subtitle}
              </p>
            </div>
          </div>

          {checking ? (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              <RefreshCw className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
              <span>{t.checkingTelegram}</span>
            </div>
          ) : telegramDeniedError ? (
            <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/70 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t.telegramDeniedTitle}</span>
              </div>
              <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                {telegramDeniedError}
              </p>
            </div>
          ) : bootstrapRequired ? (
            <form onSubmit={handleBootstrap} className="space-y-3">
              <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 space-y-1">
                <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">{t.bootstrapTitle}</p>
                <p className="text-[11px] text-blue-800 dark:text-blue-300 leading-relaxed">{t.bootstrapDesc}</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.idLabel}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={telegramIdInput}
                  onChange={(e) => setTelegramIdInput(e.target.value)}
                  placeholder={t.idPlaceholder}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
              {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md transition-colors"
              >
                {loading ? t.verifying : t.bootstrapBtn}
              </button>
            </form>
          ) : !requestId ? (
            <form onSubmit={handleRequestCode} className="space-y-3">
              <div>
                <label htmlFor="lock-owner-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.idLabel}
                </label>
                <input
                  id="lock-owner-id"
                  type="text"
                  inputMode="numeric"
                  value={telegramIdInput}
                  onChange={(e) => setTelegramIdInput(e.target.value)}
                  placeholder={t.idPlaceholder}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 rounded-md transition-opacity"
              >
                <KeyRound className="w-4 h-4" />
                <span>{loading ? t.sendingCode : t.requestCodeBtn}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyCode} className="space-y-3">
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-1.5">
                <div className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t.codeSentHint(botUsername)}</span>
                </div>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                  <span>{t.waitingTelegramConfirm}</span>
                </p>
              </div>

              <div>
                <label htmlFor="lock-otp-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t.codeLabel}
                </label>
                <input
                  id="lock-otp-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder={t.codePlaceholder}
                  className="w-full px-3 py-2 text-base font-mono tracking-[0.25em] text-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="submit"
                  disabled={loading || codeInput.trim().length < 4}
                  className="flex-1 py-2.5 px-4 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md transition-colors"
                >
                  {loading ? t.verifying : t.verifyCodeBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRequestId(null);
                    setCodeInput('');
                    setError(null);
                  }}
                  className="py-2.5 px-3 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                >
                  {t.changeIdBtn}
                </button>
              </div>
            </form>
          )}

          {botUsername && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
              <span>@{botUsername}</span>
              <a
                href={`https://t.me/${botUsername}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                <span>{t.openBotLink}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-3">
            {t.strangerNote}
          </p>
        </div>
      </main>
    </div>
  );
};
