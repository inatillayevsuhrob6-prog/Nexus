import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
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
import heroVisualImg from '../assets/images/nexus_hero_prism_1798479381383.jpg';
import aiShowcaseImg from '../assets/images/nexus_ai_core_1798479381391.jpg';
import type { AppLang } from '../i18n';
import { SHOWCASE_I18N } from '../lib/showcaseI18n';
import {
  ACCENT_THEME_MAP,
  formatPhoneHref,
  type SiteConfig,
  type SiteStats,
} from '../lib/siteConfig';
import type { AuthOwnerProfile } from './LockScreen';

export type ShowcaseNavTarget = 'home' | 'chat' | 'console' | 'admin' | 'codebase' | 'architecture';

interface HomeShowcaseViewProps {
  lang: AppLang;
  siteConfig: SiteConfig;
  authUser?: AuthOwnerProfile | null;
  stats?: SiteStats | null;
  statsLoading?: boolean;
  isPublic?: boolean;
  onNavigate?: (tab: ShowcaseNavTarget) => void;
  onRequestLogin?: () => void;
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

const ACTION_ICONS = [MessageSquare, Film, Settings2, TerminalSquare];
const CAP_ICONS = [Film, Mic, BarChart3, ShieldCheck, Layers];

export const HomeShowcaseView: React.FC<HomeShowcaseViewProps> = ({
  lang,
  siteConfig,
  authUser = null,
  stats = null,
  statsLoading = false,
  isPublic = false,
  onNavigate,
  onRequestLogin,
}) => {
  const accent = ACCENT_THEME_MAP[siteConfig.design.accent] ?? ACCENT_THEME_MAP.blue;
  const animEnabled = siteConfig.design.animationsEnabled;
  const cursorEnabled = siteConfig.design.cursorEffectEnabled && animEnabled;
  const copy = SHOWCASE_I18N[lang];

  // Use admin-edited Uzbek copy when lang === 'uz', otherwise switch ENTIRE page cleanly to RU / EN!
  const heroTitle = lang === 'uz' ? siteConfig.home.heroTitle : copy.hero.title;
  const heroSubtitle = lang === 'uz' ? siteConfig.home.heroSubtitle : copy.hero.subtitle;
  const heroCta = isPublic
    ? copy.hero.primaryCtaPublic
    : lang === 'uz'
      ? siteConfig.home.heroCtaLabel
      : copy.hero.primaryCtaAuth;
  const heroSecondary = lang === 'uz' ? siteConfig.home.heroSecondaryLabel : copy.hero.secondaryCta;
  const aboutHeading = lang === 'uz' ? siteConfig.home.aboutHeading : copy.aiGuide.heading;
  const aboutSubheading = lang === 'uz' ? siteConfig.home.aboutSubheading : copy.aiGuide.subheading;
  const activeTopics = lang === 'uz' ? siteConfig.aiTopics : copy.aiGuide.topics;
  const advantagesList = lang === 'uz' ? siteConfig.home.advantages : copy.advantages.items;

  const [selectedTopicId, setSelectedTopicId] = useState<string>(activeTopics[0]?.id ?? 'what-is-ai');
  const [heroBroken, setHeroBroken] = useState(false);
  const [aiImageBroken, setAiImageBroken] = useState(false);
  const [heroPointer, setHeroPointer] = useState<{ x: number; y: number } | null>(null);
  const [visualTilt, setVisualTilt] = useState<{ rx: number; ry: number; px: number; py: number }>({
    rx: 0,
    ry: 0,
    px: 0,
    py: 0,
  });
  const [copiedPrompt, setCopiedPrompt] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Scroll-reveal observer for smooth staggered section entrances
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll('.nexus-reveal'));
    if (!animEnabled || typeof IntersectionObserver === 'undefined') {
      nodes.forEach((n) => n.classList.add('nexus-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('nexus-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 }
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [animEnabled, lang]);

  const activeTopic = useMemo(() => {
    return activeTopics.find((t) => t.id === selectedTopicId) ?? activeTopics[0];
  }, [activeTopics, selectedTopicId]);

  const activeTopicIndex = Math.max(
    0,
    activeTopics.findIndex((t) => t.id === activeTopic?.id)
  );
  const ActiveTopicIcon = TOPIC_ICONS[activeTopicIndex % TOPIC_ICONS.length];

  const handleAction = (tab: ShowcaseNavTarget) => {
    if (isPublic) {
      onRequestLogin?.();
      return;
    }
    onNavigate?.(tab);
  };

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cursorEnabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHeroPointer({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    });
  };

