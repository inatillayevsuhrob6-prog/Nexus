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
  Radio,
  RefreshCw,
  Save,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { SiteAccent } from '../lib/siteConfig';
import { ACCENT_THEME_MAP } from '../lib/siteConfig';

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
  onAuthExpired: () => void;
}

export const DatabaseVaultView: React.FC<DatabaseVaultViewProps> = ({
  authToken,
  accent,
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
  const [notesInput, setNotesInput] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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
      if (data.dbLogin) {
        try {
          localStorage.setItem('nexus_last_db_login', data.dbLogin);
        } catch {
          // Ignore storage errors
        }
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
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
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
                : 'Bu bo‘limda saytga login va parol bilan kirish ma’lumotlaringizni hamda shaxsiy qaydlaringizni boshqarishingiz mumkin.'}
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
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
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

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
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

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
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

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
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

      {/* Credentials & Notes Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5"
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
