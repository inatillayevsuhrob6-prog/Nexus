import React, { useEffect, useRef, useState } from 'react';
import { Bot, RotateCcw, Send } from 'lucide-react';
import type { AppLang, Translations } from '../i18n';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface WebChatViewProps {
  userId?: number;
  telegramUserName?: string | null;
  lang: AppLang;
  onLangChange: (lang: AppLang) => void;
  authToken: string;
  onAuthExpired: () => void;
  t: Translations['chat'];
}

export const WebChatView: React.FC<WebChatViewProps> = ({
  userId,
  telegramUserName,
  lang,
  onLangChange,
  authToken,
  onAuthExpired,
  t,
}) => {
  const storageKey = `nexus_webchat_v1_${userId ?? 'admin'}`;
  const [providerLabel, setProviderLabel] = useState<string>('AI');
  const [input, setInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [hasInteracted, setHasInteracted] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { hasInteracted?: boolean; messages?: ChatTurn[] };
        if (parsed.hasInteracted && Array.isArray(parsed.messages) && parsed.messages.length > 0) {
          return true;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  });
  const [messages, setMessages] = useState<ChatTurn[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { messages?: ChatTurn[] };
        if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
          return parsed.messages;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return [
      {
        role: 'assistant',
        content: telegramUserName ? t.welcomeNamed(telegramUserName) : t.welcomeGeneric,
      },
    ];
  });

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hasInteracted) {
      setMessages([
        {
          role: 'assistant',
          content: telegramUserName ? t.welcomeNamed(telegramUserName) : t.welcomeGeneric,
        },
      ]);
    }
  }, [lang, telegramUserName, hasInteracted, t]);

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ hasInteracted, messages: messages.slice(-60) })
      );
    } catch {
      // Ignore storage errors
    }
  }, [storageKey, hasInteracted, messages]);

  useEffect(() => {
    fetch('/api/studio/provider', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => {
        if (res.status === 401) {
          onAuthExpired();
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!data) return;
        if (data.activeProvider === 'groq') {
          setProviderLabel(`Groq · ${data.model}`);
        } else {
          setProviderLabel(t.noKey);
        }
      })
      .catch(() => {});
  }, [authToken, onAuthExpired, t.noKey]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;

    setHasInteracted(true);
    const nextHistory: ChatTurn[] = [...messages, { role: 'user', content: text }];
    setMessages(nextHistory);
    if (!overrideText) setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/studio/assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ message: text, language: lang, history: nextHistory }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const rawText = await res.text();
      let data: { reply?: string; error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { reply?: string; error?: string }) : {};
      } catch {
        throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 120)}`);
      }
      if (!res.ok) throw new Error(data.error || 'AI error');
      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply || '' }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `${t.errorPrefix}: ${err instanceof Error ? err.message : 'Network error'}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const resetChat = () => {
    setHasInteracted(true);
    setMessages([
      {
        role: 'assistant',
        content: t.welcomeReset,
      },
    ]);
  };

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 flex flex-col h-[calc(100dvh-13.5rem)] lg:h-[calc(100vh-13rem)] min-h-[420px]">
      {/* Chat Header */}
      <div className="px-3.5 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-5 h-5 text-blue-600 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {t.title}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 font-mono truncate">{providerLabel}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(['uz', 'ru', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={`px-2 py-1 text-xs font-medium rounded uppercase transition-colors ${
                  lang === code
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={resetChat}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.clear}</span>
          </button>
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="px-3.5 sm:px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex overflow-x-auto sm:flex-wrap gap-2">
        {t.quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => sendMessage(prompt)}
            className="px-2.5 sm:px-3 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-400 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3 sm:space-y-4">
        {messages.map((turn, idx) => (
          <div
            key={idx}
            className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[88%] sm:max-w-[82%] px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-lg text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                turn.role === 'user'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              }`}
            >
              {turn.content}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-500">
              {t.typing}
            </div>
          </div>
        )}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t.placeholder}
          className="min-w-0 flex-1 px-3 sm:px-3.5 py-2 sm:py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/40"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{t.send}</span>
        </button>
      </form>
    </div>
  );
};
