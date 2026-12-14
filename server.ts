import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { createChannelStatsChartPng, type ChartPoint } from './serverCharts.ts';

const PORT = 3000;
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

async function findFreeTopicPhoto(
  topic: string,
  postContent = '',
  preset = 'professional'
): Promise<{ imageDataUrl: string; promptUsed: string; provider: 'free_openverse' }> {
  let primaryQuery = topic.trim();
  let secondaryQuery = 'minimalist aesthetic';

  try {
    const raw = await callGroqChat(
      [
        {
          role: 'system',
          content:
            'Convert any Uzbek/Russian/English post topic into two short English photo search queries for stock photography. Return ONLY JSON: {"primary":"2-3 concrete visual words","secondary":"1-2 broader words"}. Example for "shirinlik haqida": {"primary":"chocolate cake pastry","secondary":"bakery dessert"}.',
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
    new Set([primaryQuery, secondaryQuery, 'modern aesthetic photography'].map((q) => q.trim()).filter(Boolean))
  );

  for (const q of queries) {
    try {
      const apiUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&mature=false&page_size=15`;
      const searchRes = await fetch(apiUrl, {
        headers: { 'User-Agent': 'NexusAIManager/1.0' },
        signal: AbortSignal.timeout(10000),
      });
      if (!searchRes.ok) continue;
      const data = (await searchRes.json()) as {
        results?: Array<{ id?: string; url?: string; thumbnail?: string; mature?: boolean }>;
      };
      const candidates = (data.results ?? []).filter(
        (item) => !item.mature && item.id && (item.thumbnail || (item.url && !/\.svg(\?|$)/i.test(item.url)))
      );
      if (candidates.length === 0) continue;

      // Shuffle top candidates so "Regenerate" returns fresh topic photos
      const pool = candidates.slice(0, 10).sort(() => Math.random() - 0.5);

      for (const picked of pool.slice(0, 4)) {
        const urlsToTry = [
          picked.url && !/\.svg(\?|$)/i.test(picked.url) ? picked.url : null,
          picked.thumbnail || (picked.id ? `https://api.openverse.org/v1/images/${picked.id}/thumb/` : null),
        ].filter((u): u is string => Boolean(u));

        for (const imgUrl of urlsToTry) {
          try {
            const imgRes = await fetch(imgUrl, {
              headers: { 'User-Agent': 'NexusAIManager/1.0' },
              signal: AbortSignal.timeout(7000),
            });
            if (!imgRes.ok) continue;
            const ct = (imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
            if (!ct.startsWith('image/') || ct.includes('svg')) continue;
            const buf = Buffer.from(await imgRes.arrayBuffer());
            if (buf.length < 3000 || buf.length > 4_000_000) continue;
            return {
              imageDataUrl: `data:${ct};base64,${buf.toString('base64')}`,
              promptUsed: q,
              provider: 'free_openverse',
            };
          } catch {
            // Try thumbnail or next candidate
          }
        }
      }
    } catch {
      // Try next query
    }
  }

  throw new Error('Mavzuga mos bepul rasm topib bo‘lmadi. Boshqa mavzu bilan urinib ko‘ring.');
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

const RUNTIME_STATE_FILE = path.resolve(process.cwd(), '.nexus_runtime_state.json');
const connectedChannels = new Map<number, ConnectedChannel>();
const publishedPostLocks = new Set<number>();
const channelStatsHistory = new Map<number, ChartPoint[]>();
const channelPostCounts = new Map<number, number>();
let lastDailyMorningReportDate: string | null = null;
let globalStopAll = false;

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
    };
    fs.writeFileSync(RUNTIME_STATE_FILE, JSON.stringify(payload, null, 2), 'utf-8');
  } catch {
    // Non-fatal
  }
}

