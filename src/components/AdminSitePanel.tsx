import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Check,
  Image as ImageIcon,
  LayoutDashboard,
  Palette,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  ACCENT_THEME_MAP,
  GLASS_THEME_MAP,
  type AccountType,
  type SiteAccent,
  type SiteConfig,
  type SiteGlassColor,
  type SiteStats,
} from '../lib/siteConfig';
import type { AuthOwnerProfile } from './LockScreen';
import { AddOwnerPermissionModal, type OwnerPermissionPayload } from './AddOwnerPermissionModal';

type AdminSubTab = 'login' | 'home' | 'ai' | 'design' | 'users' | 'stats';

interface OwnerEntry extends AuthOwnerProfile {
  isSelf?: boolean;
}

interface AvailableChannelEntry {
  chatId: number;
  title: string;
  username: string | null;
}

interface AdminSitePanelProps {
  authToken: string;
  siteConfig: SiteConfig;
  stats: SiteStats | null;
  statsLoading: boolean;
  ownersVersion: number;
  darkMode: boolean;
  isSuperAdmin: boolean;
  onThemeChange: (mode: 'light' | 'dark') => void;
  onSiteConfigUpdated: (next: SiteConfig, nextStats: SiteStats) => void;
  onOwnersUpdated: () => void;
  onAuthExpired: () => void;
  onRefreshStats: () => void;
}

