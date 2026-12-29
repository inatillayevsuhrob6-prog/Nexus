import React, { useCallback, useEffect, useState } from 'react';
import {
  Code2,
  Database,
  Home,
  Layers,
  Lock,
  LogIn,
  MessageSquare,
  Moon,
  Settings2,
  Sun,
  TerminalSquare,
  UserPlus,
} from 'lucide-react';
import { AdminSitePanel } from './components/AdminSitePanel';
import { ArchitectureView } from './components/ArchitectureView';
import { ChannelsHomeView } from './components/ChannelsHomeView';
import { CodebaseExplorer } from './components/CodebaseExplorer';
import { DatabaseVaultView } from './components/DatabaseVaultView';
import { HomeShowcaseView } from './components/HomeShowcaseView';
import { InteractiveConsole } from './components/InteractiveConsole';
import { InteractiveRobotCompanion } from './components/InteractiveRobotCompanion';
import { LiveNeuralBackdrop } from './components/LiveNeuralBackdrop';
import { LockScreen, type AuthOwnerProfile } from './components/LockScreen';
import { OwnerManagerModal } from './components/OwnerManagerModal';
import { WebChatView } from './components/WebChatView';
import { I18N, type AppLang } from './i18n';
import { SHOWCASE_I18N } from './lib/showcaseI18n';
import {
  ACCENT_THEME_MAP,
  DEFAULT_SITE_CONFIG,
  GLASS_THEME_MAP,
  type SiteConfig,
  type SiteStats,
  type UserDesignPrefs,
} from './lib/siteConfig';

type ActiveTab = 'home' | 'chat' | 'console' | 'db' | 'admin' | 'codebase' | 'architecture';
const SESSION_STORAGE_KEY = 'nexus_admin_session_token';
const THEME_STORAGE_KEY = 'nexus_ui_theme';

