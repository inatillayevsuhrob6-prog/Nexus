import React, { useEffect, useRef } from 'react';
import { ACCENT_THEME_MAP, type SiteAccent } from '../lib/siteConfig';

interface LiveNeuralBackdropProps {
  accent: SiteAccent;
  darkMode: boolean;
  enabled: boolean;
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

export const LiveNeuralBackdrop: React.FC<LiveNeuralBackdropProps> = ({
  accent,
  darkMode,
  enabled,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    if (
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(max-width: 767px), (pointer: coarse), (prefers-reduced-motion: reduce)').matches)
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const accentHex = ACCENT_THEME_MAP[accent]?.swatch ?? '#2563eb';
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

      // Update & draw nodes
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

        // Gentle damping so motion stays silky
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

      // Draw connecting lines
      ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < 135) {
            const alpha = (1 - dist / 135) * (darkMode ? 0.24 : 0.16);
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

      // Draw pointer magnetic lines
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

      // Draw pulsing nodes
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

      // Draw click ripples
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
  }, [accent, darkMode, enabled]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-90"
    />
  );
};
