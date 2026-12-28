import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ExternalLink,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Send,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { AppLang } from '../i18n';
import { ACCENT_THEME_MAP, type SiteAccent } from '../lib/siteConfig';

interface ChannelHistoryPoint {
  date: string;
  subscribers: number;
  postsPublished: number;
}

interface ChannelStatItem {
  chatId: number;
  title: string;
  username: string | null;
  subscribers: number;
  delta: number;
  postsPublished: number;
  history: ChannelHistoryPoint[];
}

interface OverviewPayload {
  activeChannelsCount: number;
  totalSubscribers: number;
  totalBotPosts: number;
  adminCount: number;
  stopAll: boolean;
  botLanguage: string;
  lastDailyMorningReportDate: string | null;
  channelStats: ChannelStatItem[];
  canViewChannels?: boolean;
}

interface ChannelsHomeViewProps {
  lang: AppLang;
  authToken: string;
  accent: SiteAccent;
  onAuthExpired: () => void;
  onOpenStudio: () => void;
  onOpenChat: () => void;
}

const LABELS: Record<
  AppLang,
  {
    heading: string;
    subtitle: string;
    refresh: string;
    totalChannels: string;
    totalSubs: string;
    totalPosts: string;
    morningReport: string;
    notSent: string;
    channelsList: string;
    subscribers: string;
    posts: string;
    dailyChange: string;
    openTelegram: string;
    goStudio: string;
    goChat: string;
    emptyTitle: string;
    emptyDesc: string;
    restrictedTitle: string;
    restrictedDesc: string;
    botActive: string;
    botPaused: string;
    errorLoad: string;
  }
> = {
  uz: {
    heading: 'Ulangan kanallar',
    subtitle: 'Faqat Telegram kanallaringiz holati, obunachilar o‘sishi va nashr qilingan postlar statistikasi.',
    refresh: 'Yangilash',
    totalChannels: 'Ulangan kanallar',
    totalSubs: 'Jami obunachilar',
    totalPosts: 'Bot postlari',
    morningReport: 'Oxirgi 07:00 hisobot',
    notSent: 'Hali yuborilmagan',
    channelsList: 'Kanallar ro‘yxati',
    subscribers: 'Obunachi',
    posts: 'Postlar',
    dailyChange: 'O‘zgarish',
    openTelegram: 'Telegramda ochish',
    goStudio: 'Post / Video joylash',
    goChat: 'AI Yordamchi',
    emptyTitle: 'Hozircha ulangan kanal topilmadi',
    emptyDesc: 'Boshqaruv (Studio) bo‘limiga o‘tib, Telegram kanalingizni botga ulang.',
    restrictedTitle: 'Kanallar siz uchun yopilgan',
    restrictedDesc: 'Sizga hozircha kanal ko‘rish ruxsati berilmagan. Ruxsat olish uchun asosiy administratorga murojaat qiling.',
    botActive: 'Bot faol',
    botPaused: 'Bot to‘xtatilgan',
    errorLoad: 'Kanal ma’lumotlarini yuklab bo‘lmadi.',
  },
  ru: {
    heading: 'Подключённые каналы',
    subtitle: 'Только статистика ваших Telegram-каналов: подписчики, рост и опубликованные посты.',
    refresh: 'Обновить',
    totalChannels: 'Подключено каналов',
    totalSubs: 'Всего подписчиков',
    totalPosts: 'Постов от бота',
    morningReport: 'Последний отчёт 07:00',
    notSent: 'Ещё не отправлен',
    channelsList: 'Список каналов',
    subscribers: 'Подписчики',
    posts: 'Посты',
    dailyChange: 'Изменение',
    openTelegram: 'Открыть в Telegram',
    goStudio: 'Создать пост / видео',
    goChat: 'AI Помощник',
    emptyTitle: 'Подключённые каналы пока не найдены',
    emptyDesc: 'Перейдите в раздел «Студия», чтобы подключить ваш Telegram-канал.',
    restrictedTitle: 'Каналы скрыты для вашего аккаунта',
    restrictedDesc: 'У вас пока нет доступа к просмотру каналов. Обратитесь к главному администратору.',
    botActive: 'Бот активен',
    botPaused: 'Бот на паузе',
    errorLoad: 'Не удалось загрузить данные каналов.',
  },
  en: {
    heading: 'Connected channels',
    subtitle: 'Live overview of your Telegram channels, subscriber growth, and published posts only.',
    refresh: 'Refresh',
    totalChannels: 'Connected channels',
    totalSubs: 'Total subscribers',
    totalPosts: 'Bot posts',
    morningReport: 'Last 07:00 report',
    notSent: 'Not sent yet',
    channelsList: 'Channel list',
    subscribers: 'Subscribers',
    posts: 'Posts',
    dailyChange: 'Change',
    openTelegram: 'Open in Telegram',
    goStudio: 'Publish post / video',
    goChat: 'AI Assistant',
    emptyTitle: 'No connected channels yet',
    emptyDesc: 'Go to Studio to connect your Telegram channel to the bot.',
    restrictedTitle: 'Channels are hidden for your account',
    restrictedDesc: 'You do not currently have permission to view connected channels. Contact the main administrator.',
    botActive: 'Bot active',
    botPaused: 'Bot paused',
    errorLoad: 'Could not load channel data.',
  },
};

