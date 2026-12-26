import type { PhonkStyle, TransitionType } from './phonkVideoGenerator';

export type VideoTemplateId =
  | 'velocity_beat'
  | 'flash_cut'
  | 'luxury_gold'
  | 'polaroid_story'
  | 'film_vintage'
  | 'neon_cyber'
  | 'bakery_warm'
  | 'split_collage'
  | 'minimal_reels'
  | 'slowmo_dream';

export type TemplateCategory = 'all' | 'trend' | 'business' | 'aesthetic' | 'cinema' | 'club';

export type TemplateFrameMode =
  | 'velocity'
  | 'flash'
  | 'luxury'
  | 'polaroid'
  | 'film35'
  | 'neon'
  | 'bakery'
  | 'split'
  | 'minimal'
  | 'dream';

export interface VideoTemplate {
  id: VideoTemplateId;
  name: string;
  subtitle: string;
  category: Exclude<TemplateCategory, 'all'>;
  tag: string;
  musicStyle: PhonkStyle;
  transition: TransitionType;
  durationSec: number;
  photoHint: string;
  defaultHook: string;
  defaultCta: string;
  accent: string;
  accent2: string;
  previewBg: string;
  frameMode: TemplateFrameMode;
  colorFilter: string;
  capcutQuery: string;
}

export const CAPCUT_OFFICIAL_URLS = {
  templates: 'https://www.capcut.com/templates',
  editor: 'https://www.capcut.com/editor',
  explore: 'https://www.capcut.com/explore',
} as const;

export function buildCapCutTemplatesUrl(query: string): string {
  const q = query.trim();
  if (!q) return CAPCUT_OFFICIAL_URLS.templates;
  return `https://www.capcut.com/templates?keywords=${encodeURIComponent(q)}`;
}

export function normalizeSafeCapCutUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === 'capcut.com' ||
      host.endsWith('.capcut.com');
    if (!allowed) return null;
    parsed.protocol = 'https:';
    return parsed.toString();
  } catch {
    return null;
  }
}

export const TEMPLATE_CATEGORIES: Array<{ id: TemplateCategory; label: string }> = [
  { id: 'all', label: 'Barchasi' },
  { id: 'trend', label: 'Trend' },
  { id: 'business', label: 'Biznes' },
  { id: 'aesthetic', label: 'Estetik' },
  { id: 'cinema', label: 'Kino' },
  { id: 'club', label: 'DJ / Phonk' },
];

