import { getVideoTemplate, type TemplateFrameMode, type VideoTemplateId } from './videoTemplates';

export type PhonkStyle =
  | 'ozon_trend'
  | 'tiktok_viral'
  | 'deep_house'
  | 'brazil_phonk'
  | 'acoustic_soft'
  | 'retro_wave'
  | 'chill'
  | 'cinematic'
  | 'dj'
  | 'drift'
  | 'slowed'
  | 'hard';

export type TransitionType =
  | 'auto'
  | 'crosszoom'
  | 'whip'
  | 'iris'
  | 'dissolve'
  | 'flashcut'
  | 'zoomout'
  | 'slideup'
  | 'spinzoom';

export interface MediaClipInput {
  kind: 'image' | 'video';
  src: string; // data URL for image, blob URL for video
  durationSec?: number; // real duration for video clips
  audioBuffer?: AudioBuffer | null; // optional extracted audio for clip
  name?: string;
}

export interface CustomAudioOption {
  buffer: AudioBuffer;
  startSec: number;
  volume?: number;
}

export interface ReferenceVideoTemplate {
  durationSec: number;
  cutTimesSec: number[];
  accentColor: string;
  accentColor2: string;
  brightness: number; // 0.6..1.3
  suggestedStyle: PhonkStyle;
  energyLevel: number; // 0..1
  audioBuffer?: AudioBuffer | null;
  fileName: string;
}

