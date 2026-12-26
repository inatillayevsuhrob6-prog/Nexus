import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Film,
  Loader2,
  Music,
  Play,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  analyzeReferenceVideo,
  decodeAudioFromFile,
  generatePhonkEditVideo,
  getAllMusicStyles,
  getPhonkStyleMeta,
  type PhonkStyle,
  type PhonkVideoResult,
  type ReferenceVideoTemplate,
  type TransitionType,
} from '../lib/phonkVideoGenerator';
import { getVideoTemplate, type VideoTemplate, type VideoTemplateId } from '../lib/videoTemplates';
import { VideoTemplatesPanel } from './VideoTemplatesPanel';

interface MediaStudioCardProps {
  lang: 'uz' | 'ru' | 'en';
  postLang: 'uz' | 'ru' | 'en';
  preset: string;
  selectedChannelId: string;
  selectedChannelTitle?: string;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  guardOwner: () => boolean;
  onDraftCreated: (draft: {
    topic: string;
    content: string;
    imageDataUrl: string;
    summary: string;
    provider?: string;
  }) => void;
  onAudit: (action: string, status?: 'success' | 'denied') => void;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

async function compressImageFile(file: File, maxDim = 1280, quality = 0.84): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Rasmni o‘qib bo‘lmadi.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Rasm formatini ochib bo‘lmadi.'));
    el.src = rawUrl;
  });

  const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    reader.onerror = () => reject(new Error('Videoni tayyorlab bo‘lmadi.'));
    reader.readAsDataURL(blob);
  });
}

