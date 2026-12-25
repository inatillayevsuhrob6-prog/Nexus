export type PhonkStyle = 'drift' | 'slowed' | 'hard';

export interface PhonkVideoOptions {
  images: string[]; // data URLs (1..6)
  hookTitle: string;
  ctaLine: string;
  brandLabel?: string;
  style: PhonkStyle;
  durationSec: 8 | 12 | 15;
  onProgress?: (pct: number, stage: string) => void;
  signal?: AbortSignal;
}

export interface PhonkVideoResult {
  blob: Blob;
  url: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  durationSec: number;
  sizeBytes: number;
}

interface PhonkConfig {
  bpm: number;
  label: string;
  accent: string;
  accent2: string;
  cowbellNotes: number[];
  bassNotes: number[];
  reverbMix: number;
  shakeStrength: number;
  rgbSplitStrength: number;
  dropBeat: number;
}

const PHONK_CONFIGS: Record<PhonkStyle, PhonkConfig> = {
  drift: {
    bpm: 130,
    label: 'Drift Phonk',
    accent: '#f59e0b',
    accent2: '#ef4444',
    // Classic dark Memphis minor cowbell motif (Hz)
    cowbellNotes: [523.25, 0, 523.25, 622.25, 523.25, 0, 493.88, 0, 466.16, 0, 523.25, 0, 622.25, 698.46, 622.25, 0],
    bassNotes: [65.41, 0, 0, 65.41, 0, 0, 61.74, 0, 58.27, 0, 0, 58.27, 0, 0, 77.78, 0],
    reverbMix: 0.22,
    shakeStrength: 18,
    rgbSplitStrength: 12,
    dropBeat: 4,
  },
  slowed: {
    bpm: 98,
    label: 'Slowed + Reverb',
    accent: '#a855f7',
    accent2: '#38bdf8',
    cowbellNotes: [392.0, 0, 0, 466.16, 392.0, 0, 369.99, 0, 349.23, 0, 392.0, 0, 466.16, 0, 523.25, 0],
    bassNotes: [49.0, 0, 0, 0, 49.0, 0, 0, 0, 46.25, 0, 0, 0, 58.27, 0, 0, 0],
    reverbMix: 0.45,
    shakeStrength: 13,
    rgbSplitStrength: 10,
    dropBeat: 3,
  },
  hard: {
    bpm: 142,
    label: 'Hard Drop',
    accent: '#ef4444',
    accent2: '#facc15',
    cowbellNotes: [587.33, 587.33, 0, 698.46, 587.33, 0, 554.37, 587.33, 523.25, 0, 587.33, 698.46, 783.99, 0, 698.46, 0],
    bassNotes: [73.42, 0, 73.42, 0, 0, 73.42, 69.3, 0, 65.41, 0, 65.41, 0, 87.31, 0, 73.42, 0],
    reverbMix: 0.16,
    shakeStrength: 24,
    rgbSplitStrength: 16,
    dropBeat: 4,
  },
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Rasmni video uchun o‘qib bo‘lmadi.'));
    img.src = src;
  });
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function pickSupportedMimeType(): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createImpulseBuffer(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return buffer;
}