export interface PhonkVideoOptions {
  images: string[]; // data URLs (1..6) - kept for backwards compatibility
  mediaClips?: MediaClipInput[]; // optional mixed video+photo clips (videos play in FULL!)
  keepClipAudio?: boolean; // mix original audio from uploaded video clips
  hookTitle: string;
  ctaLine: string;
  brandLabel?: string;
  style: PhonkStyle;
  transition?: TransitionType;
  durationSec: number;
  templateId?: VideoTemplateId | null;
  customAudio?: CustomAudioOption | null;
  referenceTemplate?: ReferenceVideoTemplate | null;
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

export interface MusicStyleConfig {
  bpm: number;
  label: string;
  shortDesc: string;
  accent: string;
  accent2: string;
  cowbellNotes: number[];
  bassNotes: number[];
  reverbMix: number;
  shakeStrength: number;
  rgbSplitStrength: number;
  dropBeat: number;
  mood: 'calm' | 'club' | 'phonk';
  transitionDur: number;
}

const PHONK_CONFIGS: Record<PhonkStyle, MusicStyleConfig> = {
  ozon_trend: {
    bpm: 118,
    label: 'Ozon / Promo Trend',
    shortDesc: 'Yorqin, zamonaviy reklama ritmi',
    accent: '#005bff',
    accent2: '#f91155',
    cowbellNotes: [523.25, 0, 659.25, 0, 783.99, 0, 659.25, 0, 587.33, 0, 698.46, 0, 880.0, 0, 783.99, 0],
    bassNotes: [65.41, 0, 0, 65.41, 0, 0, 73.42, 0, 58.27, 0, 0, 58.27, 0, 0, 87.31, 0],
    reverbMix: 0.26,
    shakeStrength: 7,
    rgbSplitStrength: 3,
    dropBeat: 2,
    mood: 'club',
    transitionDur: 0.5,
  },
  tiktok_viral: {
    bpm: 124,
    label: 'Viral Reels Beat',
    shortDesc: 'Trend, quvnoq, tez ilashadi',
    accent: '#22d3ee',
    accent2: '#f43f5e',
    cowbellNotes: [587.33, 0, 587.33, 659.25, 0, 523.25, 0, 440.0, 523.25, 0, 523.25, 659.25, 0, 783.99, 659.25, 0],
    bassNotes: [73.42, 0, 73.42, 0, 65.41, 0, 55.0, 0, 65.41, 0, 65.41, 0, 82.41, 0, 73.42, 0],
    reverbMix: 0.24,
    shakeStrength: 10,
    rgbSplitStrength: 5,
    dropBeat: 2,
    mood: 'club',
    transitionDur: 0.44,
  },
  deep_house: {
    bpm: 122,
    label: 'Deep House Night',
    shortDesc: 'Silliq, hashamatli tungi vibe',
    accent: '#38bdf8',
    accent2: '#818cf8',
    cowbellNotes: [392.0, 0, 0, 466.16, 0, 523.25, 0, 392.0, 349.23, 0, 0, 440.0, 0, 523.25, 0, 349.23],
    bassNotes: [49.0, 0, 49.0, 0, 49.0, 0, 55.0, 0, 43.65, 0, 43.65, 0, 55.0, 0, 49.0, 0],
    reverbMix: 0.4,
    shakeStrength: 6,
    rgbSplitStrength: 2,
    dropBeat: 4,
    mood: 'club',
    transitionDur: 0.56,
  },
  brazil_phonk: {
    bpm: 136,
    label: 'Brazilian Phonk',
    shortDesc: 'Viral funk-phonk energiya',
    accent: '#10b981',
    accent2: '#facc15',
    cowbellNotes: [659.25, 0, 659.25, 783.99, 659.25, 622.25, 0, 523.25, 659.25, 0, 783.99, 880.0, 783.99, 0, 659.25, 0],
    bassNotes: [65.41, 0, 65.41, 0, 0, 65.41, 77.78, 0, 58.27, 0, 58.27, 0, 0, 77.78, 65.41, 0],
    reverbMix: 0.18,
    shakeStrength: 18,
    rgbSplitStrength: 10,
    dropBeat: 4,
    mood: 'phonk',
    transitionDur: 0.38,
  },
  acoustic_soft: {
    bpm: 88,
    label: 'Yumshoq Akustik',
    shortDesc: 'Sokin, iliq, pishiriq va oilaviy',
    accent: '#fbbf24',
    accent2: '#fed7aa',
    cowbellNotes: [329.63, 0, 392.0, 0, 493.88, 0, 392.0, 0, 293.66, 0, 369.99, 0, 440.0, 0, 369.99, 0],
    bassNotes: [82.41, 0, 0, 0, 82.41, 0, 0, 0, 73.42, 0, 0, 0, 73.42, 0, 0, 0],
    reverbMix: 0.58,
    shakeStrength: 0,
    rgbSplitStrength: 0,
    dropBeat: 1,
    mood: 'calm',
    transitionDur: 0.74,
  },
  retro_wave: {
    bpm: 110,
    label: 'Synthwave Retro',
    shortDesc: 'Nostalgik neon 80-yillar trendi',
    accent: '#ec4899',
    accent2: '#22d3ee',
    cowbellNotes: [440.0, 523.25, 659.25, 523.25, 440.0, 523.25, 659.25, 783.99, 392.0, 493.88, 587.33, 493.88, 349.23, 440.0, 523.25, 659.25],
    bassNotes: [55.0, 0, 55.0, 0, 55.0, 0, 55.0, 0, 49.0, 0, 49.0, 0, 43.65, 0, 43.65, 0],
    reverbMix: 0.44,
    shakeStrength: 7,
    rgbSplitStrength: 4,
    dropBeat: 2,
    mood: 'club',
    transitionDur: 0.52,
  },
  chill: {
    bpm: 82,
    label: 'Sokin Lo-Fi',
    shortDesc: 'Yumshoq, sokin, estetik',
    accent: '#fbbf24',
    accent2: '#fde68a',
    cowbellNotes: [261.63, 0, 329.63, 0, 392.0, 0, 329.63, 0, 293.66, 0, 349.23, 0, 440.0, 0, 349.23, 0],
    bassNotes: [65.41, 0, 0, 0, 65.41, 0, 0, 0, 73.42, 0, 0, 0, 73.42, 0, 0, 0],
    reverbMix: 0.55,
    shakeStrength: 0,
    rgbSplitStrength: 0,
    dropBeat: 2,
    mood: 'calm',
    transitionDur: 0.72,
  },
  cinematic: {
    bpm: 96,
    label: 'Kino Elegant',
    shortDesc: 'Premium, iliq, hashamatli',
    accent: '#e2c275',
    accent2: '#ffffff',
    cowbellNotes: [293.66, 0, 0, 0, 349.23, 0, 0, 0, 440.0, 0, 0, 0, 392.0, 0, 0, 0],
    bassNotes: [55.0, 0, 0, 0, 0, 0, 0, 0, 65.41, 0, 0, 0, 0, 0, 0, 0],
    reverbMix: 0.65,
    shakeStrength: 2,
    rgbSplitStrength: 0,
    dropBeat: 3,
    mood: 'calm',
    transitionDur: 0.78,
  },
  dj: {
    bpm: 126,
    label: 'DJ Club / House',
    shortDesc: 'Sho‘x, klub, energiyali',
    accent: '#38bdf8',
    accent2: '#f472b6',
    cowbellNotes: [440.0, 0, 523.25, 0, 659.25, 0, 523.25, 0, 392.0, 0, 493.88, 0, 587.33, 0, 493.88, 0],
    bassNotes: [55.0, 0, 55.0, 0, 55.0, 0, 55.0, 0, 49.0, 0, 49.0, 0, 61.74, 0, 61.74, 0],
    reverbMix: 0.28,
    shakeStrength: 10,
    rgbSplitStrength: 5,
    dropBeat: 4,
    mood: 'club',
    transitionDur: 0.45,
  },
  drift: {
    bpm: 130,
    label: 'Drift Phonk',
    shortDesc: 'Tez ritm, cowbell, drop',
    accent: '#f59e0b',
    accent2: '#ef4444',
    cowbellNotes: [523.25, 0, 523.25, 622.25, 523.25, 0, 493.88, 0, 466.16, 0, 523.25, 0, 622.25, 698.46, 622.25, 0],
    bassNotes: [65.41, 0, 0, 65.41, 0, 0, 61.74, 0, 58.27, 0, 0, 58.27, 0, 0, 77.78, 0],
    reverbMix: 0.22,
    shakeStrength: 15,
    rgbSplitStrength: 9,
    dropBeat: 4,
    mood: 'phonk',
    transitionDur: 0.42,
  },
  slowed: {
    bpm: 98,
    label: 'Slowed + Reverb',
    shortDesc: 'Chuqur bas, atmosferali',
    accent: '#a855f7',
    accent2: '#38bdf8',
    cowbellNotes: [392.0, 0, 0, 466.16, 392.0, 0, 369.99, 0, 349.23, 0, 392.0, 0, 466.16, 0, 523.25, 0],
    bassNotes: [49.0, 0, 0, 0, 49.0, 0, 0, 0, 46.25, 0, 0, 0, 58.27, 0, 0, 0],
    reverbMix: 0.48,
    shakeStrength: 10,
    rgbSplitStrength: 7,
    dropBeat: 3,
    mood: 'phonk',
    transitionDur: 0.62,
  },
  hard: {
    bpm: 142,
    label: 'Hard Drop',
    shortDesc: 'Kuchli bas, dinamik edit',
    accent: '#ef4444',
    accent2: '#facc15',
    cowbellNotes: [587.33, 587.33, 0, 698.46, 587.33, 0, 554.37, 587.33, 523.25, 0, 587.33, 698.46, 783.99, 0, 698.46, 0],
    bassNotes: [73.42, 0, 73.42, 0, 0, 73.42, 69.3, 0, 65.41, 0, 65.41, 0, 87.31, 0, 73.42, 0],
    reverbMix: 0.16,
    shakeStrength: 20,
    rgbSplitStrength: 12,
    dropBeat: 4,
    mood: 'phonk',
    transitionDur: 0.38,
  },
};

export function getPhonkStyleMeta(style: PhonkStyle): MusicStyleConfig {
  return PHONK_CONFIGS[style];
}

export function getTrendMusicStyles(): PhonkStyle[] {
  return ['ozon_trend', 'tiktok_viral', 'deep_house', 'brazil_phonk', 'acoustic_soft', 'retro_wave'];
}

export function getAllMusicStyles(): PhonkStyle[] {
  return [
    'ozon_trend',
    'tiktok_viral',
    'deep_house',
    'brazil_phonk',
    'acoustic_soft',
    'retro_wave',
    'chill',
    'cinematic',
    'dj',
    'drift',
    'slowed',
    'hard',
  ];
}

export async function decodeAudioFromFile(file: File): Promise<AudioBuffer> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Brauzerda audio dekoder (Web Audio API) mavjud emas.');
  }
  const ab = await file.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(ab.slice(0));
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function detectBeatTimesFromAudio(
  buffer: AudioBuffer,
  startSec: number,
  durationSec: number
): number[] {
  const sr = buffer.sampleRate;
  const ch0 = buffer.getChannelData(0);
  const startSample = Math.max(0, Math.floor(startSec * sr));
  const endSample = Math.min(ch0.length, Math.floor((startSec + durationSec) * sr));
  if (endSample - startSample < sr * 0.5) return [];

  const winSize = Math.floor(sr * 0.05); // 50ms windows
  const energies: number[] = [];
  for (let i = startSample; i < endSample - winSize; i += winSize) {
    let sum = 0;
    for (let j = 0; j < winSize; j += 4) {
      const v = ch0[i + j];
      sum += v * v;
    }
    energies.push(Math.sqrt(sum / (winSize / 4)));
  }

  const avg = energies.reduce((a, b) => a + b, 0) / Math.max(1, energies.length);
  const peaks: number[] = [];
  let lastPeakTime = -1;
  for (let k = 1; k < energies.length - 1; k++) {
    const t = k * 0.05;
    if (
      energies[k] > avg * 1.28 &&
      energies[k] >= energies[k - 1] &&
      energies[k] >= energies[k + 1] &&
      t - lastPeakTime >= 0.36
    ) {
      peaks.push(t);
      lastPeakTime = t;
    }
  }
  return peaks;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

export async function analyzeReferenceVideo(file: File): Promise<ReferenceVideoTemplate> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Namuna videoni o‘qib bo‘lmadi. MP4 yoki WEBM yuklang.'));
      video.src = objectUrl;
    });

    const totalDur = Math.max(2, Math.min(180, Number.isFinite(video.duration) ? video.duration : 15));
    const analyzeSpan = Math.min(totalDur, 60);
    const sampleCount = Math.min(24, Math.max(8, Math.round(analyzeSpan * 0.6)));
    const step = analyzeSpan / sampleCount;

    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    let prevPixels: Uint8ClampedArray | null = null;
    const cutTimesSec: number[] = [];

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumLum = 0;
    let samplePixelsCount = 0;
    let totalMotion = 0;

    for (let i = 0; i < sampleCount; i++) {
      const targetT = Math.min(totalDur - 0.05, i * step + 0.05);
      await new Promise<void>((resolve) => {
        const done = () => {
          video.removeEventListener('seeked', done);
          resolve();
        };
        video.addEventListener('seeked', done);
        video.currentTime = Math.max(0, targetT);
        window.setTimeout(done, 450);
      });

      if (!ctx) continue;
      ctx.drawImage(video, 0, 0, c.width, c.height);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;

      let frameDiff = 0;
      let checked = 0;
      for (let p = 0; p < data.length; p += 16) {
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        sumLum += lum;
        // Favor saturated pixels for accent extraction
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        if (maxC - minC > 28 && lum > 0.18 && lum < 0.88) {
          sumR += r;
          sumG += g;
          sumB += b;
          samplePixelsCount++;
        }
        if (prevPixels) {
          frameDiff +=
            Math.abs(r - prevPixels[p]) +
            Math.abs(g - prevPixels[p + 1]) +
            Math.abs(b - prevPixels[p + 2]);
          checked++;
        }
      }

      if (prevPixels && checked > 0) {
        const avgDiff = frameDiff / checked / 765; // 0..1
        totalMotion += avgDiff;
        if (avgDiff > 0.16) {
          const lastCut = cutTimesSec[cutTimesSec.length - 1] ?? -1;
          if (targetT - lastCut >= 0.8) {
            cutTimesSec.push(Number(targetT.toFixed(2)));
          }
        }
      }
      prevPixels = new Uint8ClampedArray(data);
    }

    const avgBrightness = Math.max(
      0.7,
      Math.min(1.25, 0.72 + (sumLum / Math.max(1, sampleCount * (96 * 96 / 4))) * 0.6)
    );
    const avgMotion = totalMotion / Math.max(1, sampleCount - 1);
    const energyLevel = Math.min(1, avgMotion * 3.8);

    const accentColor =
      samplePixelsCount > 20
        ? rgbToHex(sumR / samplePixelsCount, sumG / samplePixelsCount, sumB / samplePixelsCount)
        : avgBrightness > 0.98
          ? '#fbbf24'
          : '#38bdf8';

    const accentColor2 =
      samplePixelsCount > 20
        ? rgbToHex(
            (sumR / samplePixelsCount) * 0.7 + 255 * 0.3,
            (sumG / samplePixelsCount) * 0.7 + 255 * 0.3,
            (sumB / samplePixelsCount) * 0.7 + 255 * 0.3
          )
        : '#ffffff';

    const suggestedStyle: PhonkStyle =
      cutTimesSec.length >= 6 || energyLevel > 0.62
        ? 'drift'
        : cutTimesSec.length >= 3 || energyLevel > 0.38
          ? 'dj'
          : avgBrightness > 1.0
            ? 'chill'
            : 'cinematic';

    // Try extracting audio track from reference video if browser supports decoding it
    let audioBuffer: AudioBuffer | null = null;
    try {
      audioBuffer = await decodeAudioFromFile(file);
    } catch {
      audioBuffer = null;
    }

    return {
      durationSec: Math.round(totalDur),
      cutTimesSec,
      accentColor,
      accentColor2,
      brightness: avgBrightness,
      suggestedStyle,
      energyLevel,
      audioBuffer,
      fileName: file.name,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Rasmni video uchun o‘qib bo‘lmadi.'));
    img.src = src;
  });
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - x, 3);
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

