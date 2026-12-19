import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Moon,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldBan,
  Sun,
} from 'lucide-react';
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

async function parseJsonSafe<T>(res: Response): Promise<T> {
  const raw = await res.text();
  if (!raw) {
    return {} as T;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(
      `Server bilan aloqa o‘rnatilmoqda yoki vaqtinchalik xatolik (HTTP ${res.status}). Birozdan so‘ng qayta urinib ko‘ring.`
    );
  }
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
  const [showOwnerLogin, setShowOwnerLogin] = useState<boolean>(false);
  const [telegramIdInput, setTelegramIdInput] = useState<string>('');
  const [requestId, setRequestId] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [denyAnimKey, setDenyAnimKey] = useState<number>(0);

  useEffect(() => {
    if (!requestId) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/auth/poll-request?requestId=${encodeURIComponent(requestId)}`);
        const data = await parseJsonSafe<{
          status?: 'pending' | 'approved' | 'denied' | 'expired';
          token?: string;
          currentUser?: AuthOwnerProfile;
        }>(res);
        if (!active) return;
        if (data.status === 'approved' && data.token && data.currentUser) {
          onAuthenticated(data.token, data.currentUser);
        } else if (data.status === 'denied') {
          setRequestId(null);
          setCodeInput('');
          setError(t.accessDeniedTitle);
          setDenyAnimKey((k) => k + 1);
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
  }, [requestId, onAuthenticated, t.accessDeniedTitle]);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const numId = Number(telegramIdInput.trim());
    if (!Number.isInteger(numId) || numId <= 0) {
      setError(t.idPlaceholder);
      setDenyAnimKey((k) => k + 1);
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
      const data = await parseJsonSafe<{ ok?: boolean; requestId?: string; error?: string }>(res);
      if (!res.ok || !data.requestId) {
        if (res.status === 403 || res.status === 401) {
          throw new Error(t.accessDeniedTitle);
        }
        throw new Error(data.error || t.accessDeniedTitle);
      }
      setRequestId(data.requestId);
      setCodeInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.accessDeniedTitle);
      setDenyAnimKey((k) => k + 1);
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
      const data = await parseJsonSafe<{
        ok?: boolean;
        token?: string;
        currentUser?: AuthOwnerProfile;
        error?: string;
      }>(res);
      if (!res.ok || !data.token || !data.currentUser) {
        throw new Error(data.error || t.accessDeniedTitle);
      }
      onAuthenticated(data.token, data.currentUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.accessDeniedTitle);
      setDenyAnimKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    const numId = Number(telegramIdInput.trim());
    if (!Number.isInteger(numId) || numId <= 0) {
      setError(t.idPlaceholder);
      setDenyAnimKey((k) => k + 1);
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
      const data = await parseJsonSafe<{
        ok?: boolean;
        token?: string;
        currentUser?: AuthOwnerProfile;
        error?: string;
      }>(res);
      if (!res.ok || !data.token || !data.currentUser) {
        throw new Error(data.error || t.accessDeniedTitle);
      }
      onAuthenticated(data.token, data.currentUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.accessDeniedTitle);
      setDenyAnimKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  const isHardDeniedView = !checking && !bootstrapRequired && (Boolean(telegramDeniedError) || !showOwnerLogin);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-display font-bold text-sm sm:text-base tracking-tight whitespace-nowrap shrink-0">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <span>NEXUS AI MANAGER</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
        {checking ? (
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex items-center justify-center gap-3 text-sm text-slate-600 dark:text-slate-300">
            <RefreshCw className="w-4 h-4 animate-spin text-rose-600 shrink-0" />
            <span>{t.checkingTelegram}</span>
          </div>
        ) : isHardDeniedView ? (
          <div
            key={`denied-${denyAnimKey}-${telegramDeniedError ? 'tg' : 'web'}`}
            className="nexus-red-shake w-full max-w-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-900/80 rounded-xl shadow-sm p-6 sm:p-8 space-y-6"
          >
            <div className="text-center space-y-5">
              {/* Red Animated Access-Denied Radar Emblem */}
              <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className="nexus-red-ring-1 absolute inset-0 rounded-full border-2 border-rose-500/60 dark:border-rose-500/50"
                />
                <span
                  aria-hidden="true"
                  className="nexus-red-ring-2 absolute inset-0 rounded-full border border-rose-500/45 dark:border-rose-400/40"
                />
                <div className="nexus-red-breathe relative w-16 h-16 rounded-2xl bg-rose-600 text-white shadow-lg shadow-rose-600/30 flex items-center justify-center overflow-hidden">
                  <span
                    aria-hidden="true"
                    className="nexus-red-scan absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-transparent via-white/35 to-transparent pointer-events-none"
                  />
                  <ShieldBan className="w-8 h-8 relative z-10" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{t.accessDeniedBadge}</span>
                </div>

                <h1 className="text-xl sm:text-2xl font-bold text-rose-600 dark:text-rose-400 tracking-tight">
                  {t.accessDeniedTitle}
                </h1>

                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t.accessDeniedSubtitle}
                </p>
              </div>
            </div>

            {/* Admin access pricing, payment phone, and included capabilities */}
            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  {t.becomeAdminTitle}
                </h2>
                <span className="text-xs sm:text-sm font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                  {t.becomeAdminPrice}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-3.5 rounded-lg bg-slate-50 dark:bg-slate-950">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {t.becomeAdminPhoneLabel}
                </span>
                <a
                  href="tel:+998910707338"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span>+998 91 070 73 38</span>
                </a>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t.becomeAdminIncludesTitle}
                </p>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t.becomeAdminFeatures.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {!telegramDeniedError && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowOwnerLogin(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{t.ownerLoginToggle}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div
            key={`auth-${denyAnimKey}`}
            className={`w-full max-w-md bg-white dark:bg-slate-900 border rounded-xl shadow-sm p-5 sm:p-6 space-y-5 ${
              error
                ? 'nexus-red-shake border-rose-300 dark:border-rose-900/80'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="relative w-10 h-10 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0 overflow-hidden">
                  <span
                    aria-hidden="true"
                    className="nexus-red-scan absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-transparent via-white/30 to-transparent pointer-events-none"
                  />
                  <Lock className="w-5 h-5 relative z-10" />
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

              {!bootstrapRequired && (
                <button
                  type="button"
                  onClick={() => {
                    setShowOwnerLogin(false);
                    setRequestId(null);
                    setCodeInput('');
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-md shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.backToLocked}</span>
                </button>
              )}
            </div>

            {bootstrapRequired ? (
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
                {error && (
                  <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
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
                  <label
                    htmlFor="lock-owner-id"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.idLabel}
                  </label>
                  <input
                    id="lock-owner-id"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={telegramIdInput}
                    onChange={(e) => setTelegramIdInput(e.target.value)}
                    placeholder={t.idPlaceholder}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <ShieldBan className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{error}</span>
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
                  <label
                    htmlFor="lock-otp-code"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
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
                  <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <ShieldBan className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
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

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-3">
              {t.strangerNote}
            </p>
          </div>
        )}
      </main>
    </div>
  );
};
