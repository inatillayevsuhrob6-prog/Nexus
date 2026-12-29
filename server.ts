import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import { execFile } from 'child_process';
import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import JSZip from 'jszip';

const execFileAsync = promisify(execFile);
import { build as viteBuild, createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import ffmpegStaticPath from 'ffmpeg-static';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { createChannelStatsChartPng, type ChartPoint } from './serverCharts.ts';

const PORT = Number(process.env.PORT || 3000);
const PROJECT_ROOT = path.resolve(process.cwd(), 'nexus_ai_manager');
const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
const DEFAULT_GROQ_CHAT_MODEL = process.env.GROQ_CHAT_MODEL?.trim() || 'llama-3.3-70b-versatile';
const DEFAULT_GROQ_WHISPER_MODEL = process.env.GROQ_TRANSCRIBE_MODEL?.trim() || 'whisper-large-v3-turbo';

const PREFERRED_CHAT_MODELS = [
  process.env.GROQ_CHAT_MODEL?.trim(),
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'openai/gpt-oss-120b',
  'qwen/qwen3-32b',
  'llama-3.1-8b-instant',
  'openai/gpt-oss-20b',
  'gemma2-9b-it',
  'llama3-70b-8192',
  'llama3-8b-8192',
].filter((m): m is string => Boolean(m));

const NON_CHAT_MODEL_PATTERN = /whisper|guard|tts|orpheus|safeguard|embed|moderation|audio|playai/i;

let cachedModelList: {
  keyHash: string;
  chatModels: string[];
  whisperModels: string[];
  expiresAt: number;
} | null = null;
let resolvedActiveChatModel: string | null = null;

function sanitizeKey(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[\r\n\t]/g, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
  return cleaned || null;
}

function getGroqApiKey(): string | null {
  const groq = sanitizeKey(process.env.GROQ_API_KEY);
  if (groq && groq !== 'MY_GROQ_API_KEY' && !groq.startsWith('gsk_your_')) {
    return groq;
  }
  const legacySlot = sanitizeKey(process.env.GEMINI_API_KEY);
  if (legacySlot && legacySlot.startsWith('gsk_')) {
    return legacySlot;
  }
  return null;
}

function getGeminiApiKey(): string | null {
  const gem = sanitizeKey(process.env.GEMINI_API_KEY);
  if (gem && gem !== 'MY_GEMINI_API_KEY' && !gem.startsWith('gsk_')) {
    return gem;
  }
  return null;
}

const WATERMARK_DOMAIN_RE =
  /shutterstock|dreamstime|alamy|istockphoto|depositphotos|123rf|gettyimages|vecteezy|stockcake|stockadobe|adobe\.com|bigstock|megapixl|canstockphoto|agefotostock|colourbox|eyeem/i;

const WIKIMEDIA_USER_AGENT =
  'NexusAIManager/1.0 (https://rex.alwaysdata.net/; mailto:dev@nexus.local)';

const NON_TOPIC_PHOTO_RE =
  /\b(diagram|flowchart|schematic|chart|graph|map of|coat of arms|flag of|logo|icon|emblem|seal|signature|screenshot|infobox|wikipedia|blank page|grave|tombstone|memorial|obituary|stamp|coin|certificate|nsfw|nude|lingerie|latex|bikini|fetish|porn|xxx|erotic|efta\d+|nara\b|subpoena|indictment|crime scene|police evidence|mug shot)\b/i;

const PORTRAIT_BIO_RE =
  /\b(portrait|headshot|selfie|mugshot|bust of|statue of|politician|prime minister|president|senator|governor|member of parliament|actor|actress|singer|musician|born \d{4}|was an?\b|is an?\b[^.]{0,40}\b(engineer|developer|programmer|politician|actor|writer|businessman|scientist|founder|author|journalist|artist))\b/i;

const CAMERA_FILENAME_RE = /^(?:img|dsc|dscf|dscn|pxl|p\d{3}|efta|photo_?|image_?)[_-]?\d+/i;

const TOPIC_ALLOWS_PEOPLE_RE =
  /\b(inson|odam|odamlar|portret|shaxs|rahbar|jamoa|sportchi|aktyor|prezident|people|person|portrait|team|man|woman|crowd|human|athlete|человек|люди|портрет|команда)\b/i;

const PERSON_QUERY_WORDS_RE =
  /\b(developer|developers|programmer|programmers|chef|chefs|baker|bakers|doctor|doctors|businessman|businessmen|entrepreneur|entrepreneurs|athlete|athletes|teacher|teachers|student|students|founder|founders|ceo|man|men|woman|women|person|people|human|portrait|portraits|face|faces|selfie)\b/gi;

const UZ_RU_VISUAL_TOPIC_MAP: Array<[RegExp, [string, string, string]]> = [
  [/dastur|kod|program|coding|python|javascript|frontend|backend|it\b|texnolog/i, ['laptop source code', 'computer keyboard monitor', 'coding laptop']],
  [/pishiriq|shirinlik|tort|bakery|pastry|cake|non|bulochka|выпеч/i, ['fresh bakery pastries', 'chocolate layered cake', 'artisan bread']],
  [/biznes|tadbirkor|savdo|kompaniya|startup|бизнес/i, ['modern glass office', 'business workspace laptop', 'architecture office']],
  [/moliya|pul|iqtisod|bank|invest|kripto|crypto|финанс/i, ['financial chart screen', 'gold coins finance', 'stock market']],
  [/sport|fitnes|mashq|futbol|gym|тренир/i, ['gym fitness dumbbells', 'running track morning', 'sports stadium']],
  [/sayohat|turizm|tog|dengiz|shahar|путешест/i, ['mountain valley sunrise', 'scenic travel road', 'travel landscape']],
  [/salomat|tibbiyot|shifo|sog'liq|soglik|parhez|здоров/i, ['fresh healthy salad', 'morning yoga nature', 'healthy food']],
  [/ovqat|taom|osh|restoran|kafe|еда|кухн/i, ['gourmet hot dish', 'restaurant table food', 'fresh meal']],
  [/kofe|qahva|choy|coffee|tea/i, ['espresso latte coffee', 'coffee shop cup', 'fresh coffee']],
  [/sun['’`]?iy intellekt|neyro|\bai\b|robot|ии\b|нейро/i, ['futuristic technology circuit', 'modern robotics lab', 'ai technology']],
  [/kiberxavfsiz|xaker|server|tarmoq|cyber/i, ['server room data', 'network cables hardware', 'cybersecurity laptop']],
  [/marketing|reklama|smm|brend/i, ['creative studio desk', 'smartphone social media', 'marketing laptop']],
  [/avto|mashina|transport|авто|машин/i, ['modern sports car', 'highway car sunset', 'luxury car']],
  [/ta['’`]?lim|o['’`]?qish|kitob|universitet|maktab|образов|книг/i, ['library study books', 'notebook pen desk', 'university library']],
  [/tabiat|ekologiya|o['’`]?rmon|gul|природ/i, ['green forest sunlight', 'mountain lake nature', 'nature forest']],
  [/motivatsiya|muvaffaqiyat|maqsad|reja|мотивац/i, ['mountain summit sunrise', 'morning notebook coffee', 'sunrise peak']],
  [/musiqa|qo['’`]?shiq|gitara|музык/i, ['music studio microphone', 'acoustic guitar wood', 'music studio']],
];

const recentPhotoUrls: string[] = [];

function rememberPickedUrl(url: string) {
  if (!url) return;
  const idx = recentPhotoUrls.indexOf(url);
  if (idx !== -1) recentPhotoUrls.splice(idx, 1);
  recentPhotoUrls.push(url);
  if (recentPhotoUrls.length > 30) recentPhotoUrls.shift();
}

interface PhotoCandidate {
  source: 'ddg' | 'wikimedia' | 'flickr' | 'openverse' | 'wikipedia';
  title: string;
  description: string;
  imageUrls: string[];
  headers?: Record<string, string>;
  width?: number;
  height?: number;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function callPhotoHelperLlm(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  jsonMode = false
): Promise<string | null> {
  if (getGroqApiKey()) {
    try {
      return await callGroqChat(messages, jsonMode);
    } catch {
      // Fall through to Gemini text helper if available
    }
  }

  const gemKey = getGeminiApiKey();
  if (gemKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey: gemKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const sys = messages.find((m) => m.role === 'system')?.content ?? '';
      const usr = messages
        .filter((m) => m.role !== 'system')
        .map((m) => m.content)
        .join('\n\n');
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: usr,
        config: {
          systemInstruction: sys || undefined,
          responseMimeType: jsonMode ? 'application/json' : undefined,
        },
      });
      return response.text?.trim() || null;
    } catch {
      return null;
    }
  }

  return null;
}

async function fetchValidImageDataUrl(
  imgUrl: string,
  timeoutMs = 6500,
  extraHeaders: Record<string, string> = {}
): Promise<string | null> {
  try {
    const imgRes = await fetch(imgUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NexusAIManager/1.0; +https://rex.alwaysdata.net/)',
        ...extraHeaders,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!imgRes.ok) return null;
    if (/photo_unavailable|removed|deleted|placeholder/i.test(imgRes.url || '')) return null;
    const ct = (imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ct.startsWith('image/') || ct.includes('svg') || ct.includes('gif')) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length < 5000 || buf.length > 4_000_000) return null;
    return `data:${ct};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

async function fetchDuckDuckGoCandidates(query: string): Promise<PhotoCandidate[]> {
  try {
    const pageRes = await fetch(
      `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36' },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!pageRes.ok) return [];
    const html = await pageRes.text();
    const vqdMatch = html.match(/vqd=['"]?([0-9-]+)['"]?/);
    if (!vqdMatch?.[1]) return [];

    const apiRes = await fetch(
      `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${encodeURIComponent(vqdMatch[1])}&f=,,,&p=1`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
          Referer: 'https://duckduckgo.com/',
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!apiRes.ok) return [];
    const json = (await apiRes.json()) as {
      results?: Array<{ title?: string; image?: string; thumbnail?: string; width?: number; height?: number }>;
    };

    const out: PhotoCandidate[] = [];
    for (const r of json.results ?? []) {
      const urls = [r.image, r.thumbnail].filter((u): u is string => Boolean(u && !/\.svg(\?|$)/i.test(u)));
      if (urls.length === 0) continue;
      if (r.width && r.width < 360) continue;
      if (r.height && r.height < 240) continue;
      out.push({
        source: 'ddg',
        title: (r.title || '').trim(),
        description: `search: ${query}`,
        imageUrls: urls,
        width: r.width,
        height: r.height,
      });
    }
    return out.slice(0, 14);
  } catch {
    return [];
  }
}

async function fetchWikimediaCandidates(query: string): Promise<PhotoCandidate[]> {
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}` +
      `&gsrnamespace=6&gsrlimit=14&prop=imageinfo` +
      `&iiprop=url|mime|size|extmetadata&iiurlwidth=960&format=json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': WIKIMEDIA_USER_AGENT },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              width?: number;
              height?: number;
              extmetadata?: {
                ImageDescription?: { value?: string };
                ObjectName?: { value?: string };
                Categories?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const out: PhotoCandidate[] = [];
    for (const page of Object.values(json.query?.pages ?? {})) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime || '').toLowerCase();
      if (!/^image\/(jpeg|jpg|png|webp)$/i.test(mime)) continue;
      if ((info.width ?? 0) < 480 || (info.height ?? 0) < 320) continue;
      const ratio = (info.width ?? 1) / Math.max(1, info.height ?? 1);
      if (ratio > 3.2 || ratio < 0.35) continue;

      const urls = [info.thumburl, info.url].filter((u): u is string => Boolean(u));
      if (urls.length === 0) continue;

      const cleanTitle = (page.title || '')
        .replace(/^File:/i, '')
        .replace(/\.[a-z0-9]{2,5}$/i, '')
        .replace(/_/g, ' ')
        .trim();
      const desc = stripHtmlTags(info.extmetadata?.ImageDescription?.value || info.extmetadata?.ObjectName?.value || '');
      const cats = stripHtmlTags(info.extmetadata?.Categories?.value || '').replace(/\|/g, ', ');

      out.push({
        source: 'wikimedia',
        title: cleanTitle,
        description: [desc, cats].filter(Boolean).join(' | ').slice(0, 220),
        imageUrls: urls,
        headers: { 'User-Agent': WIKIMEDIA_USER_AGENT },
        width: info.width,
        height: info.height,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchFlickrCandidates(query: string): Promise<PhotoCandidate[]> {
  try {
    const words = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .slice(0, 2);
    if (words.length === 0) return [];

    const url = `https://www.flickr.com/services/feeds/photos_public.gne?format=json&nojsoncallback=1&tagmode=all&tags=${encodeURIComponent(words.join(','))}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': WIKIMEDIA_USER_AGENT },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        title?: string;
        tags?: string;
        media?: { m?: string };
      }>;
    };

    const out: PhotoCandidate[] = [];
    for (const item of data.items ?? []) {
      const mUrl = item.media?.m;
      if (!mUrl || !/^https?:\/\//i.test(mUrl)) continue;
      const title = (item.title || '').trim();
      const tags = (item.tags || '').trim();
      if (!title && !tags) continue;
      const cUrl = mUrl.replace(/_m\.(jpe?g|png)$/i, '_c.$1');
      const zUrl = mUrl.replace(/_m\.(jpe?g|png)$/i, '_z.$1');
      out.push({
        source: 'flickr',
        title: title || tags.split(/\s+/).slice(0, 5).join(' '),
        description: `tags: ${tags}`.slice(0, 180),
        imageUrls: Array.from(new Set([cUrl, zUrl, mUrl])),
      });
    }
    return out.slice(0, 14);
  } catch {
    return [];
  }
}

async function fetchWikipediaCandidates(query: string): Promise<PhotoCandidate[]> {
  try {
    const url =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=8` +
      `&prop=pageimages|description|extracts&pithumbsize=960&exintro=1&explaintext=1&exsentences=2&format=json`;
    const res = await fetch(url, {
      headers: { 'User-Agent': WIKIMEDIA_USER_AGENT },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            description?: string;
            extract?: string;
            thumbnail?: { source?: string; width?: number; height?: number };
          }
        >;
      };
    };

    const out: PhotoCandidate[] = [];
    for (const p of Object.values(data.query?.pages ?? {})) {
      const src = p.thumbnail?.source;
      if (!src || /\.svg(\?|$)/i.test(src)) continue;
      if ((p.thumbnail?.width ?? 0) < 420 || (p.thumbnail?.height ?? 0) < 280) continue;
      const metaText = `${p.title || ''} ${p.description || ''} ${p.extract || ''}`;
      if (PORTRAIT_BIO_RE.test(metaText)) continue;
      out.push({
        source: 'wikipedia',
        title: (p.title || '').trim(),
        description: [p.description, p.extract].filter(Boolean).join(' — ').slice(0, 220),
        imageUrls: [src],
        headers: { 'User-Agent': WIKIMEDIA_USER_AGENT },
        width: p.thumbnail?.width,
        height: p.thumbnail?.height,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchOpenverseCandidates(query: string): Promise<PhotoCandidate[]> {
  try {
    const apiUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&category=photograph&mature=false&page_size=12`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': WIKIMEDIA_USER_AGENT },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        id?: string;
        title?: string;
        source?: string;
        tags?: Array<{ name?: string }>;
        url?: string;
        thumbnail?: string;
        mature?: boolean;
        width?: number;
        height?: number;
      }>;
    };

    const out: PhotoCandidate[] = [];
    for (const item of data.results ?? []) {
      if (item.mature) continue;
      if (item.width && item.width < 420) continue;
      if (item.height && item.height < 280) continue;
      const urls = [
        item.thumbnail || (item.id ? `https://api.openverse.org/v1/images/${item.id}/thumb/` : null),
        item.url && !/\.svg(\?|$)/i.test(item.url) ? item.url : null,
      ].filter((u): u is string => Boolean(u));
      if (urls.length === 0) continue;
      const tags = (item.tags ?? []).map((t) => t.name).filter(Boolean).slice(0, 6).join(', ');
      out.push({
        source: 'openverse',
        title: (item.title || '').trim() || query,
        description: [item.source ? `collection: ${item.source}` : '', tags].filter(Boolean).join(' | ').slice(0, 200),
        imageUrls: urls,
        width: item.width,
        height: item.height,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function preFilterAndDedupeCandidates(candidates: PhotoCandidate[], allowPeople: boolean): PhotoCandidate[] {
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const filtered: PhotoCandidate[] = [];

  for (const c of candidates) {
    const primaryUrl = c.imageUrls[0];
    if (!primaryUrl || seenUrl.has(primaryUrl)) continue;
    if (c.imageUrls.some((u) => WATERMARK_DOMAIN_RE.test(u))) continue;

    const combined = `${c.title} ${c.description}`;
    if (WATERMARK_DOMAIN_RE.test(combined)) continue;
    if (NON_TOPIC_PHOTO_RE.test(combined)) continue;
    if (!allowPeople && PORTRAIT_BIO_RE.test(combined)) continue;
    if (CAMERA_FILENAME_RE.test(c.title) && c.description.length < 18) continue;
    if (!c.title || c.title.length < 3) continue;

    const normTitle = c.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (normTitle && seenTitle.has(normTitle)) continue;

    seenUrl.add(primaryUrl);
    if (normTitle) seenTitle.add(normTitle);
    filtered.push(c);
  }
  return filtered;
}

function scoreCandidatesByKeywords(
  candidates: PhotoCandidate[],
  topic: string,
  queries: string[],
  allowPeople: boolean
): PhotoCandidate[] {
  const tokens = Array.from(
    new Set(
      [...queries, topic]
        .join(' ')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3)
    )
  );

  const scored = candidates
    .map((c) => {
      const text = `${c.title} ${c.description}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (c.title.toLowerCase().includes(tok)) score += 3;
        else if (text.includes(tok)) score += 1.5;
      }
      if (!allowPeople && /\b(man|woman|guy|girl|boy|selfie|ceo|founder)\b/i.test(text)) {
        score -= 5;
      }
      if (c.source === 'ddg' || c.source === 'openverse') score += 0.5;
      if (recentPhotoUrls.includes(c.imageUrls[0])) score -= 2;
      return { c, score };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score);

  return scored.map((x) => x.c);
}

async function curateCandidatesWithLlm(
  candidates: PhotoCandidate[],
  topic: string,
  postContent: string,
  queries: string[],
  allowPeople: boolean
): Promise<PhotoCandidate[]> {
  if (candidates.length === 0) return [];
  const pool = candidates.slice(0, 24);
  const list = pool
    .map((c, i) => `${i}: [${c.source}] ${c.title.slice(0, 90)}${c.description ? ` — ${c.description.slice(0, 95)}` : ''}`)
    .join('\n');

  const raw = await callPhotoHelperLlm(
    [
      {
        role: 'system',
        content:
          'You are a strict Telegram magazine photo editor. Given a topic, excerpt, and candidate photos, return ONLY indices (up to 5) that clearly and cleanly depict the requested topic as an attractive editorial photograph (relevance >= 7/10). ' +
          (allowPeople
            ? 'Reject unrelated stock spam, maps, charts, diagrams, text posters, or low-quality screenshots.'
            : 'STRICTLY REJECT random human headshots, portraits, selfies, politicians, celebrities, maps, charts, diagrams, logos, text graphics, historical archival incidents, or loosely unrelated spam.') +
          ' Order from BEST match to good match. If NONE clearly depict the topic, return {"best":[]}. Return ONLY JSON: {"best":[...]}.',
      },
      {
        role: 'user',
        content: `Topic: ${topic}\nVisual queries: ${queries.join(', ')}\nPost excerpt: ${postContent.slice(0, 220)}\nCandidates:\n${list}`,
      },
    ],
    true
  );

  if (raw) {
    try {
      const parsed = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim()) as {
        best?: number[];
      };
      if (Array.isArray(parsed.best)) {
        const picked = parsed.best
          .filter((i) => Number.isInteger(i) && i >= 0 && i < pool.length)
          .map((i) => pool[i]);
        if (picked.length === 0) return [];

        const topSlice = picked.slice(0, Math.min(3, picked.length)).sort((a, b) => {
          const aRecent = recentPhotoUrls.includes(a.imageUrls[0]) ? 1 : 0;
          const bRecent = recentPhotoUrls.includes(b.imageUrls[0]) ? 1 : 0;
          if (aRecent !== bRecent) return aRecent - bRecent;
          return Math.random() - 0.5;
        });
        return [...topSlice, ...picked.slice(topSlice.length)];
      }
    } catch {
      // Fall through to keyword scorer if LLM returned malformed JSON
    }
  }

  return scoreCandidatesByKeywords(pool, topic, queries, allowPeople);
}

async function tryDownloadCuratedCandidate(
  curated: PhotoCandidate[],
  promptLabel: string
): Promise<{ imageDataUrl: string; promptUsed: string; provider: 'free_openverse' } | null> {
  for (const cand of curated.slice(0, 6)) {
    for (const u of cand.imageUrls) {
      const dataUrl = await fetchValidImageDataUrl(u, 6500, cand.headers);
      if (dataUrl) {
        rememberPickedUrl(cand.imageUrls[0]);
        return {
          imageDataUrl: dataUrl,
          promptUsed: `${promptLabel} (${cand.source}: ${cand.title.slice(0, 48)})`,
          provider: 'free_openverse',
        };
      }
    }
  }
  return null;
}

function sanitizeSearchQuery(q: string, allowPeople: boolean): string {
  let out = q.replace(/["'`]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!allowPeople) {
    out = out.replace(PERSON_QUERY_WORDS_RE, ' ').replace(/\s+/g, ' ').trim();
  }
  return out;
}

async function extractVisualSearchQueries(
  topic: string,
  postContent: string,
  preset: string,
  allowPeople: boolean
): Promise<string[]> {
  let mapped: [string, string, string] | null = null;
  const combinedText = `${topic} ${postContent.slice(0, 180)}`;
  for (const [re, fallbackSet] of UZ_RU_VISUAL_TOPIC_MAP) {
    if (re.test(combinedText)) {
      mapped = fallbackSet;
      break;
    }
  }

  const raw = await callPhotoHelperLlm(
    [
      {
        role: 'system',
        content:
          'Convert any Uzbek/Russian/English Telegram post topic into 3 clean English visual photography search queries (2-3 concrete words each, objects/scenes/environments ONLY). ' +
          (allowPeople
            ? 'Include clear visual scene terms matching the topic.'
            : 'NEVER include person/job nouns like developer, programmer, chef, baker, businessman, doctor, teacher, man, woman, person, portrait, or ceo — describe only tangible objects, food, tools, nature, or places!') +
          ' Examples: "Dasturlash haqida" -> {"primary":"laptop source code","secondary":"computer keyboard coding","broad":"coding laptop"}; "pishiriq" -> {"primary":"fresh bakery pastries","secondary":"chocolate baked cake","broad":"bakery pastry"}; "Biznes" -> {"primary":"modern office desk","secondary":"glass skyscraper business","broad":"business office"}. Return ONLY JSON: {"primary":"...","secondary":"...","broad":"..."}.',
      },
      {
        role: 'user',
        content: `Topic: ${topic}\nStyle: ${preset}\nPost excerpt: ${postContent.slice(0, 260)}`,
      },
    ],
    true
  );

  const collected: string[] = [];
  if (raw) {
    try {
      const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as { primary?: string; secondary?: string; broad?: string };
      for (const candidateQ of [parsed.primary, parsed.secondary, parsed.broad]) {
        if (!candidateQ?.trim()) continue;
        const cleanQ = sanitizeSearchQuery(candidateQ, allowPeople);
        if (cleanQ && cleanQ.split(/\s+/).length >= 1) collected.push(cleanQ);
      }
    } catch {
      // Fall back to deterministic map below
    }
  }

  if (mapped) {
    for (const q of mapped) collected.push(q);
  }
  const asciiTopic = sanitizeSearchQuery(topic, allowPeople);
  if (asciiTopic && /[a-z0-9]/i.test(asciiTopic)) {
    collected.push(asciiTopic);
  }

  return Array.from(new Set(collected.map((q) => q.trim()).filter((q) => q.length >= 2))).slice(0, 4);
}

async function findFreeTopicPhoto(
  topic: string,
  postContent = '',
  preset = 'professional'
): Promise<{ imageDataUrl: string; promptUsed: string; provider: 'free_openverse' }> {
  const allowPeople = TOPIC_ALLOWS_PEOPLE_RE.test(topic);
  const queries = await extractVisualSearchQueries(topic, postContent, preset, allowPeople);
  const q1 = queries[0] || topic.trim();
  const q2 = queries[1] || q1;
  const q3 = queries[2] || q2;

  // Round 1: Parallel fast cloud-safe sources (DuckDuckGo + Wikimedia Commons + Flickr + non-bio Wikipedia)
  const round1Settled = await Promise.allSettled([
    fetchDuckDuckGoCandidates(q1),
    fetchWikimediaCandidates(q1),
    q2 !== q1 ? fetchWikimediaCandidates(q2) : Promise.resolve([]),
    fetchFlickrCandidates(q1),
    fetchWikipediaCandidates(q1),
  ]);
  const round1Raw = round1Settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const round1Filtered = preFilterAndDedupeCandidates(round1Raw, allowPeople);
  const round1Curated = await curateCandidatesWithLlm(round1Filtered, topic, postContent, queries, allowPeople);
  const round1Pick = await tryDownloadCuratedCandidate(round1Curated, q1);
  if (round1Pick) return round1Pick;

  // Round 2: Openverse high-res curated photography + broader query across Wikimedia/Flickr/DDG
  const round2Settled = await Promise.allSettled([
    fetchOpenverseCandidates(q1),
    q3 !== q1 ? fetchOpenverseCandidates(q3) : Promise.resolve([]),
    fetchWikimediaCandidates(q3),
    fetchFlickrCandidates(q2),
    q2 !== q1 ? fetchDuckDuckGoCandidates(q2) : Promise.resolve([]),
  ]);
  const round2Raw = round2Settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const round2Filtered = preFilterAndDedupeCandidates(round2Raw, allowPeople);
  const round2Curated = await curateCandidatesWithLlm(round2Filtered, topic, postContent, queries, allowPeople);
  const round2Pick = await tryDownloadCuratedCandidate(round2Curated, q3);
  if (round2Pick) return round2Pick;

  // Round 3: Core single-noun photography fallback (never unverified portraits)
  const coreWord = q3.split(/\s+/).find((w) => w.length >= 4) || q1.split(/\s+/)[0] || '';
  if (coreWord) {
    const round3Settled = await Promise.allSettled([
      fetchWikimediaCandidates(`${coreWord} photography`),
      fetchOpenverseCandidates(coreWord),
      fetchFlickrCandidates(coreWord),
    ]);
    const round3Raw = round3Settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    const round3Filtered = preFilterAndDedupeCandidates(round3Raw, allowPeople);
    const round3Curated = await curateCandidatesWithLlm(round3Filtered, topic, postContent, queries, allowPeople);
    const round3Pick = await tryDownloadCuratedCandidate(round3Curated, coreWord);
    if (round3Pick) return round3Pick;
  }

  throw new Error('Mavzuga mos toza rasm topilmadi. Iltimos, mavzuni aniqroq yozib qayta urinib ko‘ring.');
}

async function generateTopicImage(
  topic: string,
  postContent = '',
  preset = 'professional'
): Promise<{ imageDataUrl: string; promptUsed: string; provider?: string }> {
  const geminiKey = getGeminiApiKey();

  if (geminiKey) {
    let visualPrompt = `High quality editorial photography for a Telegram channel post about: ${topic}. Clean composition, rich lighting, natural colors, no text, no watermarks.`;
    try {
      const promptDraft = await callGroqChat([
        {
          role: 'system',
          content:
            'You write concise, vivid English image generation prompts (max 45 words). Describe a photorealistic or clean editorial scene matching the user topic. Never include text, letters, logos, or watermarks in the image description. Output only the prompt text.',
        },
        {
          role: 'user',
          content: `Topic: ${topic}\nStyle: ${preset}\nPost excerpt: ${postContent.slice(0, 300)}`,
        },
      ]);
      if (promptDraft.trim()) {
        visualPrompt = promptDraft.trim();
      }
    } catch {
      // Keep fallback English visual prompt
    }

    const ai = new GoogleGenAI({
      apiKey: geminiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: {
          parts: [{ text: visualPrompt }],
        },
        config: {
          imageConfig: {
            aspectRatio: '1:1',
          },
        },
      });

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.thought) continue;
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType ?? 'image/png';
          return {
            imageDataUrl: `data:${mime};base64,${part.inlineData.data}`,
            promptUsed: visualPrompt,
            provider: 'gemini',
          };
        }
      }
    } catch {
      // If Gemini Free Tier quota is 0 (429) or unavailable, seamlessly fall back to free Openverse topic photo
    }
  }

  return await findFreeTopicPhoto(topic, postContent, preset);
}

class GroqApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

async function discoverGroqModels(
  groqKey: string,
  forceRefresh = false
): Promise<{ chatModels: string[]; whisperModels: string[] }> {
  const keyHash = `${groqKey.slice(0, 8)}:${groqKey.slice(-4)}`;
  if (!forceRefresh && cachedModelList && cachedModelList.keyHash === keyHash && cachedModelList.expiresAt > Date.now()) {
    return { chatModels: cachedModelList.chatModels, whisperModels: cachedModelList.whisperModels };
  }

  try {
    const res = await fetch(GROQ_MODELS_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'User-Agent': 'nexus-ai-manager/1.0',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const payload = (await res.json()) as {
        data?: Array<{ id?: string; active?: boolean }>;
      };
      const allIds = (payload.data ?? [])
        .filter((m) => m.id && m.active !== false)
        .map((m) => m.id as string);

      const whisperModels = allIds.filter((id) => /whisper/i.test(id));
      const rawChat = allIds.filter((id) => !NON_CHAT_MODEL_PATTERN.test(id));

      const prioritized: string[] = [];
      for (const pref of PREFERRED_CHAT_MODELS) {
        if (rawChat.includes(pref) && !prioritized.includes(pref)) {
          prioritized.push(pref);
        }
      }
      for (const id of rawChat) {
        if (!prioritized.includes(id)) {
          prioritized.push(id);
        }
      }

      if (prioritized.length > 0 || whisperModels.length > 0) {
        cachedModelList = {
          keyHash,
          chatModels: prioritized.length > 0 ? prioritized : PREFERRED_CHAT_MODELS,
          whisperModels: whisperModels.length > 0 ? whisperModels : [DEFAULT_GROQ_WHISPER_MODEL],
          expiresAt: Date.now() + 10 * 60 * 1000,
        };
        if (!resolvedActiveChatModel || !cachedModelList.chatModels.includes(resolvedActiveChatModel)) {
          resolvedActiveChatModel = cachedModelList.chatModels[0] ?? DEFAULT_GROQ_CHAT_MODEL;
        }
        return {
          chatModels: cachedModelList.chatModels,
          whisperModels: cachedModelList.whisperModels,
        };
      }
    }
  } catch {
    // Fall back to static preference list
  }

  return {
    chatModels: PREFERRED_CHAT_MODELS,
    whisperModels: [DEFAULT_GROQ_WHISPER_MODEL, 'whisper-large-v3'],
  };
}

function stripReasoningTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

async function sendGroqChatRequest(
  groqKey: string,
  model: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  jsonMode: boolean
): Promise<{ ok: boolean; status: number; detail: string; content: string }> {
  const body: Record<string, unknown> = {
    model,
    messages,
    max_tokens: 1800,
  };
  if (jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  let response: globalThis.Response;
  try {
    response = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'nexus-ai-manager/1.0',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });
  } catch (networkErr) {
    const msg = networkErr instanceof Error ? networkErr.message : 'Tarmoq xatosi';
    throw new GroqApiError(`Groq serveriga ulanib bo‘lmadi: ${msg}`, 500);
  }

  const rawText = await response.text();
  if (!response.ok) {
    let detail = rawText.slice(0, 220);
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string } };
      if (parsed?.error?.message) {
        detail = parsed.error.message;
      }
    } catch {
      // keep rawText slice
    }
    return { ok: false, status: response.status, detail, content: '' };
  }

  const data = JSON.parse(rawText) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return {
    ok: true,
    status: response.status,
    detail: '',
    content: stripReasoningTags(data.choices?.[0]?.message?.content ?? ''),
  };
}

async function callGroqChat(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  jsonMode = false
): Promise<string> {
  const groqKey = getGroqApiKey();
  if (!groqKey) {
    throw new GroqApiError(
      'GROQ_API_KEY sozlanmagan. AI Studio Settings → Secrets bo‘limiga haqiqiy gsk_... kalitini kiriting.',
      400
    );
  }

  const { chatModels } = await discoverGroqModels(groqKey);
  const candidates = Array.from(
    new Set([
      ...(resolvedActiveChatModel ? [resolvedActiveChatModel] : []),
      ...chatModels,
      ...PREFERRED_CHAT_MODELS,
    ])
  ).slice(0, 6);

  let lastStatus = 400;
  let lastDetail = 'Groq modeli javob bermadi.';

  for (const model of candidates) {
    let attempt = await sendGroqChatRequest(groqKey, model, messages, jsonMode);

    if (!attempt.ok && jsonMode && attempt.status === 400 && /response_format|json_object/i.test(attempt.detail)) {
      attempt = await sendGroqChatRequest(groqKey, model, messages, false);
    }

    if (attempt.ok) {
      resolvedActiveChatModel = model;
      return attempt.content;
    }

    lastStatus = attempt.status;
    lastDetail = attempt.detail;

    if (attempt.status === 401 || attempt.status === 403) {
      throw new GroqApiError(`Groq API kaliti xatosi (${attempt.status}): ${attempt.detail}`, attempt.status);
    }

    const isModelUnavailable =
      attempt.status === 404 ||
      /does not exist|not have access|decommissioned|model_not_found|unsupported/i.test(attempt.detail);
    if (!isModelUnavailable && attempt.status !== 429) {
      break;
    }
  }

  // Refresh model list once if all cached candidates failed with model errors
  if (lastStatus === 404 || /does not exist|not have access|decommissioned/i.test(lastDetail)) {
    const refreshed = await discoverGroqModels(groqKey, true);
    for (const model of refreshed.chatModels.slice(0, 4)) {
      if (candidates.includes(model)) continue;
      const attempt = await sendGroqChatRequest(groqKey, model, messages, jsonMode);
      if (attempt.ok) {
        resolvedActiveChatModel = model;
        return attempt.content;
      }
      lastStatus = attempt.status;
      lastDetail = attempt.detail;
    }
  }

  const statusForClient = lastStatus === 401 || lastStatus === 403 || lastStatus === 429 ? lastStatus : 400;
  throw new GroqApiError(`Groq API xatosi (${lastStatus}): ${lastDetail}`, statusForClient);
}

async function transcribeWithGroq(
  audioBuffer: ArrayBuffer,
  filename: string,
  mimeType = 'audio/ogg',
  languageHint?: string
): Promise<string> {
  const groqKey = getGroqApiKey();
  if (!groqKey) {
    throw new GroqApiError('GROQ_API_KEY sozlanmagan.', 400);
  }
  const { whisperModels } = await discoverGroqModels(groqKey);
  const candidates = Array.from(
    new Set([DEFAULT_GROQ_WHISPER_MODEL, ...whisperModels, 'whisper-large-v3-turbo', 'whisper-large-v3'])
  );

  let lastError = 'Groq Whisper xatosi';
  for (const model of candidates) {
    const form = new FormData();
    form.append('model', model);
    if (languageHint && /^[a-z]{2}$/.test(languageHint)) {
      form.append('language', languageHint);
    }
    form.append('file', new Blob([audioBuffer], { type: mimeType || 'audio/ogg' }), filename);

    const response = await fetch(GROQ_TRANSCRIBE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'User-Agent': 'nexus-ai-manager/1.0',
      },
      body: form,
      signal: AbortSignal.timeout(25000),
    });

    if (response.ok) {
      const data = (await response.json()) as { text?: string };
      return (data.text ?? '').trim();
    }
    const errText = await response.text();
    lastError = `Groq Whisper xatosi (${response.status}): ${errText.slice(0, 200)}`;
    if (response.status === 401 || response.status === 403) break;
  }

  throw new GroqApiError(lastError, 400);
}

async function generateUnifiedReply(
  systemInstruction: string,
  userMessage: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = []
): Promise<{ reply: string; provider: 'groq' }> {
  const trimmedHistory = history.slice(-10);
  const lastTurn = trimmedHistory[trimmedHistory.length - 1];
  const messagesToSend: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemInstruction },
    ...trimmedHistory,
  ];
  if (!lastTurn || lastTurn.role !== 'user' || lastTurn.content !== userMessage) {
    messagesToSend.push({ role: 'user', content: userMessage });
  }
  const reply = await callGroqChat(messagesToSend);
  return { reply, provider: 'groq' };
}

type OwnerRole = 'owner1' | 'owner2' | 'owner' | 'stranger';
type AccountType = 'admin' | 'user';

interface OwnerPermissions {
  accountType?: AccountType;
  canViewChannels: boolean;
  allowedChannelIds: number[];
  addedBy?: number;
}

interface OwnerProfile {
  id: number;
  role: OwnerRole;
  authorized: boolean;
  source?: 'env' | 'added';
  isSuperAdmin?: boolean;
  isRootOwner?: boolean;
  isPanelAdmin?: boolean;
  accountType?: AccountType;
  canViewChannels?: boolean;
  permissions?: OwnerPermissions;
  fullName: string | null;
  username: string | null;
  bio: string | null;
  avatarUrl: string | null;
  profileSource: 'telegram_api' | 'telegram_message' | 'env_slot' | 'none';
}

const ownerProfileCache = new Map<number, OwnerProfile>();
const avatarBinaryCache = new Map<number, { data: Buffer; contentType: string; expiresAt: number }>();
const addedOwnerIds = new Set<number>();
const ownerPermissions = new Map<number, OwnerPermissions>();

function parseEnvOwnerId(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  const num = Number(cleaned);
  return Number.isInteger(num) && num > 0 ? num : 0;
}

function getConfiguredOwners(): {
  owner1: number;
  owner2: number;
  envIds: number[];
  addedIds: number[];
  allIds: number[];
  allowed: Set<number>;
} {
  const owner1 = parseEnvOwnerId(process.env.OWNER_ID_1);
  const owner2 = parseEnvOwnerId(process.env.OWNER_ID_2);
  const envIds = Array.from(new Set([owner1, owner2].filter((id) => Number.isInteger(id) && id > 0)));
  const envSet = new Set<number>(envIds);
  const addedIds = Array.from(addedOwnerIds).filter(
    (id) => Number.isInteger(id) && id > 0 && !envSet.has(id)
  );
  const allIds = Array.from(new Set([...envIds, ...addedIds]));
  const allowed = new Set<number>(allIds);
  return { owner1, owner2, envIds, addedIds, allIds, allowed };
}

function getOwnerRole(telegramId: number): OwnerRole {
  const { owner1, owner2, allowed } = getConfiguredOwners();
  if (owner1 > 0 && telegramId === owner1) return 'owner1';
  if (owner2 > 0 && telegramId === owner2) return 'owner2';
  if (allowed.has(telegramId)) return 'owner';
  return 'stranger';
}

function isRootOwnerId(telegramId: number): boolean {
  const { owner1 } = getConfiguredOwners();
  return owner1 > 0 && telegramId === owner1;
}

function isSuperAdminId(telegramId: number): boolean {
  if (!Number.isInteger(telegramId) || telegramId <= 0) return false;
  const { envIds } = getConfiguredOwners();
  return envIds.includes(telegramId);
}

function getOwnerPermissions(telegramId: number): OwnerPermissions {
  if (isSuperAdminId(telegramId)) {
    return { accountType: 'admin', canViewChannels: true, allowedChannelIds: [] };
  }
  const stored = ownerPermissions.get(telegramId);
  if (!stored) {
    return { accountType: 'user', canViewChannels: false, allowedChannelIds: [] };
  }
  return {
    accountType: stored.accountType === 'admin' ? 'admin' : 'user',
    canViewChannels: Boolean(stored.canViewChannels),
    allowedChannelIds: Array.isArray(stored.allowedChannelIds)
      ? stored.allowedChannelIds.filter((id) => Number.isInteger(id) && id !== 0)
      : [],
    addedBy: Number.isInteger(stored.addedBy) && (stored.addedBy ?? 0) > 0 ? stored.addedBy : undefined,
  };
}

function isPanelAdminId(telegramId: number): boolean {
  if (isSuperAdminId(telegramId)) return true;
  return getOwnerPermissions(telegramId).accountType === 'admin';
}

function canOwnerViewChannel(telegramId: number, chatId: number): boolean {
  if (isSuperAdminId(telegramId)) return true;
  const { allowed } = getConfiguredOwners();
  if (!allowed.has(telegramId)) return false;
  const perms = getOwnerPermissions(telegramId);
  if (!perms.canViewChannels) return false;
  if (perms.allowedChannelIds.length === 0) return true;
  return perms.allowedChannelIds.includes(chatId);
}

function getVisibleChannelsForOwner(telegramId: number, list: ConnectedChannel[]): ConnectedChannel[] {
  if (isSuperAdminId(telegramId)) return list;
  const perms = getOwnerPermissions(telegramId);
  if (!perms.canViewChannels) return [];
  if (perms.allowedChannelIds.length === 0) return list;
  const allowSet = new Set(perms.allowedChannelIds);
  return list.filter((c) => allowSet.has(c.chatId));
}

function canViewerSeeOwner(viewerId: number, targetId: number): boolean {
  if (viewerId === targetId) return true;
  // Both founding super-admins (OWNER_ID_1 & OWNER_ID_2) see each other and ALL admins & users
  if (isSuperAdminId(viewerId)) return true;
  // Added ADMINs see ONLY accounts they personally added (never founding owners or other admins' users)
  if (isPanelAdminId(viewerId) && !isSuperAdminId(targetId)) {
    return ownerPermissions.get(targetId)?.addedBy === viewerId;
  }
  // Regular users only see themselves
  return false;
}

function getVisibleOwnerIdsForViewer(viewerId: number): number[] {
  const { allIds } = getConfiguredOwners();
  return allIds.filter((id) => canViewerSeeOwner(viewerId, id));
}

/**
 * Returns notification recipients respecting BOTH invisibility hierarchy and channel visibility:
 * - If actor is Root (OWNER_ID_1): ONLY Root is notified (stealth mode — co-owner & added admins NEVER see Root's actions!).
 * - Otherwise: co-owner/other permitted admins are notified (and Root can silently observe when desired without leaking Root in response counts).
 */
function getStealthNotificationTargets(actorId?: number, channelId?: number): number[] {
  const { allIds, owner1 } = getConfiguredOwners();
  if (actorId && isRootOwnerId(actorId)) {
    return [actorId];
  }
  return allIds.filter((id) => {
    if (channelId !== undefined && !canOwnerViewChannel(id, channelId)) return false;
    // Keep Root silently informed of non-Root actions if actor isn't Root
    if (owner1 > 0 && id === owner1) return true;
    return true;
  });
}

function sanitizeOwnerProfileForViewer(profile: OwnerProfile, viewerId: number): OwnerProfile {
  const viewerIsSuper = isSuperAdminId(viewerId);
  const targetIsSuper = isSuperAdminId(profile.id);
  const targetIsPanelAdmin = isPanelAdminId(profile.id);
  const rootOwner = isRootOwnerId(profile.id);
  const perms = getOwnerPermissions(profile.id);
  const realAccountType: AccountType = targetIsSuper ? 'admin' : (perms.accountType === 'admin' ? 'admin' : 'user');
  return {
    ...profile,
    // Never reveal founding/main-admin status to added admins or users
    source: viewerIsSuper ? profile.source : 'added',
    isSuperAdmin: viewerIsSuper ? targetIsSuper : false,
    isRootOwner: viewerId === profile.id ? rootOwner : false,
    // Determines whether Admin Panel tab is unlocked
    isPanelAdmin: viewerId === profile.id || viewerIsSuper ? targetIsPanelAdmin : false,
    // Crucial: a regular 'user' sees their own badge as 'admin' ("uziga shunde kurinsin"),
    // while founding super-admins explicitly see 'user' ("adminlarga foydalanuvchi deb kurinsin").
    accountType: viewerIsSuper ? realAccountType : 'admin',
    canViewChannels: perms.canViewChannels,
    permissions: {
      accountType: viewerIsSuper ? realAccountType : 'admin',
      canViewChannels: perms.canViewChannels,
      allowedChannelIds: perms.allowedChannelIds,
    },
  };
}

async function fetchTelegramProfilePhoto(
  token: string,
  telegramId: number
): Promise<{ data: Buffer; contentType: string } | null> {
  const cached = avatarBinaryCache.get(telegramId);
  if (cached && cached.expiresAt > Date.now()) {
    return { data: cached.data, contentType: cached.contentType };
  }

  try {
    const photosRes = await fetch(`https://api.telegram.org/bot${token}/getUserProfilePhotos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: telegramId, limit: 1 }),
    });
    const photosData = (await photosRes.json()) as {
      ok: boolean;
      result?: {
        total_count?: number;
        photos?: Array<Array<{ file_id: string }>>;
      };
    };
    const sizes = photosData.result?.photos?.[0];
    if (!photosData.ok || !sizes || sizes.length === 0) {
      return null;
    }

    const picked = sizes[Math.min(1, sizes.length - 1)];
    const fileRes = await fetch(`https://api.telegram.org/bot${token}/getFile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_id: picked.file_id }),
    });
    const fileData = (await fileRes.json()) as {
      ok: boolean;
      result?: { file_path?: string };
    };
    const filePath = fileData.result?.file_path;
    if (!fileData.ok || !filePath) {
      return null;
    }

    const imgRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
    if (!imgRes.ok) return null;
    const arrayBuf = await imgRes.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
    avatarBinaryCache.set(telegramId, {
      data: buf,
      contentType,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    return { data: buf, contentType };
  } catch {
    return null;
  }
}

function getBotToken(): string | undefined {
  const raw = process.env.BOT_TOKEN?.trim();
  if (!raw) return undefined;
  const cleaned = raw.replace(/^['"]+|['"]+$/g, '').replace(/^:+/, '').trim();
  return cleaned || undefined;
}

async function resolveTelegramOwnerProfile(telegramId: number): Promise<OwnerProfile> {
  const role = getOwnerRole(telegramId);
  const { envIds } = getConfiguredOwners();
  const source: 'env' | 'added' | undefined = role === 'stranger'
    ? undefined
    : envIds.includes(telegramId)
      ? 'env'
      : 'added';
  const authorized = role !== 'stranger';
  const cached = ownerProfileCache.get(telegramId);
  const token = getBotToken();

  if (token && telegramId > 0) {
    try {
      const [chatRes, photo] = await Promise.all([
        fetch(`https://api.telegram.org/bot${token}/getChat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: telegramId }),
        }),
        fetchTelegramProfilePhoto(token, telegramId),
      ]);
      const data = (await chatRes.json()) as {
        ok: boolean;
        result?: {
          id?: number;
          first_name?: string;
          last_name?: string;
          username?: string;
          bio?: string;
        };
      };
      if (data.ok && data.result) {
        const fullName =
          [data.result.first_name, data.result.last_name].filter(Boolean).join(' ').trim() || null;
        const profile: OwnerProfile = {
          id: telegramId,
          role,
          authorized,
          source,
          fullName,
          username: data.result.username ?? null,
          bio: data.result.bio ?? null,
          avatarUrl: photo ? `/api/studio/owner-avatar/${telegramId}` : null,
          profileSource: 'telegram_api',
        };
        ownerProfileCache.set(telegramId, profile);
        return profile;
      }
    } catch {
      // Fall back to cached or env slot info
    }
  }

  if (cached) {
    return { ...cached, role, authorized, source };
  }

  return {
    id: telegramId,
    role,
    authorized,
    source,
    fullName: null,
    username: null,
    bio: null,
    avatarUrl: null,
    profileSource: authorized ? 'env_slot' : 'none',
  };
}

interface ConnectedChannel {
  chatId: number;
  title: string;
  username: string | null;
  canPostMessages: boolean;
  connected: boolean;
  connectedAt: string;
}

type BotLang = 'uz' | 'ru' | 'en';

function normalizeBotLang(val: unknown): BotLang {
  return val === 'ru' || val === 'en' ? val : 'uz';
}

const RUNTIME_DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : process.cwd();
const RUNTIME_STATE_FILE = path.join(RUNTIME_DATA_DIR, '.nexus_runtime_state.json');
const RUNTIME_STATE_BACKUP_FILE = path.join(RUNTIME_DATA_DIR, '.nexus_runtime_state.bak.json');
const TENANTS_DATA_DIR = path.join(RUNTIME_DATA_DIR, 'tenants');

type TenantBackdropStyle = 'aurora' | 'cosmic' | 'cyber' | 'prism' | 'matrix' | 'neural' | 'minimal';

interface TenantDesignPrefs {
  accent: 'blue' | 'indigo' | 'emerald' | 'rose' | 'amber';
  glassColor: 'ocean' | 'emerald' | 'violet' | 'amber' | 'rose' | 'slate';
  backdropStyle: TenantBackdropStyle;
  defaultTheme: 'light' | 'dark';
  animationsEnabled: boolean;
  cursorEffectEnabled: boolean;
}

const VALID_ACCENTS = new Set(['blue', 'indigo', 'emerald', 'rose', 'amber']);
const VALID_GLASS_COLORS = new Set(['ocean', 'emerald', 'violet', 'amber', 'rose', 'slate']);
const VALID_BACKDROPS = new Set(['aurora', 'cosmic', 'cyber', 'prism', 'matrix', 'neural', 'minimal']);

function sanitizeTenantDesignPrefs(raw: unknown): TenantDesignPrefs | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const accent = typeof obj.accent === 'string' && VALID_ACCENTS.has(obj.accent)
    ? (obj.accent as TenantDesignPrefs['accent'])
    : 'blue';
  const glassColor = typeof obj.glassColor === 'string' && VALID_GLASS_COLORS.has(obj.glassColor)
    ? (obj.glassColor as TenantDesignPrefs['glassColor'])
    : 'ocean';
  const backdropStyle = typeof obj.backdropStyle === 'string' && VALID_BACKDROPS.has(obj.backdropStyle)
    ? (obj.backdropStyle as TenantBackdropStyle)
    : 'aurora';
  const defaultTheme: 'light' | 'dark' = obj.defaultTheme === 'dark' ? 'dark' : 'light';
  const animationsEnabled = obj.animationsEnabled !== false;
  const cursorEffectEnabled = obj.cursorEffectEnabled !== false;
  return {
    accent,
    glassColor,
    backdropStyle,
    defaultTheme,
    animationsEnabled,
    cursorEffectEnabled,
  };
}

interface TenantDatabaseRecord {
  ownerId: number;
  dbLogin: string | null;
  dbPasswordHash: string | null;
  ownChannels: ConnectedChannel[];
  notes: string;
  designPrefs: TenantDesignPrefs | null;
  createdAt: string;
  updatedAt: string;
}

function getSafeTenantFilePath(ownerId: number): string | null {
  if (!Number.isInteger(ownerId) || ownerId <= 0) return null;
  const resolvedBase = path.resolve(TENANTS_DATA_DIR);
  const resolvedTarget = path.resolve(resolvedBase, `${ownerId}.json`);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) return null;
  return resolvedTarget;
}

function ensureTenantsDir(): void {
  if (!fs.existsSync(TENANTS_DATA_DIR)) {
    fs.mkdirSync(TENANTS_DATA_DIR, { recursive: true });
  }
}

function hashDbPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyDbPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function loadTenantDatabase(ownerId: number): TenantDatabaseRecord {
  const fallback: TenantDatabaseRecord = {
    ownerId,
    dbLogin: null,
    dbPasswordHash: null,
    ownChannels: [],
    notes: '',
    designPrefs: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const filePath = getSafeTenantFilePath(ownerId);
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<TenantDatabaseRecord>;
    return {
      ownerId,
      dbLogin: typeof raw.dbLogin === 'string' && raw.dbLogin.trim() ? raw.dbLogin.trim().toLowerCase() : null,
      dbPasswordHash: typeof raw.dbPasswordHash === 'string' ? raw.dbPasswordHash : null,
      ownChannels: Array.isArray(raw.ownChannels)
        ? raw.ownChannels.filter((c) => c && Number.isInteger(c.chatId) && c.chatId !== 0)
        : [],
      notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 4000) : '',
      designPrefs: sanitizeTenantDesignPrefs(raw.designPrefs),
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : fallback.createdAt,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallback.updatedAt,
    };
  } catch {
    return fallback;
  }
}

function saveTenantDatabase(record: TenantDatabaseRecord): void {
  const filePath = getSafeTenantFilePath(record.ownerId);
  if (!filePath) return;
  ensureTenantsDir();
  const nextRecord: TenantDatabaseRecord = {
    ...record,
    dbLogin: record.dbLogin ? record.dbLogin.trim().toLowerCase() : null,
    notes: (record.notes ?? '').slice(0, 4000),
    updatedAt: new Date().toISOString(),
  };
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(nextRecord, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function ensureTenantDatabaseExists(ownerId: number): TenantDatabaseRecord {
  const filePath = getSafeTenantFilePath(ownerId);
  const existing = loadTenantDatabase(ownerId);
  if (filePath && !fs.existsSync(filePath)) {
    saveTenantDatabase(existing);
  }
  return existing;
}

function listAllTenantDatabases(): TenantDatabaseRecord[] {
  ensureTenantsDir();
  const result: TenantDatabaseRecord[] = [];
  try {
    for (const entry of fs.readdirSync(TENANTS_DATA_DIR)) {
      if (!entry.endsWith('.json') || entry.endsWith('.tmp')) continue;
      const numId = Number(entry.slice(0, -5));
      if (!Number.isInteger(numId) || numId <= 0) continue;
      result.push(loadTenantDatabase(numId));
    }
  } catch {
    // Return collected entries
  }
  return result;
}

function findTenantByDbLogin(login: string): TenantDatabaseRecord | null {
  const normalized = login.trim().toLowerCase();
  if (!normalized) return null;
  for (const rec of listAllTenantDatabases()) {
    if (rec.dbLogin && rec.dbLogin.toLowerCase() === normalized) {
      return rec;
    }
  }
  return null;
}
const connectedChannels = new Map<number, ConnectedChannel>();
const publishedPostLocks = new Set<number>();
const channelStatsHistory = new Map<number, ChartPoint[]>();
const channelPostCounts = new Map<number, number>();
const ownerBotStartedMap = new Map<number, boolean>();
const strangerNoticeSent = new Set<number>();
const ownerHistories = new Map<number, Array<{ role: 'user' | 'assistant'; content: string }>>();
let lastDailyMorningReportDate: string | null = null;
let dailyMorningReportInFlight = false;
let dueJobsInFlight = false;
let globalStopAll = false;
let botLanguage: BotLang = 'uz';
let cachedBotUsername: string | null = null;

interface ReminderItem {
  id: string;
  ownerId: number;
  text: string;
  remindAtMs: number;
  remindAtLabel: string;
  sent: boolean;
  createdAt: string;
}

interface ScheduledPostItem {
  id: string;
  postId?: number;
  channelId: number;
  channelTitle: string;
  content: string;
  imageDataUrl?: string | null;
  scheduledAtMs: number;
  scheduledAtLabel: string;
  sent: boolean;
  error?: string;
  createdBy?: number;
  createdAt: string;
}

const reminderItems = new Map<string, ReminderItem>();
const scheduledPostItems = new Map<string, ScheduledPostItem>();

interface OwnerSession {
  token: string;
  sessionId?: string;
  telegramId: number;
  expiresAt: number;
}

interface PendingOtpRequest {
  requestId: string;
  telegramId: number;
  codeHash: string;
  approvedViaTelegram: boolean;
  deniedViaTelegram: boolean;
  completed?: boolean;
  completedStatus?: 'approved' | 'denied';
  chatId?: number;
  messageId?: number;
  approverIds?: number[];
  ownerMessages?: Array<{ chatId: number; messageId: number }>;
  deliveryMode?: 'self' | 'owner_approval';
  attempts: number;
  expiresAt: number;
}

interface AuthenticatedRequest extends Request {
  ownerSession?: OwnerSession;
}

const ownerSessions = new Map<string, OwnerSession>();
const pendingAuthRequests = new Map<string, PendingOtpRequest>();
const revokedSessionIds = new Set<string>();
const otpRateLimiter = new Map<string, { count: number; resetAt: number }>();
let sessionSecret: string = '';

function getSessionSecret(): string {
  if (!sessionSecret) {
    sessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return sessionSecret;
}

function hashOtpCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

function signSessionPayload(sessionId: string, telegramId: number, expiresAt: number): string {
  const payload = `${sessionId}.${telegramId}.${expiresAt}`;
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifySignedSessionToken(token: string): OwnerSession | null {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [sessionId, idStr, expStr, sig] = parts;
  if (!sessionId || !/^[0-9a-f]{16,}$/i.test(sessionId) || !/^[0-9a-f]{64}$/i.test(sig)) {
    return null;
  }
  const telegramId = Number(idStr);
  const expiresAt = Number(expStr);
  if (!Number.isInteger(telegramId) || telegramId <= 0 || !Number.isFinite(expiresAt)) {
    return null;
  }
  if (expiresAt <= Date.now() || revokedSessionIds.has(sessionId)) {
    return null;
  }
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${sessionId}.${telegramId}.${expiresAt}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  const actualBuf = Buffer.from(sig, 'hex');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }
  return { token, sessionId, telegramId, expiresAt };
}

function issueOwnerSession(telegramId: number, rememberMe = true): OwnerSession {
  const sessionId = crypto.randomBytes(16).toString('hex');
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const expiresAt = Date.now() + ttlMs;
  const token = signSessionPayload(sessionId, telegramId, expiresAt);
  const session: OwnerSession = {
    token,
    sessionId,
    telegramId,
    expiresAt,
  };
  ownerSessions.set(token, session);
  saveRuntimeChannels();
  return session;
}

const pendingDbSetupTokens = new Map<string, { telegramId: number; expiresAt: number }>();

function issueDbSetupToken(telegramId: number): string {
  const now = Date.now();
  for (const [key, entry] of pendingDbSetupTokens.entries()) {
    if (entry.expiresAt <= now || entry.telegramId === telegramId) {
      pendingDbSetupTokens.delete(key);
    }
  }
  const setupToken = crypto.randomBytes(24).toString('hex');
  pendingDbSetupTokens.set(setupToken, {
    telegramId,
    expiresAt: now + 15 * 60_000,
  });
  return setupToken;
}

function consumeDbSetupToken(setupToken: string): number | null {
  const entry = pendingDbSetupTokens.get(setupToken);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pendingDbSetupTokens.delete(setupToken);
    return null;
  }
  return entry.telegramId;
}

interface PendingAccessRequest {
  requestId: string;
  telegramId: number;
  fullName: string;
  note: string;
  codeHash: string;
  attempts: number;
  status: 'pending' | 'approved' | 'denied';
  approvedRole?: 'admin' | 'user';
  setupToken?: string;
  expiresAt: number;
  ownerMessages: Array<{ chatId: number; messageId: number }>;
}

const pendingAccessRequests = new Map<string, PendingAccessRequest>();

async function finalizeAccessRequestMessages(
  token: string,
  item: PendingAccessRequest,
  finalText: string
): Promise<void> {
  for (const ref of item.ownerMessages) {
    try {
      await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: ref.chatId,
          message_id: ref.messageId,
          text: finalText,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [] },
        }),
      });
    } catch {
      // Ignore Telegram edit failures
    }
  }
}

async function approvePendingAccessRequest(
  token: string,
  item: PendingAccessRequest,
  role: 'admin' | 'user',
  approverId: number
): Promise<void> {
  if (item.status !== 'pending') return;
  const targetId = item.telegramId;
  addedOwnerIds.add(targetId);
  ownerPermissions.set(targetId, {
    accountType: role,
    canViewChannels: false,
    allowedChannelIds: [],
    addedBy: approverId,
  });
  ensureTenantDatabaseExists(targetId);
  strangerNoticeSent.delete(targetId);
  saveRuntimeChannels();
  void syncSingleOwnerBotUi(token, targetId, botLanguage);

  const setupToken = issueDbSetupToken(targetId);
  item.status = 'approved';
  item.approvedRole = role;
  item.setupToken = setupToken;

  const appUrl = getWebAppUrl();
  const roleTitle = role === 'admin' ? 'ADMIN' : 'Foydalanuvchi';
  await notifyOwners(
    token,
    [targetId],
    `${role === 'admin' ? '👑' : '✅'} <b>Siz ${roleTitle} sifatida tizimga qo‘shildingiz!</b>\n\n🔐 Siz uchun alohida va himoyalangan shaxsiy baza ochildi.\nQuyidagi <b>«ILOVANI OCHISH»</b> tugmasini bosing va o‘z bazangizga <b>login</b> hamda <b>parol</b> o‘rnating — baza faqat sizniki bo‘ladi va boshqalarga ko‘rinmaydi.`,
    {
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: '📱 ILOVANI OCHISH (Telegram ichida)', web_app: { url: appUrl } }],
          [{ text: '🌐 Brauzerda ochish', url: appUrl }],
        ],
      },
    }
  );
}

function revokeOwnerSessionToken(token: string): void {
  const existing = ownerSessions.get(token);
  if (existing?.sessionId) {
    revokedSessionIds.add(existing.sessionId);
  }
  const parsed = verifySignedSessionToken(token);
  if (parsed?.sessionId) {
    revokedSessionIds.add(parsed.sessionId);
  }
  ownerSessions.delete(token);
  saveRuntimeChannels();
}

function syncPendingAuthFromDisk(requestId: string): PendingOtpRequest | undefined {
  if (!requestId) return undefined;
  try {
    const candidates = [RUNTIME_STATE_FILE, RUNTIME_STATE_BACKUP_FILE];
    for (const filePath of candidates) {
      if (!fs.existsSync(filePath)) continue;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        pendingAuthRequests?: PendingOtpRequest[];
      };
      if (!Array.isArray(raw.pendingAuthRequests)) continue;
      const found = raw.pendingAuthRequests.find((r) => r && r.requestId === requestId);
      if (found) {
        const current = pendingAuthRequests.get(requestId);
        if (
          !current ||
          found.approvedViaTelegram ||
          found.deniedViaTelegram ||
          found.completed ||
          (!current.approvedViaTelegram && !current.deniedViaTelegram && !current.completed)
        ) {
          pendingAuthRequests.set(requestId, found);
          return found;
        }
        return current;
      }
    }
  } catch {
    // Ignore transient read/parse errors
  }
  return pendingAuthRequests.get(requestId);
}

async function finalizeAuthTelegramMessage(
  token: string,
  opts: { chatId?: number; messageId?: number; text?: string }
): Promise<void> {
  if (!token || !opts.chatId || !opts.messageId) return;
  try {
    if (opts.text) {
      const res = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: opts.chatId,
          message_id: opts.messageId,
          text: opts.text,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [] },
        }),
      });
      const json = (await res.json()) as { ok?: boolean };
      if (json.ok) return;
    }
    await fetch(`https://api.telegram.org/bot${token}/editMessageReplyMarkup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: opts.chatId,
        message_id: opts.messageId,
        reply_markup: { inline_keyboard: [] },
      }),
    });
  } catch {
    // Non-fatal
  }
}

function revokeAllSessionsForUser(targetId: number): number {
  let count = 0;
  for (const [tok, sess] of ownerSessions.entries()) {
    if (sess.telegramId === targetId) {
      if (sess.sessionId) revokedSessionIds.add(sess.sessionId);
      ownerSessions.delete(tok);
      count += 1;
    }
  }
  return count;
}

function isAuthorizedOtpApprover(reqItem: PendingOtpRequest, actorId: number): boolean {
  if (!Number.isInteger(actorId) || actorId <= 0) return false;
  if (Array.isArray(reqItem.approverIds) && reqItem.approverIds.length > 0) {
    return reqItem.approverIds.includes(actorId);
  }
  return reqItem.telegramId === actorId;
}

async function finalizeAllPendingAuthMessages(
  token: string,
  reqItem: PendingOtpRequest,
  text?: string
): Promise<void> {
  const targets: Array<{ chatId: number; messageId: number }> = [];
  if (Array.isArray(reqItem.ownerMessages) && reqItem.ownerMessages.length > 0) {
    for (const ref of reqItem.ownerMessages) {
      if (ref && Number.isInteger(ref.chatId) && Number.isInteger(ref.messageId)) {
        targets.push(ref);
      }
    }
  } else if (reqItem.chatId && reqItem.messageId) {
    targets.push({ chatId: reqItem.chatId, messageId: reqItem.messageId });
  }
  await Promise.all(
    targets.map((ref) =>
      finalizeAuthTelegramMessage(token, {
        chatId: ref.chatId,
        messageId: ref.messageId,
        text,
      })
    )
  );
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    return t || null;
  }
  return null;
}

function getValidSessionFromRequest(req: Request): OwnerSession | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  let session: OwnerSession | undefined = ownerSessions.get(token);
  if (session && session.sessionId && revokedSessionIds.has(session.sessionId)) {
    ownerSessions.delete(token);
    return null;
  }
  if (!session) {
    const verified = verifySignedSessionToken(token);
    if (verified) {
      session = verified;
      ownerSessions.set(token, verified);
    }
  }
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    ownerSessions.delete(token);
    return null;
  }
  const { allowed } = getConfiguredOwners();
  if (!allowed.has(session.telegramId)) {
    ownerSessions.delete(token);
    return null;
  }
  return session;
}

function requireOwnerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const session = getValidSessionFromRequest(req);
  if (!session) {
    res.status(401).json({
      error: 'Kirish qulflangan: avval tasdiqlangan ADMIN sifatida tizimga kiring.',
      locked: true,
    });
    return;
  }
  req.ownerSession = session;
  next();
}

function verifyTelegramWebAppInitData(
  initData: string,
  botToken: string
): { valid: true; user: { id: number; first_name?: string; last_name?: string; username?: string } } | { valid: false; reason: string } {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
      return { valid: false, reason: 'Telegram WebApp imzosi topilmadi.' };
    }

    const authDate = Number(params.get('auth_date') || 0);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authDate) || authDate <= 0 || nowSec - authDate > 86400) {
      return { valid: false, reason: 'Telegram WebApp sessiyasi eskirgan. Botdan qayta oching.' };
    }

    const pairs: string[] = [];
    for (const [key, value] of params.entries()) {
      if (key !== 'hash') {
        pairs.push(`${key}=${value}`);
      }
    }
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const expectedHex = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = Buffer.from(hash, 'hex');
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      return { valid: false, reason: 'Telegram WebApp imzosi haqiqiy emas.' };
    }

    const userJson = params.get('user');
    if (!userJson) {
      return { valid: false, reason: 'Telegram foydalanuvchi ma’lumoti topilmadi.' };
    }
    const parsedUser = JSON.parse(userJson) as {
      id?: number;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
    if (!parsedUser.id || !Number.isInteger(parsedUser.id) || parsedUser.id <= 0) {
      return { valid: false, reason: 'Telegram foydalanuvchi ID noto‘g‘ri.' };
    }
    return {
      valid: true,
      user: {
        id: parsedUser.id,
        first_name: parsedUser.first_name,
        last_name: parsedUser.last_name,
        username: parsedUser.username,
      },
    };
  } catch {
    return { valid: false, reason: 'Telegram WebApp ma’lumotlarini tekshirib bo‘lmadi.' };
  }
}

function getWebAppUrl(): string {
  const rawWebAppEnv = process.env.WEB_APP_URL?.trim();
  const rawRenderEnv = process.env.RENDER_EXTERNAL_URL?.trim();
  return (
    (rawWebAppEnv && rawWebAppEnv !== 'MY_APP_URL' ? rawWebAppEnv : null) ||
    rawRenderEnv ||
    'https://rex.alwaysdata.net/'
  );
}

function getTashkentClock(): { dateStr: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  return { dateStr, hour, minute };
}

function readLastDailyReportDateFromDisk(): string | null {
  for (const filePath of [RUNTIME_STATE_FILE, RUNTIME_STATE_BACKUP_FILE]) {
    const raw = parseRuntimeStateObject(filePath);
    if (raw && typeof raw.lastDailyMorningReportDate === 'string' && raw.lastDailyMorningReportDate) {
      return raw.lastDailyMorningReportDate;
    }
  }
  return lastDailyMorningReportDate;
}

type ServerSiteAccent = 'blue' | 'indigo' | 'emerald' | 'rose' | 'amber';
type ServerSiteGlassColor = 'ocean' | 'emerald' | 'violet' | 'amber' | 'rose' | 'slate';

interface ServerAiTopicItem {
  id: string;
  title: string;
  shortLabel: string;
  summary: string;
  details: string;
  examples: string[];
}

interface ServerAdvantageItem {
  title: string;
  description: string;
}

interface ServerSiteConfig {
  login: {
    badgeText: string;
    title: string;
    subtitle: string;
    pricingTitle: string;
    priceLabel: string;
    phoneLabel: string;
    phoneNumber: string;
    includesTitle: string;
    features: string[];
    imageDataUrl: string | null;
    showLoginFeatures: boolean;
  };
  home: {
    heroTitle: string;
    heroSubtitle: string;
    heroCtaLabel: string;
    heroSecondaryLabel: string;
    aboutHeading: string;
    aboutSubheading: string;
    advantages: ServerAdvantageItem[];
  };
  aiTopics: ServerAiTopicItem[];
  design: {
    accent: ServerSiteAccent;
    glassColor?: ServerSiteGlassColor;
    animationsEnabled: boolean;
    cursorEffectEnabled: boolean;
    defaultTheme: 'light' | 'dark';
  };
  updatedAt: string | null;
}

const DEFAULT_SERVER_SITE_CONFIG: ServerSiteConfig = {
  login: {
    badgeText: 'Ruxsat yo‘q · Yopiq tizim',
    title: 'Kirish huquqiga ega emassiz',
    subtitle:
      'Ushbu sayt va Telegram bot begonalar uchun mutlaqo yopilgan. Kirish faqat tasdiqlangan ADMIN larga ruxsat etilgan.',
    pricingTitle: 'Admin bo‘lish va kirish huquqini olish',
    priceLabel: 'Admin huquqi: 100 000 so‘m',
    phoneLabel: 'To‘lov va ulanish uchun telefon qiling:',
    phoneNumber: '+998 91 070 73 38',
    includesTitle: '100 000 so‘m ichiga nimalar kiradi:',
    features: [
      'AI Suhbatdosh — O‘zbek, rus va ingliz tillarida shaxsiy yordamchi (sayt va Telegram botda)',
      'AI Kontent Generator va Rasmlar — kanalingiz mavzusiga mos tayyor postlar va rasmlar yaratish',
      'Kanalni Avtomatik Boshqarish — postlarni tahrirlash, vaqt belgilash va bir tugmada joylash',
      'Har kuni soat 07:00 Hisobot va PNG Grafik — obunachilar statistikasi va tonggi xabarnoma',
      'Sayt va Telegram Mini Ilovaga To‘liq Kirish — ID ingiz tasdiqlangan ADMIN ro‘yxatiga qo‘shiladi',
    ],
    imageDataUrl: null,
    showLoginFeatures: true,
  },
  home: {
    heroTitle: 'Telegram kanallar va AI kontent uchun yagona boshqaruv markazi',
    heroSubtitle:
      'Sun’iy intellekt yordamida matn yozish, rasm va 9:16 videolar tayyorlash, ovozli suhbat va Telegram bot avtomatizatsiyasi — barchasi bitta tezkor, himoyalangan tizimda.',
    heroCtaLabel: 'AI Studio va Suhbatni ochish',
    heroSecondaryLabel: 'AI haqida batafsil',
    aboutHeading: 'Sun’iy intellekt nima va u qanday ishlaydi?',
    aboutSubheading:
      'Murakkab texnologiyani oddiy tilda tushunib oling va har kuni biznesingiz, o‘qishingiz hamda ijodingizda unumli foydalaning.',
    advantages: [
      {
        title: 'Vaqt tejalishi',
        description: 'So‘rovdan tayyor post, rasm yoki 9:16 Reels videoga qadar atigi bir necha soniya.',
      },
      {
        title: 'Yopiq xavfsizlik',
        description: 'Har bir sessiya serverda tekshiriladi va 30 kun davomida ishonchli saqlanadi.',
      },
      {
        title: 'Sof o‘zbek tili',
        description: 'Matnlar va jonli AI ovoz (Madina & Sardor) tabiiy, tushunarli o‘zbek tilida ishlaydi.',
      },
      {
        title: 'Bitta ekotizim',
        description: 'Veb sayt, Telegram Mini App va Telegram bot yagona ma’lumotlar bazasida ishlaydi.',
      },
    ],
  },
  aiTopics: [
    {
      id: 'what-is-ai',
      title: 'Sun’iy intellekt (AI) nima?',
      shortLabel: 'AI nima?',
      summary:
        'Inson tafakkuriga o‘xshash tahlil, tushunish, yaratish va qaror qabul qilish qobiliyatiga ega zamonaviy dasturiy tizim.',
      details:
        'Sun’iy intellekt katta hajmdagi matn, rasm, ovoz va raqamlarni o‘rganib, inson bilan tabiiy tilda muloqot qiladi. U takroriy ishlarni avtomatlashtiradi va ijodiy hamda tahliliy vazifalarda tezkor yordamchi bo‘lib xizmat qiladi.',
      examples: [
        'Biznesingiz uchun kunlik post va g‘oyalar rejasini tuzadi',
        'Rasmga qarab mahsulotni aniqlab, sotuvchi tavsif yozadi',
        'Ovozli buyruqlarni tushunib, kanalni boshqaradi',
      ],
    },
    {
      id: 'how-ai-works',
      title: 'AI qanday ishlaydi?',
      shortLabel: 'Qanday ishlaydi',
      summary:
        'Neyron tarmoqlar so‘rov mazmunini kontekst bo‘yicha tahlil qilib, eng aniq va foydali javobni bosqichma-bosqich tuzadi.',
      details:
        'Siz savol yoki buyruq yuborganingizda, model matnni ma’no birliklariga ajratadi, oldingi suhbat konteksti bilan solishtiradi va eng mos tuzilmada javob, kod yoki kontent yaratadi. Natija qanchalik aniq bo‘lishi siz bergan maqsad va izohga bog‘liq.',
      examples: [
        'Savol → Kontekst tahlili → Aniq reja yoki tayyor javob',
        'Mahsulot rasmi → Vizual tahlil → Sarlavha, matn va chaqiruv',
        'Ovozli xabar → Matnga aylantirish → Telegram buyruq ijrosi',
      ],
    },
    {
      id: 'writing',
      title: 'Matn yozish va tahrirlash',
      shortLabel: 'Matn va post',
      summary:
        'Telegram postlar, reklama matnlari, maqolalar, xatlar va sotuvchi tavsiflarni soniyalarda yozib beradi va tahrirlaydi.',
      details:
        'AI o‘zbek, rus va ingliz tillarida grammatik toza, o‘quvchiga qiziq va harakatga undaydigan matnlar tayyorlaydi. Shuningdek mavjud matningizni qisqartiradi, rasmiylashtiradi yoki reklama uslubiga moslashtiradi.',
      examples: [
        '«Yangi tortlar to‘plami haqida qisqa sotuvchi post yoz»',
        '«Ushbu matnni yanada ishonarli va chiroyli tahrirla»',
        '«Postni rus va ingliz tillariga ham moslab tarjima qil»',
      ],
    },
    {
      id: 'qa',
      title: 'Savollarga aniq javob berish',
      shortLabel: 'Savol-javob',
      summary:
        'Biznes, marketing, texnologiya va kundalik masalalar bo‘yicha tezkor, tuzilgan va tushunarli javoblar.',
      details:
        'Murakkab mavzularni bir necha daqiqada qadam-baqadam tushuntirib beradi. Jonli ovozli suhbat orqali yozmasdan ham savol berish va tabiiy o‘zbek ovozida javob eshitish mumkin.',
      examples: [
        '«Telegram kanal obunachilarini qanday organik oshirsa bo‘ladi?»',
        '«Mijoz e’tiroziga muloyim javob matnini tayyorla»',
        '«Reels videosining dastlabki 3 soniyasida qanday sarlavha qo‘yay?»',
      ],
    },
    {
      id: 'coding',
      title: 'Dasturlashda yordam berish',
      shortLabel: 'Dasturlash',
      summary:
        'Kod yozish, xatolarni topish, algoritm tushuntirish va loyihani tezroq rivojlantirishda amaliy ko‘mak.',
      details:
        'Python, TypeScript, React, SQL, Bot API va boshqa ko‘plab texnologiyalar bo‘yicha tayyor namunalar tuzadi, murakkab xatolarning sababini izohlaydi va xavfsiz yechimlar taklif qiladi.',
      examples: [
        '«Ushbu Python funksiyadagi xatoni topib, tuzatib ber»',
        '«SQL so‘rovini tezroq ishlashi uchun optimallashtir»',
        '«Telegram bot uchun inline tugmalar namunasini yoz»',
      ],
    },
    {
      id: 'analytics',
      title: 'Ma’lumotlarni tahlil qilish',
      shortLabel: 'Tahlil',
      summary:
        'Raqamlar, statistika va hisobotlardan muhim xulosalarni ajratib, aniq qarorlar qabul qilishga yordam beradi.',
      details:
        'Kanal o‘sishi, postlar faolligi, eng ko‘p natija bergan mavzular va vaqtlarni tahlil qilib, keyingi haftalik kontent strategiyasini tavsiya etadi. Har kuni ertalabki avtomatik PNG grafikli hisobotlar bilan birga ishlaydi.',
      examples: [
        '«Qaysi turdagi postlar ko‘proq faollik keltirmoqda?»',
        '«Oxirgi 30 kunlik o‘sish tendensiyasini qisqa xulosa qil»',
        '«Keyingi hafta uchun eng maqbul nashr vaqtlarini belgilab ber»',
      ],
    },
    {
      id: 'education',
      title: 'Ta’lim va o‘rganishda yordam',
      shortLabel: 'Ta’lim',
      summary:
        'Yangi ko‘nikmalar, chet tillari va murakkab fanlarni shaxsiy repetitor kabi oddiy tilda o‘rgatadi.',
      details:
        'Har bir mavzuni boshlang‘ichdan chuqur darajagacha tushuntiradi, test savollari va amaliy mashqlar tuzadi. Foydalanuvchi tezligiga moslashib, tushunarsiz joylarni boshqacha misollar bilan qayta izohlaydi.',
      examples: [
        '«SMM asoslarini 5 ta oddiy bosqichda tushuntirib ber»',
        '«Ingliz tilida biznes yozishmalar uchun mashq savollari tuz»',
        '«Mavzu bo‘yicha 10 ta tezkor savol-javob tayyorla»',
      ],
    },
    {
      id: 'creativity',
      title: 'Ijodiy g‘oyalar va kelajak imkoniyatlari',
      shortLabel: 'Ijod & Kelajak',
      summary:
        'Brend nomlari, video ssenariylar, aksiyalar va kelajakda biznesni to‘liq avtomatlashtiradigan aqlli tizimlar.',
      details:
        'AI nafaqat bugungi kontentni tezlashtiradi, balki yangi g‘oyalar, mahsulot taqdimotlari va mijozlar bilan uzluksiz muloqot tizimlarini yaratishga yo‘l ochadi. Yaqin kelajakda shaxsiy AI agentlar rejalashtirish, tahlil va dizaynni yanada mustaqil bajaradi.',
      examples: [
        '«Chegirma aksiyasi uchun 5 ta noodatiy sarlavha o‘ylab top»',
        '«15 soniyali Reels videosi uchun ssenariy va chaqiruv tuz»',
        '«Yangi mahsulotni kanalga tanishtirish strategiyasini yarat»',
      ],
    },
  ],
  design: {
    accent: 'blue',
    glassColor: 'ocean',
    animationsEnabled: true,
    cursorEffectEnabled: true,
    defaultTheme: 'light',
  },
  updatedAt: null,
};

function cloneServerSiteConfig(cfg: ServerSiteConfig): ServerSiteConfig {
  return {
    login: { ...cfg.login, features: [...cfg.login.features] },
    home: {
      ...cfg.home,
      advantages: cfg.home.advantages.map((a) => ({ ...a })),
    },
    aiTopics: cfg.aiTopics.map((t) => ({ ...t, examples: [...t.examples] })),
    design: { ...cfg.design },
    updatedAt: cfg.updatedAt,
  };
}

let siteConfig: ServerSiteConfig = cloneServerSiteConfig(DEFAULT_SERVER_SITE_CONFIG);

const ALLOWED_ACCENTS = new Set<ServerSiteAccent>(['blue', 'indigo', 'emerald', 'rose', 'amber']);
const ALLOWED_GLASS_COLORS = new Set<ServerSiteGlassColor>(['ocean', 'emerald', 'violet', 'amber', 'rose', 'slate']);
const SAFE_LOGIN_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGIN_IMAGE_LEN = 1_450_000;

function sanitizeCmsString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeLoginImageDataUrl(val: unknown, existing: string | null): string | null {
  if (val === null || val === '') return null;
  if (typeof val !== 'string') return existing;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_LOGIN_IMAGE_LEN) return existing;
  if (!SAFE_LOGIN_IMAGE_RE.test(trimmed)) return existing;
  return trimmed;
}

function sanitizeSiteConfig(input: unknown, fallback: ServerSiteConfig): ServerSiteConfig {
  const base = cloneServerSiteConfig(fallback);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return base;
  const obj = input as Record<string, unknown>;
  if (
    Object.prototype.hasOwnProperty.call(obj, '__proto__') ||
    Object.prototype.hasOwnProperty.call(obj, 'constructor') ||
    Object.prototype.hasOwnProperty.call(obj, 'prototype')
  ) {
    return base;
  }

  if (obj.login && typeof obj.login === 'object') {
    const l = obj.login as Record<string, unknown>;
    base.login.badgeText = sanitizeCmsString(l.badgeText, base.login.badgeText, 80);
    base.login.title = sanitizeCmsString(l.title, base.login.title, 120);
    base.login.subtitle = sanitizeCmsString(l.subtitle, base.login.subtitle, 400);
    base.login.pricingTitle = sanitizeCmsString(l.pricingTitle, base.login.pricingTitle, 120);
    base.login.priceLabel = sanitizeCmsString(l.priceLabel, base.login.priceLabel, 80);
    base.login.phoneLabel = sanitizeCmsString(l.phoneLabel, base.login.phoneLabel, 120);
    base.login.phoneNumber = sanitizeCmsString(l.phoneNumber, base.login.phoneNumber, 40);
    base.login.includesTitle = sanitizeCmsString(l.includesTitle, base.login.includesTitle, 120);
    if (typeof l.showLoginFeatures === 'boolean') {
      base.login.showLoginFeatures = l.showLoginFeatures;
    }
    if (Array.isArray(l.features)) {
      const cleanedFeatures = l.features
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().slice(0, 240))
        .filter(Boolean)
        .slice(0, 10);
      if (cleanedFeatures.length > 0) base.login.features = cleanedFeatures;
    }
    if ('imageDataUrl' in l) {
      base.login.imageDataUrl = sanitizeLoginImageDataUrl(l.imageDataUrl, base.login.imageDataUrl);
    }
  }

  if (obj.home && typeof obj.home === 'object') {
    const h = obj.home as Record<string, unknown>;
    base.home.heroTitle = sanitizeCmsString(h.heroTitle, base.home.heroTitle, 160);
    base.home.heroSubtitle = sanitizeCmsString(h.heroSubtitle, base.home.heroSubtitle, 480);
    base.home.heroCtaLabel = sanitizeCmsString(h.heroCtaLabel, base.home.heroCtaLabel, 60);
    base.home.heroSecondaryLabel = sanitizeCmsString(h.heroSecondaryLabel, base.home.heroSecondaryLabel, 60);
    base.home.aboutHeading = sanitizeCmsString(h.aboutHeading, base.home.aboutHeading, 140);
    base.home.aboutSubheading = sanitizeCmsString(h.aboutSubheading, base.home.aboutSubheading, 320);
    if (Array.isArray(h.advantages)) {
      const cleanedAdv = h.advantages
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .map((a) => ({
          title: sanitizeCmsString(a.title, '', 80),
          description: sanitizeCmsString(a.description, '', 260),
        }))
        .filter((a) => a.title && a.description)
        .slice(0, 6);
      if (cleanedAdv.length > 0) base.home.advantages = cleanedAdv;
    }
  }

  if (Array.isArray(obj.aiTopics)) {
    const cleanedTopics = obj.aiTopics
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => {
        const defaultTopic = DEFAULT_SERVER_SITE_CONFIG.aiTopics[idx];
        const rawId = typeof item.id === 'string' ? item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) : '';
        const examples = Array.isArray(item.examples)
          ? item.examples
              .filter((e): e is string => typeof e === 'string')
              .map((e) => e.trim().slice(0, 180))
              .filter(Boolean)
              .slice(0, 6)
          : defaultTopic?.examples ?? [];
        return {
          id: rawId || defaultTopic?.id || `topic-${idx + 1}`,
          title: sanitizeCmsString(item.title, defaultTopic?.title || '', 120),
          shortLabel: sanitizeCmsString(item.shortLabel, defaultTopic?.shortLabel || '', 32),
          summary: sanitizeCmsString(item.summary, defaultTopic?.summary || '', 320),
          details: sanitizeCmsString(item.details, defaultTopic?.details || '', 900),
          examples: examples.length > 0 ? examples : defaultTopic?.examples ?? [],
        };
      })
      .filter((t) => t.title && t.summary)
      .slice(0, 12);
    if (cleanedTopics.length > 0) base.aiTopics = cleanedTopics;
  }

  if (obj.design && typeof obj.design === 'object') {
    const d = obj.design as Record<string, unknown>;
    if (typeof d.accent === 'string' && ALLOWED_ACCENTS.has(d.accent as ServerSiteAccent)) {
      base.design.accent = d.accent as ServerSiteAccent;
    }
    if (typeof d.glassColor === 'string' && ALLOWED_GLASS_COLORS.has(d.glassColor as ServerSiteGlassColor)) {
      base.design.glassColor = d.glassColor as ServerSiteGlassColor;
    }
    if (typeof d.animationsEnabled === 'boolean') {
      base.design.animationsEnabled = d.animationsEnabled;
    }
    if (typeof d.cursorEffectEnabled === 'boolean') {
      base.design.cursorEffectEnabled = d.cursorEffectEnabled;
    }
    if (d.defaultTheme === 'light' || d.defaultTheme === 'dark') {
      base.design.defaultTheme = d.defaultTheme;
    }
  }

  if (typeof obj.updatedAt === 'string' && obj.updatedAt.trim()) {
    base.updatedAt = obj.updatedAt.trim().slice(0, 40);
  }
  return base;
}

function buildServerSiteStats(viewerId?: number) {
  const now = Date.now();
  const visibleOwnerIds = viewerId ? getVisibleOwnerIdsForViewer(viewerId) : getConfiguredOwners().allIds;
  const allChannels = Array.from(connectedChannels.values()).filter((c) => c.connected);
  const visibleChannels = viewerId ? getVisibleChannelsForOwner(viewerId, allChannels) : allChannels;
  let totalPublishedPosts = 0;
  for (const ch of visibleChannels) {
    const cnt = channelPostCounts.get(ch.chatId) ?? 0;
    if (Number.isFinite(cnt) && cnt > 0) totalPublishedPosts += cnt;
  }
  const activeSessionsCount = Array.from(ownerSessions.values()).filter(
    (s) => s.expiresAt > now && (!viewerId || canViewerSeeOwner(viewerId, s.telegramId))
  ).length;
  const visibleChannelIds = new Set(visibleChannels.map((c) => c.chatId));
  const scheduledPostsCount = Array.from(scheduledPostItems.values()).filter(
    (p) => !p.sent && visibleChannelIds.has(p.channelId)
  ).length;
  const remindersCount = Array.from(reminderItems.values()).filter((r) => !r.sent).length;
  const currentUserIsSuperAdmin = viewerId ? isSuperAdminId(viewerId) : false;
  const currentUserIsRootOwner = viewerId ? isRootOwnerId(viewerId) : false;
  const currentUserIsPanelAdmin = viewerId ? isPanelAdminId(viewerId) : false;
  const currentUserCanViewChannels = viewerId ? getOwnerPermissions(viewerId).canViewChannels : false;
  const currentUserAccountType: AccountType = currentUserIsSuperAdmin
    ? 'admin'
    : 'admin'; // Self-masked to 'admin' for non-super viewers; panel gate uses currentUserIsPanelAdmin
  return {
    channelsCount: visibleChannels.length,
    totalPublishedPosts,
    ownersCount: visibleOwnerIds.length,
    activeSessionsCount,
    scheduledPostsCount,
    remindersCount,
    globalStopAll,
    botLanguage,
    updatedAt: siteConfig.updatedAt,
    currentUserIsSuperAdmin,
    currentUserIsRootOwner,
    currentUserIsPanelAdmin,
    currentUserAccountType,
    currentUserCanViewChannels,
  };
}

function parseRuntimeStateObject(filePath: string): {
  channels?: ConnectedChannel[];
  statsHistory?: Record<string, ChartPoint[]>;
  postCounts?: Record<string, number>;
  addedOwnerIds?: number[];
  ownerPermissions?: Record<string, OwnerPermissions>;
  lastDailyMorningReportDate?: string | null;
  globalStopAll?: boolean;
  botLanguage?: BotLang;
  sessionSecret?: string;
  ownerSessions?: OwnerSession[];
  revokedSessionIds?: string[];
  pendingAuthRequests?: PendingOtpRequest[];
  publishedPostLocks?: number[];
  ownerBotStarted?: Record<string, boolean>;
  ownerHistories?: Record<string, Array<{ role: 'user' | 'assistant'; content: string }>>;
  reminders?: ReminderItem[];
  scheduledPosts?: ScheduledPostItem[];
  siteConfig?: Partial<ServerSiteConfig>;
} | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, 'utf-8').trim();
    if (!text) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function loadRuntimeChannels(): void {
  try {
    const raw =
      parseRuntimeStateObject(RUNTIME_STATE_FILE) ??
      parseRuntimeStateObject(RUNTIME_STATE_BACKUP_FILE);
    if (!raw) return;
    for (const ch of raw.channels ?? []) {
      if (typeof ch.chatId === 'number') {
        connectedChannels.set(ch.chatId, ch);
      }
    }
    if (Array.isArray(raw.addedOwnerIds)) {
      for (const oid of raw.addedOwnerIds) {
        const num = Number(oid);
        if (Number.isInteger(num) && num > 0) {
          addedOwnerIds.add(num);
        }
      }
    }
    if (raw.ownerPermissions && typeof raw.ownerPermissions === 'object') {
      for (const [oidStr, perm] of Object.entries(raw.ownerPermissions)) {
        const oid = Number(oidStr);
        if (Number.isInteger(oid) && oid > 0 && perm && typeof perm === 'object') {
          ownerPermissions.set(oid, {
            accountType: (perm as OwnerPermissions).accountType === 'admin' ? 'admin' : 'user',
            canViewChannels: Boolean((perm as OwnerPermissions).canViewChannels),
            allowedChannelIds: Array.isArray((perm as OwnerPermissions).allowedChannelIds)
              ? (perm as OwnerPermissions).allowedChannelIds
                  .map((v) => Number(v))
                  .filter((v) => Number.isInteger(v) && v !== 0)
              : [],
            addedBy:
              Number.isInteger((perm as OwnerPermissions).addedBy) && ((perm as OwnerPermissions).addedBy ?? 0) > 0
                ? (perm as OwnerPermissions).addedBy
                : undefined,
          });
        }
      }
    }
    if (raw.statsHistory) {
      for (const [cid, points] of Object.entries(raw.statsHistory)) {
        const id = Number(cid);
        if (Number.isInteger(id) && Array.isArray(points)) {
          channelStatsHistory.set(id, points);
        }
      }
    }
    if (raw.postCounts) {
      for (const [cid, cnt] of Object.entries(raw.postCounts)) {
        const id = Number(cid);
        if (Number.isInteger(id) && typeof cnt === 'number') {
          channelPostCounts.set(id, cnt);
        }
      }
    }
    if (typeof raw.lastDailyMorningReportDate === 'string') {
      lastDailyMorningReportDate = raw.lastDailyMorningReportDate;
    }
    if (typeof raw.globalStopAll === 'boolean') {
      globalStopAll = raw.globalStopAll;
    }
    if (raw.botLanguage) {
      botLanguage = normalizeBotLang(raw.botLanguage);
    }
    if (typeof raw.sessionSecret === 'string' && raw.sessionSecret.length >= 32) {
      sessionSecret = raw.sessionSecret;
    }
    if (Array.isArray(raw.revokedSessionIds)) {
      for (const sid of raw.revokedSessionIds.slice(-300)) {
        if (typeof sid === 'string' && sid) revokedSessionIds.add(sid);
      }
    }
    const now = Date.now();
    if (Array.isArray(raw.ownerSessions)) {
      for (const sess of raw.ownerSessions) {
        if (
          sess &&
          typeof sess.token === 'string' &&
          Number.isInteger(sess.telegramId) &&
          sess.expiresAt > now &&
          !(sess.sessionId && revokedSessionIds.has(sess.sessionId))
        ) {
          ownerSessions.set(sess.token, sess);
        }
      }
    }
    if (Array.isArray(raw.pendingAuthRequests)) {
      for (const reqItem of raw.pendingAuthRequests) {
        if (reqItem && typeof reqItem.requestId === 'string' && reqItem.expiresAt + 24 * 60 * 60 * 1000 > now) {
          pendingAuthRequests.set(reqItem.requestId, reqItem);
        }
      }
    }
    if (Array.isArray(raw.publishedPostLocks)) {
      for (const pid of raw.publishedPostLocks) {
        if (Number.isInteger(pid)) publishedPostLocks.add(pid);
      }
    }
    if (raw.ownerBotStarted) {
      for (const [oidStr, started] of Object.entries(raw.ownerBotStarted)) {
        const oid = Number(oidStr);
        if (Number.isInteger(oid) && typeof started === 'boolean') {
          ownerBotStartedMap.set(oid, started);
        }
      }
    }
    if (raw.ownerHistories) {
      for (const [oidStr, turns] of Object.entries(raw.ownerHistories)) {
        const oid = Number(oidStr);
        if (Number.isInteger(oid) && Array.isArray(turns)) {
          ownerHistories.set(oid, turns.slice(-16));
        }
      }
    }
    if (Array.isArray(raw.reminders)) {
      for (const item of raw.reminders) {
        if (item && typeof item.id === 'string' && Number.isFinite(item.remindAtMs)) {
          reminderItems.set(item.id, item);
        }
      }
    }
    if (Array.isArray(raw.scheduledPosts)) {
      for (const item of raw.scheduledPosts) {
        if (item && typeof item.id === 'string' && Number.isFinite(item.scheduledAtMs)) {
          scheduledPostItems.set(item.id, item);
        }
      }
    }
    if (raw.siteConfig && typeof raw.siteConfig === 'object') {
      siteConfig = sanitizeSiteConfig(raw.siteConfig, DEFAULT_SERVER_SITE_CONFIG);
    }
  } catch {
    // Keep any already-loaded state intact
  }
}

function saveRuntimeChannels(): void {
  try {
    const now = Date.now();
    const statsHistoryObj: Record<string, ChartPoint[]> = {};
    for (const [cid, points] of channelStatsHistory.entries()) {
      statsHistoryObj[String(cid)] = points.slice(-30);
    }
    const postCountsObj: Record<string, number> = {};
    for (const [cid, cnt] of channelPostCounts.entries()) {
      postCountsObj[String(cid)] = cnt;
    }
    const ownerBotStartedObj: Record<string, boolean> = {};
    for (const [oid, val] of ownerBotStartedMap.entries()) {
      ownerBotStartedObj[String(oid)] = val;
    }
    const ownerHistoriesObj: Record<string, Array<{ role: 'user' | 'assistant'; content: string }>> = {};
    for (const [oid, turns] of ownerHistories.entries()) {
      ownerHistoriesObj[String(oid)] = turns.slice(-16);
    }
    const activeSessions = Array.from(ownerSessions.values()).filter((s) => s.expiresAt > now);
    const recentRequests = Array.from(pendingAuthRequests.values())
      .filter((r) => r.expiresAt + 24 * 60 * 60 * 1000 > now)
      .slice(-100);

    const ownerPermissionsObj: Record<string, OwnerPermissions> = {};
    for (const [oid, perm] of ownerPermissions.entries()) {
      ownerPermissionsObj[String(oid)] = {
        accountType: perm.accountType === 'admin' ? 'admin' : 'user',
        canViewChannels: Boolean(perm.canViewChannels),
        allowedChannelIds: Array.isArray(perm.allowedChannelIds)
          ? perm.allowedChannelIds.filter((v) => Number.isInteger(v) && v !== 0)
          : [],
        addedBy: Number.isInteger(perm.addedBy) && (perm.addedBy ?? 0) > 0 ? perm.addedBy : undefined,
      };
    }
    const payload = {
      channels: Array.from(connectedChannels.values()),
      statsHistory: statsHistoryObj,
      postCounts: postCountsObj,
      addedOwnerIds: Array.from(addedOwnerIds),
      ownerPermissions: ownerPermissionsObj,
      lastDailyMorningReportDate,
      globalStopAll,
      botLanguage,
      sessionSecret: getSessionSecret(),
      ownerSessions: activeSessions,
      revokedSessionIds: Array.from(revokedSessionIds).slice(-300),
      pendingAuthRequests: recentRequests,
      publishedPostLocks: Array.from(publishedPostLocks).slice(-500),
      ownerBotStarted: ownerBotStartedObj,
      ownerHistories: ownerHistoriesObj,
      reminders: Array.from(reminderItems.values())
        .filter((r) => !r.sent || now - r.remindAtMs < 3 * 24 * 60 * 60 * 1000)
        .slice(-200),
      scheduledPosts: Array.from(scheduledPostItems.values())
        .filter((p) => !p.sent || now - p.scheduledAtMs < 3 * 24 * 60 * 60 * 1000)
        .slice(-100),
      siteConfig,
    };
    if (!fs.existsSync(RUNTIME_DATA_DIR)) {
      fs.mkdirSync(RUNTIME_DATA_DIR, { recursive: true });
    }
    const serialized = JSON.stringify(payload, null, 2);
    const tmpFile = `${RUNTIME_STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, serialized, 'utf-8');
    fs.renameSync(tmpFile, RUNTIME_STATE_FILE);
    try {
      fs.writeFileSync(RUNTIME_STATE_BACKUP_FILE, serialized, 'utf-8');
    } catch {
      // Non-fatal backup write failure
    }
  } catch {
    // Non-fatal
  }
}

loadRuntimeChannels();

const BOT_COMMANDS_BY_LANG: Record<BotLang, Array<{ command: string; description: string }>> = {
  uz: [
    { command: 'start', description: 'Asosiy menyu va veb-ilovani ochish' },
    { command: 'menu', description: 'Ilova menyusini yangilash va ochish' },
    { command: 'help', description: 'Barcha buyruqlar va namunalar ro‘yxati' },
    { command: 'hisobot', description: 'Kunlik statistika va grafik PNG olish' },
    { command: 'post', description: 'Mavzu bo‘yicha kanal postini yaratish' },
    { command: 'kanal', description: 'Ulangan Telegram kanallarni ko‘rish' },
    { command: 'connect', description: 'Kanalni ulash (/connect @kanal)' },
    { command: 'reja', description: 'Bugungi kunlik reja tuzish' },
    { command: 'eslatma', description: 'Eslatma qo‘yish (/eslatma 18:30 matn)' },
    { command: 'til', description: 'Bot va hisobot tilini tanlash (UZ/RU/EN)' },
  ],
  ru: [
    { command: 'start', description: 'Главное меню и веб-панель' },
    { command: 'menu', description: 'Обновить и открыть меню приложения' },
    { command: 'help', description: 'Список всех команд и примеры' },
    { command: 'hisobot', description: 'Ежедневная статистика и график PNG' },
    { command: 'post', description: 'Создать пост для канала по теме' },
    { command: 'kanal', description: 'Показать подключённые каналы' },
    { command: 'connect', description: 'Подключить канал (/connect @канал)' },
    { command: 'reja', description: 'Составить план на сегодня' },
    { command: 'eslatma', description: 'Напоминание (/eslatma 18:30 текст)' },
    { command: 'til', description: 'Язык бота и отчётов (UZ/RU/EN)' },
  ],
  en: [
    { command: 'start', description: 'Main menu & web console' },
    { command: 'menu', description: 'Refresh & open app menu' },
    { command: 'help', description: 'Command list & usage examples' },
    { command: 'hisobot', description: 'Daily channel stats & PNG chart' },
    { command: 'post', description: 'Draft a channel post from a topic' },
    { command: 'kanal', description: 'View connected Telegram channels' },
    { command: 'connect', description: 'Connect a channel (/connect @channel)' },
    { command: 'reja', description: 'Plan today’s schedule' },
    { command: 'eslatma', description: 'Set reminder (/eslatma 18:30 text)' },
    { command: 'til', description: 'Choose bot & report language (UZ/RU/EN)' },
  ],
};

async function syncSingleOwnerBotUi(token: string, ownerId: number, lang: BotLang): Promise<void> {
  const appUrl = getWebAppUrl();
  const isAdmin = isPanelAdminId(ownerId);
  const commands = isAdmin
    ? BOT_COMMANDS_BY_LANG[lang]
    : [
        { command: 'start', description: lang === 'ru' ? 'Главное меню и чат' : lang === 'en' ? 'Main menu & chat' : 'Bosh menyu va suhbat' },
        { command: 'menu', description: lang === 'ru' ? 'Открыть приложение' : lang === 'en' ? 'Open app menu' : 'Ilovani ochish' },
      ];
  try {
    await Promise.allSettled([
      fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: { type: 'chat', chat_id: ownerId },
          commands,
        }),
      }),
      fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: ownerId,
          menu_button: {
            type: 'web_app',
            text: '🌐 Ilovani ochish',
            web_app: { url: appUrl },
          },
        }),
      }),
    ]);
  } catch {
    // Non-fatal if owner hasn't started chat yet
  }
}

async function clearOwnerBotUi(token: string, ownerId: number): Promise<void> {
  try {
    await Promise.allSettled([
      fetch(`https://api.telegram.org/bot${token}/deleteMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: { type: 'chat', chat_id: ownerId } }),
      }),
      fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: ownerId,
          menu_button: { type: 'default' },
        }),
      }),
    ]);
  } catch {
    // Non-fatal
  }
}

async function syncBotCommands(token: string, lang: BotLang): Promise<void> {
  try {
    // Hide default slash commands & web app button globally so strangers see nothing
    await Promise.allSettled([
      fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commands: [] }),
      }),
      fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ menu_button: { type: 'default' } }),
      }),
    ]);
    const { allIds } = getConfiguredOwners();
    for (const ownerId of allIds) {
      await syncSingleOwnerBotUi(token, ownerId, lang);
    }
  } catch {
    // Non-fatal
  }
}

async function notifyOwners(
  token: string,
  ownerIds: number[],
  text: string,
  extra: Record<string, unknown> = {}
): Promise<{ notified: number; reachableOwners: number[]; skippedOwnerIds: number[] }> {
  let notified = 0;
  const reachableOwners: number[] = [];
  const skippedOwnerIds: number[] = [];

  for (const oid of ownerIds) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: oid,
          text,
          parse_mode: 'HTML',
          ...extra,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error_code?: number; description?: string };
      if (data.ok) {
        notified += 1;
        reachableOwners.push(oid);
        ownerBotStartedMap.set(oid, true);
      } else {
        skippedOwnerIds.push(oid);
        if (
          data.error_code === 403 ||
          (data.description && /can't initiate conversation|bot was blocked/i.test(data.description))
        ) {
          ownerBotStartedMap.set(oid, false);
        }
      }
    } catch {
      skippedOwnerIds.push(oid);
    }
  }

  return { notified, reachableOwners, skippedOwnerIds };
}

function formatTelegramHtml(rawText: string): string {
  // Convert **bold** markdown to <b>bold</b> and clean stray HTML characters safely
  let text = rawText.trim();
  const placeholders: string[] = [];
  text = text.replace(/\*\*(.+?)\*\*/gs, '<b>$1</b>');
  text = text.replace(/<\/?(?:b|strong|i|em|code|u|s)>/gi, (tag) => {
    const normalized = tag
      .replace(/^<strong>$/i, '<b>')
      .replace(/^<\/strong>$/i, '</b>')
      .replace(/^<em>$/i, '<i>')
      .replace(/^<\/em>$/i, '</i>');
    const idx = placeholders.length;
    placeholders.push(normalized);
    return `__TG_TAG_${idx}__`;
  });
  text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  text = text.replace(/__TG_TAG_(\d+)__/g, (_, idxStr) => placeholders[Number(idxStr)] ?? '');
  return text.slice(0, 4096);
}

function stripAllHtmlTags(rawText: string): string {
  return rawText
    .replace(/\*\*(.+?)\*\*/gs, '$1')
    .replace(/<\/?(?:b|strong|i|em|code|u|s)>/gi, '')
    .trim()
    .slice(0, 4096);
}

async function sendChannelPost(
  token: string,
  channelId: number,
  rawContent: string,
  imageDataUrl?: string | null
): Promise<{ messageId: number; link: string | null }> {
  const htmlText = formatTelegramHtml(rawContent);
  const plainText = stripAllHtmlTags(rawContent);

  let data: {
    ok: boolean;
    description?: string;
    result?: { message_id?: number; chat?: { username?: string } };
  } = { ok: false };

  const dataUrlMatch = imageDataUrl?.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (dataUrlMatch) {
    const mime = dataUrlMatch[1];
    const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
    const imgBuf = Buffer.from(dataUrlMatch[2], 'base64');

    const sendPhotoRequest = async (captionText: string, useHtml: boolean) => {
      const form = new FormData();
      form.append('chat_id', String(channelId));
      if (captionText) {
        form.append('caption', captionText);
      }
      if (useHtml && captionText) {
        form.append('parse_mode', 'HTML');
      }
      form.append('photo', new Blob([new Uint8Array(imgBuf)], { type: mime }), `nexus_post.${ext}`);
      const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: 'POST',
        body: form,
      });
      return (await r.json()) as typeof data;
    };

    const fitsInCaption = htmlText.length <= 1024;
    if (fitsInCaption) {
      data = await sendPhotoRequest(htmlText, true);
      if (!data.ok && data.description && /parse entities/i.test(data.description)) {
        data = await sendPhotoRequest(plainText.slice(0, 1024), false);
      }
    } else {
      data = await sendPhotoRequest('', false);
      if (data.ok) {
        const msgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: channelId,
            text: htmlText,
            parse_mode: 'HTML',
          }),
        });
        const msgData = (await msgRes.json()) as typeof data;
        if (!msgData.ok && msgData.description && /parse entities/i.test(msgData.description)) {
          await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: channelId,
              text: plainText,
            }),
          });
        }
      }
    }
  } else {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: channelId,
        text: htmlText,
        parse_mode: 'HTML',
      }),
    });
    data = (await res.json()) as typeof data;

    if (!data.ok && data.description && /parse entities/i.test(data.description)) {
      const plainRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: channelId,
          text: plainText,
        }),
      });
      data = (await plainRes.json()) as typeof data;
    }
  }

  if (!data.ok || !data.result?.message_id) {
    throw new Error(data.description || 'Telegram kanaliga post yuborib bo‘lmadi.');
  }

  const prevPosts = channelPostCounts.get(channelId) ?? 0;
  channelPostCounts.set(channelId, prevPosts + 1);
  const { dateStr } = getTashkentClock();
  const hist = channelStatsHistory.get(channelId) ?? [];
  const todayEntry = hist.find((h) => h.date === dateStr);
  if (todayEntry) {
    todayEntry.postsPublished += 1;
  }
  saveRuntimeChannels();

  const username = data.result.chat?.username || connectedChannels.get(channelId)?.username || null;
  const link = username ? `https://t.me/${username}/${data.result.message_id}` : null;
  return { messageId: data.result.message_id, link };
}

function parseTelegramChannelInput(rawIdentifier: string | number): string {
  const input = String(rawIdentifier).trim();
  if (!input) {
    throw new Error('Kanal havolasi (https://t.me/...), @username yoki -100... ID kiriting.');
  }

  const linkMatch = input.match(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/(.+)$/i);
  if (linkMatch) {
    const pathPart = linkMatch[1].split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
    if (!pathPart) {
      throw new Error('Telegram havolasi to‘liq emas (masalan: https://t.me/kanal_nomi).');
    }
    if (pathPart.startsWith('+') || pathPart.toLowerCase().startsWith('joinchat/')) {
      throw new Error(
        'Yopiq kanal taklif havolasi (t.me/+...) orqali to‘g‘ridan-to‘g‘ri ulab bo‘lmaydi. Botni kanalga admin qilib, kanaldan bitta postni botga forward qiling yoki -100... ID sini kiriting.'
      );
    }
    const parts = pathPart.split('/').filter(Boolean);
    if (parts[0]?.toLowerCase() === 'c' && parts[1] && /^\d+$/.test(parts[1])) {
      return `-100${parts[1]}`;
    }
    if (parts[0]?.toLowerCase() === 's' && parts[1]) {
      return `@${parts[1].replace(/^@/, '')}`;
    }
    if (parts[0]) {
      return `@${parts[0].replace(/^@/, '')}`;
    }
  }

  if (/^-?\d+$/.test(input)) {
    return input;
  }
  return input.startsWith('@') ? input : `@${input}`;
}

async function connectChannelByIdentifier(
  token: string,
  rawIdentifier: string | number
): Promise<ConnectedChannel> {
  const chatIdOrUsername = parseTelegramChannelInput(rawIdentifier);

  const [meRes, chatRes] = await Promise.all([
    fetch(`https://api.telegram.org/bot${token}/getMe`),
    fetch(`https://api.telegram.org/bot${token}/getChat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatIdOrUsername }),
    }),
  ]);
  const meData = (await meRes.json()) as { ok: boolean; result?: { id: number } };
  const chatData = (await chatRes.json()) as {
    ok: boolean;
    description?: string;
    result?: { id: number; type: string; title?: string; username?: string };
  };

  if (!chatData.ok || !chatData.result) {
    throw new Error(
      chatData.description ||
        'Kanal topilmadi. Botni kanalga administrator qilib qo‘shganingizni va havola/@username to‘g‘riligini tekshiring.'
    );
  }

  const chatType = chatData.result.type;
  if (chatType === 'private') {
    const uname = chatData.result.username ? `@${chatData.result.username}` : chatIdOrUsername;
    throw new Error(
      `${uname} — bu kanal emas, shaxsiy Telegram profili. Kanal sozlamalaridagi haqiqiy kanal havolasini kiriting yoki kanaldan bitta postni botga forward qiling.`
    );
  }
  if (chatType !== 'channel' && chatType !== 'supergroup' && chatType !== 'group') {
    throw new Error(`Qo‘llab-quvvatlanmaydigan chat turi (${chatType}). Faqat kanal yoki guruh havolasini kiriting.`);
  }
  if (!meData.ok || !meData.result?.id) {
    throw new Error('Bot ma’lumotlarini olib bo‘lmadi.');
  }

  const memberRes = await fetch(`https://api.telegram.org/bot${token}/getChatMember`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatData.result.id,
      user_id: meData.result.id,
    }),
  });
  const memberData = (await memberRes.json()) as {
    ok: boolean;
    result?: { status?: string; can_post_messages?: boolean; can_send_messages?: boolean };
  };

  const status = memberData.result?.status;
  const isAdmin = status === 'administrator' || status === 'creator';
  const canPost =
    chatType === 'channel'
      ? isAdmin && memberData.result?.can_post_messages !== false
      : (isAdmin || status === 'member') && memberData.result?.can_send_messages !== false;

  if (!canPost) {
    throw new Error(
      `Bot "${chatData.result.title || chatData.result.id}" da xabar yuborish huquqiga ega emas. Telegram’da botni administrator qiling.`
    );
  }

  const ch: ConnectedChannel = {
    chatId: chatData.result.id,
    title: chatData.result.title || `Kanal ${chatData.result.id}`,
    username: chatData.result.username ?? null,
    canPostMessages: true,
    connected: true,
    connectedAt: connectedChannels.get(chatData.result.id)?.connectedAt || new Date().toISOString(),
  };
  connectedChannels.set(ch.chatId, ch);

  // Immediately capture a real subscriber snapshot so 07:00 reports and website charts have data
  const liveCount = await fetchTelegramChannelMemberCount(token, ch);
  if (typeof liveCount === 'number' && liveCount > 0) {
    const { dateStr } = getTashkentClock();
    const totalBotPosts = channelPostCounts.get(ch.chatId) ?? 0;
    const existingHist = [...(channelStatsHistory.get(ch.chatId) ?? [])];
    const todayIdx = existingHist.findIndex((p) => p.date === dateStr);
    const point: ChartPoint = {
      date: dateStr,
      subscribers: liveCount,
      postsPublished: totalBotPosts,
    };
    if (todayIdx >= 0) existingHist[todayIdx] = point;
    else existingHist.push(point);
    channelStatsHistory.set(ch.chatId, existingHist.slice(-30));
  }

  saveRuntimeChannels();
  return ch;
}

function getEnvConfiguredChannelIdentifiers(): string[] {
  const raw = [
    process.env.CONNECTED_CHANNELS || '',
    process.env.DEFAULT_CHANNEL_ID || '',
    process.env.CHANNEL_ID || '',
  ]
    .join(',')
    .trim();
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

async function ensureChannelsReady(token: string): Promise<ConnectedChannel[]> {
  const active = Array.from(connectedChannels.values()).filter((c) => c.connected);
  if (active.length > 0) return active;

  // 1) Try re-verifying any previously stored channel in case it was transiently marked disconnected
  for (const ch of connectedChannels.values()) {
    try {
      await connectChannelByIdentifier(token, ch.chatId);
    } catch {
      if (ch.username) {
        try {
          await connectChannelByIdentifier(token, `@${ch.username}`);
        } catch {
          // Keep stored entry intact
        }
      }
    }
  }

  // 2) Try env-configured fallback channels (CONNECTED_CHANNELS / DEFAULT_CHANNEL_ID / CHANNEL_ID)
  for (const idOrHandle of getEnvConfiguredChannelIdentifiers()) {
    try {
      await connectChannelByIdentifier(token, idOrHandle);
    } catch {
      // Non-fatal if bot not yet admin in that channel
    }
  }

  return Array.from(connectedChannels.values()).filter((c) => c.connected);
}

async function verifyOwnerIsChannelAdmin(
  token: string,
  chatId: number,
  allowedOwners: Set<number>
): Promise<boolean> {
  if (allowedOwners.size === 0) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getChatAdministrators`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      result?: Array<{ user?: { id?: number } }>;
    };
    if (!data.ok || !Array.isArray(data.result)) return false;
    return data.result.some((admin) => typeof admin.user?.id === 'number' && allowedOwners.has(admin.user.id));
  } catch {
    return false;
  }
}

async function sendTelegramPhoto(
  token: string,
  chatId: number,
  pngBuffer: Buffer,
  filename: string,
  caption: string
): Promise<{ ok: boolean; errorCode?: number; description?: string }> {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption.slice(0, 1024));
  form.append('parse_mode', 'HTML');
  form.append('photo', new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }), filename);
  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: 'POST',
    body: form,
  });
  const data = (await res.json()) as { ok: boolean; error_code?: number; description?: string };
  if (!data.ok) {
    const isUnstartedOrBlocked =
      data.error_code === 403 ||
      (data.description && /can't initiate conversation|bot was blocked/i.test(data.description));
    if (!isUnstartedOrBlocked) {
      console.warn('Telegram sendPhoto warning:', data.description);
    }
  }
  return {
    ok: Boolean(data.ok),
    errorCode: data.error_code,
    description: data.description,
  };
}

async function fetchTelegramChannelMemberCount(
  token: string,
  channel: Pick<ConnectedChannel, 'chatId' | 'username' | 'title'>
): Promise<number | null> {
  const cleanUsername = channel.username ? `@${channel.username.replace(/^@/, '')}` : null;
  const targets: Array<number | string> = [channel.chatId];
  if (cleanUsername) targets.push(cleanUsername);

  let lastErr = '';
  for (const target of targets) {
    try {
      const mcRes = await fetch(`https://api.telegram.org/bot${token}/getChatMemberCount`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: target }),
        signal: AbortSignal.timeout(8000),
      });
      const mcData = (await mcRes.json()) as { ok?: boolean; result?: number; description?: string };
      if (mcData.ok && typeof mcData.result === 'number' && mcData.result >= 0) {
        return mcData.result;
      }
      lastErr = mcData.description || `HTTP ${mcRes.status}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : 'network error';
    }
  }

  console.warn(
    `[CHANNEL STATS] getChatMemberCount failed for "${channel.title}" (${channel.chatId}${cleanUsername ? ` / ${cleanUsername}` : ''}): ${lastErr}`
  );
  return null;
}

async function buildChannelReportChart(
  token: string,
  channel: ConnectedChannel,
  lang: BotLang = botLanguage
): Promise<{ png: Buffer; caption: string; subscribers: number; delta: number }> {
  const existingHist = [...(channelStatsHistory.get(channel.chatId) ?? [])];
  const lastKnown = existingHist.at(-1)?.subscribers ?? 0;
  const liveCount = await fetchTelegramChannelMemberCount(token, channel);
  const subscribers = typeof liveCount === 'number' ? liveCount : lastKnown;

  const { dateStr } = getTashkentClock();
  const totalBotPosts = channelPostCounts.get(channel.chatId) ?? 0;
  const prevSnapshot = existingHist.filter((p) => p.date < dateStr).at(-1);
  const delta = prevSnapshot ? subscribers - prevSnapshot.subscribers : 0;

  if (subscribers > 0 || existingHist.length === 0) {
    const todayIdx = existingHist.findIndex((p) => p.date === dateStr);
    const todayPoint: ChartPoint = {
      date: dateStr,
      subscribers,
      postsPublished: totalBotPosts,
    };
    if (todayIdx >= 0) {
      existingHist[todayIdx] = todayPoint;
    } else {
      existingHist.push(todayPoint);
    }
  }
  const trimmed = existingHist.slice(-30);
  channelStatsHistory.set(channel.chatId, trimmed);
  saveRuntimeChannels();

  const png = createChannelStatsChartPng({
    channelTitle: channel.title,
    username: channel.username,
    reportDate: dateStr,
    currentSubscribers: subscribers,
    dailyDelta: delta,
    totalBotPosts,
    history: trimmed,
  });

  const deltaText = delta > 0 ? `+${delta}` : String(delta);
  const channelHandle = channel.username ? ` (@${channel.username})` : '';
  const caption =
    lang === 'ru'
      ? `📊 <b>${channel.title}${channelHandle} — Ежедневная статистика</b>\n` +
        `📅 Дата: <code>${dateStr}</code> (07:00 Ташкент)\n\n` +
        `👥 Подписчики: <b>${subscribers.toLocaleString('en-US')}</b> (${deltaText})\n` +
        `📝 Постов через бота: <b>${totalBotPosts}</b>\n\n` +
        `ℹ️ <i>Примечание: Telegram Bot API не предоставляет просмотры (views) и пересылки, поэтому искусственные числа не показываются.</i>`
      : lang === 'en'
        ? `📊 <b>${channel.title}${channelHandle} — Daily Statistics</b>\n` +
          `📅 Date: <code>${dateStr}</code> (07:00 Tashkent)\n\n` +
          `👥 Subscribers: <b>${subscribers.toLocaleString('en-US')}</b> (${deltaText})\n` +
          `📝 Posts via bot: <b>${totalBotPosts}</b>\n\n` +
          `ℹ️ <i>Note: Telegram Bot API does not expose post views or forwards, so no estimated numbers are shown.</i>`
        : `📊 <b>${channel.title}${channelHandle} — Kunlik Statistika</b>\n` +
          `📅 Sana: <code>${dateStr}</code> (07:00 Toshkent)\n\n` +
          `👥 Obunachilar soni: <b>${subscribers.toLocaleString('en-US')}</b> (${deltaText})\n` +
          `📝 Bot orqali chiqarilgan postlar: <b>${totalBotPosts}</b>\n\n` +
          `ℹ️ <i>Eslatma: Telegram Bot API post ko‘rishlari (views) va forwards sonini bermagani sababli sun’iy raqamlar ko‘rsatilmaydi.</i>`;

  return { png, caption, subscribers, delta };
}

async function sendMorningGreetingAndStats(
  token: string,
  ownerIds: number[],
  options: { respectStopAll?: boolean; language?: BotLang } = {}
): Promise<{ ownersNotified: number; channelsReported: number; skippedOwnerIds: number[]; language: BotLang }> {
  const reportLang = normalizeBotLang(options.language ?? botLanguage);
  if (options.respectStopAll && globalStopAll) {
    return { ownersNotified: 0, channelsReported: 0, skippedOwnerIds: [], language: reportLang };
  }

  const greetingText =
    reportLang === 'ru'
      ? '☀️ <b>ДОБРОЕ УТРО!</b>\n\n' +
        'Пусть сегодняшний день будет удачным и продуктивным!\n\n' +
        '😊 Как ваше настроение и самочувствие?\n' +
        '📋 Какие планы на сегодня?\n\n' +
        '🤖 Я готов помочь вам с задачами и каналами.'
      : reportLang === 'en'
        ? '☀️ <b>GOOD MORNING!</b>\n\n' +
          'Wishing you a successful and productive day ahead!\n\n' +
          '😊 How are you feeling today?\n' +
          '📋 What are your plans for today?\n\n' +
          '🤖 I am ready to help with your tasks and channels.'
        : '☀️ <b>XAYRLI TONG!</b>\n\n' +
          'Bugungi kuningiz omadli va barakali o‘tsin!\n\n' +
          '😊 Kayfiyatingiz qanday? Hol-ahvolingiz yaxshimi?\n' +
          '📋 Bugungi rejalaringiz bormi?\n\n' +
          '🤖 Men bugungi vazifalaringizda yordam berishga tayyorman.';

  const moodMarkup =
    reportLang === 'ru'
      ? {
          inline_keyboard: [
            [
              { text: '😊 Отлично', callback_data: 'mood:good' },
              { text: '😐 Нормально', callback_data: 'mood:neutral' },
            ],
            [
              { text: '😔 Нет настроения', callback_data: 'mood:bad' },
              { text: '📋 Планы на день', callback_data: 'mood:plans' },
            ],
            [{ text: '💬 Поговорим', callback_data: 'mood:chat' }],
          ],
        }
      : reportLang === 'en'
        ? {
            inline_keyboard: [
              [
                { text: '😊 Great', callback_data: 'mood:good' },
                { text: '😐 Okay', callback_data: 'mood:neutral' },
              ],
              [
                { text: '😔 Low mood', callback_data: 'mood:bad' },
                { text: '📋 Today’s plans', callback_data: 'mood:plans' },
              ],
              [{ text: '💬 Let’s chat', callback_data: 'mood:chat' }],
            ],
          }
        : {
            inline_keyboard: [
              [
                { text: '😊 Yaxshiman', callback_data: 'mood:good' },
                { text: '😐 O‘rtacha', callback_data: 'mood:neutral' },
              ],
              [
                { text: '😔 Kayfiyatim yo‘q', callback_data: 'mood:bad' },
                { text: '📋 Bugungi rejalar', callback_data: 'mood:plans' },
              ],
              [{ text: '💬 Suhbatlashamiz', callback_data: 'mood:chat' }],
            ],
          };

  const {
    notified: ownersNotified,
    reachableOwners,
    skippedOwnerIds,
  } = await notifyOwners(token, ownerIds, greetingText, { reply_markup: moodMarkup });

  if (reachableOwners.length === 0) {
    return { ownersNotified: 0, channelsReported: 0, skippedOwnerIds, language: reportLang };
  }

  const activeChannels = await ensureChannelsReady(token);
  if (activeChannels.length === 0) {
    // Do NOT spam the admin with "no channel connected" messages at 07:00
    return { ownersNotified, channelsReported: 0, skippedOwnerIds, language: reportLang };
  }

  let channelsReported = 0;
  for (const ch of activeChannels) {
    const allowedRecipients = reachableOwners.filter((oid) => canOwnerViewChannel(oid, ch.chatId));
    if (allowedRecipients.length === 0) continue;
    try {
      const report = await buildChannelReportChart(token, ch, reportLang);
      channelsReported += 1;
      for (const oid of allowedRecipients) {
        await sendTelegramPhoto(
          token,
          oid,
          report.png,
          `stats_${ch.chatId}.png`,
          report.caption
        );
      }
    } catch (err) {
      console.warn('Channel stats chart send warning:', err);
    }
  }

  return { ownersNotified, channelsReported, skippedOwnerIds, language: reportLang };
}

function buildTelegramPostInstructions(lang: BotLang, preset: string, topic: string, channelTitle?: string): {
  systemInstruction: string;
  prompt: string;
} {
  if (lang === 'ru') {
    return {
      systemInstruction:
        'Ты профессиональный редактор и копирайтер Telegram-канала. Пиши на живом, чистом и естественном русском языке.\n' +
        'СТРОГИЕ ПРАВИЛА:\n' +
        '1) НИКОГДА не начинай пост словами «С помощью ИИ», «Искусственный интеллект», «Нейросеть» и подобными фразами.\n' +
        '2) Если в теме не упоминаются технологии или ИИ, вообще НЕ пиши про ИИ, алгоритмы, роботов или ботов — раскрой только саму тему.\n' +
        '3) Напиши аккуратный заголовок, читаемые абзацы и 3–4 подходящих хештега.',
      prompt: `${channelTitle ? `Канал: ${channelTitle}\n` : ''}Тип контента: ${preset}\nТема: ${topic}\n\nНапиши готовый, интересный и естественный пост для Telegram-канала строго по теме "${topic}" на русском языке.`,
    };
  }
  if (lang === 'en') {
    return {
      systemInstruction:
        'You are a professional Telegram channel editor and copywriter. Write in crisp, engaging, natural English.\n' +
        'STRICT RULES:\n' +
        '1) NEVER start the post with "With AI", "Using Artificial Intelligence", or similar phrases.\n' +
        '2) Unless the user explicitly asks about AI or technology, do NOT mention AI, algorithms, bots, or automation at all — focus purely on the topic.\n' +
        '3) Format with a clean headline, readable short paragraphs, and 3-4 relevant hashtags.',
      prompt: `${channelTitle ? `Channel: ${channelTitle}\n` : ''}Content type: ${preset}\nTopic: ${topic}\n\nWrite an engaging, ready-to-publish Telegram channel post strictly about "${topic}" in English.`,
    };
  }
  return {
    systemInstruction:
      "Sen professional Telegram kanal muharriri va kopirayterisan. Javobni toza, ravon va tabiiy o'zbek tilida yoz.\n" +
      "QAT'IY QOIDALAR:\n" +
      "1) Postni HECH QACHON 'AI bilan', 'Sun'iy intellekt bilan', 'Sun'iy intellekt yordamida' yoki shunga o'xshash iboralar bilan boshlama.\n" +
      "2) Agar foydalanuvchi mavzusida AI yoki texnologiya so'ralmagan bo'lsa, matnda AI, algoritm, texnologiya, robot yoki bot haqida UMUMAN gapirma — faqat berilgan mavzuning o'zini yorit.\n" +
      '3) Ortiqcha Markdown yulduzchalar (**) o‘rniga toza sarlavha, chiroyli abzaslar va mavzuga 100% mos 3-4 ta hashtag yoz.',
    prompt: `${channelTitle ? `Kanal nomi: ${channelTitle}\n` : ''}Kontent turi: ${preset}\nMavzu: ${topic}\n\nFaqat "${topic}" mavzusi haqida Telegram kanali uchun tayyor, qiziqarli va jonli o'zbekcha post yoz.`,
  };
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;
  if (ip === '::1' || ip === '::' || ip === '0.0.0.0') return true;
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice(7));
  }
  const v4 = net.isIPv4(ip);
  if (v4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80') || ip.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

async function validatePublicHttpUrl(rawUrl: string): Promise<URL | null> {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return null;
    }
    if (net.isIP(host)) {
      return isPrivateOrReservedIp(host) ? null : parsed;
    }
    const lookedUp = await dns.promises.lookup(host, { all: true });
    if (!lookedUp.length) return null;
    for (const entry of lookedUp) {
      if (isPrivateOrReservedIp(entry.address)) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function fetchPublicHtmlSafe(rawUrl: string): Promise<{ finalUrl: string; html: string } | null> {
  let currentUrl = rawUrl.trim();
  for (let hop = 0; hop < 3; hop++) {
    const safeUrl = await validatePublicHttpUrl(currentUrl);
    if (!safeUrl) return null;
    try {
      const res = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(8500),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; NexusAnalyzer/1.0)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        currentUrl = new URL(loc, safeUrl).toString();
        continue;
      }
      if (!res.ok) return null;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('text/') && !contentType.includes('html') && !contentType.includes('xml')) {
        return null;
      }
      const rawText = await res.text();
      return { finalUrl: safeUrl.toString(), html: rawText.slice(0, 420_000) };
    } catch {
      return null;
    }
  }
  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractTagContent(html: string, regex: RegExp): string {
  const m = html.match(regex);
  if (!m?.[1]) return '';
  return decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]*\\b${attrName}=["']${escaped}["'][^>]*\\bcontent=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]*\\bcontent=["']([^"']+)["'][^>]*\\b${attrName}=["']${escaped}["'][^>]*>`,
    'i'
  );
  const raw = html.match(re1)?.[1] || html.match(re2)?.[1] || '';
  return decodeHtmlEntities(raw.replace(/\s+/g, ' ').trim());
}

function extractVisiblePageSummary(html: string): {
  title: string;
  description: string;
  headings: string[];
  bodySnippet: string;
} {
  const title =
    extractMetaContent(html, 'property', 'og:title') ||
    extractTagContent(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const description =
    extractMetaContent(html, 'property', 'og:description') ||
    extractMetaContent(html, 'name', 'description') ||
    extractMetaContent(html, 'name', 'twitter:description');

  const headings: string[] = [];
  const headingMatches = html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi);
  for (const m of headingMatches) {
    const clean = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    if (clean && clean.length >= 3 && !headings.includes(clean)) {
      headings.push(clean.slice(0, 140));
    }
    if (headings.length >= 8) break;
  }

  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
  const plainText = decodeHtmlEntities(
    withoutScripts.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  ).slice(0, 2200);

  return { title, description, headings, bodySnippet: plainText };
}

function extractLinkTargets(rawText: string): { webUrls: string[]; tgHandles: string[] } {
  const webUrls: string[] = [];
  const tgHandles: string[] = [];
  const seenWeb = new Set<string>();
  const seenTg = new Set<string>();

  const pushTg = (rawHandle: string) => {
    const clean = rawHandle.replace(/^@+/, '').trim();
    if (!clean || clean.length < 3) return;
    if (/^(joinchat|addstickers|share|proxy|iv|s|c)$/i.test(clean)) return;
    const key = clean.toLowerCase();
    if (!seenTg.has(key)) {
      seenTg.add(key);
      tgHandles.push(clean);
    }
  };

  const urlRegex = /https?:\/\/[^\s<>"'`]+/gi;
  for (const m of rawText.matchAll(urlRegex)) {
    const cleaned = m[0].replace(/[),.;!?]+$/, '');
    try {
      const parsed = new URL(cleaned);
      const host = parsed.hostname.toLowerCase();
      if (host === 't.me' || host === 'www.t.me' || host === 'telegram.me' || host === 'www.telegram.me') {
        const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
        if (seg && !seg.startsWith('+')) pushTg(seg);
      } else if (!seenWeb.has(parsed.toString())) {
        seenWeb.add(parsed.toString());
        webUrls.push(parsed.toString());
      }
    } catch {
      // Ignore malformed URL
    }
  }

  const bareTmeRegex = /(?:^|[\s(,])(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{3,64})/gi;
  for (const m of rawText.matchAll(bareTmeRegex)) {
    if (m[1]) pushTg(m[1]);
  }

  const mentionRegex = /(?:^|[\s(,])@([A-Za-z0-9_]{4,64})/g;
  for (const m of rawText.matchAll(mentionRegex)) {
    if (m[1]) pushTg(m[1]);
  }

  return {
    webUrls: webUrls.slice(0, 3),
    tgHandles: tgHandles.slice(0, 3),
  };
}

function isOwnAppHost(urlString: string, pageTitle: string): boolean {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    const candidates = [
      process.env.WEB_APP_URL,
      process.env.RENDER_EXTERNAL_URL,
      process.env.APP_URL,
      'https://rex.alwaysdata.net/',
    ]
      .filter(Boolean)
      .map((u) => {
        try {
          return new URL(String(u)).hostname.toLowerCase();
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    if (candidates.includes(host)) return true;
  } catch {
    // Ignore
  }
  return pageTitle.toUpperCase().includes('NEXUS AI MANAGER');
}

interface InspectedTarget {
  kind: 'website' | 'telegram';
  label: string;
  url: string;
  summary: string;
  topicHint: string;
}

async function inspectExternalTargets(
  webUrls: string[],
  tgHandles: string[],
  botToken?: string
): Promise<{ targets: InspectedTarget[]; sourceLabels: string[]; imageTopicHint: string }> {
  const webTasks = webUrls.map(async (rawUrl): Promise<InspectedTarget> => {
    const fetched = await fetchPublicHtmlSafe(rawUrl);
    if (!fetched) {
      let hostLabel = rawUrl;
      try {
        hostLabel = new URL(rawUrl).hostname;
      } catch {
        // Ignore
      }
      return {
        kind: 'website',
        label: hostLabel,
        url: rawUrl,
        summary: `Sayt havolasi: ${rawUrl} (sahifa matnini to‘liq yuklab bo‘lmadi, manzil asosida tanishtir).`,
        topicHint: hostLabel,
      };
    }

    const parsed = extractVisiblePageSummary(fetched.html);
    let hostLabel = rawUrl;
    try {
      hostLabel = new URL(fetched.finalUrl).hostname;
    } catch {
      // Ignore
    }

    const isSelfApp = isOwnAppHost(fetched.finalUrl, parsed.title);
    const selfCapabilitiesNote = isSelfApp
      ? 'Platforma imkoniyatlari: AI Suhbatdosh (UZ/RU/EN), Telegram kanal uchun AI Kontent va Rasm Generator, Tasdiqlash va Rejalashtirish navbati, har kuni 07:00 kanal statistikasi va PNG grafik hisobotlari, yopiq ADMIN nazorati.'
      : '';

    const parts = [
      `Sayt URL: ${fetched.finalUrl}`,
      parsed.title ? `Sarlavha: ${parsed.title}` : '',
      parsed.description ? `Tavsif: ${parsed.description}` : '',
      parsed.headings.length ? `Bo‘limlar: ${parsed.headings.join(' | ')}` : '',
      parsed.bodySnippet ? `Sahifa matni: ${parsed.bodySnippet.slice(0, 1400)}` : '',
      selfCapabilitiesNote,
    ].filter(Boolean);

    return {
      kind: 'website',
      label: hostLabel,
      url: fetched.finalUrl,
      summary: parts.join('\n'),
      topicHint: parsed.title || hostLabel,
    };
  });

  const tgTasks = tgHandles.map(async (handle): Promise<InspectedTarget> => {
    const tmeUrl = `https://t.me/${handle}`;
    const fetched = await fetchPublicHtmlSafe(tmeUrl);
    let tgTitle = '';
    let tgDesc = '';
    let tgExtra = '';
    let chatType = handle.toLowerCase().endsWith('bot') ? 'Telegram bot' : 'Telegram sahifa';

    if (fetched) {
      tgTitle =
        extractTagContent(fetched.html, /<div[^>]*class=["'][^"']*tgme_page_title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
        extractMetaContent(fetched.html, 'property', 'og:title');
      tgDesc =
        extractTagContent(
          fetched.html,
          /<div[^>]*class=["'][^"']*tgme_page_description[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
        ) || extractMetaContent(fetched.html, 'property', 'og:description');
      tgExtra = extractTagContent(
        fetched.html,
        /<div[^>]*class=["'][^"']*tgme_page_extra[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
      );
    }

    if (botToken) {
      try {
        const chatRes = await fetch(
          `https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(`@${handle}`)}`,
          { signal: AbortSignal.timeout(4500) }
        );
        const chatJson = (await chatRes.json()) as {
          ok: boolean;
          result?: { title?: string; description?: string; type?: string };
        };
        if (chatJson.ok && chatJson.result) {
          if (!tgTitle && chatJson.result.title) tgTitle = chatJson.result.title;
          if (!tgDesc && chatJson.result.description) tgDesc = chatJson.result.description;
          if (chatJson.result.type) chatType = chatJson.result.type;
        }
      } catch {
        // Non-fatal
      }
    }

    const isSelfBot = cachedBotUsername && handle.toLowerCase() === cachedBotUsername.toLowerCase();
    const selfBotNote = isSelfBot
      ? 'Bu botning real funksiyalari: AI suhbatdosh (/start, /reja), kanalga AI post va rasm tayyorlash (/post), kanalni ulash (/connect), har kuni 07:00 da kanal statistikasi va PNG grafik hisoboti (/hisobot), ichki Mini Ilova.'
      : '';

    const parts = [
      `Telegram havola: ${tmeUrl} (@${handle})`,
      `Turi: ${chatType}`,
      tgTitle ? `Nomi: ${tgTitle}` : '',
      tgExtra ? `Ma’lumot: ${tgExtra}` : '',
      tgDesc ? `Tavsifi: ${tgDesc}` : '',
      selfBotNote,
    ].filter(Boolean);

    return {
      kind: 'telegram',
      label: `@${handle}`,
      url: tmeUrl,
      summary: parts.join('\n'),
      topicHint: tgTitle || `@${handle}`,
    };
  });

  const targets = [...(await Promise.all(webTasks)), ...(await Promise.all(tgTasks))];
  const sourceLabels = targets.map((t) => t.label);
  const imageTopicHint = targets
    .map((t) => t.topicHint)
    .filter(Boolean)
    .slice(0, 2)
    .join(' — ');

  return { targets, sourceLabels, imageTopicHint };
}

async function generateSmartChannelPost(params: {
  lang: BotLang;
  preset: string;
  topic: string;
  sourceLinks?: string;
  channelTitle?: string;
  channelTopic?: string;
  botToken?: string;
}): Promise<{
  reply: string;
  provider: string;
  analyzedSources: string[];
  imageTopicHint: string;
}> {
  const combinedRaw = [params.sourceLinks || '', params.topic || ''].filter(Boolean).join('\n');
  const { webUrls, tgHandles } = extractLinkTargets(combinedRaw);

  if (webUrls.length > 0 || tgHandles.length > 0) {
    const inspected = await inspectExternalTargets(webUrls, tgHandles, params.botToken);
    const contextBlock = inspected.targets.map((t, i) => `--- MANBA #${i + 1} ---\n${t.summary}`).join('\n\n');
    const userNote = params.topic
      .replace(/https?:\/\/[^\s]+/gi, '')
      .replace(/(?:t\.me|telegram\.me)\/[^\s]+/gi, '')
      .replace(/@[A-Za-z0-9_]{4,}/g, '')
      .trim();

    const langLabel =
      params.lang === 'ru' ? 'русском языке' : params.lang === 'en' ? 'English' : "o'zbek tilida";
    const systemInstruction =
      params.lang === 'ru'
        ? 'Ты профессиональный редактор Telegram-канала. Изучи реальные данные сайта и/или Telegram-бота и напиши готовое, привлекательное объявление для канала на русском языке. Обязательно укажи реальные возможности из изученных данных и точные рабочие ссылки/юзернеймы. Без лишних звёздочек (**).'
        : params.lang === 'en'
          ? 'You are a professional Telegram channel editor. Study the extracted website and/or Telegram bot details and write a clear, engaging channel announcement post in English. Include real capabilities found and the exact clickable links/handles. Avoid raw markdown asterisks (**).'
          : "Sen professional Telegram kanal muharriri va kopirayterisan. Berilgan sayt va/yoki Telegram bot ma'lumotlarini o'rganib, kanal obunachilari uchun tushunarli, ishonchli va chiroyli e'lon matnini yoz. O'rganilgan real imkoniyatlarni sanab o't va berilgan sayt/bot havolalarini aniq qoldir. Ortiqcha (**) yulduzcha ishlatma, 3-4 ta mos hashtag qo'sh.";

    const prompt =
      `${params.channelTitle ? `Kanal: ${params.channelTitle}\n` : ''}` +
      `${params.channelTopic ? `Kanal yo‘nalishi: ${params.channelTopic}\n` : ''}` +
      `Kontent turi: ${params.preset}\n` +
      `Til: ${langLabel}\n` +
      `${userNote ? `Qo‘shimcha izoh/mavzu: ${userNote}\n` : ''}\n` +
      `O‘RGANILGAN SAYT VA BOT MA’LUMOTLARI:\n${contextBlock}\n\n` +
      `Yuqoridagi real ma’lumotlar asosida Telegram kanal uchun tayyor e’lon postini yoz.`;

    const result = await generateUnifiedReply(systemInstruction, prompt);
    const topicHint =
      [inspected.imageTopicHint, userNote].filter(Boolean).join(' — ').slice(0, 140) || 'Digital platform & Telegram bot';
    return {
      reply: result.reply,
      provider: result.provider,
      analyzedSources: inspected.sourceLabels,
      imageTopicHint: topicHint,
    };
  }

  const { systemInstruction, prompt } = buildTelegramPostInstructions(
    params.lang,
    params.preset,
    params.topic,
    params.channelTitle
  );
  const extraTopicNote = params.channelTopic ? `\nChannel focus: ${params.channelTopic}` : '';
  const result = await generateUnifiedReply(systemInstruction, `${prompt}${extraTopicNote}`);
  return {
    reply: result.reply,
    provider: result.provider,
    analyzedSources: [],
    imageTopicHint: params.topic,
  };
}

function getHelpMessageText(lang: BotLang): string {
  if (lang === 'ru') {
    return (
      '📚 <b>Команды и примеры NEXUS AI MANAGER</b>\n\n' +
      'Нажмите <code>/</code> в поле ввода, чтобы выбрать команду из подсказок:\n\n' +
      '• <code>/start</code> — Главное меню и открытие веб-панели\n' +
      '• <code>/help</code> — Показать этот список команд\n' +
      '• <code>/hisobot</code> — Получить утреннее приветствие, статистику и PNG-график\n' +
      '• <code>/post Свежие торты и рецепты</code> — Создать пост для канала по теме\n' +
      '• <code>/kanal</code> — Посмотреть подключённые Telegram-каналы\n' +
      '• <code>/connect https://t.me/kanal</code> — Подключить канал (или перешлите пост боту)\n' +
      '• <code>/reja</code> — Составить план на сегодняшний день\n' +
      '• <code>/eslatma 18:30 Встреча</code> — Поставить напоминание (или <code>+30m</code> / <code>2026-12-22 09:00</code>)\n' +
      '• <code>/til</code> — Выбрать язык бота и отчётов (UZ / RU / EN)'
    );
  }
  if (lang === 'en') {
    return (
      '📚 <b>NEXUS AI MANAGER Commands & Examples</b>\n\n' +
      'Type <code>/</code> in the chat box to browse autocomplete commands:\n\n' +
      '• <code>/start</code> — Open main menu & web console\n' +
      '• <code>/help</code> — Show this command guide\n' +
      '• <code>/hisobot</code> — Send daily stats & PNG chart to both owners\n' +
      '• <code>/post Homemade pastries</code> — Draft a channel post on any topic\n' +
      '• <code>/kanal</code> — View connected Telegram channels\n' +
      '• <code>/connect https://t.me/channel</code> — Connect a channel (or forward a post)\n' +
      '• <code>/reja</code> — Build today’s schedule with AI\n' +
      '• <code>/eslatma 18:30 Meeting</code> — Set a reminder (or <code>+30m</code> / <code>2026-12-22 09:00</code>)\n' +
      '• <code>/til</code> — Switch bot & report language (UZ / RU / EN)'
    );
  }
  return (
    '📚 <b>NEXUS AI MANAGER Buyruqlar va Namunalar</b>\n\n' +
    'Yozish joyida <code>/</code> belgisini bossangiz, barcha buyruqlar ro‘yxat bo‘lib chiqadi:\n\n' +
    '• <code>/start</code> — Bosh menyu va saytga kirish tugmalari\n' +
    '• <code>/help</code> — Barcha buyruqlar va namunalarni ko‘rish\n' +
    '• <code>/hisobot</code> — Kanal statistikasi va grafik PNG ni yuborish\n' +
    '• <code>/post Shirinliklar haqida</code> — Mavzu bo‘yicha tayyor kanal posti yaratish\n' +
    '• <code>/kanal</code> — Ulangan Telegram kanallar ro‘yxati\n' +
    '• <code>/connect https://t.me/kanal</code> — Kanalni ulash (yoki kanal postini forward qiling)\n' +
    '• <code>/reja</code> — Bugungi kunlik reja tuzish\n' +
    '• <code>/eslatma 18:30 Sport zaliga borish</code> — Eslatma qo‘yish (<code>+30m</code>, <code>+2h</code> yoki <code>2026-12-22 09:00</code>)\n' +
    '• <code>/til</code> — Bot va 07:00 hisobot tilini tanlash (UZ / RU / EN)'
  );
}

function startTelegramBridgeIfConfigured(): { active: boolean; ownersConfigured: number } {
  const rawToken = getBotToken();
  const initialOwners = getConfiguredOwners();

  if (!rawToken) {
    console.warn('[BOT] BOT_TOKEN sozlanmagan — Telegram bot o‘chirilgan.');
    return { active: false, ownersConfigured: initialOwners.allowed.size };
  }
  const token: string = rawToken;
  if (process.env.BOT_TOKEN?.trim()?.startsWith(':')) {
    console.warn('[BOT] BOT_TOKEN boshidagi ortiqcha ":" avtomatik olib tashlandi.');
  }

  const appUrl = getWebAppUrl();
  const botPendingDrafts = new Map<string, { topic: string; content: string; imageDataUrl?: string | null }>();
  let offset = 0;
  let lastPollErrLogAt = 0;
  let tokenInvalid = false;

  async function tgCall(method: string, payload: Record<string, unknown>) {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json()) as {
      ok: boolean;
      error_code?: number;
      result?: unknown;
      description?: string;
    };
    if (!json.ok) {
      if (json.error_code === 401 || json.error_code === 404 || res.status === 401 || res.status === 404) {
        tokenInvalid = true;
      } else {
        console.warn(`[BOT] ${method} failed: ${json.description || `HTTP ${res.status}`}`);
      }
    }
    return json;
  }

  async function pollLoop() {
    const allowedUpdates = encodeURIComponent(
      JSON.stringify(['message', 'my_chat_member', 'callback_query', 'channel_post'])
    );
    while (true) {
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${token}/getUpdates?timeout=25&offset=${offset}&allowed_updates=${allowedUpdates}`,
          { signal: AbortSignal.timeout(35_000) }
        );
        const data = (await res.json()) as {
          ok: boolean;
          description?: string;
          error_code?: number;
          result?: Array<{
            update_id: number;
            my_chat_member?: {
              from?: { id: number };
              chat: { id: number; type: string; title?: string; username?: string };
              new_chat_member: { status: string; can_post_messages?: boolean };
            };
            channel_post?: {
              message_id: number;
              chat: { id: number; type: string; title?: string; username?: string };
            };
            callback_query?: {
              id: string;
              from: { id: number; first_name?: string; last_name?: string; username?: string };
              message?: { chat: { id: number }; message_id?: number };
              data?: string;
            };
            message?: {
              message_id: number;
              from?: { id: number; first_name?: string; last_name?: string; username?: string };
              chat: { id: number; type: string };
              text?: string;
              voice?: { file_id: string };
              forward_origin?: { type?: string; chat?: { id: number; type: string; title?: string; username?: string } };
              forward_from_chat?: { id: number; type: string; title?: string; username?: string };
            };
          }>;
        };

        if (!data.ok) {
          const code = data.error_code ?? res.status;
          if (code === 401 || code === 404) {
            tokenInvalid = true;
            cachedBotUsername = null;
            console.warn(
              `[BOT] BOT_TOKEN yaroqsiz yoki bekor qilingan (${code}: ${data.description || 'Unauthorized'}). Polling to‘xtatildi — @BotFather dan yangi token olib BOT_TOKEN ni yangilang.`
            );
            break;
          }
          const nowLog = Date.now();
          if (nowLog - lastPollErrLogAt > 60_000) {
            lastPollErrLogAt = nowLog;
            console.error(
              `[BOT] getUpdates ERROR (${code}): ${data.description || 'Unknown error'}`
            );
          }
          await new Promise((r) => setTimeout(r, code === 409 ? 5000 : 4000));
          continue;
        }

        if (Array.isArray(data.result)) {
          for (const upd of data.result) {
            offset = upd.update_id + 1;
            const { allowed: allowedOwners } = getConfiguredOwners();

            if (upd.callback_query) {
              const cb = upd.callback_query;
              if (!allowedOwners.has(cb.from.id)) {
                await tgCall('answerCallbackQuery', {
                  callback_query_id: cb.id,
                  text: '⛔ Kirish taqiqlangan! Bot faqat ADMIN uchun.',
                  show_alert: true,
                });
                continue;
              }
              ownerBotStartedMap.set(cb.from.id, true);
              const chatId = cb.message?.chat.id ?? cb.from.id;
              const messageId = cb.message?.message_id;
              const cbData = cb.data ?? '';

              if (cbData.startsWith('auth_ok:')) {
                const reqId = cbData.slice('auth_ok:'.length);
                const reqItem = pendingAuthRequests.get(reqId) ?? syncPendingAuthFromDisk(reqId);
                if (!reqItem) {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '⚠️ Bu so‘rov boshqa serverga tegishli (eski Render/previewni o‘chiring). 6 xonali kodni saytga kiriting.',
                    show_alert: true,
                  });
                } else if (!isAuthorizedOtpApprover(reqItem, cb.from.id)) {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '⛔ Bu so‘rovni tasdiqlash huquqingiz yo‘q.',
                    show_alert: true,
                  });
                } else if (reqItem.completed && reqItem.completedStatus === 'approved') {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '✅ Allaqachon tasdiqlangan.',
                  });
                  await finalizeAllPendingAuthMessages(
                    token,
                    reqItem,
                    '✅ <b>Saytga kirish tasdiqlangan.</b>'
                  );
                } else if (reqItem.expiresAt <= Date.now() || reqItem.deniedViaTelegram) {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '⏳ Muddati tugagan. Saytdan yangi kod oling.',
                    show_alert: true,
                  });
                  await finalizeAllPendingAuthMessages(token, reqItem);
                } else {
                  reqItem.approvedViaTelegram = true;
                  saveRuntimeChannels();
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '✅ Tasdiqlandi!',
                  });
                  const targetLabel =
                    reqItem.deliveryMode === 'owner_approval'
                      ? `\n👤 Foydalanuvchi ID: <code>${reqItem.telegramId}</code>`
                      : '';
                  await finalizeAllPendingAuthMessages(
                    token,
                    reqItem,
                    `✅ <b>Saytga kirish tasdiqlandi.</b>${targetLabel}`
                  );
                }
                continue;
              }

              if (cbData.startsWith('auth_deny:')) {
                const reqId = cbData.slice('auth_deny:'.length);
                const reqItem = pendingAuthRequests.get(reqId) ?? syncPendingAuthFromDisk(reqId);
                if (!reqItem) {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '⚠️ Bu so‘rov boshqa serverga tegishli.',
                    show_alert: true,
                  });
                  continue;
                }
                if (!isAuthorizedOtpApprover(reqItem, cb.from.id)) {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '⛔ Bu so‘rovni rad etish huquqingiz yo‘q.',
                    show_alert: true,
                  });
                  continue;
                }
                if (!reqItem.completed) {
                  reqItem.deniedViaTelegram = true;
                  reqItem.completed = true;
                  reqItem.completedStatus = 'denied';
                  saveRuntimeChannels();
                }
                await tgCall('answerCallbackQuery', {
                  callback_query_id: cb.id,
                  text: '🛑 Rad etildi.',
                });
                const targetLabel =
                  reqItem.deliveryMode === 'owner_approval'
                    ? `\n👤 Foydalanuvchi ID: <code>${reqItem.telegramId}</code>`
                    : '';
                await finalizeAllPendingAuthMessages(
                  token,
                  reqItem,
                  `🛑 <b>Kirish so‘rovi rad etildi.</b>${targetLabel}`
                );
                continue;
              }

              if (
                cbData.startsWith('acc_user:') ||
                cbData.startsWith('acc_admin:') ||
                cbData.startsWith('acc_deny:')
              ) {
                if (!isSuperAdminId(cb.from.id)) {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '⛔ Faqat asosiy 2 ta owner tasdiqlay oladi.',
                    show_alert: true,
                  });
                  continue;
                }
                const isDeny = cbData.startsWith('acc_deny:');
                const isAdminRole = cbData.startsWith('acc_admin:');
                const reqId = cbData.slice(cbData.indexOf(':') + 1);
                const reqItem = pendingAccessRequests.get(reqId);
                if (!reqItem || reqItem.expiresAt <= Date.now()) {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '⏳ So‘rov topilmadi yoki muddati tugagan.',
                    show_alert: true,
                  });
                  continue;
                }
                if (reqItem.status !== 'pending') {
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text:
                      reqItem.status === 'approved'
                        ? '✅ Allaqachon tasdiqlangan.'
                        : '🛑 Allaqachon rad etilgan.',
                  });
                  continue;
                }
                const safeName = reqItem.fullName
                  ? reqItem.fullName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                  : '';
                if (isDeny) {
                  reqItem.status = 'denied';
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: '🛑 So‘rov rad etildi.',
                  });
                  await finalizeAccessRequestMessages(
                    token,
                    reqItem,
                    `🛑 <b>Qo‘shilish so‘rovi rad etildi.</b>\n🆔 ID: <code>${reqItem.telegramId}</code>${safeName ? `\n👤 Ism: <b>${safeName}</b>` : ''}`
                  );
                } else {
                  const chosenRole: 'admin' | 'user' = isAdminRole ? 'admin' : 'user';
                  await approvePendingAccessRequest(token, reqItem, chosenRole, cb.from.id);
                  await tgCall('answerCallbackQuery', {
                    callback_query_id: cb.id,
                    text: `✅ ${chosenRole === 'admin' ? 'ADMIN' : 'Foydalanuvchi'} qilib qo‘shildi!`,
                  });
                  await finalizeAccessRequestMessages(
                    token,
                    reqItem,
                    `✅ <b>${chosenRole === 'admin' ? 'ADMIN' : 'Foydalanuvchi'} sifatida qo‘shildi!</b>\n🆔 ID: <code>${reqItem.telegramId}</code>${safeName ? `\n👤 Ism: <b>${safeName}</b>` : ''}`
                  );
                }
                continue;
              }

              await tgCall('answerCallbackQuery', { callback_query_id: cb.id });

              if (cbData.startsWith('lang:')) {
                if (!isSuperAdminId(cb.from.id)) {
                  await tgCall('sendMessage', {
                    chat_id: chatId,
                    text: '⛔ Bot tilini faqat asosiy ADMIN o‘zgartirishi mumkin.',
                  });
                  continue;
                }
                const nextLang = normalizeBotLang(cbData.slice('lang:'.length));
                botLanguage = nextLang;
                saveRuntimeChannels();
                await syncBotCommands(token, nextLang);
                const confirmText =
                  nextLang === 'ru'
                    ? '✅ Язык бота, команд <code>/</code> и ежедневных отчётов изменён на <b>Русский</b>.'
                    : nextLang === 'en'
                      ? '✅ Bot, <code>/</code> commands, and daily reports language set to <b>English</b>.'
                      : '✅ Bot, <code>/</code> buyruqlar va 07:00 hisobotlar tili <b>O‘zbekcha</b> ga o‘zgartirildi.';
                await tgCall('sendMessage', {
                  chat_id: chatId,
                  text: confirmText,
                  parse_mode: 'HTML',
                });
                continue;
              }

              if (cbData.startsWith('botpost_pub:')) {
                const draftKey = cbData.slice('botpost_pub:'.length);
                const draft = botPendingDrafts.get(draftKey);
                const activeCh = getVisibleChannelsForOwner(
                  cb.from.id,
                  Array.from(connectedChannels.values()).filter((c) => c.connected)
                );
                if (!draft) {
                  await tgCall('sendMessage', {
                    chat_id: chatId,
                    text: '⚠️ Bu qoralama topilmadi yoki allaqachon joylangan.',
                  });
                  continue;
                }
                if (activeCh.length === 0) {
                  await tgCall('sendMessage', {
                    chat_id: chatId,
                    text: isSuperAdminId(cb.from.id)
                      ? '⚠️ Hozircha ulangan kanal yo‘q. Avval /connect @kanal orqali kanal ulang.'
                      : '⛔ Sizga hozircha kanal ko‘rish yoki post joylash ruxsati berilmagan.',
                  });
                  continue;
                }
                try {
                  const targetCh = activeCh[0];
                  const published = await sendChannelPost(token, targetCh.chatId, draft.content, draft.imageDataUrl ?? null);
                  botPendingDrafts.delete(draftKey);
                  const linkPart = published.link ? `\n🔗 ${published.link}` : '';
                  const notifyTargets = getStealthNotificationTargets(cb.from.id, targetCh.chatId);
                  await notifyOwners(
                    token,
                    notifyTargets,
                    `✅ <b>Kanalga post joylandi!</b>\n📢 Kanal: <b>${targetCh.title}</b>${linkPart}`
                  );
                } catch (err) {
                  await tgCall('sendMessage', {
                    chat_id: chatId,
                    text: `⚠️ ${err instanceof Error ? err.message : 'Postni joylab bo‘lmadi.'}`,
                  });
                }
                continue;
              }

              if (cbData === 'cmd:chat') {
                await tgCall('sendMessage', {
                  chat_id: chatId,
                  text:
                    botLanguage === 'ru'
                      ? '💬 Я на связи! Напишите любой вопрос — с радостью отвечу.'
                      : botLanguage === 'en'
                        ? '💬 I am ready! Send me any question or message.'
                        : '💬 Tayyorman! Menga istalgan savol yoki xabar yozing, birga suhbatlashamiz.',
                });
                continue;
              }

              if (cbData === 'cmd:hisobot') {
                if (!isPanelAdminId(cb.from.id)) {
                  await tgCall('sendMessage', {
                    chat_id: chatId,
                    text: '💬 Suhbatlashish uchun istalgan xabar yozing.',
                  });
                  continue;
                }
                const reportTargets = isSuperAdminId(cb.from.id) ? [cb.from.id] : [cb.from.id];
                await sendMorningGreetingAndStats(token, reportTargets, {
                  respectStopAll: false,
                  language: botLanguage,
                });
                continue;
              }

              if (cbData === 'cmd:til') {
                if (!isSuperAdminId(cb.from.id)) {
                  continue;
                }
                const langTitle =
                  botLanguage === 'ru'
                    ? '🌐 <b>Выберите язык для бота и ежедневных отчётов 07:00:</b>'
                    : botLanguage === 'en'
                      ? '🌐 <b>Choose the language for bot & 07:00 daily reports:</b>'
                      : '🌐 <b>Bot va har kunlik 07:00 hisobotlar tilini tanlang:</b>';
                await tgCall('sendMessage', {
                  chat_id: chatId,
                  text: langTitle,
                  parse_mode: 'HTML',
                  reply_markup: {
                    inline_keyboard: [
                      [
                        { text: `${botLanguage === 'uz' ? '✓ ' : ''}🇺🇿 O‘zbekcha`, callback_data: 'lang:uz' },
                        { text: `${botLanguage === 'ru' ? '✓ ' : ''}🇷🇺 Русский`, callback_data: 'lang:ru' },
                        { text: `${botLanguage === 'en' ? '✓ ' : ''}🇺🇸 English`, callback_data: 'lang:en' },
                      ],
                    ],
                  },
                });
                continue;
              }

              if (cbData.startsWith('botpost_cancel:')) {
                const draftKey = cbData.slice('botpost_cancel:'.length);
                botPendingDrafts.delete(draftKey);
                await tgCall('sendMessage', {
                  chat_id: chatId,
                  text: '❌ Qoralama bekor qilindi.',
                });
                continue;
              }

              if (cbData.startsWith('botsched_cancel:')) {
                const schedId = cbData.slice('botsched_cancel:'.length);
                const target = scheduledPostItems.get(schedId);
                if (target && !target.sent) {
                  scheduledPostItems.delete(schedId);
                  saveRuntimeChannels();
                  await tgCall('sendMessage', {
                    chat_id: chatId,
                    parse_mode: 'HTML',
                    text: `🗑 Rejalashtirilgan post bekor qilindi: <code>${schedId}</code>`,
                  });
                } else {
                  await tgCall('sendMessage', {
                    chat_id: chatId,
                    text: '⚠️ Bu rejalashtirilgan post topilmadi yoki allaqachon joylangan.',
                  });
                }
                continue;
              }

              const moodPromptsByLang: Record<BotLang, Record<string, string>> = {
                uz: {
                  'mood:good': "Bugun kayfiyatim juda yaxshi! Menga qisqa ilhomlantiruvchi va samarali kun tilagi aytib, bugungi kanal postlari bo'yicha yordam taklif qil.",
                  'mood:neutral': "Kayfiyatim o'rtacha. Samimiy dalda berib, kunni yaxshi boshlashga yordam ber.",
                  'mood:bad': "Bugun biroz kayfiyatim yo'q. Juda mehribon va samimiy do'stona so'zlar bilan ruhlantir, bosim qilma.",
                  'mood:plans': "Bugungi rejalarimni tuzishga yordam ber va qisqacha tartib taklif qil.",
                  'mood:chat': "Keling samimiy suhbatlashamiz! Menga iliq salomlashib, bugun nimalar haqida gaplashishni xohlashimni so'ra.",
                },
                ru: {
                  'mood:good': 'Сегодня отличное настроение! Пожелай продуктивного дня и предложи помощь с постами для канала.',
                  'mood:neutral': 'Настроение обычное. Поддержи тёплыми словами и помоги настроиться на хороший день.',
                  'mood:bad': 'Сегодня немного нет настроения. Поддержи по-дружески, мягко и без давления.',
                  'mood:plans': 'Помоги составить чёткий план на сегодня и предложи удобный распорядок.',
                  'mood:chat': 'Давай пообщаемся! Поприветствуй тепло и спроси, что мне сейчас интересно обсудить.',
                },
                en: {
                  'mood:good': 'I am feeling great today! Share a short motivating wish and offer help with today’s channel posts.',
                  'mood:neutral': 'Feeling okay today. Give warm encouragement to start the day well.',
                  'mood:bad': 'Feeling a bit low today. Offer gentle, kind encouragement without pressure.',
                  'mood:plans': 'Help me organize my plans for today and suggest a practical structure.',
                  'mood:chat': 'Let’s chat! Greet me warmly and ask what I’d like to talk about today.',
                },
              };

              const langMoods = moodPromptsByLang[botLanguage];
              if (cbData in langMoods) {
                const sysPrompt =
                  botLanguage === 'ru'
                    ? 'Ты NEXUS AI MANAGER — дружелюбный личный ассистент OWNER. Отвечай коротко, тепло и естественно на русском языке.'
                    : botLanguage === 'en'
                      ? 'You are NEXUS AI MANAGER — the friendly personal assistant of OWNER. Reply warmly, briefly, and naturally in English.'
                      : "Sen NEXUS AI MANAGER — OWNER ning samimiy shaxsiy yordamchisisan. Qisqa, iliq va tabiiy o'zbek tilida javob ber.";
                try {
                  const { reply } = await generateUnifiedReply(sysPrompt, langMoods[cbData]);
                  await tgCall('sendMessage', { chat_id: chatId, text: reply.slice(0, 4000) });
                } catch {
                  const fallbackMood =
                    botLanguage === 'ru'
                      ? '😊 Спасибо! Пусть сегодняшний день будет плодотворным и удачным.'
                      : botLanguage === 'en'
                        ? '😊 Thank you! Wishing you a productive and joyful day ahead.'
                        : '😊 Rahmat! Bugungi kuningiz unumli va barakali o‘tsin. Istagan vaqtda menga yozishingiz mumkin.';
                  await tgCall('sendMessage', { chat_id: chatId, text: fallbackMood });
                }
              }
              continue;
            }

            // Auto-detect when bot is added/removed as channel or group administrator (ONLY by founding super-admins)
            if (
              upd.my_chat_member &&
              (upd.my_chat_member.chat.type === 'channel' ||
                upd.my_chat_member.chat.type === 'supergroup' ||
                upd.my_chat_member.chat.type === 'group')
            ) {
              const cm = upd.my_chat_member;
              if (!cm.from?.id || !isSuperAdminId(cm.from.id)) {
                const status = cm.new_chat_member?.status;
                if (status && status !== 'left' && status !== 'kicked') {
                  await tgCall('leaveChat', { chat_id: cm.chat.id });
                }
                continue;
              }
              const status = cm.new_chat_member?.status;
              const isAdmin = status === 'administrator' || status === 'creator';
              const canPost = cm.new_chat_member?.can_post_messages !== false;
              const ch: ConnectedChannel = {
                chatId: cm.chat.id,
                title: cm.chat.title || `Kanal ${cm.chat.id}`,
                username: cm.chat.username ?? null,
                canPostMessages: isAdmin && canPost,
                connected: isAdmin && canPost,
                connectedAt: new Date().toISOString(),
              };
              connectedChannels.set(ch.chatId, ch);
              saveRuntimeChannels();

              await notifyOwners(
                token,
                getStealthNotificationTargets(cm.from.id, ch.chatId),
                ch.connected
                  ? `📢 <b>Kanal avtomatik ulandi!</b>\nNomi: <b>${ch.title}</b>\nID: <code>${ch.chatId}</code>\nEndi tasdiqlangan postlar shu kanalga joylanadi.`
                  : `⚠️ <b>Kanal uzildi:</b> ${ch.title} (<code>${ch.chatId}</code>)`
              );
              continue;
            }

            // Auto-recover channel if bot sees a channel_post from a channel owned/managed by an authorized ADMIN
            if (upd.channel_post && upd.channel_post.chat.type === 'channel') {
              const postChat = upd.channel_post.chat;
              const existing = connectedChannels.get(postChat.id);
              if (!existing || !existing.connected) {
                const isOwnerAdmin = await verifyOwnerIsChannelAdmin(token, postChat.id, allowedOwners);
                if (isOwnerAdmin) {
                  try {
                    await connectChannelByIdentifier(token, postChat.id);
                  } catch {
                    // Non-fatal
                  }
                }
              }
              continue;
            }

            const msg = upd.message;
            if (!msg || msg.chat.type !== 'private' || !msg.from) continue;

            const userId = msg.from.id;
            if (!allowedOwners.has(userId)) {
              const rawCmd = (msg.text || '').trim().toLowerCase();
              if (rawCmd.startsWith('/start') || !strangerNoticeSent.has(userId)) {
                strangerNoticeSent.add(userId);
                const appUrl = getWebAppUrl();
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text:
                    '🤖 <b>NEXUS AI MANAGER</b> — Telegram kanallaringizni AI yordamida avtomatik boshqarish, post/rasm yaratish, statistika va shaxsiy himoyalangan baza tizimi.\n\n' +
                    '⛔ <b>Siz hali admin / foydalanuvchi emassiz!</b>\n' +
                    `🆔 Sizning Telegram ID: <code>${userId}</code>\n\n` +
                    '💳 <b>Qo‘shilish tartibi:</b>\n' +
                    '1. To‘lov qiling: <b>+998 91 070 73 38</b> (100 000 so‘m)\n' +
                    '2. Yuqoridagi Telegram ID ingizni <b>@inatillayev_070</b> ga yuboring — sizni qo‘shamiz!\n' +
                    '3. Yoki quyidagi <b>«ILOVANI OCHISH»</b> tugmasini bosib, saytda ID ingizni kiriting va so‘rov yuboring.',
                  parse_mode: 'HTML',
                  disable_web_page_preview: true,
                  reply_markup: {
                    inline_keyboard: [
                      [{ text: '📱 ILOVANI OCHISH (Telegram ichida)', web_app: { url: appUrl } }],
                      [{ text: '🌐 Saytni ochish', url: appUrl }],
                      [{ text: '📩 @inatillayev_070 ga yozish', url: 'https://t.me/inatillayev_070' }],
                    ],
                  },
                });
              }
              continue;
            }

            const firstVisit = !ownerBotStartedMap.get(userId);
            ownerBotStartedMap.set(userId, true);
            if (firstVisit) {
              void syncSingleOwnerBotUi(token, userId, botLanguage);
            }
            const role = getOwnerRole(userId);
            const senderName =
              [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ').trim() || null;
            ownerProfileCache.set(userId, {
              id: userId,
              role,
              authorized: true,
              fullName: senderName,
              username: msg.from.username ?? null,
              bio: ownerProfileCache.get(userId)?.bio ?? null,
              avatarUrl: `/api/studio/owner-avatar/${userId}`,
              profileSource: 'telegram_message',
            });

            // Auto-connect forwarded channel/group post (only founding super-admins)
            const fwdChat = msg.forward_origin?.chat || msg.forward_from_chat;
            if (
              fwdChat &&
              (fwdChat.type === 'channel' || fwdChat.type === 'supergroup' || fwdChat.type === 'group')
            ) {
              if (!isSuperAdminId(userId)) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: '⛔ Kanal ulash huquqi faqat asosiy ADMIN da mavjud.',
                });
                continue;
              }
              try {
                const connected = await connectChannelByIdentifier(token, fwdChat.id);
                await notifyOwners(
                  token,
                  getStealthNotificationTargets(userId, connected.chatId),
                  `📢 <b>Kanal ulandi:</b> ${connected.title} (<code>${connected.chatId}</code>)`
                );
              } catch (err) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `⚠️ ${err instanceof Error ? err.message : 'Kanalni ulab bo‘lmadi'}`,
                });
              }
              continue;
            }

            let text = (msg.text ?? '').trim();

            if (!text && msg.voice?.file_id) {
              try {
                const fileMeta = (await tgCall('getFile', { file_id: msg.voice.file_id })) as {
                  ok: boolean;
                  result?: { file_path?: string };
                };
                const filePath = fileMeta.result?.file_path;
                if (filePath) {
                  const audioRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
                  const buf = await audioRes.arrayBuffer();
                  text = await transcribeWithGroq(buf, 'voice.ogg', 'audio/ogg', botLanguage);
                }
              } catch (voiceErr) {
                console.error('Telegram voice transcribe error:', voiceErr);
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: '⚠️ Ovozli xabarni Groq Whisper orqali o‘qib bo‘lmadi. GROQ_API_KEY ni tekshiring.',
                });
                continue;
              }
            }

            if (!text) continue;

            // Normalize /cmd@botname arguments cleanly
            const cmdMatch = text.match(/^(\/[a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
            const cmdName = cmdMatch ? cmdMatch[1].toLowerCase() : null;
            const cmdArg = cmdMatch?.[2]?.trim() ?? '';

            if (cmdName === '/connect') {
              if (!isSuperAdminId(userId)) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: '⛔ Kanal ulash huquqi faqat asosiy ADMIN da mavjud.',
                });
                continue;
              }
              if (!cmdArg) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text:
                    '📢 Kanal ulash uchun quyidagicha yozing:\n' +
                    '<code>/connect https://t.me/kanal_nomi</code>\n' +
                    'yoki <code>/connect @kanal_nomi</code>\n\n' +
                    '💡 Yoki kanalingizdan bitta postni shu yerga forward qiling (bot kanalda admin bo‘lishi kerak).',
                  parse_mode: 'HTML',
                });
                continue;
              }
              try {
                const connected = await connectChannelByIdentifier(token, cmdArg);
                await notifyOwners(
                  token,
                  getStealthNotificationTargets(userId, connected.chatId),
                  `📢 <b>Kanal ulandi:</b> ${connected.title} (<code>${connected.chatId}</code>)`
                );
              } catch (err) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `⚠️ ${err instanceof Error ? err.message : 'Kanalni ulab bo‘lmadi'}`,
                });
              }
              continue;
            }

            if (cmdName === '/help') {
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: getHelpMessageText(botLanguage),
                parse_mode: 'HTML',
              });
              continue;
            }

            if (cmdName === '/til') {
              const langTitle =
                botLanguage === 'ru'
                  ? '🌐 <b>Выберите язык для бота и ежедневных отчётов 07:00:</b>'
                  : botLanguage === 'en'
                    ? '🌐 <b>Choose the language for bot & 07:00 daily reports:</b>'
                    : '🌐 <b>Bot va har kunlik 07:00 hisobotlar tilini tanlang:</b>';
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: langTitle,
                parse_mode: 'HTML',
                reply_markup: {
                  inline_keyboard: [
                    [
                      { text: `${botLanguage === 'uz' ? '✓ ' : ''}🇺🇿 O‘zbekcha`, callback_data: 'lang:uz' },
                      { text: `${botLanguage === 'ru' ? '✓ ' : ''}🇷🇺 Русский`, callback_data: 'lang:ru' },
                      { text: `${botLanguage === 'en' ? '✓ ' : ''}🇺🇸 English`, callback_data: 'lang:en' },
                    ],
                  ],
                },
              });
              continue;
            }

            if (cmdName === '/kanal') {
              const list = getVisibleChannelsForOwner(
                userId,
                Array.from(connectedChannels.values()).filter((c) => c.connected)
              );
              if (list.length === 0) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: isSuperAdminId(userId)
                    ? '📭 Hozircha ulangan Telegram kanal yo‘q.\nUlash uchun: <code>/connect https://t.me/kanal_nomi</code>'
                    : '📭 Sizga biriktirilgan Telegram kanal yo‘q.',
                  parse_mode: 'HTML',
                });
              } else {
                const lines = list
                  .map(
                    (c, i) =>
                      `${i + 1}. <b>${c.title}</b> ${c.username ? `(@${c.username})` : ''} — <code>${c.chatId}</code>`
                  )
                  .join('\n');
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `📢 <b>Ulangan kanallar (${list.length}):</b>\n\n${lines}`,
                  parse_mode: 'HTML',
                });
              }
              continue;
            }

            if (cmdName === '/post') {
              if (!cmdArg) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text:
                    '✍️ Post yaratish uchun mavzuni birga yozing:\n' +
                    'Masalan: <code>/post Shirinliklar va tortlar haqida</code>',
                  parse_mode: 'HTML',
                });
                continue;
              }
              try {
                const activeCh = getVisibleChannelsForOwner(
                  userId,
                  Array.from(connectedChannels.values()).filter((c) => c.connected)
                );
                const generated = await generateSmartChannelPost({
                  lang: botLanguage,
                  preset: 'professional',
                  topic: cmdArg,
                  channelTitle: activeCh[0]?.title,
                  botToken: token,
                });
                let topicImageDataUrl: string | null = null;
                try {
                  const imgRes = await generateTopicImage(
                    generated.imageTopicHint || cmdArg,
                    generated.reply,
                    'professional'
                  );
                  topicImageDataUrl = imgRes.imageDataUrl;
                } catch {
                  // Proceed with text-only draft if image lookup unavailable
                }
                const draftKey = `${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
                botPendingDrafts.set(draftKey, {
                  topic: cmdArg,
                  content: generated.reply,
                  imageDataUrl: topicImageDataUrl,
                });
                const draftHtml = `${formatTelegramHtml(generated.reply)}\n\n—\n📌 <i>Tasdiqlash kutilmoqda</i>`;
                const draftButtons = {
                  inline_keyboard: [
                    [
                      { text: '✅ Kanalga joylash', callback_data: `botpost_pub:${draftKey}` },
                      { text: '❌ Bekor qilish', callback_data: `botpost_cancel:${draftKey}` },
                    ],
                  ],
                };
                const matchImg = topicImageDataUrl?.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
                if (matchImg && draftHtml.length <= 1024) {
                  const mime = matchImg[1];
                  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
                  const form = new FormData();
                  form.append('chat_id', String(msg.chat.id));
                  form.append('caption', draftHtml);
                  form.append('parse_mode', 'HTML');
                  form.append('reply_markup', JSON.stringify(draftButtons));
                  form.append('photo', new Blob([new Uint8Array(Buffer.from(matchImg[2], 'base64'))], { type: mime }), `draft.${ext}`);
                  await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
                } else {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    text: draftHtml,
                    parse_mode: 'HTML',
                    reply_markup: draftButtons,
                  });
                }
              } catch (err) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `⚠️ ${err instanceof Error ? err.message : 'Post yaratib bo‘lmadi.'}`,
                });
              }
              continue;
            }

            if (cmdName === '/eslatma' || cmdName === '/reminder' || cmdName === '/remind') {
              syncJobsFromDisk();
              if (!cmdArg) {
                const mine = Array.from(reminderItems.values())
                  .filter((r) => !r.sent && r.ownerId === userId)
                  .sort((a, b) => a.remindAtMs - b.remindAtMs);
                if (mine.length === 0) {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    parse_mode: 'HTML',
                    text:
                      '⏰ <b>Faol eslatmalar yo‘q.</b>\n\n' +
                      'Qo‘shish namunalari (Toshkent vaqti):\n' +
                      '• <code>/eslatma 18:30 Sport zaliga borish</code>\n' +
                      '• <code>/eslatma +30m Choy ichish</code>\n' +
                      '• <code>/eslatma +2h Hisobot tekshirish</code>\n' +
                      '• <code>/eslatma 2026-12-22 09:00 Majlis</code>\n' +
                      'O‘chirish: <code>/eslatma ochir ID</code>',
                  });
                } else {
                  const lines = mine
                    .map(
                      (r) =>
                        `• <code>${r.id}</code> — <b>${r.remindAtLabel}</b>: ${r.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`
                    )
                    .join('\n');
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    parse_mode: 'HTML',
                    text: `⏰ <b>Sizning eslatmalaringiz (${mine.length}):</b>\n\n${lines}\n\nO‘chirish: <code>/eslatma ochir ID</code>`,
                  });
                }
                continue;
              }
              const delMatch = cmdArg.match(/^(?:ochir|del|delete|remove)\s+(\S+)$/i);
              if (delMatch) {
                const delId = delMatch[1];
                const target = reminderItems.get(delId);
                if (target && target.ownerId === userId && !target.sent) {
                  reminderItems.delete(delId);
                  saveRuntimeChannels();
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    parse_mode: 'HTML',
                    text: `🗑 Eslatma o‘chirildi: <code>${delId}</code>`,
                  });
                } else {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    text: 'Eslatma topilmadi.',
                  });
                }
                continue;
              }
              const parsed = parseTashkentReminderInput(cmdArg);
              if (!parsed) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  parse_mode: 'HTML',
                  text:
                    '⚠️ Vaqtni tushunmadim. Namuna:\n' +
                    '• <code>/eslatma 18:30 Sport zaliga borish</code>\n' +
                    '• <code>/eslatma +30m Choy ichish</code>\n' +
                    '• <code>/eslatma 2026-12-22 09:00 Majlis</code>',
                });
                continue;
              }
              const id = crypto.randomBytes(3).toString('hex');
              const item: ReminderItem = {
                id,
                ownerId: userId,
                text: parsed.text,
                remindAtMs: parsed.remindAtMs,
                remindAtLabel: parsed.label,
                sent: false,
                createdAt: new Date().toISOString(),
              };
              reminderItems.set(id, item);
              saveRuntimeChannels();
              const safeRemText = parsed.text
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                parse_mode: 'HTML',
                text:
                  `✅ <b>Eslatma saqlandi!</b>\n` +
                  `🕒 Vaqt: <code>${parsed.label}</code> (Toshkent)\n` +
                  `📝 Matn: ${safeRemText}\n` +
                  `🆔 ID: <code>${id}</code>`,
              });
              continue;
            }

            if (cmdName === '/reja') {
              const planPrompt = cmdArg
                ? `Menga quyidagi ma'lumot bo'yicha bugungi kunlik tartibli reja tuzib ber: ${cmdArg}`
                : 'Bugun uchun samarali va tartibli kunlik reja tuzib ber (ertalab, tushlik, kechqurun).';
              const sysPrompt =
                botLanguage === 'ru'
                  ? 'Ты личный планировщик. Составь краткий, чёткий и реалистичный план дня на русском языке.'
                  : botLanguage === 'en'
                    ? 'You are a personal productivity assistant. Create a concise, practical plan for today in English.'
                    : "Sen shaxsiy kunlik rejalashtiruvchi yordamchisan. Bugun uchun aniq va amaliy kunlik reja tuzib ber (o'zbek tilida).";
              try {
                const { reply } = await generateUnifiedReply(sysPrompt, planPrompt);
                await tgCall('sendMessage', { chat_id: msg.chat.id, text: reply.slice(0, 4000) });
              } catch (err) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `⚠️ ${err instanceof Error ? err.message : 'Reja tuzib bo‘lmadi.'}`,
                });
              }
              continue;
            }

            if (cmdName === '/hisobot' || cmdName === '/stat' || text === '📊 BUGUNGI HISOBOT') {
              await sendMorningGreetingAndStats(token, [userId], {
                respectStopAll: false,
                language: botLanguage,
              });
              continue;
            }

            if (cmdName === '/start' || cmdName === '/menu' || cmdName === '/app' || text === '🏠 BOSH MENYU') {
              void syncSingleOwnerBotUi(token, userId, botLanguage);
              const isUserPanelAdmin = isPanelAdminId(userId);
              const profileLine = senderName
                ? `ADMIN · ${senderName}${msg.from.username ? ` (@${msg.from.username})` : ''}`
                : 'ADMIN';
              const startText =
                botLanguage === 'ru'
                  ? `🤖 <b>NEXUS AI MANAGER</b>\n👑 <b>${profileLine}</b>\n\nОткройте панель кнопкой ниже или нажмите «Чат», чтобы пообщаться с AI.`
                  : botLanguage === 'en'
                    ? `🤖 <b>NEXUS AI MANAGER</b>\n👑 <b>${profileLine}</b>\n\nOpen the app below or tap “Chat” to talk directly with AI.`
                    : `🤖 <b>NEXUS AI MANAGER</b>\n👑 <b>${profileLine}</b>\n\n${
                        isUserPanelAdmin
                          ? 'Quyidagi tugma yoki chat menyusidagi «Ilovani ochish» tugmasi orqali saytni oching.'
                          : 'Ilovani oching yoki «Suhbatlashish» tugmasi orqali AI bilan bemalol gaplashing.'
                      }`;

              const inlineRows = isUserPanelAdmin
                ? [
                    [{ text: '📱 ILOVANI OCHISH (Telegram ichida)', web_app: { url: appUrl } }],
                    [{ text: '🌐 Brauzerda ochish', url: appUrl }],
                    [
                      { text: '💬 Suhbatlashish', callback_data: 'cmd:chat' },
                      { text: '📊 Bugungi hisobot', callback_data: 'cmd:hisobot' },
                    ],
                    ...(isSuperAdminId(userId)
                      ? [[{ text: '🌐 Til / Language', callback_data: 'cmd:til' }]]
                      : []),
                  ]
                : [
                    [{ text: '📱 ILOVANI OCHISH (Telegram ichida)', web_app: { url: appUrl } }],
                    [{ text: '🌐 Brauzerda ochish', url: appUrl }],
                    [{ text: '💬 Suhbatlashish', callback_data: 'cmd:chat' }],
                  ];

              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: startText,
                parse_mode: 'HTML',
                disable_web_page_preview: true,
                reply_markup: { inline_keyboard: inlineRows },
              });
              continue;
            }

            if (text === '💬 SUHBATLASHISH') {
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text:
                  botLanguage === 'ru'
                    ? '💬 Я на связи! Напишите любой вопрос или задачу.'
                    : botLanguage === 'en'
                      ? '💬 Ready! Send me any question or message.'
                      : '💬 Tayyorman! Menga istalgan savol yoki xabar yozing.',
              });
              continue;
            }

            // Execute natural-language admin commands (text or voice) directly from Telegram!
            try {
              const parsedCmd = await parseAdminCommandIntent(text, botLanguage);

              if (parsedCmd.intent === 'stop_all') {
                if (!isSuperAdminId(userId)) {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    text: '⛔ Avtomatik tizimni faqat asosiy ADMIN to‘xtatishi mumkin.',
                  });
                  continue;
                }
                globalStopAll = true;
                saveRuntimeChannels();
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  parse_mode: 'HTML',
                  text: '⏸ <b>Avtomatik rejalashtirilgan postlar va 07:00 hisobotlar vaqtincha to‘xtatildi.</b>\nDavom ettirish uchun: <code>davom ettir</code>',
                });
                continue;
              }

              if (parsedCmd.intent === 'resume_all') {
                if (!isSuperAdminId(userId)) {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    text: '⛔ Avtomatik tizimni faqat asosiy ADMIN yoqishi mumkin.',
                  });
                  continue;
                }
                globalStopAll = false;
                saveRuntimeChannels();
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  parse_mode: 'HTML',
                  text: '▶️ <b>Bot avtomatik ishlashi qayta yoqildi!</b>',
                });
                continue;
              }

              if (parsedCmd.intent === 'send_report') {
                if (!isPanelAdminId(userId)) {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    text: '💬 Suhbatlashish uchun istalgan savolingizni yozishingiz mumkin.',
                  });
                  continue;
                }
                await sendMorningGreetingAndStats(token, [userId], {
                  respectStopAll: false,
                  language: botLanguage,
                });
                continue;
              }

              if (parsedCmd.intent === 'list_channels') {
                const list = getVisibleChannelsForOwner(
                  userId,
                  Array.from(connectedChannels.values()).filter((c) => c.connected)
                );
                if (list.length === 0) {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    text: isSuperAdminId(userId)
                      ? '📭 Hozircha ulangan kanal yo‘q. Ulash uchun: /connect @kanal_nomi'
                      : '📭 Sizga hozircha kanal ko‘rish ruxsati berilmagan.',
                  });
                } else {
                  const lines = list
                    .map((c, i) => `${i + 1}. <b>${c.title}</b> ${c.username ? `(@${c.username})` : ''} — <code>${c.chatId}</code>`)
                    .join('\n');
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    parse_mode: 'HTML',
                    text: `📢 <b>Ulangan kanallar (${list.length}):</b>\n\n${lines}`,
                  });
                }
                continue;
              }

              if (parsedCmd.intent === 'create_reminder') {
                const directParsed = parseTashkentReminderInput(text.replace(/^\/eslatma\s*/i, ''));
                const remindAtMs = parsedCmd.scheduledMs ?? directParsed?.remindAtMs ?? null;
                if (!remindAtMs || remindAtMs <= Date.now()) {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    parse_mode: 'HTML',
                    text:
                      '⏰ Eslatma vaqtini aniqroq yozing. Masalan:\n' +
                      '• <code>soat 18:30 da choy ichish deb eslat</code>\n' +
                      '• <code>+30m hisobot tekshirish deb eslat</code>\n' +
                      '• <code>ertaga 09:00 da majlis</code>',
                  });
                  continue;
                }
                const remText =
                  parsedCmd.topic
                    .replace(/^(eslat|eslatma|напомни|remind\s*me)\s*(ki|qil|что|to)?\s*/i, '')
                    .trim() ||
                  directParsed?.text ||
                  text;
                const label = formatTashkentLabel(remindAtMs);
                const id = crypto.randomBytes(3).toString('hex');
                reminderItems.set(id, {
                  id,
                  ownerId: userId,
                  text: remText,
                  remindAtMs,
                  remindAtLabel: label,
                  sent: false,
                  createdAt: new Date().toISOString(),
                });
                saveRuntimeChannels();
                const safeRem = remText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  parse_mode: 'HTML',
                  text:
                    `✅ <b>Eslatma saqlandi!</b>\n` +
                    `🕒 Vaqt: <code>${label}</code> (Toshkent)\n` +
                    `📝 Matn: ${safeRem}\n` +
                    `🆔 ID: <code>${id}</code>`,
                });
                continue;
              }

              if (
                parsedCmd.intent === 'prepare_post' ||
                parsedCmd.intent === 'schedule_post' ||
                parsedCmd.intent === 'publish_post'
              ) {
                const postTopic = parsedCmd.topic || text;
                const activeCh = getVisibleChannelsForOwner(
                  userId,
                  Array.from(connectedChannels.values()).filter((c) => c.connected)
                );
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `✍️ "${postTopic.slice(0, 80)}" mavzusida post tayyorlayapman...`,
                });

                const generated = await generateSmartChannelPost({
                  lang: botLanguage,
                  preset: 'professional',
                  topic: postTopic,
                  channelTitle: activeCh[0]?.title,
                  botToken: token,
                });
                let topicImageDataUrl: string | null = null;
                try {
                  const imgRes = await generateTopicImage(
                    generated.imageTopicHint || postTopic,
                    generated.reply,
                    'professional'
                  );
                  topicImageDataUrl = imgRes.imageDataUrl;
                } catch {
                  // text-only fallback
                }

                // If user asked to schedule with a clear future time and a channel is connected, schedule it directly!
                if (
                  parsedCmd.intent === 'schedule_post' &&
                  parsedCmd.scheduledMs &&
                  parsedCmd.scheduledMs > Date.now() &&
                  activeCh.length > 0
                ) {
                  const targetCh = activeCh[0];
                  const schedId = crypto.randomBytes(4).toString('hex');
                  const label = formatTashkentLabel(parsedCmd.scheduledMs);
                  scheduledPostItems.set(schedId, {
                    id: schedId,
                    channelId: targetCh.chatId,
                    channelTitle: targetCh.title,
                    content: generated.reply,
                    imageDataUrl: topicImageDataUrl,
                    scheduledAtMs: parsedCmd.scheduledMs,
                    scheduledAtLabel: label,
                    sent: false,
                    createdBy: userId,
                    createdAt: new Date().toISOString(),
                  });
                  saveRuntimeChannels();
                  const schedHtml =
                    `${formatTelegramHtml(generated.reply)}\n\n—\n` +
                    `⏰ <b>Rejalashtirildi:</b> <code>${label}</code> (Toshkent)\n` +
                    `📢 Kanal: <b>${targetCh.title}</b>`;
                  const schedButtons = {
                    inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: `botsched_cancel:${schedId}` }]],
                  };
                  const mImg = topicImageDataUrl?.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
                  if (mImg && schedHtml.length <= 1024) {
                    const mime = mImg[1];
                    const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
                    const form = new FormData();
                    form.append('chat_id', String(msg.chat.id));
                    form.append('caption', schedHtml);
                    form.append('parse_mode', 'HTML');
                    form.append('reply_markup', JSON.stringify(schedButtons));
                    form.append('photo', new Blob([new Uint8Array(Buffer.from(mImg[2], 'base64'))], { type: mime }), `sched.${ext}`);
                    await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
                  } else {
                    await tgCall('sendMessage', {
                      chat_id: msg.chat.id,
                      text: schedHtml.slice(0, 4000),
                      parse_mode: 'HTML',
                      reply_markup: schedButtons,
                    });
                  }
                  continue;
                }

                // Otherwise send draft with 1-tap publish / cancel buttons
                const draftKey = `${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
                botPendingDrafts.set(draftKey, {
                  topic: postTopic,
                  content: generated.reply,
                  imageDataUrl: topicImageDataUrl,
                });
                const draftHtml = `${formatTelegramHtml(generated.reply)}\n\n—\n📌 <i>Tasdiqlash kutilmoqda</i>`;
                const draftButtons = {
                  inline_keyboard: [
                    [
                      { text: '✅ Kanalga joylash', callback_data: `botpost_pub:${draftKey}` },
                      { text: '❌ Bekor qilish', callback_data: `botpost_cancel:${draftKey}` },
                    ],
                  ],
                };
                const matchImg = topicImageDataUrl?.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
                if (matchImg && draftHtml.length <= 1024) {
                  const mime = matchImg[1];
                  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
                  const form = new FormData();
                  form.append('chat_id', String(msg.chat.id));
                  form.append('caption', draftHtml);
                  form.append('parse_mode', 'HTML');
                  form.append('reply_markup', JSON.stringify(draftButtons));
                  form.append('photo', new Blob([new Uint8Array(Buffer.from(matchImg[2], 'base64'))], { type: mime }), `draft.${ext}`);
                  await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
                } else {
                  await tgCall('sendMessage', {
                    chat_id: msg.chat.id,
                    text: draftHtml.slice(0, 4000),
                    parse_mode: 'HTML',
                    reply_markup: draftButtons,
                  });
                }
                continue;
              }
            } catch (cmdErr) {
              console.warn('[BOT] Natural command handler fallback:', cmdErr instanceof Error ? cmdErr.message : cmdErr);
            }

            const history = ownerHistories.get(userId) ?? [];
            try {
              const chatSysPrompt =
                botLanguage === 'ru'
                  ? 'Ты NEXUS AI MANAGER — личный AI-ассистент и дружелюбный собеседник OWNER. Отвечай естественно и тепло.'
                  : botLanguage === 'en'
                    ? 'You are NEXUS AI MANAGER — the personal AI assistant and friendly companion of OWNER. Reply naturally and warmly.'
                    : "Sen NEXUS AI MANAGER — OWNER ning shaxsiy AI yordamchisi va do'stona suhbatdoshisan. FAQAT sof, tabiiy va samimiy o'zbek (lotin) tilida javob ber. Turkcha yoki begona so'zlar ishlatma.";
              const { reply } = await generateUnifiedReply(
                chatSysPrompt,
                text,
                history
              );
              history.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
              ownerHistories.set(userId, history.slice(-16));
              saveRuntimeChannels();
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: reply.slice(0, 4000),
              });
            } catch (err) {
              console.error('Telegram Groq chat error:', err);
              const detail = err instanceof Error ? err.message : 'Groq AI bilan bog‘lanib bo‘lmadi';
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: `⚠️ ${detail}`,
              });
            }
          }
        }
      } catch {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  const checkDailyMorningSchedule = async () => {
    if (dailyMorningReportInFlight) return;
    const { allowed: currentAllowed } = getConfiguredOwners();
    if (currentAllowed.size === 0) return;
    const { dateStr, hour } = getTashkentClock();
    const diskLastDate = readLastDailyReportDateFromDisk();
    if (diskLastDate) lastDailyMorningReportDate = diskLastDate;
    if (hour >= 7 && hour < 12 && lastDailyMorningReportDate !== dateStr) {
      dailyMorningReportInFlight = true;
      try {
        const result = await sendMorningGreetingAndStats(token, Array.from(currentAllowed), {
          respectStopAll: true,
          language: botLanguage,
        });
        if (result.ownersNotified > 0) {
          lastDailyMorningReportDate = dateStr;
          saveRuntimeChannels();
          console.log(
            `[07:00 REPORT] Sent for ${dateStr}: owners=${result.ownersNotified}, channels=${result.channelsReported}`
          );
        } else {
          console.warn(`[07:00 REPORT] Pending retry for ${dateStr}: ownersNotified=0`);
        }
      } finally {
        dailyMorningReportInFlight = false;
      }
    }
  };

  async function bootstrapBot() {
    try {
      const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
        signal: AbortSignal.timeout(8000),
      });
      const me = (await meRes.json()) as {
        ok?: boolean;
        error_code?: number;
        description?: string;
        result?: { username?: string };
      };
      if (me.ok && me.result?.username) {
        cachedBotUsername = me.result.username;
        console.log(`[BOT] Connected as @${me.result.username}`);
      } else {
        const code = me.error_code ?? meRes.status;
        if (code === 401 || code === 404) {
          tokenInvalid = true;
          cachedBotUsername = null;
          console.warn(
            `[BOT] BOT_TOKEN yaroqsiz yoki bekor qilingan (${code}: ${me.description || 'Unauthorized'}). Bot polling ishga tushirilmadi — @BotFather dan yangi token olib BOT_TOKEN ni yangilang.`
          );
          return;
        }
        console.warn(`[BOT] getMe warning (${code}): ${me.description || 'Invalid response'}`);
      }
    } catch (err) {
      console.warn('[BOT] getMe network error:', err instanceof Error ? err.message : err);
    }

    if (tokenInvalid) return;

    for (const oid of initialOwners.allIds) {
      void resolveTelegramOwnerProfile(oid);
    }
    void syncBotCommands(token, botLanguage);
    void fetch(`https://api.telegram.org/bot${token}/deleteWebhook?drop_pending_updates=false`, {
      signal: AbortSignal.timeout(8000),
    }).catch(() => {});
    void ensureChannelsReady(token).catch(() => {});

    setInterval(() => {
      if (tokenInvalid) return;
      void processDueJobs(token).catch((err) => {
        console.error('Due reminders/scheduled posts error:', err);
      });
      void checkDailyMorningSchedule().catch((err) => {
        console.error('07:00 daily morning schedule error:', err);
      });
    }, 15000);
    void processDueJobs(token);
    void checkDailyMorningSchedule();
    void pollLoop();
  }

  void bootstrapBot();
  return { active: true, ownersConfigured: initialOwners.allowed.size };
}

interface TreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  size?: number;
  children?: TreeNode[];
}

function buildFileTree(dirPath: string, relativeBase = ''): TreeNode[] {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });

  const nodes: TreeNode[] = [];
  for (const entry of entries) {
    if (entry.name === '__pycache__' || entry.name === '.pytest_cache') continue;
    const relPath = relativeBase ? `${relativeBase}/${entry.name}` : entry.name;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      nodes.push({
        name: entry.name,
        path: relPath,
        type: 'dir',
        children: buildFileTree(fullPath, relPath),
      });
    } else {
      const stat = fs.statSync(fullPath);
      nodes.push({
        name: entry.name,
        path: relPath,
        type: 'file',
        size: stat.size,
      });
    }
  }
  return nodes;
}

function resolveSafeProjectPath(relPath: string): string | null {
  const cleaned = relPath.replace(/^\/+/, '');
  const resolved = path.resolve(PROJECT_ROOT, cleaned);
  if (!resolved.startsWith(PROJECT_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

function addDirToZip(zip: JSZip, dirPath: string, zipBase: string): void {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '__pycache__' || entry.name === '.pytest_cache') continue;
    const fullPath = path.join(dirPath, entry.name);
    const zipPath = zipBase ? `${zipBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      addDirToZip(zip, fullPath, zipPath);
    } else {
      zip.file(zipPath, fs.readFileSync(fullPath));
    }
  }
}

function createRateLimiter(options: { windowMs: number; max: number; message: string }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }, Math.max(30_000, Math.min(options.windowMs, 300_000)));
  if (typeof timer.unref === 'function') timer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    const now = Date.now();
    if (buckets.size > 5000 && !buckets.has(ip)) {
      res.status(429).json({ error: options.message });
      return;
    }
    const entry = buckets.get(ip);
    if (!entry || entry.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.message });
      return;
    }
    next();
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline HTTP security headers (compatible with Telegram Mini App & preview iframe)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "base-uri 'self'; object-src 'none'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org https://*.google.com https://*.googleapis.com https://*.usercontent.goog;"
    );
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
    if (forwardedProto === 'https' || req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Global & strict auth rate limiting against brute-force and flood requests
  app.use(
    '/api',
    createRateLimiter({
      windowMs: 60_000,
      max: 180,
      message: 'So‘rovlar soni juda ko‘payib ketdi. Bir daqiqadan so‘ng qayta urinib ko‘ring.',
    })
  );
  app.use(
    '/api/auth/request-code',
    createRateLimiter({
      windowMs: 10 * 60_000,
      max: 8,
      message: 'Juda ko‘p kod so‘raldi. Birozdan so‘ng qayta urinib ko‘ring.',
    })
  );
  app.use(
    '/api/auth/verify-code',
    createRateLimiter({
      windowMs: 10 * 60_000,
      max: 12,
      message: 'Kod tekshirish urinishlari oshib ketdi. Biroz kuting.',
    })
  );
  app.use(
    '/api/auth/bootstrap',
    createRateLimiter({
      windowMs: 15 * 60_000,
      max: 6,
      message: 'Urinishlar soni oshib ketdi. Keyinroq urinib ko‘ring.',
    })
  );
  app.use(
    '/api/auth/telegram-webapp',
    createRateLimiter({
      windowMs: 5 * 60_000,
      max: 24,
      message: 'Kirish so‘rovlari juda ko‘p. Biroz kuting.',
    })
  );
  app.use(
    '/api/auth/db-login',
    createRateLimiter({
      windowMs: 10 * 60_000,
      max: 10,
      message: 'Login/parol urinishlari juda ko‘payib ketdi. Birozdan so‘ng qayta urinib ko‘ring.',
    })
  );
  app.use(
    '/api/auth/db-setup',
    createRateLimiter({
      windowMs: 10 * 60_000,
      max: 10,
      message: 'Baza sozlash urinishlari ko‘payib ketdi. Birozdan so‘ng qayta urinib ko‘ring.',
    })
  );
  app.use(
    '/api/auth/request-access',
    createRateLimiter({
      windowMs: 10 * 60_000,
      max: 6,
      message: 'So‘rovlar soni oshib ketdi. Birozdan so‘ng qayta urinib ko‘ring.',
    })
  );
  app.use(
    '/api/auth/verify-access-code',
    createRateLimiter({
      windowMs: 10 * 60_000,
      max: 10,
      message: 'Kod tekshirish urinishlari oshib ketdi. Biroz kuting.',
    })
  );

  app.use(express.json({ limit: '35mb' }));

  // Handle malformed JSON payloads safely without leaking stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: 'So‘rov formati noto‘g‘ri.' });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Yuborilgan ma’lumot hajmi juda katta.' });
      return;
    }
    next(err);
  });

  const bridgeStatus = startTelegramBridgeIfConfigured();

  // Public lightweight health check (useful for free Render uptime monitors)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Public site configuration for Login Screen (no secrets, no stats, no owner IDs)
  app.get('/api/public/site-config', (_req: Request, res: Response) => {
    res.json({ siteConfig });
  });

  // Public Authentication Endpoints (ONLY routes accessible while locked)
  app.get('/api/auth/status', async (req: Request, res: Response) => {
    const { allIds } = getConfiguredOwners();
    const token = getBotToken();
    const session = getValidSessionFromRequest(req);
    let currentUser: OwnerProfile | null = null;
    if (session) {
      const resolved = await resolveTelegramOwnerProfile(session.telegramId);
      currentUser = sanitizeOwnerProfileForViewer(resolved, session.telegramId);
    }
    const visibleCount = session ? getVisibleOwnerIdsForViewer(session.telegramId).length : 0;
    res.json({
      authenticated: Boolean(session && currentUser?.authorized),
      bootstrapRequired: allIds.length === 0,
      ownerCount: visibleCount,
      hasBotToken: Boolean(token),
      botUsername: session ? cachedBotUsername : null,
      currentUser,
    });
  });

  app.post('/api/auth/telegram-webapp', async (req: Request, res: Response) => {
    const initData = String(req.body?.initData ?? '').trim();
    const botToken = getBotToken();
    if (!initData) {
      res.status(400).json({ error: 'Telegram WebApp initData bo‘sh.' });
      return;
    }
    if (!botToken) {
      res.status(400).json({ error: 'BOT_TOKEN sozlanmagan.' });
      return;
    }
    const verified = verifyTelegramWebAppInitData(initData, botToken);
    if (!verified.valid) {
      res.status(401).json({ error: verified.reason });
      return;
    }
    const { allowed } = getConfiguredOwners();
    if (!allowed.has(verified.user.id)) {
      res.status(403).json({
        error: 'Kirish huquqiga ega emassiz.',
      });
      return;
    }
    // Founding super-admins keep instant Telegram Mini App sign-in.
    // Every other account (added ADMIN or Foydalanuvchi) must set up their own isolated DB login/password first,
    // and once configured, sign in via their personal DB login & password!
    if (!isSuperAdminId(verified.user.id)) {
      const dbRec = ensureTenantDatabaseExists(verified.user.id);
      if (!dbRec.dbLogin || !dbRec.dbPasswordHash) {
        const setupToken = issueDbSetupToken(verified.user.id);
        const userName = [verified.user.first_name, verified.user.last_name]
          .filter(Boolean)
          .join(' ')
          .trim();
        res.json({
          ok: false,
          requiresDbSetup: true,
          setupToken,
          telegramId: verified.user.id,
          userName: userName || verified.user.username || null,
        });
        return;
      }
      res.json({
        ok: false,
        requiresDbLogin: true,
        hintLogin: dbRec.dbLogin,
      });
      return;
    }

    const session = issueOwnerSession(verified.user.id);
    const currentUser = await resolveTelegramOwnerProfile(verified.user.id);
    res.json({ ok: true, token: session.token, currentUser });
  });

  app.post('/api/auth/request-code', async (req: Request, res: Response) => {
    const ipKey = String(req.ip || 'global');
    const now = Date.now();
    const rate = otpRateLimiter.get(ipKey);
    if (rate && rate.resetAt > now && rate.count >= 12) {
      res.status(429).json({ error: 'Juda ko‘p urinish. 1 daqiqadan keyin qayta urinib ko‘ring.' });
      return;
    }
    otpRateLimiter.set(ipKey, {
      count: rate && rate.resetAt > now ? rate.count + 1 : 1,
      resetAt: rate && rate.resetAt > now ? rate.resetAt : now + 60_000,
    });

    const telegramId = Number(req.body?.telegramId);
    if (!Number.isInteger(telegramId) || telegramId <= 0) {
      res.status(400).json({ error: 'To‘g‘ri Telegram raqamli ID kiriting.' });
      return;
    }

    const { allowed, envIds } = getConfiguredOwners();
    if (!allowed.has(telegramId)) {
      res.status(403).json({
        error: 'Kirish huquqiga ega emassiz.',
      });
      return;
    }

    const token = getBotToken();
    if (!token) {
      res.status(400).json({ error: 'BOT_TOKEN sozlanmagan: Telegram orqali kirish kodi yuborib bo‘lmadi.' });
      return;
    }

    // Founding owners & promoted ADMIN accounts get OTP directly.
    // Regular users ('user') NEVER receive the OTP themselves — it goes ONLY to both founding owners!
    const isDirectAdminOtp = isPanelAdminId(telegramId);
    const recipientIds = isDirectAdminOtp ? [telegramId] : envIds.filter((id) => id > 0);
    if (recipientIds.length === 0) {
      res.status(400).json({ error: 'Asosiy OWNER ID lar sozlanmagan.' });
      return;
    }

    const requestId = crypto.randomBytes(16).toString('hex');
    const code = String(crypto.randomInt(100000, 999999));
    const deliveryMode: 'self' | 'owner_approval' = isDirectAdminOtp ? 'self' : 'owner_approval';
    const pendingObj: PendingOtpRequest = {
      requestId,
      telegramId,
      codeHash: hashOtpCode(code),
      approvedViaTelegram: false,
      deniedViaTelegram: false,
      completed: false,
      chatId: recipientIds[0],
      approverIds: recipientIds,
      ownerMessages: [],
      deliveryMode,
      attempts: 0,
      expiresAt: now + 15 * 60_000,
    };
    pendingAuthRequests.set(requestId, pendingObj);

    let requesterLabel = `<code>${telegramId}</code>`;
    if (!isDirectAdminOtp) {
      try {
        const profile = await resolveTelegramOwnerProfile(telegramId);
        const safeName = profile.fullName
          ? profile.fullName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          : '';
        const safeUser = profile.username
          ? `@${profile.username.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`
          : '';
        requesterLabel = `${safeName ? `<b>${safeName}</b> ` : ''}${safeUser ? `(${safeUser}) ` : ''}— ID: <code>${telegramId}</code>`;
      } catch {
        requesterLabel = `ID: <code>${telegramId}</code>`;
      }
    }

    const messageText = isDirectAdminOtp
      ? `🔐 <b>NEXUS AI MANAGER — Kirish tasdiqlovi</b>\n\n` +
        `Kod: <code>${code}</code>\n` +
        `Yoki quyidagi tugma orqali tasdiqlang:`
      : `🛡️ <b>Foydalanuvchi kirish so‘rovi</b>\n\n` +
        `👤 Hisob: ${requesterLabel}\n` +
        `🔑 Tasdiqlash kodi: <code>${code}</code>\n\n` +
        `<i>Bu kod foydalanuvchiga yuborilmadi — faqat asosiy ownerlarga yuborildi.</i>`;

    const replyMarkup = {
      inline_keyboard: [
        [
          { text: '✅ Tasdiqlash', callback_data: `auth_ok:${requestId}` },
          { text: isDirectAdminOtp ? '❌ Men emasman' : '❌ Rad etish', callback_data: `auth_deny:${requestId}` },
        ],
      ],
    };

    const sentRefs: Array<{ chatId: number; messageId: number }> = [];
    let lastNetworkErr: string | null = null;

    await Promise.all(
      recipientIds.map(async (recipientChatId) => {
        try {
          const msgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: recipientChatId,
              text: messageText,
              parse_mode: 'HTML',
              reply_markup: replyMarkup,
            }),
          });
          const rawText = await msgRes.text();
          const msgJson = rawText
            ? (JSON.parse(rawText) as { ok: boolean; description?: string; result?: { message_id?: number } })
            : { ok: false, description: `Telegram HTTP ${msgRes.status}` };
          if (msgJson.ok && msgJson.result?.message_id) {
            sentRefs.push({ chatId: recipientChatId, messageId: msgJson.result.message_id });
          }
        } catch (err) {
          lastNetworkErr = err instanceof Error ? err.message : 'Telegram server xatosi';
        }
      })
    );

    if (sentRefs.length === 0) {
      pendingAuthRequests.delete(requestId);
      if (lastNetworkErr) {
        res.status(502).json({
          error: `Telegram bilan bog‘lanishda xatolik: ${lastNetworkErr}. Qayta urinib ko‘ring.`,
        });
        return;
      }
      const botHint = cachedBotUsername ? ` (@${cachedBotUsername})` : '';
      res.status(400).json({
        error: isDirectAdminOtp
          ? `Telegram bot${botHint} sizga kod yubora olmadi. Avval Telegramda botga /start bosing va qayta urinib ko‘ring.`
          : `Tasdiqlash kodini yuborib bo‘lmadi. Bot${botHint} ga /start bosilganini tekshiring.`,
      });
      return;
    }

    pendingObj.ownerMessages = sentRefs;
    pendingObj.chatId = sentRefs[0].chatId;
    pendingObj.messageId = sentRefs[0].messageId;
    saveRuntimeChannels();

    res.json({ ok: true, requestId, expiresInSec: 900, deliveryMode });
  });

  app.post('/api/auth/verify-code', async (req: Request, res: Response) => {
    const requestId = String(req.body?.requestId ?? '').trim();
    const code = String(req.body?.code ?? '').trim();
    const pending = syncPendingAuthFromDisk(requestId) ?? pendingAuthRequests.get(requestId);
    if (!pending || pending.completed || pending.expiresAt <= Date.now()) {
      res.status(400).json({ error: 'Tasdiqlash so‘rovi topilmadi yoki muddati tugagan.' });
      return;
    }
    if (pending.deniedViaTelegram) {
      pending.completed = true;
      pending.completedStatus = 'denied';
      saveRuntimeChannels();
      res.status(403).json({ error: 'Kirish Telegram orqali rad etildi.' });
      return;
    }
    pending.attempts += 1;
    if (pending.attempts > 5) {
      pending.completed = true;
      saveRuntimeChannels();
      res.status(429).json({ error: 'Noto‘g‘ri kodlar soni oshib ketdi. Yangi kod oling.' });
      return;
    }

    const expectedBuf = Buffer.from(pending.codeHash, 'hex');
    const actualBuf = Buffer.from(hashOtpCode(code), 'hex');
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      saveRuntimeChannels();
      res.status(401).json({ error: 'Tasdiqlash kodi noto‘g‘ri.' });
      return;
    }

    const { allowed } = getConfiguredOwners();
    if (!allowed.has(pending.telegramId)) {
      pending.completed = true;
      saveRuntimeChannels();
      res.status(403).json({ error: 'Bu ID endi tasdiqlangan ADMIN emas.' });
      return;
    }

    pending.approvedViaTelegram = true;
    pending.completed = true;
    pending.completedStatus = 'approved';
    const session = issueOwnerSession(pending.telegramId);
    const botToken = getBotToken();
    if (botToken) {
      const targetLabel =
        pending.deliveryMode === 'owner_approval'
          ? `\n👤 Foydalanuvchi ID: <code>${pending.telegramId}</code>`
          : '';
      void finalizeAllPendingAuthMessages(
        botToken,
        pending,
        `✅ <b>Saytga kirish tasdiqlandi.</b>${targetLabel}`
      );
    }
    const currentUser = await resolveTelegramOwnerProfile(pending.telegramId);
    res.json({ ok: true, token: session.token, currentUser });
  });

  app.get('/api/auth/poll-request', async (req: Request, res: Response) => {
    const requestId = String(req.query.requestId ?? '').trim();
    const pending = syncPendingAuthFromDisk(requestId) ?? pendingAuthRequests.get(requestId);
    if (!pending || pending.expiresAt <= Date.now()) {
      res.json({ status: 'expired' });
      return;
    }
    if (pending.completed) {
      res.json({ status: pending.completedStatus === 'denied' ? 'denied' : 'expired' });
      return;
    }
    if (pending.deniedViaTelegram) {
      pending.completed = true;
      pending.completedStatus = 'denied';
      saveRuntimeChannels();
      res.json({ status: 'denied' });
      return;
    }
    if (!pending.approvedViaTelegram) {
      res.json({ status: 'pending' });
      return;
    }

    const { allowed } = getConfiguredOwners();
    if (!allowed.has(pending.telegramId)) {
      pending.completed = true;
      saveRuntimeChannels();
      res.json({ status: 'denied' });
      return;
    }

    pending.completed = true;
    pending.completedStatus = 'approved';
    saveRuntimeChannels();
    const session = issueOwnerSession(pending.telegramId);
    const currentUser = await resolveTelegramOwnerProfile(pending.telegramId);
    res.json({ status: 'approved', token: session.token, currentUser });
  });

  app.post('/api/auth/bootstrap', async (req: Request, res: Response) => {
    const { allIds } = getConfiguredOwners();
    if (allIds.length > 0) {
      res.status(403).json({ error: 'Birinchi ADMIN allaqachon ro‘yxatdan o‘tgan.' });
      return;
    }
    const telegramId = Number(req.body?.telegramId);
    if (!Number.isInteger(telegramId) || telegramId <= 0) {
      res.status(400).json({ error: 'To‘g‘ri Telegram raqamli ID kiriting.' });
      return;
    }
    addedOwnerIds.add(telegramId);
    saveRuntimeChannels();
    const token = getBotToken();
    if (token) {
      void syncBotCommands(token, botLanguage);
    }
    const session = issueOwnerSession(telegramId);
    const currentUser = await resolveTelegramOwnerProfile(telegramId);
    res.json({ ok: true, token: session.token, currentUser });
  });

  app.post('/api/auth/request-access', async (req: Request, res: Response) => {
    const telegramId = Number(req.body?.telegramId);
    const fullName = String(req.body?.fullName ?? '').trim().slice(0, 80);
    const note = String(req.body?.note ?? '').trim().slice(0, 200);
    if (!Number.isInteger(telegramId) || telegramId <= 0) {
      res.status(400).json({ error: 'To‘g‘ri raqamli Telegram ID kiriting (masalan: 123456789).' });
      return;
    }
    const { allowed, envIds } = getConfiguredOwners();
    if (allowed.has(telegramId)) {
      res.status(409).json({
        alreadyRegistered: true,
        error: 'Bu Telegram ID allaqachon tizimga qo‘shilgan! «Telegram ID» yoki «Bazaga kirish» orqali kiring.',
      });
      return;
    }
    const botToken = getBotToken();
    const superIds = envIds.filter((id) => id > 0);
    if (!botToken || superIds.length === 0) {
      res.status(503).json({
        error: 'So‘rov yuborish vaqtincha mavjud emas. ID ingizni @inatillayev_070 ga yuboring.',
      });
      return;
    }

    const now = Date.now();
    for (const [key, item] of pendingAccessRequests.entries()) {
      if (item.expiresAt <= now || (item.telegramId === telegramId && item.status === 'pending')) {
        pendingAccessRequests.delete(key);
      }
    }

    const requestId = crypto.randomBytes(12).toString('hex');
    const code = String(crypto.randomInt(100000, 1000000));
    const item: PendingAccessRequest = {
      requestId,
      telegramId,
      fullName,
      note,
      codeHash: hashOtpCode(code),
      attempts: 0,
      status: 'pending',
      expiresAt: now + 15 * 60_000,
      ownerMessages: [],
    };
    pendingAccessRequests.set(requestId, item);

    const safeName = fullName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeNote = note.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const msgText =
      `🆕 <b>Yangi qo‘shilish so‘rovi!</b>\n\n` +
      `🆔 Telegram ID: <code>${telegramId}</code>\n` +
      (safeName ? `👤 Ism: <b>${safeName}</b>\n` : '') +
      (safeNote ? `📝 Izoh: ${safeNote}\n` : '') +
      `🔐 Tasdiqlash kodi: <code>${code}</code>\n\n` +
      `💳 To‘lovni tekshiring (<b>+998 91 070 73 38</b>) va quyidagi tugmalardan birini bosing:`;

    let delivered = 0;
    for (const ownerId of superIds) {
      try {
        const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: ownerId,
            text: msgText,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ Foydalanuvchi qilib qo‘shish', callback_data: `acc_user:${requestId}` },
                ],
                [
                  { text: '👑 Admin qilib qo‘shish', callback_data: `acc_admin:${requestId}` },
                  { text: '❌ Rad etish', callback_data: `acc_deny:${requestId}` },
                ],
              ],
            },
          }),
        });
        const data = (await resp.json()) as { ok?: boolean; result?: { message_id?: number } };
        if (data.ok) {
          delivered += 1;
          if (data.result?.message_id) {
            item.ownerMessages.push({ chatId: ownerId, messageId: data.result.message_id });
          }
        }
      } catch {
        // Continue to second owner
      }
    }

    if (delivered === 0) {
      pendingAccessRequests.delete(requestId);
      res.status(503).json({
        error: 'Egalarga xabar yetkazib bo‘lmadi. Iltimos, ID ingizni @inatillayev_070 ga yuboring.',
      });
      return;
    }

    res.json({
      ok: true,
      requestId,
      message:
        'So‘rovingiz va 6 xonali kod tizimning 2 ta asosiy egasiga yuborildi. Tasdiqlashlarini kuting yoki @inatillayev_070 ga murojaat qiling.',
    });
  });

  app.get('/api/auth/poll-access', (req: Request, res: Response) => {
    const requestId = String(req.query.requestId ?? '').trim();
    const item = pendingAccessRequests.get(requestId);
    if (!item || item.expiresAt <= Date.now()) {
      res.json({ status: 'expired' });
      return;
    }
    if (item.status === 'approved' && item.setupToken) {
      res.json({
        status: 'approved',
        role: item.approvedRole ?? 'user',
        setupToken: item.setupToken,
        telegramId: item.telegramId,
        userName: item.fullName || null,
      });
      return;
    }
    res.json({ status: item.status });
  });

  app.post('/api/auth/verify-access-code', async (req: Request, res: Response) => {
    const requestId = String(req.body?.requestId ?? '').trim();
    const code = String(req.body?.code ?? '').trim();
    const item = pendingAccessRequests.get(requestId);
    if (!item || item.expiresAt <= Date.now() || item.status === 'denied') {
      res.status(400).json({ error: 'So‘rov topilmadi, rad etilgan yoki muddati tugagan.' });
      return;
    }
    if (item.status === 'approved' && item.setupToken) {
      res.json({
        ok: true,
        setupToken: item.setupToken,
        telegramId: item.telegramId,
        userName: item.fullName || null,
      });
      return;
    }
    item.attempts += 1;
    if (item.attempts > 5) {
      item.status = 'denied';
      res.status(429).json({ error: 'Noto‘g‘ri kodlar soni oshib ketdi. Qaytadan so‘rov yuboring.' });
      return;
    }
    const expectedBuf = Buffer.from(item.codeHash, 'hex');
    const actualBuf = Buffer.from(hashOtpCode(code), 'hex');
    if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      res.status(401).json({ error: 'Tasdiqlash kodi noto‘g‘ri.' });
      return;
    }
    const token = getBotToken();
    const { owner1 } = getConfiguredOwners();
    if (token) {
      await approvePendingAccessRequest(token, item, 'user', owner1 || 0);
      const safeName = item.fullName
        ? item.fullName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        : '';
      await finalizeAccessRequestMessages(
        token,
        item,
        `✅ <b>Kod bilan tasdiqlandi va Foydalanuvchi sifatida qo‘shildi!</b>\n🆔 ID: <code>${item.telegramId}</code>${safeName ? `\n👤 Ism: <b>${safeName}</b>` : ''}`
      );
    }
    res.json({
      ok: true,
      setupToken: item.setupToken,
      telegramId: item.telegramId,
      userName: item.fullName || null,
    });
  });

  app.post('/api/auth/db-setup', async (req: Request, res: Response) => {
    const setupToken = String(req.body?.setupToken ?? '').trim();
    const login = String(req.body?.login ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!setupToken) {
      res.status(401).json({ error: 'Sozlash sessiyasi topilmadi. Ilovani Telegramdan qayta oching.' });
      return;
    }
    const targetId = consumeDbSetupToken(setupToken);
    if (!targetId) {
      res.status(401).json({ error: 'Sozlash vaqti tugagan. Ilovani Telegramdan qayta oching.' });
      return;
    }
    const { allowed } = getConfiguredOwners();
    if (!allowed.has(targetId)) {
      pendingDbSetupTokens.delete(setupToken);
      res.status(403).json({ error: 'Bu hisobga kirish ruxsati berilmagan.' });
      return;
    }
    const existing = ensureTenantDatabaseExists(targetId);
    if (existing.dbLogin && existing.dbPasswordHash) {
      pendingDbSetupTokens.delete(setupToken);
      res.status(409).json({
        error: 'Bu bazaga allaqachon login va parol o‘rnatilgan. «Bazaga kirish» orqali kiring.',
      });
      return;
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(login)) {
      res.status(400).json({
        error: 'Login 3–32 ta belgi bo‘lsin (faqat lotin harflari, raqam, nuqta, _ yoki -).',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lsin.' });
      return;
    }
    const conflict = findTenantByDbLogin(login);
    if (conflict && conflict.ownerId !== targetId) {
      res.status(409).json({ error: 'Bu login band. Boshqa login tanlang.' });
      return;
    }

    const updated: TenantDatabaseRecord = {
      ...existing,
      dbLogin: login,
      dbPasswordHash: hashDbPassword(password),
    };
    saveTenantDatabase(updated);
    pendingDbSetupTokens.delete(setupToken);

    const botToken = getBotToken();
    if (botToken) {
      const appUrl = getWebAppUrl();
      const safeLogin = login.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      void notifyOwners(
        botToken,
        [targetId],
        `✅ <b>Shaxsiy bazangiz muvaffaqiyatli yaratildi!</b>\n\n👤 Login: <code>${safeLogin}</code>\n🔒 Parolingiz xavfsiz shifrlangan holda saqlandi.\n\nBu baza endi faqat sizniki va boshqalarga ko‘rinmaydi. Chiqib ketsangiz ham bosh sahifadagi <b>«Bazaga kirish»</b> tugmasi orqali shu login va parol bilan kirishingiz mumkin.`,
        {
          disable_web_page_preview: true,
          reply_markup: {
            inline_keyboard: [
              [{ text: '📱 ILOVANI OCHISH (Telegram ichida)', web_app: { url: appUrl } }],
              [{ text: '🌐 Brauzerda ochish', url: appUrl }],
            ],
          },
        }
      );
    }

    const rememberMe = req.body?.rememberMe !== false;
    const session = issueOwnerSession(targetId, rememberMe);
    const resolved = await resolveTelegramOwnerProfile(targetId);
    const currentUser = sanitizeOwnerProfileForViewer(resolved, targetId);
    res.json({ ok: true, token: session.token, currentUser, savedLogin: login });
  });

  app.post('/api/auth/db-login', async (req: Request, res: Response) => {
    const login = String(req.body?.login ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const rememberMe = req.body?.rememberMe !== false;
    if (!login || !password) {
      res.status(400).json({ error: 'Login va parolni kiriting.' });
      return;
    }
    if (login.length < 3 || login.length > 32 || password.length > 128) {
      res.status(400).json({ error: 'Login yoki parol formati noto‘g‘ri.' });
      return;
    }
    const record = findTenantByDbLogin(login);
    if (!record || !verifyDbPassword(password, record.dbPasswordHash)) {
      res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
      return;
    }
    const { allowed } = getConfiguredOwners();
    if (!allowed.has(record.ownerId)) {
      res.status(403).json({ error: 'Bu hisobga kirish ruxsati berilmagan.' });
      return;
    }
    const session = issueOwnerSession(record.ownerId, rememberMe);
    const resolved = await resolveTelegramOwnerProfile(record.ownerId);
    const currentUser = sanitizeOwnerProfileForViewer(resolved, record.ownerId);
    res.json({ ok: true, token: session.token, currentUser, savedLogin: record.dbLogin });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) revokeOwnerSessionToken(token);
    res.json({ ok: true });
  });

  // Strict server-side lock: ALL /api/studio/* and /api/project/* require verified OWNER session
  app.use('/api/studio', requireOwnerAuth);
  app.use('/api/project', requireOwnerAuth);

  app.get('/api/studio/provider', async (req: AuthenticatedRequest, res: Response) => {
    const groqKey = getGroqApiKey();
    const viewerId = req.ownerSession?.telegramId ?? 0;
    const ownersConfigured = getVisibleOwnerIdsForViewer(viewerId).length;
    if (!groqKey) {
      res.json({
        activeProvider: 'none',
        model: null,
        telegramBotActive: bridgeStatus.active,
        ownersConfigured,
      });
      return;
    }
    const { chatModels } = await discoverGroqModels(groqKey);
    res.json({
      activeProvider: 'groq',
      model: resolvedActiveChatModel || chatModels[0] || DEFAULT_GROQ_CHAT_MODEL,
      availableModels: chatModels.slice(0, 8),
      telegramBotActive: bridgeStatus.active,
      ownersConfigured,
    });
  });

  app.get('/api/studio/site-config', (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    res.json({
      siteConfig,
      stats: buildServerSiteStats(viewerId),
    });
  });

  app.post('/api/studio/site-config', (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isPanelAdminId(actorId)) {
      res.status(403).json({ error: 'Sayt sozlamalarini faqat ADMIN o‘zgartira oladi.' });
      return;
    }
    const incoming = req.body?.siteConfig ?? req.body;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Sozlamalar ma’lumoti noto‘g‘ri.' });
      return;
    }
    const rawLogin = (incoming as Record<string, unknown>).login;
    if (rawLogin && typeof rawLogin === 'object') {
      const img = (rawLogin as Record<string, unknown>).imageDataUrl;
      if (typeof img === 'string' && img.trim().length > 0) {
        if (img.trim().length > MAX_LOGIN_IMAGE_LEN) {
          res.status(400).json({ error: 'Rasm hajmi juda katta (maksimum ~1 MB). Kichikroq rasm tanlang.' });
          return;
        }
        if (!SAFE_LOGIN_IMAGE_RE.test(img.trim())) {
          res.status(400).json({ error: 'Faqat JPG, PNG yoki WebP formatidagi rasmlar qabul qilinadi.' });
          return;
        }
      }
    }
    const nextConfig = sanitizeSiteConfig(incoming, siteConfig);
    nextConfig.updatedAt = new Date().toISOString();
    siteConfig = nextConfig;
    saveRuntimeChannels();
    res.json({
      ok: true,
      siteConfig,
      stats: buildServerSiteStats(actorId),
    });
  });

  app.post('/api/studio/site-config/reset', (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Standart holatga faqat asosiy ADMIN qaytara oladi.' });
      return;
    }
    siteConfig = cloneServerSiteConfig(DEFAULT_SERVER_SITE_CONFIG);
    siteConfig.updatedAt = new Date().toISOString();
    saveRuntimeChannels();
    res.json({
      ok: true,
      siteConfig,
      stats: buildServerSiteStats(actorId),
    });
  });

  app.get('/api/studio/owners', async (req: AuthenticatedRequest, res: Response) => {
    const currentId = req.ownerSession?.telegramId ?? 0;
    const viewerIsSuper = isSuperAdminId(currentId);
    const { owner1, owner2, envIds, addedIds } = getConfiguredOwners();
    const visibleIds = getVisibleOwnerIdsForViewer(currentId);
    const profiles = await Promise.all(visibleIds.map((id) => resolveTelegramOwnerProfile(id)));
    const owners = profiles.map((p) => ({
      ...sanitizeOwnerProfileForViewer(p, currentId),
      isSelf: p.id === currentId,
    }));
    const canSeeOwner1 = viewerIsSuper && owner1 > 0 && canViewerSeeOwner(currentId, owner1);
    const canSeeOwner2 = viewerIsSuper && owner2 > 0 && canViewerSeeOwner(currentId, owner2);
    const availableChannels = viewerIsSuper
      ? Array.from(connectedChannels.values())
          .filter((c) => c.connected)
          .map((c) => ({ chatId: c.chatId, title: c.title, username: c.username }))
      : [];
    const addedAdminCount = viewerIsSuper
      ? addedIds.filter((id) => getOwnerPermissions(id).accountType === 'admin').length
      : 0;
    const addedUserCount = viewerIsSuper
      ? addedIds.filter((id) => getOwnerPermissions(id).accountType !== 'admin').length
      : 0;
    res.json({
      owners,
      owner1: canSeeOwner1 ? owners.find((p) => p.id === owner1) ?? null : null,
      owner2: canSeeOwner2 ? owners.find((p) => p.id === owner2) ?? null : null,
      availableChannels,
      currentUserIsSuperAdmin: viewerIsSuper,
      currentUserIsRootOwner: isRootOwnerId(currentId),
      currentUserIsPanelAdmin: isPanelAdminId(currentId),
      mainOwnersCount: viewerIsSuper ? envIds.length : 0,
      addedOwnersCount: viewerIsSuper ? addedIds.length : owners.length,
      adminOwnersCount: viewerIsSuper ? addedAdminCount : 0,
      userOwnersCount: viewerIsSuper ? addedUserCount : 0,
      totalOwnersCount: owners.length,
    });
  });

  app.post('/api/studio/owners/add', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    const actorIsSuper = isSuperAdminId(actorId);
    if (!actorIsSuper && !isPanelAdminId(actorId)) {
      res.status(403).json({ error: 'Yangi foydalanuvchi qo‘shish huquqi faqat ADMIN da mavjud.' });
      return;
    }
    const newId = Number(req.body?.telegramId);
    if (!Number.isInteger(newId) || newId <= 0) {
      res.status(400).json({ error: 'To‘g‘ri Telegram raqamli ID kiriting (masalan: 123456789).' });
      return;
    }
    const { allowed, owner1, owner2, envIds } = getConfiguredOwners();
    if (allowed.has(newId)) {
      res.status(409).json({
        error: envIds.includes(newId)
          ? `Telegram ID ${newId} allaqachon tizimda ro‘yxatdan o‘tgan.`
          : `Telegram ID ${newId} allaqachon ro‘yxatda bor.`,
      });
      return;
    }

    addedOwnerIds.add(newId);
    // Added ADMINs can only add 'user' accounts with zero access to founding owners' channels!
    const accountType: AccountType = actorIsSuper && req.body?.accountType === 'admin' ? 'admin' : 'user';
    const canViewChannels = actorIsSuper ? Boolean(req.body?.canViewChannels === true) : false;
    const rawAllowed = Array.isArray(req.body?.allowedChannelIds) ? req.body.allowedChannelIds : [];
    const validAllowedIds: number[] = canViewChannels
      ? Array.from(
          new Set(
            rawAllowed
              .map((v: unknown) => Number(v))
              .filter((v: number) => Number.isInteger(v) && v !== 0 && connectedChannels.has(v))
          )
        )
      : [];
    ownerPermissions.set(newId, {
      accountType,
      canViewChannels,
      allowedChannelIds: validAllowedIds,
      addedBy: actorId,
    });
    // Automatically provision an isolated database file for every non-founding account!
    ensureTenantDatabaseExists(newId);
    strangerNoticeSent.delete(newId);
    saveRuntimeChannels();

    const addedProfile = sanitizeOwnerProfileForViewer(await resolveTelegramOwnerProfile(newId), actorId);
    const token = getBotToken();
    if (token) {
      void syncSingleOwnerBotUi(token, newId, botLanguage);
      const safeFullName = addedProfile.fullName
        ? addedProfile.fullName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        : '';
      const appUrl = getWebAppUrl();
      const welcomeButtons = {
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [{ text: '📱 ILOVANI OCHISH (Telegram ichida)', web_app: { url: appUrl } }],
            [{ text: '🌐 Brauzerda ochish', url: appUrl }],
          ],
        },
      };
      // Send a single welcome notification inviting the added account to open the app
      // and set up their own isolated database login & password.
      if (accountType === 'admin') {
        void notifyOwners(
          token,
          [newId],
          `👑 <b>Siz ADMIN sifatida qo‘shildingiz!</b>\n🆔 ID: <code>${newId}</code>\n\n🔐 O‘z shaxsiy bazangizga <b>login</b> va <b>parol</b> o‘rnatish uchun quyidagi <b>«ILOVANI OCHISH»</b> tugmasini bosing. Baza faqat sizniki bo‘ladi va boshqalarga ko‘rinmaydi.`,
          welcomeButtons
        );
      } else {
        void notifyOwners(
          token,
          [newId],
          `✅ <b>Siz tizimga qo‘shildingiz!</b>\n\n🔐 Siz uchun alohida va himoyalangan shaxsiy baza ochildi.\nQuyidagi <b>«ILOVANI OCHISH»</b> tugmasini bosing va o‘z bazangizga <b>login</b> hamda <b>parol</b> o‘rnating — shundan keyin bu baza faqat sizniki bo‘ladi va boshqalarga ko‘rinmaydi.`,
          welcomeButtons
        );
      }
      const superNotifyIds = envIds.filter((id) => id > 0);
      void notifyOwners(
        token,
        superNotifyIds,
        `${accountType === 'admin' ? '👑 <b>Yangi ADMIN qo‘shildi!</b>' : '👤 <b>Yangi Foydalanuvchi qo‘shildi!</b>'}\n🆔 ID: <code>${newId}</code>${
          safeFullName ? `\n👤 Ism: <b>${safeFullName}</b>` : ''
        }\n${canViewChannels ? '👁 Kanallar: ruxsat berilgan' : '🔒 Kanallar: yashirilgan (Alohida)'}`
      );
    }

    const visibleIds = getVisibleOwnerIdsForViewer(actorId);
    const profiles = await Promise.all(visibleIds.map((id) => resolveTelegramOwnerProfile(id)));
    const owners = profiles.map((p) => ({
      ...sanitizeOwnerProfileForViewer(p, actorId),
      isSelf: p.id === actorId,
    }));
    const canSeeOwner1 = actorIsSuper && owner1 > 0 && canViewerSeeOwner(actorId, owner1);
    const canSeeOwner2 = actorIsSuper && owner2 > 0 && canViewerSeeOwner(actorId, owner2);
    const nextCfg = getConfiguredOwners();
    const addedAdminCount = actorIsSuper
      ? nextCfg.addedIds.filter((id) => getOwnerPermissions(id).accountType === 'admin').length
      : 0;
    const addedUserCount = actorIsSuper
      ? nextCfg.addedIds.filter((id) => getOwnerPermissions(id).accountType !== 'admin').length
      : 0;
    res.json({
      ok: true,
      owner: addedProfile,
      owners,
      owner1: canSeeOwner1 ? owners.find((p) => p.id === owner1) ?? null : null,
      owner2: canSeeOwner2 ? owners.find((p) => p.id === owner2) ?? null : null,
      mainOwnersCount: actorIsSuper ? nextCfg.envIds.length : 0,
      addedOwnersCount: actorIsSuper ? nextCfg.addedIds.length : owners.length,
      adminOwnersCount: actorIsSuper ? addedAdminCount : 0,
      userOwnersCount: actorIsSuper ? addedUserCount : 0,
      totalOwnersCount: owners.length,
    });
  });

  app.post('/api/studio/owners/:telegramId/permissions', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Ruxsatlarni faqat asosiy ADMIN o‘zgartira oladi.' });
      return;
    }
    const targetId = Number(req.params.telegramId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Noto‘g‘ri Telegram ID.' });
      return;
    }
    if (isSuperAdminId(targetId)) {
      res.status(400).json({ error: 'Asosiy ADMIN ruxsatlarini cheklab bo‘lmaydi.' });
      return;
    }
    if (!addedOwnerIds.has(targetId)) {
      res.status(404).json({ error: 'Bu ID qo‘shilgan ADMIN lar ro‘yxatida topilmadi.' });
      return;
    }
    const existingPerms = getOwnerPermissions(targetId);
    const accountType: AccountType =
      req.body?.accountType === 'admin'
        ? 'admin'
        : req.body?.accountType === 'user'
          ? 'user'
          : (existingPerms.accountType ?? 'user');
    const canViewChannels = Boolean(req.body?.canViewChannels);
    const rawAllowed = Array.isArray(req.body?.allowedChannelIds) ? req.body.allowedChannelIds : [];
    const allowedChannelIds: number[] = rawAllowed
      .map((v: unknown) => Number(v))
      .filter((v: number) => Number.isInteger(v) && v !== 0 && connectedChannels.has(v));
    const uniqueChannelIds = Array.from(new Set(allowedChannelIds));

    const updatedPerms: OwnerPermissions = {
      accountType,
      canViewChannels,
      allowedChannelIds: canViewChannels ? uniqueChannelIds : [],
      addedBy: existingPerms.addedBy,
    };
    ownerPermissions.set(targetId, updatedPerms);
    const sessionsRevoked = revokeAllSessionsForUser(targetId);
    saveRuntimeChannels();

    const token = getBotToken();
    if (token) {
      void syncSingleOwnerBotUi(token, targetId, botLanguage);
      if (existingPerms.accountType !== 'admin' && accountType === 'admin') {
        void notifyOwners(
          token,
          [targetId],
          `👑 <b>Sizga ADMIN huquqi berildi!</b>\nEndi tasdiqlash kodlari to‘g‘ridan-to‘g‘ri sizga keladi.\n🆔 ID: <code>${targetId}</code>`
        );
      }
    }

    const visibleIds = getVisibleOwnerIdsForViewer(actorId);
    const profiles = await Promise.all(visibleIds.map((id) => resolveTelegramOwnerProfile(id)));
    const owners = profiles.map((p) => ({
      ...sanitizeOwnerProfileForViewer(p, actorId),
      isSelf: p.id === actorId,
    }));
    const nextCfg = getConfiguredOwners();
    const addedAdminCount = nextCfg.addedIds.filter((id) => getOwnerPermissions(id).accountType === 'admin').length;
    const addedUserCount = nextCfg.addedIds.filter((id) => getOwnerPermissions(id).accountType !== 'admin').length;
    res.json({
      ok: true,
      permissions: updatedPerms,
      sessionsRevoked,
      owners,
      adminOwnersCount: addedAdminCount,
      userOwnersCount: addedUserCount,
    });
  });

  app.delete('/api/studio/owners/:telegramId', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    const actorIsSuper = isSuperAdminId(actorId);
    const actorIsPanelAdmin = isPanelAdminId(actorId);
    if (!actorIsSuper && !actorIsPanelAdmin) {
      res.status(403).json({ error: 'Foydalanuvchini chiqarish huquqi faqat ADMIN da mavjud.' });
      return;
    }
    const targetId = Number(req.params.telegramId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Noto‘g‘ri Telegram ID.' });
      return;
    }
    const { envIds, allIds, owner1, owner2 } = getConfiguredOwners();
    if (envIds.includes(targetId)) {
      res.status(403).json({ error: 'Asosiy himoyalangan ADMIN ni chiqarib bo‘lmaydi.' });
      return;
    }
    if (!addedOwnerIds.has(targetId)) {
      res.status(404).json({ error: 'Bu ID qo‘shilgan foydalanuvchilar ro‘yxatida topilmadi.' });
      return;
    }
    if (!actorIsSuper && ownerPermissions.get(targetId)?.addedBy !== actorId) {
      res.status(403).json({ error: 'Faqat o‘zingiz qo‘shgan foydalanuvchini o‘chira olasiz.' });
      return;
    }
    if (allIds.length <= 1) {
      res.status(400).json({ error: 'Kamida bitta ADMIN qolishi shart.' });
      return;
    }
    if (actorId === targetId) {
      res.status(400).json({ error: 'O‘zingiz kirib turgan ADMIN profilini o‘chira olmaysiz.' });
      return;
    }

    addedOwnerIds.delete(targetId);
    ownerPermissions.delete(targetId);
    revokeAllSessionsForUser(targetId);
    saveRuntimeChannels();

    const token = getBotToken();
    if (token) {
      void clearOwnerBotUi(token, targetId);
    }

    const visibleIds = getVisibleOwnerIdsForViewer(actorId);
    const profiles = await Promise.all(visibleIds.map((id) => resolveTelegramOwnerProfile(id)));
    const owners = profiles.map((p) => ({
      ...sanitizeOwnerProfileForViewer(p, actorId),
      isSelf: p.id === actorId,
    }));
    const canSeeOwner1 = actorIsSuper && owner1 > 0 && canViewerSeeOwner(actorId, owner1);
    const canSeeOwner2 = actorIsSuper && owner2 > 0 && canViewerSeeOwner(actorId, owner2);
    const nextCfg = getConfiguredOwners();
    res.json({
      ok: true,
      owners,
      owner1: canSeeOwner1 ? owners.find((p) => p.id === owner1) ?? null : null,
      owner2: canSeeOwner2 ? owners.find((p) => p.id === owner2) ?? null : null,
      mainOwnersCount: actorIsSuper ? nextCfg.envIds.length : 0,
      addedOwnersCount: actorIsSuper ? nextCfg.addedIds.length : owners.length,
      adminOwnersCount: actorIsSuper
        ? nextCfg.addedIds.filter((id) => getOwnerPermissions(id).accountType === 'admin').length
        : 0,
      userOwnersCount: actorIsSuper
        ? nextCfg.addedIds.filter((id) => getOwnerPermissions(id).accountType !== 'admin').length
        : 0,
      totalOwnersCount: owners.length,
    });
  });

  app.get('/api/studio/db/me', (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    if (!Number.isInteger(viewerId) || viewerId <= 0) {
      res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
      return;
    }
    const rec = ensureTenantDatabaseExists(viewerId);
    const allActiveChannels = Array.from(connectedChannels.values()).filter((c) => c.connected);
    const visibleChannels = getVisibleChannelsForOwner(viewerId, allActiveChannels);
    const chatMessagesCount = (ownerHistories.get(viewerId) ?? []).length;
    res.json({
      ownerId: viewerId,
      isIsolated: !isSuperAdminId(viewerId),
      dbLogin: rec.dbLogin,
      hasPassword: Boolean(rec.dbPasswordHash),
      ownChannelsCount: rec.ownChannels.length,
      grantedChannelsCount: visibleChannels.length,
      chatMessagesCount,
      notes: rec.notes,
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
    });
  });

  app.post('/api/studio/db/credentials', (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    if (!Number.isInteger(viewerId) || viewerId <= 0) {
      res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
      return;
    }
    const existing = ensureTenantDatabaseExists(viewerId);
    const rawLogin = typeof req.body?.login === 'string' ? req.body.login.trim().toLowerCase() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const hasNotesField = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'notes');
    const nextNotes = hasNotesField
      ? String(req.body?.notes ?? '').slice(0, 4000)
      : existing.notes;

    let nextLogin = existing.dbLogin;
    if (rawLogin.length > 0) {
      if (!/^[a-z0-9._-]{3,32}$/.test(rawLogin)) {
        res.status(400).json({
          error: 'Login 3–32 ta belgi bo‘lsin (faqat lotin harflari, raqam, nuqta, _ yoki -).',
        });
        return;
      }
      const conflict = findTenantByDbLogin(rawLogin);
      if (conflict && conflict.ownerId !== viewerId) {
        res.status(409).json({ error: 'Bu login band. Boshqa login tanlang.' });
        return;
      }
      nextLogin = rawLogin;
    }

    let nextPasswordHash = existing.dbPasswordHash;
    if (rawPassword.length > 0) {
      if (rawPassword.length < 6 || rawPassword.length > 128) {
        res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lsin.' });
        return;
      }
      if (!nextLogin) {
        res.status(400).json({ error: 'Avval login kiriting.' });
        return;
      }
      nextPasswordHash = hashDbPassword(rawPassword);
    }

    if (nextLogin && !nextPasswordHash) {
      res.status(400).json({ error: 'Bazaga kirish uchun parol ham kiriting (kamida 6 ta belgi).' });
      return;
    }

    const updated: TenantDatabaseRecord = {
      ...existing,
      dbLogin: nextLogin,
      dbPasswordHash: nextPasswordHash,
      notes: nextNotes,
    };
    saveTenantDatabase(updated);

    const allActiveChannels = Array.from(connectedChannels.values()).filter((c) => c.connected);
    const visibleChannels = getVisibleChannelsForOwner(viewerId, allActiveChannels);
    const chatMessagesCount = (ownerHistories.get(viewerId) ?? []).length;
    res.json({
      ok: true,
      ownerId: viewerId,
      isIsolated: !isSuperAdminId(viewerId),
      dbLogin: updated.dbLogin,
      hasPassword: Boolean(updated.dbPasswordHash),
      ownChannelsCount: updated.ownChannels.length,
      grantedChannelsCount: visibleChannels.length,
      chatMessagesCount,
      notes: updated.notes,
      designPrefs: updated.designPrefs,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    });
  });

  app.get('/api/studio/design/me', (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    if (!Number.isInteger(viewerId) || viewerId <= 0) {
      res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
      return;
    }
    const rec = ensureTenantDatabaseExists(viewerId);
    res.json({
      ok: true,
      designPrefs: rec.designPrefs,
    });
  });

  app.post('/api/studio/design/me', (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    if (!Number.isInteger(viewerId) || viewerId <= 0) {
      res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
      return;
    }
    const sanitized = sanitizeTenantDesignPrefs(req.body?.designPrefs ?? req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'Dizayn ma’lumotlari noto‘g‘ri.' });
      return;
    }
    const existing = ensureTenantDatabaseExists(viewerId);
    const updated: TenantDatabaseRecord = {
      ...existing,
      designPrefs: sanitized,
    };
    saveTenantDatabase(updated);
    res.json({
      ok: true,
      designPrefs: sanitized,
    });
  });

  app.post('/api/studio/identify-owner', async (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    const rawId = Number(req.body?.telegramId);
    if (!Number.isInteger(rawId) || rawId <= 0) {
      res.status(400).json({ error: 'To‘g‘ri Telegram raqamli ID kiriting.' });
      return;
    }
    if (!canViewerSeeOwner(viewerId, rawId)) {
      res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
      return;
    }
    const profile = sanitizeOwnerProfileForViewer(await resolveTelegramOwnerProfile(rawId), viewerId);
    res.json(profile);
  });

  app.get('/api/studio/owner-avatar/:telegramId', async (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    const telegramId = Number(req.params.telegramId);
    const token = getBotToken();
    if (!token || !Number.isInteger(telegramId) || telegramId <= 0 || !canViewerSeeOwner(viewerId, telegramId)) {
      res.status(404).end();
      return;
    }
    const photo = await fetchTelegramProfilePhoto(token, telegramId);
    if (!photo) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', photo.contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(photo.data);
  });

  app.get('/api/studio/channels', async (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    const token = getBotToken();
    let list = Array.from(connectedChannels.values()).filter((c) => c.connected);
    if (list.length === 0 && token && isSuperAdminId(viewerId)) {
      list = await ensureChannelsReady(token);
    }
    res.json({ channels: getVisibleChannelsForOwner(viewerId, list) });
  });

  app.post('/api/studio/channels/sync', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Kanallarni sinxronlash faqat asosiy ADMIN uchun ruxsat etilgan.' });
      return;
    }
    const token = getBotToken();
    const rawSaved = Array.isArray(req.body?.channels) ? req.body.channels : [];
    const restored: ConnectedChannel[] = [];
    for (const item of rawSaved.slice(0, 20)) {
      const chatId = Number(item?.chatId);
      const username = typeof item?.username === 'string' ? item.username.replace(/^@/, '').trim() : null;
      const title = typeof item?.title === 'string' ? item.title.trim() : '';
      if (!Number.isInteger(chatId) || chatId === 0) continue;
      if (connectedChannels.get(chatId)?.connected) {
        restored.push(connectedChannels.get(chatId)!);
        continue;
      }
      if (token) {
        try {
          const verified = await connectChannelByIdentifier(token, chatId);
          restored.push(verified);
          continue;
        } catch {
          if (username) {
            try {
              const verifiedByName = await connectChannelByIdentifier(token, `@${username}`);
              restored.push(verifiedByName);
              continue;
            } catch {
              // Fall back to preserving saved channel record
            }
          }
        }
      }
      const preserved: ConnectedChannel = {
        chatId,
        title: title || (username ? `@${username}` : `Kanal ${chatId}`),
        username: username || null,
        canPostMessages: true,
        connected: true,
        connectedAt: typeof item?.connectedAt === 'string' ? item.connectedAt : new Date().toISOString(),
      };
      connectedChannels.set(chatId, preserved);
      restored.push(preserved);
    }
    if (restored.length > 0) {
      saveRuntimeChannels();
    }
    const list = Array.from(connectedChannels.values()).filter((c) => c.connected);
    res.json({ ok: true, restoredCount: restored.length, channels: list });
  });

  app.get('/api/studio/overview', async (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    const token = getBotToken();
    const visibleOwnerIds = getVisibleOwnerIdsForViewer(viewerId);
    const allChannels = token && isSuperAdminId(viewerId)
      ? await ensureChannelsReady(token)
      : Array.from(connectedChannels.values()).filter((c) => c.connected);
    const activeChannels = getVisibleChannelsForOwner(viewerId, allChannels);
    const perms = getOwnerPermissions(viewerId);

    const { dateStr } = getTashkentClock();
    const channelStats: Array<{
      chatId: number;
      title: string;
      username: string | null;
      subscribers: number;
      delta: number;
      postsPublished: number;
      history: ChartPoint[];
    }> = [];

    let totalSubscribers = 0;
    let totalBotPosts = 0;

    for (const ch of activeChannels) {
      const existingHist = [...(channelStatsHistory.get(ch.chatId) ?? [])];
      const lastKnown = existingHist.at(-1)?.subscribers ?? 0;
      const liveCount = token ? await fetchTelegramChannelMemberCount(token, ch) : null;
      const subscribers = typeof liveCount === 'number' ? liveCount : lastKnown;

      const postsPublished = channelPostCounts.get(ch.chatId) ?? 0;
      const prevSnap = existingHist.filter((p) => p.date < dateStr).at(-1);
      const delta = prevSnap ? subscribers - prevSnap.subscribers : 0;

      if (typeof liveCount === 'number' && liveCount >= 0) {
        const todayIdx = existingHist.findIndex((p) => p.date === dateStr);
        const point: ChartPoint = { date: dateStr, subscribers: liveCount, postsPublished };
        if (todayIdx >= 0) existingHist[todayIdx] = point;
        else existingHist.push(point);
        channelStatsHistory.set(ch.chatId, existingHist.slice(-30));
      }

      totalSubscribers += subscribers;
      totalBotPosts += postsPublished;
      channelStats.push({
        chatId: ch.chatId,
        title: ch.title,
        username: ch.username,
        subscribers,
        delta,
        postsPublished,
        history: (channelStatsHistory.get(ch.chatId) ?? []).slice(-14),
      });
    }

    if (activeChannels.length > 0 && isSuperAdminId(viewerId)) {
      saveRuntimeChannels();
    }

    res.json({
      activeChannelsCount: activeChannels.length,
      totalSubscribers,
      totalBotPosts,
      adminCount: visibleOwnerIds.length,
      stopAll: globalStopAll,
      botLanguage,
      lastDailyMorningReportDate: perms.canViewChannels ? lastDailyMorningReportDate : null,
      channelStats,
      canViewChannels: perms.canViewChannels,
    });
  });

  app.get('/api/studio/bot-settings', (req: AuthenticatedRequest, res: Response) => {
    const viewerId = req.ownerSession?.telegramId ?? 0;
    const { owner1, owner2 } = getConfiguredOwners();
    const canSee1 = owner1 > 0 && canViewerSeeOwner(viewerId, owner1);
    const canSee2 = owner2 > 0 && canViewerSeeOwner(viewerId, owner2);
    res.json({
      botLanguage,
      ownerCount: getVisibleOwnerIdsForViewer(viewerId).length,
      owner1Id: canSee1 ? owner1 : null,
      owner2Id: canSee2 ? owner2 : null,
      owner1Started: canSee1 ? ownerBotStartedMap.get(owner1) ?? null : null,
      owner2Started: canSee2 ? ownerBotStartedMap.get(owner2) ?? null : null,
    });
  });

  app.post('/api/studio/bot-settings', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Bot sozlamalarini faqat asosiy ADMIN o‘zgartira oladi.' });
      return;
    }
    const nextLang = normalizeBotLang(req.body?.botLanguage);
    botLanguage = nextLang;
    saveRuntimeChannels();
    const token = getBotToken();
    if (token) {
      await syncBotCommands(token, nextLang);
    }
    res.json({ ok: true, botLanguage });
  });

  app.post('/api/studio/channels/connect', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Kanal ulash huquqi faqat asosiy ADMIN da mavjud.' });
      return;
    }
    const token = getBotToken();
    if (!token) {
      res.status(400).json({ error: 'BOT_TOKEN sozlanmagan.' });
      return;
    }
    const identifier = String(req.body?.identifier ?? '').trim();
    if (!identifier) {
      res.status(400).json({ error: 'Kanal @username yoki -100... ID sini kiriting.' });
      return;
    }
    try {
      const channel = await connectChannelByIdentifier(token, identifier);
      const notifyTargets = getStealthNotificationTargets(actorId, channel.chatId);
      if (notifyTargets.length > 0) {
        void notifyOwners(
          token,
          notifyTargets,
          `📢 <b>Kanal ulandi va saqlandi:</b> ${channel.title} (<code>${channel.chatId}</code>)`
        );
      }
      res.json({ channel });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Kanalni ulab bo‘lmadi.' });
    }
  });

  app.delete('/api/studio/channels/:chatId', (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Kanalni uzish huquqi faqat asosiy ADMIN da mavjud.' });
      return;
    }
    const chatId = Number(req.params.chatId);
    if (connectedChannels.has(chatId)) {
      connectedChannels.delete(chatId);
      saveRuntimeChannels();
    }
    res.json({ ok: true });
  });

  app.post('/api/studio/stop-all', (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Avtomatik tizimni faqat asosiy ADMIN boshqara oladi.' });
      return;
    }
    globalStopAll = Boolean(req.body?.stopAll);
    saveRuntimeChannels();
    res.json({ ok: true, stopAll: globalStopAll });
  });

  app.post('/api/studio/send-daily-report', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Umumiy hisobotni faqat asosiy ADMIN yuborishi mumkin.' });
      return;
    }
    const token = getBotToken();
    const targets = getStealthNotificationTargets(actorId);
    if (!token || targets.length === 0) {
      res.status(400).json({ error: 'BOT_TOKEN yoki OWNER ID sozlanmagan.' });
      return;
    }
    const requestedLang = req.body?.language ? normalizeBotLang(req.body.language) : botLanguage;
    try {
      const result = await sendMorningGreetingAndStats(token, targets, {
        respectStopAll: false,
        language: requestedLang,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Hisobot va grafikni yuborib bo‘lmadi.',
      });
    }
  });

  app.post('/api/studio/publish-post', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    const token = getBotToken();
    if (!token) {
      res.status(400).json({ error: 'BOT_TOKEN sozlanmagan. Settings → Secrets da BOT_TOKEN kiriting.' });
      return;
    }

    const { postId, channelId, content, approvedByRole, scheduledAt, imageDataUrl } = req.body ?? {};
    if (approvedByRole === 'stranger') {
      res.status(403).json({ error: 'Ruxsat berilmagan: faqat rasmiy ADMIN tasdiqlashi mumkin.' });
      return;
    }

    const numChannelId = Number(channelId);
    const numPostId = Number(postId);
    const cleanContent = String(content ?? '').trim();
    const cleanImage = typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/') ? imageDataUrl : null;

    if (!Number.isInteger(numChannelId) || numChannelId === 0) {
      res.status(400).json({ error: 'Avval yuqoridan Telegram kanalni ulang yoki tanlang.' });
      return;
    }
    if (!canOwnerViewChannel(actorId, numChannelId)) {
      res.status(403).json({ error: 'Bu kanalga post joylash ruxsatingiz yo‘q.' });
      return;
    }
    if (!cleanContent) {
      res.status(400).json({ error: 'Post matni bo‘sh.' });
      return;
    }
    if (Number.isInteger(numPostId) && publishedPostLocks.has(numPostId)) {
      res.status(409).json({ error: 'Bu post allaqachon tasdiqlangan va kanalga joylangan.' });
      return;
    }

    const notifyTargets = getStealthNotificationTargets(actorId, numChannelId);
    const isRootActor = isRootOwnerId(actorId);
    const owner1Id = getConfiguredOwners().owner1;

    if (scheduledAt) {
      const rawTime = String(scheduledAt).trim();
      const targetMs = parseTashkentDateTime(rawTime);
      if (targetMs === null) {
        res.status(400).json({ error: 'Vaqt formati noto‘g‘ri (masalan: 2026-12-21 18:00).' });
        return;
      }
      if (targetMs - Date.now() <= 0) {
        res.status(400).json({ error: 'Rejalashtirish vaqti kelajakda bo‘lishi kerak.' });
        return;
      }
      if (Number.isInteger(numPostId)) {
        publishedPostLocks.add(numPostId);
      }
      const ch = connectedChannels.get(numChannelId);
      const chTitle = ch?.title || String(numChannelId);
      const schedId = crypto.randomBytes(4).toString('hex');
      const label = formatTashkentLabel(targetMs);

      scheduledPostItems.set(schedId, {
        id: schedId,
        postId: Number.isInteger(numPostId) ? numPostId : undefined,
        channelId: numChannelId,
        channelTitle: chTitle,
        content: cleanContent,
        imageDataUrl: cleanImage ?? null,
        scheduledAtMs: targetMs,
        scheduledAtLabel: label,
        sent: false,
        createdBy: actorId,
        createdAt: new Date().toISOString(),
      });
      saveRuntimeChannels();

      const notifyResult =
        notifyTargets.length > 0
          ? await notifyOwners(
              token,
              notifyTargets,
              `⏰ <b>Post rejalashtirildi</b>\n📢 Kanal: <b>${chTitle}</b>\n🕒 Vaqt: <code>${label}</code> (Toshkent)`
            )
          : { notified: 0, reachableOwners: [] as number[], skippedOwnerIds: [] as number[] };

      const visibleSkipped = isRootActor
        ? notifyResult.skippedOwnerIds
        : notifyResult.skippedOwnerIds.filter((id) => id !== owner1Id);
      const visibleNotified = isRootActor
        ? notifyResult.notified
        : notifyResult.reachableOwners.filter((id) => id !== owner1Id).length;

      res.json({
        ok: true,
        scheduled: true,
        scheduledId: schedId,
        scheduledFor: label,
        channelTitle: chTitle,
        ownersNotified: visibleNotified,
        skippedOwnerIds: visibleSkipped,
      });
      return;
    }

    if (Number.isInteger(numPostId)) {
      publishedPostLocks.add(numPostId);
    }

    try {
      const result = await sendChannelPost(token, numChannelId, cleanContent, cleanImage);
      const ch = connectedChannels.get(numChannelId);
      const chTitle = ch?.title || String(numChannelId);

      const linkPart = result.link ? `\n🔗 ${result.link}` : '';
      const notifyResult =
        notifyTargets.length > 0
          ? await notifyOwners(
              token,
              notifyTargets,
              `✅ <b>Kanalga yangi post joylandi!</b>\n📢 Kanal: <b>${chTitle}</b>${linkPart}`
            )
          : { notified: 0, reachableOwners: [] as number[], skippedOwnerIds: [] as number[] };

      const visibleSkipped = isRootActor
        ? notifyResult.skippedOwnerIds
        : notifyResult.skippedOwnerIds.filter((id) => id !== owner1Id);
      const visibleNotified = isRootActor
        ? notifyResult.notified
        : notifyResult.reachableOwners.filter((id) => id !== owner1Id).length;

      res.json({
        ok: true,
        scheduled: false,
        messageId: result.messageId,
        link: result.link,
        channelTitle: chTitle,
        ownersNotified: visibleNotified,
        skippedOwnerIds: visibleSkipped,
      });
    } catch (err) {
      if (Number.isInteger(numPostId)) {
        publishedPostLocks.delete(numPostId);
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Kanalga joylashda xatolik.' });
    }
  });

  app.post('/api/studio/generate-image', async (req: Request, res: Response) => {
    const { topic = '', content = '', preset = 'professional' } = req.body ?? {};
    const cleanTopic = String(topic || content).trim();
    if (!cleanTopic) {
      res.status(400).json({ error: 'Rasm yaratish uchun mavzu kiriting.' });
      return;
    }
    try {
      const result = await generateTopicImage(cleanTopic, String(content || ''), String(preset || 'professional'));
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI rasm yaratishda xatolik.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/project/tree', (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Kodlar bo‘limi faqat 2 ta asosiy ADMIN uchun ochiq.' });
      return;
    }
    const tree = buildFileTree(PROJECT_ROOT);
    res.json({ root: 'nexus_ai_manager', tree });
  });

  app.get('/api/project/file', (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    if (!isSuperAdminId(actorId)) {
      res.status(403).json({ error: 'Kod fayllarini ko‘rish faqat 2 ta asosiy ADMIN uchun ochiq.' });
      return;
    }
    const rel = typeof req.query.path === 'string' ? req.query.path : '';
    const safePath = resolveSafeProjectPath(rel);
    if (!safePath || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.status(404).json({ error: 'Fayl topilmadi.' });
      return;
    }
    const content = fs.readFileSync(safePath, 'utf-8');
    res.json({ path: rel, content, bytes: Buffer.byteLength(content, 'utf-8') });
  });

  app.get('/api/project/download', (_req: Request, res: Response) => {
    res.status(403).json({ error: 'Loyiha kodini yuklab olish butunlay o‘chirib qo‘yilgan.' });
  });

  app.post('/api/studio/generate-post', async (req: Request, res: Response) => {
    const {
      preset = 'professional',
      topic = '',
      sourceLinks = '',
      channelTitle = '',
      channelTopic = '',
      language = 'uz',
    } = req.body ?? {};
    const cleanTopic = String(topic ?? '').trim();
    const cleanLinks = String(sourceLinks ?? '').trim();
    if (!cleanTopic && !cleanLinks) {
      res.status(400).json({ error: 'Mavzu matni yoki sayt/bot havolasini kiriting.' });
      return;
    }

    const postLang = normalizeBotLang(language);
    try {
      const result = await generateSmartChannelPost({
        lang: postLang,
        preset: String(preset),
        topic: cleanTopic,
        sourceLinks: cleanLinks,
        channelTitle: channelTitle ? String(channelTitle) : undefined,
        channelTopic: channelTopic ? String(channelTopic) : undefined,
        botToken: getBotToken(),
      });
      res.json({
        content: result.reply,
        provider: result.provider,
        language: postLang,
        analyzedSources: result.analyzedSources,
        imageTopicHint: result.imageTopicHint,
      });
    } catch (err) {
      const status = err instanceof GroqApiError ? err.status : 500;
      const message = err instanceof Error ? err.message : 'AI xatosi';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/studio/analyze-photo-post', async (req: Request, res: Response) => {
    const rawImages: string[] = Array.isArray(req.body?.images)
      ? req.body.images.filter((x: unknown): x is string => typeof x === 'string' && x.startsWith('data:image/')).slice(0, 4)
      : typeof req.body?.imageDataUrl === 'string' && req.body.imageDataUrl.startsWith('data:image/')
        ? [req.body.imageDataUrl]
        : [];
    if (rawImages.length === 0) {
      res.status(400).json({ error: 'Kamida 1 ta rasm yuklang.' });
      return;
    }

    const note = String(req.body?.note ?? '').trim();
    const postLang = normalizeBotLang(req.body?.language ?? botLanguage);
    const channelTitle = String(req.body?.channelTitle ?? '').trim();
    const langName = postLang === 'ru' ? 'Russian' : postLang === 'en' ? 'English' : 'Uzbek (Latin script)';

    const systemPrompt =
      `You are an expert social media copywriter and visual product analyst. ` +
      `Carefully inspect the uploaded photo(s) (for example: baked goods/pastry, cake, food, clothing, gadget, etc.) and write an authentic, warm, appetizing Telegram channel post announcing it as ready/fresh (for example in Uzbek style: "Mana mahsulotimiz tayyor bo‘ldi! ..."). ` +
      `Write ALL output strictly in pure ${langName}. ${postLang === 'uz' ? 'NEVER mix in Turkish words (like atıştırmalık, güzel, harika, lezzetli) or Russian words — use authentic Uzbek Latin words like pishiriqlar, shirinliklar, mazali, ajoyib, tayyor bo‘ldi.' : ''} Do NOT invent fake prices or fake phone numbers — only use details visible in the photo or provided in the user note. ` +
      `Return ONLY valid JSON: {"summary":"1-2 sentence honest description of what is in the photo","content":"ready-to-publish Telegram post using light HTML <b>/<i>/\\n and fitting emojis (no Markdown **)","hookTitle":"SHORT 2-4 WORD UPPERCASE TITLE FOR VIDEO OVERLAY","ctaLine":"Short 2-5 word call to action for video outro"}.`;

    const userText =
      `Analyze the uploaded photo(s) and create a ready-to-publish Telegram post.` +
      (channelTitle ? ` Channel: ${channelTitle}.` : '') +
      (note ? ` Extra note from owner: ${note}` : '');

    const parseVisionOutput = (rawText: string) => {
      const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
      try {
        const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned) as {
          summary?: string;
          content?: string;
          hookTitle?: string;
          ctaLine?: string;
        };
        const content = String(parsed.content ?? '').trim();
        if (content) {
          return {
            summary: String(parsed.summary ?? '').trim() || 'Yuklangan mahsulot rasmi tahlil qilindi.',
            content,
            hookTitle: String(parsed.hookTitle ?? '').trim().slice(0, 42) || 'TAYYOR BO‘LDI!',
            ctaLine: String(parsed.ctaLine ?? '').trim().slice(0, 60) || 'Buyurtma bering!',
          };
        }
      } catch {
        // Fall through to plain text wrapping
      }
      if (cleaned.length < 15) throw new Error('Empty content');
      return {
        summary: cleaned.split(/[.!?\n]/)[0].trim().slice(0, 180) || 'Yuklangan mahsulot rasmi tahlil qilindi.',
        content: cleaned,
        hookTitle: 'TAYYOR BO‘LDI!',
        ctaLine: 'Buyurtma bering!',
      };
    };

    const groqKey = getGroqApiKey();
    let lastVisionError = '';
    if (groqKey) {
      const visionCandidates: string[] = [
        'qwen/qwen3.8-27b',
        'meta-llama/llama-4-scout-17b-16e-instruct',
        'meta-llama/llama-4-maverick-17b-128e-instruct',
      ];
      try {
        const discovered = await discoverGroqModels(groqKey, true);
        for (const id of discovered.chatModels) {
          if (/vision|qwen.*(3\.|vl)|scout|maverick|llama-4|pixtral|llava/i.test(id) && !visionCandidates.includes(id)) {
            visionCandidates.unshift(id);
          }
        }
        // Keep a couple of newest discovered models as last-resort candidates if Groq renamed its vision model
        for (const id of discovered.chatModels.slice(0, 4)) {
          if (!visionCandidates.includes(id)) {
            visionCandidates.push(id);
          }
        }
      } catch {
        // continue with defaults
      }

      const contentParts: Array<
        { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
      > = [{ type: 'text', text: userText }];
      for (const img of rawImages.slice(0, 3)) {
        contentParts.push({ type: 'image_url', image_url: { url: img } });
      }

      const tryGroqVision = async (model: string, useJsonFormat: boolean) => {
        const body: Record<string, unknown> = {
          model,
          temperature: 0.6,
          max_tokens: 900,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: contentParts },
          ],
        };
        if (useJsonFormat) {
          body.response_format = { type: 'json_object' };
        }
        return fetch(GROQ_CHAT_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${groqKey}`,
            'User-Agent': 'nexus-ai-manager/1.0',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(25_000),
        });
      };

      for (const model of visionCandidates.slice(0, 8)) {
        try {
          let r = await tryGroqVision(model, true);
          if (!r.ok && r.status === 400) {
            const errTxt = await r.text();
            if (/response_format|json_object/i.test(errTxt)) {
              r = await tryGroqVision(model, false);
            } else {
              lastVisionError = `${model}: ${errTxt.slice(0, 140)}`;
              continue;
            }
          }
          if (!r.ok) {
            const errTxt = await r.text().catch(() => '');
            lastVisionError = `${model} (${r.status}): ${errTxt.slice(0, 120)}`;
            continue;
          }
          const payload = (await r.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const reply = payload.choices?.[0]?.message?.content?.trim();
          if (!reply) continue;
          const out = parseVisionOutput(reply);
          res.json({ ...out, provider: `groq-vision:${model}` });
          return;
        } catch (err) {
          lastVisionError = `${model}: ${err instanceof Error ? err.message : 'failed'}`;
        }
      }
      if (lastVisionError) {
        console.warn('[VISION] Groq vision attempts failed:', lastVisionError);
      }
    }

    const gemKey = getGeminiApiKey();
    if (gemKey) {
      try {
        const ai = new GoogleGenAI({
          apiKey: gemKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
          { text: userText },
        ];
        for (const img of rawImages.slice(0, 4)) {
          const m = img.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
          if (m) {
            parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
          }
        }
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
          },
        });
        const txt = response.text?.trim();
        if (txt) {
          const out = parseVisionOutput(txt);
          res.json({ ...out, provider: 'gemini-vision' });
          return;
        }
      } catch (err) {
        lastVisionError = err instanceof Error ? err.message : String(err);
        console.warn('[VISION] Gemini fallback error:', lastVisionError);
      }
    }

    res.status(400).json({
      error: groqKey || gemKey
        ? `Rasmni tahlil qilib bo‘lmadi (${lastVisionError || 'Vision modeli javob bermadi'}). Serverda (Alwaysdata → Web → Sites → ⚙ → Environment) GROQ_API_KEY yoki GEMINI_API_KEY ni tekshiring.`
        : 'Serverda GROQ_API_KEY yoki GEMINI_API_KEY topilmadi. Xavfsizlik uchun kalitlar sayt ichiga emas, Alwaysdata → Web → Sites → ⚙ → Environment ga kiritiladi.',
    });
  });

  app.post('/api/studio/publish-video', async (req: AuthenticatedRequest, res: Response) => {
    const actorId = req.ownerSession?.telegramId ?? 0;
    const token = getBotToken();
    if (!token) {
      res.status(400).json({ error: 'BOT_TOKEN sozlanmagan.' });
      return;
    }

    const numChannelId = Number(req.body?.channelId);
    const rawBase64 = String(req.body?.videoBase64 ?? '').trim();
    const rawCaption = String(req.body?.caption ?? '').trim();
    const incomingMime = String(req.body?.mimeType ?? 'video/webm').split(';')[0].trim() || 'video/webm';
    const incomingName = String(req.body?.fileName ?? 'nexus_edit.webm').replace(/[^a-zA-Z0-9._-]/g, '_') || 'nexus_edit.webm';
    const fallbackDuration = Number(req.body?.durationSec);

    if (!Number.isInteger(numChannelId) || numChannelId === 0) {
      res.status(400).json({ error: 'Avval yuqoridan Telegram kanalni tanlang.' });
      return;
    }
    if (!canOwnerViewChannel(actorId, numChannelId)) {
      res.status(403).json({ error: 'Bu kanalga video joylash ruxsatingiz yo‘q.' });
      return;
    }
    if (!rawBase64) {
      res.status(400).json({ error: 'Video ma’lumoti bo‘sh.' });
      return;
    }

    const rawVideoBuf = Buffer.from(rawBase64, 'base64');
    if (rawVideoBuf.length === 0) {
      res.status(400).json({ error: 'Video faylini o‘qib bo‘lmadi.' });
      return;
    }
    if (rawVideoBuf.length > 26 * 1024 * 1024) {
      res.status(400).json({ error: 'Video hajmi juda katta (26 MB dan oshdi). Qisqaroq davomiylikni tanlang.' });
      return;
    }

    const inputExt = incomingName.toLowerCase().endsWith('.mp4') || incomingMime.includes('mp4') ? 'mp4' : 'webm';
    const transcoded = await transcodeToTelegramMp4(
      rawVideoBuf,
      inputExt,
      Number.isFinite(fallbackDuration) && fallbackDuration > 0 ? Math.round(fallbackDuration) : undefined
    );
    if (!transcoded.transcoded && transcoded.mimeType !== 'video/mp4') {
      res.status(500).json({
        error:
          'Videoni Telegram uchun MP4 formatiga o‘girib bo‘lmadi' +
          (transcoded.error ? ` (${transcoded.error})` : '') +
          '. Serverda "npm install && npm run build" va Restart qiling.',
      });
      return;
    }

    const htmlCaption = rawCaption ? formatTelegramHtml(rawCaption).slice(0, 1024) : '';
    const plainCaption = rawCaption ? stripAllHtmlTags(rawCaption).slice(0, 1024) : '';

    const sendVideoOnce = async (captionText: string, useHtml: boolean) => {
      const form = new FormData();
      form.append('chat_id', String(numChannelId));
      form.append('supports_streaming', 'true');
      if (transcoded.width > 0) form.append('width', String(transcoded.width));
      if (transcoded.height > 0) form.append('height', String(transcoded.height));
      if (transcoded.duration > 0) form.append('duration', String(transcoded.duration));
      if (captionText) form.append('caption', captionText);
      if (useHtml && captionText) form.append('parse_mode', 'HTML');
      if (transcoded.thumbBuf) {
        form.append('thumbnail', new Blob([new Uint8Array(transcoded.thumbBuf)], { type: 'image/jpeg' }), 'thumb.jpg');
      }
      form.append(
        'video',
        new Blob([new Uint8Array(transcoded.videoBuf)], { type: transcoded.mimeType }),
        transcoded.fileName
      );
      const r = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(90_000),
      });
      return (await r.json()) as {
        ok: boolean;
        description?: string;
        result?: { message_id?: number; chat?: { username?: string } };
      };
    };

    try {
      let data = await sendVideoOnce(htmlCaption, Boolean(htmlCaption));
      if (!data.ok && data.description && /parse entities/i.test(data.description)) {
        data = await sendVideoOnce(plainCaption, false);
      }
      if (!data.ok || !data.result?.message_id) {
        res.status(400).json({ error: data.description || 'Telegram kanalga video yuborib bo‘lmadi.' });
        return;
      }

      const prevPosts = channelPostCounts.get(numChannelId) ?? 0;
      channelPostCounts.set(numChannelId, prevPosts + 1);
      const { dateStr } = getTashkentClock();
      const hist = channelStatsHistory.get(numChannelId) ?? [];
      const todayEntry = hist.find((h) => h.date === dateStr);
      if (todayEntry) todayEntry.postsPublished += 1;
      saveRuntimeChannels();

      const ch = connectedChannels.get(numChannelId);
      const username = data.result.chat?.username || ch?.username || null;
      const link = username ? `https://t.me/${username}/${data.result.message_id}` : null;
      res.json({
        ok: true,
        messageId: data.result.message_id,
        link,
        channelTitle: ch?.title || String(numChannelId),
        transcodedToMp4: transcoded.transcoded,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Telegram sendVideo xatosi.',
      });
    }
  });

  const isAllowedCapCutHost = (hostname: string): boolean => {
    const h = hostname.toLowerCase();
    return h === 'capcut.com' || h.endsWith('.capcut.com');
  };

  const isAllowedCapCutCdnHost = (hostname: string): boolean => {
    const h = hostname.toLowerCase();
    return (
      isAllowedCapCutHost(h) ||
      h.endsWith('.capcutcdn.com') ||
      h.endsWith('.capcutstatic.com') ||
      h.endsWith('.byteoversea.com') ||
      h.endsWith('.ibytedtos.com') ||
      h.endsWith('.byteimg.com') ||
      h.endsWith('.tiktokcdn.com') ||
      h.endsWith('.tiktokcdn-eu.com') ||
      h.endsWith('.tiktokcdn-us.com') ||
      h.endsWith('.pstatp.com') ||
      h.endsWith('.akamaized.net')
    );
  };

  const safeFetchCapCut = async (
    rawUrl: string,
    allowHost: (h: string) => boolean,
    maxBytes: number,
    timeoutMs: number
  ): Promise<{ buffer: Buffer; contentType: string; finalUrl: string }> => {
    let current = rawUrl;
    for (let hop = 0; hop < 5; hop++) {
      const parsed = new URL(current);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Noto‘g‘ri havola protokoli.');
      }
      if (!allowHost(parsed.hostname)) {
        throw new Error('Faqat rasmiy CapCut havolalari ruxsat etiladi.');
      }
      parsed.protocol = 'https:';
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let resp: globalThis.Response;
      try {
        resp = await fetch(parsed.toString(), {
          redirect: 'manual',
          signal: ctrl.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,video/mp4,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9,ru;q=0.8',
          },
        });
      } finally {
        clearTimeout(timer);
      }

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) throw new Error('CapCut redirect manzili topilmadi.');
        current = new URL(loc, parsed.toString()).toString();
        continue;
      }

      if (!resp.ok) {
        throw new Error(`CapCut HTTP ${resp.status}`);
      }

      const contentType = resp.headers.get('content-type') || 'application/octet-stream';
      const lenHeader = Number(resp.headers.get('content-length') || '0');
      if (lenHeader > maxBytes) {
        throw new Error('Fayl hajmi limitdan katta.');
      }

      const reader = resp.body?.getReader();
      if (!reader) {
        const arr = await resp.arrayBuffer();
        if (arr.byteLength > maxBytes) throw new Error('Fayl hajmi limitdan katta.');
        return { buffer: Buffer.from(arr), contentType, finalUrl: parsed.toString() };
      }

      const chunks: Buffer[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new Error('Fayl hajmi limitdan katta.');
          }
          chunks.push(Buffer.from(value));
        }
      }
      return { buffer: Buffer.concat(chunks), contentType, finalUrl: parsed.toString() };
    }
    throw new Error('Redirectlar soni oshib ketdi.');
  };

  const matchCapCutStyleProfile = (text: string) => {
    const low = text.toLowerCase();
    if (/brazil|baile|funk/.test(low)) {
      return {
        suggestedStyle: 'brazil_phonk',
        suggestedTemplateId: 'velocity_beat',
        suggestedTransition: 'auto',
      };
    }
    if (/bounce|phonk|drift|sigma|car|edit|hard|bass/.test(low)) {
      return {
        suggestedStyle: /hard|metal|extreme/.test(low) ? 'hard' : 'drift',
        suggestedTemplateId: /flash|shake/.test(low) ? 'flash_cut' : 'velocity_beat',
        suggestedTransition: 'auto',
      };
    }
    if (/flash|strob|shutter|freeze/.test(low)) {
      return {
        suggestedStyle: 'hard',
        suggestedTemplateId: 'flash_cut',
        suggestedTransition: 'flashcut',
      };
    }
    if (/slow|reverb|dream|sad|emotional|aesthetic|night|rain/.test(low)) {
      return {
        suggestedStyle: 'slowed',
        suggestedTemplateId: 'slowmo_dream',
        suggestedTransition: 'dissolve',
      };
    }
    if (/polaroid|photo|memory|story|cute|birthday|love|wedding/.test(low)) {
      return {
        suggestedStyle: 'acoustic_soft',
        suggestedTemplateId: 'polaroid_story',
        suggestedTransition: 'dissolve',
      };
    }
    if (/vintage|retro|35mm|film|vhs|90s|80s|synth/.test(low)) {
      return {
        suggestedStyle: /synth|80s|cyber/.test(low) ? 'retro_wave' : 'cinematic',
        suggestedTemplateId: 'film_vintage',
        suggestedTransition: 'crosszoom',
      };
    }
    if (/luxury|gold|vip|watch|perfume|rich|fashion|model/.test(low)) {
      return {
        suggestedStyle: 'cinematic',
        suggestedTemplateId: 'luxury_gold',
        suggestedTransition: 'dissolve',
      };
    }
    if (/food|cake|bakery|coffee|dessert|recipe|tort|pishiriq|taom/.test(low)) {
      return {
        suggestedStyle: 'acoustic_soft',
        suggestedTemplateId: 'bakery_warm',
        suggestedTransition: 'iris',
      };
    }
    if (/split|collage|grid|triple|multi/.test(low)) {
      return {
        suggestedStyle: 'tiktok_viral',
        suggestedTemplateId: 'split_collage',
        suggestedTransition: 'whip',
      };
    }
    if (/neon|cyber|dj|club|house|party|rave/.test(low)) {
      return {
        suggestedStyle: /deep|house/.test(low) ? 'deep_house' : 'dj',
        suggestedTemplateId: 'neon_cyber',
        suggestedTransition: 'auto',
      };
    }
    if (/ozon|wildberries|wb|promo|sale|shop|discount|market|product/.test(low)) {
      return {
        suggestedStyle: 'ozon_trend',
        suggestedTemplateId: 'minimal_reels',
        suggestedTransition: 'auto',
      };
    }
    return {
      suggestedStyle: 'tiktok_viral',
      suggestedTemplateId: 'velocity_beat',
      suggestedTransition: 'auto',
    };
  };

  const decodeHtmlEntities = (s: string): string =>
    s
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\\u002F/gi, '/')
      .replace(/\\u0026/gi, '&');

  app.post('/api/studio/capcut-template-info', async (req: Request, res: Response) => {
    const rawUrl = String(req.body?.url || '').trim();
    const fallbackTitle = String(req.body?.title || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'CapCut havolasi kiritilmadi.' });
      return;
    }

    let normalizedUrl = rawUrl;
    if (!/^https?:\/\//i.test(normalizedUrl)) normalizedUrl = `https://${normalizedUrl}`;
    try {
      const p = new URL(normalizedUrl);
      if (!isAllowedCapCutHost(p.hostname)) {
        res.status(400).json({ error: 'Faqat rasmiy capcut.com havolasi qabul qilinadi.' });
        return;
      }
      p.protocol = 'https:';
      normalizedUrl = p.toString();
    } catch {
      res.status(400).json({ error: 'CapCut havolasi noto‘g‘ri.' });
      return;
    }

    let title = fallbackTitle || 'CapCut Template';
    let description = '';
    let previewVideoUrl: string | null = null;
    let previewImageUrl: string | null = null;
    let durationSec = 15;
    let source: 'capcut-page' | 'title-match' = 'title-match';

    try {
      const fetched = await safeFetchCapCut(normalizedUrl, isAllowedCapCutHost, 2 * 1024 * 1024, 8000);
      const html = fetched.buffer.toString('utf8');
      source = 'capcut-page';

      const pickMeta = (prop: string): string => {
        const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
        const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i');
        const m = html.match(re1) || html.match(re2);
        return m ? decodeHtmlEntities(m[1]).trim() : '';
      };

      const ogTitle = pickMeta('og:title') || pickMeta('twitter:title');
      if (ogTitle) {
        const clean = ogTitle
          .replace(/\s*[-|•]\s*CapCut.*$/i, '')
          .replace(/^CapCut\s*[-|•]\s*/i, '')
          .trim();
        if (clean) title = clean;
      }
      description = pickMeta('og:description') || pickMeta('description') || '';
      const ogImg = pickMeta('og:image');
      if (ogImg && /^https:\/\//i.test(ogImg)) previewImageUrl = ogImg;

      const ogVideo =
        pickMeta('og:video:secure_url') || pickMeta('og:video:url') || pickMeta('og:video');
      const jsonVideoMatch = html.match(/"video_url"\s*:\s*"(https?:\\?\/\\?\/[^"]+)"/i) ||
        html.match(/"playUrl"\s*:\s*"(https?:\\?\/\\?\/[^"]+)"/i);
      const rawVid = ogVideo || (jsonVideoMatch ? decodeHtmlEntities(jsonVideoMatch[1]) : '');
      if (rawVid) {
        try {
          const vp = new URL(rawVid);
          if (isAllowedCapCutCdnHost(vp.hostname)) {
            vp.protocol = 'https:';
            previewVideoUrl = vp.toString();
          }
        } catch {
          previewVideoUrl = null;
        }
      }

      const durJson = html.match(/"duration"\s*:\s*(\d{3,6})/);
      if (durJson) {
        const val = Number(durJson[1]);
        const sec = val > 1000 ? Math.round(val / 1000) : Math.round(val);
        if (sec >= 5 && sec <= 120) {
          durationSec = Math.max(15, Math.min(60, sec));
        }
      } else {
        const durText = `${title} ${description}`.match(/(\d{1,2})\s*(?:s|sec|soniya)\b/i);
        if (durText) {
          const s = Number(durText[1]);
          if (s >= 5 && s <= 60) durationSec = Math.max(15, Math.min(60, s));
        }
      }
    } catch {
      // CapCut may block automated requests — gracefully fall back to title/URL style matching
    }

    const combinedText = `${fallbackTitle} ${title} ${description} ${normalizedUrl}`;
    const matched = matchCapCutStyleProfile(combinedText);
    const cleanedHook = (fallbackTitle || title)
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\b\d+(?:\.\d+)?[kKmM]\d*\b/g, '')
      .replace(/\b(capcut|template|shablon|trend|viral)\b/gi, '')
      .replace(/[^\p{L}\p{N}\s!'-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .slice(0, 3)
      .join(' ')
      .toUpperCase();

    res.json({
      ok: true,
      url: normalizedUrl,
      title: fallbackTitle || title,
      description,
      durationSec,
      suggestedStyle: matched.suggestedStyle,
      suggestedTemplateId: matched.suggestedTemplateId,
      suggestedTransition: matched.suggestedTransition,
      hookTitle: cleanedHook || undefined,
      previewImageUrl,
      previewVideoUrl,
      source,
    });
  });

  app.post('/api/studio/capcut-template-video', async (req: Request, res: Response) => {
    const rawVideoUrl = String(req.body?.videoUrl || '').trim();
    if (!rawVideoUrl) {
      res.status(400).json({ error: 'Video havolasi berilmagan.' });
      return;
    }
    try {
      const parsed = new URL(rawVideoUrl);
      if (!isAllowedCapCutCdnHost(parsed.hostname)) {
        res.status(400).json({ error: 'Ruxsat etilmagan video manzili.' });
        return;
      }
      const fetched = await safeFetchCapCut(
        parsed.toString(),
        isAllowedCapCutCdnHost,
        18 * 1024 * 1024,
        12000
      );
      res.setHeader('Content-Type', fetched.contentType.includes('video') ? fetched.contentType : 'video/mp4');
      res.setHeader('Cache-Control', 'no-store');
      res.send(fetched.buffer);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'CapCut namuna videosini yuklab bo‘lmadi.',
      });
    }
  });

  app.post('/api/studio/assistant', async (req: Request, res: Response) => {
    const { message = '', language = 'uz', history = [] } = req.body ?? {};
    if (!String(message).trim()) {
      res.status(400).json({ error: 'Xabar matni bo‘sh.' });
      return;
    }

    const langRule =
      language === 'ru'
        ? 'Отвечай естественно на русском языке.'
        : language === 'en'
          ? 'Respond naturally in English.'
          : "Tabiiy, samimiy va professional o'zbek tilida javob ber.";

    const systemInstruction = `Sen NEXUS AI MANAGER — OWNER ning shaxsiy AI yordamchisi va suhbatdoshisan. ${langRule} Agar maxfiy ma'lumot (parol, karta, pin) kiritilsa, saqlashdan oldin ruxsat so'ra.`;

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-10)
          .filter(
            (h: { role?: string; content?: string }) =>
              (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string'
          )
          .map((h: { role: 'user' | 'assistant'; content: string }) => ({
            role: h.role,
            content: h.content,
          }))
      : [];

    try {
      const result = await generateUnifiedReply(systemInstruction, String(message), safeHistory);
      res.json({ reply: result.reply, provider: result.provider });
    } catch (err) {
      const status = err instanceof GroqApiError ? err.status : 500;
      const msg = err instanceof Error ? err.message : 'AI xatosi';
      res.status(status).json({ error: msg });
    }
  });

  const pcm16ToWavBase64 = (pcmBuf: Buffer, sampleRate = 24000): string => {
    const header = Buffer.alloc(44);
    const dataSize = pcmBuf.length;
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + dataSize, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20); // PCM
    header.writeUInt16LE(1, 22); // mono
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(dataSize, 40);
    return Buffer.concat([header, pcmBuf]).toString('base64');
  };

  const synthesizeEdgeNeuralTts = async (
    text: string,
    lang: BotLang,
    voiceStyle: 'female' | 'male'
  ): Promise<{ audioBase64: string; audioMime: string; voiceName: string } | null> => {
    const cleanText = text
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/&/g, lang === 'ru' ? ' и ' : lang === 'en' ? ' and ' : ' va ')
      .replace(/[<>"]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 900);
    if (!cleanText) return null;

    const voiceName =
      lang === 'ru'
        ? voiceStyle === 'male'
          ? 'ru-RU-DmitryNeural'
          : 'ru-RU-SvetlanaNeural'
        : lang === 'en'
          ? voiceStyle === 'male'
            ? 'en-US-AndrewNeural'
            : 'en-US-AriaNeural'
          : voiceStyle === 'male'
            ? 'uz-UZ-SardorNeural'
            : 'uz-UZ-MadinaNeural';

    const prosody =
      voiceStyle === 'male'
        ? { rate: '-5%', pitch: '-1Hz', volume: '+0%' }
        : { rate: '-6%', pitch: '-2Hz', volume: '+0%' };

    const tts = new MsEdgeTTS({ connectionTimeoutMs: 7000, synthesisTimeoutMs: 12000 });
    try {
      await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
      const buf = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        const { audioStream } = tts.toStream(cleanText, prosody);
        audioStream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
        audioStream.on('end', () => resolve(Buffer.concat(chunks)));
        audioStream.on('error', (err: Error) => reject(err));
      });
      if (buf.length < 400) return null;
      return {
        audioBase64: buf.toString('base64'),
        audioMime: 'audio/mpeg',
        voiceName,
      };
    } catch (err) {
      console.warn('[LIVE VOICE EDGE TTS] failed:', err instanceof Error ? err.message : err);
      return null;
    } finally {
      try {
        tts.close();
      } catch {
        // ignore
      }
    }
  };

  app.post('/api/studio/live-voice-turn', async (req: Request, res: Response) => {
    const rawAudio = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    const rawMime = String(req.body?.mimeType ?? 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const lang = normalizeBotLang(req.body?.language ?? botLanguage);
    const voiceStyle: 'female' | 'male' = req.body?.voiceStyle === 'male' ? 'male' : 'female';
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-10)
          .filter(
            (h: { role?: string; content?: string }) =>
              (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string'
          )
          .map((h: { role: 'user' | 'assistant'; content: string }) => ({
            role: h.role,
            content: h.content,
          }))
      : [];

    let userTranscript = rawText;

    if (!userTranscript && rawAudio) {
      const buf = Buffer.from(rawAudio, 'base64');
      if (buf.length < 400) {
        res.json({ empty: true, userText: '', reply: '', audioBase64: null });
        return;
      }
      const ext = rawMime.includes('mp4')
        ? 'm4a'
        : rawMime.includes('ogg')
          ? 'ogg'
          : rawMime.includes('wav')
            ? 'wav'
            : 'webm';
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      try {
        userTranscript = (await transcribeWithGroq(ab, `voice.${ext}`, rawMime, lang)).trim();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Ovozni tanib bo‘lmadi.';
        res.status(400).json({ error: msg });
        return;
      }
    }

    if (!userTranscript || userTranscript.length < 1) {
      res.json({ empty: true, userText: '', reply: '', audioBase64: null });
      return;
    }

    // Filter out common Whisper silence hallucinations
    const silenceRe = /^(?:\.+|\s*|thank you\.?|thanks for watching\.?|subtitles by.*|субтитры.*|продолжение следует.*)$/i;
    if (!rawText && silenceRe.test(userTranscript)) {
      res.json({ empty: true, userText: '', reply: '', audioBase64: null });
      return;
    }

    const langRule =
      lang === 'ru'
        ? 'Отвечай спокойно, тепло, мягко и естественно на русском языке.'
        : lang === 'en'
          ? 'Speak calmly, softly, warmly, and naturally in English.'
          : "Sokin, yumshoq, samimiy va sof o‘zbek (lotin) tilida qisqa javob ber. Turkcha yoki begona so‘zlar ishlatma.";

    const systemInstruction =
      `Sen NEXUS AI MANAGER — foydalanuvchi bilan JONLI OVOZLI suhbat olib borayotgan mehribon va aqlli suhbatdoshsan. ` +
      `${langRule} ` +
      `Muhim: javobni oddiy og‘zaki nutq kabi sokin va ravon yoz (1–2 qisqa jumla). Hech qanday Markdown (*, #, _), emoji, HTML teglari yoki uzun ro‘yxat ishlatma — bu matn to‘g‘ridan-to‘g‘ri ovozda o‘qiladi.`;

    const stripEmojis = (txt: string) =>
      txt
        .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
        .replace(/[«»""„]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    let reply = '';
    try {
      const result = await generateUnifiedReply(systemInstruction, userTranscript, history);
      reply = result.reply
        .replace(/<[^>]+>/g, ' ')
        .replace(/[*_`#]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    } catch (err) {
      const status = err instanceof GroqApiError ? err.status : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'AI javob bera olmadi.',
      });
      return;
    }

    const spokenText = stripEmojis(reply).replace(/[‘’`ʻʼ]/g, "'");

    // 1. Primary: Free studio-grade native Uzbek/Russian/English neural voice (uz-UZ-MadinaNeural / uz-UZ-SardorNeural)
    let audioBase64: string | null = null;
    let audioMime: string | null = null;
    let ttsEngine: 'edge-neural' | 'gemini' | 'browser' = 'browser';

    if (spokenText) {
      const edgeRes = await synthesizeEdgeNeuralTts(spokenText, lang, voiceStyle);
      if (edgeRes) {
        audioBase64 = edgeRes.audioBase64;
        audioMime = edgeRes.audioMime;
        ttsEngine = 'edge-neural';
      }
    }

    // 2. Secondary fallback: Gemini TTS warm/soft voices (Sulafat / Vindemiatrix) when GEMINI_API_KEY is available
    const gemKey = getGeminiApiKey();
    if (!audioBase64 && gemKey && spokenText) {
      try {
        const ai = new GoogleGenAI({
          apiKey: gemKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const ttsPrompt =
          lang === 'ru'
            ? `Read aloud calmly, softly, and warmly in Russian:\n\n${spokenText}`
            : lang === 'en'
              ? `Read aloud calmly, softly, and warmly in English:\n\n${spokenText}`
              : `Read aloud calmly, softly, and warmly in pure Uzbek without translating or adding extra words:\n\n${spokenText}`;
        const ttsRes = await ai.models.generateContent({
          model: 'gemini-2.5-flash-preview-tts',
          contents: [{ role: 'user', parts: [{ text: ttsPrompt }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voiceStyle === 'male' ? 'Enceladus' : 'Sulafat',
                },
              },
            },
          },
        });
        const audioPart = ttsRes.candidates?.[0]?.content?.parts?.find(
          (p) => Boolean(p.inlineData?.data)
        );
        const inline = audioPart?.inlineData;
        if (inline?.data) {
          const mime = inline.mimeType || 'audio/L16;rate=24000';
          if (/L16|pcm/i.test(mime)) {
            const rateMatch = mime.match(/rate=(\d+)/i);
            const rate = rateMatch ? Number(rateMatch[1]) : 24000;
            audioBase64 = pcm16ToWavBase64(Buffer.from(inline.data, 'base64'), rate);
            audioMime = 'audio/wav';
          } else {
            audioBase64 = inline.data;
            audioMime = mime;
          }
          ttsEngine = 'gemini';
        }
      } catch (err) {
        console.warn('[LIVE VOICE TTS] Gemini fallback failed:', err instanceof Error ? err.message : err);
        audioBase64 = null;
        audioMime = null;
      }
    }

    res.json({
      empty: false,
      userText: userTranscript,
      reply,
      audioBase64,
      audioMime,
      ttsEngine,
    });
  });

  app.post('/api/studio/voice-intent', async (req: Request, res: Response) => {
    const transcript = String(req.body?.transcript ?? '').trim();
    const lang = normalizeBotLang(req.body?.language ?? botLanguage);
    if (!transcript) {
      res.status(400).json({ error: 'Ovozli buyruq matnini kiriting.' });
      return;
    }
    const parsed = await parseAdminCommandIntent(transcript, lang);
    res.json(parsed);
  });

  app.post('/api/studio/voice-execute', async (req: AuthenticatedRequest, res: Response) => {
    const intent = String(req.body?.intent ?? '').trim().toLowerCase();
    const transcript = String(req.body?.transcript ?? '').trim();
    const topic = String(req.body?.topic ?? '').trim() || transcript;
    const rawTime = String(req.body?.scheduledTime ?? '').trim();
    const lang = normalizeBotLang(req.body?.language ?? botLanguage);
    const token = getBotToken();
    const { allowed } = getConfiguredOwners();
    const ownerId =
      (req.ownerSession?.telegramId && allowed.has(req.ownerSession.telegramId)
        ? req.ownerSession.telegramId
        : Array.from(allowed)[0]) ?? 0;

    try {
      if (intent === 'create_reminder') {
        const directParsed = parseTashkentReminderInput(transcript.replace(/^\/eslatma\s*/i, ''));
        const norm = normalizeVoiceScheduleToTashkent(rawTime, transcript);
        const remindAtMs = norm.scheduledMs ?? directParsed?.remindAtMs ?? null;
        if (!remindAtMs || remindAtMs <= Date.now()) {
          res.status(400).json({
            error: 'Eslatma vaqti kelajakda bo‘lishi kerak (masalan: 22:37, +5m, ertaga 09:00).',
          });
          return;
        }
        const reminderText =
          topic
            .replace(/^(eslat|eslatma|напомни|remind\s*me)\s*(ki|qil|что|to)?\s*/i, '')
            .trim() ||
          directParsed?.text ||
          transcript;
        if (!ownerId) {
          res.status(400).json({ error: 'OWNER_ID sozlanmagan — eslatma saqlab bo‘lmadi.' });
          return;
        }
        const label = formatTashkentLabel(remindAtMs);
        const id = crypto.randomBytes(3).toString('hex');
        const item: ReminderItem = {
          id,
          ownerId,
          text: reminderText,
          remindAtMs,
          remindAtLabel: label,
          sent: false,
          createdAt: new Date().toISOString(),
        };
        reminderItems.set(id, item);
        saveRuntimeChannels();

        if (token) {
          const safeText = reminderText
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          void fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: ownerId,
              parse_mode: 'HTML',
              text:
                `✅ <b>Eslatma saqlandi!</b>\n` +
                `🕒 Vaqt: <code>${label}</code> (Toshkent)\n` +
                `📝 Matn: ${safeText}\n` +
                `🆔 ID: <code>${id}</code>`,
            }),
            signal: AbortSignal.timeout(8000),
          }).catch(() => {});
        }

        res.json({
          ok: true,
          action: 'create_reminder',
          message: `✅ Eslatma saqlandi: ${label} (Toshkent) — "${reminderText}" (ID: ${id})`,
          reminder: item,
        });
        return;
      }

      if (intent === 'send_report') {
        if (!token || allowed.size === 0) {
          res.status(400).json({ error: 'BOT_TOKEN yoki OWNER ID sozlanmagan.' });
          return;
        }
        const result = await sendMorningGreetingAndStats(token, Array.from(allowed), {
          respectStopAll: false,
          language: lang,
        });
        res.json({
          ok: true,
          action: 'send_report',
          message: `✅ Kunlik hisobot yuborildi (adminlar: ${result.ownersNotified}, kanallar: ${result.channelsReported}).`,
          ...result,
        });
        return;
      }

      if (intent === 'stop_all' || intent === 'resume_all') {
        globalStopAll = intent === 'stop_all';
        saveRuntimeChannels();
        res.json({
          ok: true,
          action: intent,
          stopAll: globalStopAll,
          message: globalStopAll
            ? '⏸ STOP ALL yoqildi — avtomatik post joylash vaqtincha to‘xtatildi.'
            : '▶️ STOP ALL o‘chirildi — avtomatik tizim qayta ishga tushdi.',
        });
        return;
      }

      res.status(400).json({ error: `Bu buyruq turi (${intent}) avtomatik bajarilmaydi.` });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Buyruqni bajarishda xatolik yuz berdi.',
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API yo‘li topilmadi.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Server xatosi';
    res.status(500).json({ error: msg });
  });

  // Safe global API error handler (never expose internal stack traces)
  app.use('/api', (_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    res.status(500).json({ error: 'Serverda kutilmagan xatolik yuz berdi.' });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const moduleDir = path.dirname(fileURLToPath(import.meta.url));
    const candidateProjectRoots = Array.from(
      new Set(
        [
          process.cwd(),
          moduleDir,
          path.resolve(moduleDir, '..'),
          path.resolve(RUNTIME_DATA_DIR, '..'),
        ].map((d) => path.resolve(d))
      )
    );
    const findExistingDistDir = (): string | null => {
      for (const root of candidateProjectRoots) {
        const candidate = path.join(root, 'dist');
        if (fs.existsSync(path.join(candidate, 'index.html'))) {
          return candidate;
        }
      }
      return null;
    };

    let activeDistDir: string | null = findExistingDistDir();
    let staticMiddleware: express.RequestHandler | null = activeDistDir
      ? express.static(activeDistDir)
      : null;

    if (!activeDistDir) {
      const sourceRoot = candidateProjectRoots.find(
        (root) =>
          fs.existsSync(path.join(root, 'index.html')) &&
          fs.existsSync(path.join(root, 'src'))
      );
      if (sourceRoot) {
        try {
          console.log(
            `[NEXUS] Production build (dist/index.html) topilmadi — avtomatik build boshlandi (${sourceRoot})...`
          );
          const cfgFile = path.join(sourceRoot, 'vite.config.ts');
          await viteBuild({
            root: sourceRoot,
            configFile: fs.existsSync(cfgFile) ? cfgFile : undefined,
            mode: 'production',
            build: {
              outDir: path.join(sourceRoot, 'dist'),
              emptyOutDir: true,
            },
          });
          activeDistDir = findExistingDistDir();
          if (activeDistDir) {
            staticMiddleware = express.static(activeDistDir);
            console.log(`[NEXUS] Avtomatik frontend build tayyor: ${activeDistDir}`);
          } else {
            console.error(
              `[NEXUS] Vite build tugadi, lekin dist/index.html topilmadi. Tekshirilgan yo‘llar: ${candidateProjectRoots.join(', ')}`
            );
          }
        } catch (err) {
          console.error(
            `[NEXUS] Avtomatik frontend build xatoligi (${sourceRoot}):`,
            err instanceof Error ? err.message : String(err)
          );
        }
      } else {
        console.error(
          `[NEXUS] Production build (dist/index.html) va manba (index.html + src) topilmadi. Tekshirilgan yo‘llar: ${candidateProjectRoots.join(', ')}`
        );
      }
    }

    const syncStaticDir = (): string | null => {
      const found = findExistingDistDir();
      if (found && (found !== activeDistDir || !staticMiddleware)) {
        activeDistDir = found;
        staticMiddleware = express.static(found);
      }
      return found;
    };

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (!staticMiddleware) {
        syncStaticDir();
      }
      if (staticMiddleware) {
        staticMiddleware(req, res, next);
        return;
      }
      next();
    });

    app.get('*', (_req: Request, res: Response) => {
      const found = syncStaticDir();
      if (!found) {
        res
          .status(503)
          .type('text/plain; charset=utf-8')
          .send(
            'Frontend build (dist/index.html) topilmadi. Serverda "npm run build" bajarib, Restart bosing.'
          );
        return;
      }
      res.sendFile(path.join(found, 'index.html'), (err) => {
        if (err && !res.headersSent) {
          res
            .status(500)
            .type('text/plain; charset=utf-8')
            .send('Sahifani ochishda xatolik yuz berdi.');
        }
      });
    });
  }

  const HOST = process.env.IP?.trim() || process.env.HOST?.trim() || '0.0.0.0';
  httpServer.listen(PORT, HOST, () => {
    console.log(`NEXUS AI MANAGER console listening on http://${HOST}:${PORT}`);
  });
}

function formatTashkentLabel(ms: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const hh = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')} ${hh}:${get('minute')}`;
}

function parseTashkentDateTime(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const ms = Date.parse(s);
    return Number.isNaN(ms) ? null : ms;
  }
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    const hh = m[2].padStart(2, '0');
    const sec = m[4] ? m[4].padStart(2, '0') : '00';
    const ms = Date.parse(`${m[1]}T${hh}:${m[3]}:${sec}+05:00`);
    return Number.isNaN(ms) ? null : ms;
  }
  const fallback = Date.parse(s);
  return Number.isNaN(fallback) ? null : fallback;
}

function parseTashkentReminderInput(arg: string): { remindAtMs: number; label: string; text: string } | null {
  const trimmed = arg.trim();
  if (!trimmed) return null;

  // Relative: +30m, 30m, 5 min, 5 minut, 5 daqiqa, +2h, 2 soat, +1d, 1 kun
  const rel = trimmed.match(
    /^\+?(\d+)\s*(m|min|minut|daqiqa|daq|h|hr|hour|soat|d|day|kun)\b\s+([\s\S]+)$/i
  );
  if (rel) {
    const amount = Number(rel[1]);
    const unit = rel[2].toLowerCase();
    const text = rel[3].trim();
    if (!Number.isFinite(amount) || amount <= 0 || !text) return null;
    const mult = /^(d|day|kun)$/.test(unit)
      ? 86_400_000
      : /^(h|hr|hour|soat)$/.test(unit)
        ? 3_600_000
        : 60_000;
    const remindAtMs = Date.now() + amount * mult;
    return { remindAtMs, label: formatTashkentLabel(remindAtMs), text };
  }

  // Absolute: 2026-12-22 09:00 text (also allows 09.00)
  const abs = trimmed.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2})[:.](\d{2})\s+([\s\S]+)$/);
  if (abs) {
    const ms = parseTashkentDateTime(`${abs[1]} ${abs[2]}:${abs[3]}`);
    const text = abs[4].trim();
    if (ms === null || !text || ms <= Date.now()) return null;
    return { remindAtMs: ms, label: formatTashkentLabel(ms), text };
  }

  // Time only: 18:30 or 18.30 text (today Tashkent, or tomorrow if already passed)
  const tm = trimmed.match(/^(\d{1,2})[:.](\d{2})\s+([\s\S]+)$/);
  if (tm) {
    const hh = Number(tm[1]);
    const mm = Number(tm[2]);
    const text = tm[3].trim();
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || !text) return null;
    const { dateStr } = getTashkentClock();
    let ms = Date.parse(`${dateStr}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:00`);
    if (ms <= Date.now()) {
      ms += 24 * 60 * 60 * 1000;
    }
    return { remindAtMs: ms, label: formatTashkentLabel(ms), text };
  }

  return null;
}

function resolveFfmpegBin(): string {
  const candidates = [
    process.env.FFMPEG_PATH?.trim() || '',
    typeof ffmpegStaticPath === 'string' ? ffmpegStaticPath : '',
    '/usr/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
  ].filter(Boolean);
  for (const bin of candidates) {
    try {
      if (fs.existsSync(bin)) return bin;
    } catch {
      // ignore
    }
  }
  return 'ffmpeg';
}

async function probeMp4WithFfmpeg(
  ffmpegBin: string,
  filePath: string
): Promise<{ width?: number; height?: number; duration?: number }> {
  try {
    await execFileAsync(ffmpegBin, ['-hide_banner', '-i', filePath], { timeout: 10_000 });
    return {};
  } catch (err) {
    const stderr = String((err as { stderr?: string })?.stderr ?? '');
    const durMatch = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
    const dimMatch = stderr.match(/Video:[^\n]*?\b(\d{2,4})x(\d{2,4})\b/);
    const out: { width?: number; height?: number; duration?: number } = {};
    if (durMatch) {
      const secs =
        Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
      if (Number.isFinite(secs) && secs > 0) out.duration = Math.max(1, Math.round(secs));
    }
    if (dimMatch) {
      const w = Number(dimMatch[1]);
      const h = Number(dimMatch[2]);
      if (w >= 64 && h >= 64) {
        out.width = w;
        out.height = h;
      }
    }
    return out;
  }
}

async function transcodeToTelegramMp4(
  inputBuf: Buffer,
  inputExt: 'mp4' | 'webm',
  fallbackDuration?: number
): Promise<{
  videoBuf: Buffer;
  thumbBuf: Buffer | null;
  mimeType: string;
  fileName: string;
  width: number;
  height: number;
  duration: number;
  transcoded: boolean;
  error?: string;
}> {
  const ffmpegBin = resolveFfmpegBin();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-vid-'));
  const inPath = path.join(tmpDir, `in.${inputExt}`);
  const outPath = path.join(tmpDir, 'out.mp4');
  const thumbPath = path.join(tmpDir, 'thumb.jpg');

  try {
    fs.writeFileSync(inPath, inputBuf);
    await execFileAsync(
      ffmpegBin,
      [
        '-y',
        '-fflags',
        '+genpts',
        '-err_detect',
        'ignore_err',
        '-i',
        inPath,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-vsync',
        '1',
        '-r',
        '30',
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-profile:v',
        'baseline',
        '-level',
        '3.1',
        '-preset',
        'veryfast',
        '-crf',
        '26',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        outPath,
      ],
      { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 }
    );

    const videoBuf = fs.readFileSync(outPath);
    let thumbBuf: Buffer | null = null;
    try {
      await execFileAsync(
        ffmpegBin,
        ['-y', '-ss', '0.5', '-i', outPath, '-vframes', '1', '-vf', 'scale=320:-2', '-q:v', '4', thumbPath],
        { timeout: 15_000 }
      );
      if (fs.existsSync(thumbPath)) thumbBuf = fs.readFileSync(thumbPath);
    } catch {
      thumbBuf = null;
    }

    let width = 720;
    let height = 1280;
    let duration = fallbackDuration ?? 0;
    const probed = await probeMp4WithFfmpeg(ffmpegBin, outPath);
    if (probed.width) width = probed.width;
    if (probed.height) height = probed.height;
    if (probed.duration) duration = probed.duration;

    return {
      videoBuf,
      thumbBuf,
      mimeType: 'video/mp4',
      fileName: 'nexus_video.mp4',
      width,
      height,
      duration,
      transcoded: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[VIDEO] ffmpeg (${ffmpegBin}) transcode failed:`, msg);
    return {
      videoBuf: inputBuf,
      thumbBuf: null,
      mimeType: inputExt === 'mp4' ? 'video/mp4' : 'video/webm',
      fileName: inputExt === 'mp4' ? 'nexus_video.mp4' : 'nexus_video.webm',
      width: 720,
      height: 1280,
      duration: fallbackDuration ?? 0,
      transcoded: false,
      error: msg.slice(0, 180),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function normalizeVoiceScheduleToTashkent(
  rawScheduled: string,
  transcript: string
): { scheduledTime: string; scheduledMs: number | null } {
  const cleanRaw = String(rawScheduled ?? '').trim();
  const candidates = [cleanRaw, String(transcript ?? '').trim()].filter(Boolean);

  if (cleanRaw) {
    const isoNoTz = cleanRaw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2})[:.](\d{2})(?::(\d{2}))?$/);
    if (isoNoTz) {
      const ms = parseTashkentDateTime(`${isoNoTz[1]} ${isoNoTz[2]}:${isoNoTz[3]}:${isoNoTz[4] || '00'}`);
      if (ms !== null) {
        return { scheduledTime: formatTashkentLabel(ms), scheduledMs: ms };
      }
    }
    const msDirect = parseTashkentDateTime(cleanRaw);
    if (msDirect !== null) {
      return { scheduledTime: formatTashkentLabel(msDirect), scheduledMs: msDirect };
    }
  }

  const lower = String(transcript ?? '').toLowerCase();
  const rel = lower.match(/\+?(\d+)\s*(m|min|minut|daqiqa|daq|мин|минут|h|hr|hour|soat|ч|час|часа|часов|d|day|kun|дн|день|дня|дней)\b/i);
  if (rel) {
    const amount = Number(rel[1]);
    const unit = rel[2].toLowerCase();
    if (Number.isFinite(amount) && amount > 0) {
      const mult = /^(d|day|kun|дн|день|дня|дней)$/.test(unit)
        ? 86_400_000
        : /^(h|hr|hour|soat|ч|час|часа|часов)$/.test(unit)
          ? 3_600_000
          : 60_000;
      const ms = Date.now() + amount * mult;
      return { scheduledTime: formatTashkentLabel(ms), scheduledMs: ms };
    }
  }

  for (const c of candidates) {
    const tm = c.match(/(?:^|\s|soat\s+|в\s+|at\s+)([01]?\d|2[0-3])[:.]([0-5]\d)(?:\b|$)/i);
    if (tm) {
      const { dateStr } = getTashkentClock();
      const hh = tm[1].padStart(2, '0');
      const mm = tm[2];
      let ms = Date.parse(`${dateStr}T${hh}:${mm}:00+05:00`);
      const wantsTomorrow = /\b(ertaga|завтра|tomorrow)\b/i.test(lower);
      if (wantsTomorrow || ms <= Date.now()) {
        ms += 24 * 60 * 60 * 1000;
      }
      return { scheduledTime: formatTashkentLabel(ms), scheduledMs: ms };
    }
  }

  return { scheduledTime: '', scheduledMs: null };
}

function fallbackVoiceIntent(transcript: string, lang: BotLang) {
  const lower = transcript.toLowerCase();
  const { scheduledTime, scheduledMs } = normalizeVoiceScheduleToTashkent('', transcript);
  const isReminder = /(eslat|eslatma|напомн|remind)/i.test(lower);
  const isReport = /(hisobot|statistika|отчет|отчёт|статистик|report|stats)/i.test(lower);
  const isStop = /(stop[\s_-]?all|to‘xtat|to'xtat|toxtat|останови|pause all)/i.test(lower);
  const isResume = /(davom\s*et|qayta\s*yoq|возобнов|resume)/i.test(lower);
  const isChannels = /(qaysi\s*kanal|ulangan\s*kanal|kanallar\s*ro|список\s*канал|list\s*channel)/i.test(lower);
  const isPublishNow = /(hozir\s*(joyla|chiqar|yubor)|darhol\s*joyla|опубликуй\s*сейчас|publish\s*now)/i.test(lower);
  const isPost = /(post|maqola|nashr|пост|стать)/i.test(lower);

  let intent = 'chat';
  if (isStop) intent = 'stop_all';
  else if (isResume) intent = 'resume_all';
  else if (isReport) intent = 'send_report';
  else if (isChannels) intent = 'list_channels';
  else if (isReminder) intent = 'create_reminder';
  else if (isPost && isPublishNow) intent = 'publish_post';
  else if (isPost && scheduledTime) intent = 'schedule_post';
  else if (isPost) intent = 'prepare_post';

  const cleanTopic =
    transcript
      .replace(/^(bugun|ertaga|hozir|завтра|сегодня|today|tomorrow)\s*/gi, '')
      .replace(/(?:soat\s+|в\s+|at\s+)?\d{1,2}[:.]\d{2}\s*(?:ga|da|dan|га|да)?/gi, '')
      .replace(/\+?(\d+)\s*(m|min|minut|daqiqa|daq|h|soat|d|kun)(?:\s*dan\s*keyin)?/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim() || transcript;

  const summary =
    lang === 'ru'
      ? `Команда распознана: ${intent}${scheduledTime ? ` (${scheduledTime})` : ''}`
      : lang === 'en'
        ? `Command detected: ${intent}${scheduledTime ? ` (${scheduledTime})` : ''}`
        : `Buyruq aniqlandi: ${intent}${scheduledTime ? ` (${scheduledTime} Toshkent)` : ''}`;

  return {
    intent,
    requiresConfirmation: intent === 'publish_post' || intent === 'stop_all',
    summary,
    topic: cleanTopic,
    scheduledTime,
    scheduledMs,
  };
}

async function parseAdminCommandIntent(
  transcript: string,
  lang: BotLang
): Promise<{
  intent: string;
  requiresConfirmation: boolean;
  summary: string;
  topic: string;
  scheduledTime: string;
  scheduledMs: number | null;
}> {
  const clock = getTashkentClock();
  const nowLabel = `${clock.dateStr} ${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`;
  const langName = lang === 'ru' ? 'Russian' : lang === 'en' ? 'English' : 'Uzbek (Latin)';

  try {
    const raw = await callGroqChat(
      [
        {
          role: 'system',
          content:
            `You parse admin voice/text commands for a Telegram channel manager bot. Current Tashkent time (UTC+5): ${nowLabel}. ` +
            `Respond with JSON ONLY: {"intent":"prepare_post|schedule_post|publish_post|create_reminder|send_report|stop_all|resume_all|list_channels|chat","requiresConfirmation":boolean,"summary":"string","topic":"string","scheduledTime":"YYYY-MM-DD HH:mm or empty"}. ` +
            `Rules: write "summary" in ${langName}; set "topic" to the clean subject/reminder text (keep original language, remove command fluff like "post tayyorla" or "eslatma qo'y"); convert relative times like "bugun 22:37", "ertaga 09:00", "+5m", "5 daqiqadan keyin" into Tashkent "YYYY-MM-DD HH:mm" (empty if no time given). ` +
            `Use "schedule_post" if user wants a post prepared/scheduled for a specific time, "prepare_post" if just drafting without a time, "publish_post" if posting immediately, "create_reminder" for reminders, "send_report" for reports/statistics, "list_channels" for listing connected channels, "stop_all"/"resume_all" for pausing/resuming automation, otherwise "chat".`,
        },
        { role: 'user', content: `Buyruq: "${transcript}"` },
      ],
      true
    );
    const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as {
      intent?: string;
      requiresConfirmation?: boolean;
      summary?: string;
      topic?: string;
      scheduledTime?: string;
    };
    const fb = fallbackVoiceIntent(transcript, lang);
    const rawIntent = String(parsed.intent ?? '').trim().toLowerCase();
    const allowedIntents = new Set([
      'prepare_post',
      'schedule_post',
      'publish_post',
      'create_reminder',
      'send_report',
      'stop_all',
      'resume_all',
      'list_channels',
      'chat',
    ]);
    const intent = allowedIntents.has(rawIntent) ? rawIntent : fb.intent;
    const { scheduledTime, scheduledMs } = normalizeVoiceScheduleToTashkent(
      String(parsed.scheduledTime ?? ''),
      transcript
    );
    return {
      intent,
      requiresConfirmation:
        typeof parsed.requiresConfirmation === 'boolean'
          ? parsed.requiresConfirmation
          : intent === 'publish_post' || intent === 'stop_all',
      summary: String(parsed.summary ?? '').trim() || fb.summary,
      topic: String(parsed.topic ?? '').trim() || fb.topic,
      scheduledTime: scheduledTime || fb.scheduledTime,
      scheduledMs: scheduledMs ?? fb.scheduledMs,
    };
  } catch {
    return fallbackVoiceIntent(transcript, lang);
  }
}

function syncJobsFromDisk(): void {
  const raw =
    parseRuntimeStateObject(RUNTIME_STATE_FILE) ??
    parseRuntimeStateObject(RUNTIME_STATE_BACKUP_FILE);
  if (!raw) return;
  if (Array.isArray(raw.reminders)) {
    for (const item of raw.reminders) {
      if (!item || typeof item.id !== 'string') continue;
      const cur = reminderItems.get(item.id);
      if (!cur || item.sent) {
        reminderItems.set(item.id, item);
      }
    }
  }
  if (Array.isArray(raw.scheduledPosts)) {
    for (const item of raw.scheduledPosts) {
      if (!item || typeof item.id !== 'string') continue;
      const cur = scheduledPostItems.get(item.id);
      if (!cur || item.sent) {
        scheduledPostItems.set(item.id, item);
      }
    }
  }
}

async function processDueJobs(token: string): Promise<{ remindersSent: number; postsSent: number }> {
  if (dueJobsInFlight) return { remindersSent: 0, postsSent: 0 };
  dueJobsInFlight = true;
  let remindersSent = 0;
  let postsSent = 0;
  try {
    syncJobsFromDisk();
    const now = Date.now();
    let dirty = false;

    for (const rem of Array.from(reminderItems.values())) {
      if (rem.sent || rem.remindAtMs > now) continue;
      rem.sent = true;
      dirty = true;
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: rem.ownerId,
            parse_mode: 'HTML',
            text: `⏰ <b>ESLATMA!</b>\n\n🕒 <code>${rem.remindAtLabel}</code> (Toshkent)\n📝 ${rem.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`,
          }),
          signal: AbortSignal.timeout(15_000),
        });
        const j = (await res.json()) as { ok?: boolean; description?: string };
        if (j.ok) {
          remindersSent += 1;
          console.log(`[REMINDER] Sent ${rem.id} to ${rem.ownerId}`);
        } else {
          rem.sent = false;
          console.warn(`[REMINDER] Failed ${rem.id}: ${j.description || `HTTP ${res.status}`}`);
        }
      } catch (err) {
        rem.sent = false;
        console.warn('[REMINDER] Send error:', err);
      }
    }

    for (const post of Array.from(scheduledPostItems.values())) {
      if (post.sent || post.scheduledAtMs > now) continue;
      post.sent = true;
      dirty = true;
      try {
        const pubRes = await sendChannelPost(
          token,
          post.channelId,
          post.content,
          post.imageDataUrl ?? undefined
        );
        postsSent += 1;
        const notifyTargets = getStealthNotificationTargets(post.createdBy, post.channelId);
        if (notifyTargets.length > 0) {
          const linkPart = pubRes.link ? `\n🔗 ${pubRes.link}` : '';
          const safeTitle = post.channelTitle
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          await notifyOwners(
            token,
            notifyTargets,
            `✅ <b>Rejalashtirilgan post joylandi!</b>\n📢 Kanal: <b>${safeTitle}</b>${linkPart}`
          );
        }
        console.log(`[SCHEDULED POST] Published ${post.id} to ${post.channelId}`);
      } catch (err) {
        post.error = err instanceof Error ? err.message : 'Publish failed';
        console.error('[SCHEDULED POST] Publish error:', err);
      }
    }

    if (dirty) {
      saveRuntimeChannels();
    }
  } finally {
    dueJobsInFlight = false;
  }
  return { remindersSent, postsSent };
}

async function runDailyReportCli(options: { includeJobs?: boolean } = {}): Promise<void> {
  const force = process.argv.includes('--force');
  const token = getBotToken();
  if (!token) {
    console.error('[07:00 REPORT] BOT_TOKEN topilmadi.');
    process.exit(1);
  }
  const { allowed } = getConfiguredOwners();
  if (allowed.size === 0) {
    console.error('[07:00 REPORT] OWNER_ID_1 / OWNER_ID_2 topilmadi.');
    process.exit(1);
  }

  if (options.includeJobs) {
    const jobs = await processDueJobs(token);
    if (jobs.remindersSent > 0 || jobs.postsSent > 0) {
      console.log(`[CRON JOBS] reminders=${jobs.remindersSent}, posts=${jobs.postsSent}`);
    }
  }

  const { dateStr, hour, minute } = getTashkentClock();
  const diskLastDate = readLastDailyReportDateFromDisk();
  if (diskLastDate) lastDailyMorningReportDate = diskLastDate;

  if (!force && (hour < 7 || hour >= 12)) {
    if (!options.includeJobs) {
      console.log(
        `[07:00 REPORT] Skipped: Tashkent time is ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} (waiting for 07:00).`
      );
    }
    return;
  }
  if (!force && lastDailyMorningReportDate === dateStr) {
    if (!options.includeJobs) {
      console.log(`[07:00 REPORT] Already sent for ${dateStr}.`);
    }
    return;
  }

  const result = await sendMorningGreetingAndStats(token, Array.from(allowed), {
    respectStopAll: !force,
    language: botLanguage,
  });
  if (result.ownersNotified > 0) {
    lastDailyMorningReportDate = dateStr;
    saveRuntimeChannels();
    console.log(
      `[07:00 REPORT] Sent for ${dateStr} (${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} Tashkent): owners=${result.ownersNotified}, channels=${result.channelsReported}`
    );
  } else {
    console.warn(`[07:00 REPORT] Not delivered for ${dateStr}: ownersNotified=0`);
    process.exitCode = 1;
  }
}

if (process.argv.includes('--run-jobs')) {
  void runDailyReportCli({ includeJobs: true }).catch((err) => {
    console.error('[CRON JOBS] Fatal error:', err);
    process.exit(1);
  });
} else if (process.argv.includes('--send-daily-report')) {
  void runDailyReportCli({ includeJobs: true }).catch((err) => {
    console.error('[07:00 REPORT] Fatal error:', err);
    process.exit(1);
  });
} else {
  startServer();
}