function schedulePhonkTrack(
  ctx: AudioContext,
  destination: AudioNode,
  cfg: PhonkConfig,
  durationSec: number,
  startAt: number
): void {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, startAt);
  master.gain.linearRampToValueAtTime(0.88, startAt + 0.12);
  master.gain.setValueAtTime(0.88, startAt + Math.max(0.2, durationSec - 0.75));
  master.gain.exponentialRampToValueAtTime(0.001, startAt + durationSec);

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 10;
  comp.ratio.value = 8;
  comp.attack.value = 0.003;
  comp.release.value = 0.12;

  const shaper = ctx.createWaveShaper();
  shaper.curve = makeDistortionCurve(cfg.bpm > 135 ? 28 : 18);
  shaper.oversample = '2x';

  const reverb = ctx.createConvolver();
  reverb.buffer = createImpulseBuffer(ctx, cfg.reverbMix > 0.3 ? 1.8 : 0.9, 2.8);
  const reverbGain = ctx.createGain();
  reverbGain.gain.value = cfg.reverbMix;

  master.connect(shaper);
  shaper.connect(comp);
  comp.connect(destination);

  reverb.connect(reverbGain);
  reverbGain.connect(comp);

  const noiseBuf = createNoiseBuffer(ctx, 0.25);
  const stepDur = 60 / cfg.bpm / 4; // 16th notes
  const beatDur = 60 / cfg.bpm;
  const totalSteps = Math.floor(durationSec / stepDur);
  const dropTime = startAt + cfg.dropBeat * beatDur;

  // Build-up riser before the drop
  const riserOsc = ctx.createOscillator();
  const riserGain = ctx.createGain();
  riserOsc.type = 'sawtooth';
  riserOsc.frequency.setValueAtTime(90, startAt);
  riserOsc.frequency.exponentialRampToValueAtTime(620, Math.max(startAt + 0.2, dropTime - 0.05));
  const riserFilter = ctx.createBiquadFilter();
  riserFilter.type = 'lowpass';
  riserFilter.frequency.setValueAtTime(300, startAt);
  riserFilter.frequency.exponentialRampToValueAtTime(2800, Math.max(startAt + 0.2, dropTime - 0.05));
  riserGain.gain.setValueAtTime(0.001, startAt);
  riserGain.gain.linearRampToValueAtTime(0.12, Math.max(startAt + 0.15, dropTime - 0.08));
  riserGain.gain.exponentialRampToValueAtTime(0.001, dropTime + 0.05);
  riserOsc.connect(riserFilter);
  riserFilter.connect(riserGain);
  riserGain.connect(reverb);
  riserGain.connect(master);
  riserOsc.start(startAt);
  riserOsc.stop(dropTime + 0.08);

  const playKick = (t: number, punch = 1) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.85 * punch, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.3);
  };

  const playBass = (t: number, freq: number, dur: number) => {
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    sub.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cfg.bpm > 135 ? 320 : 240, t);
    g.gain.setValueAtTime(0.48, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(lp);
    sub.connect(lp);
    lp.connect(g);
    g.connect(master);
    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + 0.03);
    sub.stop(t + dur + 0.03);
  };

  const playCowbell = (t: number, freq: number, gainAmt = 0.26) => {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc1.type = 'square';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 1.498, t); // authentic cowbell detuned fifth
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq * 1.4, t);
    bp.Q.value = 3.2;
    g.gain.setValueAtTime(gainAmt, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc1.connect(bp);
    osc2.connect(bp);
    bp.connect(g);
    g.connect(master);
    g.connect(reverb);
    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + 0.25);
    osc2.stop(t + 0.25);
  };

  const playSnare = (t: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1700, t);
    hp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    g.connect(reverb);
    src.start(t);
    src.stop(t + 0.18);
  };

  const playHat = (t: number, loud = false) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7200, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(loud ? 0.17 : 0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (loud ? 0.07 : 0.04));
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.08);
  };

  for (let i = 0; i < totalSteps; i++) {
    const t = startAt + i * stepDur;
    const stepInBar = i % 16;
    const isAfterDrop = t >= dropTime - 0.01;

    // Intro muted cowbell tease
    if (!isAfterDrop) {
      if (stepInBar % 4 === 0 && cfg.cowbellNotes[stepInBar] > 0) {
        playCowbell(t, cfg.cowbellNotes[stepInBar], 0.12);
      }
      if (stepInBar % 2 === 0 && t > dropTime - beatDur * 1.5) {
        playHat(t, true);
      }
      continue;
    }

    // Main Phonk Drop groove
    const isKick =
      stepInBar === 0 ||
      stepInBar === 6 ||
      stepInBar === 10 ||
      (cfg.bpm > 135 && stepInBar === 14);
    if (isKick) {
      playKick(t, stepInBar === 0 ? 1.15 : 0.92);
    }

    if (stepInBar === 4 || stepInBar === 12) {
      playSnare(t);
    }

    // Rolling Memphis trap hi-hats
    if (stepInBar % 2 === 0 || stepInBar === 11 || stepInBar === 15) {
      playHat(t, stepInBar === 15);
    }

    const bassNote = cfg.bassNotes[stepInBar];
    if (bassNote > 0) {
      playBass(t, bassNote, stepDur * 2.8);
    }

    const bellNote = cfg.cowbellNotes[stepInBar];
    if (bellNote > 0) {
      playCowbell(t, bellNote, stepInBar === 0 ? 0.3 : 0.22);
    }
  }
}