export const MediaStudioCard: React.FC<MediaStudioCardProps> = ({
  lang,
  postLang,
  preset,
  selectedChannelId,
  selectedChannelTitle,
  authFetch,
  guardOwner,
  onDraftCreated,
  onAudit,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const refVideoInputRef = useRef<HTMLInputElement | null>(null);

  const [photos, setPhotos] = useState<string[]>([]);
  const [note, setNote] = useState<string>('');
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysisSummary, setAnalysisSummary] = useState<string>('');
  const [generatedPost, setGeneratedPost] = useState<string>('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusOk, setStatusOk] = useState<string | null>(null);

  // Studio mode & CapCut-style template selection
  const [studioTab, setStudioTab] = useState<'templates' | 'manual'>('templates');
  const [selectedTemplateId, setSelectedTemplateId] = useState<VideoTemplateId | null>('velocity_beat');

  // Music & transition settings
  const [phonkStyle, setPhonkStyle] = useState<PhonkStyle>('drift');
  const [transitionType, setTransitionType] = useState<TransitionType>('whip');
  const [durationSec, setDurationSec] = useState<number>(15);
  const [hookTitle, setHookTitle] = useState<string>('TAYYOR BO‘LDI!');
  const [ctaLine, setCtaLine] = useState<string>('Buyurtma berish uchun yozing!');

  // Custom uploaded audio + trim slice
  const [audioFileName, setAudioFileName] = useState<string>('');
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [audioStartSec, setAudioStartSec] = useState<number>(0);
  const [loadingAudio, setLoadingAudio] = useState<boolean>(false);
  const [previewPlaying, setPreviewPlaying] = useState<boolean>(false);
  const previewCtxRef = useRef<AudioContext | null>(null);

  // Reference video template
  const [refTemplate, setRefTemplate] = useState<ReferenceVideoTemplate | null>(null);
  const [analyzingRef, setAnalyzingRef] = useState<boolean>(false);
  const [useRefAudio, setUseRefAudio] = useState<boolean>(true);

  // Render state
  const [rendering, setRendering] = useState<boolean>(false);
  const [renderPct, setRenderPct] = useState<number>(0);
  const [renderStage, setRenderStage] = useState<string>('');
  const [videoResult, setVideoResult] = useState<PhonkVideoResult | null>(null);
  const [publishingVideo, setPublishingVideo] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (videoResult?.url) URL.revokeObjectURL(videoResult.url);
    };
  }, [videoResult?.url]);

  useEffect(() => {
    return () => {
      previewCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const stopAudioPreview = () => {
    if (previewCtxRef.current) {
      previewCtxRef.current.close().catch(() => {});
      previewCtxRef.current = null;
    }
    setPreviewPlaying(false);
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setStatusError(null);
    setStatusOk(null);
    try {
      const remaining = Math.max(0, 6 - photos.length);
      const picked = Array.from(fileList)
        .filter((f) => f.type.startsWith('image/'))
        .slice(0, remaining);
      if (picked.length === 0) {
        setStatusError('Faqat rasm fayllari (JPG, PNG, WEBP) qabul qilinadi (maks. 6 ta).');
        return;
      }
      const compressed = await Promise.all(picked.map((f) => compressImageFile(f)));
      setPhotos((prev) => [...prev, ...compressed].slice(0, 6));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Rasm yuklashda xatolik.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAudioSelected = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    stopAudioPreview();
    setLoadingAudio(true);
    setStatusError(null);
    setStatusOk(null);
    try {
      const decoded = await decodeAudioFromFile(file);
      setAudioBuffer(decoded);
      setAudioFileName(file.name);
      setAudioStartSec(0);
      setStatusOk(
        `Qo‘shiq yuklandi: "${file.name}" (${formatSec(decoded.duration)}). Kerakli joyini slayder bilan kesib oling.`
      );
    } catch {
      setStatusError('Qo‘shiq faylini ochib bo‘lmadi. MP3, M4A, WAV yoki OGG yuklang.');
    } finally {
      setLoadingAudio(false);
      if (audioInputRef.current) audioInputRef.current.value = '';
    }
  };

  const handlePreviewAudioSlice = () => {
    if (previewPlaying) {
      stopAudioPreview();
      return;
    }
    const targetBuf = audioBuffer || (useRefAudio ? refTemplate?.audioBuffer : null);
    if (!targetBuf) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      previewCtxRef.current = ctx;
      const src = ctx.createBufferSource();
      src.buffer = targetBuf;
      const safeStart = Math.min(audioStartSec, Math.max(0, targetBuf.duration - 0.5));
      const playLen = Math.min(durationSec, Math.max(0.2, targetBuf.duration - safeStart));
      src.connect(ctx.destination);
      src.onended = () => stopAudioPreview();
      src.start(0, safeStart, playLen);
      setPreviewPlaying(true);
    } catch {
      stopAudioPreview();
    }
  };

  const handleRefVideoSelected = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    stopAudioPreview();
    setAnalyzingRef(true);
    setStatusError(null);
    setStatusOk(null);
    try {
      const tpl = await analyzeReferenceVideo(file);
      setRefTemplate(tpl);
      setPhonkStyle(tpl.suggestedStyle);
      setDurationSec(Math.max(15, Math.min(60, Math.round(tpl.durationSec || 15))));
      setUseRefAudio(Boolean(tpl.audioBuffer));
      setStatusOk(
        `Namuna video tahlil qilindi! ${tpl.cutTimesSec.length} ta kadr o‘tishi va rang palitrasi olindi` +
          (tpl.audioBuffer ? ' (+ musiqasi ham ajratib olindi!).' : '.')
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Namuna videoni tahlil qilib bo‘lmadi.');
    } finally {
      setAnalyzingRef(false);
      if (refVideoInputRef.current) refVideoInputRef.current.value = '';
    }
  };

  const handleAnalyzePhotos = async () => {
    if (!guardOwner()) return;
    if (photos.length === 0) {
      setStatusError('Avval kamida 1 ta rasm yuklang (masalan: pishiriq yoki mahsulot rasmi).');
      return;
    }
    setAnalyzing(true);
    setStatusError(null);
    setStatusOk(null);
    try {
      const res = await authFetch('/api/studio/analyze-photo-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: photos,
          note: note.trim(),
          language: postLang,
          preset,
          channelTitle: selectedChannelTitle || '',
        }),
      });
      const text = await res.text();
      let data: {
        summary?: string;
        content?: string;
        hookTitle?: string;
        ctaLine?: string;
        provider?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`Server javob bermadi (HTTP ${res.status}). Qaytadan urinib ko‘ring.`);
      }
      if (!res.ok) throw new Error(data.error || 'Rasmni tahlil qilishda xatolik.');

      const summary = String(data.summary ?? '').trim();
      const content = String(data.content ?? '').trim();
      if (!content) throw new Error('AI bo‘sh javob qaytardi.');

      setAnalysisSummary(summary);
      setGeneratedPost(content);
      if (data.hookTitle) setHookTitle(data.hookTitle);
      if (data.ctaLine) setCtaLine(data.ctaLine);

      onDraftCreated({
        topic: summary || note.trim() || 'Yuklangan mahsulot rasmi',
        content,
        imageDataUrl: photos[0],
        summary,
        provider: data.provider,
      });
      onAudit(`Photo→Post (${data.provider || 'vision'})`);
      setStatusOk(
        'Rasm tahlil qilindi! Post Qoralamalar ro‘yxatiga sizning rasmingiz bilan qo‘shildi.'
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSelectTemplate = (tpl: VideoTemplate) => {
    setSelectedTemplateId(tpl.id);
    setPhonkStyle(tpl.musicStyle);
    setTransitionType(tpl.transition);
    setDurationSec(Math.max(15, Math.min(60, tpl.durationSec)));
    if (audioBuffer) {
      setAudioStartSec((cur) => Math.min(cur, Math.max(0, Math.floor(audioBuffer.duration - tpl.durationSec))));
    }
    if (!analysisSummary) {
      setHookTitle(tpl.defaultHook);
      setCtaLine(tpl.defaultCta);
    }
  };

  const handleGenerateVideo = async (overrideTpl?: VideoTemplate) => {
    if (!guardOwner()) return;
    if (photos.length === 0) {
      setStatusError('Video yaratish uchun avval kamida 1 ta rasm yuklang.');
      return;
    }
    stopAudioPreview();
    setStatusError(null);
    setStatusOk(null);
    if (videoResult?.url) {
      URL.revokeObjectURL(videoResult.url);
      setVideoResult(null);
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setRendering(true);
    setRenderPct(2);
    setRenderStage('Tayyorlanmoqda...');

    const activeStyle = overrideTpl?.musicStyle ?? phonkStyle;
    const activeTransition = overrideTpl?.transition ?? transitionType;
    const activeDuration = overrideTpl ? Math.max(15, Math.min(60, overrideTpl.durationSec)) : durationSec;
    const activeTemplateId = overrideTpl?.id ?? selectedTemplateId;
    const activeHook =
      overrideTpl && !analysisSummary ? overrideTpl.defaultHook : hookTitle;
    const activeCta =
      overrideTpl && !analysisSummary ? overrideTpl.defaultCta : ctaLine;

    const activeCustomAudio = audioBuffer
      ? { buffer: audioBuffer, startSec: audioStartSec }
      : useRefAudio && refTemplate?.audioBuffer
        ? { buffer: refTemplate.audioBuffer, startSec: 0 }
        : null;

    try {
      const result = await generatePhonkEditVideo({
        images: photos,
        hookTitle: activeHook,
        ctaLine: activeCta,
        brandLabel: selectedChannelTitle || undefined,
        style: activeStyle,
        transition: activeTransition,
        durationSec: activeDuration,
        templateId: activeTemplateId,
        customAudio: activeCustomAudio,
        referenceTemplate: refTemplate,
        signal: controller.signal,
        onProgress: (pct, stage) => {
          setRenderPct(pct);
          setRenderStage(stage);
        },
      });
      setVideoResult(result);
      const tplLabel = activeTemplateId ? getVideoTemplate(activeTemplateId)?.name : null;
      onAudit(
        `Video Edit (${tplLabel ? `${tplLabel}, ` : ''}${activeStyle}, ${activeTransition}, ${activeDuration}s)`
      );
      setStatusOk(
        `Video tayyor!${tplLabel ? ` (${tplLabel})` : ''} (${(result.sizeBytes / (1024 * 1024)).toFixed(2)} MB, ${result.extension.toUpperCase()} — 100% bepul).`
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Video yaratishda xatolik.');
    } finally {
      setRendering(false);
      abortRef.current = null;
    }
  };

  const handleDownloadVideo = () => {
    if (!videoResult) return;
    const a = document.createElement('a');
    a.href = videoResult.url;
    a.download = `nexus-video-edit-${Date.now()}.${videoResult.extension}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handlePublishVideo = async () => {
    if (!guardOwner()) return;
    if (!videoResult) return;
    if (!selectedChannelId) {
      setStatusError('Avval yuqoridan Telegram kanalni tanlang.');
      return;
    }
    setPublishingVideo(true);
    setStatusError(null);
    setStatusOk(null);
    try {
      const videoBase64 = await blobToBase64(videoResult.blob);
      const caption = generatedPost || `${hookTitle}\n\n${ctaLine}`;
      const res = await authFetch('/api/studio/publish-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: Number(selectedChannelId),
          caption,
          videoBase64,
          mimeType: videoResult.mimeType,
          fileName: `nexus_edit.${videoResult.extension}`,
          durationSec: videoResult.durationSec,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        link?: string | null;
        channelTitle?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Videoni kanalga yuborib bo‘lmadi.');
      onAudit(`Video → ${data.channelTitle || selectedChannelId}`);
      setStatusOk(
        data.link
          ? `Video kanalga joylandi! ${data.link}`
          : `Video "${data.channelTitle || selectedChannelId}" kanaliga muvaffaqiyatli joylandi!`
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Video yuborishda xatolik.');
    } finally {
      setPublishingVideo(false);
    }
  };

  const title =
    lang === 'ru'
      ? 'Фото → Пост и Видео Студия (Бесплатно)'
      : lang === 'en'
        ? 'Photo → Post & Free Video Studio'
        : 'Rasm → Post & Bepul Video Studio';

  const maxAudioStart = audioBuffer ? Math.max(0, Math.floor(audioBuffer.duration - durationSec)) : 0;

  return (
    <section className="p-3.5 sm:p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Camera className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{title}</span>
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Sokin · DJ · Phonk · O‘z musiqangiz · Namuna video
        </span>
      </div>

      {/* Photo Upload Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleFilesSelected(e.dataTransfer.files);
        }}
        className="p-3 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950/60 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Mahsulot rasmini yuklang (1–6 ta: pishiriq, tort, kiyim va h.k.).
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md hover:opacity-90"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Rasm yuklash</span>
            </button>
            {photos.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPhotos([]);
                  setAnalysisSummary('');
                  setGeneratedPost('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 rounded-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {photos.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {photos.map((src, idx) => (
              <div
                key={`${idx}-${src.slice(-12)}`}
                className="relative aspect-square rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-black"
              >
                <img src={src} alt={`Yuklangan rasm ${idx + 1}`} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white hover:bg-rose-600"
                  aria-label="O'chirish"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Optional Note + AI Photo Analysis */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ixtiyoriy izoh (masalan: narxi 25 000 so‘m, buyurtma uchun @username)"
          className="min-w-0 flex-1 w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
        />
        <button
          type="button"
          disabled={analyzing || photos.length === 0}
          onClick={() => void handleAnalyzePhotos()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-md disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>{analyzing ? 'Tahlil qilinmoqda...' : 'Rasmni tahlil qilib post yozish'}</span>
        </button>
      </div>

      {analysisSummary && (
        <div className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200">
          <span className="font-semibold">AI xulosasi:</span> {analysisSummary}
        </div>
      )}

      {/* Video Edit Studio Controls */}
      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-purple-500" />
            <span>9:16 Video Montaj (Reels / Telegram)</span>
          </div>
          <div className="inline-flex items-center p-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setStudioTab('templates')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                studioTab === 'templates'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Shablonlar (CapCut uslubi)
            </button>
            <button
              type="button"
              onClick={() => setStudioTab('manual')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                studioTab === 'manual'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Qo‘lda sozlash
            </button>
          </div>
        </div>

        {/* Titles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={hookTitle}
            onChange={(e) => setHookTitle(e.target.value)}
            placeholder="Video bosh sarlavhasi (masalan: YANGI PISHIRIQ)"
            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
          />
          <input
            type="text"
            value={ctaLine}
            onChange={(e) => setCtaLine(e.target.value)}
            placeholder="Oxirgi chaqiruv (masalan: Buyurtma bering!)"
            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
          />
        </div>

        {studioTab === 'templates' && (
          <VideoTemplatesPanel
            selectedTemplateId={selectedTemplateId}
            previewPhoto={photos[0] ?? null}
            hasPhotos={photos.length > 0}
            rendering={rendering}
            onSelectTemplate={handleSelectTemplate}
            onClearTemplate={() => setSelectedTemplateId(null)}
            onQuickGenerate={(tpl) => {
              handleSelectTemplate(tpl);
              void handleGenerateVideo(tpl);
            }}
          />
        )}

        {/* Music Style + Transition + Duration */}
        {studioTab === 'manual' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
              Qo‘shiq turi
            </span>
            <select
              value={phonkStyle}
              onChange={(e) => setPhonkStyle(e.target.value as PhonkStyle)}
              disabled={Boolean(audioBuffer)}
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md disabled:opacity-60"
            >
              {getAllMusicStyles().map((st) => {
                const meta = getPhonkStyleMeta(st);
                return (
                  <option key={st} value={st}>
                    {meta.label} ({meta.bpm} BPM)
                  </option>
                );
              })}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
              O‘tish animatsiyasi
            </span>
            <select
              value={transitionType}
              onChange={(e) => setTransitionType(e.target.value as TransitionType)}
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              <option value="auto">Avto Mix (Eng chiroyli)</option>
              <option value="crosszoom">Zoom Crossfade (Silliq)</option>
              <option value="whip">Whip Slide (Dinamik)</option>
              <option value="iris">Iris Flash (Yorug‘ ochilish)</option>
              <option value="dissolve">Cinema Dissolve (Yumshoq)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="flex items-center justify-between text-[10px] font-medium text-slate-500 uppercase tracking-wide">
              <span>Davomiyligi (15–60s)</span>
              <span className="font-mono text-slate-700 dark:text-slate-300 normal-case">
                {durationSec} soniya
              </span>
            </span>
            <select
              value={[15, 20, 25, 30, 45, 60].includes(durationSec) ? durationSec : 'custom'}
              onChange={(e) => {
                if (e.target.value === 'custom') return;
                const next = Math.max(15, Math.min(60, Number(e.target.value)));
                setDurationSec(next);
                if (audioBuffer) {
                  setAudioStartSec((cur) => Math.min(cur, Math.max(0, Math.floor(audioBuffer.duration - next))));
                }
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              <option value={15}>15 soniya (Tez Reels)</option>
              <option value={20}>20 soniya</option>
              <option value={25}>25 soniya</option>
              <option value={30}>30 soniya (Optimal)</option>
              <option value={45}>45 soniya (To‘liq edit)</option>
              <option value={60}>60 soniya (1 daqiqa)</option>
              {![15, 20, 25, 30, 45, 60].includes(durationSec) && (
                <option value="custom">{durationSec} soniya (Tanlangan)</option>
              )}
            </select>
            <input
              type="range"
              min={15}
              max={60}
              step={1}
              value={durationSec}
              onChange={(e) => {
                const next = Math.max(15, Math.min(60, Number(e.target.value)));
                setDurationSec(next);
                if (audioBuffer) {
                  setAudioStartSec((cur) => Math.min(cur, Math.max(0, Math.floor(audioBuffer.duration - next))));
                }
              }}
              aria-label="Video davomiyligi (15–60 soniya)"
              className="w-full accent-purple-600"
            />
          </label>
        </div>
        )}

        {/* Custom Audio Upload + Trim Slider & Reference Video Template */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {/* Custom Music */}
          <div className="p-2.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <Music className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <span>O‘z qo‘shig‘ingiz (kesib qo‘yish)</span>
              </div>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => void handleAudioSelected(e.target.files)}
              />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={loadingAudio}
                  onClick={() => audioInputRef.current?.click()}
                  className="px-2 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {loadingAudio ? '...' : audioBuffer ? 'Almashtirish' : 'Yuklash'}
                </button>
                {audioBuffer && (
                  <button
                    type="button"
                    onClick={() => {
                      stopAudioPreview();
                      setAudioBuffer(null);
                      setAudioFileName('');
                      setAudioStartSec(0);
                    }}
                    className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                    title="O‘chirish"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {audioBuffer ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="truncate">{audioFileName}</span>
                  <span className="font-mono shrink-0">
                    {formatSec(audioStartSec)} → {formatSec(Math.min(audioBuffer.duration, audioStartSec + durationSec))}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxAudioStart}
                  step={1}
                  disabled={maxAudioStart === 0}
                  value={audioStartSec}
                  onChange={(e) => {
                    stopAudioPreview();
                    setAudioStartSec(Number(e.target.value));
                  }}
                  className="w-full accent-blue-600 disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={handlePreviewAudioSlice}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded"
                >
                  {previewPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{previewPlaying ? 'To‘xtatish' : 'Kesilgan joyni eshitish'}</span>
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                MP3/M4A/WAV yuklasangiz, kerakli joyini kesib, ritmiga mos montaj qiladi.
              </p>
            )}
          </div>

          {/* Reference Video Template */}
          <div className="p-2.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <Video className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                <span>Namuna video (shablon uslubi)</span>
              </div>
              <input
                ref={refVideoInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => void handleRefVideoSelected(e.target.files)}
              />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={analyzingRef}
                  onClick={() => refVideoInputRef.current?.click()}
                  className="px-2 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {analyzingRef ? 'Tahlil...' : refTemplate ? 'Almashtirish' : 'Yuklash'}
                </button>
                {refTemplate && (
                  <button
                    type="button"
                    onClick={() => setRefTemplate(null)}
                    className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                    title="O‘chirish"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {refTemplate ? (
              <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-2">
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                    style={{ backgroundColor: refTemplate.accentColor }}
                  />
                  <span className="truncate">{refTemplate.fileName}</span>
                  <span className="shrink-0 font-mono">{refTemplate.cutTimesSec.length} o‘tish</span>
                </div>
                {refTemplate.audioBuffer && !audioBuffer && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={useRefAudio}
                      onChange={(e) => setUseRefAudio(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Namuna video musiqasini ishlatish</span>
                  </label>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Yoqqan videoni yuklang — kadr almashish tezligi, rang va musiqasini sizning rasmlaringizga moslab beradi.
              </p>
            )}
          </div>
        </div>

        {/* Render Button */}
        <button
          type="button"
          disabled={rendering || photos.length === 0}
          onClick={() => void handleGenerateVideo()}
          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white rounded-md disabled:opacity-50"
        >
          {rendering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
          <span>{rendering ? `${renderPct}% yaratilmoqda...` : 'Video yaratish (Bepul)'}</span>
        </button>

        {rendering && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
              <span>{renderStage}</span>
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="text-rose-600 hover:underline"
              >
                Bekor qilish
              </button>
            </div>
            <div className="h-1.5 w-full rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-purple-600 transition-all duration-150"
                style={{ width: `${renderPct}%` }}
              />
            </div>
          </div>
        )}

        {videoResult && (
          <div className="space-y-2.5 pt-1">
            <div className="mx-auto max-w-[260px] rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-black aspect-[9/16]">
              <video
                src={videoResult.url}
                controls
                playsInline
                loop
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={handleDownloadVideo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md hover:opacity-90"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Videoni yuklab olish (.{videoResult.extension})</span>
              </button>
              <button
                type="button"
                disabled={publishingVideo || !selectedChannelId}
                onClick={() => void handlePublishVideo()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md disabled:opacity-50"
              >
                {publishingVideo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>{publishingVideo ? 'MP4 tayyorlanib yuborilmoqda...' : 'Telegram kanalga yuborish'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {statusOk && (
        <div className="p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 break-words">
          {statusOk}
        </div>
      )}
      {statusError && (
        <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 break-words">
          {statusError}
        </div>
      )}
    </section>
  );
};
