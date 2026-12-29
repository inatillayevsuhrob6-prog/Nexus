import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Moon,
  Phone,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldBan,
  Sun,
  HelpCircle,
} from 'lucide-react';
import type { AppLang, Translations } from '../i18n';
import { SHOWCASE_I18N } from '../lib/showcaseI18n';
import { DEFAULT_SITE_CONFIG, formatPhoneHref, type SiteConfig } from '../lib/siteConfig';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

export interface AuthOwnerProfile {
  id: number;
  role: 'owner1' | 'owner2' | 'owner' | 'stranger';
  authorized: boolean;
  source?: 'env' | 'added';
  isSuperAdmin?: boolean;
  isRootOwner?: boolean;
  isPanelAdmin?: boolean;
  accountType?: 'admin' | 'user';
  canViewChannels?: boolean;
  permissions?: {
    accountType?: 'admin' | 'user';
    canViewChannels: boolean;
    allowedChannelIds: number[];
  };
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
  siteConfig?: SiteConfig;
  checking: boolean;
  bootstrapRequired: boolean;
  hasBotToken: boolean;
  botUsername: string | null;
  telegramDeniedError: string | null;
  initialMode?: 'telegram' | 'db';
  dbSetupState?: {
    setupToken: string;
    telegramId?: number;
    userName?: string | null;
  } | null;
  hintDbLogin?: string | null;
  onBackToShowcase?: () => void;
  onAccessApproved?: (state: {
    setupToken: string;
    telegramId?: number;
    userName?: string | null;
  }) => void;
  onAuthenticated: (token: string, user: AuthOwnerProfile, savedLogin?: string | null) => void;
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
  siteConfig,
  checking,
  bootstrapRequired,
  botUsername,
  telegramDeniedError,
  initialMode = 'telegram',
  dbSetupState = null,
  hintDbLogin = null,
  onBackToShowcase,
  onAccessApproved,
  onAuthenticated,
}) => {
  const cfg = siteConfig ?? DEFAULT_SITE_CONFIG;
  const loginCfg = cfg.login;
  const animationsEnabled = cfg.design.animationsEnabled;
  const cursorEffectEnabled = cfg.design.cursorEffectEnabled && animationsEnabled;
  const customImage = loginCfg.imageDataUrl && loginCfg.imageDataUrl.startsWith('data:image/')
    ? loginCfg.imageDataUrl
    : null;

  const LAST_DB_LOGIN_KEY = 'nexus_last_db_login';
  const [showOwnerLogin, setShowOwnerLogin] = useState<boolean>(
    initialMode === 'db' || Boolean(dbSetupState)
  );
  const [authMode, setAuthMode] = useState<'telegram' | 'db'>(initialMode);
  const [dbLoginInput, setDbLoginInput] = useState<string>(() => {
    if (hintDbLogin) return hintDbLogin;
    try {
      return localStorage.getItem(LAST_DB_LOGIN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [dbPasswordInput, setDbPasswordInput] = useState<string>('');
  const [showDbPassword, setShowDbPassword] = useState<boolean>(false);
  const [rememberLogin, setRememberLogin] = useState<boolean>(true);
  const [setupLoginInput, setSetupLoginInput] = useState<string>('');
  const [setupPasswordInput, setSetupPasswordInput] = useState<string>('');
  const [setupConfirmInput, setSetupConfirmInput] = useState<string>('');
  const [showSetupPassword, setShowSetupPassword] = useState<boolean>(false);
  const [telegramIdInput, setTelegramIdInput] = useState<string>('');
  const [requestId, setRequestId] = useState<string | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'self' | 'owner_approval'>('self');
  const [codeInput, setCodeInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [denyAnimKey, setDenyAnimKey] = useState<number>(0);
  const [imageBroken, setImageBroken] = useState<boolean>(false);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);

  // Public access request state (sends 6-digit code strictly to the 2 founding owners)
  const [accessTgId, setAccessTgId] = useState<string>(() => {
    try {
      const tgWebApp = (
        window as unknown as {
          Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } };
        }
      ).Telegram?.WebApp;
      const uid = tgWebApp?.initDataUnsafe?.user?.id;
      return uid && Number.isInteger(uid) && uid > 0 ? String(uid) : '';
    } catch {
      return '';
    }
  });
  const [accessName, setAccessName] = useState<string>('');
  const [accessRequestId, setAccessRequestId] = useState<string | null>(null);
  const [accessCode, setAccessCode] = useState<string>('');
  const [accessBusy, setAccessBusy] = useState<boolean>(false);
  const [accessAlreadyReg, setAccessAlreadyReg] = useState<boolean>(false);
  const [accessMsg, setAccessMsg] = useState<{
    type: 'ok' | 'err' | 'denied';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (dbSetupState) {
      setShowOwnerLogin(true);
      setError(null);
      return;
    }
    if (initialMode === 'db') {
      setShowOwnerLogin(true);
      setAuthMode('db');
    } else {
      setAuthMode('telegram');
    }
  }, [initialMode, dbSetupState]);

  useEffect(() => {
    if (hintDbLogin) {
      setDbLoginInput(hintDbLogin);
    }
  }, [hintDbLogin]);

  useEffect(() => {
    setImageBroken(false);
  }, [customImage]);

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

  useEffect(() => {
    if (!accessRequestId) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/auth/poll-access?requestId=${encodeURIComponent(accessRequestId)}`
        );
        const data = await parseJsonSafe<{
          status?: 'pending' | 'approved' | 'denied' | 'expired';
          setupToken?: string;
          telegramId?: number;
          userName?: string | null;
        }>(res);
        if (!active) return;
        if (data.status === 'approved' && data.setupToken) {
          setAccessRequestId(null);
          setAccessCode('');
          setAccessMsg({
            type: 'ok',
            text: 'Tasdiqlandi! Shaxsiy bazangiz uchun login va parol o‘rnating.',
          });
          onAccessApproved?.({
            setupToken: data.setupToken,
            telegramId: data.telegramId,
            userName: data.userName ?? null,
          });
        } else if (data.status === 'denied') {
          setAccessRequestId(null);
          setAccessCode('');
          setAccessMsg({
            type: 'denied',
            text: 'So‘rovingiz rad etildi. Iltimos, to‘lovdan so‘ng @inatillayev_070 ga murojaat qiling.',
          });
          setDenyAnimKey((k) => k + 1);
        } else if (data.status === 'expired') {
          setAccessRequestId(null);
          setAccessCode('');
          setAccessMsg({
            type: 'err',
            text: 'So‘rov muddati tugadi. Qaytadan ID yuboring.',
          });
        }
      } catch {
        // Ignore transient poll error
      }
    }, 2500);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [accessRequestId, onAccessApproved]);

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    const numId = Number(accessTgId.trim());
    if (!Number.isInteger(numId) || numId <= 0) {
      setAccessAlreadyReg(false);
      setAccessMsg({
        type: 'err',
        text: 'To‘g‘ri raqamli Telegram ID kiriting (masalan: 123456789).',
      });
      return;
    }
    setAccessBusy(true);
    setAccessMsg(null);
    setAccessAlreadyReg(false);
    try {
      const res = await fetch('/api/auth/request-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegramId: numId,
          fullName: accessName.trim(),
        }),
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        requestId?: string;
        alreadyRegistered?: boolean;
        message?: string;
        error?: string;
      }>(res);
      if (res.status === 409 && data.alreadyRegistered) {
        setAccessAlreadyReg(true);
        setAccessMsg({
          type: 'ok',
          text:
            data.error ||
            'Bu Telegram ID allaqachon tizimga qo‘shilgan! «Telegram ID» yoki «Bazaga kirish» orqali kiring.',
        });
        return;
      }
      if (!res.ok || !data.requestId) {
        throw new Error(
          data.error || 'So‘rov yuborib bo‘lmadi. ID ingizni @inatillayev_070 ga yuboring.'
        );
      }
      setAccessRequestId(data.requestId);
      setAccessCode('');
      setAccessMsg({
        type: 'ok',
        text:
          data.message ||
          'So‘rovingiz va 6 xonali kod 2 ta asosiy egaga yuborildi. Tasdiqlashlarini kuting yoki @inatillayev_070 ga murojaat qiling.',
      });
    } catch (err) {
      setAccessMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'So‘rov yuborib bo‘lmadi. ID ingizni @inatillayev_070 ga yuboring.',
      });
    } finally {
      setAccessBusy(false);
    }
  };

  const handleVerifyAccessCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessRequestId) return;
    const cleanCode = accessCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setAccessMsg({
        type: 'err',
        text: '6 xonali raqamli tasdiqlash kodini kiriting.',
      });
      return;
    }
    setAccessBusy(true);
    setAccessMsg(null);
    try {
      const res = await fetch('/api/auth/verify-access-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: accessRequestId, code: cleanCode }),
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        setupToken?: string;
        telegramId?: number;
        userName?: string | null;
        error?: string;
      }>(res);
      if (!res.ok || !data.setupToken) {
        throw new Error(data.error || 'Tasdiqlash kodi noto‘g‘ri.');
      }
      setAccessRequestId(null);
      setAccessCode('');
      onAccessApproved?.({
        setupToken: data.setupToken,
        telegramId: data.telegramId,
        userName: data.userName ?? null,
      });
    } catch (err) {
      setAccessMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Tasdiqlash kodi noto‘g‘ri.',
      });
    } finally {
      setAccessBusy(false);
    }
  };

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
      const data = await parseJsonSafe<{
        ok?: boolean;
        requestId?: string;
        deliveryMode?: 'self' | 'owner_approval';
        error?: string;
      }>(res);
      if (!res.ok || !data.requestId) {
        if (res.status === 403 || res.status === 401) {
          throw new Error(t.accessDeniedTitle);
        }
        throw new Error(data.error || t.accessDeniedTitle);
      }
      setDeliveryMode(data.deliveryMode === 'owner_approval' ? 'owner_approval' : 'self');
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

  const handleDbLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const login = dbLoginInput.trim().toLowerCase();
    if (!login || !dbPasswordInput) {
      setError('Login va parolni kiriting.');
      setDenyAnimKey((k) => k + 1);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/db-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          login,
          password: dbPasswordInput,
          rememberMe: rememberLogin,
        }),
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        token?: string;
        currentUser?: AuthOwnerProfile;
        savedLogin?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data.token || !data.currentUser) {
        throw new Error(data.error || 'Login yoki parol noto‘g‘ri.');
      }
      try {
        if (rememberLogin) {
          localStorage.setItem(LAST_DB_LOGIN_KEY, data.savedLogin || login);
        } else {
          localStorage.removeItem(LAST_DB_LOGIN_KEY);
        }
      } catch {
        // Ignore storage errors
      }
      onAuthenticated(data.token, data.currentUser, data.savedLogin || login);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login yoki parol noto‘g‘ri.');
      setDenyAnimKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleDbSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dbSetupState?.setupToken) {
      setError('Sozlash sessiyasi topilmadi. Ilovani Telegramdan qayta oching.');
      return;
    }
    const login = setupLoginInput.trim().toLowerCase();
    if (!/^[a-z0-9._@-]{1,32}$/.test(login)) {
      setError('Login 1–32 ta belgi bo‘lsin (lotin harflari, raqam, @, nuqta, _ yoki -).');
      setDenyAnimKey((k) => k + 1);
      return;
    }
    if (setupPasswordInput.length < 1 || setupPasswordInput.length > 128) {
      setError('Parolni kiriting (1–128 ta belgi).');
      setDenyAnimKey((k) => k + 1);
      return;
    }
    if (setupPasswordInput !== setupConfirmInput) {
      setError('Parollar bir-biriga mos kelmadi.');
      setDenyAnimKey((k) => k + 1);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/db-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          setupToken: dbSetupState.setupToken,
          login,
          password: setupPasswordInput,
          rememberMe: rememberLogin,
        }),
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        token?: string;
        currentUser?: AuthOwnerProfile;
        savedLogin?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data.token || !data.currentUser) {
        throw new Error(data.error || 'Bazani sozlab bo‘lmadi.');
      }
      try {
        localStorage.setItem(LAST_DB_LOGIN_KEY, data.savedLogin || login);
      } catch {
        // Ignore storage errors
      }
      onAuthenticated(data.token, data.currentUser, data.savedLogin || login);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bazani sozlab bo‘lmadi.');
      setDenyAnimKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  };

  const handlePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cursorEffectEnabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setPointerPos({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    });
  };

  const isHardDeniedView =
    !checking &&
    !bootstrapRequired &&
    !dbSetupState &&
    (Boolean(telegramDeniedError) || !showOwnerLogin);
  const showCustomImage = Boolean(customImage && !imageBroken);

  // Use admin-edited texts (with Uzbek screenshot defaults) while keeping multi-language fallback
  const badgeText = lang === 'uz' ? loginCfg.badgeText : t.accessDeniedBadge;
  const headingText = lang === 'uz' ? loginCfg.title : t.accessDeniedTitle;
  const subtitleText = lang === 'uz' ? loginCfg.subtitle : t.accessDeniedSubtitle;
  const pricingTitle = lang === 'uz' ? loginCfg.pricingTitle : t.becomeAdminTitle;
  const priceLabel = lang === 'uz' ? loginCfg.priceLabel : t.becomeAdminPrice;
  const phoneLabel = lang === 'uz' ? loginCfg.phoneLabel : t.becomeAdminPhoneLabel;
  const phoneNumber = loginCfg.phoneNumber || '+998 91 070 73 38';
  const includesTitle = lang === 'uz' ? loginCfg.includesTitle : t.becomeAdminIncludesTitle;
  const featuresList = lang === 'uz' ? loginCfg.features : t.becomeAdminFeatures;

  return (
    <div
      className={`min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col relative overflow-x-hidden ${
        animationsEnabled ? 'nexus-anim-enabled' : ''
      }`}
      onMouseMove={handlePointerMove}
      onMouseLeave={() => setPointerPos(null)}
    >
      {/* Ambient subtle backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-32 left-1/2 -translate-x-1/2 w-[780px] h-[380px] rounded-full opacity-[0.07] dark:opacity-[0.14] blur-3xl bg-rose-500 transition-transform duration-300"
          style={
            pointerPos
              ? {
                  transform: `translate(calc(-50% + ${(pointerPos.x - 50) * 0.4}px), ${(pointerPos.y - 50) * 0.25}px)`,
                }
              : undefined
          }
        />
        <div className="absolute bottom-[-140px] right-[-100px] w-[520px] h-[320px] rounded-full opacity-[0.05] dark:opacity-[0.1] blur-3xl bg-blue-600" />
      </div>

      <header className="relative z-10 h-14 px-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          {onBackToShowcase && !telegramDeniedError && (
            <button
              type="button"
              onClick={onBackToShowcase}
              className="nexus-btn-press inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{SHOWCASE_I18N[lang].nav.backToSite}</span>
            </button>
          )}
          <div className="flex items-center gap-2.5 font-display font-bold text-sm sm:text-base tracking-tight whitespace-nowrap shrink-0">
            <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-sm shadow-rose-600/25">
              <Lock className="w-3.5 h-3.5 shrink-0" />
            </div>
            <span>NEXUS AI MANAGER</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700">
            {(['uz', 'ru', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={`nexus-btn-press px-2 py-1 text-[11px] font-semibold rounded uppercase transition-colors ${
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
            aria-label="Mavzuni almashtirish"
            className="nexus-btn-press inline-flex items-center justify-center w-8 h-8 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8">
        {checking ? (
          <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-200 dark:border-slate-800 rounded-2xl p-7 flex flex-col items-center gap-4 shadow-sm">
            <div className="relative w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center">
              <RefreshCw className="w-5 h-5 animate-spin text-rose-600 dark:text-rose-400" />
            </div>
            <div className="text-center space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.checkingTelegram}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Xavfsiz sessiya tekshirilmoqda...
              </p>
            </div>
            <div className="w-full space-y-2 pt-1">
              <div className="nexus-skeleton h-2.5 w-3/4 mx-auto rounded" />
              <div className="nexus-skeleton h-2.5 w-1/2 mx-auto rounded" />
            </div>
          </div>
        ) : isHardDeniedView ? (
          <div
            key={`denied-${denyAnimKey}-${telegramDeniedError ? 'tg' : 'web'}`}
            className={`nexus-fade-up nexus-red-shake w-full ${
              showCustomImage ? 'max-w-5xl' : 'max-w-[560px]'
            } bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-rose-300/90 dark:border-rose-900/80 rounded-2xl shadow-xl shadow-rose-950/5 dark:shadow-black/40 overflow-hidden`}
          >
            <div className={showCustomImage ? 'grid lg:grid-cols-12 items-stretch' : ''}>
              {showCustomImage && (
                <div className="relative lg:col-span-5 min-h-[220px] lg:min-h-full bg-slate-900 overflow-hidden">
                  <img
                    src={customImage ?? ''}
                    alt="NEXUS AI MANAGER kirish oynasi"
                    referrerPolicy="no-referrer"
                    onError={() => setImageBroken(true)}
                    className="w-full h-full object-cover object-center"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-slate-950/20"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-white space-y-1.5">
                    <p className="text-xs font-medium text-white/80 tracking-wide">
                      NEXUS AI MANAGER
                    </p>
                    <p className="font-display text-lg font-bold leading-snug text-balance">
                      {headingText}
                    </p>
                  </div>
                </div>
              )}

              <div className={`${showCustomImage ? 'lg:col-span-7' : ''} p-6 sm:p-8 lg:p-9 space-y-6`}>
                {/* Header & Shield Emblem */}
                <div className="text-center space-y-4">
                  <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="nexus-red-ring-1 absolute inset-0 rounded-full border-2 border-rose-500/55 dark:border-rose-500/45"
                    />
                    <span
                      aria-hidden="true"
                      className="nexus-red-ring-2 absolute inset-0 rounded-full border border-rose-400/45 dark:border-rose-400/35"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-2 rounded-full bg-rose-500/10 dark:bg-rose-500/15"
                    />
                    <div className="nexus-red-breathe relative w-16 h-16 rounded-2xl bg-gradient-to-br from-rose-500 via-rose-600 to-rose-700 text-white shadow-lg shadow-rose-600/35 flex items-center justify-center overflow-hidden">
                      <span
                        aria-hidden="true"
                        className="nexus-red-scan absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-transparent via-white/40 to-transparent pointer-events-none"
                      />
                      <ShieldBan className="w-8 h-8 relative z-10" strokeWidth={2} />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 tracking-wide">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>{badgeText}</span>
                    </div>

                    <h1 className="font-display text-2xl sm:text-[28px] font-bold text-rose-600 dark:text-rose-400 tracking-tight leading-tight text-balance">
                      {headingText}
                    </h1>

                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
                      {subtitleText}
                    </p>
                  </div>
                </div>

                {/* Admin access pricing, payment phone, and included capabilities */}
                <div className="pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-4 text-left">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      {pricingTitle}
                    </h2>
                    <span className="text-sm font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {priceLabel}
                    </span>
                  </div>

                  <a
                    href={formatPhoneHref(phoneNumber)}
                    className="nexus-btn-press group flex flex-wrap items-center justify-between gap-2 py-3 px-4 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-800 transition-colors"
                  >
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      {phoneLabel}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400 group-hover:underline whitespace-nowrap">
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>{phoneNumber}</span>
                    </span>
                  </a>

                  <a
                    href="https://t.me/inatillayev_070"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nexus-btn-press group flex flex-wrap items-center justify-between gap-2 py-3 px-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60 hover:border-blue-400 dark:hover:border-blue-700 transition-colors"
                  >
                    <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      To‘lov qiling va Telegram ID ingizni yuboring — sizni qo‘shamiz
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-blue-600 dark:text-blue-400 group-hover:underline whitespace-nowrap">
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span>@inatillayev_070</span>
                    </span>
                  </a>

                  {loginCfg.showLoginFeatures && featuresList.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {includesTitle}
                      </p>
                      <ul className="space-y-2 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {featuresList.map((feat, idx) => (
                          <li key={`${idx}-${feat.slice(0, 16)}`} className="flex items-start gap-2.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Step-by-step Telegram ID guide */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                      <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>Telegram ID ni qanday topaman?</span>
                    </div>
                    <ol className="space-y-1.5 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 leading-relaxed list-decimal list-inside">
                      <li>
                        Botga <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">/start</span> bosing (ID darhol chiqadi) yoki{' '}
                        <a
                          href="https://t.me/userinfobot"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          @userinfobot
                        </a>{' '}
                        ni ochib Start bosing.
                      </li>
                      <li>Chiqqan faqat raqamli ID ni nusxalang (masalan: <span className="font-mono">123456789</span>).</li>
                      <li>Quyidagi maydonga kiritib, «So‘rov yuborish» tugmasini bosing.</li>
                    </ol>
                  </div>

                  {/* Public access request form (codes go strictly to the 2 founding owners) */}
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="space-y-0.5">
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        Qo‘shilish so‘rovi (ID kiritish)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        Tasdiqlash kodi faqat tizimning 2 ta asosiy egasiga boradi. Tasdiqlangach, shaxsiy bazangizni sozlaysiz.
                      </p>
                    </div>

                    {!accessRequestId ? (
                      <form onSubmit={handleRequestAccess} className="space-y-2.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={accessTgId}
                          onChange={(e) => setAccessTgId(e.target.value)}
                          placeholder="Telegram ID (masalan: 123456789)"
                          className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                        />
                        <input
                          type="text"
                          maxLength={80}
                          value={accessName}
                          onChange={(e) => setAccessName(e.target.value)}
                          placeholder="Ismingiz (ixtiyoriy)"
                          className="w-full px-3.5 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                        />
                        <button
                          type="submit"
                          disabled={accessBusy}
                          className="nexus-btn-press w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{accessBusy ? 'Yuborilmoqda...' : 'So‘rov yuborish'}</span>
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyAccessCode} className="space-y-2.5">
                        <div className="flex items-center gap-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>Egalardan tasdiqlanish kutilmoqda...</span>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={accessCode}
                          onChange={(e) => setAccessCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="6 xonali kod (agar berilgan bo‘lsa)"
                          className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest text-center tabular-nums bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={accessBusy || accessCode.length !== 6}
                            className="nexus-btn-press flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{accessBusy ? 'Tekshirilmoqda...' : 'Kodni tasdiqlash'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAccessRequestId(null);
                              setAccessCode('');
                              setAccessMsg(null);
                            }}
                            className="nexus-btn-press px-3 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            Boshqa ID
                          </button>
                        </div>
                      </form>
                    )}

                    {accessMsg && (
                      <div
                        className={`p-3 rounded-lg border text-xs leading-relaxed ${
                          accessMsg.type === 'ok'
                            ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                            : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        <p>{accessMsg.text}</p>
                        {accessAlreadyReg && !telegramDeniedError && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setAuthMode('telegram');
                                setShowOwnerLogin(true);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-md hover:opacity-90"
                            >
                              Telegram ID
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setAuthMode('db');
                                setShowOwnerLogin(true);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 text-white rounded-md hover:bg-blue-700"
                            >
                              Bazaga kirish
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {!telegramDeniedError && (
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setAuthMode('telegram');
                        setShowOwnerLogin(true);
                      }}
                      className="nexus-btn-press inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{t.ownerLoginToggle}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setAuthMode('db');
                        setShowOwnerLogin(true);
                      }}
                      className="nexus-btn-press inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/35 rounded-lg transition-colors"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>Bazaga kirish</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div
            key={`auth-${denyAnimKey}`}
            className={`nexus-fade-up w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border rounded-2xl shadow-xl shadow-slate-900/5 dark:shadow-black/40 p-6 sm:p-7 space-y-5 ${
              error
                ? 'nexus-red-shake border-rose-300 dark:border-rose-900/80'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`relative w-11 h-11 rounded-xl text-white flex items-center justify-center shrink-0 overflow-hidden shadow-md ${
                    dbSetupState
                      ? 'bg-gradient-to-br from-emerald-500 to-emerald-700 shadow-emerald-600/25'
                      : 'bg-gradient-to-br from-rose-500 to-rose-700 shadow-rose-600/25'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="nexus-red-scan absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-transparent via-white/35 to-transparent pointer-events-none"
                  />
                  {dbSetupState ? (
                    <Database className="w-5 h-5 relative z-10" />
                  ) : (
                    <Lock className="w-5 h-5 relative z-10" />
                  )}
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    {dbSetupState ? 'Shaxsiy bazangizni sozlash' : t.title}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {dbSetupState
                      ? `${dbSetupState.userName ? `${dbSetupState.userName}, o` : 'O'}‘z bazangiz uchun login va parol o‘rnating. Bu baza faqat sizniki bo‘ladi.`
                      : t.subtitle}
                  </p>
                </div>
              </div>

              {!bootstrapRequired && !dbSetupState && (
                <button
                  type="button"
                  onClick={() => {
                    setShowOwnerLogin(false);
                    setRequestId(null);
                    setCodeInput('');
                    setError(null);
                  }}
                  className="nexus-btn-press inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-md shrink-0 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.backToLocked}</span>
                </button>
              )}
            </div>

            {!bootstrapRequired && !dbSetupState && !requestId && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAuthMode('telegram');
                  }}
                  className={`nexus-btn-press inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    authMode === 'telegram'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Telegram ID</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAuthMode('db');
                  }}
                  className={`nexus-btn-press inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    authMode === 'db'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Bazaga kirish</span>
                </button>
              </div>
            )}

            {dbSetupState ? (
              <form onSubmit={handleDbSetup} className="space-y-3.5">
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-1">
                  <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                    Bir martalik xavfsiz sozlash
                  </p>
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
                    O‘zingizga qulay login va parol yarating. Keyin saytdan chiqib ketsangiz ham «Bazaga kirish» orqali shu ma’lumotlar bilan kirasiz.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="setup-db-login"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Yangi baza logini
                  </label>
                  <input
                    id="setup-db-login"
                    type="text"
                    autoComplete="username"
                    value={setupLoginInput}
                    onChange={(e) => setSetupLoginInput(e.target.value)}
                    placeholder="Masalan: ismingiz_01"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    1–32 ta belgi: lotin harflari, raqam, @, nuqta, _ yoki -.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="setup-db-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Yangi parol
                  </label>
                  <div className="relative">
                    <input
                      id="setup-db-password"
                      type={showSetupPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={setupPasswordInput}
                      onChange={(e) => setSetupPasswordInput(e.target.value)}
                      placeholder="1–128 ta belgi (6 xonali yoki qisqaroq ham bo‘ladi)"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSetupPassword((p) => !p)}
                      aria-label={showSetupPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <PasswordStrengthMeter password={setupPasswordInput} />
                </div>
                <div>
                  <label
                    htmlFor="setup-db-confirm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Parolni takrorlang
                  </label>
                  <input
                    id="setup-db-confirm"
                    type={showSetupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={setupConfirmInput}
                    onChange={(e) => setSetupConfirmInput(e.target.value)}
                    placeholder="Parolni qayta kiriting"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberLogin}
                    onChange={(e) => setRememberLogin(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500/40"
                  />
                  <span>Meni eslab qolish (30 kun tizimda qolish)</span>
                </label>
                {error && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="nexus-btn-press w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{loading ? 'Saqlanmoqda...' : 'Bazamni yaratish va kirish'}</span>
                </button>
              </form>
            ) : bootstrapRequired ? (
              <form onSubmit={handleBootstrap} className="space-y-3.5">
                <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 space-y-1">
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
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
                {error && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="nexus-btn-press w-full py-2.5 px-4 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                >
                  {loading ? t.verifying : t.bootstrapBtn}
                </button>
              </form>
            ) : !requestId && authMode === 'db' ? (
              <form onSubmit={handleDbLogin} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="lock-db-login"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Baza logini
                  </label>
                  <input
                    id="lock-db-login"
                    type="text"
                    autoComplete="username"
                    value={dbLoginInput}
                    onChange={(e) => setDbLoginInput(e.target.value)}
                    placeholder="Masalan: dilnoza_01"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lock-db-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Parol
                  </label>
                  <div className="relative">
                    <input
                      id="lock-db-password"
                      type={showDbPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={dbPasswordInput}
                      onChange={(e) => setDbPasswordInput(e.target.value)}
                      placeholder="Parolingizni kiriting"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDbPassword((p) => !p)}
                      aria-label={showDbPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showDbPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberLogin}
                    onChange={(e) => setRememberLogin(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500/40"
                  />
                  <span>Loginimni eslab qolish (30 kun tizimda qolish)</span>
                </label>

                {error && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <ShieldBan className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="nexus-btn-press w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Database className="w-4 h-4" />
                  <span>{loading ? 'Tekshirilmoqda...' : 'Bazaga kirish'}</span>
                </button>
              </form>
            ) : !requestId ? (
              <form onSubmit={handleRequestCode} className="space-y-3.5">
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
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <ShieldBan className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="nexus-btn-press w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 rounded-lg transition-opacity"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loading ? t.sendingCode : t.requestCodeBtn}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyCode} className="space-y-3.5">
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-1.5">
                  <div className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {deliveryMode === 'owner_approval'
                        ? 'Tasdiqlash kodi tizim egalariga yuborildi. Kodni kiriting yoki tasdiqlashlarini kuting.'
                        : t.codeSentHint(botUsername)}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                    <span>
                      {deliveryMode === 'owner_approval'
                        ? 'Tizim egalarining tasdiqlashi kutilmoqda...'
                        : t.waitingTelegramConfirm}
                    </span>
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
                    className="w-full px-3.5 py-2.5 text-base font-mono tracking-[0.25em] text-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <ShieldBan className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="submit"
                    disabled={loading || codeInput.trim().length < 4}
                    className="nexus-btn-press flex-1 py-2.5 px-4 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors"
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
                    className="nexus-btn-press py-2.5 px-3 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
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