function scheduleCustomAudioSlice(
  ctx: AudioContext,
  destination: AudioNode,
  option: CustomAudioOption,
  durationSec: number,
  startAt: number
): void {
  const src = ctx.createBufferSource();
  src.buffer = option.buffer;
  const maxOffset = Math.max(0, option.buffer.duration - 0.5);
  const safeOffset = Math.min(Math.max(0, option.startSec), maxOffset);
  const playDur = Math.min(durationSec, Math.max(0.2, option.buffer.duration - safeOffset));

  const gain = ctx.createGain();
  const vol = option.volume ?? 0.92;
  gain.gain.setValueAtTime(0.001, startAt);
  gain.gain.linearRampToValueAtTime(vol, startAt + 0.28);
  gain.gain.setValueAtTime(vol, startAt + Math.max(0.35, playDur - 0.7));
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + playDur);

  src.connect(gain);
  gain.connect(destination);
  src.start(startAt, safeOffset, playDur);
}

function scheduleSynthesizedTrack(
  ctx: AudioContext,
  destination: AudioNode,
  cfg: MusicStyleConfig,
  durationSec: number,
  startAt: number
): void {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, startAt);
  master.gain.linearRampToValueAtTime(cfg.mood === 'calm' ? 0.65 : 0.85, startAt + 0.2);
  master.gain.setValueAtTime(cfg.mood === 'calm' ? 0.65 : 0.85, startAt + Math.max(0.3, durationSec - 0.8));
  master.gain.exponentialRampToValueAtTime(0.001, startAt + durationSec);

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = cfg.mood === 'calm' ? -18 : -12;
  comp.ratio.value = cfg.mood === 'calm' ? 4 : 8;

  const reverb = ctx.createConvolver();
  reverb.buffer = createImpulseBuffer(ctx, cfg.reverbMix > 0.4 ? 2.2 : 1.0, cfg.mood === 'calm' ? 2.2 : 2.8);
  const reverbGain = ctx.createGain();
  reverbGain.gain.value = cfg.reverbMix;

  if (cfg.mood === 'phonk') {
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDistortionCurve(cfg.bpm > 135 ? 24 : 16);
    shaper.oversample = '2x';
    master.connect(shaper);
    shaper.connect(comp);
  } else {
    master.connect(comp);
  }
  comp.connect(destination);
  reverb.connect(reverbGain);
  reverbGain.connect(comp);

  const noiseBuf = createNoiseBuffer(ctx, 0.25);
  const beatDur = 60 / cfg.bpm;
  const stepDur = beatDur / 4;
  const totalSteps = Math.floor(durationSec / stepDur);
  const dropTime = startAt + cfg.dropBeat * beatDur;

  const playWarmPad = (t: number, freq: number, dur: number, vol = 0.14) => {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 1.5, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cfg.mood === 'calm' ? 920 : 1600, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.35, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(g);
    g.connect(master);
    g.connect(reverb);
    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.05);
    osc2.stop(t + dur + 0.05);
  };

  const playKick = (t: number, punch = 1, soft = false) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(soft ? 105 : 150, t);
    osc.frequency.exponentialRampToValueAtTime(soft ? 46 : 42, t + 0.14);
    g.gain.setValueAtTime((soft ? 0.42 : 0.85) * punch, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (soft ? 0.24 : 0.28));
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.32);
  };

  const playBass = (t: number, freq: number, dur: number) => {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = cfg.mood === 'calm' ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cfg.mood === 'club' ? 420 : 260, t);
    g.gain.setValueAtTime(cfg.mood === 'calm' ? 0.28 : 0.46, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  };

  const playCowbellOrSynth = (t: number, freq: number, gainAmt = 0.24) => {
    if (cfg.mood === 'calm') {
      playWarmPad(t, freq, stepDur * 5, gainAmt * 0.6);
      return;
    }
    if (cfg.mood === 'club') {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, t);
      lp.frequency.exponentialRampToValueAtTime(600, t + 0.2);
      g.gain.setValueAtTime(gainAmt * 0.72, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(lp);
      lp.connect(g);
      g.connect(master);
      g.connect(reverb);
      osc.start(t);
      osc.stop(t + 0.26);
      return;
    }
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc1.type = 'square';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 1.498, t);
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

  const playHat = (t: number, loud = false) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(cfg.mood === 'calm' ? 5400 : 7200, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(loud ? 0.14 : 0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (loud ? 0.08 : 0.04));
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.09);
  };

  for (let i = 0; i < totalSteps; i++) {
    const t = startAt + i * stepDur;
    const stepInBar = i % 16;
    const isAfterDrop = t >= dropTime - 0.01;

    if (cfg.mood === 'calm') {
      if (stepInBar === 0 || stepInBar === 8) playKick(t, 0.75, true);
      if (stepInBar % 4 === 2) playHat(t, false);
      const b = cfg.bassNotes[stepInBar];
      if (b > 0) playBass(t, b, stepDur * 7);
      const n = cfg.cowbellNotes[stepInBar];
      if (n > 0) playCowbellOrSynth(t, n, 0.18);
      continue;
    }

    if (!isAfterDrop) {
      if (stepInBar % 4 === 0 && cfg.cowbellNotes[stepInBar] > 0) {
        playCowbellOrSynth(t, cfg.cowbellNotes[stepInBar], 0.12);
      }
      continue;
    }

    if (cfg.mood === 'club') {
      // Classic DJ four-on-the-floor house groove
      if (stepInBar % 4 === 0) playKick(t, 1.05, false);
      if (stepInBar % 4 === 2) playHat(t, true);
      const b = cfg.bassNotes[stepInBar];
      if (b > 0) playBass(t, b, stepDur * 2.2);
      const n = cfg.cowbellNotes[stepInBar];
      if (n > 0) playCowbellOrSynth(t, n, 0.22);
    } else {
      const isKick = stepInBar === 0 || stepInBar === 6 || stepInBar === 10 || (cfg.bpm > 135 && stepInBar === 14);
      if (isKick) playKick(t, stepInBar === 0 ? 1.15 : 0.92, false);
      if (stepInBar % 2 === 0 || stepInBar === 11 || stepInBar === 15) playHat(t, stepInBar === 15);
      const b = cfg.bassNotes[stepInBar];
      if (b > 0) playBass(t, b, stepDur * 2.8);
      const n = cfg.cowbellNotes[stepInBar];
      if (n > 0) playCowbellOrSynth(t, n, stepInBar === 0 ? 0.28 : 0.21);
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

type DrawableMedia = HTMLImageElement | HTMLVideoElement;

function getMediaDimensions(media: DrawableMedia): { width: number; height: number } {
  if (media instanceof HTMLVideoElement) {
    return { width: Math.max(1, media.videoWidth || 720), height: Math.max(1, media.videoHeight || 1280) };
  }
  return { width: Math.max(1, media.width), height: Math.max(1, media.height) };
}

function loadVideoElement(src: string): Promise<{ el: HTMLVideoElement; durationSec: number }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.loop = false;
    v.onloadeddata = () => {
      const d = Number.isFinite(v.duration) && v.duration > 0.2 ? v.duration : 3.5;
      resolve({ el: v, durationSec: d });
    };
    v.onerror = () => reject(new Error('Yuklangan videoni o‘qib bo‘lmadi. MP4 yoki WEBM yuklang.'));
    v.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: DrawableMedia,
  w: number,
  h: number,
  scale: number,
  offsetX: number,
  offsetY: number,
  rotateRad: number,
  alpha = 1
) {
  const dim = getMediaDimensions(img);
  const imgRatio = dim.width / dim.height;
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
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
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

function buildCutSchedule(
  durationSec: number,
  cfg: MusicStyleConfig,
  imageCount: number,
  customAudio?: CustomAudioOption | null,
  referenceTemplate?: ReferenceVideoTemplate | null
): number[] {
  if (referenceTemplate && referenceTemplate.cutTimesSec.length >= 2) {
    const cuts = [0, ...referenceTemplate.cutTimesSec.filter((t) => t > 0.6 && t < durationSec - 0.8)];
    if (cuts.length >= 2) return cuts;
  }
  if (customAudio) {
    const peaks = detectBeatTimesFromAudio(customAudio.buffer, customAudio.startSec, durationSec);
    const cuts: number[] = [0];
    const minSpacing = cfg.mood === 'calm' ? 2.4 : 1.5;
    for (const p of peaks) {
      if (p - cuts[cuts.length - 1] >= minSpacing && p < durationSec - 0.9) {
        cuts.push(p);
      }
    }
    if (cuts.length >= 2) return cuts;
  }
  const segmentLen =
    cfg.mood === 'calm'
      ? Math.max(2.6, durationSec / Math.max(2, imageCount))
      : Math.max(1.6, (60 / cfg.bpm) * 4);
  const cuts: number[] = [0];
  for (let t = segmentLen; t < durationSec - 0.9; t += segmentLen) {
    cuts.push(Number(t.toFixed(2)));
  }
  return cuts;
}

function drawPolaroidFrame(
  ctx: CanvasRenderingContext2D,
  img: DrawableMedia,
  w: number,
  h: number,
  angle: number,
  scale: number,
  alpha: number,
  caption: string
) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.save();
  ctx.filter = 'blur(20px) brightness(0.42)';
  drawCoverImage(ctx, img, w, h, 1.2, 0, 0, 0, 1);
  ctx.restore();

  const cardW = w * 0.78;
  const cardH = cardW * 1.18;
  const pad = 24;
  ctx.translate(w / 2, h * 0.44);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 8);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  const imgX = -cardW / 2 + pad;
  const imgY = -cardH / 2 + pad;
  const imgW = cardW - pad * 2;
  const imgH = cardH - pad - 96;
  ctx.save();
  ctx.beginPath();
  ctx.rect(imgX, imgY, imgW, imgH);
  ctx.clip();
  const dim = getMediaDimensions(img);
  const r = dim.width / dim.height;
  const tr = imgW / imgH;
  const dw = r > tr ? imgH * r : imgW;
  const dh = r > tr ? imgH : imgW / r;
  ctx.drawImage(img, imgX + (imgW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
  ctx.restore();

  if (caption) {
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption.slice(0, 28), 0, cardH / 2 - 48);
  }
  ctx.restore();
}

function drawSplitCollageFrame(
  ctx: CanvasRenderingContext2D,
  imgs: DrawableMedia[],
  sceneIdx: number,
  w: number,
  h: number,
  progress: number,
  accent: string
) {
  const count = Math.min(3, Math.max(2, imgs.length));
  const panelH = h / count;
  const gap = 8;
  for (let i = 0; i < count; i++) {
    const img = imgs[(sceneIdx + i) % imgs.length];
    const py = i * panelH;
    const dir = i % 2 === 0 ? 1 : -1;
    const panX = (progress - 0.5) * 44 * dir;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, py + (i === 0 ? 0 : gap / 2), w, panelH - (i === count - 1 ? gap / 2 : gap));
    ctx.clip();
    const dim = getMediaDimensions(img);
    const imgR = dim.width / dim.height;
    const boxR = w / panelH;
    const dw = imgR > boxR ? panelH * imgR * 1.15 : w * 1.15;
    const dh = imgR > boxR ? panelH * 1.15 : (w / imgR) * 1.15;
    ctx.drawImage(img, (w - dw) / 2 + panX, py + (panelH - dh) / 2, dw, dh);
    ctx.restore();
    if (i > 0) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, py - gap / 2, w, gap);
    }
  }
}