export const ChannelsHomeView: React.FC<ChannelsHomeViewProps> = ({
  lang,
  authToken,
  accent,
  onAuthExpired,
  onOpenStudio,
  onOpenChat,
}) => {
  const L = LABELS[lang];
  const theme = ACCENT_THEME_MAP[accent] ?? ACCENT_THEME_MAP.blue;
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/studio/overview', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        const json = (await res.json()) as OverviewPayload & { error?: string };
        if (!res.ok) throw new Error(json.error || L.errorLoad);
        setData(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : L.errorLoad);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authToken, onAuthExpired, L.errorLoad]
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  return (
    <div className="nexus-fade-up space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className={theme.primaryText}>NEXUS</span>
            <span aria-hidden="true">·</span>
            <span>
              {data ? (data.stopAll ? L.botPaused : L.botActive) : '...'}
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {L.heading}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-xl">
            {L.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadOverview(true)}
            className="nexus-btn-press inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{L.refresh}</span>
          </button>
          <button
            type="button"
            onClick={onOpenStudio}
            className={`nexus-sweep-btn nexus-btn-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg shadow-sm ${theme.primaryBg} ${theme.primaryHover}`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{L.goStudio}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Top 4 Real Channel Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: L.totalChannels, value: data?.activeChannelsCount, icon: Megaphone },
          { label: L.totalSubs, value: data?.totalSubscribers, icon: Users },
          { label: L.totalPosts, value: data?.totalBotPosts, icon: Send },
          {
            label: L.morningReport,
            text: data ? (data.lastDailyMorningReportDate || L.notSent) : undefined,
            icon: TrendingUp,
          },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <div
              key={metric.label}
              className="nexus-card-lift p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 md:bg-white/95 md:dark:bg-slate-900/95 md:backdrop-blur-md border border-slate-200 dark:border-slate-800 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  {metric.label}
                </p>
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${theme.softBg} ${theme.primaryText}`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
              </div>
              {loading || !data ? (
                <div className="nexus-skeleton h-8 w-20 rounded" />
              ) : (
                <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                  {metric.text ?? (metric.value ?? 0).toLocaleString()}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Connected Channels Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {L.channelsList} {data ? `(${data.channelStats.length})` : ''}
          </h2>
          <button
            type="button"
            onClick={onOpenChat}
            className={`nexus-btn-press inline-flex items-center gap-1 text-xs font-semibold hover:underline ${theme.primaryText}`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{L.goChat}</span>
          </button>
        </div>

        {loading ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div className="nexus-skeleton h-5 w-2/3 rounded" />
                <div className="nexus-skeleton h-4 w-1/3 rounded" />
                <div className="nexus-skeleton h-16 w-full rounded-lg" />
              </div>
            ))}
          </div>
        ) : !data || data.channelStats.length === 0 ? (
          <div className="p-8 sm:p-10 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className={`w-12 h-12 mx-auto rounded-2xl flex items-center justify-center ${theme.softBg} ${theme.primaryText}`}>
              <Megaphone className="w-6 h-6" />
            </div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {data && data.canViewChannels === false ? L.restrictedTitle : L.emptyTitle}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {data && data.canViewChannels === false ? L.restrictedDesc : L.emptyDesc}
            </p>
            <button
              type="button"
              onClick={data && data.canViewChannels === false ? onOpenChat : onOpenStudio}
              className={`nexus-btn-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg ${theme.primaryBg} ${theme.primaryHover}`}
            >
              <span>{data && data.canViewChannels === false ? L.goChat : L.goStudio}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.channelStats.map((ch) => {
              const hist = ch.history ?? [];
              const maxSubs = Math.max(1, ...hist.map((h) => h.subscribers), ch.subscribers);
              const safeUsername = ch.username?.replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '') || '';
              const tgHref = safeUsername ? `https://t.me/${safeUsername}` : null;
              return (
                <div
                  key={ch.chatId}
                  className="nexus-card-lift flex flex-col justify-between p-5 rounded-2xl bg-white dark:bg-slate-900 md:bg-white/95 md:dark:bg-slate-900/95 md:backdrop-blur-md border border-slate-200 dark:border-slate-800 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                        {ch.title}
                      </h3>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {safeUsername ? `@${safeUsername}` : `ID ${ch.chatId}`}
                      </p>
                    </div>
                    {tgHref && (
                      <a
                        href={tgHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={L.openTelegram}
                        className="nexus-btn-press w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  {/* Mini Channel Growth Bar Chart */}
                  <div className="h-14 flex items-end gap-1 pt-2 px-1 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800/80 overflow-hidden">
                    {(hist.length > 0 ? hist.slice(-14) : [{ date: 'today', subscribers: ch.subscribers, postsPublished: ch.postsPublished }]).map(
                      (pt, idx) => {
                        const pct = Math.max(12, Math.round((pt.subscribers / maxSubs) * 100));
                        return (
                          <div
                            key={`${pt.date}-${idx}`}
                            title={`${pt.date}: ${pt.subscribers}`}
                            className="flex-1 rounded-t-sm transition-all duration-300"
                            style={{
                              height: `${pct}%`,
                              backgroundColor: theme.swatch,
                              opacity: 0.3 + (idx / Math.max(1, hist.length)) * 0.7,
                            }}
                          />
                        );
                      }
                    )}
                  </div>

                  {/* Key Channel Metrics */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{L.subscribers}</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {ch.subscribers.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{L.posts}</p>
                      <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {ch.postsPublished.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{L.dailyChange}</p>
                      <p
                        className={`font-mono font-bold tabular-nums mt-0.5 inline-flex items-center gap-0.5 ${
                          ch.delta > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ch.delta < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {ch.delta > 0 ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : ch.delta < 0 ? (
                          <TrendingDown className="w-3 h-3" />
                        ) : null}
                        <span>{ch.delta > 0 ? `+${ch.delta}` : ch.delta}</span>
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