interface TelegramWebAppWindow extends Window {
  Telegram?: {
    WebApp?: {
      ready?: () => void;
      expand?: () => void;
      colorScheme?: 'light' | 'dark';
      initData?: string;
      initDataUnsafe?: {
        user?: {
          id?: number;
          first_name?: string;
          username?: string;
        };
      };
    };
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [showLoginGate, setShowLoginGate] = useState<boolean>(false);
  const [loginMode, setLoginMode] = useState<'telegram' | 'db'>('telegram');
  const [dbSetupState, setDbSetupState] = useState<{
    setupToken: string;
    telegramId?: number;
    userName?: string | null;
  } | null>(null);
  const [hintDbLogin, setHintDbLogin] = useState<string | null>(null);
  const [requestedFile, setRequestedFile] = useState<string>('app/main.py');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage errors
    }
    return false;
  });
  const [tgUserName, setTgUserName] = useState<string | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthOwnerProfile | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [bootstrapRequired, setBootstrapRequired] = useState<boolean>(false);
  const [hasBotToken, setHasBotToken] = useState<boolean>(false);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [telegramDeniedError, setTelegramDeniedError] = useState<string | null>(null);
  const [ownerModalOpen, setOwnerModalOpen] = useState<boolean>(false);
  const [ownersVersion, setOwnersVersion] = useState<number>(0);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [userDesign, setUserDesign] = useState<UserDesignPrefs | null>(null);
  const [siteStats, setSiteStats] = useState<SiteStats | null>(null);
  const [siteStatsLoading, setSiteStatsLoading] = useState<boolean>(false);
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

  const handleLockSession = useCallback(async () => {
    const tokenToRevoke = authToken;
    setAuthToken(null);
    setAuthUser(null);
    setUserDesign(null);
    setDbSetupState(null);
    setShowLoginGate(false);
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      localStorage.removeItem('nexus_saved_channels_v1');
    } catch {
      // Ignore storage errors
    }
    if (tokenToRevoke) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenToRevoke}` },
        });
      } catch {
        // Non-fatal
      }
    }
  }, [authToken]);

  const handleAuthExpired = useCallback(() => {
    setAuthToken(null);
    setAuthUser(null);
    setUserDesign(null);
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      localStorage.removeItem('nexus_saved_channels_v1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const fetchStudioSiteConfig = useCallback(
    async (token: string) => {
      setSiteStatsLoading(true);
      try {
        const res = await fetch('/api/studio/site-config', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          handleAuthExpired();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          siteConfig?: SiteConfig;
          stats?: SiteStats;
        };
        if (data.siteConfig) setSiteConfig(data.siteConfig);
        if (data.stats) setSiteStats(data.stats);
      } catch {
        // Non-fatal
      } finally {
        setSiteStatsLoading(false);
      }
      try {
        const dRes = await fetch('/api/studio/design/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (dRes.ok) {
          const dData = (await dRes.json()) as { designPrefs?: UserDesignPrefs | null };
          if (dData.designPrefs) {
            setUserDesign(dData.designPrefs);
            const preferDark = dData.designPrefs.defaultTheme === 'dark';
            setDarkMode(preferDark);
            document.documentElement.classList.toggle('dark', preferDark);
          } else {
            setUserDesign(null);
          }
        }
      } catch {
        // Keep current design on transient network failure
      }
    },
    [handleAuthExpired]
  );

  const handleThemeChange = useCallback((mode: 'light' | 'dark') => {
    const nextDark = mode === 'dark';
    setDarkMode(nextDark);
    document.documentElement.classList.toggle('dark', nextDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleRefreshStats = useCallback(() => {
    if (authToken) {
      void fetchStudioSiteConfig(authToken);
    }
  }, [authToken, fetchStudioSiteConfig]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    const hasSavedTheme = (() => {
      try {
        const s = localStorage.getItem(THEME_STORAGE_KEY);
        return s === 'dark' || s === 'light';
      } catch {
        return false;
      }
    })();

    fetch('/api/public/site-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { siteConfig?: SiteConfig } | null) => {
        if (!active || !data?.siteConfig) return;
        setSiteConfig(data.siteConfig);
        if (!hasSavedTheme && data.siteConfig.design?.defaultTheme) {
          const preferDark = data.siteConfig.design.defaultTheme === 'dark';
          setDarkMode(preferDark);
          document.documentElement.classList.toggle('dark', preferDark);
        }
      })
      .catch(() => {
        // Keep defaults on transient network issue
      });

    const tg = (window as TelegramWebAppWindow).Telegram?.WebApp;
    if (tg) {
      tg.ready?.();
      tg.expand?.();
      if (!hasSavedTheme && tg.colorScheme === 'dark') {
        setDarkMode(true);
        document.documentElement.classList.add('dark');
      }
      const firstName = tg.initDataUnsafe?.user?.first_name;
      if (firstName) {
        setTgUserName(firstName);
      }
    }

    async function initAuth() {
      setAuthChecking(true);
      try {
        let savedToken: string | null = null;
        try {
          savedToken = localStorage.getItem(SESSION_STORAGE_KEY);
        } catch {
          savedToken = null;
        }

        const statusRes = await fetch('/api/auth/status', {
          headers: savedToken ? { Authorization: `Bearer ${savedToken}` } : {},
        });
        const statusData = (await statusRes.json()) as {
          authenticated?: boolean;
          bootstrapRequired?: boolean;
          hasBotToken?: boolean;
          botUsername?: string | null;
          currentUser?: AuthOwnerProfile | null;
        };
        if (!active) return;
        setBootstrapRequired(Boolean(statusData.bootstrapRequired));
        setHasBotToken(Boolean(statusData.hasBotToken));
        setBotUsername(statusData.botUsername ?? null);

        if (statusData.authenticated && statusData.currentUser && savedToken) {
          setAuthToken(savedToken);
          setAuthUser(statusData.currentUser);
          setTelegramDeniedError(null);
          return;
        }

        if (savedToken) {
          try {
            localStorage.removeItem(SESSION_STORAGE_KEY);
          } catch {
            // Ignore storage errors
          }
        }

        const initData = tg?.initData?.trim();
        if (initData) {
          const waRes = await fetch('/api/auth/telegram-webapp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData }),
          });
          const waData = (await waRes.json()) as {
            ok?: boolean;
            token?: string;
            currentUser?: AuthOwnerProfile;
            requiresOwnerCode?: boolean;
            requiresDbSetup?: boolean;
            setupToken?: string;
            telegramId?: number;
            userName?: string | null;
            requiresDbLogin?: boolean;
            hintLogin?: string | null;
            error?: string;
          };
          if (!active) return;
          if (waRes.ok && waData.token && waData.currentUser) {
            try {
              localStorage.setItem(SESSION_STORAGE_KEY, waData.token);
            } catch {
              // Ignore storage errors
            }
            setAuthToken(waData.token);
            setAuthUser(waData.currentUser);
            setDbSetupState(null);
            setTelegramDeniedError(null);
          } else if (waRes.ok && waData.requiresDbSetup && waData.setupToken) {
            setDbSetupState({
              setupToken: waData.setupToken,
              telegramId: waData.telegramId,
              userName: waData.userName ?? null,
            });
            setTelegramDeniedError(null);
            setShowLoginGate(true);
          } else if (waRes.ok && waData.requiresDbLogin) {
            setDbSetupState(null);
            setHintDbLogin(waData.hintLogin ?? null);
            setLoginMode('db');
            setTelegramDeniedError(null);
            setShowLoginGate(true);
          } else if (waRes.status === 403 && waData.requiresOwnerCode) {
            setTelegramDeniedError(null);
            setShowLoginGate(true);
          } else if (waRes.status === 403 || waRes.status === 401) {
            setTelegramDeniedError(waData.error || 'Kirish taqiqlangan.');
          }
        }
      } catch {
        // Keep lock screen interactive if status request fails transiently
      } finally {
        if (active) setAuthChecking(false);
      }
    }

    void initAuth();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authToken) {
      void fetchStudioSiteConfig(authToken);
    }
  }, [authToken, fetchStudioSiteConfig]);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  };

  const t = I18N[lang];
  const sc = SHOWCASE_I18N[lang];
  const accent = ACCENT_THEME_MAP[siteConfig.design.accent] ?? ACCENT_THEME_MAP.blue;

  if (!authToken || !authUser) {
    const mustShowLock = showLoginGate || Boolean(telegramDeniedError);

    if (mustShowLock) {
      return (
        <>
          <LiveNeuralBackdrop
            accent={siteConfig.design.accent}
            darkMode={darkMode}
            enabled={siteConfig.design.animationsEnabled && siteConfig.design.cursorEffectEnabled}
          />
          <LockScreen
            lang={lang}
            onLangChange={handleLangChange}
            darkMode={darkMode}
            onToggleTheme={toggleTheme}
            t={t.lock}
            siteConfig={siteConfig}
            checking={authChecking}
            bootstrapRequired={bootstrapRequired}
            hasBotToken={hasBotToken}
            botUsername={botUsername}
            telegramDeniedError={telegramDeniedError}
            initialMode={loginMode}
            dbSetupState={dbSetupState}
            hintDbLogin={hintDbLogin}
            onBackToShowcase={() => setShowLoginGate(false)}
            onAccessApproved={(state) => {
              setDbSetupState(state);
              setTelegramDeniedError(null);
              setShowLoginGate(true);
            }}
            onAuthenticated={(token, user, savedLogin) => {
              try {
                localStorage.setItem(SESSION_STORAGE_KEY, token);
                if (savedLogin) {
                  localStorage.setItem('nexus_last_db_login', savedLogin);
                }
              } catch {
                // Ignore storage errors
              }
              setAuthToken(token);
              setAuthUser(user);
              setDbSetupState(null);
              setHintDbLogin(savedLogin ?? null);
              setShowLoginGate(false);
              setActiveTab('home');
              setTelegramDeniedError(null);
              if (user.fullName) setTgUserName(user.fullName);
            }}
          />
        </>
      );
    }

    return (
      <div
        className={`relative min-h-screen overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col ${
          siteConfig.design.animationsEnabled ? 'nexus-anim-enabled' : ''
        }`}
      >
        <LiveNeuralBackdrop
          accent={siteConfig.design.accent}
          darkMode={darkMode}
          enabled={siteConfig.design.animationsEnabled}
        />
        <InteractiveRobotCompanion
          lang={lang}
          accent={siteConfig.design.accent}
          enabled={siteConfig.design.animationsEnabled}
          cursorEffectEnabled={siteConfig.design.cursorEffectEnabled}
        />
        <header className="h-14 sm:h-16 px-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md flex items-center justify-between gap-2 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-7 h-7 rounded-lg text-white flex items-center justify-center shrink-0 ${accent.primaryBg}`}>
              <Lock className="w-3.5 h-3.5" />
            </div>
            <span className="font-display font-bold text-sm sm:text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
              NEXUS AI MANAGER
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700">
              {(['uz', 'ru', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLangChange(code)}
                  className={`nexus-btn-press px-2 py-1 text-[11px] font-semibold rounded uppercase transition-colors ${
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
              className="nexus-btn-press inline-flex items-center justify-center w-8 h-8 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setLoginMode('db');
                setShowLoginGate(true);
              }}
              className="nexus-btn-press inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Bazaga kirish</span>
              <span className="sm:hidden">Baza</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLoginMode('telegram');
                setShowLoginGate(true);
              }}
              className={`nexus-sweep-btn nexus-btn-press inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-white rounded-lg shadow-sm transition-colors whitespace-nowrap ${accent.primaryBg} ${accent.primaryHover}`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{sc.nav.signIn}</span>
            </button>
          </div>
        </header>

        <main className="relative z-10 flex-1 px-4 py-6 sm:px-6 sm:py-8 max-w-[1280px] w-full mx-auto">
          <HomeShowcaseView
            lang={lang}
            siteConfig={siteConfig}
            isPublic={true}
            onRequestLogin={() => setShowLoginGate(true)}
          />
        </main>
      </div>
    );
  }

  const viewerIsSuperAdmin = Boolean(
    siteStats?.currentUserIsSuperAdmin ??
      authUser.isSuperAdmin ??
      authUser.source === 'env'
  );
  const viewerIsPanelAdmin = Boolean(
    siteStats?.currentUserIsPanelAdmin ??
      authUser.isPanelAdmin ??
      viewerIsSuperAdmin
  );
  const effectiveDesign: UserDesignPrefs = userDesign ?? {
    accent: siteConfig.design.accent,
    glassColor: siteConfig.design.glassColor ?? 'ocean',
    backdropStyle: siteConfig.design.backdropStyle ?? 'aurora',
    defaultTheme: darkMode ? 'dark' : 'light',
    animationsEnabled: siteConfig.design.animationsEnabled,
    cursorEffectEnabled: siteConfig.design.cursorEffectEnabled,
  };
  const userAccent = ACCENT_THEME_MAP[effectiveDesign.accent] ?? ACCENT_THEME_MAP.blue;
  const glassTheme =
    GLASS_THEME_MAP[effectiveDesign.glassColor ?? 'ocean'] ?? GLASS_THEME_MAP.ocean;

  const tabMeta: Record<ActiveTab, { label: string; shortLabel: string; title: string; subtitle: string }> = {
    home: {
      label: sc.nav.home,
      shortLabel: sc.nav.homeShort,
      title: sc.nav.homeTitle,
      subtitle: sc.nav.homeSubtitle,
    },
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
    db: {
      label: 'Baza',
      shortLabel: 'Baza',
      title: 'Shaxsiy baza',
      subtitle: 'Alohida bazangiz uchun login, parol va shaxsiy qaydlar boshqaruvi',
    },
    admin: {
      label: sc.nav.admin,
      shortLabel: sc.nav.adminShort,
      title: sc.nav.adminTitle,
      subtitle: sc.nav.adminSubtitle,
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

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    mobileIcon: React.ReactNode;
  }> = [
    { id: 'home', label: sc.nav.home, shortLabel: sc.nav.homeShort, icon: <Home className="w-4 h-4 shrink-0" />, mobileIcon: <Home className="w-5 h-5 shrink-0" strokeWidth={2} /> },
    { id: 'chat', label: t.tabs.chat, shortLabel: t.tabs.chatShort, icon: <MessageSquare className="w-4 h-4 shrink-0" />, mobileIcon: <MessageSquare className="w-5 h-5 shrink-0" strokeWidth={2} /> },
    { id: 'console', label: t.tabs.console, shortLabel: t.tabs.consoleShort, icon: <TerminalSquare className="w-4 h-4 shrink-0" />, mobileIcon: <TerminalSquare className="w-5 h-5 shrink-0" strokeWidth={2} /> },
    { id: 'db', label: 'Baza', shortLabel: 'Baza', icon: <Database className="w-4 h-4 shrink-0" />, mobileIcon: <Database className="w-5 h-5 shrink-0" strokeWidth={2} /> },
    ...(viewerIsPanelAdmin
      ? [
          {
            id: 'admin' as ActiveTab,
            label: sc.nav.admin,
            shortLabel: sc.nav.adminShort,
            icon: <Settings2 className="w-4 h-4 shrink-0" />,
            mobileIcon: <Settings2 className="w-5 h-5 shrink-0" strokeWidth={2} />,
          },
        ]
      : []),
    ...(viewerIsSuperAdmin
      ? [
          {
            id: 'codebase' as ActiveTab,
            label: t.tabs.codebase,
            shortLabel: t.tabs.codebaseShort,
            icon: <Code2 className="w-4 h-4 shrink-0" />,
            mobileIcon: <Code2 className="w-5 h-5 shrink-0" strokeWidth={2} />,
          },
        ]
      : []),
    { id: 'architecture', label: t.tabs.architecture, shortLabel: t.tabs.architectureShort, icon: <Layers className="w-4 h-4 shrink-0" />, mobileIcon: <Layers className="w-5 h-5 shrink-0" strokeWidth={2} /> },
  ];

  const mobileNavItems = navItems.filter((item) => item.id !== 'architecture');

  return (
    <div
      className={`relative min-h-screen overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row ${
        effectiveDesign.animationsEnabled ? 'nexus-anim-enabled' : ''
      }`}
    >
      <LiveNeuralBackdrop
        accent={effectiveDesign.accent}
        darkMode={darkMode}
        enabled={effectiveDesign.animationsEnabled}
        backdropStyle={effectiveDesign.backdropStyle}
      />
      <InteractiveRobotCompanion
        lang={lang}
        accent={effectiveDesign.accent}
        enabled={effectiveDesign.animationsEnabled}
        cursorEffectEnabled={effectiveDesign.cursorEffectEnabled}
      />
      {/* Desktop Sidebar Navigation */}
      <aside className="relative z-10 hidden lg:flex w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex-col justify-between">
        <div>
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="w-full h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
          >
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              NEXUS AI MANAGER
            </span>
          </button>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`nexus-btn-press w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === item.id
                    ? `${userAccent.softBg} ${userAccent.primaryText}`
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="text-[11px] text-slate-600 dark:text-slate-300 px-1 truncate">
            {authUser.fullName || `ID ${authUser.id}`}
          </div>
          {viewerIsSuperAdmin && (
            <button
              type="button"
              onClick={() => setOwnerModalOpen(true)}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900/60 rounded-md hover:bg-blue-100 dark:hover:bg-blue-950 transition-colors whitespace-nowrap"
            >
              <span>{t.shell.addOwnerBtn}</span>
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <span>{darkMode ? t.shell.lightMode : t.shell.darkMode}</span>
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => void handleLockSession()}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
          >
            <span>{t.shell.lockNow}</span>
            <Lock className="w-3.5 h-3.5" />
          </button>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Python 3.12 · Aiogram 3 · Groq API · PostgreSQL · Redis
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Compact Mobile / Telegram Mini App Header */}
        <header className="h-14 lg:h-16 px-3.5 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/80 backdrop-blur-md flex items-center justify-between gap-2 sticky top-0 z-30">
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

            {viewerIsSuperAdmin && (
              <button
                type="button"
                onClick={() => setOwnerModalOpen(true)}
                title={t.shell.addOwnerBtn}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 rounded-md hover:bg-blue-100 dark:hover:bg-blue-950 whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.shell.addOwnerBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLockSession()}
              title={t.shell.lockNow}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        <main className="flex-1 px-3 py-4 sm:p-6 pb-28 lg:pb-6 max-w-[1280px] w-full mx-auto space-y-4 sm:space-y-6 min-w-0">
          {activeTab !== 'home' && (
            <div>
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-tight">
                {tabMeta[activeTab].title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                {tabMeta[activeTab].subtitle}
              </p>
            </div>
          )}

          {activeTab === 'home' && (
            <ChannelsHomeView
              lang={lang}
              authToken={authToken}
              accent={effectiveDesign.accent}
              onAuthExpired={handleAuthExpired}
              onOpenStudio={() => setActiveTab('console')}
              onOpenChat={() => setActiveTab('chat')}
            />
          )}
          {activeTab === 'chat' && (
            <WebChatView
              userId={authUser.id}
              telegramUserName={tgUserName || authUser.fullName}
              lang={lang}
              onLangChange={handleLangChange}
              authToken={authToken}
              onAuthExpired={handleAuthExpired}
              t={t.chat}
            />
          )}
          {activeTab === 'console' && (
            <InteractiveConsole
              lang={lang}
              onLangChange={handleLangChange}
              authToken={authToken}
              authUser={authUser}
              onAuthExpired={handleAuthExpired}
              ownersVersion={ownersVersion}
              t={t.console}
            />
          )}
          {activeTab === 'db' && (
            <DatabaseVaultView
              authToken={authToken}
              accent={effectiveDesign.accent}
              currentDesign={effectiveDesign}
              onDesignChange={(next) => {
                setUserDesign(next);
                const preferDark = next.defaultTheme === 'dark';
                setDarkMode(preferDark);
                document.documentElement.classList.toggle('dark', preferDark);
              }}
              onAuthExpired={handleAuthExpired}
            />
          )}
          {activeTab === 'admin' && viewerIsPanelAdmin && (
            <AdminSitePanel
              authToken={authToken}
              siteConfig={siteConfig}
              stats={siteStats}
              statsLoading={siteStatsLoading}
              ownersVersion={ownersVersion}
              darkMode={darkMode}
              isSuperAdmin={viewerIsSuperAdmin}
              onThemeChange={handleThemeChange}
              onSiteConfigUpdated={(nextCfg, nextStats) => {
                setSiteConfig(nextCfg);
                if (nextStats) setSiteStats(nextStats);
              }}
              onOwnersUpdated={() => setOwnersVersion((v) => v + 1)}
              onAuthExpired={handleAuthExpired}
              onRefreshStats={handleRefreshStats}
            />
          )}
          {activeTab === 'admin' && !viewerIsPanelAdmin && (
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Bu bo‘lim siz uchun mavjud emas
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
              >
                {sc.nav.home}
              </button>
            </div>
          )}
          {activeTab === 'codebase' && viewerIsSuperAdmin && (
            <CodebaseExplorer
              initialPath={requestedFile}
              authToken={authToken}
              onAuthExpired={handleAuthExpired}
              t={t.codebase}
            />
          )}
          {activeTab === 'codebase' && !viewerIsSuperAdmin && (
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Kodlar bo‘limi faqat 2 ta asosiy ADMIN uchun ochiq
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
              >
                {sc.nav.home}
              </button>
            </div>
          )}
          {activeTab === 'architecture' && (
            <ArchitectureView
              lang={lang}
              authToken={authToken}
              t={t.architecture}
              onOpenEnvFile={() => {
                if (!viewerIsSuperAdmin) return;
                setRequestedFile('.env.example');
                setActiveTab('codebase');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile / Telegram Mini App Pure Icon-Only Floating Glass Lens Dock */}
      <nav
        aria-label={t.shell.mobileNavAria}
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 px-4 sm:px-6 pointer-events-none"
        style={
          {
            paddingBottom: 'max(env(safe-area-inset-bottom), 14px)',
            '--nexus-glass-dock-bg': glassTheme.dockBg,
            '--nexus-glass-dock-border': glassTheme.dockBorder,
            '--nexus-glass-lens-bg': glassTheme.lensBg,
            '--nexus-glass-lens-border': glassTheme.lensBorder,
            '--nexus-glass-lens-glow': glassTheme.lensGlow,
            '--nexus-glass-active-icon': glassTheme.activeIcon,
            '--nexus-glass-active-shadow': glassTheme.activeDropShadow,
            '--nexus-glass-inactive-icon': glassTheme.inactiveIcon,
          } as React.CSSProperties
        }
      >
        {(() => {
          const activeMobileIdx = mobileNavItems.findIndex((item) => item.id === activeTab);
          const hasActiveLens = activeMobileIdx >= 0;
          const count = mobileNavItems.length;
          return (
            <div className="nexus-glass-dock pointer-events-auto relative mx-auto max-w-[384px] rounded-full p-1.5">
              {/* Top specular rim highlight */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-7 top-px h-px rounded-full bg-gradient-to-r from-transparent via-white/85 dark:via-sky-100/60 to-transparent"
              />
              <div
                className="relative grid items-center"
                style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
              >
                {/* Sliding optical glass lens */}
                <div
                  aria-hidden="true"
                  className="nexus-glass-lens pointer-events-none absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${100 / count}%`,
                    transform: `translate3d(${Math.max(0, activeMobileIdx) * 100}%, 0, 0)`,
                    opacity: hasActiveLens ? 1 : 0,
                  }}
                >
                  <div className="pointer-events-none absolute inset-x-3 top-1 h-px rounded-full bg-gradient-to-r from-transparent via-white/95 to-transparent" />
                </div>

                {mobileNavItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      aria-label={item.label}
                      title={item.label}
                      aria-current={isActive ? 'page' : undefined}
                      className="relative z-10 flex items-center justify-center h-[52px] min-w-[40px] rounded-full transition-all duration-200 active:scale-90 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                      style={{
                        color: isActive
                          ? 'var(--nexus-glass-active-icon)'
                          : 'var(--nexus-glass-inactive-icon)',
                      }}
                    >
                      <span
                        className={`flex items-center justify-center transition-transform duration-200 ${
                          isActive ? 'scale-110 nexus-glass-icon-active' : 'scale-100'
                        }`}
                      >
                        {item.mobileIcon}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </nav>

      <OwnerManagerModal
        open={ownerModalOpen}
        onClose={() => setOwnerModalOpen(false)}
        authToken={authToken}
        onAuthExpired={handleAuthExpired}
        onOwnersUpdated={() => setOwnersVersion((v) => v + 1)}
        t={t.console}
      />
    </div>
  );
}
