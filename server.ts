import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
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
  /shutterstock|dreamstime|alamy|istockphoto|depositphotos|123rf|gettyimages|vecteezy|stockcake|stockadobe|adobe\.com|bigstock/i;

async function fetchValidImageDataUrl(
  imgUrl: string,
  timeoutMs = 7000,
  extraHeaders: Record<string, string> = {}
): Promise<string | null> {
  try {
    const imgRes = await fetch(imgUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NexusAIManager/1.0; +https://nexus-1nns.onrender.com)',
        ...extraHeaders,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!imgRes.ok) return null;
    const ct = (imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ct.startsWith('image/') || ct.includes('svg')) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length < 4000 || buf.length > 4_000_000) return null;
    return `data:${ct};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

async function searchDuckDuckGoPhotos(
  query: string,
  topic: string
): Promise<Array<{ title: string; image?: string; thumbnail?: string }>> {
  try {
    const pageRes = await fetch(
      `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' },
        signal: AbortSignal.timeout(8000),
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
          'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
          Referer: 'https://duckduckgo.com/',
        },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!apiRes.ok) return [];
    const json = (await apiRes.json()) as {
      results?: Array<{ title?: string; image?: string; thumbnail?: string; width?: number; height?: number }>;
    };

    const clean = (json.results ?? []).filter((r) => {
      if (!r.image && !r.thumbnail) return false;
      if (r.image && WATERMARK_DOMAIN_RE.test(r.image)) return false;
      if (r.title && WATERMARK_DOMAIN_RE.test(r.title)) return false;
      if (r.width && r.width < 320) return false;
      if (r.height && r.height < 240) return false;
      return true;
    });

    if (clean.length <= 1) return clean.map((r) => ({ title: r.title || '', image: r.image, thumbnail: r.thumbnail }));

    let ordered = clean.slice(0, 14);
    try {
      const list = ordered.map((c, i) => `${i}: ${(c.title || 'photo').slice(0, 95)}`).join('\n');
      const pickRaw = await callGroqChat(
        [
          {
            role: 'system',
            content:
              'Pick up to 5 photo indices whose title cleanly matches the requested topic (prefer real high-quality scenes; avoid text graphics/watermarks/memes). Return ONLY JSON: {"best":[idx1, idx2, ...]}.',
          },
          { role: 'user', content: `Topic: ${topic}\nQuery: ${query}\nCandidates:\n${list}` },
        ],
        true
      );
      const parsed = JSON.parse(pickRaw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim()) as {
        best?: number[];
      };
      if (Array.isArray(parsed.best) && parsed.best.length > 0) {
        const chosen = parsed.best
          .filter((i) => Number.isInteger(i) && i >= 0 && i < ordered.length)
          .map((i) => ordered[i]);
        if (chosen.length > 0) {
          const rest = ordered.filter((x) => !chosen.includes(x));
          const rotatedChosen = [...chosen].sort(() => Math.random() - 0.5);
          ordered = [...rotatedChosen, ...rest];
        }
      }
    } catch {
      // Keep default DDG ranking
    }
    return ordered.map((r) => ({ title: r.title || '', image: r.image, thumbnail: r.thumbnail }));
  } catch {
    return [];
  }
}