function drawTemplateChrome(
  ctx: CanvasRenderingContext2D,
  mode: TemplateFrameMode | null,
  w: number,
  h: number,
  elapsed: number,
  accent: string,
  accent2: string,
  punch: number
) {
  if (!mode) return;

  if (mode === 'film35') {
    const barW = 46;
    ctx.save();
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, barW, h);
    ctx.fillRect(w - barW, 0, barW, h);
    ctx.fillStyle = '#27272a';
    const holeOffset = (elapsed * 30) % 64;
    for (let y = -64 + holeOffset; y < h + 64; y += 64) {
      ctx.beginPath();
      ctx.roundRect(11, y, 24, 34, 5);
      ctx.roundRect(w - barW + 11, y, 24, 34, 5);
      ctx.fill();
    }
    // REC timestamp overlay
    const recBlink = Math.sin(elapsed * 5) > -0.2;
    ctx.fillStyle = recBlink ? '#ef4444' : 'rgba(239,68,68,0.25)';
    ctx.beginPath();
    ctx.arc(barW + 26, 46, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.font = '700 20px monospace';
    ctx.textAlign = 'left';
    const secStr = String(Math.floor(elapsed)).padStart(2, '0');
    ctx.fillText(`REC  00:${secStr}`, barW + 44, 53);
    // Subtle vintage grain flicker line
    if (Math.random() > 0.72) {
      const lx = barW + Math.random() * (w - barW * 2);
      ctx.strokeStyle = 'rgba(255,244,214,0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, h);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (mode === 'luxury') {
    ctx.save();
    ctx.strokeStyle = `${accent}cc`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(26, 26, w - 52, h - 52);
    ctx.strokeStyle = `${accent2}55`;
    ctx.lineWidth = 1;
    ctx.strokeRect(36, 36, w - 72, h - 72);
    // Corner diamond accents
    const corners = [
      [26, 26],
      [w - 26, 26],
      [26, h - 26],
      [w - 26, h - 26],
    ];
    ctx.fillStyle = accent;
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx + 8, cy);
      ctx.lineTo(cx, cy + 8);
      ctx.lineTo(cx - 8, cy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (mode === 'neon') {
    const pad = 34;
    const len = 58 + punch * 18;
    ctx.save();
    ctx.lineWidth = 5;
    ctx.lineCap = 'square';
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = accent;
    // Top-left & bottom-right cyan brackets
    ctx.beginPath();
    ctx.moveTo(pad, pad + len);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + len, pad);
    ctx.moveTo(w - pad - len, h - pad);
    ctx.lineTo(w - pad, h - pad);
    ctx.lineTo(w - pad, h - pad - len);
    ctx.stroke();
    // Top-right & bottom-left magenta brackets
    ctx.shadowColor = accent2;
    ctx.strokeStyle = accent2;
    ctx.beginPath();
    ctx.moveTo(w - pad - len, pad);
    ctx.lineTo(w - pad, pad);
    ctx.lineTo(w - pad, pad + len);
    ctx.moveTo(pad, h - pad - len);
    ctx.lineTo(pad, h - pad);
    ctx.lineTo(pad + len, h - pad);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (mode === 'minimal') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(28, 28, w - 56, h - 56, 22);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (mode === 'bakery') {
    ctx.save();
    const glow = ctx.createRadialGradient(w / 2, h * 0.25, 20, w / 2, h * 0.25, w * 0.9);
    glow.addColorStop(0, 'rgba(251,191,36,0.16)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(254,215,170,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(24, 24, w - 48, h - 48, 28);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (mode === 'dream') {
    ctx.save();
    const aura = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.42, h * 0.62);
    aura.addColorStop(0, 'rgba(168,85,247,0.14)');
    aura.addColorStop(0.6, 'rgba(56,189,248,0.08)');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

export async function generatePhonkEditVideo(options: PhonkVideoOptions): Promise<PhonkVideoResult> {
  const {
    images,
    mediaClips,
    keepClipAudio = false,
    hookTitle,
    ctaLine,
    brandLabel,
    style,
    transition = 'auto',
    durationSec,
    templateId,
    customAudio,
    referenceTemplate,
    onProgress,
    signal,
  } = options;

  const normalizedInputs: MediaClipInput[] =
    mediaClips && mediaClips.length > 0
      ? mediaClips.slice(0, 8)
      : images.slice(0, 6).map((src) => ({ kind: 'image' as const, src }));

  if (!normalizedInputs.length) {
    throw new Error('Kamida 1 ta rasm yoki video yuklang.');
  }

  onProgress?.(4, 'Media fayllar tayyorlanmoqda...');
  interface LoadedClip {
    kind: 'image' | 'video';
    el: DrawableMedia;
    nativeDuration: number;
    audioBuffer?: AudioBuffer | null;
  }
  const loadedClips: LoadedClip[] = await Promise.all(
    normalizedInputs.map(async (item) => {
      if (item.kind === 'video') {
        const { el, durationSec: vd } = await loadVideoElement(item.src);
        return { kind: 'video', el, nativeDuration: vd, audioBuffer: item.audioBuffer ?? null };
      }
      const el = await loadImage(item.src);
      return { kind: 'image', el, nativeDuration: 0, audioBuffer: null };
    })
  );
  const loadedImages: DrawableMedia[] = loadedClips.map((c) => c.el);
  const hasVideoClips = loadedClips.some((c) => c.kind === 'video');

  const W = 720;
  const H = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas qo‘llab-quvvatlanmaydi.');

  const fxCanvas = document.createElement('canvas');
  fxCanvas.width = W;
  fxCanvas.height = H;
  const fxCtx = fxCanvas.getContext('2d');

  const activeTemplate = getVideoTemplate(templateId);
  const frameMode = activeTemplate?.frameMode ?? null;
  const baseCfg = PHONK_CONFIGS[style];
  const cfg: MusicStyleConfig = {
    ...baseCfg,
    accent: referenceTemplate?.accentColor || activeTemplate?.accent || baseCfg.accent,
    accent2: referenceTemplate?.accentColor2 || activeTemplate?.accent2 || baseCfg.accent2,
    rgbSplitStrength: frameMode === 'neon' ? Math.max(baseCfg.rgbSplitStrength, 10) : baseCfg.rgbSplitStrength,
    shakeStrength: frameMode === 'velocity' || frameMode === 'flash' ? Math.max(baseCfg.shakeStrength, 12) : baseCfg.shakeStrength,
  };

  // Build cut schedule: when user uploaded short videos (e.g. 3-4s), play EACH VIDEO IN FULL!
  let cutTimes: number[] = [];
  let effectiveDurationSec = durationSec;
  if (hasVideoClips) {
    const rawTotalVideo = loadedClips.reduce((acc, c) => acc + (c.kind === 'video' ? c.nativeDuration : 0), 0);
    const photoCount = loadedClips.filter((c) => c.kind === 'image').length;
    const perPhotoDur = photoCount > 0 ? Math.max(2.5, Math.min(4, (Math.max(durationSec, rawTotalVideo) - rawTotalVideo) / photoCount)) : 0;
    let cursor = 0;
    for (const c of loadedClips) {
      cutTimes.push(Number(cursor.toFixed(2)));
      cursor += c.kind === 'video' ? c.nativeDuration : perPhotoDur;
    }
    effectiveDurationSec = Math.min(60, Math.max(3, cursor));
  } else {
    cutTimes = buildCutSchedule(durationSec, cfg, loadedImages.length, customAudio, referenceTemplate);
  }

  const beatTimes = customAudio
    ? detectBeatTimesFromAudio(customAudio.buffer, customAudio.startSec, effectiveDurationSec)
    : [];

  const { mimeType, extension } = pickSupportedMimeType();

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  const safeDurationSec = Math.max(3, Math.min(60, Math.round(effectiveDurationSec)));
  const videoBitsPerSecond =
    safeDurationSec <= 15
      ? 3_800_000
      : safeDurationSec <= 30
        ? 2_400_000
        : safeDurationSec <= 45
          ? 1_800_000
          : 1_400_000;

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond,
    audioBitsPerSecond: safeDurationSec > 30 ? 96_000 : 128_000,
  });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const particles: EmberParticle[] = Array.from({ length: cfg.mood === 'calm' ? 24 : 34 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: cfg.mood === 'calm' ? 2 + Math.random() * 4.5 : 1.5 + Math.random() * 3.2,
    vy: cfg.mood === 'calm' ? 16 + Math.random() * 35 : 35 + Math.random() * 90,
    vx: (Math.random() - 0.5) * (cfg.mood === 'calm' ? 14 : 32),
    alpha: 0.2 + Math.random() * 0.55,
  }));

  const beatDur = 60 / cfg.bpm;
  const dropTimeSec = customAudio || hasVideoClips ? Math.min(1.6, cutTimes[1] ?? 1.2) : cfg.dropBeat * beatDur;
  const hookText = (hookTitle || 'YANGI MAHSULOT').trim().toUpperCase();
  const ctaText = (ctaLine || '').trim();
  const brandText = (brandLabel || '').trim();

  // Rich variety of 8 transitions — shuffled so consecutive cuts NEVER repeat the same effect!
  const transModes: Exclude<TransitionType, 'auto'>[] = [
    'crosszoom',
    'whip',
    'iris',
    'flashcut',
    'slideup',
    'zoomout',
    'spinzoom',
    'dissolve',
  ];
  const cutTransitionOrder: Exclude<TransitionType, 'auto'>[] = cutTimes.map((_, idx) => {
    if (transition !== 'auto') return transition;
    return transModes[(idx * 3 + Math.floor(idx / 2)) % transModes.length];
  });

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

  onProgress?.(
    10,
    customAudio
      ? 'Yuklangan qo‘shiq bilan montaj qilinmoqda...'
      : `${cfg.label} (${cfg.bpm} BPM) montaj qilinmoqda...`
  );
  const audioStart = audioCtx.currentTime + 0.06;
  if (customAudio) {
    scheduleCustomAudioSlice(audioCtx, dest, customAudio, effectiveDurationSec, audioStart);
  } else {
    scheduleSynthesizedTrack(audioCtx, dest, cfg, effectiveDurationSec, audioStart);
  }

  // Optionally mix original audio of uploaded video clips at their exact full-duration timeline offsets
  if (keepClipAudio && hasVideoClips) {
    loadedClips.forEach((clip, idx) => {
      if (clip.kind === 'video' && clip.audioBuffer) {
        const offset = cutTimes[idx] ?? 0;
        scheduleCustomAudioSlice(
          audioCtx,
          dest,
          { buffer: clip.audioBuffer, startSec: 0, volume: customAudio ? 0.45 : 0.72 },
          clip.nativeDuration,
          audioStart + offset
        );
      }
    });
  }

  recorder.start(100);

  let activeVideoEl: HTMLVideoElement | null = null;
  let lastSceneIdx = -1;
  const startedAt = performance.now();

  let blob: Blob;
  try {
    await new Promise<void>((resolve, reject) => {
      let lastTick = startedAt;
      const render = (now: number) => {
        if (signal?.aborted) {
          if (activeVideoEl) activeVideoEl.pause();
          if (recorder.state !== 'inactive') recorder.stop();
          reject(new Error('Video yaratish bekor qilindi.'));
          return;
        }

        const elapsed = (now - startedAt) / 1000;
        const dt = Math.min(0.08, (now - lastTick) / 1000);
        lastTick = now;

        if (elapsed >= effectiveDurationSec) {
          onProgress?.(98, 'Video yakunlanmoqda...');
          loadedClips.forEach((c) => {
            if (c.el instanceof HTMLVideoElement) c.el.pause();
          });
          if (recorder.state !== 'inactive') recorder.stop();
          resolve();
          return;
        }

        const pct = Math.min(97, Math.round(10 + (elapsed / effectiveDurationSec) * 87));
        onProgress?.(
          pct,
          hasVideoClips ? 'Videolar to‘liq birlashtirilmoqda...' : elapsed < dropTimeSec ? 'Silliq kirish (Intro)...' : 'Har xil o‘tish va montaj...'
        );

        let sceneIdx = 0;
        for (let i = 0; i < cutTimes.length; i++) {
          if (elapsed >= cutTimes[i]) sceneIdx = i;
        }
        const sceneStart = cutTimes[sceneIdx];
        const nextCut = cutTimes[sceneIdx + 1] ?? effectiveDurationSec;
        const sceneProgress = Math.max(0, Math.min(1, (elapsed - sceneStart) / Math.max(0.5, nextCut - sceneStart)));
        const rawTrans = sceneIdx > 0 ? Math.max(0, Math.min(1, (elapsed - sceneStart) / cfg.transitionDur)) : 1;
        const transEased = easeInOutCubic(rawTrans);

        const currImg = loadedImages[sceneIdx % loadedImages.length];
        const prevImg = loadedImages[Math.max(0, sceneIdx - 1) % loadedImages.length];

        // Keep live video clip playing cleanly in FULL from 0 to its end!
        if (sceneIdx !== lastSceneIdx) {
          if (activeVideoEl && activeVideoEl !== currImg) {
            activeVideoEl.pause();
          }
          if (currImg instanceof HTMLVideoElement) {
            try {
              currImg.currentTime = 0;
              void currImg.play().catch(() => {});
            } catch {
              // ignore
            }
            activeVideoEl = currImg;
          } else {
            activeVideoEl = null;
          }
          lastSceneIdx = sceneIdx;
        }

        // Beat pulse (from custom audio peaks OR BPM clock)
        let punch = 0;
        if (beatTimes.length > 0) {
          for (const bt of beatTimes) {
            const diff = elapsed - bt;
            if (diff >= 0 && diff < 0.4) {
              punch = Math.max(punch, Math.exp(-diff * 7.5));
            }
          }
        } else {
          const beatFloat = elapsed / beatDur;
          const beatPhase = beatFloat - Math.floor(beatFloat);
          punch = elapsed >= dropTimeSec ? Math.exp(-beatPhase * (cfg.mood === 'calm' ? 4 : 6.5)) : 0;
        }
        const dropImpact =
          elapsed >= dropTimeSec && cfg.mood !== 'calm'
            ? Math.exp(-(elapsed - dropTimeSec) * 4.5)
            : 0;

        const camModes = [
          { panX: 0, panY: 0, zoomA: 1.03, zoomB: 1.12, tilt: 0 },
          { panX: -18, panY: -12, zoomA: 1.12, zoomB: 1.04, tilt: -0.01 },
          { panX: 18, panY: 10, zoomA: 1.04, zoomB: 1.14, tilt: 0.01 },
          { panX: 0, panY: 14, zoomA: 1.12, zoomB: 1.04, tilt: -0.008 },
        ];
        const camCurr = camModes[sceneIdx % camModes.length];
        const camPrev = camModes[Math.max(0, sceneIdx - 1) % camModes.length];
        const smoothMove = easeInOutCubic(sceneProgress);

        const currZoom =
          currImg instanceof HTMLVideoElement
            ? 1.0 + punch * (cfg.mood === 'calm' ? 0.015 : 0.05) + dropImpact * 0.05
            : camCurr.zoomA +
              (camCurr.zoomB - camCurr.zoomA) * smoothMove +
              punch * (cfg.mood === 'calm' ? 0.02 : 0.08) +
              dropImpact * 0.1;
        const shakeAmt = cfg.mood === 'calm' ? 0 : punch * (currImg instanceof HTMLVideoElement ? cfg.shakeStrength * 0.55 : cfg.shakeStrength) + dropImpact * 10;
        const shakeX = Math.sin(elapsed * 65) * shakeAmt;
        const shakeY = Math.cos(elapsed * 53) * shakeAmt;
        const currX = (currImg instanceof HTMLVideoElement ? 0 : camCurr.panX * (1 - smoothMove)) + shakeX;
        const currY = (currImg instanceof HTMLVideoElement ? 0 : camCurr.panY * (1 - smoothMove)) + shakeY;
        const currRot =
          currImg instanceof HTMLVideoElement
            ? 0
            : cfg.mood === 'calm'
              ? camCurr.tilt * 0.5
              : camCurr.tilt + Math.sin(elapsed * 3) * 0.012 * punch;

        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, W, H);

        const brightnessBase = referenceTemplate?.brightness ?? (cfg.mood === 'calm' ? 1.02 : 0.94);
        const activeFilter = activeTemplate?.colorFilter
          ? `${activeTemplate.colorFilter} brightness(${(brightnessBase + punch * 0.05 + dropImpact * 0.14).toFixed(2)})`
          : cfg.mood === 'calm'
            ? `contrast(1.06) saturate(1.1) brightness(${(brightnessBase + punch * 0.03).toFixed(2)})`
            : `contrast(${(1.14 + punch * 0.16).toFixed(2)}) saturate(${(1.16 + punch * 0.18).toFixed(2)}) brightness(${(brightnessBase + dropImpact * 0.28 + punch * 0.08).toFixed(2)})`;

        // Varied, non-repeating animated transitions between every clip/photo!
        const chosenTrans: Exclude<TransitionType, 'auto'> = cutTransitionOrder[sceneIdx] ?? 'crosszoom';

        ctx.save();
        ctx.filter = activeFilter;
        if (frameMode === 'polaroid') {
          const tilt = (sceneIdx % 2 === 0 ? -0.045 : 0.045) + Math.sin(elapsed * 0.7) * 0.01;
          const pScale = 0.94 + easeOutCubic(rawTrans) * 0.06 + punch * 0.015;
          drawPolaroidFrame(
            ctx,
            currImg,
            W,
            H,
            tilt,
            pScale,
            rawTrans < 1 && sceneIdx > 0 ? Math.max(0.2, transEased) : 1,
            brandText || activeTemplate?.name || ''
          );
        } else if (frameMode === 'split' && loadedImages.length >= 2) {
          drawSplitCollageFrame(ctx, loadedImages, sceneIdx, W, H, smoothMove, cfg.accent);
        } else if (rawTrans < 1 && sceneIdx > 0) {
          if (chosenTrans === 'crosszoom') {
            drawCoverImage(ctx, prevImg, W, H, camPrev.zoomB + transEased * 0.32, 0, 0, 0, 1 - transEased);
            drawCoverImage(ctx, currImg, W, H, currZoom + (1 - transEased) * 0.22, currX, currY, currRot, transEased);
          } else if (chosenTrans === 'whip') {
            const dir = sceneIdx % 2 === 0 ? 1 : -1;
            drawCoverImage(ctx, prevImg, W, H, camPrev.zoomB, -dir * transEased * W * 0.92, 0, 0, 1 - transEased * 0.5);
            drawCoverImage(ctx, currImg, W, H, currZoom, dir * (1 - transEased) * W * 0.92 + dir * 24 * (1 - transEased), currY, 0, transEased * 0.35);
            drawCoverImage(ctx, currImg, W, H, currZoom, dir * (1 - transEased) * W * 0.92, currY, currRot, Math.min(1, transEased * 1.25));
          } else if (chosenTrans === 'slideup') {
            drawCoverImage(ctx, prevImg, W, H, camPrev.zoomB, 0, -transEased * H * 0.85, 0, 1 - transEased * 0.45);
            drawCoverImage(ctx, currImg, W, H, currZoom, currX, (1 - transEased) * H * 0.9, currRot, 1);
          } else if (chosenTrans === 'zoomout') {
            drawCoverImage(ctx, prevImg, W, H, Math.max(0.7, 1.05 - transEased * 0.28), 0, 0, 0, 1 - transEased);
            drawCoverImage(ctx, currImg, W, H, 1.48 - transEased * (1.48 - currZoom), currX, currY, currRot, transEased);
          } else if (chosenTrans === 'spinzoom') {
            drawCoverImage(ctx, prevImg, W, H, 1.0 + transEased * 0.35, 0, 0, transEased * 0.22, 1 - transEased);
            drawCoverImage(ctx, currImg, W, H, currZoom + (1 - transEased) * 0.28, currX, currY, -(1 - transEased) * 0.22, transEased);
          } else if (chosenTrans === 'flashcut') {
            drawCoverImage(ctx, rawTrans < 0.3 ? prevImg : currImg, W, H, currZoom + (1 - transEased) * 0.14, currX, currY, currRot, 1);
          } else if (chosenTrans === 'iris') {
            drawCoverImage(ctx, prevImg, W, H, camPrev.zoomB, 0, 0, 0, 1);
            ctx.save();
            const radius = Math.hypot(W, H) * 0.65 * easeOutCubic(rawTrans);
            ctx.beginPath();
            ctx.arc(W / 2, H / 2, radius, 0, Math.PI * 2);
            ctx.clip();
            drawCoverImage(ctx, currImg, W, H, currZoom + (1 - transEased) * 0.14, currX, currY, currRot, 1);
            ctx.restore();
            ctx.save();
            ctx.strokeStyle = cfg.accent;
            ctx.lineWidth = (1 - rawTrans) * 18;
            ctx.globalAlpha = (1 - rawTrans) * 0.75;
            ctx.beginPath();
            ctx.arc(W / 2, H / 2, radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          } else {
            // dissolve
            drawCoverImage(ctx, prevImg, W, H, camPrev.zoomB, camPrev.panX, camPrev.panY, camPrev.tilt, 1);
            drawCoverImage(ctx, currImg, W, H, currZoom, currX, currY, currRot, transEased);
          }
        } else {
          drawCoverImage(ctx, currImg, W, H, currZoom, currX, currY, currRot, 1);
        }
        ctx.restore();

        // Crisp shutter flash on flashcut transition OR Flash Cut template
        if ((frameMode === 'flash' || chosenTrans === 'flashcut') && sceneIdx > 0 && rawTrans < 0.65) {
          const flashAlpha = Math.max(0, (1 - rawTrans / 0.65) * 0.8);
          ctx.save();
          ctx.fillStyle = `rgba(255,255,255,${flashAlpha.toFixed(2)})`;
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }

        // Template frame borders & signature visual chrome (35mm, Luxury Gold, Neon, Minimal, Bakery, Dream)
        drawTemplateChrome(ctx, frameMode, W, H, elapsed, cfg.accent, cfg.accent2, punch);

        // Subtle RGB Chromatic Aberration only on energetic styles
        if (fxCtx && cfg.rgbSplitStrength > 0 && (punch > 0.42 || dropImpact > 0.18)) {
          const shift = punch * cfg.rgbSplitStrength + dropImpact * 14;
          fxCtx.clearRect(0, 0, W, H);
          fxCtx.drawImage(canvas, 0, 0);
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          ctx.globalAlpha = Math.min(0.32, punch * 0.25 + dropImpact * 0.25);
          ctx.drawImage(fxCanvas, shift, 0);
          ctx.drawImage(fxCanvas, -shift, 0);
          ctx.restore();
        }

        // Soft warm/accent light leak sweep (especially silky during transitions!)
        const transGlow = rawTrans < 1 ? Math.sin(rawTrans * Math.PI) : 0;
        const leakX = ((elapsed * (cfg.mood === 'calm' ? 120 : 220)) % (W + 480)) - 240;
        const leak = ctx.createLinearGradient(leakX - 200, 0, leakX + 200, H);
        leak.addColorStop(0, 'rgba(0,0,0,0)');
        leak.addColorStop(0.5, `${cfg.accent}${cfg.mood === 'calm' ? '1c' : '26'}`);
        leak.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = leak;
        ctx.fillRect(0, 0, W, H);
        if (transGlow > 0.05) {
          ctx.fillStyle = `${cfg.accent}${Math.round(transGlow * (cfg.mood === 'calm' ? 32 : 48))
            .toString(16)
            .padStart(2, '0')}`;
          ctx.fillRect(0, 0, W, H);
        }

        // Vignette + bottom scrim for crisp readability
        const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.74);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, cfg.mood === 'calm' ? 'rgba(0,0,0,0.44)' : 'rgba(0,0,0,0.62)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, W, H);

        const botGrad = ctx.createLinearGradient(0, H * 0.62, 0, H);
        botGrad.addColorStop(0, 'rgba(0,0,0,0)');
        botGrad.addColorStop(1, 'rgba(0,0,0,0.78)');
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, H * 0.62, W, H * 0.38);

        // Floating bokeh / ember particles
        ctx.save();
        for (const p of particles) {
          p.y -= p.vy * dt * (1 + punch * 0.7);
          p.x += p.vx * dt;
          if (p.y < -20) {
            p.y = H + 10;
            p.x = Math.random() * W;
          }
          ctx.fillStyle = p.alpha > 0.5 ? cfg.accent : '#ffffff';
          ctx.globalAlpha = p.alpha * (cfg.mood === 'calm' ? 0.5 : 0.8);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (1 + punch * 0.2), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Drop flash pulse on energetic modes
        if (dropImpact > 0.05) {
          ctx.save();
          ctx.fillStyle = `rgba(255,255,255,${(dropImpact * 0.5).toFixed(2)})`;
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }

        // Brand header badge
        if (brandText) {
          ctx.save();
          ctx.font = '700 21px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          const bw = Math.min(W - 80, ctx.measureText(brandText.toUpperCase()).width + 44);
          const bx = (W - bw) / 2;
          const by = 80;
          ctx.fillStyle = 'rgba(0,0,0,0.52)';
          ctx.strokeStyle = `${cfg.accent}aa`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, 44, 999);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(brandText.toUpperCase(), W / 2, by + 29);
          ctx.restore();
        }

        const outroWindow = Math.min(2.6, Math.max(1.4, effectiveDurationSec * 0.34));
        const hookEnd = ctaText ? Math.max(1.1, effectiveDurationSec - outroWindow + 0.25) : effectiveDurationSec - 0.35;

        // Smooth eased Hook Title
        if (elapsed >= 0.2 && elapsed < hookEnd && hookText) {
          const enterT = easeOutCubic(Math.min(1, (elapsed - 0.2) / 0.5));
          const exitT = elapsed > hookEnd - 0.55 ? Math.max(0, (hookEnd - elapsed) / 0.55) : 1;
          ctx.save();
          ctx.globalAlpha = enterT * exitT;
          const titleY = H * 0.76 + (1 - enterT) * 32;
          const titleScale = 0.92 + enterT * 0.08 + punch * (cfg.mood === 'calm' ? 0.015 : 0.06);
          ctx.translate(W / 2, titleY);
          ctx.scale(titleScale, titleScale);
          ctx.font = '900 62px system-ui, -apple-system, Impact, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const lines = wrapTextLines(ctx, hookText, W - 96, 2);
          const lineH = 70;
          const startY = -((lines.length - 1) * lineH) / 2;
          lines.forEach((line, idx) => {
            const ly = startY + idx * lineH;
            ctx.lineWidth = 10;
            ctx.strokeStyle = 'rgba(0,0,0,0.82)';
            ctx.strokeText(line, 0, ly);
            ctx.shadowColor = cfg.accent;
            ctx.shadowBlur = cfg.mood === 'calm' ? 14 : 22;
            ctx.fillStyle = idx === 0 ? '#ffffff' : cfg.accent;
            ctx.fillText(line, 0, ly);
          });
          ctx.restore();
        }

        // Outro CTA
        if (ctaText && elapsed >= effectiveDurationSec - outroWindow) {
          const outroT = easeOutCubic(Math.min(1, (elapsed - (effectiveDurationSec - outroWindow)) / 0.45));
          ctx.save();
          ctx.globalAlpha = outroT;
          ctx.translate(W / 2, H * 0.75 + (1 - outroT) * 26);
          ctx.font = '800 42px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const lines = wrapTextLines(ctx, ctaText, W - 110, 2);
          const lineH = 52;
          const startY = -((lines.length - 1) * lineH) / 2;
          lines.forEach((line, idx) => {
            const ly = startY + idx * lineH;
            ctx.lineWidth = 9;
            ctx.strokeStyle = 'rgba(0,0,0,0.85)';
            ctx.strokeText(line, 0, ly);
            ctx.shadowColor = cfg.accent2;
            ctx.shadowBlur = 14;
            ctx.fillStyle = '#ffffff';
            ctx.fillText(line, 0, ly);
          });
          ctx.restore();
        }

        // Sleek minimal audio equalizer bar + bottom progress bar
        const barCount = 16;
        const barW = 10;
        const barGap = 8;
        const totalBW = barCount * barW + (barCount - 1) * barGap;
        const startBX = (W - totalBW) / 2;
        ctx.save();
        for (let i = 0; i < barCount; i++) {
          const wave = Math.abs(Math.sin(elapsed * (cfg.mood === 'calm' ? 5 : 11) + i * 0.65));
          const bh = 8 + wave * (cfg.mood === 'calm' ? 18 : 30) + punch * (cfg.mood === 'calm' ? 10 : 34);
          ctx.fillStyle = i % 2 === 0 ? cfg.accent : '#ffffff';
          ctx.globalAlpha = cfg.mood === 'calm' ? 0.58 : 0.82;
          ctx.fillRect(startBX + i * (barW + barGap), H - 64 - bh, barW, bh);
        }
        ctx.restore();

        const progress = Math.min(1, elapsed / effectiveDurationSec);
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.fillRect(0, H - 8, W, 8);
        ctx.fillStyle = cfg.accent;
        ctx.fillRect(0, H - 8, W * progress, 8);

        // Gentle fade in & fade out
        if (elapsed < 0.4) {
          ctx.fillStyle = `rgba(0,0,0,${(1 - easeOutCubic(elapsed / 0.4)).toFixed(2)})`;
          ctx.fillRect(0, 0, W, H);
        } else if (elapsed > effectiveDurationSec - 0.5) {
          ctx.fillStyle = `rgba(0,0,0,${easeInOutCubic((elapsed - (effectiveDurationSec - 0.5)) / 0.5).toFixed(2)})`;
          ctx.fillRect(0, 0, W, H);
        }

        requestAnimationFrame(render);
      };

      requestAnimationFrame(render);
    });

    blob = await stopRecordingPromise;
  } finally {
    combinedStream.getTracks().forEach((t) => t.stop());
    canvasStream.getTracks().forEach((t) => t.stop());
    await audioCtx.close().catch(() => {});
  }

  const url = URL.createObjectURL(blob);
  onProgress?.(100, 'Video tayyor!');

  return {
    blob,
    url,
    mimeType: blob.type || mimeType.split(';')[0] || 'video/webm',
    extension,
    durationSec: Math.round(effectiveDurationSec * 10) / 10,
    sizeBytes: blob.size,
  };
}
