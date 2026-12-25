import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Film,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  generatePhonkEditVideo,
  getPhonkStyleMeta,
  type PhonkStyle,
  type PhonkVideoResult,
} from '../lib/phonkVideoGenerator';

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
  const [photos, setPhotos] = useState<string[]>([]);
  const [note, setNote] = useState<string>('');
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysisSummary, setAnalysisSummary] = useState<string>('');
  const [generatedPost, setGeneratedPost] = useState<string>('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusOk, setStatusOk] = useState<string | null>(null);

  // Phonk video state
  const [phonkStyle, setPhonkStyle] = useState<PhonkStyle>('drift');
  const [durationSec, setDurationSec] = useState<8 | 12 | 15>(12);
  const [hookTitle, setHookTitle] = useState<string>('TAYYOR BO‘LDI!');
  const [ctaLine, setCtaLine] = useState<string>('Buyurtma berish uchun yozing!');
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
        'Rasm tahlil qilindi! Post Qoralamalar ro‘yxatiga sizning rasmingiz bilan qo‘shildi. Pastdan Phonk video ham yaratishingiz mumkin.'
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Xatolik yuz berdi.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!guardOwner()) return;
    if (photos.length === 0) {
      setStatusError('Phonk video yaratish uchun avval kamida 1 ta rasm yuklang.');
      return;
    }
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
    try {
      const result = await generatePhonkEditVideo({
        images: photos,
        hookTitle,
        ctaLine,
        brandLabel: selectedChannelTitle || undefined,
        style: phonkStyle,
        durationSec,
        signal: controller.signal,
        onProgress: (pct, stage) => {
          setRenderPct(pct);
          setRenderStage(stage);
        },
      });
      setVideoResult(result);
      onAudit(`Phonk Video (${phonkStyle}, ${durationSec}s)`);
      setStatusOk(
        `Phonk video tayyor! (${(result.sizeBytes / (1024 * 1024)).toFixed(2)} MB, ${result.extension.toUpperCase()} — 100% bepul).`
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
    a.download = `nexus-phonk-edit-${Date.now()}.${videoResult.extension}`;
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
          fileName: `nexus_phonk.${videoResult.extension}`,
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
      ? 'Фото → Пост и Phonk Видео (Бесплатно)'
      : lang === 'en'
        ? 'Photo → Post & Free Phonk Video Studio'
        : 'Rasm → Post & Bepul Phonk Video Studio';

  return (
    <section className="p-3.5 sm:p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <Camera className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{title}</span>
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Vision AI + 9:16 Phonk Edit (0 so‘m)
        </span>
      </div>

      {/* Upload Dropzone */}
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
            Mahsulot rasmini yuklang (masalan: pishiriq, tort, kiyim — 1 dan 6 tagacha).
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

      {/* Optional Note + Analyze Button */}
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

      {/* Free Phonk Edit Video Controls */}
      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-purple-500" />
            <span>Phonk Edit Video (9:16 Reels / Telegram)</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Beat shake · RGB glitch · Flash · Sintez Phonk musiqa
          </span>
        </div>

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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            value={phonkStyle}
            onChange={(e) => setPhonkStyle(e.target.value as PhonkStyle)}
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
          >
            {(['drift', 'slowed', 'hard'] as PhonkStyle[]).map((st) => {
              const meta = getPhonkStyleMeta(st);
              return (
                <option key={st} value={st}>
                  {meta.label} ({meta.bpm} BPM)
                </option>
              );
            })}
          </select>

          <select
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value) as 8 | 12 | 15)}
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
          >
            <option value={8}>8 soniya (Tez Reels)</option>
            <option value={12}>12 soniya (Optimal)</option>
            <option value={15}>15 soniya (To‘liq Drop)</option>
          </select>

          <button
            type="button"
            disabled={rendering || photos.length === 0}
            onClick={() => void handleGenerateVideo()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white rounded-md disabled:opacity-50"
          >
            {rendering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
            <span>{rendering ? `${renderPct}% yaratilmoqda...` : 'Phonk Video yaratish'}</span>
          </button>
        </div>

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
                <span>{publishingVideo ? 'Yuborilmoqda...' : 'Telegram kanalga yuborish'}</span>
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
