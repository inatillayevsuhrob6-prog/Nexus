import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Mic, MicOff, Plus, Trash2, X } from 'lucide-react';
import type { AppLang } from '../i18n';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface LiveVoiceModalProps {
  open: boolean;
  onClose: () => void;
  lang: AppLang;
  onLangChange: (lang: AppLang) => void;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  history: ChatTurn[];
  onTurnComplete: (userText: string, assistantText: string) => void;
  onClearChat?: () => void;
}

type VoicePhase = 'idle' | 'listening' | 'recording' | 'thinking' | 'speaking' | 'muted' | 'error';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    reader.onerror = () => reject(new Error('Audio o‘qib bo‘lmadi.'));
    reader.readAsDataURL(blob);
  });
}

function stripForSpeech(text: string): string {
  return text
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`#]+/g, '')
    .replace(/[«»""„]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function uzLatinToCyrillicForTts(input: string): string {
  // Standard Russian Cyrillic phonetic mapping so Russian browser voices never mute/garble ў, қ, ғ, ҳ, or ъ
  const normalized = input
    .replace(/[‘’`ʻʼ]/g, "'")
    .replace(/O'/g, 'О')
    .replace(/o'/g, 'о')
    .replace(/G'/g, 'Г')
    .replace(/g'/g, 'г')
    .replace(/Sh/g, 'Ш')
    .replace(/SH/g, 'Ш')
    .replace(/sh/g, 'ш')
    .replace(/Ch/g, 'Ч')
    .replace(/CH/g, 'Ч')
    .replace(/ch/g, 'ч')
    .replace(/Yo/g, 'Ё')
    .replace(/YO/g, 'Ё')
    .replace(/yo/g, 'ё')
    .replace(/Yu/g, 'Ю')
    .replace(/YU/g, 'Ю')
    .replace(/yu/g, 'ю')
    .replace(/Ya/g, 'Я')
    .replace(/YA/g, 'Я')
    .replace(/ya/g, 'я')
    .replace(/Ye/g, 'Е')
    .replace(/YE/g, 'Е')
    .replace(/ye/g, 'е')
    .replace(/Ng/g, 'Нг')
    .replace(/ng/g, 'нг')
    // Word-initial e sounds like Э, mid-word e sounds like Е
    .replace(/(^|[\s(\["'«-])E/g, '$1Э')
    .replace(/(^|[\s(\["'«-])e/g, '$1э');

  const map: Record<string, string> = {
    A: 'А', a: 'а', B: 'Б', b: 'б', D: 'Д', d: 'д', E: 'Е', e: 'е',
    F: 'Ф', f: 'ф', G: 'Г', g: 'г', H: 'Х', h: 'х', I: 'И', i: 'и',
    J: 'Ж', j: 'ж', K: 'К', k: 'к', L: 'Л', l: 'л', M: 'М', m: 'м',
    N: 'Н', n: 'н', O: 'О', o: 'о', P: 'П', p: 'п', Q: 'К', q: 'к',
    R: 'Р', r: 'р', S: 'С', s: 'с', T: 'Т', t: 'т', U: 'У', u: 'у',
    V: 'В', v: 'в', X: 'Х', x: 'х', Y: 'Й', y: 'й', Z: 'З', z: 'з',
    "'": '',
  };
  return normalized.replace(/[A-Za-z']/g, (ch) => map[ch] ?? ch);
}

function uzLatinToTurkishForTts(input: string): string {
  return input
    .replace(/[‘’`ʻʼ]/g, "'")
    .replace(/O'/g, 'Ö')
    .replace(/o'/g, 'ö')
    .replace(/G'/g, 'Ğ')
    .replace(/g'/g, 'ğ')
    .replace(/Sh/g, 'Ş')
    .replace(/sh/g, 'ş')
    .replace(/Ch/g, 'Ç')
    .replace(/ch/g, 'ç')
    .replace(/X/g, 'H')
    .replace(/x/g, 'h')
    .replace(/Q/g, 'K')
    .replace(/q/g, 'k');
}

function waitForVoices(timeoutMs = 700): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      resolve(window.speechSynthesis.getVoices());
    }, timeoutMs);
    const onChange = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) {
        window.clearTimeout(timer);
        window.speechSynthesis.removeEventListener('voiceschanged', onChange);
        resolve(list);
      }
    };
    window.speechSynthesis.addEventListener('voiceschanged', onChange);
  });
}

function pickBestBrowserVoice(
  voices: SpeechSynthesisVoice[],
  lang: AppLang
): { voice: SpeechSynthesisVoice | null; mode: 'uz' | 'tr' | 'ru' | 'en' } {
  if (!voices.length) return { voice: null, mode: lang === 'ru' ? 'ru' : lang === 'en' ? 'en' : 'uz' };

  // Prefer natural neural/cloud voices over robotic espeak-ng/festival on Linux
  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const n = v.name.toLowerCase();
    let s = 0;
    if (n.includes('google') || n.includes('natural') || n.includes('microsoft') || n.includes('neural')) s += 20;
    if (n.includes('samantha') || n.includes('milena') || n.includes('yelda') || n.includes('katya')) s += 15;
    if (!v.localService) s += 8;
    if (n.includes('espeak') || n.includes('festival') || n.includes('mbrola')) s -= 30;
    return s;
  };

  const findBest = (prefixes: string[]) => {
    const matches = voices.filter((v) =>
      prefixes.some((p) => v.lang.toLowerCase().startsWith(p.toLowerCase()))
    );
    if (!matches.length) return null;
    matches.sort((a, b) => scoreVoice(b) - scoreVoice(a));
    return matches[0];
  };

  if (lang === 'ru') {
    return { voice: findBest(['ru-RU', 'ru']) ?? voices[0], mode: 'ru' };
  }
  if (lang === 'en') {
    return { voice: findBest(['en-US', 'en-GB', 'en']) ?? voices[0], mode: 'en' };
  }

  // Uzbek priority: native uz-UZ -> Turkish (closest Latin phonetics) -> Russian + Cyrillic transliteration
  const uzVoice = findBest(['uz-UZ', 'uz']);
  if (uzVoice) return { voice: uzVoice, mode: 'uz' };

  const ruVoice = findBest(['ru-RU', 'ru']);
  const trVoice = findBest(['tr-TR', 'tr']);
  if (trVoice && scoreVoice(trVoice) >= (ruVoice ? scoreVoice(ruVoice) : -99)) {
    return { voice: trVoice, mode: 'tr' };
  }
  if (ruVoice) return { voice: ruVoice, mode: 'ru' };
  if (trVoice) return { voice: trVoice, mode: 'tr' };
  return { voice: voices[0] || null, mode: 'en' };
}

export const LiveVoiceModal: React.FC<LiveVoiceModalProps> = ({
  open,
  onClose,
  lang,
  onLangChange,
  authFetch,
  history,
  onTurnComplete,
  onClearChat,
}) => {
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [muted, setMuted] = useState<boolean>(false);
  const [caption, setCaption] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [typedText, setTypedText] = useState<string>('');
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [voiceStyle, setVoiceStyle] = useState<'female' | 'male'>(() => {
    try {
      return localStorage.getItem('nexus_live_voice_style') === 'male' ? 'male' : 'female';
    } catch {
      return 'female';
    }
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<VoicePhase>('idle');
  const mutedRef = useRef<boolean>(false);
  const openRef = useRef<boolean>(false);
  const busyRef = useRef<boolean>(false);
  const voiceStyleRef = useRef<'female' | 'male'>(voiceStyle);
  const levelRef = useRef<number>(0);
  const targetLevelRef = useRef<number>(0);
  const historyRef = useRef<ChatTurn[]>(history);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const speechStartedAtRef = useRef<number>(0);
  const lastVoiceAtRef = useRef<number>(0);
  const vadTimerRef = useRef<number | null>(null);
  const activeAudioElRef = useRef<HTMLAudioElement | null>(null);
  const synthPulseTimerRef = useRef<number | null>(null);
  const startTurnRef = useRef<(opts: { audioBlob?: Blob; text?: string }) => void>(() => {});

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    voiceStyleRef.current = voiceStyle;
    try {
      localStorage.setItem('nexus_live_voice_style', voiceStyle);
    } catch {
      // ignore
    }
  }, [voiceStyle]);

  const stopPlayback = useCallback(() => {
    if (activeAudioElRef.current) {
      try {
        activeAudioElRef.current.pause();
        activeAudioElRef.current.src = '';
      } catch {
        // ignore
      }
      activeAudioElRef.current = null;
    }
    if (synthPulseTimerRef.current !== null) {
      window.clearInterval(synthPulseTimerRef.current);
      synthPulseTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    targetLevelRef.current = 0;
  }, []);

  const stopAllMedia = useCallback(() => {
    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.ondataavailable = null;
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    stopPlayback();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    targetLevelRef.current = 0;
  }, [stopPlayback]);

  const speakBrowserFallback = useCallback(
    async (rawText: string): Promise<void> => {
      const clean = stripForSpeech(rawText);
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !clean) {
        return;
      }
      const voices = await waitForVoices();
      const { voice, mode } = pickBestBrowserVoice(voices, lang);

      // Adapt Uzbek Latin text so non-Uzbek voices pronounce words clearly instead of garbling
      const textToSpeak =
        lang === 'uz' && mode === 'ru'
          ? uzLatinToCyrillicForTts(clean)
          : lang === 'uz' && mode === 'tr'
            ? uzLatinToTurkishForTts(clean)
            : clean;

      await new Promise<void>((resolve) => {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(textToSpeak);
          if (voice) utter.voice = voice;
          utter.lang =
            mode === 'ru'
              ? 'ru-RU'
              : mode === 'tr'
                ? 'tr-TR'
                : mode === 'en'
                  ? 'en-US'
                  : 'uz-UZ';
          utter.rate = 0.96;
          utter.pitch = 1.0;

          if (synthPulseTimerRef.current !== null) {
            window.clearInterval(synthPulseTimerRef.current);
          }
          synthPulseTimerRef.current = window.setInterval(() => {
            targetLevelRef.current = 0.25 + Math.random() * 0.55;
          }, 90);

          const done = () => {
            if (synthPulseTimerRef.current !== null) {
              window.clearInterval(synthPulseTimerRef.current);
              synthPulseTimerRef.current = null;
            }
            targetLevelRef.current = 0;
            resolve();
          };
          utter.onend = done;
          utter.onerror = done;
          window.speechSynthesis.speak(utter);
        } catch {
          resolve();
        }
      });
    },
    [lang]
  );

  const playBase64Audio = useCallback(
    (base64: string, mime: string): Promise<void> =>
      new Promise((resolve) => {
        let blobUrl: string | null = null;
        try {
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: mime || 'audio/wav' });
          blobUrl = URL.createObjectURL(blob);
          const audio = new Audio(blobUrl);
          audio.volume = 1;
          activeAudioElRef.current = audio;

          if (synthPulseTimerRef.current !== null) {
            window.clearInterval(synthPulseTimerRef.current);
          }
          synthPulseTimerRef.current = window.setInterval(() => {
            if (!audio.paused && !audio.ended) {
              targetLevelRef.current = 0.3 + Math.random() * 0.55;
            }
          }, 80);

          const done = () => {
            if (synthPulseTimerRef.current !== null) {
              window.clearInterval(synthPulseTimerRef.current);
              synthPulseTimerRef.current = null;
            }
            if (activeAudioElRef.current === audio) {
              activeAudioElRef.current = null;
            }
            if (blobUrl) {
              URL.revokeObjectURL(blobUrl);
              blobUrl = null;
            }
            targetLevelRef.current = 0;
            resolve();
          };
          audio.onended = done;
          audio.onerror = done;
          audio.play().catch(done);
        } catch {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          resolve();
        }
      }),
    []
  );

  const handleTurn = useCallback(
    async ({ audioBlob, text }: { audioBlob?: Blob; text?: string }) => {
      if (!openRef.current || busyRef.current) return;
      busyRef.current = true;
      setErrorMsg(null);
      setPhase('thinking');
      targetLevelRef.current = 0.22;

      try {
        const body: Record<string, unknown> = {
          language: lang,
          voiceStyle: voiceStyleRef.current,
          history: historyRef.current.slice(-10),
        };
        if (text && text.trim()) {
          body.text = text.trim();
          setCaption(text.trim());
        } else if (audioBlob) {
          body.audioBase64 = await blobToBase64(audioBlob);
          body.mimeType = audioBlob.type || 'audio/webm';
        } else {
          busyRef.current = false;
          setPhase(mutedRef.current ? 'muted' : 'listening');
          return;
        }

        const res = await authFetch('/api/studio/live-voice-turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as {
          empty?: boolean;
          userText?: string;
          reply?: string;
          audioBase64?: string | null;
          audioMime?: string | null;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Server xatosi.');
        if (!openRef.current) return;

        if (data.empty || !data.reply) {
          setPhase(mutedRef.current ? 'muted' : 'listening');
          targetLevelRef.current = 0;
          busyRef.current = false;
          return;
        }

        if (data.userText) {
          onTurnComplete(data.userText, data.reply);
        }
        setCaption(data.reply);
        setPhase('speaking');

        if (data.audioBase64 && data.audioMime) {
          await playBase64Audio(data.audioBase64, data.audioMime);
        } else {
          await speakBrowserFallback(data.reply);
        }

        if (openRef.current) {
          setPhase(mutedRef.current ? 'muted' : 'listening');
        }
      } catch (err) {
        if (!openRef.current) return;
        const msg = err instanceof Error ? err.message : 'Aloqa xatosi';
        setErrorMsg(msg);
        setPhase(mutedRef.current ? 'muted' : 'listening');
      } finally {
        busyRef.current = false;
        targetLevelRef.current = 0;
      }
    },
    [authFetch, lang, onTurnComplete, playBase64Audio, speakBrowserFallback]
  );

  useEffect(() => {
    startTurnRef.current = (opts) => {
      void handleTurn(opts);
    };
  }, [handleTurn]);

  const startMicPipeline = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Brauzer mikrofonni qo‘llab-quvvatlamaydi.');
      setPhase('muted');
      setMuted(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!openRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      analyserRef.current = analyser;

      const dataArr = new Uint8Array(analyser.frequencyBinCount);
      const SPEECH_THRESHOLD = 0.042;
      const SILENCE_STOP_MS = 1250;
      const MAX_UTTERANCE_MS = 16000;

      const startRecorder = () => {
        if (!streamRef.current || recorderRef.current?.state === 'recording') return;
        chunksRef.current = [];
        const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
        const chosen = preferredTypes.find((t) => MediaRecorder.isTypeSupported?.(t));
        const rec = chosen
          ? new MediaRecorder(streamRef.current, { mimeType: chosen })
          : new MediaRecorder(streamRef.current);
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        rec.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
          chunksRef.current = [];
          const spokeMs = Date.now() - speechStartedAtRef.current;
          if (!openRef.current || mutedRef.current || busyRef.current) return;
          if (spokeMs > 320 && blob.size > 1200) {
            startTurnRef.current({ audioBlob: blob });
          } else {
            setPhase('listening');
          }
        };
        speechStartedAtRef.current = Date.now();
        lastVoiceAtRef.current = Date.now();
        recorderRef.current = rec;
        rec.start(120);
        setPhase('recording');
      };

      setPhase('listening');
      setErrorMsg(null);

      vadTimerRef.current = window.setInterval(() => {
        if (!openRef.current || !analyserRef.current) return;
        if (mutedRef.current || busyRef.current || phaseRef.current === 'speaking') {
          if (recorderRef.current?.state === 'recording') {
            try {
              recorderRef.current.stop();
            } catch {
              // ignore
            }
          }
          return;
        }

        analyserRef.current.getByteTimeDomainData(dataArr);
        let sumSq = 0;
        for (let i = 0; i < dataArr.length; i++) {
          const v = (dataArr[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / dataArr.length);
        targetLevelRef.current = Math.min(1, rms * 5.2);

        const now = Date.now();
        if (rms > SPEECH_THRESHOLD) {
          lastVoiceAtRef.current = now;
          if (!recorderRef.current || recorderRef.current.state !== 'recording') {
            startRecorder();
          }
        }

        if (recorderRef.current?.state === 'recording') {
          const silenceDur = now - lastVoiceAtRef.current;
          const totalDur = now - speechStartedAtRef.current;
          if (silenceDur >= SILENCE_STOP_MS || totalDur >= MAX_UTTERANCE_MS) {
            try {
              recorderRef.current.stop();
            } catch {
              // ignore
            }
          }
        }
      }, 65);
    } catch {
      setErrorMsg('Mikrofonga ruxsat berilmadi. Pastdan xabar yozishingiz mumkin.');
      setMuted(true);
      setPhase('muted');
    }
  }, []);

  // Lifecycle when modal opens / closes
  useEffect(() => {
    if (!open) {
      stopAllMedia();
      return;
    }
    setMuted(false);
    setErrorMsg(null);
    setCaption(
      lang === 'ru'
        ? 'Говорите, я слушаю...'
        : lang === 'en'
          ? 'Go ahead, I’m listening...'
          : 'Gapiring, sizni tinglayapman...'
    );
    void startMicPipeline();
    return () => {
      stopAllMedia();
    };
  }, [open, startMicPipeline, stopAllMedia]); // eslint-disable-line react-hooks/exhaustive-deps

  // Smooth glowing blue-white cloud orb animation (Canvas 2D)
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const size = 280;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const start = performance.now();
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const p = phaseRef.current;

      // Smooth audio level interpolation
      levelRef.current += (targetLevelRef.current - levelRef.current) * 0.14;
      const lvl = levelRef.current;

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;

      const breath = Math.sin(t * (p === 'thinking' ? 3.2 : 1.5)) * 2.5;
      const baseRadius =
        p === 'speaking'
          ? 76 + lvl * 20 + breath
          : p === 'recording'
            ? 74 + lvl * 22
            : p === 'thinking'
              ? 72 + Math.sin(t * 4) * 5
              : 68 + lvl * 12 + breath;

      // Outer atmospheric glow on pure black
      const glow = ctx.createRadialGradient(cx, cy, baseRadius * 0.4, cx, cy, baseRadius * 1.65);
      if (p === 'thinking') {
        glow.addColorStop(0, 'rgba(96, 165, 250, 0.36)');
        glow.addColorStop(0.6, 'rgba(59, 130, 246, 0.12)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else if (p === 'muted') {
        glow.addColorStop(0, 'rgba(148, 163, 184, 0.14)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        glow.addColorStop(0, `rgba(96, 165, 250, ${(0.28 + lvl * 0.25).toFixed(2)})`);
        glow.addColorStop(0.55, `rgba(59, 130, 246, ${(0.1 + lvl * 0.12).toFixed(2)})`);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.65, 0, Math.PI * 2);
      ctx.fill();

      // Clipped sky-blue cloud sphere matching screenshot
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
      ctx.clip();

      // Sky gradient base
      const sky = ctx.createLinearGradient(cx, cy - baseRadius, cx, cy + baseRadius);
      if (p === 'muted') {
        sky.addColorStop(0, '#475569');
        sky.addColorStop(0.55, '#94a3b8');
        sky.addColorStop(1, '#e2e8f0');
      } else {
        sky.addColorStop(0, '#1d4ed8');
        sky.addColorStop(0.32, '#3b82f6');
        sky.addColorStop(0.65, '#93c5fd');
        sky.addColorStop(1, '#f8fafc');
      }
      ctx.fillStyle = sky;
      ctx.fillRect(cx - baseRadius, cy - baseRadius, baseRadius * 2, baseRadius * 2);

      // Swirling soft white cloud layers inside the orb
      const speed = p === 'thinking' ? 1.8 : p === 'speaking' ? 1.45 : p === 'recording' ? 1.25 : 0.55;
      const blobs = [
        { ox: Math.sin(t * speed) * 26, oy: 18 + Math.cos(t * speed * 0.7) * 14, r: baseRadius * 0.85, a: 0.78 },
        { ox: Math.cos(t * speed * 0.9 + 1.4) * 32, oy: 28 + Math.sin(t * speed * 0.8) * 12, r: baseRadius * 0.78, a: 0.85 },
        { ox: Math.sin(t * speed * 1.1 + 3.0) * 28, oy: -6 + Math.cos(t * speed) * 18, r: baseRadius * 0.62, a: 0.45 + lvl * 0.3 },
        { ox: Math.cos(t * speed * 0.6 + 2.2) * 22, oy: -28 + Math.sin(t * speed * 0.9) * 12, r: baseRadius * 0.55, a: 0.25 },
      ];
      for (const b of blobs) {
        const bg = ctx.createRadialGradient(
          cx + b.ox,
          cy + b.oy,
          b.r * 0.05,
          cx + b.ox,
          cy + b.oy,
          b.r
        );
        bg.addColorStop(0, `rgba(255,255,255,${Math.min(0.95, b.a).toFixed(2)})`);
        bg.addColorStop(0.55, `rgba(224,242,254,${(b.a * 0.5).toFixed(2)})`);
        bg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(cx + b.ox, cy + b.oy, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft top-left highlight sheen
      const sheen = ctx.createRadialGradient(
        cx - baseRadius * 0.3,
        cy - baseRadius * 0.35,
        2,
        cx - baseRadius * 0.3,
        cy - baseRadius * 0.35,
        baseRadius * 0.85
      );
      sheen.addColorStop(0, 'rgba(255,255,255,0.42)');
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(cx - baseRadius, cy - baseRadius, baseRadius * 2, baseRadius * 2);

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [open]);

  if (!open) return null;

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (next) {
      stopPlayback();
      setPhase('muted');
    } else {
      if (!streamRef.current) {
        void startMicPipeline();
      } else {
        setPhase('listening');
      }
    }
  };

  const handleOrbClick = () => {
    if (phase === 'speaking') {
      stopPlayback();
      setPhase(muted ? 'muted' : 'listening');
    } else if (muted) {
      toggleMute();
    }
  };

  const handleSendText = (e?: React.FormEvent) => {
    e?.preventDefault();
    const txt = typedText.trim();
    if (!txt || busyRef.current) return;
    stopPlayback();
    setTypedText('');
    void handleTurn({ text: txt });
  };

  const statusText =
    errorMsg ||
    (phase === 'recording'
      ? lang === 'ru'
        ? 'Слушаю ваш голос...'
        : lang === 'en'
          ? 'Listening to your voice...'
          : 'Ovozingizni eshityapman...'
      : phase === 'thinking'
        ? lang === 'ru'
          ? 'Думаю...'
          : lang === 'en'
            ? 'Thinking...'
            : 'O‘ylayapman...'
        : phase === 'speaking'
          ? lang === 'ru'
            ? 'Говорю...'
            : lang === 'en'
              ? 'Speaking...'
              : 'Gapiryapman...'
          : phase === 'muted'
            ? lang === 'ru'
              ? 'Микрофон выключен'
              : lang === 'en'
                ? 'Microphone muted'
                : 'Mikrofon o‘chirilgan'
            : lang === 'ru'
              ? 'Говорите свободно'
              : lang === 'en'
                ? 'Speak freely'
                : 'Erkin gapiring');

  const inputPlaceholder =
    lang === 'ru'
      ? 'Введите сообщение'
      : lang === 'en'
        ? 'Type a message'
        : 'Xabar yozing...';

  return (
    <div
      className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-between px-4 py-6 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Jonli ovozli AI suhbat"
    >
      {/* Top minimal language & voice bar */}
      <div className="w-full max-w-[760px] flex items-center justify-between gap-2">
        <div className="inline-flex items-center p-0.5 rounded-full bg-white/5 border border-white/10">
          {(['uz', 'ru', 'en'] as AppLang[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onLangChange(code)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-full uppercase transition-colors ${
                lang === code ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white/80'
              }`}
            >
              {code}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center p-0.5 rounded-full bg-white/5 border border-white/10">
          <button
            type="button"
            onClick={() => setVoiceStyle('female')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-full transition-colors ${
              voiceStyle === 'female' ? 'bg-sky-500/30 text-sky-100' : 'text-white/50 hover:text-white/80'
            }`}
          >
            {lang === 'ru' ? 'Светлана' : lang === 'en' ? 'Aria' : 'Madina'}
          </button>
          <button
            type="button"
            onClick={() => setVoiceStyle('male')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-full transition-colors ${
              voiceStyle === 'male' ? 'bg-sky-500/30 text-sky-100' : 'text-white/50 hover:text-white/80'
            }`}
          >
            {lang === 'ru' ? 'Дмитрий' : lang === 'en' ? 'Andrew' : 'Sardor'}
          </button>
        </div>
      </div>

      {/* Center glowing sky-blue orb */}
      <div className="flex flex-col items-center justify-center gap-6 flex-1">
        <button
          type="button"
          onClick={handleOrbClick}
          className="relative rounded-full focus:outline-none cursor-pointer transition-transform active:scale-95"
          title={phase === 'speaking' ? 'To‘xtatib gapirish' : 'Jonli ovoz'}
        >
          <canvas ref={canvasRef} className="w-[240px] h-[240px] sm:w-[280px] sm:h-[280px]" />
        </button>

        <div className="text-center max-w-md space-y-2 px-2">
          <div className={`text-xs font-medium tracking-wide ${errorMsg ? 'text-rose-400' : 'text-white/55'}`}>
            {statusText}
          </div>
          {caption && (
            <p className="text-sm text-white/80 leading-relaxed line-clamp-3 font-light">
              {caption}
            </p>
          )}
        </div>
      </div>

      {/* Bottom floating pill control bar matching reference screenshot */}
      <div className="w-full max-w-[680px] relative">
        {menuOpen && (
          <div className="absolute bottom-16 left-0 bg-[#1f1f22] border border-white/10 rounded-xl p-1.5 shadow-2xl min-w-[180px] space-y-1">
            <button
              type="button"
              onClick={() => {
                onClearChat?.();
                setCaption('');
                setMenuOpen(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-white/85 hover:bg-white/10 rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Suhbatni tozalash</span>
            </button>
          </div>
        )}

        <form
          onSubmit={handleSendText}
          className="w-full bg-[#1f1f22] border border-white/10 rounded-full px-3 py-2 flex items-center gap-2 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="w-9 h-9 rounded-full flex items-center justify-center text-white/75 hover:bg-white/10 transition-colors shrink-0"
            aria-label="Qo'shimcha"
          >
            <Plus className="w-5 h-5" />
          </button>

          <input
            type="text"
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder={inputPlaceholder}
            className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder-white/40 focus:outline-none px-1"
          />

          {typedText.trim() ? (
            <button
              type="submit"
              className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:bg-white/90 transition-colors shrink-0"
              aria-label="Yuborish"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleMute}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                muted
                  ? 'bg-white/10 text-white/65 hover:bg-white/20'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
              aria-label={muted ? 'Mikrofonni yoqish' : 'Mikrofonni o‘chirish'}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              stopAllMedia();
              onClose();
            }}
            className="w-9 h-9 rounded-full bg-[#3b82f6] hover:bg-[#2563eb] text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Yopish"
          >
            <X className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};