async function compressImageToJpegDataUrl(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Faqat JPG, PNG yoki WebP formatidagi rasm yuklang.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Rasmni o‘qib bo‘lmadi. Boshqa fayl tanlang.'));
      el.src = objectUrl;
    });
    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Rasmni siqishda xatolik yuz berdi.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 1_350_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > 1_400_000) {
      throw new Error('Rasm hajmi juda katta. Kichikroq rasm tanlang.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function cloneConfig(cfg: SiteConfig): SiteConfig {
  return {
    login: { ...cfg.login, features: [...cfg.login.features] },
    home: {
      ...cfg.home,
      advantages: cfg.home.advantages.map((a) => ({ ...a })),
    },
    aiTopics: cfg.aiTopics.map((t) => ({ ...t, examples: [...t.examples] })),
    design: { ...cfg.design },
    updatedAt: cfg.updatedAt,
  };
}

export const AdminSitePanel: React.FC<AdminSitePanelProps> = ({
  authToken,
  siteConfig,
  stats,
  statsLoading,
  ownersVersion,
  darkMode,
  isSuperAdmin,
  onThemeChange,
  onSiteConfigUpdated,
  onOwnersUpdated,
  onAuthExpired,
  onRefreshStats,
}) => {
  const [subTab, setSubTab] = useState<AdminSubTab>(isSuperAdmin ? 'login' : 'stats');
  const [draft, setDraft] = useState<SiteConfig>(() => cloneConfig(siteConfig));
  const [selectedTopicIdx, setSelectedTopicIdx] = useState<number>(0);
  const [saving, setSaving] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [imageBusy, setImageBusy] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refreshStatsRef = useRef(onRefreshStats);

  useEffect(() => {
    refreshStatsRef.current = onRefreshStats;
  }, [onRefreshStats]);

  // Owners management state
  const [owners, setOwners] = useState<OwnerEntry[]>([]);
  const [availableChannels, setAvailableChannels] = useState<AvailableChannelEntry[]>([]);
  const [permDrafts, setPermDrafts] = useState<
    Record<number, { accountType: AccountType; canViewChannels: boolean; allowedChannelIds: number[] }>
  >({});
  const [savingPermId, setSavingPermId] = useState<number | null>(null);
  const [ownersLoading, setOwnersLoading] = useState<boolean>(false);
  const [newOwnerId, setNewOwnerId] = useState<string>('');
  const [pendingOwnerId, setPendingOwnerId] = useState<number | null>(null);
  const [pendingAccountType, setPendingAccountType] = useState<AccountType>('user');
  const [editingOwner, setEditingOwner] = useState<OwnerEntry | null>(null);
  const [ownerActionBusy, setOwnerActionBusy] = useState<boolean>(false);
  const [ownerMsg, setOwnerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);

  useEffect(() => {
    setDraft(cloneConfig(siteConfig));
  }, [siteConfig]);

  const accent = ACCENT_THEME_MAP[draft.design.accent] ?? ACCENT_THEME_MAP.blue;

  const hydratePermDrafts = useCallback((list: OwnerEntry[]) => {
    const next: Record<
      number,
      { accountType: AccountType; canViewChannels: boolean; allowedChannelIds: number[] }
    > = {};
    for (const o of list) {
      next[o.id] = {
        accountType: o.accountType === 'admin' ? 'admin' : 'user',
        canViewChannels: Boolean(o.permissions?.canViewChannels ?? o.canViewChannels ?? false),
        allowedChannelIds: Array.isArray(o.permissions?.allowedChannelIds)
          ? [...o.permissions.allowedChannelIds]
          : [],
      };
    }
    setPermDrafts(next);
  }, []);

  const fetchOwners = useCallback(async () => {
    setOwnersLoading(true);
    try {
      const res = await fetch('/api/studio/owners', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as {
        owners?: OwnerEntry[];
        availableChannels?: AvailableChannelEntry[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Adminlar ro‘yxatini olib bo‘lmadi.');
      const list = data.owners ?? [];
      setOwners(list);
      setAvailableChannels(data.availableChannels ?? []);
      hydratePermDrafts(list);
    } catch (err) {
      setOwnerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xatolik yuz berdi.',
      });
    } finally {
      setOwnersLoading(false);
    }
  }, [authToken, onAuthExpired, hydratePermDrafts]);

  useEffect(() => {
    if (subTab === 'users') {
      void fetchOwners();
    }
  }, [subTab, ownersVersion, fetchOwners]);

  // Fire stats refresh exactly once per switch to 'stats' (no callback identity loop!)
  useEffect(() => {
    if (subTab === 'stats') {
      refreshStatsRef.current();
    }
  }, [subTab, ownersVersion]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageBusy(true);
    setStatusMsg(null);
    try {
      const compressed = await compressImageToJpegDataUrl(file);
      setDraft((prev) => ({
        ...prev,
        login: { ...prev.login, imageDataUrl: compressed },
      }));
      setStatusMsg({ type: 'ok', text: 'Rasm tayyor. O‘zgarishni «Saqlash» tugmasi bilan tasdiqlang.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Rasmni yuklab bo‘lmadi.',
      });
    } finally {
      setImageBusy(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/studio/site-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ siteConfig: draft }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        siteConfig?: SiteConfig;
        stats?: SiteStats;
        error?: string;
      };
      if (!res.ok || !data.siteConfig) {
        throw new Error(data.error || 'Sozlamalarni saqlab bo‘lmadi.');
      }
      onSiteConfigUpdated(data.siteConfig, data.stats ?? (stats as SiteStats));
      setStatusMsg({ type: 'ok', text: 'Barcha o‘zgarishlar serverga muvaffaqiyatli saqlandi.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setConfirmReset(false);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/studio/site-config/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as {
        siteConfig?: SiteConfig;
        stats?: SiteStats;
        error?: string;
      };
      if (!res.ok || !data.siteConfig) {
        throw new Error(data.error || 'Standart holatga qaytarib bo‘lmadi.');
      }
      onSiteConfigUpdated(data.siteConfig, data.stats ?? (stats as SiteStats));
      setStatusMsg({ type: 'ok', text: 'Sayt matnlari va dizayni standart holatga qaytarildi. Adminlar va kanallar saqlanib qoldi.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xatolik yuz berdi.',
      });
    } finally {
      setResetting(false);
    }
  };

  const openAddOwnerWithType = (type: AccountType) => {
    const numericId = Number(newOwnerId.trim());
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setOwnerMsg({ type: 'err', text: 'To‘g‘ri Telegram ID kiriting (masalan: 123456789).' });
      return;
    }
    setOwnerMsg(null);
    setEditingOwner(null);
    setPendingAccountType(type);
    setPendingOwnerId(numericId);
  };

  const handleAddOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSuperAdmin) {
      openAddOwnerWithType('admin');
      return;
    }
    await handleDirectAddSubUser();
  };

  const handleDirectAddSubUser = async () => {
    const numericId = Number(newOwnerId.trim());
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setOwnerMsg({ type: 'err', text: 'To‘g‘ri Telegram ID kiriting (masalan: 123456789).' });
      return;
    }
    setOwnerActionBusy(true);
    setOwnerMsg(null);
    try {
      const res = await fetch('/api/studio/owners/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          telegramId: numericId,
          accountType: 'user',
          canViewChannels: false,
          allowedChannelIds: [],
        }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { owners?: OwnerEntry[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Foydalanuvchini qo‘shib bo‘lmadi.');
      setOwners(data.owners ?? []);
      setNewOwnerId('');
      setOwnerMsg({
        type: 'ok',
        text: `Foydalanuvchi (ID: ${numericId}) o‘z alohida bazasi bilan muvaffaqiyatli qo‘shildi.`,
      });
      onOwnersUpdated();
    } catch (err) {
      setOwnerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Foydalanuvchini qo‘shib bo‘lmadi.',
      });
    } finally {
      setOwnerActionBusy(false);
    }
  };

  const handleConfirmOwnerModal = async (perms: OwnerPermissionPayload) => {
    const isEdit = Boolean(editingOwner);
    const numericId = isEdit ? editingOwner!.id : pendingOwnerId;
    if (!numericId) return;
    setOwnerActionBusy(true);
    setOwnerMsg(null);
    try {
      const endpoint = isEdit
        ? `/api/studio/owners/${numericId}/permissions`
        : '/api/studio/owners/add';
      const payload = isEdit
        ? {
            accountType: perms.accountType,
            canViewChannels: perms.canViewChannels,
            allowedChannelIds: perms.allowedChannelIds,
          }
        : {
            telegramId: numericId,
            accountType: perms.accountType,
            canViewChannels: perms.canViewChannels,
            allowedChannelIds: perms.allowedChannelIds,
          };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { owners?: OwnerEntry[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Amalni bajarib bo‘lmadi.');
      const nextList = data.owners ?? [];
      setOwners(nextList);
      hydratePermDrafts(nextList);
      setNewOwnerId('');
      setPendingOwnerId(null);
      setEditingOwner(null);
      const roleWord = perms.accountType === 'admin' ? 'ADMIN' : 'Foydalanuvchi';
      const chNote = perms.canViewChannels
        ? perms.allowedChannelIds.length > 0
          ? `${perms.allowedChannelIds.length} ta tanlangan kanal ochiq.`
          : 'Barcha ulangan kanallar ochiq.'
        : 'Alohida rejim: bizning kanallarimiz yopiq.';
      setOwnerMsg({
        type: 'ok',
        text: isEdit
          ? `ID ${numericId} yangilandi (${roleWord}). ${chNote}`
          : `ID ${numericId} — ${roleWord} sifatida qo‘shildi. ${chNote}`,
      });
      onOwnersUpdated();
      refreshStatsRef.current();
    } catch (err) {
      setPendingOwnerId(null);
      setEditingOwner(null);
      setOwnerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xatolik yuz berdi.',
      });
    } finally {
      setOwnerActionBusy(false);
    }
  };

  const handleSavePermissions = async (targetId: number) => {
    const perm = permDrafts[targetId] ?? {
      accountType: 'user' as AccountType,
      canViewChannels: false,
      allowedChannelIds: [],
    };
    setSavingPermId(targetId);
    setOwnerMsg(null);
    try {
      const res = await fetch(`/api/studio/owners/${targetId}/permissions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          accountType: perm.accountType,
          canViewChannels: perm.canViewChannels,
          allowedChannelIds: perm.allowedChannelIds,
        }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { owners?: OwnerEntry[]; sessionsRevoked?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Ruxsatlarni saqlab bo‘lmadi.');
      const nextList = data.owners ?? [];
      setOwners(nextList);
      hydratePermDrafts(nextList);
      const sessionNote =
        typeof data.sessionsRevoked === 'number' && data.sessionsRevoked > 0
          ? ' Eski ochiq sessiyasi yopildi.'
          : '';
      setOwnerMsg({
        type: 'ok',
        text: (perm.canViewChannels
          ? `ID ${targetId} uchun kanal ko‘rish ruxsati saqlandi.`
          : `ID ${targetId} dan barcha kanallar yashirildi.`) + sessionNote,
      });
    } catch (err) {
      setOwnerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xatolik yuz berdi.',
      });
    } finally {
      setSavingPermId(null);
    }
  };

  const handleRemoveOwner = async (targetId: number) => {
    setOwnerActionBusy(true);
    setConfirmRemoveId(null);
    setOwnerMsg(null);
    try {
      const res = await fetch(`/api/studio/owners/${targetId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { owners?: OwnerEntry[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'ADMIN ni o‘chirib bo‘lmadi.');
      const nextList = data.owners ?? [];
      setOwners(nextList);
      hydratePermDrafts(nextList);
      setOwnerMsg({ type: 'ok', text: `ID ${targetId} ro‘yxatdan chiqarildi.` });
      onOwnersUpdated();
      refreshStatsRef.current();
    } catch (err) {
      setOwnerMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Xatolik yuz berdi.',
      });
    } finally {
      setOwnerActionBusy(false);
    }
  };

  const activeTopic = draft.aiTopics[selectedTopicIdx] ?? draft.aiTopics[0];
  const isCmsTab = subTab !== 'users' && subTab !== 'stats';

  const navTabs: Array<{ id: AdminSubTab; label: string; icon: React.ReactNode }> = [
    { id: 'login', label: 'Kirish oynasi', icon: <Shield className="w-3.5 h-3.5" /> },
    { id: 'home', label: 'Bosh sahifa', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'ai', label: 'AI ma’lumotlari', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'design', label: 'Dizayn & Animatsiya', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'users', label: 'Foydalanuvchilar', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'stats', label: 'Statistika', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  ];

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/35 text-slate-900 dark:text-slate-100';
  const labelClass = 'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5';

  return (
    <div className="space-y-5">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {navTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setStatusMsg(null);
            }}
            className={`nexus-btn-press inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === tab.id
                ? `${accent.primaryBg} text-white shadow-sm`
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {statusMsg && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* TAB 1: Login Screen CMS */}
      {subTab === 'login' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Kirish oynasi rasmi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Agar rasm yuklasangiz, birinchi kirayotgan foydalanuvchilarga aynan shu rasm ko‘rsatiladi. Aks holda chiroyli qizil himoya qalqoni chiqadi.
              </p>
            </div>

            <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex items-center justify-center relative">
              {draft.login.imageDataUrl ? (
                <img
                  src={draft.login.imageDataUrl}
                  alt="Yuklangan kirish rasmi"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center space-y-2 p-4 text-slate-400 dark:text-slate-500">
                  <div className="w-12 h-12 mx-auto rounded-xl bg-rose-600/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                    <ImageIcon className="w-6 h-6" />
                  </div>
                  <p className="text-xs font-medium">Standart qizil qalqon dizayni faol</p>
                </div>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleImagePick(e)}
              className="hidden"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={imageBusy}
                onClick={() => fileInputRef.current?.click()}
                className={`nexus-btn-press flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white rounded-lg disabled:opacity-50 ${accent.primaryBg} ${accent.primaryHover}`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{imageBusy ? 'Yuklanmoqda...' : draft.login.imageDataUrl ? 'Rasmni almashtirish' : 'Rasm yuklash'}</span>
              </button>
              {draft.login.imageDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      login: { ...prev.login, imageDataUrl: null },
                    }))
                  }
                  className="nexus-btn-press inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>O‘chirish</span>
                </button>
              )}
            </div>

            <label className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Imkoniyatlar ro‘yxatini ko‘rsatish
              </span>
              <input
                type="checkbox"
                checked={draft.login.showLoginFeatures}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    login: { ...prev.login, showLoginFeatures: e.target.checked },
                  }))
                }
                className="w-4 h-4 accent-blue-600 rounded"
              />
            </label>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Kirish oynasi matnlari
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Yuqori belgi matni</label>
                <input
                  type="text"
                  value={draft.login.badgeText}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, login: { ...p.login, badgeText: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Asosiy sarlavha</label>
                <input
                  type="text"
                  value={draft.login.title}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, login: { ...p.login, title: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Izoh matni</label>
              <textarea
                rows={2}
                value={draft.login.subtitle}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, login: { ...p.login, subtitle: e.target.value } }))
                }
                className={inputClass}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Narx bo‘limi sarlavhasi</label>
                <input
                  type="text"
                  value={draft.login.pricingTitle}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, login: { ...p.login, pricingTitle: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Narx yozuvi</label>
                <input
                  type="text"
                  value={draft.login.priceLabel}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, login: { ...p.login, priceLabel: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Telefon yozuvi</label>
                <input
                  type="text"
                  value={draft.login.phoneLabel}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, login: { ...p.login, phoneLabel: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Telefon raqami</label>
                <input
                  type="text"
                  value={draft.login.phoneNumber}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, login: { ...p.login, phoneNumber: e.target.value } }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Ro‘yxat sarlavhasi</label>
              <input
                type="text"
                value={draft.login.includesTitle}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, login: { ...p.login, includesTitle: e.target.value } }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Kirish ichiga kiradigan imkoniyatlar (har qator bitta band)</label>
              <textarea
                rows={5}
                value={draft.login.features.join('\n')}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    login: {
                      ...p.login,
                      features: e.target.value.split('\n'),
                    },
                  }))
                }
                className={inputClass}
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Home Page CMS */}
      {subTab === 'home' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Bosh sahifa matnlari
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Hero sarlavhasi</label>
              <input
                type="text"
                value={draft.home.heroTitle}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, home: { ...p.home, heroTitle: e.target.value } }))
                }
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Hero tavsifi</label>
              <textarea
                rows={3}
                value={draft.home.heroSubtitle}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, home: { ...p.home, heroSubtitle: e.target.value } }))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Asosiy tugma matni</label>
              <input
                type="text"
                value={draft.home.heroCtaLabel}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, home: { ...p.home, heroCtaLabel: e.target.value } }))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Ikkinchi tugma matni</label>
              <input
                type="text"
                value={draft.home.heroSecondaryLabel}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, home: { ...p.home, heroSecondaryLabel: e.target.value } }))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>AI bo‘limi sarlavhasi</label>
              <input
                type="text"
                value={draft.home.aboutHeading}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, home: { ...p.home, aboutHeading: e.target.value } }))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>AI bo‘limi izohi</label>
              <input
                type="text"
                value={draft.home.aboutSubheading}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, home: { ...p.home, aboutSubheading: e.target.value } }))
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
              Platforma afzalliklari (4 ta karta)
            </h4>
            <div className="grid sm:grid-cols-2 gap-4">
              {draft.home.advantages.map((adv, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-2.5"
                >
                  <input
                    type="text"
                    value={adv.title}
                    onChange={(e) =>
                      setDraft((p) => {
                        const next = p.home.advantages.map((item, i) =>
                          i === idx ? { ...item, title: e.target.value } : item
                        );
                        return { ...p, home: { ...p.home, advantages: next } };
                      })
                    }
                    placeholder="Afzallik nomi"
                    className={inputClass}
                  />
                  <textarea
                    rows={2}
                    value={adv.description}
                    onChange={(e) =>
                      setDraft((p) => {
                        const next = p.home.advantages.map((item, i) =>
                          i === idx ? { ...item, description: e.target.value } : item
                        );
                        return { ...p, home: { ...p.home, advantages: next } };
                      })
                    }
                    placeholder="Qisqa izoh"
                    className={inputClass}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AI Topics Editor */}
      {subTab === 'ai' && activeTopic && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-1">
            {draft.aiTopics.map((topic, idx) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => setSelectedTopicIdx(idx)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                  idx === selectedTopicIdx
                    ? `${accent.softBg} ${accent.primaryText}`
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="truncate">{idx + 1}. {topic.shortLabel}</span>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              AI mavzusini tahrirlash
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Mavzu sarlavhasi</label>
                <input
                  type="text"
                  value={activeTopic.title}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      aiTopics: p.aiTopics.map((t, i) =>
                        i === selectedTopicIdx ? { ...t, title: e.target.value } : t
                      ),
                    }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Qisqa tab nomi</label>
                <input
                  type="text"
                  value={activeTopic.shortLabel}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      aiTopics: p.aiTopics.map((t, i) =>
                        i === selectedTopicIdx ? { ...t, shortLabel: e.target.value } : t
                      ),
                    }))
                  }
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Qisqa xulosa</label>
              <textarea
                rows={2}
                value={activeTopic.summary}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiTopics: p.aiTopics.map((t, i) =>
                      i === selectedTopicIdx ? { ...t, summary: e.target.value } : t
                    ),
                  }))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Batafsil tushuntirish</label>
              <textarea
                rows={4}
                value={activeTopic.details}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiTopics: p.aiTopics.map((t, i) =>
                      i === selectedTopicIdx ? { ...t, details: e.target.value } : t
                    ),
                  }))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Amaliy misollar (har qator bitta misol)</label>
              <textarea
                rows={3}
                value={activeTopic.examples.join('\n')}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    aiTopics: p.aiTopics.map((t, i) =>
                      i === selectedTopicIdx
                        ? { ...t, examples: e.target.value.split('\n') }
                        : t
                    ),
                  }))
                }
                className={inputClass}
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Design & Animations */}
      {subTab === 'design' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Asosiy urg‘u rangi
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {(Object.keys(ACCENT_THEME_MAP) as SiteAccent[]).map((key) => {
                const info = ACCENT_THEME_MAP[key];
                const active = draft.design.accent === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, design: { ...p.design, accent: key } }))
                    }
                    className={`nexus-btn-press flex items-center gap-2.5 p-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-white"
                      style={{ backgroundColor: info.swatch }}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {info.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile Glass Lens Color Picker */}
          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Glass Lens (Shisha menyu) rangi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Telefondagi pastki shisha panel va siljiydigan oyna rangini tanlang. «O‘zgarishlarni saqlash» tugmasini bosing.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(Object.keys(GLASS_THEME_MAP) as SiteGlassColor[]).map((key) => {
                const g = GLASS_THEME_MAP[key];
                const active = (draft.design.glassColor ?? 'ocean') === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, design: { ...p.design, glassColor: key } }))
                    }
                    className={`nexus-btn-press flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800/80 ring-1 ring-slate-900/15 dark:ring-white/20'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span
                      className="w-10 h-6 rounded-full shrink-0 flex items-center justify-start px-1 border"
                      style={{ background: g.dockBg, borderColor: g.dockBorder }}
                    >
                      <span
                        className="w-4 h-4 rounded-full border"
                        style={{
                          background: g.lensBg,
                          borderColor: g.lensBorder,
                          boxShadow: `0 0 8px ${g.lensGlow}`,
                        }}
                      />
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {g.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Animatsiya va interaktiv effektlar
            </h3>

            <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
              <div>
                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                  Sayt animatsiyalarini yoqish
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Silliq o‘tishlar, orbital AI harakati va tugma bosish reaksiyalari.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.design.animationsEnabled}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, animationsEnabled: e.target.checked },
                  }))
                }
                className="w-4 h-4 accent-blue-600 rounded shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
              <div>
                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                  Sichqoncha harakatiga nozik yorug‘lik effekti
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Hero va kirish oynasida kursor ostida yengil nur reaksiyasi.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.design.cursorEffectEnabled}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    design: { ...p.design, cursorEffectEnabled: e.target.checked },
                  }))
                }
                className="w-4 h-4 accent-blue-600 rounded shrink-0"
              />
            </label>
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Sayt mavzusi (hozir ham, standart holatda ham)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Bosgan zahoti ekraningiz yorug‘ yoki qorong‘i rejimga o‘tadi. «O‘zgarishlarni saqlash» tugmasi bilan barcha yangi kiruvchilar uchun saqlanadi.
            </p>
            <div className="flex flex-wrap gap-2">
              {(['light', 'dark'] as const).map((mode) => {
                const isCurrent = (mode === 'dark') === darkMode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      onThemeChange(mode);
                      setDraft((p) => ({ ...p, design: { ...p.design, defaultTheme: mode } }));
                    }}
                    className={`nexus-btn-press px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                      isCurrent
                        ? `${accent.primaryBg} text-white border-transparent`
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {mode === 'light' ? 'Yorug‘ rejim (Light)' : 'Qorong‘i rejim (Dark)'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Users / Admins Management */}
      {subTab === 'users' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleAddOwner(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-3"
          >
            <div className="flex-1">
              <label className={labelClass}>
                {isSuperAdmin ? 'Yangi hisob Telegram ID raqami' : 'Yangi foydalanuvchi Telegram ID raqami'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={newOwnerId}
                onChange={(e) => setNewOwnerId(e.target.value)}
                placeholder="Masalan: 123456789"
                className={`${inputClass} font-mono tabular-nums`}
              />
              {!isSuperAdmin && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  Qo‘shilgan foydalanuvchiga avtomatik alohida baza ochiladi va sizning asosiy kanallaringiz ko‘rinmaydi.
                </p>
              )}
            </div>
            {isSuperAdmin ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={ownerActionBusy}
                  onClick={() => openAddOwnerWithType('admin')}
                  className="nexus-btn-press inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Admin qo‘shish</span>
                </button>
                <button
                  type="button"
                  disabled={ownerActionBusy}
                  onClick={() => openAddOwnerWithType('user')}
                  className={`nexus-btn-press inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-lg disabled:opacity-50 whitespace-nowrap ${accent.primaryBg} ${accent.primaryHover}`}
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Foydalanuvchi qo‘shish</span>
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={ownerActionBusy}
                className={`nexus-btn-press inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-lg disabled:opacity-50 whitespace-nowrap sm:self-start ${accent.primaryBg} ${accent.primaryHover}`}
              >
                <UserPlus className="w-4 h-4" />
                <span>Foydalanuvchi qo‘shish</span>
              </button>
            )}
          </form>

          <AddOwnerPermissionModal
            open={pendingOwnerId !== null || editingOwner !== null}
            mode={editingOwner ? 'edit' : 'add'}
            telegramId={editingOwner ? editingOwner.id : pendingOwnerId}
            displayName={editingOwner?.fullName || (editingOwner?.username ? `@${editingOwner.username}` : null)}
            initialAccountType={editingOwner ? (editingOwner.accountType === 'admin' ? 'admin' : 'user') : pendingAccountType}
            initialCanViewChannels={editingOwner ? Boolean(editingOwner.permissions?.canViewChannels ?? editingOwner.canViewChannels) : false}
            initialAllowedChannelIds={editingOwner?.permissions?.allowedChannelIds ?? []}
            channels={availableChannels}
            busy={ownerActionBusy}
            onCancel={() => {
              setPendingOwnerId(null);
              setEditingOwner(null);
            }}
            onConfirm={(perms) => void handleConfirmOwnerModal(perms)}
          />

          {ownerMsg && (
            <div
              className={`px-4 py-3 rounded-xl border text-xs font-medium ${
                ownerMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
              }`}
            >
              {ownerMsg.text}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {isSuperAdmin ? `Adminlar va foydalanuvchilar (${owners.length})` : `Siz va foydalanuvchilaringiz (${owners.length})`}
                </h3>
                {isSuperAdmin && (
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                    Asosiy: {owners.filter((o) => o.source === 'env' || o.isSuperAdmin).length} · Admin: {owners.filter((o) => o.source !== 'env' && !o.isSuperAdmin && o.accountType === 'admin').length} · Foydalanuvchi: {owners.filter((o) => o.source !== 'env' && !o.isSuperAdmin && o.accountType !== 'admin').length}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void fetchOwners()}
                className="nexus-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ownersLoading ? 'animate-spin' : ''}`} />
                <span>Yangilash</span>
              </button>
            </div>

            {ownersLoading && owners.length === 0 ? (
              <div className="p-5 space-y-3">
                <div className="nexus-skeleton h-12 rounded-xl" />
                <div className="nexus-skeleton h-12 rounded-xl" />
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {owners.map((owner) => {
                  const isProtected = owner.source === 'env' || owner.isSuperAdmin;
                  const perm = permDrafts[owner.id] ?? {
                    accountType: (owner.accountType === 'admin' ? 'admin' : 'user') as AccountType,
                    canViewChannels: Boolean(owner.permissions?.canViewChannels ?? owner.canViewChannels ?? false),
                    allowedChannelIds: owner.permissions?.allowedChannelIds ?? [],
                  };
                  return (
                    <div key={owner.id} className="px-5 py-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {owner.fullName || `Foydalanuvchi ${owner.id}`}
                            {owner.isSelf && (
                              <span className="ml-2 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                · Siz
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                            ID: {owner.id}
                            {owner.username ? ` · @${owner.username}` : ''}
                            {' · '}
                            {owner.isRootOwner
                              ? 'Asosiy ADMIN (Himoyalangan)'
                              : isProtected
                                ? 'Asosiy ADMIN (Himoyalangan)'
                                : perm.accountType === 'admin'
                                  ? perm.canViewChannels
                                    ? 'ADMIN · Kanallar ochiq'
                                    : 'ADMIN · Kanallar yopiq'
                                  : perm.canViewChannels
                                    ? 'Foydalanuvchi · Kanallar ochiq'
                                    : 'Foydalanuvchi · Kanallar yopiq'}
                          </p>
                        </div>

                        {!isProtected && !owner.isSelf && (
                          confirmRemoveId === owner.id ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={ownerActionBusy}
                                onClick={() => void handleRemoveOwner(owner.id)}
                                className="nexus-btn-press px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg"
                              >
                                Tasdiqlash
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(null)}
                                className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
                              >
                                Bekor
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPendingOwnerId(null);
                                    setEditingOwner(owner);
                                  }}
                                  className="nexus-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900/70 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/30"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Tahrirlash</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(owner.id)}
                                className="nexus-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/70 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Chiqarish</span>
                              </button>
                            </div>
                          )
                        )}
                      </div>

                      {/* Per-account role & channel visibility controls (ONLY super-admins edit added accounts) */}
                      {isSuperAdmin && !isProtected && (
                        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-3">
                              <select
                                value={perm.accountType}
                                onChange={(e) =>
                                  setPermDrafts((prev) => ({
                                    ...prev,
                                    [owner.id]: {
                                      ...perm,
                                      accountType: e.target.value === 'admin' ? 'admin' : 'user',
                                    },
                                  }))
                                }
                                aria-label="Hisob turi"
                                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                              >
                                <option value="admin">ADMIN</option>
                                <option value="user">Foydalanuvchi</option>
                              </select>
                              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-200">
                                <input
                                  type="checkbox"
                                  checked={perm.canViewChannels}
                                  onChange={(e) =>
                                    setPermDrafts((prev) => ({
                                      ...prev,
                                      [owner.id]: {
                                        ...perm,
                                        canViewChannels: e.target.checked,
                                        allowedChannelIds: e.target.checked ? perm.allowedChannelIds : [],
                                      },
                                    }))
                                  }
                                  className="w-4 h-4 accent-blue-600 rounded"
                                />
                                <span>Kanallar ko‘rinsin</span>
                              </label>
                            </div>
                            <button
                              type="button"
                              disabled={savingPermId === owner.id}
                              onClick={() => void handleSavePermissions(owner.id)}
                              className={`nexus-btn-press px-3 py-1.5 text-xs font-semibold text-white rounded-lg disabled:opacity-50 ${accent.primaryBg} ${accent.primaryHover}`}
                            >
                              {savingPermId === owner.id ? 'Saqlanmoqda...' : 'Ruxsatni saqlash'}
                            </button>
                          </div>

                          {perm.canViewChannels && availableChannels.length > 0 && (
                            <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Qaysi kanallar ko‘rinsin? (Hech biri belgilanmasa — barchasi ko‘rinadi)
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {availableChannels.map((ch) => {
                                  const checked = perm.allowedChannelIds.includes(ch.chatId);
                                  return (
                                    <label
                                      key={ch.chatId}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                        checked
                                          ? `${accent.softBg} ${accent.softBorder} ${accent.primaryText} font-semibold`
                                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) => {
                                          const nextIds = e.target.checked
                                            ? Array.from(new Set([...perm.allowedChannelIds, ch.chatId]))
                                            : perm.allowedChannelIds.filter((id) => id !== ch.chatId);
                                          setPermDrafts((prev) => ({
                                            ...prev,
                                            [owner.id]: {
                                              ...perm,
                                              canViewChannels: true,
                                              allowedChannelIds: nextIds,
                                            },
                                          }));
                                        }}
                                        className="w-3.5 h-3.5 accent-blue-600 rounded"
                                      />
                                      <span className="truncate max-w-[180px]">{ch.title}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: Real Server Statistics */}
      {subTab === 'stats' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Jonli tizim ko‘rsatkichlari
            </h3>
            <button
              type="button"
              onClick={() => refreshStatsRef.current()}
              className="nexus-btn-press inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${statsLoading ? 'animate-spin' : ''}`} />
              <span>Yangilash</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Ulangan kanallar', value: stats?.channelsCount },
              { label: 'Jami nashr postlar', value: stats?.totalPublishedPosts },
              ...(isSuperAdmin
                ? [
                    { label: 'Tasdiqlangan adminlar', value: stats?.ownersCount },
                    { label: 'Faol sessiyalar', value: stats?.activeSessionsCount },
                  ]
                : []),
              { label: 'Rejalashtirilgan postlar', value: stats?.scheduledPostsCount },
              { label: 'Faol eslatmalar', value: stats?.remindersCount },
              {
                label: 'Bot holati',
                text: stats ? (stats.globalStopAll ? 'To‘xtatilgan' : 'Faol ishlamoqda') : undefined,
              },
              {
                label: 'Bot tili',
                text: stats ? stats.botLanguage.toUpperCase() : undefined,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {item.label}
                </p>
                {!stats ? (
                  <div className="nexus-skeleton h-8 w-20 rounded" />
                ) : (
                  <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {item.text ?? item.value ?? 0}
                  </p>
                )}
              </div>
            ))}
          </div>

          {stats?.updatedAt && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Oxirgi sozlamalar yangilanishi: {new Date(stats.updatedAt).toLocaleString('uz-UZ')}
            </p>
          )}
        </div>
      )}

      {/* Save / Reset action bar for CMS tabs */}
      {isCmsTab && (
        <div className="sticky bottom-20 lg:bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-lg shadow-slate-900/5">
          <div className="flex items-center gap-2">
            {isSuperAdmin &&
              (confirmReset ? (
                <>
                  <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    Standart holatga qaytarilsinmi?
                  </span>
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => void handleReset()}
                    className="nexus-btn-press px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg"
                  >
                    {resetting ? 'Qaytarilmoqda...' : 'Ha, qaytarish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    Bekor
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="nexus-btn-press inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Standart holat</span>
                </button>
              ))}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className={`nexus-btn-press inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white rounded-xl shadow-sm disabled:opacity-50 ${accent.primaryBg} ${accent.primaryHover}`}
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saqlanmoqda...' : 'O‘zgarishlarni saqlash'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
