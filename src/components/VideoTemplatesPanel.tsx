import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clapperboard, ExternalLink, Link2, Loader2, Play, Plus, Trash2 } from 'lucide-react';
import {
  buildCapCutTemplatesUrl,
  CAPCUT_OFFICIAL_URLS,
  normalizeSafeCapCutUrl,
  TEMPLATE_CATEGORIES,
  VIDEO_TEMPLATES,
  type TemplateCategory,
  type VideoTemplate,
  type VideoTemplateId,
} from '../lib/videoTemplates';
import { getPhonkStyleMeta } from '../lib/phonkVideoGenerator';

export interface SavedCapCutLink {
  id: string;
  title: string;
  url: string;
}

const CAPCUT_SAVED_KEY = 'nexus_saved_capcut_templates_v1';

function loadSavedCapCutLinks(): SavedCapCutLink[] {
  try {
    const raw = localStorage.getItem(CAPCUT_SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedCapCutLink =>
          item &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          typeof item.url === 'string' &&
          Boolean(normalizeSafeCapCutUrl(item.url))
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

interface VideoTemplatesPanelProps {
  selectedTemplateId: VideoTemplateId | null;
  previewPhoto?: string | null;
  hasPhotos: boolean;
  rendering: boolean;
  loadingCapCutId?: string | null;
  onSelectTemplate: (tpl: VideoTemplate) => void;
  onClearTemplate: () => void;
  onQuickGenerate: (tpl: VideoTemplate) => void;
  onUseSavedCapCut?: (item: SavedCapCutLink) => void;
}

const MiniFrameArt: React.FC<{ tpl: VideoTemplate; previewPhoto?: string | null }> = ({
  tpl,
  previewPhoto,
}) => {
  const bgStyle: React.CSSProperties = { background: tpl.previewBg };

  return (
    <div
      className="relative aspect-[9/14] w-full rounded-md overflow-hidden border border-white/10"
      style={bgStyle}
    >
      {/* Optional live user photo inside template preview */}
      {previewPhoto && tpl.frameMode !== 'polaroid' && tpl.frameMode !== 'split' && (
        <img
          src={previewPhoto}
          alt={tpl.name}
          className="absolute inset-0 w-full h-full object-cover opacity-80"
          style={{ filter: tpl.colorFilter }}
        />
      )}

      {/* Template-specific signature frame miniature */}
      {tpl.frameMode === 'polaroid' && (
        <div className="absolute inset-0 flex items-center justify-center p-2.5">
          {previewPhoto && (
            <img
              src={previewPhoto}
              alt=""
              className="absolute inset-0 w-full h-full object-cover blur-md opacity-45 scale-110"
            />
          )}
          <div className="relative w-[78%] bg-slate-50 p-1.5 pb-4 rounded-[3px] shadow-xl -rotate-3">
            <div className="aspect-[4/4.5] w-full bg-slate-300 overflow-hidden">
              {previewPhoto ? (
                <img src={previewPhoto} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-300 to-slate-500" />
              )}
            </div>
            <div className="h-1 w-8 bg-slate-400/70 rounded mx-auto mt-2" />
          </div>
        </div>
      )}

      {tpl.frameMode === 'film35' && (
        <>
          <div className="absolute inset-y-0 left-0 w-2.5 bg-zinc-950 flex flex-col justify-around py-1 items-center">
            {Array.from({ length: 6 }).map((_, i) => (
              <span key={i} className="w-1.5 h-2 rounded-[1px] bg-zinc-700" />
            ))}
          </div>
          <div className="absolute inset-y-0 right-0 w-2.5 bg-zinc-950 flex flex-col justify-around py-1 items-center">
            {Array.from({ length: 6 }).map((_, i) => (
              <span key={i} className="w-1.5 h-2 rounded-[1px] bg-zinc-700" />
            ))}
          </div>
          <div className="absolute top-1.5 left-3.5 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
            <span className="text-[7px] font-mono font-bold text-amber-100">REC</span>
          </div>
        </>
      )}

      {tpl.frameMode === 'luxury' && (
        <div className="absolute inset-2 border border-amber-300/80 pointer-events-none">
          <div className="absolute inset-1 border border-amber-100/35" />
          <span className="absolute -top-1 -left-1 w-2 h-2 bg-amber-300 rotate-45" />
          <span className="absolute -top-1 -right-1 w-2 h-2 bg-amber-300 rotate-45" />
          <span className="absolute -bottom-1 -left-1 w-2 h-2 bg-amber-300 rotate-45" />
          <span className="absolute -bottom-1 -right-1 w-2 h-2 bg-amber-300 rotate-45" />
        </div>
      )}

      {tpl.frameMode === 'neon' && (
        <>
          <span className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-cyan-300" />
          <span className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-pink-400" />
          <span className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-pink-400" />
          <span className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-cyan-300" />
        </>
      )}

      {tpl.frameMode === 'split' && (
        <div className="absolute inset-0 flex flex-col gap-0.5 bg-sky-400/90">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="flex-1 bg-slate-900 overflow-hidden">
              {previewPhoto ? (
                <img
                  src={previewPhoto}
                  alt=""
                  className="w-full h-full object-cover opacity-85"
                  style={{ objectPosition: idx === 0 ? 'top' : idx === 1 ? 'center' : 'bottom' }}
                />
              ) : (
                <div
                  className="w-full h-full"
                  style={{
                    background:
                      idx === 0
                        ? 'linear-gradient(90deg,#1e3a8a,#3b82f6)'
                        : idx === 1
                          ? 'linear-gradient(90deg,#0f172a,#0284c7)'
                          : 'linear-gradient(90deg,#312e81,#ec4899)',
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {tpl.frameMode === 'minimal' && (
        <div className="absolute inset-2 rounded-lg border border-white/40 pointer-events-none" />
      )}

      {tpl.frameMode === 'bakery' && (
        <div className="absolute inset-1.5 rounded-xl border border-amber-200/50 pointer-events-none shadow-[inset_0_0_24px_rgba(251,191,36,0.28)]" />
      )}

      {tpl.frameMode === 'flash' && (
        <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/35 to-transparent pointer-events-none" />
      )}

      {tpl.frameMode === 'dream' && (
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(192,132,252,0.42),transparent_65%)] pointer-events-none" />
      )}

      {/* Subtle bottom scrim with tag & title */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-1.5 pt-5 text-left">
        <span
          className="inline-block text-[8px] font-bold px-1.5 py-0.5 rounded tracking-wider uppercase mb-0.5"
          style={{
            backgroundColor: `${tpl.accent}28`,
            color: tpl.accent === '#ffffff' || tpl.accent === '#f8fafc' || tpl.accent === '#e2e8f0' ? '#ffffff' : tpl.accent,
            border: `1px solid ${tpl.accent}66`,
          }}
        >
          {tpl.tag}
        </span>
        <div className="text-[10px] font-bold text-white leading-tight truncate">
          {tpl.defaultHook}
        </div>
      </div>
    </div>
  );
};

export const VideoTemplatesPanel: React.FC<VideoTemplatesPanelProps> = ({
  selectedTemplateId,
  previewPhoto,
  hasPhotos,
  rendering,
  loadingCapCutId,
  onSelectTemplate,
  onClearTemplate,
  onQuickGenerate,
  onUseSavedCapCut,
}) => {
  const [category, setCategory] = useState<TemplateCategory>('all');
  const [savedLinks, setSavedLinks] = useState<SavedCapCutLink[]>(() => loadSavedCapCutLinks());
  const [newCapCutUrl, setNewCapCutUrl] = useState<string>('');
  const [newCapCutTitle, setNewCapCutTitle] = useState<string>('');
  const [capCutError, setCapCutError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CAPCUT_SAVED_KEY, JSON.stringify(savedLinks));
    } catch {
      // ignore quota errors
    }
  }, [savedLinks]);

  const handleAddCapCutLink = (e: React.FormEvent) => {
    e.preventDefault();
    setCapCutError(null);
    const safeUrl = normalizeSafeCapCutUrl(newCapCutUrl);
    if (!safeUrl) {
      setCapCutError('Faqat rasmiy capcut.com havolasini kiriting (masalan: https://www.capcut.com/template-detail/...).');
      return;
    }
    const label = newCapCutTitle.trim() || 'CapCut shabloni';
    setSavedLinks((prev) => [
      { id: `cc-${Date.now()}`, title: label, url: safeUrl },
      ...prev.filter((item) => item.url !== safeUrl),
    ].slice(0, 20));
    setNewCapCutUrl('');
    setNewCapCutTitle('');
  };

  const filtered = useMemo(() => {
    if (category === 'all') return VIDEO_TEMPLATES;
    return VIDEO_TEMPLATES.filter((t) => t.category === category);
  }, [category]);

  const activeTemplate = useMemo(
    () => VIDEO_TEMPLATES.find((t) => t.id === selectedTemplateId) ?? null,
    [selectedTemplateId]
  );

  return (
    <div className="space-y-3">
      {/* Official CapCut Direct Integration Bar */}
      <div className="p-2.5 sm:p-3 rounded-lg bg-slate-900 dark:bg-black text-white border border-slate-700/80 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Clapperboard className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>CapCut (Rasmiy ulanish)</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
              Shablonlarni to‘g‘ridan-to‘g‘ri haqiqiy CapCut ilovasi yoki saytida oching. (CapCut sayt ichiga to‘liq joylash API bermaydi.)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <a
              href={CAPCUT_OFFICIAL_URLS.templates}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-white text-slate-900 hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <span>CapCut Shablonlar</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={CAPCUT_OFFICIAL_URLS.editor}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-slate-800 text-white border border-slate-700 hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <span>Online Editor</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={CAPCUT_OFFICIAL_URLS.explore}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-slate-800 text-cyan-300 border border-slate-700 hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <span>Trendlar</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Save & open user's own real CapCut template link */}
        <form onSubmit={handleAddCapCutLink} className="grid grid-cols-1 sm:grid-cols-[1fr_160px_auto] gap-1.5">
          <input
            type="text"
            value={newCapCutUrl}
            onChange={(e) => {
              setNewCapCutUrl(e.target.value);
              if (capCutError) setCapCutError(null);
            }}
            placeholder="CapCut shablon havolasini qo‘ying (https://www.capcut.com/...)"
            className="w-full px-2.5 py-1.5 text-[11px] rounded-md bg-slate-800 border border-slate-700 text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
          />
          <input
            type="text"
            value={newCapCutTitle}
            onChange={(e) => setNewCapCutTitle(e.target.value)}
            placeholder="Nomi (ixtiyoriy)"
            className="w-full px-2.5 py-1.5 text-[11px] rounded-md bg-slate-800 border border-slate-700 text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-[11px] font-semibold rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3 h-3" />
            <span>Saqlash</span>
          </button>
        </form>

        {capCutError && (
          <p className="text-[11px] text-rose-300">{capCutError}</p>
        )}

        {savedLinks.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800">
            {savedLinks.map((item) => {
              const isBusy = loadingCapCutId === item.id;
              return (
                <div
                  key={item.id}
                  className="inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px]"
                >
                  <Link2 className="w-3 h-3 text-cyan-400 shrink-0" />
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-white hover:text-cyan-300 font-medium truncate max-w-[170px]"
                    title={item.url}
                  >
                    {item.title}
                  </a>
                  {onUseSavedCapCut && (
                    <button
                      type="button"
                      disabled={rendering || Boolean(loadingCapCutId)}
                      onClick={() => onUseSavedCapCut(item)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[10px] disabled:opacity-50 whitespace-nowrap"
                      title="Shu shablon uslubida video yaratish"
                    >
                      {isBusy ? (
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      ) : (
                        <Play className="w-2.5 h-2.5" />
                      )}
                      <span>{isBusy ? 'Yuklanmoqda...' : 'Video qilish'}</span>
                    </button>
                  )}
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-0.5 text-cyan-300 hover:text-white"
                    aria-label="CapCut’da ochish"
                    title="CapCut’da ochish"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setSavedLinks((prev) => prev.filter((l) => l.id !== item.id))}
                    className="p-0.5 text-slate-400 hover:text-rose-400"
                    aria-label="O‘chirish"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Category filter row */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TEMPLATE_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors shrink-0 border ${
                active
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* CapCut-style Template Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
        {filtered.map((tpl) => {
          const isSelected = selectedTemplateId === tpl.id;
          const musicMeta = getPhonkStyleMeta(tpl.musicStyle);
          return (
            <div
              key={tpl.id}
              onClick={() => onSelectTemplate(tpl)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectTemplate(tpl);
                }
              }}
              className={`group text-left rounded-lg p-1.5 border transition-all cursor-pointer flex flex-col gap-1.5 ${
                isSelected
                  ? 'bg-purple-50/80 dark:bg-purple-950/30 border-purple-500 ring-1 ring-purple-500/40'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
              }`}
            >
              <div className="relative">
                <MiniFrameArt tpl={tpl} previewPhoto={previewPhoto} />
                {isSelected && (
                  <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-purple-600 text-white flex items-center justify-center shadow">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>

              <div className="px-0.5 space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                    {tpl.name}
                  </span>
                  <span className="text-[9px] text-slate-500 font-mono shrink-0">
                    {tpl.durationSec}s
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-1">
                  {tpl.subtitle}
                </p>
                <div className="flex items-center justify-between pt-0.5 text-[9px] text-slate-400">
                  <span className="truncate">{musicMeta.label}</span>
                  <span className="shrink-0">{tpl.photoHint}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Template Active Summary + 1-Tap Build */}
      {activeTemplate && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-purple-50/70 dark:bg-purple-950/25 border border-purple-200 dark:border-purple-900/50">
          <div className="min-w-0 flex items-center gap-2">
            <Clapperboard className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                Tanlangan shablon: {activeTemplate.name}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                {getPhonkStyleMeta(activeTemplate.musicStyle).label} · {activeTemplate.durationSec}s · {activeTemplate.subtitle}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <a
              href={buildCapCutTemplatesUrl(activeTemplate.capcutQuery)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <span>CapCut’da ochish</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={onClearTemplate}
              className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-white dark:hover:bg-slate-900"
            >
              Bekor
            </button>
            <button
              type="button"
              disabled={!hasPhotos || rendering}
              onClick={() => onQuickGenerate(activeTemplate)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold bg-purple-600 hover:bg-purple-700 text-white rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3 h-3" />
              <span>Shu yerda yaratish</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
