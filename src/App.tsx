import React, { useCallback, useEffect, useState } from 'react';
import { useRadioStore } from './store/useRadioStore';
import { useTheme } from './hooks/useTheme';
import { useCountries } from './hooks/useCountries';
import { useTranslation } from './i18n/useTranslation';
import { Sidebar } from './components/layout/Sidebar';
import { BottomNav } from './components/layout/BottomNav';
import { Header } from './components/layout/Header';
import { GlobalPlayer } from './components/player/GlobalPlayer';
import { TvPlayerModal } from './components/tv/TvPlayerModal';
import { CountryModal } from './components/countries/CountryModal';
import { HomeView } from './views/HomeView';
import { TvOnlineView } from './views/TvOnlineView';
import { MediatecaView } from './views/MediatecaView';
import { CountriesView } from './views/CountriesView';
import { FavoritesView } from './views/FavoritesView';
import { SettingsView } from './views/SettingsView';
import { SmartTvLampaView } from './views/SmartTvLampaViewCore';
import { HiFiRoonView } from './views/HiFiRoonView';
import { FilmioRemoteView } from './views/FilmioRemoteView';
import { SharedVodGuestView } from './views/SharedVodGuestView';
import { extractShareTokenFromLocation } from './utils/vodShareHelpers';
import {
  SMART_TV_UA_REGEX,
  MOBILE_PHONE_UA_REGEX,
} from './utils/platformCapabilities';

interface TvErrorBoundaryProps {
  children: React.ReactNode;
}
interface TvErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

class TvErrorBoundary extends React.Component<
  TvErrorBoundaryProps,
  TvErrorBoundaryState
