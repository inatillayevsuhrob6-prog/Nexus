import React, { useEffect, useMemo, useRef } from 'react';
import { ACCENT_THEME_MAP, type BackdropStyle, type SiteAccent } from '../lib/siteConfig';

interface LiveNeuralBackdropProps {
  accent: SiteAccent;
  darkMode: boolean;
  enabled: boolean;
  backdropStyle?: BackdropStyle;
}

interface NodeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
}

const COSMIC_STARS = Array.from({ length: 34 }, (_, i) => ({
  id: i,
  left: ((i * 29) % 97) + 1.5,
  top: ((i * 43 + 11) % 94) + 2,
  size: i % 5 === 0 ? 3 : i % 2 === 0 ? 2 : 1.5,
  delay: (i * 0.37) % 4.5,
  duration: 2.8 + (i % 4) * 0.9,
}));

const MATRIX_STREAMS = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  left: ((i * 6.3 + 2) % 96),
  height: 70 + (i % 4) * 45,
  delay: (i * 0.65) % 6,
  duration: 6.5 + (i % 5) * 1.6,
}));

export const LiveNeuralBackdrop: React.FC<LiveNeuralBackdropProps> = ({
  accent,
  darkMode,
  enabled,
  backdropStyle = 'neural',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const accentHex = ACCENT_THEME_MAP[accent]?.swatch ?? '#2563eb';
  const showNeuralCanvas = enabled && backdropStyle === 'neural';

  const matrixColor = useMemo(() => {
    if (darkMode) return 'rgba(52, 211, 153, 0.52)';
    return 'rgba(5, 150, 105, 0.35)';
  }, [darkMode]);

  useEffect(() => {
    if (!showNeuralCanvas) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(max-width: 767px), (pointer: coarse), (prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const nodeCount = Math.min(44, Math.max(20, Math.floor((width * height) / 34000)));
    const nodes: NodeParticle[] = Array.from({ length: nodeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.55,
      vy: (Math.random() - 0.5) * 0.55,
      r: 1.8 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
    }));

    const ripples: Ripple[] = [];
    const pointer = { x: -9999, y: -9999, active: false };

    const handleMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const handleLeave = () => {
      pointer.active = false;
    };
    const handleClick = (e: MouseEvent) => {
      ripples.push({
        x: e.clientX,
        y: e.clientY,
        r: 8,
        maxR: 150,
        alpha: darkMode ? 0.5 : 0.35,
      });
      if (ripples.length > 6) ripples.shift();
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerleave', handleLeave);
    window.addEventListener('click', handleClick);

    let tick = 0;
    const draw = () => {
      tick += 0.025;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < nodes.length; i++) {
        const p = nodes[i];
        if (pointer.active) {
          const dx = pointer.x - p.x;
          const dy = pointer.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 170 && dist > 1) {
            const pull = (1 - dist / 170) * 0.025;
            p.vx += (dx / dist) * pull;
            p.vy += (dy / dist) * pull;
          }
        }
        p.vx *= 0.992;
        p.vy *= 0.992;
        if (Math.hypot(p.vx, p.vy) < 0.22) {
          p.vx += (Math.random() - 0.5) * 0.06;
          p.vy += (Math.random() - 0.5) * 0.06;
        }
        const speed = Math.hypot(p.vx, p.vy);
        if (speed > 1.8) {
          p.vx = (p.vx / speed) * 1.8;
          p.vy = (p.vy / speed) * 1.8;
        }
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10;
        if (p.y > height + 10) p.y = -10;
      }

      ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < 135) {
            const alpha = (1 - dist / 135) * (darkMode ? 0.26 : 0.18);
            ctx.strokeStyle = darkMode
              ? `rgba(148, 163, 184, ${alpha})`
              : `rgba(37, 99, 235, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      if (pointer.active) {
        for (let i = 0; i < nodes.length; i++) {
          const p = nodes[i];
          const dist = Math.hypot(pointer.x - p.x, pointer.y - p.y);
          if (dist < 180) {
            const alpha = (1 - dist / 180) * (darkMode ? 0.5 : 0.35);
            ctx.strokeStyle = accentHex;
            ctx.globalAlpha = alpha;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        const p = nodes[i];
        const pulse = 1 + Math.sin(tick * 2 + p.phase) * 0.25;
        ctx.fillStyle = accentHex;
        ctx.globalAlpha = darkMode ? 0.52 : 0.34;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += 4.2;
        rp.alpha *= 0.94;
        if (rp.r >= rp.maxR || rp.alpha <= 0.02) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = accentHex;
        ctx.globalAlpha = rp.alpha;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerleave', handleLeave);
      window.removeEventListener('click', handleClick);
    };
  }, [accentHex, darkMode, showNeuralCanvas]);

  if (backdropStyle === 'minimal') {
    return null;
  }

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {backdropStyle === 'aurora' && (
        <>
          <div
            className={`nexus-bg-aurora-1 absolute -top-1/4 -left-1/4 h-[78vh] w-[95vw] rounded-full blur-3xl ${
              darkMode ? 'opacity-45' : 'opacity-30'
            }`}
            style={{
              background:
                'radial-gradient(circle at 35% 40%, #10b981 0%, #06b6d4 35%, rgba(99,102,241,0.35) 68%, transparent 80%)',
            }}
          />
          <div
            className={`nexus-bg-aurora-2 absolute -bottom-1/4 -right-1/4 h-[80vh] w-[95vw] rounded-full blur-3xl ${
              darkMode ? 'opacity-42' : 'opacity-28'
            }`}
            style={{
              background:
                'radial-gradient(circle at 60% 60%, #8b5cf6 0%, #ec4899 35%, rgba(14,165,233,0.35) 68%, transparent 80%)',
            }}
          />
        </>
      )}

      {backdropStyle === 'cosmic' && (
        <>
          <div
            className={`absolute inset-0 ${darkMode ? 'opacity-90' : 'opacity-35'}`}
            style={{
              background: darkMode
                ? 'radial-gradient(circle at 18% 22%, rgba(124,58,237,0.38) 0%, transparent 45%), radial-gradient(circle at 82% 76%, rgba(14,165,233,0.32) 0%, transparent 48%), radial-gradient(circle at 50% 50%, rgba(236,72,153,0.16) 0%, transparent 55%)'
                : 'radial-gradient(circle at 18% 22%, rgba(139,92,246,0.35) 0%, transparent 50%), radial-gradient(circle at 82% 76%, rgba(56,189,248,0.3) 0%, transparent 50%)',
            }}
          />
          <div
            className={`nexus-bg-aurora-1 absolute top-1/4 left-1/3 h-[55vh] w-[55vw] rounded-full blur-3xl ${
              darkMode ? 'opacity-35' : 'opacity-25'
            }`}
            style={{
              background: 'conic-gradient(from 40deg, #6366f1, #ec4899, #06b6d4, #6366f1)',
            }}
          />
          {COSMIC_STARS.map((star) => (
            <span
              key={star.id}
              className="nexus-bg-twinkle absolute rounded-full"
              style={{
                left: `${star.left}%`,
                top: `${star.top}%`,
                width: `${star.size}px`,
                height: `${star.size}px`,
                backgroundColor: darkMode ? '#f8fafc' : '#4338ca',
                boxShadow: darkMode ? '0 0 8px rgba(255,255,255,0.8)' : '0 0 6px rgba(99,102,241,0.55)',
                animationDelay: `${star.delay}s`,
                animationDuration: `${star.duration}s`,
              }}
            />
          ))}
        </>
      )}

      {backdropStyle === 'cyber' && (
        <>
          <div
            className={`absolute inset-0 ${darkMode ? 'opacity-95' : 'opacity-45'}`}
            style={{
              background: darkMode
                ? 'radial-gradient(ellipse at 50% 0%, rgba(56,189,248,0.28) 0%, transparent 55%), radial-gradient(ellipse at 50% 100%, rgba(168,85,247,0.26) 0%, transparent 55%)'
                : 'radial-gradient(ellipse at 50% 0%, rgba(14,165,233,0.25) 0%, transparent 55%), radial-gradient(ellipse at 50% 100%, rgba(99,102,241,0.22) 0%, transparent 55%)',
            }}
          />
          <div
            className={`nexus-bg-cyber-grid absolute inset-0 ${darkMode ? 'opacity-35' : 'opacity-28'}`}
            style={{
              backgroundImage: darkMode
                ? 'linear-gradient(to right, rgba(56,189,248,0.32) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.32) 1px, transparent 1px)'
                : 'linear-gradient(to right, rgba(37,99,235,0.24) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.24) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
              maskImage: 'radial-gradient(circle at 50% 45%, black 35%, transparent 92%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 45%, black 35%, transparent 92%)',
            }}
          />
        </>
      )}

      {backdropStyle === 'prism' && (
        <>
          <div
            className={`nexus-bg-prism-orb absolute -top-16 left-[8%] h-72 w-72 sm:h-96 sm:w-96 rounded-full blur-3xl ${
              darkMode ? 'opacity-40' : 'opacity-35'
            }`}
            style={{
              background: 'radial-gradient(circle, #f472b6 0%, #c084fc 55%, transparent 78%)',
            }}
          />
          <div
            className={`nexus-bg-prism-orb absolute top-[28%] -right-16 h-72 w-72 sm:h-[420px] sm:w-[420px] rounded-full blur-3xl ${
              darkMode ? 'opacity-40' : 'opacity-35'
            }`}
            style={{
              background: 'radial-gradient(circle, #22d3ee 0%, #6366f1 55%, transparent 78%)',
              animationDelay: '-5s',
            }}
          />
          <div
            className={`nexus-bg-prism-orb absolute -bottom-20 left-[22%] h-72 w-72 sm:h-96 sm:w-96 rounded-full blur-3xl ${
              darkMode ? 'opacity-35' : 'opacity-30'
            }`}
            style={{
              background: 'radial-gradient(circle, #fbbf24 0%, #fb7185 55%, transparent 78%)',
              animationDelay: '-10s',
            }}
          />
        </>
      )}

      {backdropStyle === 'matrix' && (
        <>
          <div
            className={`absolute inset-0 ${darkMode ? 'opacity-80' : 'opacity-28'}`}
            style={{
              background:
                'radial-gradient(circle at 50% 20%, rgba(16,185,129,0.22) 0%, transparent 60%)',
            }}
          />
          {MATRIX_STREAMS.map((stream) => (
            <span
              key={stream.id}
              className="nexus-bg-matrix-fall absolute top-0 w-[2px] rounded-full"
              style={{
                left: `${stream.left}%`,
                height: `${stream.height}px`,
                background: `linear-gradient(180deg, transparent 0%, ${matrixColor} 70%, rgba(167,243,208,0.85) 100%)`,
                animationDelay: `${stream.delay}s`,
                animationDuration: `${stream.duration}s`,
              }}
            />
          ))}
        </>
      )}

      {backdropStyle === 'neural' && (
        <>
          <div
            className={`absolute inset-0 sm:hidden ${darkMode ? 'opacity-45' : 'opacity-30'}`}
            style={{
              background: `radial-gradient(circle at 20% 20%, ${accentHex}55 0%, transparent 50%), radial-gradient(circle at 80% 80%, ${accentHex}44 0%, transparent 52%)`,
            }}
          />
          <canvas
            ref={canvasRef}
            className="hidden md:block absolute inset-0 opacity-90"
          />
        </>
      )}
    </div>
  );
};