export const VIDEO_TEMPLATES: VideoTemplate[] = [
  {
    id: 'velocity_beat',
    name: 'Velocity Beat',
    subtitle: 'Ritmga tez zoom & dinamik o‘tish',
    category: 'trend',
    tag: 'HIT',
    musicStyle: 'drift',
    transition: 'whip',
    durationSec: 15,
    photoHint: '2–6 rasm',
    defaultHook: 'YANGI TREND!',
    defaultCta: 'Hoziroq buyurtma bering!',
    accent: '#f59e0b',
    accent2: '#ef4444',
    previewBg: 'linear-gradient(155deg, #18181b 0%, #78350f 55%, #09090b 100%)',
    frameMode: 'velocity',
    colorFilter: 'contrast(1.18) saturate(1.22)',
    capcutQuery: 'velocity beat',
  },
  {
    id: 'flash_cut',
    name: 'Flash Cut',
    subtitle: 'Kadr almashishida oq chaqnash effekti',
    category: 'trend',
    tag: 'VIRAL',
    musicStyle: 'hard',
    transition: 'crosszoom',
    durationSec: 15,
    photoHint: '3–6 rasm',
    defaultHook: 'TAYYOR BO‘LDI!',
    defaultCta: 'Murojaat uchun yozing!',
    accent: '#ffffff',
    accent2: '#facc15',
    previewBg: 'linear-gradient(160deg, #09090b 0%, #3f3f46 50%, #18181b 100%)',
    frameMode: 'flash',
    colorFilter: 'contrast(1.2) saturate(1.15)',
    capcutQuery: 'flash cut',
  },
  {
    id: 'bakery_warm',
    name: 'Warm Pishiriq',
    subtitle: 'Issiq yorug‘lik & ishtaha ochar ranglar',
    category: 'business',
    tag: 'TAOM',
    musicStyle: 'chill',
    transition: 'iris',
    durationSec: 15,
    photoHint: '1–6 rasm',
    defaultHook: 'YANGI PISHIRIQ',
    defaultCta: 'Buyurtma uchun yozing!',
    accent: '#fbbf24',
    accent2: '#fed7aa',
    previewBg: 'linear-gradient(155deg, #451a03 0%, #b45309 58%, #271204 100%)',
    frameMode: 'bakery',
    colorFilter: 'contrast(1.08) saturate(1.24) brightness(1.04)',
    capcutQuery: 'food promo bakery',
  },
  {
    id: 'luxury_gold',
    name: 'Luxury Gold',
    subtitle: 'Oltin ramka & premium kino uslubi',
    category: 'business',
    tag: 'VIP',
    musicStyle: 'cinematic',
    transition: 'dissolve',
    durationSec: 20,
    photoHint: '2–5 rasm',
    defaultHook: 'PREMIUM SIFAT',
    defaultCta: 'Biz bilan bog‘laning',
    accent: '#e2c275',
    accent2: '#fef3c7',
    previewBg: 'linear-gradient(155deg, #0c0a09 0%, #44403c 48%, #1c1917 100%)',
    frameMode: 'luxury',
    colorFilter: 'contrast(1.12) saturate(1.05) sepia(0.14)',
    capcutQuery: 'luxury gold aesthetic',
  },
  {
    id: 'polaroid_story',
    name: 'Polaroid Frame',
    subtitle: 'Oq foto-kartochka & xira estetik fon',
    category: 'aesthetic',
    tag: 'STORY',
    musicStyle: 'chill',
    transition: 'dissolve',
    durationSec: 20,
    photoHint: '1–6 rasm',
    defaultHook: 'MAXSUS ONLAR',
    defaultCta: 'Obuna bo‘lishni unutmang',
    accent: '#f8fafc',
    accent2: '#fcd34d',
    previewBg: 'linear-gradient(160deg, #334155 0%, #64748b 50%, #0f172a 100%)',
    frameMode: 'polaroid',
    colorFilter: 'contrast(1.05) saturate(1.08) brightness(1.03)',
    capcutQuery: 'polaroid frame',
  },
  {
    id: 'film_vintage',
    name: 'Retro Film 35mm',
    subtitle: 'Kinotasma teshiklari & REC taymkod',
    category: 'cinema',
    tag: '35MM',
    musicStyle: 'cinematic',
    transition: 'crosszoom',
    durationSec: 20,
    photoHint: '2–6 rasm',
    defaultHook: 'KINO KADR',
    defaultCta: 'Yana ko‘proq uchun kuzating',
    accent: '#fb923c',
    accent2: '#fde68a',
    previewBg: 'linear-gradient(155deg, #1c1917 0%, #573b26 52%, #09090b 100%)',
    frameMode: 'film35',
    colorFilter: 'contrast(1.1) saturate(0.88) sepia(0.26)',
    capcutQuery: 'vintage 35mm film',
  },
  {
    id: 'split_collage',
    name: 'Split Collage',
    subtitle: 'Bir kadrda 2–3 rasm bo‘linib chiqadi',
    category: 'trend',
    tag: 'GRID',
    musicStyle: 'dj',
    transition: 'whip',
    durationSec: 15,
    photoHint: '2–6 rasm',
    defaultHook: 'YANGI TO‘PLAM',
    defaultCta: 'Barchasini ko‘ring!',
    accent: '#38bdf8',
    accent2: '#f472b6',
    previewBg: 'linear-gradient(155deg, #0f172a 0%, #1d4ed8 55%, #09090b 100%)',
    frameMode: 'split',
    colorFilter: 'contrast(1.12) saturate(1.18)',
    capcutQuery: 'split screen collage',
  },
  {
    id: 'neon_cyber',
    name: 'Neon Club',
    subtitle: 'Neon burchaklar, glitch & DJ ritm',
    category: 'club',
    tag: 'DJ',
    musicStyle: 'dj',
    transition: 'whip',
    durationSec: 15,
    photoHint: '2–6 rasm',
    defaultHook: 'ENERGIYA VA RITM',
    defaultCta: 'Bizga qo‘shiling!',
    accent: '#22d3ee',
    accent2: '#ec4899',
    previewBg: 'linear-gradient(155deg, #09090b 0%, #4c1d95 52%, #0e7490 100%)',
    frameMode: 'neon',
    colorFilter: 'contrast(1.18) saturate(1.28)',
    capcutQuery: 'neon dj beat',
  },
  {
    id: 'minimal_reels',
    name: 'Minimal Clean',
    subtitle: 'Toza chiziqli ramka & biznes dizayn',
    category: 'business',
    tag: 'CLEAN',
    musicStyle: 'cinematic',
    transition: 'dissolve',
    durationSec: 20,
    photoHint: '1–5 rasm',
    defaultHook: 'SIFATLI TAKLIF',
    defaultCta: 'Batafsil ma’lumot uchun yozing',
    accent: '#e2e8f0',
    accent2: '#94a3b8',
    previewBg: 'linear-gradient(155deg, #0f172a 0%, #1e293b 55%, #020617 100%)',
    frameMode: 'minimal',
    colorFilter: 'contrast(1.06) saturate(1.04)',
    capcutQuery: 'minimal business reels',
  },
  {
    id: 'slowmo_dream',
    name: 'Slowed Dream',
    subtitle: 'Chuqur bas, binafsha aura & silliq iris',
    category: 'club',
    tag: 'CHILL',
    musicStyle: 'slowed',
    transition: 'iris',
    durationSec: 20,
    photoHint: '2–6 rasm',
    defaultHook: 'AJOYIB ATMOSFERA',
    defaultCta: 'Saqlab qo‘ying',
    accent: '#a855f7',
    accent2: '#38bdf8',
    previewBg: 'linear-gradient(155deg, #1e1b4b 0%, #581c87 55%, #09090b 100%)',
    frameMode: 'dream',
    colorFilter: 'contrast(1.12) saturate(1.16) brightness(0.98)',
    capcutQuery: 'slow motion dream',
  },
];

export function getVideoTemplate(id?: VideoTemplateId | null): VideoTemplate | null {
  if (!id) return null;
  return VIDEO_TEMPLATES.find((t) => t.id === id) ?? null;
}
