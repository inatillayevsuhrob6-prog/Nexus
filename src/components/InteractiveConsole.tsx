import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  ImageOff,
  Link2,
  Lock,
  Mic,
  Pencil,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { I18N, type AppLang, type Translations } from '../i18n';
import type { AuthOwnerProfile } from './LockScreen';
import { MediaStudioCard } from './MediaStudioCard';
import { LiveVoiceModal } from './LiveVoiceModal';
import { AddOwnerPermissionModal, type OwnerPermissionPayload } from './AddOwnerPermissionModal';

interface ConnectedChannel {
  chatId: number;
  title: string;
  username: string | null;
  canPostMessages: boolean;
  connected: boolean;
  connectedAt?: string;
}

interface ChartPoint {
  date: string;
  subscribers: number;
  postsPublished: number;
}

interface ChannelOverviewStat {
  chatId: number;
  title: string;
  username: string | null;
  subscribers: number;
  delta: number;
  postsPublished: number;
  history: ChartPoint[];
}

interface StudioOverview {
  activeChannelsCount: number;
  totalSubscribers: number;
  totalBotPosts: number;
  adminCount: number;
  stopAll: boolean;
  botLanguage: AppLang;
  lastDailyMorningReportDate: string | null;
  channelStats: ChannelOverviewStat[];
}

const SAVED_CHANNELS_STORAGE_KEY = 'nexus_saved_channels_v1';

interface DraftPost {
  id: number;
  channelTitle: string;
  preset: string;
  topic?: string;
  content: string;
  status: 'pending_approval' | 'published' | 'scheduled' | 'cancelled';
  approvedBy?: string;
  scheduledFor?: string;
  messageId?: number;
  telegramLink?: string | null;
  imageDataUrl?: string | null;
  includeImage?: boolean;
  imageLoading?: boolean;
  imageError?: string | null;
  analyzedSources?: string[];
}

interface AuditEntry {
  id: number;
  time: string;
  actor: string;
  action: string;
  status: 'success' | 'denied';
}

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

type ActorRole = 'owner1' | 'owner2' | 'owner' | 'stranger';

interface DetectedOwnerProfile {
  id: number;
  role: ActorRole;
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
  isSelf?: boolean;
  fullName: string | null;
  username: string | null;
  bio: string | null;
  avatarUrl?: string | null;
  profileSource: string;
}