  const handleVisualTilt = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cursorEnabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setVisualTilt({
      rx: -ny * 10,
      ry: nx * 10,
      px: nx * 18,
      py: ny * 18,
    });
  };

  const scrollToAiGuide = () => {
    const el = document.getElementById('nexus-ai-guide');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyPrompt = (promptText: string) => {
    const cleaned = promptText.replace(/^[«"“]+|[»"”]+$/g, '');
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
    <div ref={containerRef} className="relative z-10 space-y-10 sm:space-y-14 pb-6">
      {/* 1. Hero Section */}
      <section
        className="nexus-fade-up grid lg:grid-cols-12 gap-6 lg:gap-8 items-stretch"
        onMouseMove={handleHeroMouseMove}
        onMouseLeave={() => setHeroPointer(null)}
      >
        <div className="lg:col-span-7 flex flex-col justify-between bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 rounded-2xl p-6 sm:p-8 lg:p-10 relative overflow-hidden shadow-sm">
          {/* Drifting aurora wash */}
          <div
            aria-hidden="true"
            className="nexus-aurora pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-[0.16] dark:opacity-[0.22]"
            style={{ backgroundColor: accent.swatch }}
          />

          {cursorEnabled && heroPointer && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-75 transition-opacity duration-200"
              style={{
                background: `radial-gradient(440px circle at ${heroPointer.x}% ${heroPointer.y}%, ${accent.glow}, transparent 68%)`,
              }}
            />
          )}

          <div className="relative z-10 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className={accent.primaryText}>NEXUS AI MANAGER</span>
              <span aria-hidden="true">·</span>
              {isPublic ? (
                <>
                  <span>{copy.hero.eyebrowLeft}</span>
                  <span aria-hidden="true">·</span>
                  <span>{copy.hero.eyebrowRight}</span>
                </>
              ) : (
                <>
                  <span>{authUser?.fullName || `ID ${authUser?.id ?? ''}`}</span>
                  <span aria-hidden="true">·</span>
                  <span>{copy.hero.securedSession}</span>
                </>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] text-slate-900 dark:text-white text-balance">
              {heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              {heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleAction('chat')}
                className={`nexus-sweep-btn nexus-btn-press inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white rounded-xl shadow-md transition-all ${accent.primaryBg} ${accent.primaryHover}`}
              >
                <span>{heroCta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={scrollToAiGuide}
                className="nexus-btn-press inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                <span>{heroSecondary}</span>
              </button>
            </div>
          </div>

          {/* Public Highlights vs Live Server Stats Row */}
          <div className="relative z-10 grid grid-cols-3 gap-4 pt-8 mt-8 border-t border-slate-200/80 dark:border-slate-800">
            {isPublic ? (
              copy.hero.statsPublic.map((st) => (
                <div key={st.label}>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{st.label}</p>
                  <p className="font-display text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
                    {st.value}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{st.hint}</p>
                </div>
              ))
            ) : (
              <>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {copy.hero.statsAuthLabels.channels}
                  </p>
                  {statsLoading || !stats ? (
                    <div className="nexus-skeleton h-7 w-14 rounded mt-1" />
                  ) : (
                    <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {stats.channelsCount}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {copy.hero.statsAuthLabels.posts}
                  </p>
                  {statsLoading || !stats ? (
                    <div className="nexus-skeleton h-7 w-16 rounded mt-1" />
                  ) : (
                    <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {stats.totalPublishedPosts}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {copy.hero.statsAuthLabels.admins}
                  </p>
                  {statsLoading || !stats ? (
                    <div className="nexus-skeleton h-7 w-12 rounded mt-1" />
                  ) : (
                    <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {stats.ownersCount}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Interactive 3D Tilt Hero Visual + Orbital Radar + Live Waveform */}
        <div
          className="lg:col-span-5 relative min-h-[300px] sm:min-h-[360px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-blue-950 group shadow-lg"
          onMouseMove={handleVisualTilt}
          onMouseLeave={() => setVisualTilt({ rx: 0, ry: 0, px: 0, py: 0 })}
          style={{
            transform: cursorEnabled
              ? `perspective(900px) rotateX(${visualTilt.rx}deg) rotateY(${visualTilt.ry}deg)`
              : undefined,
            transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {!heroBroken && (
            <img
              src={heroVisualImg}
              alt="NEXUS AI workspace"
              referrerPolicy="no-referrer"
              onError={() => setHeroBroken(true)}
              className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-[1.06]"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-slate-950/15"
          />

          {/* Subtle unboxed top hairline caption */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-5 inset-x-5 flex items-center justify-between text-[11px] font-medium text-white/80 tracking-wide"
          >
            <span>{copy.hero.floatingChips[0]}</span>
            <span className="opacity-70">·</span>
            <span>{copy.hero.floatingChips[1]}</span>
          </div>

          {/* Crisp sweeping glass highlight sheen */}
          <div
            aria-hidden="true"
            className="nexus-sweep-btn pointer-events-none absolute inset-0"
          />

          {/* Live multi-layered orbital AI core */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-60 h-60 flex items-center justify-center will-change-transform"
            style={{
              transform: cursorEnabled
                ? `translate3d(calc(-50% + ${visualTilt.px * 0.55}px), calc(-50% + ${visualTilt.py * 0.55}px), 0)`
                : undefined,
              transition: 'transform 180ms ease-out',
            }}
          >
            <div className="nexus-orbit absolute inset-0 rounded-full border border-cyan-300/30">
              <span
                className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white"
                style={{ boxShadow: `0 0 18px 4px ${accent.swatch}` }}
              />
            </div>
            <div className="nexus-orbit-reverse absolute inset-7 rounded-full border border-white/25">
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-cyan-300 shadow-[0_0_14px_rgba(34,211,238,0.95)]" />
              <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/85" />
            </div>
            <div className="nexus-orbit absolute inset-12 rounded-full border border-dashed border-sky-300/35" />
            <div className="nexus-float relative w-28 h-28 rounded-full bg-slate-950/55 backdrop-blur-md border border-cyan-300/45 flex items-center justify-center shadow-[0_0_52px_rgba(56,189,248,0.42)]">
              <div
                aria-hidden="true"
                className="absolute bottom-3 left-1/2 -translate-x-1/2 w-12 h-5 rounded-full blur-md opacity-80 nexus-thruster"
                style={{ backgroundColor: '#38bdf8' }}
              />
              <svg
                viewBox="0 0 80 86"
                className="relative w-[84px] h-[90px] drop-shadow-[0_10px_22px_rgba(14,165,233,0.45)]"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="nexusHeroBotShell" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#f8fafc" />
                    <stop offset="60%" stopColor="#e2e8f0" />
                    <stop offset="100%" stopColor="#94a3b8" />
                  </linearGradient>
                  <linearGradient id="nexusHeroBotVisor" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#020617" />
                    <stop offset="100%" stopColor="#0f172a" />
                  </linearGradient>
                  <linearGradient id="nexusHeroBotAccent" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor={accent.swatch} />
                  </linearGradient>
                </defs>

                {/* Pulsing Antenna */}
                <line x1="40" y1="14" x2="40" y2="5" stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />
                <circle cx="40" cy="5" r="4.6" fill="#38bdf8" className="nexus-antenna-pulse" />

                {/* Side Ears */}
                <rect x="9" y="30" width="6.5" height="16" rx="3.2" fill="url(#nexusHeroBotAccent)" />
                <rect x="64.5" y="30" width="6.5" height="16" rx="3.2" fill="url(#nexusHeroBotAccent)" />

                {/* Floating Waving Hands */}
                <circle cx="10.5" cy="56" r="5.2" fill="url(#nexusHeroBotShell)" stroke="#cbd5e1" strokeWidth="1.2" className="nexus-hand-wave" />
                <circle cx="69.5" cy="56" r="5.2" fill="url(#nexusHeroBotShell)" stroke="#cbd5e1" strokeWidth="1.2" />

                {/* Main Rounded Body/Head */}
                <rect x="14.5" y="14.5" width="51" height="44" rx="18" fill="url(#nexusHeroBotShell)" stroke="#e2e8f0" strokeWidth="1.4" />

                {/* Dark Glass Visor */}
                <rect x="20.5" y="22.5" width="39" height="25" rx="11.5" fill="url(#nexusHeroBotVisor)" />
                <path d="M26 27 Q40 23.5 54 27" stroke="rgba(255,255,255,0.26)" strokeWidth="2" fill="none" strokeLinecap="round" />

                {/* Subtle Eye-Tracking following hero card tilt */}
                <g
                  style={{
                    transform: cursorEnabled
                      ? `translate3d(${Math.max(-4.5, Math.min(4.5, visualTilt.px * 0.35)).toFixed(1)}px, ${Math.max(-3, Math.min(3, visualTilt.py * 0.25)).toFixed(1)}px, 0)`
                      : undefined,
                    transition: 'transform 160ms ease-out',
                  }}
                >
                  <circle cx="32" cy="35" r="5" fill="#38bdf8" className="nexus-eye-blink" />
                  <circle cx="48" cy="35" r="5" fill="#38bdf8" className="nexus-eye-blink" />
                  <circle cx="33.6" cy="33.3" r="1.7" fill="#ffffff" />
                  <circle cx="49.6" cy="33.3" r="1.7" fill="#ffffff" />
                </g>

                {/* Glowing Friendly Smile */}
                <path d="M34.5 42.5 Q40 46 45.5 42.5" stroke="#7dd3fc" strokeWidth="1.9" fill="none" strokeLinecap="round" />

                {/* Hover Pod Base */}
                <ellipse cx="40" cy="65" rx="16.5" ry="6.5" fill="#1e293b" />
                <ellipse cx="40" cy="64" rx="11.5" ry="3.5" fill="url(#nexusHeroBotAccent)" opacity="0.95" />

                {/* Soft Hover Thruster Flame */}
                <polygon points="34,70 46,70 40,83" fill="#38bdf8" opacity="0.82" className="nexus-thruster" />
              </svg>
            </div>
          </div>

          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-white flex items-end justify-between gap-4">
            <div className="space-y-1.5">
              {/* Live Voice Waveform Bars */}
              <div className="flex items-end gap-1 h-4" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5, 6].map((b) => (
                  <span
                    key={b}
                    className="nexus-wave-bar w-1 h-full rounded-full bg-sky-300"
                    style={{ animationDelay: `${b * 0.13}s` }}
                  />
                ))}
              </div>
              <p className="text-xs text-white/75">{copy.hero.visualCaption}</p>
              <p className="font-display text-base sm:text-lg font-bold leading-snug">
                {copy.hero.visualTitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAction('console')}
              className="nexus-btn-press shrink-0 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white transition-colors whitespace-nowrap"
            >
              {isPublic ? copy.hero.visualBtnPublic : copy.hero.visualBtnAuth}
            </button>
          </div>
        </div>
      </section>

      {/* Live Capabilities Marquee Ticker */}
      <div className="nexus-marquee-wrap overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/75 dark:bg-slate-900/75 backdrop-blur-md py-3">
        <div className="nexus-marquee-track flex items-center gap-8 px-4 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300">
          {[...copy.marquee, ...copy.marquee].map((item, idx) => (
            <span key={`${idx}-${item}`} className="inline-flex items-center gap-3 whitespace-nowrap shrink-0">
              <Sparkles className="w-3.5 h-3.5" style={{ color: accent.swatch }} />
              <span>{item}</span>
            </span>
          ))}
        </div>
      </div>

      {/* 2. Quick Actions Strip */}
      <section className="nexus-reveal space-y-3">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white tracking-tight">
          {copy.quickActionsTitle}
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {copy.quickActions.map((action, idx) => {
            const Icon = ACTION_ICONS[idx % ACTION_ICONS.length];
            return (
              <button
                key={action.target}
                type="button"
                onClick={() => handleAction(action.target)}
                className="nexus-card-lift nexus-btn-press text-left p-4 sm:p-5 rounded-xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 group"
              >
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3 ${accent.softBg} ${accent.primaryText}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                  <span className="truncate">{action.title}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-1 transition-transform shrink-0" />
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
        className="nexus-reveal scroll-mt-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 space-y-6 shadow-sm"
      >
        <div className="max-w-2xl space-y-2">
          <p className={`text-xs font-semibold tracking-wide ${accent.primaryText}`}>
            {copy.aiGuide.eyebrow}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            {aboutHeading}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {aboutSubheading}
          </p>
        </div>

        {/* Topic Selector Bar */}
        <div className="flex flex-wrap gap-2 pb-1 border-b border-slate-200 dark:border-slate-800">
          {activeTopics.map((topic, idx) => {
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
            key={`${lang}-${activeTopic.id}`}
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
                  {copy.aiGuide.examplesHeading}
                </p>
                <div className="space-y-2">
                  {activeTopic.examples.map((example, idx) => (
                    <button
                      key={`${activeTopic.id}-ex-${idx}`}
                      type="button"
                      onClick={() => handleCopyPrompt(example)}
                      className="nexus-btn-press nexus-card-lift w-full text-left flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                    >
                      <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-snug">
                        {example}
                      </span>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          copiedPrompt === example ? 'text-emerald-600 dark:text-emerald-400' : accent.primaryText
                        }`}
                      >
                        {copiedPrompt === example ? copy.aiGuide.copied : copy.aiGuide.copy}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[240px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-950 group">
              {!aiImageBroken && (
                <img
                  src={aiShowcaseImg}
                  alt="AI visual"
                  referrerPolicy="no-referrer"
                  onError={() => setAiImageBroken(true)}
                  className="w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/10 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs text-white/75 tabular-nums">
                    {String(activeTopicIndex + 1).padStart(2, '0')} / {String(activeTopics.length).padStart(2, '0')}
                  </p>
                  <p className="text-sm font-bold">{activeTopic.shortLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAction('chat')}
                  className="nexus-btn-press px-3.5 py-2 text-xs font-semibold rounded-lg bg-white text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  {isPublic ? copy.aiGuide.tryPublic : copy.aiGuide.tryAuth}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Platform Capabilities Bento Grid */}
      <section className="nexus-reveal space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {copy.capabilities.heading}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {copy.capabilities.subheading}
            </p>
          </div>
        </div>

        <div className="grid md:grid-cols-12 gap-4">
          {copy.capabilities.items.map((cap, idx) => {
            const Icon = CAP_ICONS[idx % CAP_ICONS.length];
            const spanClass =
              cap.span === 'wide' ? 'md:col-span-7' : cap.span === 'side' ? 'md:col-span-5' : 'md:col-span-4';
            return (
              <div
                key={cap.title}
                className={`${spanClass} nexus-card-lift group flex flex-col justify-between p-5 sm:p-6 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800`}
              >
                <div className="space-y-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3 ${accent.softBg} ${accent.primaryText}`}>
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
                    onClick={() => handleAction(cap.target)}
                    className={`nexus-btn-press inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${accent.primaryText}`}
                  >
                    <span>{isPublic ? copy.capabilities.openPublic : cap.cta}</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Advantages */}
      <section className="nexus-reveal space-y-4">
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {copy.advantages.heading}
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {advantagesList.map((adv, idx) => (
            <div
              key={`${idx}-${adv.title}`}
              className="nexus-card-lift p-5 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 space-y-2"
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
      <footer className="nexus-reveal pt-8 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-5 text-xs text-slate-500 dark:text-slate-400">
        <div className="space-y-1">
          <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
            NEXUS AI MANAGER
          </p>
          <p>
            © {new Date().getFullYear()} {copy.footer.copyright}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {isPublic ? (
            <>
              <button
                type="button"
                onClick={scrollToAiGuide}
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                {copy.footer.aboutLink}
              </button>
              <button
                type="button"
                onClick={() => handleAction('chat')}
                className={`font-semibold hover:underline ${accent.primaryText}`}
              >
                {copy.footer.loginLink}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleAction('chat')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                {copy.footer.chatLink}
              </button>
              <button
                type="button"
                onClick={() => handleAction('console')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                {copy.footer.studioLink}
              </button>
              <button
                type="button"
                onClick={() => handleAction('admin')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                {copy.footer.adminLink}
              </button>
            </>
          )}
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