interface EmberParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  scale: number,
  offsetX: number,
  offsetY: number,
  rotateRad: number
) {
  const imgRatio = img.width / Math.max(1, img.height);
  const canvasRatio = w / h;
  let drawW = w;
  let drawH = h;
  if (imgRatio > canvasRatio) {
    drawH = h;
    drawW = h * imgRatio;
  } else {
    drawW = w;
    drawH = w / imgRatio;
  }
  ctx.save();
  ctx.translate(w / 2 + offsetX, h / 2 + offsetY);
  ctx.rotate(rotateRad);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) break;
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

export function getPhonkStyleMeta(style: PhonkStyle) {
  return PHONK_CONFIGS[style];
}

export async function generatePhonkEditVideo(options: PhonkVideoOptions): Promise<PhonkVideoResult> {
  const { images, hookTitle, ctaLine, brandLabel, style, durationSec, onProgress, signal } = options;
  if (!images.length) {
    throw new Error('Kamida 1 ta rasm yuklang.');
  }

  onProgress?.(4, 'Rasmlar tayyorlanmoqda...');
  const loadedImages = await Promise.all(images.slice(0, 6).map(loadImage));

  const W = 720;
  const H = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas qo‘llab-quvvatlanmaydi.');

  // Offscreen buffer for RGB chromatic aberration split
  const fxCanvas = document.createElement('canvas');
  fxCanvas.width = W;
  fxCanvas.height = H;
  const fxCtx = fxCanvas.getContext('2d');

  const cfg = PHONK_CONFIGS[style];
  const { mimeType, extension } = pickSupportedMimeType();

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error('Brauzerda audio sintez (Web Audio API) mavjud emas.');
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  const dest = audioCtx.createMediaStreamDestination();

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 3_600_000,
    audioBitsPerSecond: 128_000,
  });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const particles: EmberParticle[] = Array.from({ length: 34 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: 1.5 + Math.random() * 3.2,
    vy: 35 + Math.random() * 90,
    vx: (Math.random() - 0.5) * 32,
    alpha: 0.25 + Math.random() * 0.65,
  }));

  const beatDur = 60 / cfg.bpm;
  const dropTimeSec = cfg.dropBeat * beatDur;

  const hookText = (hookTitle || 'YANGI MAHSULOT').trim().toUpperCase();
  const ctaText = (ctaLine || '').trim();
  const brandText = (brandLabel || '').trim();

  const stopRecordingPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType.split(';')[0] || 'video/webm' }));
    };
    recorder.onerror = () => reject(new Error('Videoni yozishda xatolik yuz berdi.'));
  });

  if (signal?.aborted) {
    await audioCtx.close().catch(() => {});
    throw new Error('Video yaratish bekor qilindi.');
  }

  onProgress?.(10, `${cfg.label} (${cfg.bpm} BPM) montaj qilinmoqda...`);
  const audioStart = audioCtx.currentTime + 0.06;
  schedulePhonkTrack(audioCtx, dest, cfg, durationSec, audioStart);
  recorder.start(100);

  const startedAt = performance.now();

  await new Promise<void>((resolve, reject) => {
    let lastTick = startedAt;
    const render = (now: number) => {
      if (signal?.aborted) {
        recorder.stop();
        reject(new Error('Video yaratish bekor qilindi.'));
        return;
      }

      const elapsed = (now - startedAt) / 1000;
      const dt = Math.min(0.08, (now - lastTick) / 1000);
      lastTick = now;

      if (elapsed >= durationSec) {
        onProgress?.(98, 'Video yakunlanmoqda...');
        recorder.stop();
        resolve();
        return;
      }

      const pct = Math.min(97, Math.round(10 + (elapsed / durationSec) * 87));
      onProgress?.(pct, elapsed < dropTimeSec ? 'Intro + build-up...' : 'Phonk drop montaj...');

      const beatFloat = elapsed / beatDur;
      const beatIndex = Math.floor(beatFloat);
      const beatPhase = beatFloat - beatIndex;
      const isDropped = elapsed >= dropTimeSec;

      // Exponential beat punch
      const punch = isDropped ? Math.exp(-beatPhase * 6.5) : Math.exp(-beatPhase * 8) * 0.25;
      const dropImpact = isDropped ? Math.exp(-(elapsed - dropTimeSec) * 4.5) : 0;

      // Pick photo + dynamic cut angle per 2 beats after drop
      const cutIndex = isDropped ? Math.floor((elapsed - dropTimeSec) / (beatDur * 2)) : 0;
      const img = loadedImages[cutIndex % loadedImages.length];

      // Alternate crop style for single-photo edits so it feels like a real multi-cut edit
      const camModes = [
        { panX: 0, panY: 0, zoomBase: 1.08, tilt: 0 },
        { panX: -28, panY: -22, zoomBase: 1.24, tilt: -0.025 },
        { panX: 30, panY: 16, zoomBase: 1.18, tilt: 0.028 },
        { panX: 0, panY: 32, zoomBase: 1.3, tilt: -0.015 },
      ];
      const cam = isDropped ? camModes[cutIndex % camModes.length] : camModes[0];

      const kenBurns = (elapsed / durationSec) * 0.14;
      const scale = cam.zoomBase + kenBurns + punch * (isDropped ? 0.12 : 0.03) + dropImpact * 0.14;
      const shakeAmt = isDropped ? punch * cfg.shakeStrength + dropImpact * 22 : 0;
      const shakeX = Math.sin(elapsed * 73) * shakeAmt + cam.panX;
      const shakeY = Math.cos(elapsed * 59) * shakeAmt + cam.panY;
      const rot = cam.tilt + (isDropped ? Math.sin(beatFloat * Math.PI) * 0.022 * punch : 0);

      // Base image draw
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.filter = isDropped
        ? `contrast(${(1.16 + punch * 0.22).toFixed(2)}) saturate(${(1.18 + punch * 0.25).toFixed(2)}) brightness(${(0.92 + dropImpact * 0.35 + punch * 0.1).toFixed(2)})`
        : `contrast(1.12) saturate(0.85) brightness(${(0.45 + (elapsed / dropTimeSec) * 0.42).toFixed(2)})`;
      drawCoverImage(ctx, img, W, H, scale, shakeX, shakeY, rot);
      ctx.restore();

      // RGB Chromatic Aberration Glitch Split on drops / heavy beats
      if (fxCtx && isDropped && (punch > 0.32 || dropImpact > 0.15)) {
        const shift = (punch * cfg.rgbSplitStrength + dropImpact * 18);
        fxCtx.clearRect(0, 0, W, H);
        fxCtx.drawImage(canvas, 0, 0);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = Math.min(0.45, punch * 0.35 + dropImpact * 0.35);
        ctx.drawImage(fxCanvas, shift, 0);
        ctx.drawImage(fxCanvas, -shift, 0);
        ctx.restore();
      }

      // Animated diagonal light leak sweep
      const leakX = ((elapsed * 260) % (W + 460)) - 230;
      const leak = ctx.createLinearGradient(leakX - 180, 0, leakX + 180, H);
      leak.addColorStop(0, 'rgba(0,0,0,0)');
      leak.addColorStop(0.5, isDropped ? `${cfg.accent}28` : `${cfg.accent}12`);
      leak.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = leak;
      ctx.fillRect(0, 0, W, H);

      // Dark cinematic top/bottom vignette scrim for text contrast
      const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.18, W / 2, H / 2, H * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, `rgba(0,0,0,${(0.68 - punch * 0.12).toFixed(2)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      const botGrad = ctx.createLinearGradient(0, H * 0.62, 0, H);
      botGrad.addColorStop(0, 'rgba(0,0,0,0)');
      botGrad.addColorStop(1, 'rgba(0,0,0,0.82)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, H * 0.62, W, H * 0.38);

      // Drifting ember particles
      ctx.save();
      for (const p of particles) {
        p.y -= p.vy * dt * (isDropped ? 1 + punch * 1.4 : 0.45);
        p.x += p.vx * dt;
        if (p.y < -20) {
          p.y = H + 10;
          p.x = Math.random() * W;
        }
        ctx.fillStyle = p.alpha > 0.55 ? cfg.accent : '#ffffff';
        ctx.globalAlpha = p.alpha * (isDropped ? 0.85 : 0.35);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 + punch * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Subtle cinema flash + shockwave ring right on the bass drop
      if (dropImpact > 0.04) {
        ctx.save();
        ctx.fillStyle = `rgba(255,255,255,${(dropImpact * 0.65).toFixed(2)})`;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = cfg.accent;
        ctx.lineWidth = 6 + dropImpact * 14;
        ctx.globalAlpha = dropImpact * 0.7;
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, 120 + (1 - dropImpact) * 520, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Film scanlines texture
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      for (let y = 0; y < H; y += 6) {
        ctx.fillRect(0, y, W, 1);
      }
      ctx.restore();

      // Brand header badge
      if (brandText) {
        ctx.save();
        ctx.font = '700 22px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        const bw = Math.min(W - 80, ctx.measureText(brandText.toUpperCase()).width + 44);
        const bx = (W - bw) / 2;
        const by = 82;
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
        ctx.strokeStyle = `${cfg.accent}bb`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 46, 999);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(brandText.toUpperCase(), W / 2, by + 31);
        ctx.restore();
      }

      // Beat-synced kinetic Hook Title
      const showHook = elapsed >= 0.25 && elapsed < durationSec - 2.3;
      if (showHook && hookText) {
        ctx.save();
        const titleScale = isDropped ? 1 + punch * 0.09 + dropImpact * 0.25 : 0.94 + (elapsed / dropTimeSec) * 0.08;
        ctx.translate(W / 2, isDropped ? H * 0.76 : H * 0.52);
        ctx.scale(titleScale, titleScale);
        ctx.font = '900 66px system-ui, -apple-system, Impact, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lines = wrapTextLines(ctx, hookText, W - 96, 2);
        const lineH = 74;
        const startY = -((lines.length - 1) * lineH) / 2;
        lines.forEach((line, idx) => {
          const ly = startY + idx * lineH;
          ctx.lineWidth = 12;
          ctx.strokeStyle = 'rgba(0,0,0,0.88)';
          ctx.strokeText(line, 0, ly);
          ctx.shadowColor = cfg.accent;
          ctx.shadowBlur = isDropped ? 24 : 10;
          ctx.fillStyle = idx === 0 ? '#ffffff' : cfg.accent;
          ctx.fillText(line, 0, ly);
        });
        ctx.restore();
      }

      // Outro CTA slam in the final 2.8 seconds
      if (ctaText && elapsed >= durationSec - 2.8) {
        const outroT = Math.min(1, (elapsed - (durationSec - 2.8)) / 0.35);
        ctx.save();
        ctx.globalAlpha = outroT;
        ctx.translate(W / 2, H * 0.75 + (1 - outroT) * 28);
        ctx.font = '800 44px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lines = wrapTextLines(ctx, ctaText, W - 110, 2);
        const lineH = 54;
        const startY = -((lines.length - 1) * lineH) / 2;
        lines.forEach((line, idx) => {
          const ly = startY + idx * lineH;
          ctx.lineWidth = 10;
          ctx.strokeStyle = 'rgba(0,0,0,0.88)';
          ctx.strokeText(line, 0, ly);
          ctx.shadowColor = cfg.accent2;
          ctx.shadowBlur = 18;
          ctx.fillStyle = '#ffffff';
          ctx.fillText(line, 0, ly);
        });
        ctx.restore();
      }

      // Bottom audio-reactive bar + progress line
      const barCount = 16;
      const barW = 12;
      const barGap = 8;
      const totalBW = barCount * barW + (barCount - 1) * barGap;
      const startBX = (W - totalBW) / 2;
      ctx.save();
      for (let i = 0; i < barCount; i++) {
        const wave = Math.abs(Math.sin(elapsed * 12 + i * 0.7));
        const bh = isDropped ? 12 + (wave * 34 + punch * 38) : 6 + wave * 10;
        ctx.fillStyle = i % 2 === 0 ? cfg.accent : '#ffffff';
        ctx.globalAlpha = 0.85;
        ctx.fillRect(startBX + i * (barW + barGap), H - 72 - bh, barW, bh);
      }
      ctx.restore();

      const progress = Math.min(1, elapsed / durationSec);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(0, H - 10, W, 10);
      ctx.fillStyle = cfg.accent;
      ctx.fillRect(0, H - 10, W * progress, 10);

      // Final fade to black
      if (elapsed > durationSec - 0.55) {
        const fade = Math.min(1, (elapsed - (durationSec - 0.55)) / 0.55);
        ctx.fillStyle = `rgba(0,0,0,${fade.toFixed(2)})`;
        ctx.fillRect(0, 0, W, H);
      }

      requestAnimationFrame(render);
    };

    requestAnimationFrame(render);
  });

  const blob = await stopRecordingPromise;
  await audioCtx.close().catch(() => {});
  const url = URL.createObjectURL(blob);
  onProgress?.(100, 'Video tayyor!');

  return {
    blob,
    url,
    mimeType: blob.type || mimeType.split(';')[0] || 'video/webm',
    extension,
    durationSec,
    sizeBytes: blob.size,
  };
}