const ProfileAvatar: React.FC<{
  profile: AuthOwnerProfile | DetectedOwnerProfile | null;
  fallbackLabel: string;
  authToken: string;
  size?: 'sm' | 'md';
}> = ({ profile, fallbackLabel, authToken, size = 'sm' }) => {
  const [blobSrc, setBlobSrc] = useState<string | null>(null);
  const dimClass = size === 'md' ? 'w-7 h-7 text-xs' : 'w-5 h-5 text-[10px]';
  const initial = (profile?.fullName || profile?.username || fallbackLabel).trim().slice(0, 1).toUpperCase();

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setBlobSrc(null);

    if (!profile?.avatarUrl || !authToken) {
      return () => {
        active = false;
      };
    }

    fetch(profile.avatarUrl, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobSrc(objectUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [profile?.avatarUrl, profile?.id, authToken]);

  if (blobSrc) {
    return (
      <img
        src={blobSrc}
        alt={profile?.fullName || 'Profile'}
        referrerPolicy="no-referrer"
        onError={() => setBlobSrc(null)}
        className={`${dimClass} rounded-full object-cover shrink-0 bg-slate-200 dark:bg-slate-700`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${dimClass} rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center justify-center shrink-0`}
    >
      {initial}
    </span>
  );
};

interface InteractiveConsoleProps {
  lang: AppLang;
  onLangChange: (lang: AppLang) => void;
  authToken: string;
  authUser: AuthOwnerProfile;
  onAuthExpired: () => void;
  ownersVersion?: number;
  t: Translations['console'];
}

export const InteractiveConsole: React.FC<InteractiveConsoleProps> = ({
  lang,
  onLangChange,
  authToken,
  authUser,
  onAuthExpired,
  ownersVersion = 0,
  t,
}) => {
  const actor: ActorRole = authUser.role === 'stranger' ? 'owner1' : authUser.role;
  const [stopAll, setStopAll] = useState<boolean>(false);
  const [ownersList, setOwnersList] = useState<DetectedOwnerProfile[]>([{ ...authUser, isSelf: true }]);
  const [newOwnerIdInput, setNewOwnerIdInput] = useState<string>('');
  const [pendingOwnerId, setPendingOwnerId] = useState<number | null>(null);
  const [pendingAccountType, setPendingAccountType] = useState<'admin' | 'user'>('user');
  const [editingOwner, setEditingOwner] = useState<DetectedOwnerProfile | null>(null);
  const [addingOwner, setAddingOwner] = useState<boolean>(false);
  const [removingOwnerId, setRemovingOwnerId] = useState<number | null>(null);
  const [ownerActionMsg, setOwnerActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [groqReady, setGroqReady] = useState<boolean | null>(null);

  const consoleStorageKey = `nexus_console_v1_${authUser.id}`;

  interface SavedConsoleState {
    topicInput?: string;
    sourceLinksInput?: string;
    selectedChannelId?: string;
    drafts?: DraftPost[];
    auditLogs?: AuditEntry[];
    chatHistory?: ChatTurn[];
  }

  const readSavedConsole = (): SavedConsoleState => {
    try {
      const raw = localStorage.getItem(consoleStorageKey);
      if (raw) return JSON.parse(raw) as SavedConsoleState;
    } catch {
      // Ignore storage errors
    }
    return {};
  };

  // Content generator & approval queue
  const [preset, setPreset] = useState<string>('professional');
  const [postLang, setPostLang] = useState<AppLang>(lang);
  const [topicInput, setTopicInput] = useState<string>(
    () =>
      readSavedConsole().topicInput ??
      '2026-yilda Telegram kanallarini AI yordamida avtomatlashtirishning 3 ta amaliy foydasi'
  );
  const [sourceLinksInput, setSourceLinksInput] = useState<string>(
    () => readSavedConsole().sourceLinksInput ?? ''
  );
  const [withImage, setWithImage] = useState<boolean>(true);
  const [generating, setGenerating] = useState<boolean>(false);
  const [genError, setGenError] = useState<string | null>(null);
  const isSuperAdminUser = Boolean(authUser.isSuperAdmin ?? authUser.source === 'env');
  const [channels, setChannels] = useState<ConnectedChannel[]>(() => {
    if (!isSuperAdminUser) return [];
    try {
      const raw = localStorage.getItem(SAVED_CHANNELS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ConnectedChannel[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [selectedChannelId, setSelectedChannelId] = useState<string>(() =>
    isSuperAdminUser ? readSavedConsole().selectedChannelId ?? '' : ''
  );
  const [channelInput, setChannelInput] = useState<string>('');
  const [connectingChannel, setConnectingChannel] = useState<boolean>(false);
  const [channelError, setChannelError] = useState<string | null>(null);
  const [channelNotice, setChannelNotice] = useState<string | null>(null);
  const [confirmRemoveChannelId, setConfirmRemoveChannelId] = useState<number | null>(null);
  const [overview, setOverview] = useState<StudioOverview | null>(null);
  const [draftFilter, setDraftFilter] = useState<'all' | 'pending_approval' | 'published' | 'scheduled' | 'cancelled'>('all');
  const [draftSearch, setDraftSearch] = useState<string>('');
  const [copiedPostId, setCopiedPostId] = useState<number | null>(null);
  const [publishingPostId, setPublishingPostId] = useState<number | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftPost[]>(() => {
    const saved = readSavedConsole().drafts;
    if (Array.isArray(saved) && saved.length > 0) {
      return saved.map((d) => ({ ...d, imageLoading: false }));
    }
    return [
      {
        id: 104,
        channelTitle: t.defaultDraftChannel,
        preset: 'professional',
        topic: 'Telegram kanalingiz uchun yangi mavzu',
        content: t.defaultDraftContent,
        status: 'pending_approval',
        includeImage: false,
      },
    ];
  });
  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const [editText, setEditText] = useState<string>('');
  const [previewPost, setPreviewPost] = useState<DraftPost | null>(null);
  const [scheduleInput, setScheduleInput] = useState<string>('2026-12-13 18:00');
  const [schedulingPostId, setSchedulingPostId] = useState<number | null>(null);
  const [sendingDailyReport, setSendingDailyReport] = useState<boolean>(false);
  const [dailyReportStatus, setDailyReportStatus] = useState<string | null>(null);
  const [dailySkippedOwners, setDailySkippedOwners] = useState<number[]>([]);
  const [botLang, setBotLang] = useState<AppLang>('uz');

  // Audit log
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>(() => {
    const saved = readSavedConsole().auditLogs;
    if (Array.isArray(saved) && saved.length > 0) return saved;
    return [
      {
        id: 1,
        time: '07:00',
        actor: 'SYSTEM',
        action: t.initialAuditAction,
        status: 'success',
      },
    ];
  });

  // AI Assistant & 07:00 Morning Greeting
  const [chatInput, setChatInput] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>(() => {
    const saved = readSavedConsole().chatHistory;
    if (Array.isArray(saved) && saved.length > 0) return saved;
    return [
      {
        role: 'assistant',
        content: t.initialAssistantGreeting,
      },
    ];
  });

  // Voice intent simulator
  const [voicePhrase, setVoicePhrase] = useState<string>(t.initialVoicePhrase);
  const [voiceResult, setVoiceResult] = useState<{
    intent?: string;
    requiresConfirmation?: boolean;
    summary?: string;
    topic?: string;
    scheduledTime?: string;
    scheduledMs?: number | null;
  } | null>(null);
  const [voiceLoading, setVoiceLoading] = useState<boolean>(false);
  const [voiceExecLoading, setVoiceExecLoading] = useState<boolean>(false);
  const [voiceExecStatus, setVoiceExecStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [voiceCreatedDraftId, setVoiceCreatedDraftId] = useState<number | null>(null);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState<boolean>(false);
  const [expandedDraftIds, setExpandedDraftIds] = useState<number[]>([]);

  useEffect(() => {
    const payloadWithImages: SavedConsoleState = {
      topicInput,
      sourceLinksInput,
      selectedChannelId,
      drafts: drafts.slice(0, 25).map((d) => ({ ...d, imageLoading: false })),
      auditLogs: auditLogs.slice(0, 20),
      chatHistory: chatHistory.slice(-40),
    };
    try {
      localStorage.setItem(consoleStorageKey, JSON.stringify(payloadWithImages));
    } catch {
      try {
        const compactPayload: SavedConsoleState = {
          ...payloadWithImages,
          drafts: payloadWithImages.drafts?.map((d) => ({
            ...d,
            imageDataUrl: d.imageDataUrl && d.imageDataUrl.length < 40000 ? d.imageDataUrl : null,
          })),
        };
        localStorage.setItem(consoleStorageKey, JSON.stringify(compactPayload));
      } catch {
        // Ignore storage quota overflow
      }
    }
  }, [consoleStorageKey, topicInput, sourceLinksInput, selectedChannelId, drafts, auditLogs, chatHistory]);

  // Sync unmodified default UI items when language changes globally
  useEffect(() => {
    const allDefaultGreetings = Object.values(I18N).map((item) => item.console.initialAssistantGreeting);
    setChatHistory((prev) =>
      prev.length === 1 && allDefaultGreetings.includes(prev[0].content)
        ? [{ role: 'assistant', content: t.initialAssistantGreeting }]
        : prev
    );

    const allDefaultVoice = Object.values(I18N).map((item) => item.console.initialVoicePhrase);
    setVoicePhrase((prev) => (allDefaultVoice.includes(prev) ? t.initialVoicePhrase : prev));

    const allDefaultDraftContents = Object.values(I18N).map((item) => item.console.defaultDraftContent);
    const allDefaultChannels = Object.values(I18N).map((item) => item.console.defaultDraftChannel);
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === 104 && allDefaultDraftContents.includes(d.content)
          ? {
              ...d,
              channelTitle: allDefaultChannels.includes(d.channelTitle) ? t.defaultDraftChannel : d.channelTitle,
              content: t.defaultDraftContent,
            }
          : d
      )
    );

    const allDefaultAudits = Object.values(I18N).map((item) => item.console.initialAuditAction);
    setAuditLogs((prev) =>
      prev.map((entry) =>
        entry.id === 1 && allDefaultAudits.includes(entry.action)
          ? { ...entry, action: t.initialAuditAction }
          : entry
      )
    );
    setPostLang(lang);
  }, [lang, t]);

  const actorLabel = `${'ADMIN #1'} · ${authUser.fullName || 'OK'}${
    authUser.username ? ` (@${authUser.username})` : ''
  } · ID ${authUser.id}`;

  const selectedChannel = channels.find((c) => String(c.chatId) === selectedChannelId) ?? null;

  const pushAudit = (action: string, status: 'success' | 'denied' = 'success') => {
    const now = new Date().toTimeString().slice(0, 5);
    const entry: AuditEntry = { id: Date.now(), time: now, actor: actorLabel, action, status };
    setAuditLogs((prev) => [entry, ...prev.slice(0, 7)]);
  };

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${authToken}`);
      const res = await fetch(url, { ...init, headers });
      if (res.status === 401) {
        onAuthExpired();
      }
      return res;
    },
    [authToken, onAuthExpired]
  );

  const parseApiJson = async <T,>(res: Response): Promise<T & { error?: string }> => {
    const rawText = await res.text();
    try {
      return (rawText ? JSON.parse(rawText) : {}) as T & { error?: string };
    } catch {
      const looksHtml = /<html|<body|<!doctype/i.test(rawText);
      if (looksHtml || res.status === 502 || res.status === 503 || res.status === 504) {
        throw new Error(
          `Server bilan aloqa uzildi yoki qayta ishga tushmoqda (HTTP ${res.status}). 5–10 soniyadan keyin qayta urinib ko‘ring.`
        );
      }
      throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 120)}`);
    }
  };

  const openAddOwnerWithType = (type: 'admin' | 'user') => {
    const numericId = Number(newOwnerIdInput.trim());
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setOwnerActionMsg({ type: 'err', text: t.telegramIdPlaceholder });
      return;
    }
    setOwnerActionMsg(null);
    setEditingOwner(null);
    setPendingAccountType(type);
    setPendingOwnerId(numericId);
  };

  const handleAddOwner = (e: React.FormEvent) => {
    e.preventDefault();
    openAddOwnerWithType('admin');
  };

  const handleConfirmOwnerModal = async (perms: OwnerPermissionPayload) => {
    const isEdit = Boolean(editingOwner);
    const numericId = isEdit ? editingOwner!.id : pendingOwnerId;
    if (!numericId) return;
    setAddingOwner(true);
    setOwnerActionMsg(null);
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
      const res = await authFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseApiJson<{
        ok?: boolean;
        owner?: DetectedOwnerProfile;
        owners?: DetectedOwnerProfile[];
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Error');
      if (Array.isArray(data.owners)) setOwnersList(data.owners);
      setNewOwnerIdInput('');
      setPendingOwnerId(null);
      setEditingOwner(null);
      const roleWord = perms.accountType === 'admin' ? 'ADMIN' : 'Foydalanuvchi';
      const namePart = data.owner?.fullName || `ID ${numericId}`;
      const chNote = perms.canViewChannels
        ? perms.allowedChannelIds.length > 0
          ? `(${perms.allowedChannelIds.length} ta tanlangan kanal ochiq)`
          : '(barcha kanallar ochiq)'
        : '(alohida — kanallar yopiq)';
      setOwnerActionMsg({
        type: 'ok',
        text: isEdit
          ? `✓ ID ${numericId} yangilandi: ${roleWord} ${chNote}`
          : `✓ ${namePart} — ${roleWord} sifatida qo‘shildi ${chNote}`,
      });
      pushAudit(`${isEdit ? '~' : '+'} ${roleWord}: ${namePart} (${numericId}) ${chNote}`);
    } catch (err) {
      setPendingOwnerId(null);
      setEditingOwner(null);
      setOwnerActionMsg({ type: 'err', text: err instanceof Error ? err.message : 'Error' });
    } finally {
      setAddingOwner(false);
    }
  };

  const handleRemoveOwner = async (targetId: number) => {
    setRemovingOwnerId(targetId);
    setOwnerActionMsg(null);
    try {
      const res = await authFetch(`/api/studio/owners/${targetId}`, {
        method: 'DELETE',
      });
      const data = await parseApiJson<{ owners?: DetectedOwnerProfile[] }>(res);
      if (!res.ok) throw new Error(data.error || 'Error');
      if (Array.isArray(data.owners)) setOwnersList(data.owners);
      pushAudit(`- ADMIN: ID ${targetId}`);
    } catch (err) {
      setOwnerActionMsg({ type: 'err', text: err instanceof Error ? err.message : 'Error' });
    } finally {
      setRemovingOwnerId(null);
    }
  };

  const saveChannelsBackup = useCallback(
    (list: ConnectedChannel[]) => {
      if (!isSuperAdminUser) return;
      try {
        localStorage.setItem(SAVED_CHANNELS_STORAGE_KEY, JSON.stringify(list));
      } catch {
        // Ignore storage errors
      }
    },
    [isSuperAdminUser]
  );

  const readChannelsBackup = useCallback((): ConnectedChannel[] => {
    if (!isSuperAdminUser) return [];
    try {
      const raw = localStorage.getItem(SAVED_CHANNELS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ConnectedChannel[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  }, [isSuperAdminUser]);

  const refreshOverview = useCallback(async () => {
    try {
      const res = await authFetch('/api/studio/overview');
      if (res.ok) {
        const data = (await res.json()) as StudioOverview;
        setOverview(data);
      }
    } catch {
      // Non-fatal
    }
  }, [authFetch]);

  const refreshChannels = useCallback(async () => {
    try {
      const res = await authFetch('/api/studio/channels');
      const data = await parseApiJson<{ channels?: ConnectedChannel[] }>(res);
      let serverList = res.ok && Array.isArray(data.channels) ? data.channels : [];

      if (!isSuperAdminUser) {
        // Non-super accounts MUST strictly follow server-side channel permissions (no local cache merge!)
        setChannels(serverList);
        try {
          localStorage.removeItem(SAVED_CHANNELS_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        setSelectedChannelId((prev) =>
          serverList.length === 0
            ? ''
            : prev && serverList.some((c) => String(c.chatId) === prev)
              ? prev
              : String(serverList[0].chatId)
        );
        void refreshOverview();
        return;
      }

      const localBackup = readChannelsBackup();

      // Merge local backup + server list for founding super-admins so saved channels never vanish across restarts
      const mergedMap = new Map<number, ConnectedChannel>();
      for (const ch of localBackup) mergedMap.set(ch.chatId, ch);
      for (const ch of serverList) mergedMap.set(ch.chatId, ch);
      const mergedAll = Array.from(mergedMap.values());

      // Auto-restore any channels missing on the server (e.g., after container restart)
      const missingOnServer = mergedAll.filter(
        (saved) => !serverList.some((srv) => srv.chatId === saved.chatId)
      );
      if (missingOnServer.length > 0) {
        try {
          const syncRes = await authFetch('/api/studio/channels/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channels: mergedAll }),
          });
          const syncData = await parseApiJson<{ channels?: ConnectedChannel[] }>(syncRes);
          if (syncRes.ok && Array.isArray(syncData.channels)) {
            serverList = syncData.channels;
          }
        } catch {
          // Keep merged channels visible even if sync transiently fails
        }
      }

      const finalMap = new Map<number, ConnectedChannel>();
      for (const ch of mergedAll) finalMap.set(ch.chatId, ch);
      for (const ch of serverList) finalMap.set(ch.chatId, ch);
      const finalList = Array.from(finalMap.values());

      setChannels(finalList);
      saveChannelsBackup(finalList);

      if (finalList.length > 0) {
        setSelectedChannelId((prev) =>
          prev && finalList.some((c) => String(c.chatId) === prev)
            ? prev
            : String(finalList[0].chatId)
        );
      } else {
        setSelectedChannelId('');
      }
      void refreshOverview();
    } catch {
      // Preserve existing channels on transient error
    }
  }, [authFetch, isSuperAdminUser, readChannelsBackup, saveChannelsBackup, refreshOverview]);

  const handleConnectChannel = async () => {
    const identifier = channelInput.trim();
    if (!identifier) {
      setChannelError(t.channelPlaceholder);
      return;
    }
    setConnectingChannel(true);
    setChannelError(null);
    setChannelNotice(null);
    setPublishError(null);
    try {
      const res = await authFetch('/api/studio/channels/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier }),
      });
      const data = await parseApiJson<{ channel?: ConnectedChannel }>(res);
      if (!res.ok || !data.channel) {
        throw new Error(data.error || 'Error');
      }
      const connected = data.channel;
      setChannels((prev) => {
        const filtered = prev.filter((c) => c.chatId !== connected.chatId);
        const next = [connected, ...filtered];
        saveChannelsBackup(next);
        return next;
      });
      setSelectedChannelId(String(connected.chatId));
      setChannelInput('');
      setChannelNotice(t.channelSavedToast);
      pushAudit(`${t.connectedBadgePrefix} ${connected.title} (${connected.chatId})`);
      void refreshOverview();
    } catch (err) {
      setChannelError(err instanceof Error ? err.message : 'Error');
    } finally {
      setConnectingChannel(false);
    }
  };

  const handleRemoveChannel = async (chatId: number) => {
    setConfirmRemoveChannelId(null);
    setChannelError(null);
    setChannelNotice(null);
    try {
      await authFetch(`/api/studio/channels/${chatId}`, { method: 'DELETE' });
    } catch {
      // Non-fatal
    }
    setChannels((prev) => {
      const next = prev.filter((c) => c.chatId !== chatId);
      saveChannelsBackup(next);
      setSelectedChannelId((sel) => (sel === String(chatId) ? (next[0] ? String(next[0].chatId) : '') : sel));
      return next;
    });
    setChannelNotice(t.channelRemovedToast);
    pushAudit(`- Kanal: ${chatId}`);
    void refreshOverview();
  };

  const handleCopyPost = (postId: number, content: string) => {
    const plain = content.replace(/<[^>]+>/g, '');
    try {
      void navigator.clipboard.writeText(plain);
      setCopiedPostId(postId);
      setTimeout(() => setCopiedPostId((curr) => (curr === postId ? null : curr)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDeleteDraft = (postId: number) => {
    setDrafts((prev) => prev.filter((d) => d.id !== postId));
    pushAudit(`- Draft #${postId}`);
  };

  useEffect(() => {
    authFetch('/api/studio/provider')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setGroqReady(data.activeProvider === 'groq');
      })
      .catch(() => {});

    authFetch('/api/studio/owners')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.owners)) {
          setOwnersList(data.owners);
        }
      })
      .catch(() => {});

    void refreshChannels();

    authFetch('/api/studio/bot-settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.botLanguage === 'uz' || data?.botLanguage === 'ru' || data?.botLanguage === 'en') {
          setBotLang(data.botLanguage);
        }
      })
      .catch(() => {});
  }, [authFetch, refreshChannels]);

  useEffect(() => {
    if (!ownersVersion) return;
    authFetch('/api/studio/owners')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.owners)) {
          setOwnersList(data.owners);
        }
      })
      .catch(() => {});
  }, [authFetch, ownersVersion]);

  const guardOwner = (): boolean => {
    return authUser.authorized;
  };

  const generateImageForDraft = async (postId: number, topic: string, content: string, postPreset: string) => {
    setDrafts((prev) =>
      prev.map((d) => (d.id === postId ? { ...d, imageLoading: true, imageError: null } : d))
    );
    try {
      const res = await authFetch('/api/studio/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, content, preset: postPreset }),
      });
      const data = await parseApiJson<{ imageDataUrl?: string }>(res);
      if (!res.ok || !data.imageDataUrl) {
        throw new Error(data.error || 'Image generation failed');
      }
      setDrafts((prev) =>
        prev.map((d) =>
          d.id === postId
            ? {
                ...d,
                imageDataUrl: data.imageDataUrl,
                includeImage: true,
                imageLoading: false,
                imageError: null,
              }
            : d
        )
      );
      pushAudit(`Post #${postId} · AI image`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image generation failed';
      setDrafts((prev) =>
        prev.map((d) =>
          d.id === postId
            ? {
                ...d,
                imageLoading: false,
                imageError: msg,
              }
            : d
        )
      );
    }
  };

  const handleGeneratePost = async () => {
    if (!guardOwner()) return;
    setGenerating(true);
    setGenError(null);
    setPublishError(null);
    const channelTarget = selectedChannel;
    const defaultSampleTopic = '2026-yilda Telegram kanallarini AI yordamida avtomatlashtirishning 3 ta amaliy foydasi';
    const trimmedLinks = sourceLinksInput.trim();
    const effectiveInputTopic =
      trimmedLinks && topicInput.trim() === defaultSampleTopic ? '' : topicInput.trim();
    try {
      const res = await authFetch('/api/studio/generate-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preset,
          topic: effectiveInputTopic,
          sourceLinks: trimmedLinks,
          language: postLang,
          ...(channelTarget ? { channelTitle: channelTarget.title } : {}),
        }),
      });
      const data = await parseApiJson<{
        content: string;
        analyzedSources?: string[];
        imageTopicHint?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'AI error');
      const newPostId = Math.floor(105 + Math.random() * 800);
      const effectiveTopic = data.imageTopicHint || topicInput || sourceLinksInput;
      const newPost: DraftPost = {
        id: newPostId,
        channelTitle: channelTarget ? channelTarget.title : t.defaultDraftChannel,
        preset,
        topic: effectiveTopic,
        content: data.content,
        status: 'pending_approval',
        includeImage: withImage,
        imageLoading: withImage,
        analyzedSources: Array.isArray(data.analyzedSources) ? data.analyzedSources : [],
      };
      setDrafts((prev) => [newPost, ...prev]);
      setExpandedDraftIds((prev) => [newPostId, ...prev]);
      pushAudit(`Post #${newPost.id} (${t.statusPending})`);

      if (withImage) {
        void generateImageForDraft(newPostId, effectiveTopic, data.content, preset);
      }
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Error');
    } finally {
      setGenerating(false);
    }
  };

  const handleApprovePost = async (postId: number) => {
    if (!guardOwner()) return;
    if (stopAll) {
      pushAudit(`Post #${postId} (STOP ALL)`, 'denied');
      return;
    }
    const draft = drafts.find((d) => d.id === postId);
    if (!draft || draft.status !== 'pending_approval') return;
    if (!selectedChannelId) {
      setPublishError(t.needChannelToPublish);
      return;
    }

    setPublishingPostId(postId);
    setPublishError(null);
    const imageToSend = draft.includeImage !== false ? draft.imageDataUrl : undefined;
    try {
      const res = await authFetch('/api/studio/publish-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId,
          channelId: Number(selectedChannelId),
          content: draft.content,
          approvedByRole: actor,
          ...(imageToSend ? { imageDataUrl: imageToSend } : {}),
        }),
      });
      const data = await parseApiJson<{
        ok?: boolean;
        messageId?: number;
        link?: string | null;
        channelTitle?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Error');
      }

      const publishedDraft: DraftPost = {
        ...draft,
        status: 'published',
        channelTitle: data.channelTitle || draft.channelTitle,
        approvedBy: actorLabel,
        messageId: data.messageId,
        telegramLink: data.link ?? null,
      };
      setDrafts((prev) =>
        prev.map((d) => (d.id === postId ? publishedDraft : d))
      );
      pushAudit(`Post #${postId} → ${data.channelTitle || selectedChannelId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error';
      setPublishError(message);
      pushAudit(`Post #${postId}: ${message}`, 'denied');
    } finally {
      setPublishingPostId(null);
    }
  };

  const handleDualRaceTest = (postId: number) => {
    if (!guardOwner()) return;
    if (stopAll) return;
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== postId || d.status !== 'pending_approval') return d;
        return { ...d, status: 'published', approvedBy: 'ADMIN #1 (Lock)' };
      })
    );
    pushAudit(`Post #${postId}: ADMIN #1 (atomic lock)`);
    pushAudit(`Post #${postId}: ADMIN #2 (${t.auditDenied})`, 'denied');
  };

  const handleCancelPost = (postId: number) => {
    if (!guardOwner()) return;
    setDrafts((prev) => prev.map((d) => (d.id === postId ? { ...d, status: 'cancelled' } : d)));
    pushAudit(`Post #${postId}: ${t.statusCancelled}`);
  };

  const handleSaveEdit = (postId: number) => {
    if (!guardOwner()) return;
    setDrafts((prev) => prev.map((d) => (d.id === postId ? { ...d, content: editText } : d)));
    setEditingPostId(null);
    pushAudit(`Post #${postId}: ${t.editBtn}`);
  };

  const handleConfirmSchedule = async (postId: number) => {
    if (!guardOwner()) return;
    if (stopAll) {
      pushAudit(`Post #${postId} (STOP ALL)`, 'denied');
      return;
    }
    const draft = drafts.find((d) => d.id === postId);
    if (!draft) return;
    if (!selectedChannelId) {
      setPublishError(t.needChannelToSchedule);
      return;
    }

    setPublishingPostId(postId);
    setPublishError(null);
    const imageToSend = draft.includeImage !== false ? draft.imageDataUrl : undefined;
    try {
      const res = await authFetch('/api/studio/publish-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId,
          channelId: Number(selectedChannelId),
          content: draft.content,
          approvedByRole: actor,
          scheduledAt: scheduleInput,
          ...(imageToSend ? { imageDataUrl: imageToSend } : {}),
        }),
      });
      const data = await parseApiJson<{ scheduledFor?: string; channelTitle?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Error');
      }

      const finalTime = data.scheduledFor || scheduleInput;
      const scheduledDraft: DraftPost = {
        ...draft,
        status: 'scheduled',
        scheduledFor: finalTime,
        channelTitle: data.channelTitle || draft.channelTitle,
        approvedBy: actorLabel,
      };
      setDrafts((prev) =>
        prev.map((d) => (d.id === postId ? scheduledDraft : d))
      );
      setSchedulingPostId(null);
      pushAudit(`Post #${postId} → ${finalTime} (${data.channelTitle || selectedChannelId})`);
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Error');
    } finally {
      setPublishingPostId(null);
    }
  };

  const sendAssistantMessage = async (textOverride?: string) => {
    if (!guardOwner()) return;
    const msg = (textOverride ?? chatInput).trim();
    if (!msg) return;
    const nextHistory: ChatTurn[] = [...chatHistory, { role: 'user', content: msg }];
    setChatHistory(nextHistory);
    if (!textOverride) setChatInput('');
    setChatLoading(true);
    try {
      const res = await authFetch('/api/studio/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, language: lang, history: nextHistory }),
      });
      const data = await parseApiJson<{ reply: string }>(res);
      if (!res.ok) throw new Error(data.error || 'AI error');
      setChatHistory((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      pushAudit(`AI (${lang.toUpperCase()})`);
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        { role: 'assistant', content: `${err instanceof Error ? err.message : 'Error'}` },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const executeVoiceServerAction = async (payload: {
    intent: string;
    transcript: string;
    topic?: string;
    scheduledTime?: string;
  }) => {
    setVoiceExecLoading(true);
    setVoiceExecStatus(null);
    try {
      const res = await authFetch('/api/studio/voice-execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          language: lang,
        }),
      });
      const data = await parseApiJson<{
        ok?: boolean;
        action?: string;
        message?: string;
        stopAll?: boolean;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Error');
      if (typeof data.stopAll === 'boolean') {
        setStopAll(data.stopAll);
      }
      const msg = data.message || 'Buyruq bajarildi.';
      setVoiceExecStatus({ ok: true, text: msg });
      pushAudit(`Voice ${payload.intent}: OK`);
    } catch (err) {
      setVoiceExecStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Buyruqni bajarishda xatolik.',
      });
    } finally {
      setVoiceExecLoading(false);
    }
  };

  const generateDraftFromVoice = async (topicText: string, scheduledTimeStr?: string) => {
    setVoiceExecLoading(true);
    setVoiceExecStatus(null);
    const channelTarget = selectedChannel;
    try {
      const res = await authFetch('/api/studio/generate-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preset,
          topic: topicText,
          sourceLinks: '',
          language: postLang,
          ...(channelTarget ? { channelTitle: channelTarget.title } : {}),
        }),
      });
      const data = await parseApiJson<{
        content: string;
        analyzedSources?: string[];
        imageTopicHint?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'AI error');
      const newPostId = Math.floor(105 + Math.random() * 800);
      const effectiveTopic = data.imageTopicHint || topicText;
      const newPost: DraftPost = {
        id: newPostId,
        channelTitle: channelTarget ? channelTarget.title : t.defaultDraftChannel,
        preset,
        topic: effectiveTopic,
        content: data.content,
        status: 'pending_approval',
        includeImage: withImage,
        imageLoading: withImage,
        analyzedSources: Array.isArray(data.analyzedSources) ? data.analyzedSources : [],
      };
      setDrafts((prev) => [newPost, ...prev]);
      setExpandedDraftIds((prev) => [newPostId, ...prev]);
      setVoiceCreatedDraftId(newPostId);
      setDraftFilter('all');
      if (scheduledTimeStr) {
        setScheduleInput(scheduledTimeStr);
        setSchedulingPostId(newPostId);
      }
      pushAudit(`Voice Post #${newPostId} (${t.statusPending})`);
      setVoiceExecStatus({
        ok: true,
        text: scheduledTimeStr
          ? `✅ Post #${newPostId} qoralama tayyorlandi! Vaqt (${scheduledTimeStr} Toshkent) belgilandi — pastdagi tugma bilan rejalashtirishingiz mumkin.`
          : `✅ Post #${newPostId} qoralama tayyorlandi va Qoralamalar ro‘yxatiga qo‘shildi!`,
      });
      if (withImage) {
        void generateImageForDraft(newPostId, effectiveTopic, data.content, preset);
      }
    } catch (err) {
      setVoiceExecStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Post yaratishda xatolik.',
      });
    } finally {
      setVoiceExecLoading(false);
    }
  };

  const handleAnalyzeVoice = async () => {
    if (!guardOwner()) return;
    const cleanPhrase = voicePhrase.trim();
    if (!cleanPhrase) return;
    setVoiceLoading(true);
    setVoiceExecStatus(null);
    setVoiceCreatedDraftId(null);
    try {
      const res = await authFetch('/api/studio/voice-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: cleanPhrase, language: lang }),
      });
      const data = await parseApiJson<{
        intent?: string;
        requiresConfirmation?: boolean;
        summary?: string;
        topic?: string;
        scheduledTime?: string;
        scheduledMs?: number | null;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Error');
      setVoiceResult(data);
      const intent = (data.intent ?? 'chat').toLowerCase();
      pushAudit(`${t.voiceIntent}: ${intent}`);

      if (data.scheduledTime) {
        setScheduleInput(data.scheduledTime);
      }

      if (intent === 'prepare_post' || intent === 'schedule_post' || intent === 'publish_post') {
        await generateDraftFromVoice(data.topic || cleanPhrase, data.scheduledTime);
      } else if (intent === 'create_reminder') {
        await executeVoiceServerAction({
          intent,
          transcript: cleanPhrase,
          topic: data.topic || cleanPhrase,
          scheduledTime: data.scheduledTime || '',
        });
      } else if (intent === 'chat') {
        await sendAssistantMessage(cleanPhrase);
        setVoiceExecStatus({
          ok: true,
          text: '💬 Savolingiz Shaxsiy AI Suhbatdoshga yuborildi va javob berildi.',
        });
      }
    } catch (err) {
      setVoiceResult({ summary: err instanceof Error ? err.message : 'Error' });
      setVoiceExecStatus({ ok: false, text: err instanceof Error ? err.message : 'Error' });
    } finally {
      setVoiceLoading(false);
    }
  };

  const activeChannelStat =
    overview?.channelStats.find((c) => String(c.chatId) === selectedChannelId) ??
    overview?.channelStats[0] ??
    null;

  const filteredDrafts = drafts.filter((d) => {
    const matchesStatus = draftFilter === 'all' || d.status === draftFilter;
    const q = draftSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      d.content.toLowerCase().includes(q) ||
      (d.topic ?? '').toLowerCase().includes(q) ||
      d.channelTitle.toLowerCase().includes(q) ||
      String(d.id).includes(q);
    return matchesStatus && matchesQuery;
  });

  const renderGrowthChart = (history: ChartPoint[]) => {
    if (!history || history.length === 0) {
      return (
        <div className="py-5 px-3 rounded-md border border-dashed border-slate-200 dark:border-slate-700 text-center text-[11px] text-slate-500 dark:text-slate-400">
          {t.growthChartEmpty}
        </div>
      );
    }
    const vals = history.map((h) => h.subscribers);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const range = Math.max(1, maxVal - minVal);
    const w = 320;
    const h = 88;
    const padX = 12;
    const padY = 12;
    const pts = history.map((pt, i) => {
      const x = history.length === 1 ? w / 2 : padX + (i / (history.length - 1)) * (w - padX * 2);
      const y = h - padY - ((pt.subscribers - minVal) / range) * (h - padY * 2);
      return { x, y, pt };
    });
    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${h - padY} L ${pts[0].x.toFixed(1)} ${h - padY} Z`;

    return (
      <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
            <span>{t.growthChartTitle}</span>
          </span>
          <span className="font-mono tabular-nums text-slate-500">
            {history[0].date.slice(5)} → {history[history.length - 1].date.slice(5)}
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-24 overflow-visible" role="img" aria-label={t.growthChartTitle}>
          <path d={areaPath} fill="rgba(37, 99, 235, 0.14)" />
          {pts.length > 1 && (
            <path d={linePath} fill="none" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          )}
          {pts.map((p, i) => (
            <circle key={`${p.pt.date}-${i}`} cx={p.x} cy={p.y} r="3" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5">
              <title>{`${p.pt.date}: ${p.pt.subscribers}`}</title>
            </circle>
          ))}
        </svg>
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
          <span>Min: {minVal.toLocaleString('en-US')}</span>
          <span className="text-slate-900 dark:text-white font-semibold">
            {vals[vals.length - 1].toLocaleString('en-US')} {t.subscribersLabel}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Live Overview KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.kpiChannels}</span>
            <Radio className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {channels.length}
          </div>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate">
            {selectedChannel ? selectedChannel.title : t.noChannelOption}
          </p>
        </div>

        <div className="p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.kpiSubscribers}</span>
            <TrendingUp className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {(overview?.totalSubscribers ?? 0).toLocaleString('en-US')}
          </div>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {activeChannelStat
              ? `${activeChannelStat.delta >= 0 ? '+' : ''}${activeChannelStat.delta} ${t.kpiTodayDelta}`
              : t.savedAutoSyncBadge}
          </p>
        </div>

        <div className="p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.kpiPosts}</span>
            <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {overview?.totalBotPosts ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {drafts.filter((d) => d.status === 'pending_approval').length} · {t.filterPending}
          </p>
        </div>

        <div className="p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{t.kpiAdmins}</span>
            <Users className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {ownersList.length}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {Boolean(authUser.isSuperAdmin ?? authUser.source === 'env')
              ? `Asosiy: ${ownersList.filter((o) => o.isSuperAdmin || o.source === 'env').length} · Qo‘shilgan: ${ownersList.filter((o) => !o.isSuperAdmin && o.source !== 'env').length}`
              : t.savedAutoSyncBadge}
          </p>
        </div>
      </div>

      {/* Verified Owner Bar + "Owner qo'shish" Panel + STOP ALL */}
      <div className="p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ProfileAvatar
              profile={authUser}
              fallbackLabel="A"
              authToken={authToken}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 rounded">
                  {Boolean(authUser.isSuperAdmin ?? authUser.source === 'env') ? 'ASOSIY ADMIN' : 'ADMIN'}
                </span>
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {authUser.fullName || (authUser.username ? `@${authUser.username}` : `ID ${authUser.id}`)}
                </span>
                {authUser.username && (
                  <span className="text-xs font-mono text-slate-500">@{authUser.username}</span>
                )}
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">ID: {authUser.id}</span>
              </div>
              {authUser.bio && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{authUser.bio}</p>
              )}
            </div>
          </div>

          {Boolean(authUser.isSuperAdmin ?? authUser.source === 'env') && (
            <button
              type="button"
              onClick={() => {
                if (!guardOwner()) return;
                const next = !stopAll;
                setStopAll(next);
                void authFetch('/api/studio/stop-all', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ stopAll: next }),
                }).catch(() => {});
                pushAudit(next ? t.stopAllEnable : t.stopAllDisable);
              }}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 w-full sm:w-auto ${
                stopAll
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-rose-600 hover:bg-rose-700 text-white'
              }`}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{stopAll ? t.stopAllDisable : t.stopAllEnable}</span>
            </button>
          )}
        </div>

        {/* Owner qo'shish va Tasdiqlangan OWNER lar boshqaruvi (ONLY visible to the 2 founding super-admins) */}
        {Boolean(authUser.isSuperAdmin ?? authUser.source === 'env') && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    {t.ownersTitle} · Asosiy: {ownersList.filter((o) => o.isSuperAdmin || o.source === 'env').length} · Admin: {ownersList.filter((o) => !o.isSuperAdmin && o.source !== 'env' && o.accountType === 'admin').length} · Foydalanuvchi: {ownersList.filter((o) => !o.isSuperAdmin && o.source !== 'env' && o.accountType !== 'admin').length}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t.ownersDesc}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {ownersList.map((owner) => {
                const isMainOwner = Boolean(owner.isSuperAdmin || owner.source === 'env');
                return (
                  <div
                    key={owner.id}
                    className="px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ProfileAvatar
                        profile={owner}
                        fallbackLabel="A"
                        authToken={authToken}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {owner.fullName || (owner.username ? `@${owner.username}` : `ID ${owner.id}`)}
                          </span>
                          {owner.isSelf && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.2 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded">
                              {t.selfBadge}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 tabular-nums flex-wrap">
                          <span>{owner.id}</span>
                          <span>·</span>
                          <span>
                            {isMainOwner
                              ? 'Asosiy (himoyalangan)'
                              : owner.accountType === 'admin'
                                ? 'ADMIN'
                                : 'Foydalanuvchi'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {!isMainOwner && !owner.isSelf && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPendingOwnerId(null);
                            setEditingOwner(owner);
                          }}
                          title="Tahrirlash"
                          className="inline-flex items-center justify-center p-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded border border-blue-200 dark:border-blue-900/50"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={removingOwnerId === owner.id}
                          onClick={() => void handleRemoveOwner(owner.id)}
                          title={t.removeOwnerBtn}
                          className="inline-flex items-center justify-center p-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded border border-rose-200 dark:border-rose-900/50 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleAddOwner} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={newOwnerIdInput}
                onChange={(e) => setNewOwnerIdInput(e.target.value)}
                placeholder="Telegram ID kiriting (masalan: 123456789)"
                className="flex-1 px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <button
                type="button"
                disabled={addingOwner}
                onClick={() => openAddOwnerWithType('admin')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Admin qo‘shish</span>
              </button>
              <button
                type="button"
                disabled={addingOwner}
                onClick={() => openAddOwnerWithType('user')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Foydalanuvchi qo‘shish</span>
              </button>
            </form>

            <AddOwnerPermissionModal
              open={pendingOwnerId !== null || editingOwner !== null}
              mode={editingOwner ? 'edit' : 'add'}
              telegramId={editingOwner ? editingOwner.id : pendingOwnerId}
              displayName={editingOwner?.fullName || (editingOwner?.username ? `@${editingOwner.username}` : null)}
              initialAccountType={editingOwner ? (editingOwner.accountType === 'admin' ? 'admin' : 'user') : pendingAccountType}
              initialCanViewChannels={editingOwner ? Boolean(editingOwner.permissions?.canViewChannels ?? editingOwner.canViewChannels) : false}
              initialAllowedChannelIds={editingOwner?.permissions?.allowedChannelIds ?? []}
              channels={channels.filter((c) => c.connected).map((c) => ({
                chatId: c.chatId,
                title: c.title,
                username: c.username,
              }))}
              busy={addingOwner}
              onCancel={() => {
                setPendingOwnerId(null);
                setEditingOwner(null);
              }}
              onConfirm={(perms) => void handleConfirmOwnerModal(perms)}
            />

            {ownerActionMsg && (
              <p
                className={`text-xs ${
                  ownerActionMsg.type === 'ok'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {ownerActionMsg.text}
              </p>
            )}
          </div>
        )}

        {groqReady === false && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-amber-700 dark:text-amber-300">
            {t.groqMissingPrefix} <code className="font-mono">GROQ_API_KEY</code> {t.groqMissingSuffix}
          </div>
        )}
      </div>

      {/* Main 2-Column Interactive Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Left 7 cols: AI Content Generator + Mandatory 5-Button Approval Queue */}
        <div className="xl:col-span-7 space-y-4 sm:space-y-6 min-w-0">
          <section className="p-3.5 sm:p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {t.generatorTitle}
              </h2>
              <span className="text-xs text-slate-500 shrink-0">{t.noAutoPublishNote}</span>
            </div>

            {/* Connected Telegram Channel Bar */}
            <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 shrink-0">
                  {t.connectedChannelLabel}
                </label>
                <div className="flex items-center gap-2 flex-1 min-w-0 w-full">
                  <select
                    value={selectedChannelId}
                    onChange={(e) => {
                      setSelectedChannelId(e.target.value);
                      setPublishError(null);
                    }}
                    className="flex-1 min-w-0 w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-white text-slate-950 dark:text-slate-950 border border-slate-300 dark:border-slate-500 rounded-md"
                  >
                    {channels.length === 0 ? (
                      <option value="" className="bg-white text-slate-950">
                        {t.noChannelOption}
                      </option>
                    ) : (
                      channels.map((ch) => (
                        <option key={ch.chatId} value={String(ch.chatId)} className="bg-white text-slate-950">
                          {ch.title} {ch.username ? `(@${ch.username})` : `(${ch.chatId})`}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => void refreshChannels()}
                    title={t.refreshTitle}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.refresh}</span>
                  </button>
                </div>
              </div>

              {channels.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
                    <span className="font-medium">{t.savedChannelsTitle} ({channels.length})</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">{t.savedAutoSyncBadge}</span>
                  </div>
                  <div className="space-y-1.5">
                    {channels.map((ch) => {
                      const isActive = String(ch.chatId) === selectedChannelId;
                      const stat = overview?.channelStats.find((s) => s.chatId === ch.chatId);
                      return (
                        <div
                          key={ch.chatId}
                          onClick={() => {
                            setSelectedChannelId(String(ch.chatId));
                            setPublishError(null);
                          }}
                          className={`cursor-pointer px-3 py-2 rounded-md border flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
                            isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500 text-slate-900 dark:text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="font-semibold truncate">
                                {ch.title}{' '}
                                <span className="font-mono font-normal text-[11px] text-slate-500">
                                  {ch.username ? `@${ch.username}` : ch.chatId}
                                </span>
                              </div>
                              {stat && (
                                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {stat.subscribers.toLocaleString('en-US')} {t.subscribersLabel} · {stat.postsPublished} {t.postsCountLabel}
                                </div>
                              )}
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {confirmRemoveChannelId === ch.chatId ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveChannel(ch.chatId)}
                                  className="px-2 py-1 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded"
                                >
                                  {t.confirmRemoveBtn}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveChannelId(null)}
                                  className="px-2 py-1 text-[11px] border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  {t.cancel}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveChannelId(ch.chatId)}
                                title={t.disconnectChannelBtn}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded border border-rose-200 dark:border-rose-900/50"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span className="hidden sm:inline">{t.disconnectChannelBtn}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={channelInput}
                  onChange={(e) => setChannelInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleConnectChannel();
                    }
                  }}
                  placeholder={t.channelPlaceholder}
                  className="min-w-0 flex-1 w-full px-3 py-2 sm:py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-md"
                />
                <button
                  type="button"
                  disabled={connectingChannel}
                  onClick={() => void handleConnectChannel()}
                  className="px-3.5 py-2 sm:py-1.5 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 w-full sm:w-auto"
                >
                  {connectingChannel ? t.connecting : t.connectChannel}
                </button>
              </div>

              {channels.length === 0 && !channelError && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.channelHelper}</p>
              )}
              {channelNotice && <p className="text-xs text-emerald-600 dark:text-emerald-400">{channelNotice}</p>}
              {channelError && <p className="text-xs text-rose-600 dark:text-rose-400">{channelError}</p>}
            </div>

            {/* Content Type + Post Language + Topic + AI Image Toggle + Generate */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.contentType}
                  </label>
                  <select
                    value={preset}
                    onChange={(e) => setPreset(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-white dark:bg-white text-slate-950 dark:text-slate-950 border border-slate-300 dark:border-slate-500 rounded-md"
                  >
                    {(['professional', 'motivational', 'ad', 'news', 'educational', 'fact'] as const).map((k) => (
                      <option key={k} value={k} className="bg-white text-slate-950">
                        {t.presets[k] ?? k}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.postLanguageLabel}
                  </label>
                  <select
                    value={postLang}
                    onChange={(e) => setPostLang(e.target.value as AppLang)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-white dark:bg-white text-slate-950 dark:text-slate-950 border border-slate-300 dark:border-slate-500 rounded-md"
                  >
                    {(['uz', 'ru', 'en'] as const).map((code) => (
                      <option key={code} value={code} className="bg-white text-slate-950">
                        {t.langNames[code]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.topicLabel}
                  </label>
                  <input
                    type="text"
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void handleGeneratePost();
                      }
                    }}
                    placeholder={t.topicPlaceholder}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                  />
                </div>
                <div className="sm:col-span-12 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">{t.quickTemplatesLabel}</span>
                  {t.quickTemplates.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => {
                        setTopicInput(tpl.topic);
                        setPreset(tpl.preset);
                      }}
                      className="px-2 py-1 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-700 dark:hover:text-blue-300 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded transition-colors"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
                <div className="sm:col-span-12">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t.sourceLinksLabel}
                  </label>
                  <div className="relative">
                    <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={sourceLinksInput}
                      onChange={(e) => setSourceLinksInput(e.target.value)}
                      placeholder={t.sourceLinksPlaceholder}
                      className="w-full pl-8 pr-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{t.sourceLinksHelper}</p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setWithImage((prev) => !prev)}
                  className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                    withImage
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-400 dark:border-emerald-700'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {withImage ? <ImageIcon className="w-4 h-4 shrink-0" /> : <ImageOff className="w-4 h-4 shrink-0" />}
                  <span>{withImage ? t.withImageOn : t.withImageOff}</span>
                </button>

                <button
                  type="button"
                  disabled={generating}
                  onClick={handleGeneratePost}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{generating ? t.generatingBtn : t.generateBtn}</span>
                </button>
              </div>
            </div>

            {genError && <p className="text-xs text-rose-600 dark:text-rose-400">{genError}</p>}
            {publishError && <p className="text-xs text-rose-600 dark:text-rose-400">{publishError}</p>}

            {/* Approval Queue Filter & Search Toolbar */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      ['all', t.filterAll, drafts.length],
                      ['pending_approval', t.filterPending, drafts.filter((d) => d.status === 'pending_approval').length],
                      ['published', t.filterPublished, drafts.filter((d) => d.status === 'published').length],
                      ['scheduled', t.filterScheduled, drafts.filter((d) => d.status === 'scheduled').length],
                      ['cancelled', t.filterCancelled, drafts.filter((d) => d.status === 'cancelled').length],
                    ] as const
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDraftFilter(key)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 transition-colors ${
                        draftFilter === key
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {label} <span className="font-mono opacity-75">{count}</span>
                    </button>
                  ))}
                </div>
                <div className="relative sm:w-48 shrink-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={draftSearch}
                    onChange={(e) => setDraftSearch(e.target.value)}
                    placeholder={t.searchDraftsPlaceholder}
                    className="w-full pl-8 pr-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                  />
                </div>
                {filteredDrafts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (expandedDraftIds.length > 0) {
                        setExpandedDraftIds([]);
                      } else {
                        setExpandedDraftIds(filteredDrafts.map((d) => d.id));
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    {expandedDraftIds.length > 0
                      ? lang === 'ru'
                        ? 'Свернуть все'
                        : lang === 'en'
                          ? 'Collapse all'
                          : 'Barchasini yig‘ish'
                      : lang === 'ru'
                        ? 'Развернуть все'
                        : lang === 'en'
                          ? 'Expand all'
                          : 'Hammasini ochish'}
                  </button>
                )}
              </div>
            </div>

            {/* Approval Queue List (compact collapsible cards inside scroll container) */}
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[460px] overflow-y-auto pr-1">
              {filteredDrafts.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">{t.noMatchingDrafts}</p>
              )}
              {filteredDrafts.map((post) => {
                const isExpanded =
                  expandedDraftIds.includes(post.id) ||
                  editingPostId === post.id ||
                  schedulingPostId === post.id;
                const toggleExpand = () =>
                  setExpandedDraftIds((prev) =>
                    prev.includes(post.id) ? prev.filter((id) => id !== post.id) : [...prev, post.id]
                  );
                const snippet = post.content
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/[*_`#]+/g, '')
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 90);
                return (
                <div key={post.id} className="py-2.5 space-y-3">
                  <button
                    type="button"
                    onClick={toggleExpand}
                    className="w-full text-left flex items-center justify-between gap-2.5 rounded-md p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {post.imageDataUrl && !post.imageLoading && (
                        <img
                          src={post.imageDataUrl}
                          alt={`Post #${post.id}`}
                          className="w-9 h-9 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            Post #{post.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[140px]">{post.channelTitle}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
                              post.status === 'published'
                                ? 'text-emerald-600'
                                : post.status === 'scheduled'
                                  ? 'text-blue-600'
                                  : post.status === 'cancelled'
                                    ? 'text-rose-600'
                                    : 'text-amber-600'
                            }`}
                          >
                            {post.status === 'pending_approval' && t.statusPending}
                            {post.status === 'published' && t.statusPublished}
                            {post.status === 'scheduled' && `${t.statusScheduled}: ${post.scheduledFor}`}
                            {post.status === 'cancelled' && t.statusCancelled}
                          </span>
                        </div>
                        {!isExpanded && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {snippet || post.topic || '...'}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-slate-400 shrink-0">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  {isExpanded && (
                  <div className="space-y-3 pl-1">
                    <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
                      <span>{t.presets[post.preset] ?? post.preset}</span>
                      {post.analyzedSources && post.analyzedSources.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-blue-600 dark:text-blue-400 font-medium">
                            {t.analyzedPrefix} {post.analyzedSources.join(', ')}
                          </span>
                        </>
                      )}
                      {post.status === 'published' && post.approvedBy && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-600">{post.approvedBy}</span>
                        </>
                      )}
                      {post.status === 'published' && post.telegramLink && (
                        <a
                          href={post.telegramLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                        >
                          <span>{t.viewInChannel}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                  {/* Draft AI Image Section */}
                  {post.imageLoading && (
                    <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <RefreshCw className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                      <span>{t.generatingImage}</span>
                    </div>
                  )}

                  {post.imageDataUrl && !post.imageLoading && (
                    <div className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md space-y-2">
                      <img
                        src={post.imageDataUrl}
                        alt={`Post #${post.id}`}
                        className={`w-full max-w-xs max-h-64 object-cover rounded-md border border-slate-200 dark:border-slate-700 transition-opacity ${
                          post.includeImage === false ? 'opacity-40 grayscale' : 'opacity-100'
                        }`}
                      />
                      {post.status === 'pending_approval' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDrafts((prev) =>
                                prev.map((d) =>
                                  d.id === post.id ? { ...d, includeImage: d.includeImage === false } : d
                                )
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                              post.includeImage !== false
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-400 dark:border-emerald-700'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {post.includeImage !== false ? (
                              <ImageIcon className="w-3.5 h-3.5" />
                            ) : (
                              <ImageOff className="w-3.5 h-3.5" />
                            )}
                            <span>{post.includeImage !== false ? t.imageIncludedBadge : t.imageSkippedBadge}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void generateImageForDraft(
                                post.id,
                                post.topic || post.content.slice(0, 120),
                                post.content,
                                post.preset
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{t.regenerateImageBtn}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {!post.imageDataUrl && !post.imageLoading && post.status === 'pending_approval' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void generateImageForDraft(
                            post.id,
                            post.topic || topicInput || post.content.slice(0, 120),
                            post.content,
                            post.preset
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 bg-blue-50/60 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/60 rounded transition-colors"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>{t.attachImageBtn}</span>
                      </button>
                    </div>
                  )}

                  {post.imageError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{post.imageError}</p>
                  )}

                  {editingPostId === post.id ? (
                    <div className="space-y-2">
                      <textarea
                        rows={4}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="w-full p-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(post.id)}
                          className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-md"
                        >
                          {t.save}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPostId(null)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                      {post.content}
                    </p>
                  )}

                  {schedulingPostId === post.id && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={scheduleInput}
                        onChange={(e) => setScheduleInput(e.target.value)}
                        className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        disabled={publishingPostId === post.id}
                        onClick={() => void handleConfirmSchedule(post.id)}
                        className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md whitespace-nowrap shrink-0"
                      >
                        {publishingPostId === post.id ? t.saving : t.confirmSchedule}
                      </button>
                    </div>
                  )}

                  {/* Exact 5 Approval Buttons + Copy + Delete + Race Condition Simulation */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {post.status === 'pending_approval' && (
                      <>
                        <button
                          type="button"
                          disabled={publishingPostId === post.id}
                          onClick={() => void handleApprovePost(post.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-md whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{publishingPostId === post.id ? t.publishingBtn : t.approveBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPostId(post.id);
                            setEditText(post.content);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{t.editBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelPost(post.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-rose-300 text-rose-700 dark:text-rose-300 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md whitespace-nowrap shrink-0"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{t.cancelBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSchedulingPostId(post.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>{t.scheduleBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewPost(post)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t.previewBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDualRaceTest(post.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-md whitespace-nowrap shrink-0"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{t.raceTestBtn}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyPost(post.id, post.content)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0"
                    >
                      {copiedPostId === post.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600">{t.copiedPostBtn}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t.copyPostBtn}</span>
                        </>
                      )}
                    </button>
                    {post.status !== 'pending_approval' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDraft(post.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.deleteDraftBtn}</span>
                      </button>
                    )}
                  </div>
                  </div>
                  )}
                </div>
                );
              })}
            </div>
          </section>

          {/* Photo → AI Post & Free Phonk Edit Video Studio */}
          <MediaStudioCard
            lang={lang}
            postLang={postLang}
            preset={preset}
            selectedChannelId={selectedChannelId}
            selectedChannelTitle={selectedChannel?.title}
            authFetch={authFetch}
            guardOwner={guardOwner}
            onAudit={pushAudit}
            onDraftCreated={({ topic, content, imageDataUrl }) => {
              const newPostId = Math.floor(105 + Math.random() * 800);
              const newPost: DraftPost = {
                id: newPostId,
                channelTitle: selectedChannel ? selectedChannel.title : t.defaultDraftChannel,
                preset,
                topic,
                content,
                status: 'pending_approval',
                includeImage: true,
                imageLoading: false,
                imageDataUrl,
                analyzedSources: [],
              };
              setDrafts((prev) => [newPost, ...prev]);
              setExpandedDraftIds((prev) => [newPostId, ...prev]);
              setDraftFilter('all');
              pushAudit(`Photo Post #${newPostId} (${t.statusPending})`);
            }}
          />

          {/* Voice Command Intent Parser Tester */}
          <section className="p-3.5 sm:p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Mic className="w-4 h-4 text-blue-600 shrink-0" />
                <span>{t.voiceTitle}</span>
              </h3>
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs text-slate-500">{t.voiceSubtitle}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (!guardOwner()) return;
                    setLiveVoiceOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-full transition-colors whitespace-nowrap"
                >
                  <AudioLines className="w-3.5 h-3.5" />
                  <span>{lang === 'ru' ? 'Живой голос' : lang === 'en' ? 'Live Voice' : 'Jonli ovoz'}</span>
                </button>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={voicePhrase}
                onChange={(e) => setVoicePhrase(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !voiceLoading) {
                    e.preventDefault();
                    void handleAnalyzeVoice();
                  }
                }}
                placeholder="Masalan: Bugun 22:37 ga yangi post tayyorla | +5m Suv ichish eslat | Hisobot yubor"
                className="min-w-0 flex-1 w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
              <button
                type="button"
                disabled={voiceLoading || voiceExecLoading}
                onClick={() => void handleAnalyzeVoice()}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md whitespace-nowrap shrink-0 w-full sm:w-auto disabled:opacity-60"
              >
                {voiceLoading || voiceExecLoading ? t.voiceAnalyzing : t.voiceAnalyzeBtn}
              </button>
            </div>
            {voiceResult && (
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-xs space-y-2 break-words">
                <div className="space-y-1 font-mono">
                  <div>{t.voiceIntent}: {voiceResult.intent || '-'}</div>
                  <div>{t.voiceSummary}: {voiceResult.summary || '-'}</div>
                  <div>{t.voiceTime}: {voiceResult.scheduledTime ? `${voiceResult.scheduledTime} (Toshkent)` : t.voiceTimeUnset}</div>
                  <div>
                    {t.voiceConfirm}: {voiceResult.requiresConfirmation ? t.voiceConfirmYes : t.voiceConfirmNo}
                  </div>
                </div>
                {voiceExecStatus && (
                  <div
                    className={`p-2 rounded border text-[11px] font-sans ${
                      voiceExecStatus.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    {voiceExecStatus.text}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {voiceCreatedDraftId !== null && (
                    <>
                      {voiceResult.scheduledTime && (
                        <button
                          type="button"
                          disabled={publishingPostId === voiceCreatedDraftId}
                          onClick={() => void handleConfirmSchedule(voiceCreatedDraftId)}
                          className="px-3 py-1.5 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded disabled:opacity-60"
                        >
                          ⏰ {voiceResult.scheduledTime} ga rejalashtirish
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={publishingPostId === voiceCreatedDraftId}
                        onClick={() => void handleApprovePost(voiceCreatedDraftId)}
                        className="px-3 py-1.5 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded disabled:opacity-60"
                      >
                        🚀 Hozir kanalga joylash
                      </button>
                    </>
                  )}
                  {voiceResult.intent === 'send_report' && (
                    <button
                      type="button"
                      disabled={voiceExecLoading}
                      onClick={() =>
                        void executeVoiceServerAction({
                          intent: 'send_report',
                          transcript: voicePhrase,
                        })
                      }
                      className="px-3 py-1.5 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded disabled:opacity-60"
                    >
                      📊 Hisobotni hozir yuborish
                    </button>
                  )}
                  {(voiceResult.intent === 'stop_all' || voiceResult.intent === 'resume_all') && (
                    <button
                      type="button"
                      disabled={voiceExecLoading}
                      onClick={() =>
                        void executeVoiceServerAction({
                          intent: voiceResult.intent!,
                          transcript: voicePhrase,
                        })
                      }
                      className={`px-3 py-1.5 text-[11px] font-semibold text-white rounded disabled:opacity-60 ${
                        voiceResult.intent === 'stop_all'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {voiceResult.intent === 'stop_all' ? '⏸ STOP ALL yoqish' : '▶️ Tizimni davom ettirish'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right 5 cols: Human-like AI Assistant + Daily Report + Honest Analytics + Audit Log */}
        <div className="xl:col-span-5 space-y-4 sm:space-y-6 min-w-0">
          <section className="p-3.5 sm:p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 min-w-0">
                <Bot className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">{t.assistantTitle}</span>
              </h2>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!guardOwner()) return;
                    setLiveVoiceOpen(true);
                  }}
                  title={lang === 'ru' ? 'Живой голосовой разговор' : lang === 'en' ? 'Start Live Voice Chat' : 'Jonli ovozli suhbat'}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-full transition-colors"
                >
                  <AudioLines className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {lang === 'ru' ? 'Голос' : lang === 'en' ? 'Voice' : 'Ovoz'}
                  </span>
                </button>
                <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded shrink-0">
                  {(['uz', 'ru', 'en'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onLangChange(code)}
                      className={`px-2 py-1 text-[11px] font-medium rounded uppercase ${
                        lang === code
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 07:00 Morning Greeting Quick Mood Buttons */}
            <div className="flex overflow-x-auto sm:flex-wrap gap-1.5 pb-0.5">
              {t.moods.map((mood) => (
                <button
                  key={mood}
                  type="button"
                  onClick={() => sendAssistantMessage(`${t.moodPromptPrefix}: ${mood}`)}
                  className="px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  {mood}
                </button>
              ))}
            </div>

            <div className="h-64 overflow-y-auto space-y-3 p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
              {chatHistory.map((turn, idx) => (
                <div
                  key={idx}
                  className={`text-xs leading-relaxed p-2.5 rounded-md whitespace-pre-wrap break-words ${
                    turn.role === 'user'
                      ? 'bg-blue-600 text-white ml-4 sm:ml-8'
                      : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 mr-4 sm:mr-8'
                  }`}
                >
                  {turn.content}
                </div>
              ))}
              {chatLoading && <p className="text-xs text-slate-400">...</p>}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') sendAssistantMessage();
                }}
                placeholder={t.assistantPlaceholder}
                className="min-w-0 flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
              />
              <button
                type="button"
                disabled={chatLoading}
                onClick={() => sendAssistantMessage()}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-md whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{I18N[lang].chat.send}</span>
              </button>
            </div>
          </section>

          {/* Daily 07:00 Morning Greeting + Channel Stats Chart */}
          <section className="p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                {t.dailyCardTitle}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t.dailyCardDesc}
              </p>
            </div>

            {renderGrowthChart(activeChannelStat?.history ?? [])}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="bot-report-lang"
                  className="text-[11px] font-medium text-slate-600 dark:text-slate-400 shrink-0"
                >
                  {t.reportLanguageLabel}
                </label>
                <select
                  id="bot-report-lang"
                  value={botLang}
                  onChange={async (e) => {
                    const next = e.target.value as AppLang;
                    setBotLang(next);
                    try {
                      await authFetch('/api/studio/bot-settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ botLanguage: next }),
                      });
                      pushAudit(`${t.reportLanguageLabel} ${t.langNames[next]}`);
                    } catch {
                      // Non-fatal
                    }
                  }}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-white text-slate-950 dark:text-slate-950 border border-slate-300 dark:border-slate-500 rounded-md"
                >
                  {(['uz', 'ru', 'en'] as const).map((code) => (
                    <option key={code} value={code} className="bg-white text-slate-950">
                      {t.langNames[code]}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={sendingDailyReport}
                onClick={async () => {
                  if (!guardOwner()) return;
                  setSendingDailyReport(true);
                  setDailyReportStatus(null);
                  setDailySkippedOwners([]);
                  try {
                    const res = await authFetch('/api/studio/send-daily-report', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ approvedByRole: actor, language: botLang }),
                    });
                    const data = await parseApiJson<{
                      ownersNotified?: number;
                      channelsReported?: number;
                      skippedOwnerIds?: number[];
                      language?: AppLang;
                    }>(res);
                    if (!res.ok) throw new Error(data.error || 'Error');
                    const skipped = Array.isArray(data.skippedOwnerIds) ? data.skippedOwnerIds : [];
                    setDailySkippedOwners(skipped);
                    const msg = `✓ ${data.ownersNotified ?? 0} ADMIN · ${data.channelsReported ?? 0} ch (${(data.language ?? botLang).toUpperCase()})`;
                    setDailyReportStatus(msg);
                    pushAudit(msg);
                  } catch (err) {
                    setDailyReportStatus(err instanceof Error ? err.message : 'Error');
                  } finally {
                    setSendingDailyReport(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md whitespace-nowrap shrink-0 w-full sm:w-auto"
              >
                {sendingDailyReport ? t.dailyCardSending : t.dailyCardBtn}
              </button>
            </div>

            {dailyReportStatus && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">{dailyReportStatus}</p>
            )}
            {dailySkippedOwners.length > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded px-2.5 py-1.5">
                {t.skippedOwnersNote(dailySkippedOwners)}
              </p>
            )}
          </section>

          {/* Honest Telegram Bot API Analytics Note */}
          <section className="p-3.5 sm:p-4 border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 rounded-lg space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t.analyticsTitle}</span>
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
              {t.analyticsDesc}
            </p>
          </section>

          {/* Audit Log */}
          <section className="p-3.5 sm:p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t.auditTitle}</h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 dark:text-slate-200 block">{log.action}</span>
                    <span className="text-[11px] text-slate-500">
                      {log.actor} · <span className="font-mono tabular-nums">{log.time}</span>
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      log.status === 'success' ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {log.status === 'success' ? t.auditOk : t.auditDenied}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Preview Modal */}
      {previewPost && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.previewTitle(previewPost.id)}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewPost(null)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {t.close}
              </button>
            </div>
            {previewPost.imageDataUrl && previewPost.includeImage !== false && (
              <img
                src={previewPost.imageDataUrl}
                alt={`Post #${previewPost.id}`}
                className="w-full max-h-72 object-cover rounded-md border border-slate-200 dark:border-slate-700"
              />
            )}
            <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-sm whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
              {previewPost.content}
            </div>
          </div>
        </div>
      )}

      <LiveVoiceModal
        open={liveVoiceOpen}
        onClose={() => setLiveVoiceOpen(false)}
        lang={lang}
        onLangChange={onLangChange}
        authFetch={authFetch}
        history={chatHistory}
        onTurnComplete={(userText, assistantText) => {
          setChatHistory((prev) => [
            ...prev,
            { role: 'user', content: userText },
            { role: 'assistant', content: assistantText },
          ]);
          pushAudit('Live Voice turn');
        }}
        onClearChat={() => {
          setChatHistory([{ role: 'assistant', content: t.initialAssistantGreeting }]);
        }}
      />
    </div>
  );
};
