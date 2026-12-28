import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bot,
  BookOpen,
  Code2,
  Film,
  Layers,
  MessageSquare,
  Mic,
  PenTool,
  Phone,
  Settings2,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Zap,
} from 'lucide-react';
import heroVisualImg from '../assets/images/nexus_hero_visual_1798477081418.jpg';
import aiShowcaseImg from '../assets/images/nexus_ai_showcase_1798477081817.jpg';
import {
  ACCENT_THEME_MAP,
  formatPhoneHref,
  type SiteConfig,
  type SiteStats,
} from '../lib/siteConfig';
import type { AuthOwnerProfile } from './LockScreen';

export type ShowcaseNavTarget = 'home' | 'chat' | 'console' | 'admin' | 'codebase' | 'architecture';

interface HomeShowcaseViewProps {
  siteConfig: SiteConfig;
  authUser: AuthOwnerProfile;
  stats: SiteStats | null;
  statsLoading: boolean;
  onNavigate: (tab: ShowcaseNavTarget) => void;
}

const TOPIC_ICONS = [
  Sparkles,
  Zap,
  PenTool,
  MessageSquare,
  Code2,
  BarChart3,
  BookOpen,
  Layers,
];

export const HomeShowcaseView: React.FC<HomeShowcaseViewProps> = ({
  siteConfig,
  authUser,
  stats,
  statsLoading,
  onNavigate,
}) => {
  const accent = ACCENT_THEME_MAP[siteConfig.design.accent] ?? ACCENT_THEME_MAP.blue;
  const cursorEnabled = siteConfig.design.cursorEffectEnabled && siteConfig.design.animationsEnabled;
  const [selectedTopicId, setSelectedTopicId] = useState<string>(
    siteConfig.aiTopics[0]?.id ?? 'what-is-ai'
  );
  const [heroBroken, setHeroBroken] = useState(false);
  const [aiImageBroken, setAiImageBroken] = useState(false);
  const [heroPointer, setHeroPointer] = useState<{ x: number; y: number } | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState<string | null>(null);

  const activeTopic = useMemo(() => {
    return (
      siteConfig.aiTopics.find((t) => t.id === selectedTopicId) ??
      siteConfig.aiTopics[0]
    );
  }, [siteConfig.aiTopics, selectedTopicId]);

  const activeTopicIndex = Math.max(
    0,
    siteConfig.aiTopics.findIndex((t) => t.id === activeTopic?.id)
  );
  const ActiveTopicIcon = TOPIC_ICONS[activeTopicIndex % TOPIC_ICONS.length];

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cursorEnabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHeroPointer({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    });
  };

  const scrollToAiGuide = () => {
    const el = document.getElementById('nexus-ai-guide');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyPrompt = (promptText: string) => {
    const cleaned = promptText.replace(/^[«"]+|[»"]+$/g, '');
    try {
      void navigator.clipboard?.writeText(cleaned);
    } catch {
      // Ignore clipboard failure
    }
    setCopiedPrompt(promptText);
    window.setTimeout(() => setCopiedPrompt((curr) => (curr === promptText ? null : curr)), 1800);
  };

  const phoneNumber = siteConfig.login.phoneNumber || '+998 91 070 73 38';

  return (
    <div className="space-y-10 sm:space-y-14 pb-4">
      {/* 1. Hero Section */}
      <section
        className="nexus-fade-up grid lg:grid-cols-12 gap-6 lg:gap-8 items-stretch"
        onMouseMove={handleHeroMouseMove}
        onMouseLeave={() => setHeroPointer(null)}
      >
        <div className="lg:col-span-7 flex flex-col justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 lg:p-10 relative overflow-hidden">
          {cursorEnabled && heroPointer && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-60 dark:opacity-50 transition-opacity duration-200"
              style={{
                background: `radial-gradient(420px circle at ${heroPointer.x}% ${heroPointer.y}%, ${accent.glow}, transparent 68%)`,
              }}
            />
          )}

          <div className="relative z-10 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className={accent.primaryText}>NEXUS AI MANAGER</span>
              <span aria-hidden="true">·</span>
              <span>{authUser.fullName || `ID ${authUser.id}`}</span>
              <span aria-hidden="true">·</span>
              <span>Himoyalangan sessiya</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-slate-900 dark:text-white text-balance">
              {siteConfig.home.heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              {siteConfig.home.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className={`nexus-btn-press inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white rounded-xl shadow-sm transition-colors ${accent.primaryBg} ${accent.primaryHover}`}
              >
                <span>{siteConfig.home.heroCtaLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={scrollToAiGuide}
                className="nexus-btn-press inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                <span>{siteConfig.home.heroSecondaryLabel}</span>
              </button>
            </div>
          </div>

          {/* Live Server Stats Row */}
          <div className="relative z-10 grid grid-cols-3 gap-4 pt-8 mt-8 border-t border-slate-200/80 dark:border-slate-800">
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Ulangan kanallar</p>
              {statsLoading || !stats ? (
                <div className="nexus-skeleton h-7 w-14 rounded mt-1" />
              ) : (
                <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {stats.channelsCount}
                </p>
              )}
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Nashr qilingan post</p>
              {statsLoading || !stats ? (
                <div className="nexus-skeleton h-7 w-16 rounded mt-1" />
              ) : (
                <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {stats.totalPublishedPosts}
                </p>
              )}
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Faol adminlar</p>
              {statsLoading || !stats ? (
                <div className="nexus-skeleton h-7 w-12 rounded mt-1" />
              ) : (
                <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {stats.ownersCount}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Hero Visual + Live Orbital AI Animation */}
        <div className="lg:col-span-5 relative min-h-[280px] sm:min-h-[340px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-blue-950 group">
          {!heroBroken && (
            <img
              src={heroVisualImg}
              alt="NEXUS AI boshqaruv muhiti"
              referrerPolicy="no-referrer"
              onError={() => setHeroBroken(true)}
              className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.03]"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-slate-950/15"
          />

          {/* Subtle live orbital AI ring */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-56 h-56 flex items-center justify-center"
          >
            <div className="nexus-orbit absolute inset-0 rounded-full border border-white/20">
              <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]" />
            </div>
            <div className="nexus-orbit-reverse absolute inset-7 rounded-full border border-blue-400/35">
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-blue-300" />
            </div>
            <div className="nexus-float w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-md border border-white/25 flex items-center justify-center text-white shadow-xl">
              <Bot className="w-8 h-8" strokeWidth={1.75} />
            </div>
          </div>

          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-white flex items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs text-white/75">Jonli tizim imkoniyatlari</p>
              <p className="font-display text-base sm:text-lg font-bold leading-snug">
                Ovoz, rasm va 9:16 video studiyasi
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('console')}
              className="nexus-btn-press shrink-0 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white transition-colors whitespace-nowrap"
            >
              Studiyaga o‘tish
            </button>
          </div>
        </div>
      </section>

      {/* 2. Quick Actions Strip */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white tracking-tight">
          Tezkor amallar
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            {
              title: 'AI Suhbat & Ovoz',
              desc: 'Savol bering yoki ovozli boshqaring',
              icon: MessageSquare,
              target: 'chat' as ShowcaseNavTarget,
            },
            {
              title: 'Kontent & Video',
              desc: 'Rasm, post va 9:16 video tayyorlash',
              icon: Film,
              target: 'console' as ShowcaseNavTarget,
            },
            {
              title: 'Admin CMS Panel',
              desc: 'Login rasmi, matnlar va statistika',
              icon: Settings2,
              target: 'admin' as ShowcaseNavTarget,
            },
            {
              title: 'Arxitektura & Kod',
              desc: 'Loyiha fayllari va .zip yuklab olish',
              icon: TerminalSquare,
              target: 'codebase' as ShowcaseNavTarget,
            },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.target}
                type="button"
                onClick={() => onNavigate(action.target)}
                className="nexus-card-lift nexus-btn-press text-left p-4 sm:p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 group"
              >
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${accent.softBg} ${accent.primaryText}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                  <span className="truncate">{action.title}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {action.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Interactive Detailed AI Guide */}
      <section
        id="nexus-ai-guide"
        className="scroll-mt-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 space-y-6"
      >
        <div className="max-w-2xl space-y-2">
          <p className={`text-xs font-semibold tracking-wide ${accent.primaryText}`}>
            Interaktiv qo‘llanma
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            {siteConfig.home.aboutHeading}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {siteConfig.home.aboutSubheading}
          </p>
        </div>

        {/* Topic Selector Bar */}
        <div className="flex flex-wrap gap-2 pb-1 border-b border-slate-200 dark:border-slate-800">
          {siteConfig.aiTopics.map((topic, idx) => {
            const isActive = topic.id === activeTopic?.id;
            const Icon = TOPIC_ICONS[idx % TOPIC_ICONS.length];
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => setSelectedTopicId(topic.id)}
                className={`nexus-btn-press inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors ${
                  isActive
                    ? `border-current ${accent.primaryText} ${accent.softBg}`
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{topic.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Active Topic Showcase */}
        {activeTopic && (
          <div
            key={activeTopic.id}
            className="nexus-fade-up grid lg:grid-cols-12 gap-6 items-stretch"
          >
            <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${accent.softBg} ${accent.primaryText}`}>
                    <ActiveTopicIcon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                    {activeTopic.title}
                  </h3>
                </div>
                <p className="text-sm sm:text-base font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                  {activeTopic.summary}
                </p>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {activeTopic.details}
                </p>
              </div>

              <div className="space-y-2.5 pt-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Amaliy misollar (nusxalash uchun bosing):
                </p>
                <div className="space-y-2">
                  {activeTopic.examples.map((example, idx) => (
                    <button
                      key={`${activeTopic.id}-ex-${idx}`}
                      type="button"
                      onClick={() => handleCopyPrompt(example)}
                      className="nexus-btn-press w-full text-left flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                    >
                      <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-snug">
                        {example}
                      </span>
                      <span className={`text-[11px] font-semibold shrink-0 ${copiedPrompt === example ? 'text-emerald-600 dark:text-emerald-400' : accent.primaryText}`}>
                        {copiedPrompt === example ? 'Nusxalandi' : 'Nusxalash'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[240px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-950">
              {!aiImageBroken && (
                <img
                  src={aiShowcaseImg}
                  alt="Sun’iy intellekt vizual modeli"
                  referrerPolicy="no-referrer"
                  onError={() => setAiImageBroken(true)}
                  className="w-full h-full object-cover object-center"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/10 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs text-white/75 tabular-nums">
                    {String(activeTopicIndex + 1).padStart(2, '0')} / {String(siteConfig.aiTopics.length).padStart(2, '0')}
                  </p>
                  <p className="text-sm font-bold">{activeTopic.shortLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('chat')}
                  className="nexus-btn-press px-3.5 py-2 text-xs font-semibold rounded-lg bg-white text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  AI da sinash
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Platform Capabilities Bento Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Platforma imkoniyatlari
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Har bir modul to‘g‘ridan-to‘g‘ri ishlaydigan vositaga ulangan.
            </p>
          </div>
        </div>

        <div className="grid md:grid-cols-12 gap-4">
          {[
            {
              span: 'md:col-span-7',
              icon: Film,
              title: 'Telegram Post, Rasm va 9:16 Video Studiyasi',
              desc: 'Rasmlardan yoki qisqa videolardan 8 xil silliq effekt, trend musiqa va haqiqiy H.264 MP4 formatida Telegram uchun tayyor videolar yarating. Rasmiy CapCut shablon havolalari bilan birga ishlaydi.',
              cta: 'Studiyani ochish',
              target: 'console' as ShowcaseNavTarget,
            },
            {
              span: 'md:col-span-5',
              icon: Mic,
              title: 'Jonli O‘zbek AI Ovoz',
              desc: 'Tabiiy Madina va Sardor ovozlari bilan yozmasdan suhbatlashing va ovozli buyruqlar yuboring.',
              cta: 'AI suhbatga o‘tish',
              target: 'chat' as ShowcaseNavTarget,
            },
            {
              span: 'md:col-span-4',
              icon: BarChart3,
              title: 'Avtomatik Hisobot va Grafik',
              desc: 'Har kuni soat 07:00 da obunachilar statistikasi va PNG grafik Telegramga yuboriladi.',
              cta: 'Statistikani ko‘rish',
              target: 'admin' as ShowcaseNavTarget,
            },
            {
              span: 'md:col-span-4',
              icon: ShieldCheck,
              title: 'Yopiq Xavfsizlik va 30 kunlik Sessiya',
              desc: 'Har bir kirish serverda tasdiqlanadi. Chiqish tugmasi bosilmaguncha qaytadan login so‘ralmaydi.',
              cta: 'Adminlarni boshqarish',
              target: 'admin' as ShowcaseNavTarget,
            },
            {
              span: 'md:col-span-4',
              icon: Layers,
              title: 'Tizim Arxitekturasi va Kod',
              desc: 'Python, React va Express backend tuzilmasini ko‘ring hamda loyihani .zip qilib yuklab oling.',
              cta: 'Arxitekturani ochish',
              target: 'architecture' as ShowcaseNavTarget,
            },
          ].map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.title}
                className={`${cap.span} nexus-card-lift flex flex-col justify-between p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800`}
              >
                <div className="space-y-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${accent.softBg} ${accent.primaryText}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white leading-snug">
                    {cap.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {cap.desc}
                  </p>
                </div>
                <div className="pt-5">
                  <button
                    type="button"
                    onClick={() => onNavigate(cap.target)}
                    className={`nexus-btn-press inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${accent.primaryText}`}
                  >
                    <span>{cap.cta}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Advantages */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Platforma afzalliklari
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {siteConfig.home.advantages.map((adv, idx) => (
            <div
              key={`${idx}-${adv.title}`}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
            >
              <span className={`font-mono text-xs font-bold tabular-nums ${accent.primaryText}`}>
                0{idx + 1}
              </span>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {adv.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {adv.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Modern Footer */}
      <footer className="pt-8 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-5 text-xs text-slate-500 dark:text-slate-400">
        <div className="space-y-1">
          <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
            NEXUS AI MANAGER
          </p>
          <p>
            © {new Date().getFullYear()} Barcha huquqlar himoyalangan · Telegram AI ekotizimi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            AI Suhbat
          </button>
          <button
            type="button"
            onClick={() => onNavigate('console')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            Studio
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            Admin Panel
          </button>
          <a
            href={formatPhoneHref(phoneNumber)}
            className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 hover:underline"
          >
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span>{phoneNumber}</span>
          </a>
        </div>
      </footer>
    </div>
  );
};