> {
  constructor(props: TvErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): TvErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[TV-ERROR-BOUNDARY]', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-[#0f172a] text-white flex flex-col items-center justify-center p-6 text-center z-50">
          <div className="max-w-md p-6 rounded-3xl bg-white/10 border border-white/20 shadow-2xl space-y-4">
            <h2 className="text-xl font-bold">Filmio Smart TV</h2>
            <p className="text-sm text-zinc-300">
              A apărut o problemă temporară de afișare.
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => {
                this.setState({ hasError: false });
                window.location.reload();
              }}
              className="h-11 px-6 rounded-full bg-white text-zinc-950 font-extrabold text-sm cursor-pointer shadow focus:ring-4 focus:ring-amber-400"
            >
              Reîncarcă Aplicația
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  useTheme();
  const { t } = useTranslation();

  const [shareToken, setShareToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return extractShareTokenFromLocation(
      window.location.pathname,
      window.location.search
    );
  });

  const [isHiFiMode, setIsHiFiMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const pathname = window.location.pathname.toLowerCase();
    const hostname = window.location.hostname.toLowerCase();
    return (
      hostname === 'hifi.filmio.my' ||
      pathname === '/hifi' ||
      pathname.startsWith('/hifi/') ||
      params.has('hifi')
    );
  });

  const [isRemoteMode, setIsRemoteMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const pathname = window.location.pathname.toLowerCase();
    const hostname = window.location.hostname.toLowerCase();
    return (
      hostname === 'remote.filmio.my' ||
      pathname === '/remote' ||
      pathname.startsWith('/remote/') ||
      params.has('remote')
    );
  });

  const [isSmartTvMode, setIsSmartTvMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    const pathname = window.location.pathname.toLowerCase();
    const forceClassicWeb =
      params.has('classic') ||
      params.has('web') ||
      params.get('tvmode') === '0' ||
      pathname === '/web' ||
      pathname === '/classic';
    if (forceClassicWeb) {
      return false;
    }
    return true;
  });

  const { countries, selectedCountry, isLoading: isCountriesLoading } = useCountries(!isSmartTvMode && !shareToken);

  const activeTab = useRadioStore((state) => (isSmartTvMode ? 'home' : state.activeTab));
  const setActiveTab = useRadioStore((state) => state.setActiveTab);
  const currentStation = useRadioStore((state) => (isSmartTvMode ? null : state.currentStation));
  const playerStatus = useRadioStore((state) => (isSmartTvMode ? 'idle' : state.playerStatus));

  const handleExitTvMode = useCallback(() => {
    document.documentElement.classList.remove('smart-tv-mode');
    try {
      localStorage.removeItem('aether_smart_tv_mode');
      window.history.replaceState({}, '', '/');
    } catch {
      // ignore
    }
    setIsSmartTvMode(false);
  }, []);

  useEffect(() => {
    const handleEnterSmartTv = () => {
      document.documentElement.classList.add('smart-tv-mode');
      try {
        localStorage.setItem('aether_smart_tv_mode', '1');
        window.history.replaceState({}, '', '/tv');
      } catch {
        // ignore
      }
      setIsSmartTvMode(true);
    };
    window.addEventListener('aether:enter-smart-tv', handleEnterSmartTv);
    const handleOpenHiFi = () => {
      try {
        window.history.pushState({}, '', '/hifi');
      } catch {
        // ignore
      }
      setIsRemoteMode(false);
      setIsHiFiMode(true);
    };
    const handleOpenRemote = () => {
      try {
        window.history.pushState({}, '', '/remote');
      } catch {
        // ignore
      }
      setIsHiFiMode(false);
      setIsRemoteMode(true);
    };
    const handlePopState = () => {
      const p = window.location.pathname.toLowerCase();
      const h = window.location.hostname.toLowerCase();
      setShareToken(extractShareTokenFromLocation(window.location.pathname, window.location.search));
      setIsHiFiMode(h === 'hifi.filmio.my' || p === '/hifi' || p.startsWith('/hifi/'));
      setIsRemoteMode(h === 'remote.filmio.my' || p === '/remote' || p.startsWith('/remote/'));
    };
    window.addEventListener('aether:open-hifi', handleOpenHiFi);
    window.addEventListener('aether:open-remote', handleOpenRemote);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('aether:enter-smart-tv', handleEnterSmartTv);
      window.removeEventListener('aether:open-hifi', handleOpenHiFi);
      window.removeEventListener('aether:open-remote', handleOpenRemote);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Support deep-link URL query parameters (?tab=mediateca|tv|home|countries|favorites|settings & /tv)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (
      tabParam === 'home' ||
      tabParam === 'tv' ||
      tabParam === 'mediateca' ||
      tabParam === 'countries' ||
      tabParam === 'favorites' ||
      tabParam === 'settings'
    ) {
      setActiveTab(tabParam);
    }

    const pathname = window.location.pathname.toLowerCase();
    const isCarRoute =
      pathname === '/car' ||
      pathname.startsWith('/car/') ||
      params.get('car') === '1' ||
      params.get('gle') === '1';
    if (isCarRoute) {
      document.documentElement.classList.add('car-widescreen-mode');
    }
    const ua = navigator.userAgent || '';
    const isExplicitTvUa = SMART_TV_UA_REGEX.test(ua);
    const isPhoneUa = !isExplicitTvUa && MOBILE_PHONE_UA_REGEX.test(ua);
    const isTvMode =
      !isPhoneUa &&
      (pathname === '/tv' ||
        pathname.startsWith('/tv/') ||
        params.has('tv') ||
        params.get('tvmode') === '1' ||
        isExplicitTvUa);
    if (isTvMode) {
      document.documentElement.classList.add('smart-tv-mode');
    } else {
      document.documentElement.classList.remove('smart-tv-mode');
    }

    // Smart TV Remote D-Pad spatial navigation & LG webOS Back key (461) for Web Mode
    const handleTvRemoteKeyDown = (e: KeyboardEvent) => {
      if (isSmartTvMode) return;
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // LG webOS Back button (461) or Samsung Tizen Back button (10009)
      if (e.keyCode === 461 || e.keyCode === 10009) {
        e.preventDefault();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return;
      }

      if (isTextInput) return;

      if (
        e.key === 'ArrowRight' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp'
      ) {
        const focusables = Array.from(
          document.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });

        if (focusables.length === 0) return;

        const current = document.activeElement as HTMLElement | null;
        if (!current || !focusables.includes(current)) {
          e.preventDefault();
          focusables[0].focus();
          return;
        }

        const curRect = current.getBoundingClientRect();
        const curCx = curRect.left + curRect.width / 2;
        const curCy = curRect.top + curRect.height / 2;

        let bestCandidate: HTMLElement | null = null;
        let bestScore = Infinity;

        for (const el of focusables) {
          if (el === current) continue;
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const dx = cx - curCx;
          const dy = cy - curCy;

          let isDirectionMatch = false;
          let primaryDist = 0;
          let orthoDist = 0;

          if (e.key === 'ArrowRight' && dx > 12) {
            isDirectionMatch = true;
            primaryDist = dx;
            orthoDist = Math.abs(dy);
          } else if (e.key === 'ArrowLeft' && dx < -12) {
            isDirectionMatch = true;
            primaryDist = -dx;
            orthoDist = Math.abs(dy);
          } else if (e.key === 'ArrowDown' && dy > 12) {
            isDirectionMatch = true;
            primaryDist = dy;
            orthoDist = Math.abs(dx);
          } else if (e.key === 'ArrowUp' && dy < -12) {
            isDirectionMatch = true;
            primaryDist = -dy;
            orthoDist = Math.abs(dx);
          }

          if (isDirectionMatch) {
            const score = primaryDist + orthoDist * 2.5;
            if (score < bestScore) {
              bestScore = score;
              bestCandidate = el;
            }
          }
        }

        if (bestCandidate) {
          e.preventDefault();
          bestCandidate.focus({ preventScroll: true });
          const r = bestCandidate.getBoundingClientRect();
          if (r.top + window.scrollY < 450) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            bestCandidate.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        }
      }
    };

    window.addEventListener('keydown', handleTvRemoteKeyDown);
    return () => window.removeEventListener('keydown', handleTvRemoteKeyDown);
  }, [setActiveTab, isSmartTvMode]);

  // Ensure Hi-Fi (/hifi), Remote (/remote), and Private Share (/share/<token>) get native document scrolling on iPadOS/iOS/Desktop
  useEffect(() => {
    const html = document.documentElement;
    if (shareToken) {
      html.classList.add('share-guest-mode');
      html.classList.remove('smart-tv-mode');
    } else {
      html.classList.remove('share-guest-mode');
    }
    if (isHiFiMode) {
      html.classList.add('hifi-mode');
      html.classList.remove('smart-tv-mode');
    } else {
      html.classList.remove('hifi-mode');
    }
    if (isRemoteMode) {
      html.classList.add('remote-mode');
      html.classList.remove('smart-tv-mode');
    } else {
      html.classList.remove('remote-mode');
    }
    return () => {
      html.classList.remove('share-guest-mode');
      html.classList.remove('hifi-mode');
      html.classList.remove('remote-mode');
    };
  }, [shareToken, isHiFiMode, isRemoteMode]);

  // Dynamically update document title
  useEffect(() => {
    if (shareToken || isHiFiMode || isRemoteMode) return;
    if (isSmartTvMode) {
      document.title = 'Filmio';
      return;
    }

    if (currentStation && playerStatus === 'playing') {
      document.title = `▶ ${currentStation.name} — Filmio`;
    } else {
      document.title = 'Filmio';
    }
  }, [shareToken, isHiFiMode, isRemoteMode, isSmartTvMode, activeTab, selectedCountry.localizedName, currentStation, playerStatus, t]);

  // STRICT ISOLATION: Private PIN-protected share links (/share/<token>) NEVER mount Remote, HiFi, SmartTV, or platform chrome
  if (shareToken) {
    return (
      <TvErrorBoundary>
        <SharedVodGuestView token={shareToken} />
      </TvErrorBoundary>
    );
  }

  if (isRemoteMode) {
    return (
      <TvErrorBoundary>
        <FilmioRemoteView
          onOpenFullApp={() => {
            if (window.location.hostname.toLowerCase() === 'remote.filmio.my') {
              window.location.assign('https://filmio.my/tv');
              return;
            }
            try {
              window.history.pushState({}, '', '/tv');
            } catch {
              // ignore
            }
            setIsRemoteMode(false);
          }}
        />
      </TvErrorBoundary>
    );
  }

  if (isHiFiMode) {
    return (
      <TvErrorBoundary>
        <HiFiRoonView
          onBackToFilmio={() => {
            if (window.location.hostname.toLowerCase() === 'hifi.filmio.my') {
              window.location.assign('https://filmio.my/tv');
              return;
            }
            try {
              window.history.pushState({}, '', '/tv');
            } catch {
              // ignore
            }
            setIsHiFiMode(false);
          }}
        />
      </TvErrorBoundary>
    );
  }

  if (isSmartTvMode) {
    return (
      <TvErrorBoundary>
        <SmartTvLampaView onExitTvMode={handleExitTvMode} />
      </TvErrorBoundary>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden flex flex-col bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100">
      {/* Skip Link for Keyboard Accessibility */}
      <a
        href="#main-content"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-brand-700 focus:text-white focus:font-semibold focus:shadow-lg"
      >
        {t.skipToContent}
      </a>

      {/* Desktop Left Sidebar */}
      <Sidebar selectedCountry={selectedCountry} />

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 w-full overflow-x-hidden flex flex-col lg:pl-64">
        <Header selectedCountry={selectedCountry} />

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 min-w-0 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-5 overflow-x-hidden outline-none ${
            currentStation ? 'pb-44 lg:pb-28' : 'pb-24 lg:pb-12'
          }`}
        >
          {activeTab === 'home' && (
            <HomeView selectedCountry={selectedCountry} />
          )}
          {activeTab === 'tv' && (
            <TvOnlineView selectedCountry={selectedCountry} />
          )}
          {activeTab === 'mediateca' && (
            <MediatecaView selectedCountry={selectedCountry} />
          )}
          {activeTab === 'countries' && (
            <CountriesView
              countries={countries}
              isLoading={isCountriesLoading}
            />
          )}
          {activeTab === 'favorites' && <FavoritesView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Country Quick Selector Dialog */}
      <CountryModal countries={countries} />

      {/* Live HLS TV Video Player Modal */}
      <TvPlayerModal />

      {/* Unified Fixed Bottom Dock: MiniPlayer sits directly ABOVE BottomNav so they NEVER overlap! */}
      <div className="fixed bottom-0 inset-x-0 lg:left-64 z-40 flex flex-col">
        <GlobalPlayer />
        <BottomNav />
      </div>
    </div>
  );
};

export default App;

