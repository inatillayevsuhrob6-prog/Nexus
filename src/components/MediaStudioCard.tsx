import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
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
  getPhonkStyleMeta,
  getTrendMusicStyles,
  type MediaClipInput,
  type PhonkStyle,
  type PhonkVideoResult,
  type ReferenceVideoTemplate,
  type TransitionType,
} from '../lib/phonkVideoGenerator';
import { getVideoTemplate, type VideoTemplate, type VideoTemplateId } from '../lib/videoTemplates';
import { VideoTemplatesPanel, type SavedCapCutLink } from './VideoTemplatesPanel';

interface MediaItem {
  id: string;
  kind: 'image' | 'video';
  src: string; // data URL for image, object URL for video
  thumbUrl: string; // preview image URL
  durationSec?: number;
  audioBuffer?: AudioBuffer | null;
  name?: string;
}

const CLASSIC_MUSIC_STYLES: PhonkStyle[] = ['chill', 'cinematic', 'dj', 'drift', 'slowed', 'hard'];
const MAX_MEDIA_ITEMS = 8;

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

async function readVideoMetadataAndThumb(file: File): Promise<{
  objectUrl: string;
  durationSec: number;
  thumbUrl: string;
}> {
  const objectUrl = URL.createObjectURL(file);
  const { durationSec, thumbUrl } = await new Promise<{ durationSec: number; thumbUrl: string }>(
    (resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      video.playsInline = true;
      video.src = objectUrl;

      let settled = false;
      const done = (dur: number, thumb: string) => {
        if (settled) return;
        settled = true;
        video.removeAttribute('src');
        video.load();
        resolve({ durationSec: dur, thumbUrl: thumb });
      };

      const fail = (msg: string) => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(objectUrl);
        reject(new Error(msg));
      };

      const captureFrame = (dur: number) => {
        let thumb = '';
        try {
          const vw = video.videoWidth || 360;
          const vh = video.videoHeight || 640;
          const ratio = Math.min(1, 360 / Math.max(vw, vh));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(vw * ratio));
          canvas.height = Math.max(1, Math.round(vh * ratio));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            thumb = canvas.toDataURL('image/jpeg', 0.72);
          }
        } catch {
          thumb = '';
        }
        done(dur, thumb);
      };

      video.onloadedmetadata = () => {
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? Math.min(60, video.duration) : 3.5;
        const seekAt = Math.min(0.25, Math.max(0, dur * 0.1));
        if (seekAt > 0 && video.readyState >= 1) {
          video.onseeked = () => captureFrame(dur);
          try {
            video.currentTime = seekAt;
          } catch {
            captureFrame(dur);
          }
        } else {
          captureFrame(dur);
        }
      };

      video.onerror = () => fail('Video faylini ochib bo‘lmadi. MP4, WebM yoki MOV yuklang.');
    }
  );
  return { objectUrl, durationSec: Math.round(durationSec * 10) / 10, thumbUrl };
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

  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [keepClipAudio, setKeepClipAudio] = useState<boolean>(false);
  const mediaItemsRef = useRef<MediaItem[]>([]);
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
  const [phonkStyle, setPhonkStyle] = useState<PhonkStyle>('ozon_trend');
  const [transitionType, setTransitionType] = useState<TransitionType>('auto');
  const [durationSec, setDurationSec] = useState<number>(15);
  const [hookTitle, setHookTitle] = useState<string>('TAYYOR BO‘LDI!');
  const [ctaLine, setCtaLine] = useState<string>('Buyurtma berish uchun yozing!');

  const photos = mediaItems.filter((m) => m.kind === 'image').map((m) => m.src);
  const videoClips = mediaItems.filter((m) => m.kind === 'video');
  const totalVideoSec = Math.round(
    videoClips.reduce((sum, v) => sum + (v.durationSec || 3.5), 0) * 10
  ) / 10;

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
  const [loadingCapCutId, setLoadingCapCutId] = useState<string | null>(null);
  const [renderPct, setRenderPct] = useState<number>(0);
  const [renderStage, setRenderStage] = useState<string>('');
  const [videoResult, setVideoResult] = useState<PhonkVideoResult | null>(null);
  const [publishingVideo, setPublishingVideo] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  // CapCut-style "select photos/videos for this template" modal state
  interface PendingTemplatePicker {
    label: string;
    subtitle: string;
    style: PhonkStyle;
    transition: TransitionType;
    durationSec: number;
    templateId: VideoTemplateId | null;
    hookTitle?: string;
    referenceTemplate?: ReferenceVideoTemplate | null;
    useRefAudioOverride?: boolean;
  }
  const [pendingPicker, setPendingPicker] = useState<PendingTemplatePicker | null>(null);
  const [pickerSelectedIds, setPickerSelectedIds] = useState<string[]>([]);
  const modalFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (videoResult?.url) URL.revokeObjectURL(videoResult.url);
    };
  }, [videoResult?.url]);

  useEffect(() => {
    mediaItemsRef.current = mediaItems;
  }, [mediaItems]);

  useEffect(() => {
    return () => {
      previewCtxRef.current?.close().catch(() => {});
      mediaItemsRef.current.forEach((item) => {
        if (item.kind === 'video' && item.src.startsWith('blob:')) {
          URL.revokeObjectURL(item.src);
        }
      });
    };
  }, []);

  const stopAudioPreview = () => {
    if (previewCtxRef.current) {
      previewCtxRef.current.close().catch(() => {});
      previewCtxRef.current = null;
    }
    setPreviewPlaying(false);
  };

  const handleFilesSelected = async (fileList: FileList | null): Promise<MediaItem[]> => {
    if (!fileList || fileList.length === 0) return [];
    setStatusError(null);
    setStatusOk(null);
    try {
      const remaining = Math.max(0, MAX_MEDIA_ITEMS - mediaItems.length);
      if (remaining === 0) {
        setStatusError(`Maksimal ${MAX_MEDIA_ITEMS} ta rasm yoki video yuklash mumkin.`);
        return [];
      }
      const picked = Array.from(fileList)
        .filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
        .slice(0, remaining);
      if (picked.length === 0) {
        setStatusError('Rasm (JPG, PNG, WEBP) yoki qisqa video (MP4, WebM, MOV) yuklang.');
        return [];
      }

      const added: MediaItem[] = [];
      for (const file of picked) {
        if (file.type.startsWith('video/')) {
          const meta = await readVideoMetadataAndThumb(file);
          let clipAudio: AudioBuffer | null = null;
          try {
            clipAudio = await decodeAudioFromFile(file);
          } catch {
            clipAudio = null;
          }
          added.push({
            id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            kind: 'video',
            src: meta.objectUrl,
            thumbUrl: meta.thumbUrl,
            durationSec: meta.durationSec,
            audioBuffer: clipAudio,
            name: file.name,
          });
        } else {
          const compressed = await compressImageFile(file);
          added.push({
            id: `i-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            kind: 'image',
            src: compressed,
            thumbUrl: compressed,
            name: file.name,
          });
        }
      }
      setMediaItems((prev) => [...prev, ...added].slice(0, MAX_MEDIA_ITEMS));
      const addedVideos = added.filter((a) => a.kind === 'video');
      if (addedVideos.length > 0) {
        const secs = Math.round(addedVideos.reduce((s, v) => s + (v.durationSec || 0), 0) * 10) / 10;
        setStatusOk(
          `${addedVideos.length} ta video qo‘shildi (${secs}s). Montajda har bir video kesilmasdan TO‘LIQ ko‘rsatiladi!`
        );
      }
      return added;
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Fayl yuklashda xatolik.');
      return [];
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (modalFileInputRef.current) modalFileInputRef.current.value = '';
    }
  };

  const handleRemoveMediaItem = (id: string) => {
    setMediaItems((prev) => {
      const target = prev.find((m) => m.id === id);
      if (target && target.kind === 'video' && target.src.startsWith('blob:')) {
        URL.revokeObjectURL(target.src);
      }
      return prev.filter((m) => m.id !== id);
    });
  };

  const handleClearMediaItems = () => {
    mediaItems.forEach((m) => {
      if (m.kind === 'video' && m.src.startsWith('blob:')) {
        URL.revokeObjectURL(m.src);
      }
    });
    setMediaItems([]);
    setAnalysisSummary('');
    setGeneratedPost('');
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

  interface GenerateOverrides {
    style?: PhonkStyle;
    transition?: TransitionType;
    durationSec?: number;
    templateId?: VideoTemplateId | null;
    hookTitle?: string;
    ctaLine?: string;
    referenceTemplate?: ReferenceVideoTemplate | null;
    useRefAudioOverride?: boolean;
    labelOverride?: string;
    itemsOverride?: MediaItem[];
  }

  const handleGenerateVideo = async (overrideTpl?: VideoTemplate, customOverrides?: GenerateOverrides) => {
    if (!guardOwner()) return;
    const sourceItems = customOverrides?.itemsOverride ?? mediaItems;
    if (sourceItems.length === 0) {
      setStatusError('Video yaratish uchun avval kamida 1 ta rasm yoki qisqa video yuklang.');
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

    const activeStyle = customOverrides?.style ?? overrideTpl?.musicStyle ?? phonkStyle;
    const activeTransition = customOverrides?.transition ?? overrideTpl?.transition ?? transitionType;
    const activeDuration = Math.max(
      15,
      Math.min(60, customOverrides?.durationSec ?? (overrideTpl ? overrideTpl.durationSec : durationSec))
    );
    const activeTemplateId =
      customOverrides?.templateId !== undefined
        ? customOverrides.templateId
        : (overrideTpl?.id ?? selectedTemplateId);
    const activeHook =
      customOverrides?.hookTitle ??
      (overrideTpl && !analysisSummary ? overrideTpl.defaultHook : hookTitle);
    const activeCta =
      customOverrides?.ctaLine ??
      (overrideTpl && !analysisSummary ? overrideTpl.defaultCta : ctaLine);
    const activeRefTemplate =
      customOverrides?.referenceTemplate !== undefined ? customOverrides.referenceTemplate : refTemplate;
    const allowRefAudio =
      customOverrides?.useRefAudioOverride !== undefined ? customOverrides.useRefAudioOverride : useRefAudio;

    const activeCustomAudio = audioBuffer
      ? { buffer: audioBuffer, startSec: audioStartSec }
      : allowRefAudio && activeRefTemplate?.audioBuffer
        ? { buffer: activeRefTemplate.audioBuffer, startSec: 0 }
        : null;

    const mediaClips: MediaClipInput[] = sourceItems.map((m) => ({
      kind: m.kind,
      src: m.src,
      durationSec: m.durationSec,
      audioBuffer: m.audioBuffer ?? null,
      name: m.name,
    }));
    const sourceImages = sourceItems.filter((m) => m.kind === 'image').map((m) => m.src);

    try {
      const result = await generatePhonkEditVideo({
        images: sourceImages,
        mediaClips,
        keepClipAudio,
        hookTitle: activeHook,
        ctaLine: activeCta,
        brandLabel: selectedChannelTitle || undefined,
        style: activeStyle,
        transition: activeTransition,
        durationSec: activeDuration,
        templateId: activeTemplateId,
        customAudio: activeCustomAudio,
        referenceTemplate: activeRefTemplate,
        signal: controller.signal,
        onProgress: (pct, stage) => {
          setRenderPct(pct);
          setRenderStage(stage);
        },
      });
      setVideoResult(result);
      const tplLabel =
        customOverrides?.labelOverride ??
        (activeTemplateId ? getVideoTemplate(activeTemplateId)?.name : null);
      const styleLabel = getPhonkStyleMeta(activeStyle).label;
      onAudit(
        `Video Edit (${tplLabel ? `${tplLabel}, ` : ''}${styleLabel}, ${activeTransition}, ${result.durationSec}s)`
      );
      setStatusOk(
        `Video tayyor!${tplLabel ? ` (${tplLabel})` : ''} (${result.durationSec}s, ${(result.sizeBytes / (1024 * 1024)).toFixed(2)} MB, ${result.extension.toUpperCase()} — 100% bepul).`
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Video yaratishda xatolik.');
    } finally {
      setRendering(false);
      abortRef.current = null;
    }
  };

  const openTemplatePicker = (cfg: PendingTemplatePicker) => {
    setPendingPicker(cfg);
    // Pre-select existing items so user can either keep/reorder/uncheck or upload new ones
    setPickerSelectedIds(mediaItems.map((m) => m.id));
  };

  const handleTogglePickerItem = (id: string) => {
    setPickerSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePickerUploadFiles = async (files: FileList | null) => {
    const added = await handleFilesSelected(files);
    if (added.length > 0) {
      setPickerSelectedIds((prev) => [...prev, ...added.map((a) => a.id)]);
    }
  };

  const handleConfirmTemplatePicker = async () => {
    if (!pendingPicker) return;
    const chosen = pickerSelectedIds
      .map((id) => mediaItems.find((m) => m.id === id))
      .filter((m): m is MediaItem => Boolean(m));
    if (chosen.length === 0) return;

    const cfg = pendingPicker;
    setPendingPicker(null);
    await handleGenerateVideo(undefined, {
      style: cfg.style,
      transition: cfg.transition,
      durationSec: cfg.durationSec,
      templateId: cfg.templateId,
      hookTitle: cfg.hookTitle,
      referenceTemplate: cfg.referenceTemplate,
      useRefAudioOverride: cfg.useRefAudioOverride,
      labelOverride: cfg.label,
      itemsOverride: chosen,
    });
  };

  const handleUseSavedCapCut = async (item: SavedCapCutLink) => {
    if (!guardOwner()) return;
    setLoadingCapCutId(item.id);
    setStatusError(null);
    setStatusOk(null);
    try {
      const infoRes = await authFetch('/api/studio/capcut-template-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: item.url, title: item.title }),
      });
      const info = (await infoRes.json()) as {
        ok?: boolean;
        title?: string;
        durationSec?: number;
        suggestedStyle?: PhonkStyle;
        suggestedTemplateId?: VideoTemplateId;
        suggestedTransition?: TransitionType;
        hookTitle?: string;
        previewVideoUrl?: string | null;
        source?: 'capcut-page' | 'title-match';
        error?: string;
      };
      if (!infoRes.ok) throw new Error(info.error || 'CapCut shablonini o‘qib bo‘lmadi.');

      let extractedRef: ReferenceVideoTemplate | null = null;
      if (info.previewVideoUrl) {
        try {
          const vidRes = await authFetch('/api/studio/capcut-template-video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ videoUrl: info.previewVideoUrl }),
          });
          if (vidRes.ok) {
            const vidBlob = await vidRes.blob();
            if (vidBlob.size > 50_000) {
              const file = new File([vidBlob], 'capcut_template.mp4', {
                type: vidBlob.type || 'video/mp4',
              });
              extractedRef = await analyzeReferenceVideo(file);
            }
          }
        } catch {
          extractedRef = null;
        }
      }

      const nextStyle: PhonkStyle = extractedRef?.suggestedStyle ?? info.suggestedStyle ?? 'drift';
      const nextTplId: VideoTemplateId = info.suggestedTemplateId ?? 'velocity_beat';
      const nextTrans: TransitionType = info.suggestedTransition ?? 'auto';
      const nextDur = Math.max(
        15,
        Math.min(60, Math.round(extractedRef?.durationSec || info.durationSec || 15))
      );
      const nextHook = !analysisSummary && info.hookTitle ? info.hookTitle : hookTitle;

      setPhonkStyle(nextStyle);
      setSelectedTemplateId(nextTplId);
      setTransitionType(nextTrans);
      setDurationSec(nextDur);
      if (nextHook !== hookTitle) setHookTitle(nextHook);
      if (extractedRef) {
        setRefTemplate(extractedRef);
        setUseRefAudio(Boolean(extractedRef.audioBuffer));
      }

      openTemplatePicker({
        label: `CapCut: ${item.title}`,
        subtitle:
          `${getPhonkStyleMeta(nextStyle).label} · ${nextDur}s` +
          (extractedRef ? ' · asl ritm & rang olindi' : ''),
        style: nextStyle,
        transition: nextTrans,
        durationSec: nextDur,
        templateId: nextTplId,
        hookTitle: nextHook,
        referenceTemplate: extractedRef ?? refTemplate,
        useRefAudioOverride: extractedRef ? Boolean(extractedRef.audioBuffer) : useRefAudio,
      });
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'CapCut shablonini qo‘llashda xatolik.');
    } finally {
      setLoadingCapCutId(null);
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
          3–4s kliplar (to‘liq) · Trend qo‘shiqlar (Ozon, Reels) · 8 xil o‘tish
        </span>
      </div>

      {/* Photo & Short Video Clip Upload Dropzone */}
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
            Rasm yoki qisqa video (3–4s MP4/MOV/WebM) yuklang — har bir video to‘liq qo‘yiladi (maks. {MAX_MEDIA_ITEMS} ta).
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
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
              <span>Rasm / Video yuklash</span>
            </button>
            {mediaItems.length > 0 && (
              <button
                type="button"
                onClick={handleClearMediaItems}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 rounded-md"
                aria-label="Hammasini o'chirish"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {mediaItems.length > 0 && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2">
              {mediaItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="relative aspect-square rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-black"
                >
                  {item.thumbUrl ? (
                    <img
                      src={item.thumbUrl}
                      alt={item.name || `Media ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/70">
                      <Video className="w-5 h-5" />
                    </div>
                  )}
                  {item.kind === 'video' && (
                    <span className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white">
                      <Video className="w-2.5 h-2.5" />
                      {item.durationSec ? `${item.durationSec}s` : 'video'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveMediaItem(item.id)}
                    className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white hover:bg-rose-600"
                    aria-label="O'chirish"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            {videoClips.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-700 dark:text-slate-300">
                <span>
                  <strong>{videoClips.length} ta video</strong> — to‘liq ko‘rsatiladi (~{totalVideoSec}s
                  {photos.length > 0 ? ` + ${photos.length} rasm` : ''})
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={keepClipAudio}
                    onChange={(e) => setKeepClipAudio(e.target.checked)}
                    className="rounded border-slate-300 accent-purple-600"
                  />
                  <span>Videodagi asl ovozni ham qo‘shish</span>
                </label>
              </div>
            )}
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
            previewPhoto={mediaItems[0]?.thumbUrl ?? null}
            hasPhotos={mediaItems.length > 0}
            rendering={rendering}
            loadingCapCutId={loadingCapCutId}
            onSelectTemplate={handleSelectTemplate}
            onClearTemplate={() => setSelectedTemplateId(null)}
            onQuickGenerate={(tpl) => {
              handleSelectTemplate(tpl);
              openTemplatePicker({
                label: tpl.name,
                subtitle: `${getPhonkStyleMeta(tpl.musicStyle).label} · ${Math.max(15, Math.min(60, tpl.durationSec))}s`,
                style: tpl.musicStyle,
                transition: tpl.transition,
                durationSec: Math.max(15, Math.min(60, tpl.durationSec)),
                templateId: tpl.id,
                hookTitle: !analysisSummary ? tpl.defaultHook : hookTitle,
              });
            }}
            onUseSavedCapCut={(item) => void handleUseSavedCapCut(item)}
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
              <optgroup label="🔥 Trend qo‘shiqlar (Ozon, Reels)">
                {getTrendMusicStyles().map((st) => {
                  const meta = getPhonkStyleMeta(st);
                  return (
                    <option key={st} value={st}>
                      {meta.label} ({meta.bpm} BPM)
                    </option>
                  );
                })}
              </optgroup>
              <optgroup label="🎵 Klassik & DJ / Phonk">
                {CLASSIC_MUSIC_STYLES.map((st) => {
                  const meta = getPhonkStyleMeta(st);
                  return (
                    <option key={st} value={st}>
                      {meta.label} ({meta.bpm} BPM)
                    </option>
                  );
                })}
              </optgroup>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
              O‘tish effekti
            </span>
            <select
              value={transitionType}
              onChange={(e) => setTransitionType(e.target.value as TransitionType)}
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
            >
              <option value="auto">Avto Har xil (Takrorlanmaydi)</option>
              <option value="crosszoom">Zoom Crossfade (Silliq)</option>
              <option value="whip">Whip Slide (Yonma-yon)</option>
              <option value="slideup">Slide Up (Pastdan yuqoriga)</option>
              <option value="zoomout">Zoom Out (Orqaga ochilish)</option>
              <option value="spinzoom">Spin Zoom (Aylanib kirish)</option>
              <option value="flashcut">Flash Cut (Foto chaqnash)</option>
              <option value="iris">Iris Flash (Doira ochilish)</option>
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
          disabled={rendering || mediaItems.length === 0}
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

      {/* CapCut-style "Select Photos / Videos for this template" Modal */}
      {pendingPicker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingPicker(null);
          }}
        >
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-start justify-between gap-2 p-4 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Rasm yoki video belgilang
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {pendingPicker.label} · {pendingPicker.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingPicker(null)}
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                ref={modalFileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={(e) => void handlePickerUploadFiles(e.target.files)}
              />

              <button
                type="button"
                onClick={() => modalFileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg border-2 border-dashed border-cyan-400 dark:border-cyan-600 bg-cyan-50/60 dark:bg-cyan-950/30 text-cyan-800 dark:text-cyan-200 text-xs font-semibold hover:bg-cyan-100/70 dark:hover:bg-cyan-950/50 transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {mediaItems.length === 0
                    ? 'Rasm yoki qisqa video yuklash (1–8 ta)'
                    : '+ Yana rasm yoki video qo‘shish'}
                </span>
              </button>

              {mediaItems.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                    <span>Tartib bo‘yicha bosing ({pickerSelectedIds.length} ta belgilandi)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPickerSelectedIds((prev) =>
                          prev.length === mediaItems.length ? [] : mediaItems.map((m) => m.id)
                        )
                      }
                      className="text-cyan-600 dark:text-cyan-400 font-medium hover:underline"
                    >
                      {pickerSelectedIds.length === mediaItems.length
                        ? 'Barchasini olib tashlash'
                        : 'Barchasini tanlash'}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {mediaItems.map((item, idx) => {
                      const orderIdx = pickerSelectedIds.indexOf(item.id);
                      const isChecked = orderIdx >= 0;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleTogglePickerItem(item.id)}
                          className={`relative aspect-square rounded-lg overflow-hidden border-2 transition-all bg-black ${
                            isChecked
                              ? 'border-cyan-500 ring-2 ring-cyan-500/40 scale-[0.98]'
                              : 'border-slate-200 dark:border-slate-700 opacity-70 hover:opacity-100'
                          }`}
                        >
                          {item.thumbUrl ? (
                            <img
                              src={item.thumbUrl}
                              alt={item.name || `Media ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-white/70">
                              <Video className="w-5 h-5" />
                            </div>
                          )}
                          {item.kind === 'video' && (
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-white">
                              {item.durationSec ? `${item.durationSec}s` : 'video'}
                            </span>
                          )}
                          <span
                            className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shadow ${
                              isChecked
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-black/55 border border-white/60 text-transparent'
                            }`}
                          >
                            {isChecked ? orderIdx + 1 : <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-2">
                  Avval kamida 1 ta rasm yoki 3–4 soniyali video belgilang.
                </p>
              )}

              {mediaItems.some((m) => m.kind === 'video' && pickerSelectedIds.includes(m.id)) && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={keepClipAudio}
                    onChange={(e) => setKeepClipAudio(e.target.checked)}
                    className="rounded border-slate-300 accent-cyan-500"
                  />
                  <span>Videodagi asl ovozni ham qo‘shish</span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
              <button
                type="button"
                onClick={() => setPendingPicker(null)}
                className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-white dark:hover:bg-slate-900"
              >
                Bekor
              </button>
              <button
                type="button"
                disabled={pickerSelectedIds.length === 0 || rendering}
                onClick={() => void handleConfirmTemplatePicker()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md disabled:opacity-45"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {pickerSelectedIds.length > 0
                    ? `Videoni yaratish (${pickerSelectedIds.length} ta)`
                    : 'Avval rasm belgilang'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