loadRuntimeChannels();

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
  channel: ConnectedChannel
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
    `📊 <b>${channel.title}${channelHandle} — Kunlik Statistika</b>\n` +
    `📅 Sana: <code>${dateStr}</code> (07:00 Toshkent)\n\n` +
    `👥 Obunachilar soni: <b>${subscribers.toLocaleString('en-US')}</b> (${deltaText})\n` +
    `📝 Bot orqali chiqarilgan postlar: <b>${totalBotPosts}</b>\n\n` +
    `ℹ️ <i>Eslatma: Telegram Bot API post ko‘rishlari (views) va forwards sonini bermagani sababli sun’iy raqamlar ko‘rsatilmaydi.</i>`;

  return { png, caption, subscribers, delta };
}

async function sendMorningGreetingAndStats(
  token: string,
  ownerIds: number[],
  options: { respectStopAll?: boolean } = {}
): Promise<{ ownersNotified: number; channelsReported: number; skippedOwnerIds: number[] }> {
  if (options.respectStopAll && globalStopAll) {
    return { ownersNotified: 0, channelsReported: 0, skippedOwnerIds: [] };
  }

  const greetingText =
    '☀️ <b>XAYRLI TONG!</b>\n\n' +
    'Bugungi kuningiz omadli va barakali o‘tsin!\n\n' +
    '😊 Kayfiyatingiz qanday? Hol-ahvolingiz yaxshimi?\n' +
    '📋 Bugungi rejalaringiz bormi?\n\n' +
    '🤖 Men bugungi vazifalaringizda yordam berishga tayyorman.';

  const moodMarkup = {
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

  let ownersNotified = 0;
  const reachableOwners: number[] = [];
  const skippedOwnerIds: number[] = [];

  for (const oid of ownerIds) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: oid,
          text: greetingText,
          parse_mode: 'HTML',
          reply_markup: moodMarkup,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error_code?: number; description?: string };
      if (data.ok) {
        ownersNotified += 1;
        reachableOwners.push(oid);
      } else {
        skippedOwnerIds.push(oid);
      }
    } catch {
      skippedOwnerIds.push(oid);
    }
  }

  if (reachableOwners.length === 0) {
    return { ownersNotified: 0, channelsReported: 0, skippedOwnerIds };
  }

  const activeChannels = Array.from(connectedChannels.values()).filter((c) => c.connected);
  if (activeChannels.length === 0) {
    for (const oid of reachableOwners) {
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: oid,
          text:
            '📊 <b>Kanal statistikasi</b>\n\n' +
            'Hozircha ulangan Telegram kanal yo‘q. Botni kanalingizga admin qilib, saytdan kanal havolasini ulang yoki kanal postini forward qiling — shunda har kuni soat 07:00 da kanal statistikasi va grafik rasmi avtomatik keladi.',
          parse_mode: 'HTML',
        }),
      }).catch(() => {});
    }
    return { ownersNotified, channelsReported: 0, skippedOwnerIds };
  }

  let channelsReported = 0;
  for (const ch of activeChannels) {
    try {
      const report = await buildChannelReportChart(token, ch);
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

  return { ownersNotified, channelsReported, skippedOwnerIds };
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

  const appUrl =
    process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : 'https://ais-pre-bafw4hdja7hzq4xgrto54i-881705901240.asia-east1.run.app';

  const ownerHistories = new Map<number, Array<{ role: 'user' | 'assistant'; content: string }>>();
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
              message?: { chat: { id: number } };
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
              await tgCall('answerCallbackQuery', { callback_query_id: cb.id });
              const chatId = cb.message?.chat.id ?? cb.from.id;
              const cbData = cb.data ?? '';
              const moodPrompts: Record<string, string> = {
                'mood:good': "Bugun kayfiyatim juda yaxshi! Menga qisqa ilhomlantiruvchi va samarali kun tilagi aytib, bugungi kanal postlari bo'yicha yordam taklif qil.",
                'mood:neutral': "Kayfiyatim o'rtacha. Samimiy dalda berib, kunni yaxshi boshlashga yordam ber.",
                'mood:bad': "Bugun biroz kayfiyatim yo'q. Juda mehribon va samimiy do'stona so'zlar bilan ruhlantir, bosim qilma.",
                'mood:plans': "Bugungi rejalarimni tuzishga yordam ber va qisqacha tartib taklif qil.",
                'mood:chat': "Keling samimiy suhbatlashamiz! Menga iliq salomlashib, bugun nimalar haqida gaplashishni xohlashimni so'ra.",
              };
              if (cbData in moodPrompts) {
                try {
                  const { reply } = await generateUnifiedReply(
                    "Sen NEXUS AI MANAGER — OWNER ning samimiy shaxsiy yordamchisisan. Qisqa, iliq va tabiiy o'zbek tilida javob ber.",
                    moodPrompts[cbData]
                  );
                  await tgCall('sendMessage', { chat_id: chatId, text: reply.slice(0, 4000) });
                } catch {
                  await tgCall('sendMessage', {
                    chat_id: chatId,
                    text: '😊 Rahmat! Bugungi kuningiz unumli va barakali o‘tsin. Istagan vaqtda menga yozishingiz mumkin.',
                  });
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

              for (const oid of allowedOwners) {
                await tgCall('sendMessage', {
                  chat_id: oid,
                  text: ch.connected
                    ? `📢 <b>Kanal avtomatik ulandi!</b>\nNomi: <b>${ch.title}</b>\nID: <code>${ch.chatId}</code>\nEndi tasdiqlangan postlar shu kanalga joylanadi.`
                    : `⚠️ <b>Kanal uzildi:</b> ${ch.title} (<code>${ch.chatId}</code>)`,
                  parse_mode: 'HTML',
                });
              }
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
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `📢 <b>Kanal ulandi:</b> ${connected.title} (<code>${connected.chatId}</code>)`,
                  parse_mode: 'HTML',
                });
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

            if (text.startsWith('/connect ')) {
              const target = text.slice('/connect '.length).trim();
              try {
                const connected = await connectChannelByIdentifier(token, target);
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `📢 <b>Kanal ulandi:</b> ${connected.title} (<code>${connected.chatId}</code>)`,
                  parse_mode: 'HTML',
                });
              } catch (err) {
                await tgCall('sendMessage', {
                  chat_id: msg.chat.id,
                  text: `⚠️ ${err instanceof Error ? err.message : 'Kanalni ulab bo‘lmadi'}`,
                });
              }
              continue;
            }

            if (text === '/hisobot' || text === '/stat' || text === '📊 BUGUNGI HISOBOT') {
              await sendMorningGreetingAndStats(token, [msg.chat.id], { respectStopAll: false });
              continue;
            }

            if (text === '/start' || text === '🏠 BOSH MENYU') {
              const ownerLabel = role === 'owner1' ? 'OWNER #1' : 'OWNER #2';
              const profileLine = senderName
                ? `${ownerLabel} · ${senderName}${msg.from.username ? ` (@${msg.from.username})` : ''}`
                : ownerLabel;
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text:
                  '🤖 <b>NEXUS AI MANAGER</b>\n\n' +
                  `👑 <b>${profileLine}</b>\n` +
                  '💬 Men bilan shu yerda bevosita gaplashishingiz yoki <b>🌐 ILOVANI OCHISH</b> tugmasi orqali saytdan suhbatlashishingiz mumkin!\n\n' +
                  '☀️ Har kuni soat <b>07:00</b> da (Toshkent vaqti) tonggi salomlashuv, hol-ahvol so‘rash hamda ulangan kanal statistikasi va grafik rasmi avtomatik yuboriladi.\n' +
                  '📢 Kanal ulash uchun botni kanalingizga admin qiling yoki kanaldan bitta postni menga forward qiling (yoki <code>/connect @kanal</code> yuboring).',
                parse_mode: 'HTML',
                reply_markup: {
                  keyboard: [
                    [
                      { text: '🌐 ILOVANI OCHISH', web_app: { url: appUrl } },
                      { text: '💬 SUHBATLASHISH' },
                    ],
                    [{ text: '📊 BUGUNGI HISOBOT' }, { text: '🏠 BOSH MENYU' }],
                  ],
                  resize_keyboard: true,
                },
              });
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: '🌐 Saytni ochib AI bilan suhbatlashish (agar Telegram ichida Google kirish so‘rasa, «Brauzerda ochish» tugmasini bosing):',
                reply_markup: {
                  inline_keyboard: [
                    [{ text: '📱 ILOVANI OCHISH (Telegram ichida)', web_app: { url: appUrl } }],
                    [{ text: '🌐 Brauzerda ochish (Parolsiz)', url: appUrl }],
                  ],
                },
              });
              continue;
            }

            if (text === '💬 SUHBATLASHISH') {
              await tgCall('sendMessage', {
                chat_id: msg.chat.id,
                text: '💬 Tayyorman! Menga istalgan savol yoki xabar yozing.',
              });
              continue;
            }

            const history = ownerHistories.get(userId) ?? [];
            try {
              const { reply } = await generateUnifiedReply(
                "Sen NEXUS AI MANAGER — OWNER ning shaxsiy AI yordamchisi va do'stona suhbatdoshisan. Tabiiy va samimiy o'zbek tilida javob ber.",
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
    if (hour === 7 && minute <= 4 && lastDailyMorningReportDate !== dateStr) {
      lastDailyMorningReportDate = dateStr;
      saveRuntimeChannels();
      await sendMorningGreetingAndStats(token, Array.from(allowedOwners), { respectStopAll: true });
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
    try {
      const result = await sendMorningGreetingAndStats(token, Array.from(allowed), {
        respectStopAll: false,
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
      setTimeout(() => {
        void sendChannelPost(token, numChannelId, cleanContent, cleanImage).catch((err) => {
          console.error('Scheduled publish error:', err);
        });
      }, Math.min(delayMs, 2147483647));

      const ch = connectedChannels.get(numChannelId);
      res.json({
        ok: true,
        scheduled: true,
        scheduledFor: rawTime,
        channelTitle: ch?.title || String(numChannelId),
      });
      return;
    }

    if (Number.isInteger(numPostId)) {
      publishedPostLocks.add(numPostId);
    }

    try {
      const result = await sendChannelPost(token, numChannelId, cleanContent, cleanImage);
      const ch = connectedChannels.get(numChannelId);
      res.json({
        ok: true,
        scheduled: false,
        messageId: result.messageId,
        link: result.link,
        channelTitle: ch?.title || String(numChannelId),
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
      writingStyle = 'Tabiiy, samimiy, tushunarli va professional',
    } = req.body ?? {};
    const cleanTopic = String(topic).trim();
    if (!cleanTopic) {
      res.status(400).json({ error: 'Mavzu matnini kiriting.' });
      return;
    }

    const channelLines = [
      channelTitle ? `Kanal nomi: ${channelTitle}` : null,
      channelTopic ? `Kanal yo'nalishi: ${channelTopic}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const systemInstruction =
      "Sen professional Telegram kanal muharriri va kopirayterisan. Javobni toza, ravon va tabiiy o'zbek tilida yoz.\n" +
      "QAT'IY QOIDALAR:\n" +
      "1) Postni HECH QACHON 'AI bilan', 'Sun'iy intellekt bilan', 'Sun'iy intellekt yordamida' yoki shunga o'xshash iboralar bilan boshlama.\n" +
      "2) Agar foydalanuvchi mavzusida AI yoki texnologiya so'ralmagan bo'lsa, matnda AI, algoritm, texnologiya, robot yoki bot haqida UMUMAN gapirma — faqat berilgan mavzuning o'zini yorit.\n" +
      '3) Ortiqcha Markdown yulduzchalar (**) o‘rniga toza sarlavha, chiroyli abzaslar va mavzuga 100% mos 3-4 ta hashtag yoz.';

    const prompt = `${channelLines ? `${channelLines}\n` : ''}Uslub: ${writingStyle}\nKontent turi: ${preset}\nMavzu: ${cleanTopic}\n\nFaqat "${cleanTopic}" mavzusi haqida Telegram kanali uchun tayyor, qiziqarli va jonli o'zbekcha post yoz.`;

    try {
      const result = await generateUnifiedReply(systemInstruction, prompt);
      res.json({ content: result.reply, provider: result.provider });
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
