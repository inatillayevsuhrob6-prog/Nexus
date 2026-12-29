import React, { useEffect, useRef, useState } from 'react';
import { Bot, Sparkles, X } from 'lucide-react';
import type { AppLang } from '../i18n';
import { SHOWCASE_I18N } from '../lib/showcaseI18n';
import { ACCENT_THEME_MAP, type SiteAccent } from '../lib/siteConfig';

interface InteractiveRobotCompanionProps {
  lang: AppLang;
  accent: SiteAccent;
  enabled: boolean;
  cursorEffectEnabled: boolean;
}

interface Sparkle {
  id: number;
  dx: number;
  dy: number;
  color: string;
}

export const InteractiveRobotCompanion: React.FC<InteractiveRobotCompanionProps> = ({
  lang,
  accent,
  enabled,
  cursorEffectEnabled,
}) => {
  const copy = SHOWCASE_I18N[lang].robot;
  const accentColor = ACCENT_THEME_MAP[accent]?.swatch ?? '#2563eb';

  const [hidden, setHidden] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  });
  const [bubble, setBubble] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [sparkles, setSparkles] = useState<Sparkle[]>([]);

  const robotWrapperRef = useRef<HTMLDivElement | null>(null);
  const eyesGroupRef = useRef<SVGGElement | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const lineIdxRef = useRef(0);
  const pointerClientRef = useRef({ x: 0, y: 0, seen: false });

  const getSafeHomePosition = () => {
    if (typeof window === 'undefined') return { x: 240, y: 240 };
    const isMobile = window.innerWidth < 640;
    return {
      x: Math.max(12, window.innerWidth - (isMobile ? 76 : 118)),
      y: Math.max(88, window.innerHeight - (isMobile ? 176 : 150)),
    };
  };

  // Smooth spring physics state stored in ref (zero React re-renders per frame!)
  const physicsRef = useRef({
    x: getSafeHomePosition().x,
    y: getSafeHomePosition().y,
    vx: 0,
    vy: 0,
    targetX: getSafeHomePosition().x,
    targetY: getSafeHomePosition().y,
    tilt: 0,
    dragging: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
    userMoved: false,
    lastPointerMove: 0,
  });

  const showBubble = (lines: string[], ms = 2800) => {
    const text = lines[lineIdxRef.current % lines.length];
    lineIdxRef.current += 1;
    setBubble(text);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setBubble(null), ms);
  };

  const triggerSparkles = () => {
    const palette = [accentColor, '#38bdf8', '#f59e0b', '#34d399', '#fb7185'];
    const batch: Sparkle[] = Array.from({ length: 8 }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / 8 + Math.random() * 0.35;
      const dist = 36 + Math.random() * 24;
      return {
        id: Date.now() + idx,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist,
        color: palette[idx % palette.length],
      };
    });
    setSparkles(batch);
    window.setTimeout(() => setSparkles([]), 650);
  };

  // Show welcome line when language switches so user sees robot speaks active language
  useEffect(() => {
    if (!enabled || hidden) return;
    showBubble(copy.idleLines.slice(0, 1), 2400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  useEffect(() => {
    if (!enabled || hidden) return;

    const handleGlobalMove = (e: PointerEvent) => {
      const ph = physicsRef.current;
      ph.lastPointerMove = performance.now();
      pointerClientRef.current.x = e.clientX;
      pointerClientRef.current.y = e.clientY;
      pointerClientRef.current.seen = true;

      if (ph.dragging) {
        const nextX = Math.max(8, Math.min(window.innerWidth - 88, e.clientX - ph.dragOffsetX));
        const nextY = Math.max(58, Math.min(window.innerHeight - 96, e.clientY - ph.dragOffsetY));
        ph.vx = nextX - ph.x;
        ph.vy = nextY - ph.y;
        ph.x = nextX;
        ph.y = nextY;
        ph.targetX = nextX;
        ph.targetY = nextY;
        ph.tilt = Math.max(-24, Math.min(24, ph.vx * 1.4));
        return;
      }

      // Playful mouse chasing ONLY on non-touch desktop screens so mobile headers/cards stay unobstructed
      const isCompactTouch = window.innerWidth < 640 || e.pointerType === 'touch';
      if (cursorEffectEnabled && !ph.userMoved && !isCompactTouch) {
        ph.targetX = Math.max(16, Math.min(window.innerWidth - 96, e.clientX + 42));
        ph.targetY = Math.max(66, Math.min(window.innerHeight - 104, e.clientY - 26));
      } else if (isCompactTouch && !ph.userMoved) {
        const home = getSafeHomePosition();
        ph.targetX = home.x;
        ph.targetY = home.y;
      }
    };

    const handleGlobalUp = () => {
      const ph = physicsRef.current;
      if (!ph.dragging) return;
      ph.dragging = false;
      setIsDragging(false);
      // Toss momentum stays within screen bounds (keeping clear of mobile top bar & bottom Glass Lens dock)
      const isMobile = window.innerWidth < 640;
      const minY = isMobile ? Math.max(140, window.innerHeight * 0.25) : 64;
      const maxY = isMobile ? window.innerHeight - 166 : window.innerHeight - 100;
      ph.targetX = Math.max(12, Math.min(window.innerWidth - 82, ph.x + ph.vx * 6));
      ph.targetY = Math.max(minY, Math.min(maxY, ph.y + ph.vy * 6));
      ph.userMoved = true;
      triggerSparkles();
      showBubble(copy.dropLines, 2600);
    };

    const handleResize = () => {
      const ph = physicsRef.current;
      const isMobile = window.innerWidth < 640;
      if (isMobile && !ph.userMoved) {
        const home = getSafeHomePosition();
        ph.targetX = home.x;
        ph.targetY = home.y;
        return;
      }
      ph.targetX = Math.max(12, Math.min(window.innerWidth - (isMobile ? 82 : 92), ph.targetX));
      ph.targetY = Math.max(isMobile ? 140 : 64, Math.min(window.innerHeight - (isMobile ? 166 : 100), ph.targetY));
    };

    window.addEventListener('pointermove', handleGlobalMove, { passive: true });
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let bobTick = 0;
    const step = () => {
      bobTick += 0.055;
      const ph = physicsRef.current;

      // After 7 seconds of idle, gently return to safe corner (mobile) or orbit (desktop)
      if (!ph.dragging && ph.userMoved && performance.now() - ph.lastPointerMove > 7000) {
        ph.userMoved = false;
        if (window.innerWidth < 640) {
          const home = getSafeHomePosition();
          ph.targetX = home.x;
          ph.targetY = home.y;
        }
      }

      if (!ph.dragging) {
        const ax = (ph.targetX - ph.x) * 0.065;
        const ay = (ph.targetY - ph.y) * 0.065;
        ph.vx = (ph.vx + ax) * 0.8;
        ph.vy = (ph.vy + ay) * 0.8;
        ph.x += ph.vx;
        ph.y += ph.vy;
        ph.tilt += (Math.max(-18, Math.min(18, ph.vx * 1.15)) - ph.tilt) * 0.16;
      }

      const bobY = ph.dragging ? 0 : Math.sin(bobTick) * 6;
      const el = robotWrapperRef.current;
      if (el) {
        el.style.transform = `translate3d(${ph.x.toFixed(1)}px, ${(ph.y + bobY).toFixed(1)}px, 0) rotate(${ph.tilt.toFixed(1)}deg)`;
      }
      const eyesEl = eyesGroupRef.current;
      if (eyesEl && pointerClientRef.current.seen) {
        const dx = pointerClientRef.current.x - (ph.x + 38);
        const dy = pointerClientRef.current.y - (ph.y + 38);
        const len = Math.max(1, Math.hypot(dx, dy));
        const ex = Math.max(-5.5, Math.min(5.5, (dx / len) * 5.5));
        const ey = Math.max(-3.5, Math.min(3.5, (dy / len) * 3.5));
        eyesEl.style.transform = `translate3d(${ex.toFixed(1)}px, ${ey.toFixed(1)}px, 0)`;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handleGlobalMove);
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('resize', handleResize);
    };
  }, [enabled, hidden, cursorEffectEnabled, copy.dropLines]);

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  if (!enabled) return null;

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => {
          setHidden(false);
          physicsRef.current.userMoved = false;
        }}
        className="fixed bottom-20 right-4 lg:bottom-5 lg:right-5 z-50 nexus-btn-press inline-flex items-center gap-2 px-3 py-2 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-lg text-xs font-semibold text-slate-800 dark:text-slate-100"
      >
        <Bot className="w-4 h-4" style={{ color: accentColor }} />
        <span>{copy.showLabel}</span>
      </button>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden select-none">
      <div
        ref={robotWrapperRef}
        className="pointer-events-auto absolute top-0 left-0 w-[76px] h-[82px] cursor-grab active:cursor-grabbing touch-none will-change-transform group"
        onPointerDown={(e) => {
          // Ignore click on close button
          if ((e.target as HTMLElement).closest('button[data-robot-hide="true"]')) return;
          const ph = physicsRef.current;
          ph.dragging = true;
          ph.dragOffsetX = e.clientX - ph.x;
          ph.dragOffsetY = e.clientY - ph.y;
          setIsDragging(true);
          showBubble(copy.dragLines, 2200);
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button[data-robot-hide="true"]')) return;
          if (Math.hypot(physicsRef.current.vx, physicsRef.current.vy) > 3) return;
          setIsSpinning(true);
          triggerSparkles();
          showBubble(copy.clickLines, 2600);
          window.setTimeout(() => setIsSpinning(false), 620);
        }}
        title={copy.showLabel}
      >
        {/* Discreet close button on hover */}
        <button
          type="button"
          data-robot-hide="true"
          onClick={(e) => {
            e.stopPropagation();
            setHidden(true);
          }}
          title={copy.hideTitle}
          className="absolute -top-2 -right-2 z-20 w-5 h-5 rounded-full bg-slate-900/80 dark:bg-slate-100/90 text-white dark:text-slate-900 flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shadow-sm"
        >
          <X className="w-3 h-3" />
        </button>

        {/* Speech Bubble */}
        {bubble && (
          <div className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-lg text-[11px] font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 nexus-pop-in">
            <Sparkles className="w-3 h-3 shrink-0" style={{ color: accentColor }} />
            <span>{bubble}</span>
          </div>
        )}

        {/* Click/Drop Sparkles */}
        {sparkles.map((sp) => (
          <span
            key={sp.id}
            aria-hidden="true"
            className="nexus-sparkle pointer-events-none absolute top-1/2 left-1/2 w-2 h-2 rounded-full"
            style={
              {
                backgroundColor: sp.color,
                '--dx': `${sp.dx}px`,
                '--dy': `${sp.dy}px`,
              } as React.CSSProperties
            }
          />
        ))}

        {/* Thruster Glow */}
        <div
          aria-hidden="true"
          className="absolute bottom-1 left-1/2 -translate-x-1/2 w-9 h-4 rounded-full blur-md opacity-70 nexus-thruster"
          style={{ backgroundColor: accentColor }}
        />

        {/* Sleek Animated Mini Robot SVG */}
        <div className={`relative w-full h-full flex items-center justify-center transition-transform duration-200 scale-[0.8] sm:scale-100 ${isSpinning ? 'nexus-robot-spin' : isDragging ? 'scale-95 sm:scale-110' : 'hover:scale-90 sm:hover:scale-105'}`}>
          <svg
            viewBox="0 0 80 86"
            className="w-[74px] h-[80px] drop-shadow-[0_10px_18px_rgba(15,23,42,0.28)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="nexusBotBody" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#cbd5e1" />
              </linearGradient>
              <linearGradient id="nexusBotVisor" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0f172a" />
                <stop offset="100%" stopColor="#1e293b" />
              </linearGradient>
            </defs>

            {/* Antenna */}
            <line x1="40" y1="14" x2="40" y2="5" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
            <circle cx="40" cy="5" r="4.5" fill={accentColor} className="nexus-antenna-pulse" />

            {/* Side Ears */}
            <rect x="10" y="30" width="6" height="16" rx="3" fill={accentColor} />
            <rect x="64" y="30" width="6" height="16" rx="3" fill={accentColor} />

            {/* Left & Right playful floating hands */}
            <circle cx="11" cy="57" r="5" fill="url(#nexusBotBody)" stroke="#94a3b8" strokeWidth="1.5" className="nexus-hand-wave" />
            <circle cx="69" cy="57" r="5" fill="url(#nexusBotBody)" stroke="#94a3b8" strokeWidth="1.5" />

            {/* Main Head / Body Shell */}
            <rect x="15" y="15" width="50" height="44" rx="18" fill="url(#nexusBotBody)" stroke="#94a3b8" strokeWidth="1.5" />

            {/* Glowing Glass Visor */}
            <rect x="21" y="23" width="38" height="24" rx="11" fill="url(#nexusBotVisor)" />
            <path d="M26 27 Q40 24 54 27" stroke="rgba(255,255,255,0.22)" strokeWidth="2" fill="none" strokeLinecap="round" />

            {/* Tracking Eyes (60fps direct GPU transform) */}
            <g ref={eyesGroupRef} className="will-change-transform">
              <circle cx="32" cy="35" r="4.8" fill={accentColor} className="nexus-eye-blink" />
              <circle cx="48" cy="35" r="4.8" fill={accentColor} className="nexus-eye-blink" />
              <circle cx="33.5" cy="33.5" r="1.6" fill="#ffffff" />
              <circle cx="49.5" cy="33.5" r="1.6" fill="#ffffff" />
            </g>

            {/* Cute smile LED bar */}
            <path d="M35 42 Q40 45 45 42" stroke="#38bdf8" strokeWidth="1.8" fill="none" strokeLinecap="round" opacity="0.85" />

            {/* Hover Base */}
            <ellipse cx="40" cy="65" rx="16" ry="6.5" fill="#334155" />
            <ellipse cx="40" cy="64" rx="11" ry="3.5" fill={accentColor} opacity="0.9" />

            {/* Thruster Flame */}
            <polygon points="34,70 46,70 40,83" fill={accentColor} opacity="0.75" className="nexus-thruster" />
          </svg>
        </div>
      </div>
    </div>
  );
};