async function searchWikipediaPhotos(query: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=8&prop=pageimages&pithumbsize=960&format=json`,
      {
        headers: { 'User-Agent': 'NexusAIManager/1.0 (https://nexus-1nns.onrender.com)' },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
    };
    return Object.values(data.query?.pages ?? {})
      .map((p) => p.thumbnail?.source)
      .filter((u): u is string => Boolean(u && !/\.svg(\?|$)/i.test(u)));
  } catch {
    return [];
  }
}

async function findFreeTopicPhoto(
  topic: string,
  postContent = '',
  preset = 'professional'
): Promise<{ imageDataUrl: string; promptUsed: string; provider: 'free_openverse' }> {
  let primaryQuery = topic.trim();
  let secondaryQuery = topic.trim();

  try {
    const raw = await callGroqChat(
      [
        {
          role: 'system',
          content:
            'Convert any Uzbek/Russian/English post topic into two crisp 2-4 word English visual photography search queries (concrete subjects, NO abstract words). Return ONLY JSON: {"primary":"...","secondary":"..."}. Examples: "pishiriq" -> {"primary":"fresh bakery pastries","secondary":"homemade baked cake"}; "motivatsiya" -> {"primary":"sunrise mountain climber","secondary":"focused workspace notebook"}; "dasturlash" -> {"primary":"software developer laptop code","secondary":"modern tech workspace"}.',
        },
        {
          role: 'user',
          content: `Topic: ${topic}\nStyle: ${preset}\nPost excerpt: ${postContent.slice(0, 260)}`,
        },
      ],
      true
    );
    const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as { primary?: string; secondary?: string };
    if (parsed.primary?.trim()) primaryQuery = parsed.primary.trim();
    if (parsed.secondary?.trim()) secondaryQuery = parsed.secondary.trim();
  } catch {
    // Keep original topic if Groq keyword extraction fails
  }

  const queries = Array.from(
    new Set([primaryQuery, secondaryQuery, topic.trim()].map((q) => q.trim()).filter(Boolean))
  );

  // 1. DuckDuckGo image search + fast Bing CDN thumbnails (broadest topic coverage)
  for (const q of queries.slice(0, 2)) {
    const ddgHits = await searchDuckDuckGoPhotos(q, topic);
    for (const hit of ddgHits.slice(0, 6)) {
      for (const u of [hit.image, hit.thumbnail].filter((x): x is string => Boolean(x))) {
        const dataUrl = await fetchValidImageDataUrl(u, 6000);
        if (dataUrl) {
          return { imageDataUrl: dataUrl, promptUsed: q, provider: 'free_openverse' };
        }
      }
    }
  }

  // 2. Wikipedia PageImages (reliable Wikimedia CDN)
  for (const q of queries) {
    const wikiUrls = await searchWikipediaPhotos(q);
    for (const u of wikiUrls.slice(0, 5)) {
      const dataUrl = await fetchValidImageDataUrl(u, 6000, {
        'User-Agent': 'NexusAIManager/1.0 (https://nexus-1nns.onrender.com)',
      });
      if (dataUrl) {
        return { imageDataUrl: dataUrl, promptUsed: q, provider: 'free_openverse' };
      }
    }
  }

  // 3. Openverse fallback (without extension filter so index stays fast)
  for (const q of queries.slice(0, 2)) {
    try {
      const apiUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&category=photograph&mature=false&page_size=12`;
      const searchRes = await fetch(apiUrl, {
        headers: { 'User-Agent': 'NexusAIManager/1.0 (https://nexus-1nns.onrender.com)' },
        signal: AbortSignal.timeout(7000),
      });
      if (!searchRes.ok) continue;
      const data = (await searchRes.json()) as {
        results?: Array<{ id?: string; url?: string; thumbnail?: string; mature?: boolean }>;
      };
      for (const picked of (data.results ?? []).filter((i) => !i.mature).slice(0, 5)) {
        const urlsToTry = [
          picked.thumbnail || (picked.id ? `https://api.openverse.org/v1/images/${picked.id}/thumb/` : null),
          picked.url && !/\.svg(\?|$)/i.test(picked.url) ? picked.url : null,
        ].filter((u): u is string => Boolean(u));
        for (const u of urlsToTry) {
          const dataUrl = await fetchValidImageDataUrl(u, 6000);
          if (dataUrl) {
            return { imageDataUrl: dataUrl, promptUsed: q, provider: 'free_openverse' };
          }
        }
      }
    } catch {
      // Try next query
    }
  }

  throw new Error('Mavzuga mos rasm topib bo‘lmadi. Boshqa mavzu bilan urinib ko‘ring.');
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

