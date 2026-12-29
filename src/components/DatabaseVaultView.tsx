import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  MessageSquare,
  Moon,
  Palette,
  Radio,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
} from 'lucide-react';
import {
  ACCENT_THEME_MAP,
  BACKDROP_OPTIONS,
  GLASS_THEME_MAP,
  type BackdropStyle,
  type SiteAccent,
  type SiteGlassColor,
  type UserDesignPrefs,
} from '../lib/siteConfig';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

interface TenantDbSummary {
  ownerId: number;
  isIsolated: boolean;
  dbLogin: string | null;
  hasPassword: boolean;
  ownChannelsCount: number;
  grantedChannelsCount: number;
  chatMessagesCount: number;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

interface DatabaseVaultViewProps {
  authToken: string;
  accent: SiteAccent;
  currentDesign: UserDesignPrefs;
  onDesignChange: (next: UserDesignPrefs) => void;
  onAuthExpired: () => void;
}

const LAST_DB_LOGIN_KEY = 'nexus_last_db_login';

export const DatabaseVaultView: React.FC<DatabaseVaultViewProps> = ({
  authToken,
  accent,
  currentDesign,
  onDesignChange,
  onAuthExpired,
}) => {
  const theme = ACCENT_THEME_MAP[accent] ?? ACCENT_THEME_MAP.blue;
  const [summary, setSummary] = useState<TenantDbSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [loginInput, setLoginInput] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberLogin, setRememberLogin] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(LAST_DB_LOGIN_KEY));
    } catch {
      return true;
    }
  });
  const [notesInput, setNotesInput] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [designDraft, setDesignDraft] = useState<UserDesignPrefs>(currentDesign);
  const [savingDesign, setSavingDesign] = useState<boolean>(false);
  const [designFeedback, setDesignFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDesignDraft(currentDesign);
  }, [currentDesign]);

  const loadDb = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/studio/db/me', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as TenantDbSummary & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Baza ma’lumotlarini yuklab bo‘lmadi.');
      }
      setSummary(data);
      setLoginInput(data.dbLogin ?? '');
      setNotesInput(data.notes ?? '');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Baza ma’lumotlarini yuklab bo‘lmadi.',
      });
    } finally {
      setLoading(false);
    }
  }, [authToken, onAuthExpired]);

  useEffect(() => {
    void loadDb();
  }, [loadDb]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const normalizedLogin = loginInput.trim().toLowerCase();
    if (normalizedLogin && !/^[a-z0-9._-]{3,32}$/.test(normalizedLogin)) {
      setFeedback({
        type: 'err',
        text: 'Login 3–32 ta belgi bo‘lsin (faqat lotin harflari, raqam, nuqta, _ yoki -).',
      });
      return;
    }

    if (passwordInput.length > 0 && passwordInput.length < 6) {
      setFeedback({
        type: 'err',
        text: 'Parol kamida 6 ta belgidan iborat bo‘lsin.',
      });
      return;
    }

    if (passwordInput.length > 0 && passwordInput !== confirmPasswordInput) {
      setFeedback({
        type: 'err',
        text: 'Parollar bir-biriga mos kelmadi.',
      });
      return;
    }

    if (normalizedLogin && !summary?.hasPassword && passwordInput.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Birinchi marta saqlashda parolni ham kiriting (kamida 6 ta belgi).',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/studio/db/credentials', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          login: normalizedLogin,
          password: passwordInput,
          notes: notesInput,
        }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as TenantDbSummary & { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Ma’lumotlarni saqlab bo‘lmadi.');
      }
      setSummary(data);
      setLoginInput(data.dbLogin ?? '');
      setNotesInput(data.notes ?? '');
      try {
        if (rememberLogin && data.dbLogin) {
          localStorage.setItem(LAST_DB_LOGIN_KEY, data.dbLogin);
        } else {
          localStorage.removeItem(LAST_DB_LOGIN_KEY);
        }
      } catch {
        // Ignore storage errors
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
      setFeedback({
        type: 'ok',
        text: 'Shaxsiy baza ma’lumotlari xavfsiz saqlandi. Endi «Bazaga kirish» orqali login va parol bilan kirishingiz mumkin.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xatolik yuz berdi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const applyDesignPatch = (patch: Partial<UserDesignPrefs>) => {
    const next = { ...designDraft, ...patch };
    setDesignDraft(next);
    setDesignFeedback(null);
    onDesignChange(next);
  };

  const handleSaveDesign = async () => {
    setSavingDesign(true);
    setDesignFeedback(null);
    try {
      const res = await fetch('/api/studio/design/me', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ designPrefs: designDraft }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; designPrefs?: UserDesignPrefs; error?: string };
      if (!res.ok || !data.designPrefs) {
        throw new Error(data.error || 'Dizaynni saqlab bo‘lmadi.');
      }
      setDesignDraft(data.designPrefs);
      onDesignChange(data.designPrefs);
      setDesignFeedback({
        type: 'ok',
        text: 'Shaxsiy dizayningiz doimiy saqlandi! Bu o‘zgarish faqat sizga ko‘rinadi, boshqalarga o‘zgarmaydi.',
      });
    } catch (err) {
      setDesignFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Dizaynni saqlab bo‘lmadi.',
      });
    } finally {
      setSavingDesign(false);
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('uz-UZ', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Status Banner */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${theme.softBg} ${theme.primaryText}`}>
            <Database className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {summary?.isIsolated ? 'Shaxsiy alohida baza' : 'Asosiy boshqaruv bazasi'}
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/60">
                <ShieldCheck className="w-3 h-3" />
                Himoyalangan
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {summary?.isIsolated
                ? 'Sizning ma’lumotlaringiz boshqa hisoblardan to‘liq ajratilgan alohida bazada saqlanadi.'
                : 'Bu bo‘limda login, parol, shaxsiy qaydlar va faqat o‘zingizga ko‘rinadigan dizaynni sozlashingiz mumkin.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadDb()}
          disabled={loading}
          className="nexus-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Yangilash</span>
        </button>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Kirish holati</span>
            <UserCheck className={`w-4 h-4 shrink-0 ${summary?.hasPassword ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`} />
          </div>
          <p className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
            {summary?.hasPassword && summary?.dbLogin ? 'Faol' : 'O‘rnatilmagan'}
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {summary?.dbLogin ? `Login: ${summary.dbLogin}` : 'Login belgilanmagan'}
          </p>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Kanallar</span>
            <Radio className={`w-4 h-4 shrink-0 ${theme.primaryText}`} />
          </div>
          <p className="font-display text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary ? summary.grantedChannelsCount + summary.ownChannelsCount : 0}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {summary?.isIsolated ? 'Faqat ruxsat berilganlari' : 'Faol kanallar'}
          </p>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Suhbat xabarlari</span>
            <MessageSquare className={`w-4 h-4 shrink-0 ${theme.primaryText}`} />
          </div>
          <p className="font-display text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary?.chatMessagesCount ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            Shaxsiy yozishmalar
          </p>
        </div>

        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Oxirgi yangilanish</span>
            <FileText className={`w-4 h-4 shrink-0 ${theme.primaryText}`} />
          </div>
          <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
            {formatDate(summary?.updatedAt)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            Avtomatik saqlanadi
          </p>
        </div>
      </div>

      {/* Personal Design & Extraordinary Background Studio */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${theme.softBg} ${theme.primaryText}`}>
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Shaxsiy dizayn va orqa fon
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Bu sozlamalar <strong>faqat sizning hisobingizda</strong> doimiy saqlanadi — boshqa foydalanuvchilarning dizayniga umuman ta’sir qilmaydi.
              </p>
            </div>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => applyDesignPatch({ defaultTheme: 'light' })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                designDraft.defaultTheme === 'light'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Yorug‘</span>
            </button>
            <button
              type="button"
              onClick={() => applyDesignPatch({ defaultTheme: 'dark' })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                designDraft.defaultTheme === 'dark'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Tungi</span>
            </button>
          </div>
        </div>

        {/* Extraordinary Background Gallery */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Orqa fon (jonli effektlar)</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {BACKDROP_OPTIONS.map((opt) => {
              const selected = designDraft.backdropStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyDesignPatch({ backdropStyle: opt.id as BackdropStyle })}
                  className={`nexus-btn-press text-left rounded-xl p-2 border transition-all ${
                    selected
                      ? 'border-blue-500 ring-2 ring-blue-500/30 bg-blue-50/40 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/60 dark:bg-slate-950/50'
                  }`}
                >
                  <div
                    className="h-14 w-full rounded-lg mb-2 relative overflow-hidden border border-white/20 shadow-inner"
                    style={{ background: opt.previewCss }}
                  >
                    {selected && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-white text-blue-600 flex items-center justify-center shadow">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{opt.label}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 line-clamp-2">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Accent & Glass Lens Colors */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Asosiy rang</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(ACCENT_THEME_MAP) as SiteAccent[]).map((key) => {
                const tok = ACCENT_THEME_MAP[key];
                const selected = designDraft.accent === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyDesignPatch({ accent: key })}
                    className={`nexus-btn-press inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                      selected
                        ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0 ring-1 ring-black/15"
                      style={{ backgroundColor: tok.swatch }}
                    />
                    <span>{tok.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Glass Lens rangi (pastki menyu)</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(GLASS_THEME_MAP) as SiteGlassColor[]).map((key) => {
                const tok = GLASS_THEME_MAP[key];
                const selected = designDraft.glassColor === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyDesignPatch({ glassColor: key })}
                    className={`nexus-btn-press inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                      selected
                        ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0 ring-1 ring-black/15"
                      style={{ backgroundColor: tok.swatch }}
                    />
                    <span>{tok.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={designDraft.animationsEnabled}
                onChange={(e) => applyDesignPatch({ animationsEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-600"
              />
              <span>Animatsiyalar</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={designDraft.cursorEffectEnabled}
                onChange={(e) => applyDesignPatch({ cursorEffectEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-600"
              />
              <span>Kursor effekti</span>
            </label>
          </div>

          <button
            type="button"
            disabled={savingDesign}
            onClick={() => void handleSaveDesign()}
            className={`nexus-btn-press inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-xl shadow-sm transition-colors disabled:opacity-50 ${theme.primaryBg} ${theme.primaryHover}`}
          >
            {savingDesign ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{savingDesign ? 'Saqlanmoqda...' : 'Dizaynimni saqlash'}</span>
          </button>
        </div>

        {designFeedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
              designFeedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{designFeedback.text}</span>
          </div>
        )}
      </div>

      {/* Credentials & Notes Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5"
      >
        <div className="flex items-start gap-3">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${theme.softBg} ${theme.primaryText}`}>
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Bazaga kirish uchun Login va Parol
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Bosh sahifadagi «Bazaga kirish» tugmasi orqali to‘g‘ridan-to‘g‘ri shu login va parol bilan kirishingiz mumkin. Parolingiz shifrlangan holda saqlanadi.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="db-vault-login" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Shaxsiy login
            </label>
            <input
              id="db-vault-login"
              type="text"
              autoComplete="username"
              value={loginInput}
              onChange={(e) => setLoginInput(e.target.value)}
              placeholder="Masalan: dilnoza_01"
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              3–32 ta belgi: lotin harflari, raqam, nuqta, _ yoki -.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="db-vault-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {summary?.hasPassword ? 'Yangi parol (o‘zgartirish uchun)' : 'Parol o‘rnatish'}
            </label>
            <div className="relative">
              <input
                id="db-vault-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={summary?.hasPassword ? 'O‘zgartirmaslik uchun bo‘sh qoldiring' : 'Kamida 6 ta belgi'}
                className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <PasswordStrengthMeter password={passwordInput} />
          </div>
        </div>

        {passwordInput.length > 0 && (
          <div className="space-y-1.5 max-w-md">
            <label htmlFor="db-vault-confirm" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Parolni takrorlang
            </label>
            <input
              id="db-vault-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPasswordInput}
              onChange={(e) => setConfirmPasswordInput(e.target.value)}
              placeholder="Parolni qayta kiriting"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberLogin}
            onChange={(e) => {
              const checked = e.target.checked;
              setRememberLogin(checked);
              try {
                if (checked && loginInput.trim()) {
                  localStorage.setItem(LAST_DB_LOGIN_KEY, loginInput.trim().toLowerCase());
                } else if (!checked) {
                  localStorage.removeItem(LAST_DB_LOGIN_KEY);
                }
              } catch {
                // Ignore storage errors
              }
            }}
            className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500/40"
          />
          <span>Loginimni ushbu qurilmada eslab qolish</span>
        </label>

        <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
          <label htmlFor="db-vault-notes" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Shaxsiy eslatma / izohlar (faqat sizga ko‘rinadi)
          </label>
          <textarea
            id="db-vault-notes"
            rows={4}
            maxLength={4000}
            value={notesInput}
            onChange={(e) => setNotesInput(e.target.value)}
            placeholder="Muhim qaydlaringizni shu yerga yozib qo‘yishingiz mumkin..."
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-y"
          />
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3 h-3" />
              Faqat o‘zingizning bazangizda saqlanadi
            </span>
            <span className="font-mono tabular-nums">{notesInput.length}/4000</span>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || loading}
            className={`nexus-btn-press inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-xl shadow-sm transition-colors disabled:opacity-50 ${theme.primaryBg} ${theme.primaryHover}`}
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saqlanmoqda...' : 'Baza ma’lumotlarini saqlash'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
