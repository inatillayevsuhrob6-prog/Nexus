import React, { useEffect, useState } from 'react';
import { Code2, Download, Layers, MessageSquare, Moon, Sun, TerminalSquare } from 'lucide-react';
import { ArchitectureView } from './components/ArchitectureView';
import { CodebaseExplorer } from './components/CodebaseExplorer';
import { InteractiveConsole } from './components/InteractiveConsole';
import { WebChatView } from './components/WebChatView';
import { I18N, type AppLang } from './i18n';

type ActiveTab = 'chat' | 'console' | 'codebase' | 'architecture';

interface TelegramWebAppWindow extends Window {
  Telegram?: {
    WebApp?: {
      ready?: () => void;
      expand?: () => void;
      colorScheme?: 'light' | 'dark';
      initDataUnsafe?: {
        user?: {
          first_name?: string;
          username?: string;
        };
      };
    };
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [requestedFile, setRequestedFile] = useState<string>('app/main.py');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [tgUserName, setTgUserName] = useState<string | null>(null);
  const [lang, setLang] = useState<AppLang>(() => {
    try {
      const saved = localStorage.getItem('nexus_ui_lang');
      if (saved === 'uz' || saved === 'ru' || saved === 'en') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'uz';
  });

  const handleLangChange = (next: AppLang) => {
    setLang(next);
    try {
      localStorage.setItem('nexus_ui_lang', next);
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    const tg = (window as TelegramWebAppWindow).Telegram?.WebApp;
    if (tg) {
      tg.ready?.();
      tg.expand?.();
      if (tg.colorScheme === 'dark') {
        setDarkMode(true);
        document.documentElement.classList.add('dark');
      }
      const firstName = tg.initDataUnsafe?.user?.first_name;
      if (firstName) {
        setTgUserName(firstName);
      }
    }
  }, []);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
  };

  const t = I18N[lang];

  const tabMeta: Record<ActiveTab, { label: string; shortLabel: string; title: string; subtitle: string }> = {
    chat: {
      label: t.tabs.chat,
      shortLabel: t.tabs.chatShort,
      title: t.tabs.chatTitle,
      subtitle: t.tabs.chatSubtitle,
    },
    console: {
      label: t.tabs.console,
      shortLabel: t.tabs.consoleShort,
      title: t.tabs.consoleTitle,
      subtitle: t.tabs.consoleSubtitle,
    },
    codebase: {
      label: t.tabs.codebase,
      shortLabel: t.tabs.codebaseShort,
      title: t.tabs.codebaseTitle,
      subtitle: t.tabs.codebaseSubtitle,
    },
    architecture: {
      label: t.tabs.architecture,
      shortLabel: t.tabs.architectureShort,
      title: t.tabs.architectureTitle,
      subtitle: t.tabs.architectureSubtitle,
    },
  };

  const navItems: Array<{ id: ActiveTab; label: string; shortLabel: string; icon: React.ReactNode }> = [
    { id: 'chat', label: t.tabs.chat, shortLabel: t.tabs.chatShort, icon: <MessageSquare className="w-4 h-4 shrink-0" /> },
    { id: 'console', label: t.tabs.console, shortLabel: t.tabs.consoleShort, icon: <TerminalSquare className="w-4 h-4 shrink-0" /> },
    { id: 'codebase', label: t.tabs.codebase, shortLabel: t.tabs.codebaseShort, icon: <Code2 className="w-4 h-4 shrink-0" /> },
    { id: 'architecture', label: t.tabs.architecture, shortLabel: t.tabs.architectureShort, icon: <Layers className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar Navigation */}
      <aside className="hidden lg:flex w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col justify-between">
        <div>
          <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center">
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              NEXUS AI MANAGER
            </span>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === item.id
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <span>{darkMode ? t.shell.lightMode : t.shell.darkMode}</span>
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Python 3.12 · Aiogram 3 · Groq API · PostgreSQL · Redis
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile / Telegram Mini App Header */}
        <header className="h-14 lg:h-16 px-3.5 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 sticky top-0 z-30">
          <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
            <span className="font-bold text-slate-900 dark:text-white truncate">NEXUS AI MANAGER</span>
            <span className="hidden sm:inline">/</span>
            <span className="hidden sm:inline font-medium text-slate-900 dark:text-white truncate">
              {tabMeta[activeTab].label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Global Site Language Switcher */}
            <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700">
              {(['uz', 'ru', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLangChange(code)}
                  className={`px-1.5 sm:px-2 py-1 text-[11px] font-semibold rounded uppercase transition-colors ${
                    lang === code
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t.shell.toggleThemeAria}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <a
              href="/api/project/download"
              download="nexus_ai_manager.zip"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="sm:hidden">.zip</span>
              <span className="hidden sm:inline">{t.shell.downloadZip}</span>
            </a>
          </div>
        </header>

        <main className="flex-1 px-3 py-4 sm:p-6 pb-24 lg:pb-6 max-w-[1280px] w-full mx-auto space-y-4 sm:space-y-6 min-w-0">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-tight">
              {tabMeta[activeTab].title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {tabMeta[activeTab].subtitle}
            </p>
          </div>

          {activeTab === 'chat' && (
            <WebChatView telegramUserName={tgUserName} lang={lang} onLangChange={handleLangChange} t={t.chat} />
          )}
          {activeTab === 'console' && (
            <InteractiveConsole lang={lang} onLangChange={handleLangChange} t={t.console} />
          )}
          {activeTab === 'codebase' && <CodebaseExplorer initialPath={requestedFile} t={t.codebase} />}
          {activeTab === 'architecture' && (
            <ArchitectureView
              lang={lang}
              t={t.architecture}
              onOpenEnvFile={() => {
                setRequestedFile('.env.example');
                setActiveTab('codebase');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile / Telegram Mini App Bottom Tab Navigation */}
      <nav
        aria-label={t.shell.mobileNavAria}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur grid grid-cols-4 pb-[env(safe-area-inset-bottom)]"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 text-[11px] font-medium transition-colors ${
              activeTab === item.id
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {item.icon}
            <span className="truncate max-w-full">{item.shortLabel}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