async function transcribeWithGroq(audioBuffer: ArrayBuffer, filename: string): Promise<string> {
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
    form.append('file', new Blob([audioBuffer], { type: 'audio/ogg' }), filename);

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

interface OwnerProfile {
  id: number;
  role: 'owner1' | 'owner2' | 'stranger';
  authorized: boolean;
  fullName: string | null;
  username: string | null;
  bio: string | null;
  avatarUrl: string | null;
  profileSource: 'telegram_api' | 'telegram_message' | 'env_slot' | 'none';
}

const ownerProfileCache = new Map<number, OwnerProfile>();
const avatarBinaryCache = new Map<number, { data: Buffer; contentType: string; expiresAt: number }>();

function getConfiguredOwners(): { owner1: number; owner2: number; allowed: Set<number> } {
  const owner1 = Number(process.env.OWNER_ID_1 || 0);
  const owner2 = Number(process.env.OWNER_ID_2 || 0);
  const allowed = new Set<number>(
    [owner1, owner2].filter((id) => Number.isInteger(id) && id > 0)
  );
  return { owner1, owner2, allowed };
}

function getOwnerRole(telegramId: number): 'owner1' | 'owner2' | 'stranger' {
  const { owner1, owner2 } = getConfiguredOwners();
  if (owner1 > 0 && telegramId === owner1) return 'owner1';
  if (owner2 > 0 && telegramId === owner2) return 'owner2';
  return 'stranger';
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

async function resolveTelegramOwnerProfile(telegramId: number): Promise<OwnerProfile> {
  const role = getOwnerRole(telegramId);
  const authorized = role !== 'stranger';
  const cached = ownerProfileCache.get(telegramId);
  const token = process.env.BOT_TOKEN?.trim();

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
    return { ...cached, role, authorized };
  }

  return {
    id: telegramId,
    role,
    authorized,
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

const RUNTIME_STATE_FILE = path.resolve(process.cwd(), '.nexus_runtime_state.json');
const connectedChannels = new Map<number, ConnectedChannel>();
const publishedPostLocks = new Set<number>();
const channelStatsHistory = new Map<number, ChartPoint[]>();
const channelPostCounts = new Map<number, number>();
const ownerBotStartedMap = new Map<number, boolean>();
let lastDailyMorningReportDate: string | null = null;
let globalStopAll = false;
let botLanguage: BotLang = 'uz';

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

function loadRuntimeChannels(): void {
  try {
    if (!fs.existsSync(RUNTIME_STATE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(RUNTIME_STATE_FILE, 'utf-8')) as {
      channels?: ConnectedChannel[];
      statsHistory?: Record<string, ChartPoint[]>;
      postCounts?: Record<string, number>;
      lastDailyMorningReportDate?: string | null;
      globalStopAll?: boolean;
      botLanguage?: BotLang;
    };
    for (const ch of raw.channels ?? []) {
      if (typeof ch.chatId === 'number') {
        connectedChannels.set(ch.chatId, ch);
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
  } catch {
    // Ignore corrupted cache file
  }
}

function saveRuntimeChannels(): void {
  try {
    const statsHistoryObj: Record<string, ChartPoint[]> = {};
    for (const [cid, points] of channelStatsHistory.entries()) {
      statsHistoryObj[String(cid)] = points.slice(-30);
    }
    const postCountsObj: Record<string, number> = {};
    for (const [cid, cnt] of channelPostCounts.entries()) {
      postCountsObj[String(cid)] = cnt;
    }
    const payload = {
      channels: Array.from(connectedChannels.values()),
      statsHistory: statsHistoryObj,
      postCounts: postCountsObj,
      lastDailyMorningReportDate,
      globalStopAll,
      botLanguage,
    };
    fs.writeFileSync(RUNTIME_STATE_FILE, JSON.stringify(payload, null, 2), 'utf-8');
  } catch {
    // Non-fatal
  }
}

loadRuntimeChannels();

const BOT_COMMANDS_BY_LANG: Record<BotLang, Array<{ command: string; description: string }>> = {
  uz: [
    { command: 'start', description: 'Asosiy menyu va veb-ilovani ochish' },
    { command: 'help', description: 'Barcha buyruqlar va namunalar ro‘yxati' },
    { command: 'hisobot', description: 'Kunlik statistika va grafik PNG olish' },
    { command: 'post', description: 'Mavzu bo‘yicha kanal postini yaratish' },
    { command: 'kanal', description: 'Ulangan Telegram kanallarni ko‘rish' },
    { command: 'connect', description: 'Kanalni ulash (/connect @kanal)' },
    { command: 'reja', description: 'Bugungi kunlik reja tuzish' },
    { command: 'til', description: 'Bot va hisobot tilini tanlash (UZ/RU/EN)' },
  ],
  ru: [
    { command: 'start', description: 'Главное меню и веб-панель' },
    { command: 'help', description: 'Список всех команд и примеры' },
    { command: 'hisobot', description: 'Ежедневная статистика и график PNG' },
    { command: 'post', description: 'Создать пост для канала по теме' },
    { command: 'kanal', description: 'Показать подключённые каналы' },
    { command: 'connect', description: 'Подключить канал (/connect @канал)' },
    { command: 'reja', description: 'Составить план на сегодня' },
    { command: 'til', description: 'Язык бота и отчётов (UZ/RU/EN)' },
  ],
  en: [
    { command: 'start', description: 'Main menu & web console' },
    { command: 'help', description: 'Command list & usage examples' },
    { command: 'hisobot', description: 'Daily channel stats & PNG chart' },
    { command: 'post', description: 'Draft a channel post from a topic' },
    { command: 'kanal', description: 'View connected Telegram channels' },
    { command: 'connect', description: 'Connect a channel (/connect @channel)' },
    { command: 'reja', description: 'Plan today’s schedule' },
    { command: 'til', description: 'Choose bot & report language (UZ/RU/EN)' },
  ],
};

async function syncBotCommands(token: string, lang: BotLang): Promise<void> {
  try {
    await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: BOT_COMMANDS_BY_LANG[lang],
      }),
    });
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
    connectedAt: new Date().toISOString(),
  };
  connectedChannels.set(ch.chatId, ch);
  saveRuntimeChannels();
  return ch;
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

async function buildChannelReportChart(
  token: string,
  channel: ConnectedChannel,
  lang: BotLang = botLanguage
): Promise<{ png: Buffer; caption: string; subscribers: number; delta: number }> {
  let subscribers = 0;
  try {
    const mcRes = await fetch(`https://api.telegram.org/bot${token}/getChatMemberCount`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: channel.chatId }),
    });
    const mcData = (await mcRes.json()) as { ok: boolean; result?: number };
    if (mcData.ok && typeof mcData.result === 'number') {
      subscribers = mcData.result;
    }
  } catch {
    // Keep 0 if transient API failure
  }

  const { dateStr } = getTashkentClock();
  const totalBotPosts = channelPostCounts.get(channel.chatId) ?? 0;
  const existingHist = [...(channelStatsHistory.get(channel.chatId) ?? [])];
  const prevSnapshot = existingHist.filter((p) => p.date < dateStr).at(-1);
  const delta = prevSnapshot ? subscribers - prevSnapshot.subscribers : 0;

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

  const activeChannels = Array.from(connectedChannels.values()).filter((c) => c.connected);
  if (activeChannels.length === 0) {
    const noChannelText =
      reportLang === 'ru'
        ? '📊 <b>Статистика каналов</b>\n\n' +
          'Пока нет подключённого Telegram-канала. Добавьте бота администратором канала и подключите ссылку через сайт или командой <code>/connect @канал</code> — тогда каждый день в 07:00 вы будете получать статистику и PNG-график.'
        : reportLang === 'en'
          ? '📊 <b>Channel Statistics</b>\n\n' +
            'No Telegram channel is connected yet. Add the bot as a channel admin and connect it from the website or with <code>/connect @channel</code> to receive daily 07:00 stats and PNG charts.'
          : '📊 <b>Kanal statistikasi</b>\n\n' +
            'Hozircha ulangan Telegram kanal yo‘q. Botni kanalingizga admin qilib, saytdan kanal havolasini ulang yoki <code>/connect @kanal</code> yuboring — shunda har kuni soat 07:00 da kanal statistikasi va grafik rasmi avtomatik keladi.';

    await notifyOwners(token, reachableOwners, noChannelText);
    return { ownersNotified, channelsReported: 0, skippedOwnerIds, language: reportLang };
  }

  let channelsReported = 0;
  for (const ch of activeChannels) {
    try {
      const report = await buildChannelReportChart(token, ch, reportLang);
      channelsReported += 1;
      for (const oid of reachableOwners) {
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
    '• <code>/til</code> — Bot va 07:00 hisobot tilini tanlash (UZ / RU / EN)'
  );
}

function startTelegramBridgeIfConfigured(): { active: boolean; ownersConfigured: number } {
  const rawToken = process.env.BOT_TOKEN?.trim();
  const { owner1, owner2, allowed: allowedOwners } = getConfiguredOwners();

  if (!rawToken || allowedOwners.size === 0) {
    return { active: false, ownersConfigured: allowedOwners.size };
  }
  const token: string = rawToken;

  if (owner1 > 0) void resolveTelegramOwnerProfile(owner1);
  if (owner2 > 0) void resolveTelegramOwnerProfile(owner2);
  void syncBotCommands(token, botLanguage);

  const rawWebAppEnv = process.env.WEB_APP_URL?.trim();
  const rawRenderEnv = process.env.RENDER_EXTERNAL_URL?.trim();
  const appUrl =
    (rawWebAppEnv && rawWebAppEnv !== 'MY_APP_URL' ? rawWebAppEnv : null) ||
    rawRenderEnv ||
    'https://nexus-1nns.onrender.com';

  void fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      menu_button: {
        type: 'web_app',
        text: '🌐 Ilovani ochish',
        web_app: { url: appUrl },
      },
    }),
  }).catch(() => {});

  const ownerHistories = new Map<number, Array<{ role: 'user' | 'assistant'; content: string }>>();
  const botPendingDrafts = new Map<string, { topic: string; content: string; imageDataUrl?: string | null }>();
  let offset = 0;

  async function tgCall(method: string, payload: Record<string, unknown>) {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return (await res.json()) as { ok: boolean; result?: unknown };
  }

  async function pollLoop() {
    const allowedUpdates = encodeURIComponent(
      JSON.stringify(['message', 'my_chat_member', 'callback_query'])
    );
    while (true) {
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${token}/getUpdates?timeout=25&offset=${offset}&allowed_updates=${allowedUpdates}`
        );
        const data = (await res.json()) as {
          ok: boolean;
          result?: Array<{
            update_id: number;
            my_chat_member?: {
              chat: { id: number; type: string; title?: string; username?: string };
              new_chat_member: { status: string; can_post_messages?: boolean };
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

        if (data.ok && Array.isArray(data.result)) {
          for (const upd of data.result) {
            offset = upd.update_id + 1;

            if (upd.callback_query) {
              const cb = upd.callback_query;
              if (!allowedOwners.has(cb.from.id)) {
                await tgCall('answerCallbackQuery', {
                  callback_query_id: cb.id,
                  text: '⛔ Ruxsat yo‘q.',
                  show_alert: true,
                });
                continue;
              }
              ownerBotStartedMap.set(cb.from.id, true);
              await tgCall('answerCallbackQuery', { callback_query_id: cb.id });
              const chatId = cb.message?.chat.id ?? cb.from.id;
              const cbData = cb.data ?? '';

              if (cbData.startsWith('lang:')) {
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
                const activeCh = Array.from(connectedChannels.values()).filter((c) => c.connected);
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
                    text: '⚠️ Hozircha ulangan kanal yo‘q. Avval /connect @kanal orqali kanal ulang.',
                  });
                  continue;
                }
                try {
                  const targetCh = activeCh[0];
                  const published = await sendChannelPost(token, targetCh.chatId, draft.content, draft.imageDataUrl ?? null);
                  botPendingDrafts.delete(draftKey);
                  const linkPart = published.link ? `\n🔗 ${published.link}` : '';
                  await notifyOwners(
                    token,
                    Array.from(allowedOwners),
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

              if (cbData === 'cmd:hisobot') {
                await sendMorningGreetingAndStats(token, Array.from(allowedOwners), {
                  respectStopAll: false,
                  language: botLanguage,
                });
                continue;
              }

              if (cbData === 'cmd:til') {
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

            // Auto-detect when bot is added/removed as channel or group administrator
            if (
              upd.my_chat_member &&
              (upd.my_chat_member.chat.type === 'channel' ||
                upd.my_chat_member.chat.type === 'supergroup' ||
                upd.my_chat_member.chat.type === 'group')
            ) {
              const cm = upd.my_chat_member;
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
                Array.from(allowedOwners),
                ch.connected
                  ? `📢 <b>Kanal avtomatik ulandi!</b>\nNomi: <b>${ch.title}</b>\nID: <code>${ch.chatId}</code>\nEndi tasdiqlangan postlar shu kanalga joylanadi.`
                  : `⚠️ <b>Kanal uzildi:</b> ${ch.title} (<code>${ch.chatId}</code>)`
              );
              continue;
            }

            const msg = upd.message;
            if (!msg || msg.chat.type !== 'private' || !msg.from) continue;

            const userId = msg.from.id;
            if (!allowedOwners.has(userId)) {
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: '⛔ Kirish taqiqlangan! NEXUS AI MANAGER faqat rasmiy OWNER foydalanuvchilar uchun ishlaydi.',
              });
              continue;
            }

            ownerBotStartedMap.set(userId, true);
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

            // Auto-connect forwarded channel/group post
            const fwdChat = msg.forward_origin?.chat || msg.forward_from_chat;
            if (
              fwdChat &&
              (fwdChat.type === 'channel' || fwdChat.type === 'supergroup' || fwdChat.type === 'group')
            ) {
              try {
                const connected = await connectChannelByIdentifier(token, fwdChat.id);
                await notifyOwners(
                  token,
                  Array.from(allowedOwners),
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
                  text = await transcribeWithGroq(buf, 'voice.ogg');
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
                  Array.from(allowedOwners),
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
              const list = Array.from(connectedChannels.values()).filter((c) => c.connected);
              if (list.length === 0) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: '📭 Hozircha ulangan Telegram kanal yo‘q.\nUlash uchun: <code>/connect https://t.me/kanal_nomi</code>',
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
                const activeCh = Array.from(connectedChannels.values()).filter((c) => c.connected);
                const { systemInstruction, prompt } = buildTelegramPostInstructions(
                  botLanguage,
                  'professional',
                  cmdArg,
                  activeCh[0]?.title
                );
                const generated = await generateUnifiedReply(systemInstruction, prompt);
                let topicImageDataUrl: string | null = null;
                try {
                  const imgRes = await generateTopicImage(cmdArg, generated.reply, 'professional');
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
              await sendMorningGreetingAndStats(token, Array.from(allowedOwners), {
                respectStopAll: false,
                language: botLanguage,
              });
              continue;
            }

            if (cmdName === '/start' || text === '🏠 BOSH MENYU') {
              const ownerLabel = 'OWNER #1';
              const profileLine = senderName
                ? `${ownerLabel} · ${senderName}${msg.from.username ? ` (@${msg.from.username})` : ''}`
                : ownerLabel;
              const startText =
                botLanguage === 'ru'
                  ? '🤖 <b>NEXUS AI MANAGER</b>\n\n' +
                    `👑 <b>${profileLine}</b>\n` +
                    '💬 Общайтесь со мной прямо здесь или откройте сайт кнопкой ниже!\n\n' +
                    '☀️ Каждый день в <b>07:00</b> (Ташкент) бот отправляет обоим владельцам приветствие, статистику и PNG-график.\n' +
                    '⌨️ Введите <code>/</code> для списка команд (/help, /hisobot, /post, /connect, /til).'
                  : botLanguage === 'en'
                    ? '🤖 <b>NEXUS AI MANAGER</b>\n\n' +
                      `👑 <b>${profileLine}</b>\n` +
                      '💬 Chat with me here or open the web console below!\n\n' +
                      '☀️ Every day at <b>07:00</b> (Tashkent), both owners receive a morning greeting, channel stats, and PNG chart.\n' +
                      '⌨️ Type <code>/</code> to view all commands (/help, /hisobot, /post, /connect, /til).'
                    : '🤖 <b>NEXUS AI MANAGER</b>\n\n' +
                      `👑 <b>${profileLine}</b>\n` +
                      '💬 Men bilan shu yerda gaplashishingiz yoki quyidagi tugma orqali saytni ochishingiz mumkin!\n\n' +
                      '☀️ Har kuni soat <b>07:00</b> da (Toshkent vaqti) ikkala OWNER ga ham tonggi salomlashuv, kanal statistikasi va grafik rasmi avtomatik keladi.\n' +
                      '⌨️ Yozish joyiga <code>/</code> qo‘ysangiz barcha buyruqlar namunasi chiqadi (/help, /hisobot, /post, /connect, /til).';

              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: startText,
                parse_mode: 'HTML',
                disable_web_page_preview: true,
                reply_markup: {
                  inline_keyboard: [
                    [{ text: '📱 ILOVANI OCHISH (Telegram ichida)', web_app: { url: appUrl } }],
                    [{ text: '🌐 Brauzerda ochish', url: appUrl }],
                    [
                      { text: '📊 Bugungi hisobot', callback_data: 'cmd:hisobot' },
                      { text: '🌐 Til / Language', callback_data: 'cmd:til' },
                    ],
                  ],
                },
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

            const history = ownerHistories.get(userId) ?? [];
            try {
              const chatSysPrompt =
                botLanguage === 'ru'
                  ? 'Ты NEXUS AI MANAGER — личный AI-ассистент и дружелюбный собеседник OWNER. Отвечай естественно и тепло.'
                  : botLanguage === 'en'
                    ? 'You are NEXUS AI MANAGER — the personal AI assistant and friendly companion of OWNER. Reply naturally and warmly.'
                    : "Sen NEXUS AI MANAGER — OWNER ning shaxsiy AI yordamchisi va do'stona suhbatdoshisan. Tabiiy va samimiy o'zbek tilida javob ber.";
              const { reply } = await generateUnifiedReply(
                chatSysPrompt,
                text,
                history
              );
              history.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
              ownerHistories.set(userId, history.slice(-16));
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
    const { dateStr, hour, minute } = getTashkentClock();
    if (hour === 7 && minute <= 15 && lastDailyMorningReportDate !== dateStr) {
      lastDailyMorningReportDate = dateStr;
      saveRuntimeChannels();
      await sendMorningGreetingAndStats(token, Array.from(allowedOwners), {
        respectStopAll: true,
        language: botLanguage,
      });
    }
  };

  setInterval(() => {
    void checkDailyMorningSchedule().catch((err) => {
      console.error('07:00 daily morning schedule error:', err);
    });
  }, 20000);
  void checkDailyMorningSchedule();

  void pollLoop();
  return { active: true, ownersConfigured: allowedOwners.size };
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const bridgeStatus = startTelegramBridgeIfConfigured();

  app.get('/api/studio/provider', async (_req: Request, res: Response) => {
    const groqKey = getGroqApiKey();
    if (!groqKey) {
      res.json({
        activeProvider: 'none',
        model: null,
        telegramBotActive: bridgeStatus.active,
        ownersConfigured: bridgeStatus.ownersConfigured,
      });
      return;
    }
    const { chatModels } = await discoverGroqModels(groqKey);
    res.json({
      activeProvider: 'groq',
      model: resolvedActiveChatModel || chatModels[0] || DEFAULT_GROQ_CHAT_MODEL,
      availableModels: chatModels.slice(0, 8),
      telegramBotActive: bridgeStatus.active,
      ownersConfigured: bridgeStatus.ownersConfigured,
    });
  });

  app.get('/api/studio/owners', async (_req: Request, res: Response) => {
    const { owner1, owner2 } = getConfiguredOwners();
    const p1 = owner1 > 0 ? await resolveTelegramOwnerProfile(owner1) : null;
    const p2 = owner2 > 0 ? await resolveTelegramOwnerProfile(owner2) : null;
    res.json({
      owner1: p1,
      owner2: p2,
    });
  });

  app.post('/api/studio/identify-owner', async (req: Request, res: Response) => {
    const rawId = Number(req.body?.telegramId);
    if (!Number.isInteger(rawId) || rawId <= 0) {
      res.status(400).json({ error: 'To‘g‘ri Telegram raqamli ID kiriting.' });
      return;
    }
    const profile = await resolveTelegramOwnerProfile(rawId);
    res.json(profile);
  });

  app.get('/api/studio/owner-avatar/:telegramId', async (req: Request, res: Response) => {
    const telegramId = Number(req.params.telegramId);
    const token = process.env.BOT_TOKEN?.trim();
    if (!token || !Number.isInteger(telegramId) || telegramId <= 0) {
      res.status(404).end();
      return;
    }
    const photo = await fetchTelegramProfilePhoto(token, telegramId);
    if (!photo) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', photo.contentType);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(photo.data);
  });

  app.get('/api/studio/channels', (_req: Request, res: Response) => {
    const list = Array.from(connectedChannels.values()).filter((c) => c.connected);
    res.json({ channels: list });
  });

  app.get('/api/studio/bot-settings', (_req: Request, res: Response) => {
    const { owner1, owner2 } = getConfiguredOwners();
    res.json({
      botLanguage,
      owner1Id: owner1 > 0 ? owner1 : null,
      owner2Id: owner2 > 0 ? owner2 : null,
      owner1Started: owner1 > 0 ? ownerBotStartedMap.get(owner1) ?? null : null,
      owner2Started: owner2 > 0 ? ownerBotStartedMap.get(owner2) ?? null : null,
    });
  });

  app.post('/api/studio/bot-settings', async (req: Request, res: Response) => {
    const nextLang = normalizeBotLang(req.body?.botLanguage);
    botLanguage = nextLang;
    saveRuntimeChannels();
    const token = process.env.BOT_TOKEN?.trim();
    if (token) {
      await syncBotCommands(token, nextLang);
    }
    res.json({ ok: true, botLanguage });
  });

  app.post('/api/studio/channels/connect', async (req: Request, res: Response) => {
    const token = process.env.BOT_TOKEN?.trim();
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
      const { allowed } = getConfiguredOwners();
      if (allowed.size > 0) {
        void notifyOwners(
          token,
          Array.from(allowed),
          `📢 <b>Kanal ulandi:</b> ${channel.title} (<code>${channel.chatId}</code>)`
        );
      }
      res.json({ channel });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Kanalni ulab bo‘lmadi.' });
    }
  });

  app.delete('/api/studio/channels/:chatId', (req: Request, res: Response) => {
    const chatId = Number(req.params.chatId);
    const existing = connectedChannels.get(chatId);
    if (existing) {
      connectedChannels.set(chatId, { ...existing, connected: false });
      saveRuntimeChannels();
    }
    res.json({ ok: true });
  });

  app.post('/api/studio/stop-all', (req: Request, res: Response) => {
    globalStopAll = Boolean(req.body?.stopAll);
    saveRuntimeChannels();
    res.json({ ok: true, stopAll: globalStopAll });
  });

  app.post('/api/studio/send-daily-report', async (req: Request, res: Response) => {
    const token = process.env.BOT_TOKEN?.trim();
    const { allowed } = getConfiguredOwners();
    if (!token || allowed.size === 0) {
      res.status(400).json({ error: 'BOT_TOKEN yoki OWNER_ID_1 / OWNER_ID_2 sozlanmagan.' });
      return;
    }
    if (req.body?.approvedByRole === 'stranger') {
      res.status(403).json({ error: 'Ruxsat berilmagan.' });
      return;
    }
    const requestedLang = req.body?.language ? normalizeBotLang(req.body.language) : botLanguage;
    try {
      const result = await sendMorningGreetingAndStats(token, Array.from(allowed), {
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

  app.post('/api/studio/publish-post', async (req: Request, res: Response) => {
    const token = process.env.BOT_TOKEN?.trim();
    if (!token) {
      res.status(400).json({ error: 'BOT_TOKEN sozlanmagan. Settings → Secrets da BOT_TOKEN kiriting.' });
      return;
    }

    const { postId, channelId, content, approvedByRole, scheduledAt, imageDataUrl } = req.body ?? {};
    if (approvedByRole === 'stranger') {
      res.status(403).json({ error: 'Ruxsat berilmagan: faqat rasmiy OWNER tasdiqlashi mumkin.' });
      return;
    }

    const numChannelId = Number(channelId);
    const numPostId = Number(postId);
    const cleanContent = String(content ?? '').trim();
    const cleanImage = typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/') ? imageDataUrl : null;
    const { allowed } = getConfiguredOwners();

    if (!Number.isInteger(numChannelId) || numChannelId === 0) {
      res.status(400).json({ error: 'Avval yuqoridan Telegram kanalni ulang yoki tanlang.' });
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

    if (scheduledAt) {
      const rawTime = String(scheduledAt).trim();
      const isoCandidate = rawTime.includes('T')
        ? rawTime
        : `${rawTime.replace(' ', 'T')}:00+05:00`;
      const targetMs = Date.parse(isoCandidate);
      if (Number.isNaN(targetMs)) {
        res.status(400).json({ error: 'Vaqt formati noto‘g‘ri (masalan: 2026-12-13 18:00).' });
        return;
      }
      const delayMs = targetMs - Date.now();
      if (delayMs <= 0) {
        res.status(400).json({ error: 'Rejalashtirish vaqti kelajakda bo‘lishi kerak.' });
        return;
      }
      if (Number.isInteger(numPostId)) {
        publishedPostLocks.add(numPostId);
      }
      const ch = connectedChannels.get(numChannelId);
      const chTitle = ch?.title || String(numChannelId);

      setTimeout(() => {
        void sendChannelPost(token, numChannelId, cleanContent, cleanImage)
          .then(async (pubRes) => {
            if (allowed.size > 0) {
              const linkPart = pubRes.link ? `\n🔗 ${pubRes.link}` : '';
              await notifyOwners(
                token,
                Array.from(allowed),
                `✅ <b>Rejalashtirilgan post joylandi!</b>\n📢 Kanal: <b>${chTitle}</b>${linkPart}`
              );
            }
          })
          .catch((err) => {
            console.error('Scheduled publish error:', err);
          });
      }, Math.min(delayMs, 2147483647));

      const notifyResult =
        allowed.size > 0
          ? await notifyOwners(
              token,
              Array.from(allowed),
              `⏰ <b>Post rejalashtirildi</b>\n📢 Kanal: <b>${chTitle}</b>\n🕒 Vaqt: <code>${rawTime}</code>`
            )
          : { notified: 0, skippedOwnerIds: [] as number[] };

      res.json({
        ok: true,
        scheduled: true,
        scheduledFor: rawTime,
        channelTitle: chTitle,
        ownersNotified: notifyResult.notified,
        skippedOwnerIds: notifyResult.skippedOwnerIds,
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
        allowed.size > 0
          ? await notifyOwners(
              token,
              Array.from(allowed),
              `✅ <b>Kanalga yangi post joylandi!</b>\n📢 Kanal: <b>${chTitle}</b>${linkPart}`
            )
          : { notified: 0, skippedOwnerIds: [] as number[] };

      res.json({
        ok: true,
        scheduled: false,
        messageId: result.messageId,
        link: result.link,
        channelTitle: chTitle,
        ownersNotified: notifyResult.notified,
        skippedOwnerIds: notifyResult.skippedOwnerIds,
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

  app.get('/api/project/tree', (_req: Request, res: Response) => {
    const tree = buildFileTree(PROJECT_ROOT);
    res.json({ root: 'nexus_ai_manager', tree });
  });

  app.get('/api/project/file', (req: Request, res: Response) => {
    const rel = typeof req.query.path === 'string' ? req.query.path : '';
    const safePath = resolveSafeProjectPath(rel);
    if (!safePath || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.status(404).json({ error: 'Fayl topilmadi.' });
      return;
    }
    const content = fs.readFileSync(safePath, 'utf-8');
    res.json({ path: rel, content, bytes: Buffer.byteLength(content, 'utf-8') });
  });

  app.get('/api/project/download', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      addDirToZip(zip, PROJECT_ROOT, 'nexus_ai_manager');
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="nexus_ai_manager.zip"');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'ZIP arxivini yaratishda xatolik yuz berdi.' });
    }
  });

  app.post('/api/studio/generate-post', async (req: Request, res: Response) => {
    const {
      preset = 'professional',
      topic = '',
      channelTitle = '',
      channelTopic = '',
      language = 'uz',
    } = req.body ?? {};
    const cleanTopic = String(topic).trim();
    if (!cleanTopic) {
      res.status(400).json({ error: 'Mavzu matnini kiriting.' });
      return;
    }

    const postLang = normalizeBotLang(language);
    const { systemInstruction, prompt } = buildTelegramPostInstructions(
      postLang,
      String(preset),
      cleanTopic,
      channelTitle ? String(channelTitle) : undefined
    );
    const extraTopicNote = channelTopic ? `\nChannel focus: ${channelTopic}` : '';

    try {
      const result = await generateUnifiedReply(systemInstruction, `${prompt}${extraTopicNote}`);
      res.json({ content: result.reply, provider: result.provider, language: postLang });
    } catch (err) {
      const status = err instanceof GroqApiError ? err.status : 500;
      const message = err instanceof Error ? err.message : 'AI xatosi';
      res.status(status).json({ error: message });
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

  app.post('/api/studio/voice-intent', async (req: Request, res: Response) => {
    const { transcript = '' } = req.body ?? {};
    if (!String(transcript).trim()) {
      res.status(400).json({ error: 'Ovozli buyruq matnini kiriting.' });
      return;
    }

    try {
      const raw = await callGroqChat(
        [
          {
            role: 'system',
            content:
              'Ovozli buyruqni tahlil qil va faqat JSON qaytar: {"intent":"string","requiresConfirmation":boolean,"summary":"string","topic":"string","scheduledTime":"string"}.',
          },
          { role: 'user', content: `Ovozli buyruq: "${transcript}"` },
        ],
        true
      );
      const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
      try {
        res.json(JSON.parse(cleaned));
      } catch {
        res.json({
          intent: 'chat',
          requiresConfirmation: false,
          summary: cleaned || String(transcript),
          topic: String(transcript),
          scheduledTime: '',
        });
      }
    } catch (err) {
      const status = err instanceof GroqApiError ? err.status : 500;
      const msg = err instanceof Error ? err.message : 'Intent tahlil xatosi';
      res.status(status).json({ error: msg });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API yo‘li topilmadi.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Server xatosi';
    res.status(500).json({ error: msg });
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
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXUS AI MANAGER console listening on http://localhost:${PORT}`);
  });
}

startServer();
