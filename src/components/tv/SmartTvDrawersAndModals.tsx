import React from "react";
import {
  ChevronLeft,
  X,
  Radio,
  Music,
  Disc,
  SkipBack,
  SkipForward,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Heart,
  PictureInPicture2,
  VolumeX,
  Volume2,
  ArrowLeft,
  Users,
} from "lucide-react";
import { getCountryFlagEmoji } from "../../services/geoLanguageService";
import { resolveAudioTrackIndexByPreference } from "../../services/subtitleSearchService";
import { Station } from "../../types/radio";
import { isSameRadioStation } from "../../utils/radioStationMatch";
import { TrailerItem } from "../../views/smartTvLampaHelpers";
import { StationAvatar } from "../common/StationAvatar";
import { toggleRadioPip } from "../player/RadioPipPlayer";
import { TvPlayerModal } from "./TvPlayerModal";
import { CrossDeviceHandoffModal } from "./CrossDeviceHandoffModal";
import { ActorProfileModal } from "./ActorProfileModal";
import { OnlineSubtitleFinderModal } from "./OnlineSubtitleFinderModal";
import {
  TV_GENRE_PILLS,
  TV_ORIGIN_COUNTRIES,
  LAMPA_FILTER_RATINGS,
  LAMPA_FILTER_YEARS,
  SMART_TV_AUDIO_OPTIONS,
  SMART_TV_SUB_LANG_OPTIONS,
  SMART_TV_SUB_SIZE_OPTIONS,
  SMART_TV_QUALITY_OPTIONS,
  SMART_TV_SERVER_OPTIONS,
  SMART_TV_OSD_OPTIONS,
  DEFAULT_SMART_TV_SETTINGS,
  saveSmartTvSettings,
  saveTvProfiles,
  isAdminJekaProfile,
  canProfileAccessAdult,
  canProfileAccessIedem,
  SmartTvProfile,
} from "../../views/smartTvLampaHelpers";

export const SmartTvDrawersAndModals: React.FC<any> = ({
  setVodPage,
  fetchVodCatalog,
  section,
  activeProfile,
  setEditingProfileId,
  setIsProfilePickerOpen,
  handleClearAllWatchProgress,
  historyList,
  setPreferredSubLang,
  setSelectedAudioTrackIdx,
  handleQuickSubLangSwitch,
  setActiveServer,
  resolvedDirectStream,
  isFilterDrawerOpen,
  filterSubMenu,
  setFilterSubMenu,
  setIsFilterDrawerOpen,
  tr,
  setSection,
  filterMediaType,
  setFilterMediaType,
  filterRating,
  setFilterRating,
  selectedGenre,
  setSelectedGenre,
  originCountry,
  setOriginCountry,
  filterYear,
  setFilterYear,
  isCatalogDrawerOpen,
  setIsCatalogDrawerOpen,
  isSettingsDrawerOpen,
  settingsSubMenu,
  setSettingsSubMenu,
  setIsSettingsDrawerOpen,
  uiLang,
  switchUiLang,
  tvSettings,
  updateTvSetting,
  adultContentEnabled,
  setAdultContentEnabled,
  tvRegionId,
  setTvRegionId,
  tvCategoryId,
  setTvCategoryId,
  setTvSettings,
  activeProfileId,
  onExitTvMode,
  isTvRadioPlayerOpen,
  setIsTvRadioPlayerOpen,
  currentStation,
  activeRadioTrack,
  nowPlayingTitle,
  playPreviousStation,
  playerStatus,
  stopRadio,
  playStation,
  radioStations,
  playNextAvailableStation,
  triggerStreamReload,
  toggleFavorite,
  favorites,
  toggleMute,
  isMuted,
  volume,
  setVolume,
  isTrailerModalOpen,
  setIsTrailerModalOpen,
  activeVodItem,
  trailerList,
  activeTrailerIdx,
  setActiveTrailerIdx,
  isLoadingTrailer,
  isHandoffModalOpen,
  setIsHandoffModalOpen,
  isPinLockRequired,
  tvProfiles,
  handleSelectProfile,
  setTvProfiles,
  selectedSeason,
  selectedEpisode,
  resumeStartSeconds,
  selectedActor,
  setSelectedActor,
  handleOpenVod,
  isSubFinderOpen,
  setIsSubFinderOpen,
  detailedMeta,
  preferredSubLang,
  setActiveSubVttUrl,
  setActiveSubLabel,
  setActiveSubCues,
  setUseManualOnlineSub,
  onApplyManualSubtitle,
}) => {
  const modalBackTouchRef = React.useRef<{ x: number; y: number } | null>(null);
  const lastModalBackAtRef = React.useRef<number>(0);
  const [trailerFallbackKeys, setTrailerFallbackKeys] = React.useState<Record<string, boolean>>({});
  const [trailerVideoReady, setTrailerVideoReady] = React.useState<boolean>(false);
  const [trailerHudVisible, setTrailerHudVisible] = React.useState<boolean>(true);
  const [trailerHudPing, setTrailerHudPing] = React.useState<number>(0);

  const activeTrailerItem: TrailerItem | undefined = trailerList?.[activeTrailerIdx];
  const activeTrailerKey = activeTrailerItem ? `${activeTrailerItem.id}_${activeTrailerIdx}` : '';
  const useTrailerIframe = Boolean(
    activeTrailerItem &&
      (!activeTrailerItem.streamUrl || trailerFallbackKeys[activeTrailerKey])
  );

  React.useEffect(() => {
    if (!isTrailerModalOpen) {
      setTrailerFallbackKeys({});
      setTrailerVideoReady(false);
      setTrailerHudVisible(true);
      return;
    }
    setTrailerVideoReady(false);
    setTrailerHudVisible(true);
  }, [isTrailerModalOpen, activeTrailerIdx]);

  // Stall watchdog: if native 1080p MP4 stream doesn't deliver metadata within 12s, seamlessly switch to fixed YouTube embed
  React.useEffect(() => {
    if (
      !isTrailerModalOpen ||
      isLoadingTrailer ||
      !activeTrailerItem?.streamUrl ||
      useTrailerIframe ||
      trailerVideoReady
    ) {
      return;
    }
    const targetKey = activeTrailerKey;
    const timer = window.setTimeout(() => {
      setTrailerFallbackKeys((prev) =>
        prev[targetKey] ? prev : { ...prev, [targetKey]: true }
      );
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [
    isTrailerModalOpen,
    isLoadingTrailer,
    activeTrailerItem?.streamUrl,
    activeTrailerKey,
    useTrailerIframe,
    trailerVideoReady,
  ]);

  // Auto-hide cinema HUD 3.5s after native MP4 trailer starts playing; reappear instantly on user activity
  React.useEffect(() => {
    if (!isTrailerModalOpen || !trailerVideoReady || useTrailerIframe) {
      return;
    }
    const timer = window.setTimeout(() => {
      setTrailerHudVisible(false);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [isTrailerModalOpen, trailerVideoReady, useTrailerIframe, trailerHudPing]);

  const wakeTrailerHud = () => {
    setTrailerHudVisible(true);
    setTrailerHudPing((n) => n + 1);
  };

  const runDeduplicatedBack = (fn: () => void) => {
    const now = Date.now();
    if (now - lastModalBackAtRef.current < 380) return;
    lastModalBackAtRef.current = now;
    fn();
  };

  return (
    <>
{/* APPLE macOS TAHOE FLOATING ROUNDED LIQUID GLASS "Фильтр / Filtru" SHEET */}
      {isFilterDrawerOpen && (
        <div
          style={{
            paddingTop: 'var(--safe-top, env(safe-area-inset-top, 0px))',
            paddingBottom: 'var(--safe-bottom, env(safe-area-inset-bottom, 0px))',
            paddingLeft: 'var(--safe-left, env(safe-area-inset-left, 0px))',
            paddingRight: 'var(--safe-right, env(safe-area-inset-right, 0px))',
          }}
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-md"
          onClick={() => {
            if (filterSubMenu) {
              setFilterSubMenu(null);
            } else {
              setIsFilterDrawerOpen(false);
            }
          }}
        >
          <div
            data-filter-drawer="true"
            className="w-80 sm:w-[390px] m-3 sm:m-4 h-[calc(100%-1.5rem)] sm:h-[calc(100%-2rem)] rounded-[32px] tahoe-glass text-zinc-100 shadow-2xl flex flex-col overflow-hidden border border-white/15 p-3"
            onClick={(e) => e.stopPropagation()}
          >
            {filterSubMenu === null ? (
              <>
                <div className="shrink-0 px-4 py-3 flex items-center justify-between border-b border-white/10 mb-2">
                  <h2 className="text-[22px] font-bold text-white tracking-tight">
                    {tr('Filtru', 'Filter', 'Фильтр')}
                  </h2>
                  <button
                    type="button"
                    data-drawer-close="true"
                    onClick={() => setIsFilterDrawerOpen(false)}
                    className="w-9 h-9 rounded-full flex items-center justify-center bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/15 focus:bg-white focus:text-[#141414] focus:outline-none cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-1.5 px-1">
                  {/* 1. Начать поиск */}
                  <button
                    type="button"
                    data-drawer-initial-focus="true"
                    onClick={() => {
                      setIsFilterDrawerOpen(false);
                      setSection('filter');
                      setVodPage(1);
                      void fetchVodCatalog(1, false);
                    }}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/10 border border-white/25 text-white hover:bg-white/15 focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:font-bold focus:outline-none transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-bold">
                      {tr('Aplică filtrul / Caută', 'Apply Filter / Search', 'Начать поиск')}
                    </div>
                  </button>

                  {/* 2. Тип */}
                  <button
                    type="button"
                    onClick={() => setFilterSubMenu('type')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr('Tip conținut', 'Content Type', 'Тип')}
                    </div>
                    <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                      {filterMediaType === 'series'
                        ? tr('Seriale TV', 'TV Series', 'Сериалы')
                        : tr('Filme', 'Movies', 'Фильмы')}
                    </div>
                  </button>

                  {/* 3. Рейтинг */}
                  <button
                    type="button"
                    onClick={() => setFilterSubMenu('rating')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr('Notă / Rating', 'Rating', 'Рейтинг')}
                    </div>
                    <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                      {(() => {
                        const found = LAMPA_FILTER_RATINGS.find(
                          (r) => r.id === filterRating
                        );
                        return found
                          ? tr(found.label, found.labelEn, found.labelRu)
                          : tr('Neselectat', 'Any', 'Не выбрано');
                      })()}
                    </div>
                  </button>

                  {/* 4. Жанр */}
                  <button
                    type="button"
                    onClick={() => setFilterSubMenu('genre')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr('Gen', 'Genre', 'Жанр')}
                    </div>
                    <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                      {(() => {
                        const found = TV_GENRE_PILLS.find(
                          (g) => g.id === selectedGenre
                        );
                        return found
                          ? tr(found.label, found.labelEn, found.labelRu)
                          : tr('Toate genurile', 'All Genres', 'Не выбрано');
                      })()}
                    </div>
                  </button>

                  {/* 5. Язык оригинала */}
                  <button
                    type="button"
                    onClick={() => setFilterSubMenu('lang')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr('Țară / Limba originală', 'Country / Original Language', 'Язык оригинала')}
                    </div>
                    <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                      {(() => {
                        const found = TV_ORIGIN_COUNTRIES.find(
                          (c) => c.id === originCountry
                        );
                        return found
                          ? tr(found.label, found.labelEn, found.labelRu)
                          : tr('Neselectat', 'Any', 'Не выбрано');
                      })()}
                    </div>
                  </button>

                  {/* 6. Год */}
                  <button
                    type="button"
                    onClick={() => setFilterSubMenu('year')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr('Anul lansării', 'Release Year', 'Год')}
                    </div>
                    <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                      {(() => {
                        const found = LAMPA_FILTER_YEARS.find(
                          (y) => y.id === filterYear
                        );
                        return found
                          ? tr(found.label, found.labelEn, found.labelRu)
                          : tr('Orice an', 'Any Year', 'Не выбрано');
                      })()}
                    </div>
                  </button>

                  {/* 7. Сбросить фильтр */}
                  <button
                    type="button"
                    onClick={() => {
                      setFilterMediaType('movie');
                      setFilterRating('any');
                      setSelectedGenre('top');
                      setOriginCountry('ALL');
                      setFilterYear('any');
                    }}
                    className="w-full px-5 py-3.5 rounded-2xl text-left text-zinc-400 hover:text-white bg-white/[0.02] hover:bg-white/[0.08] border border-white/[0.05] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:font-semibold focus:outline-none transition-all cursor-pointer"
                  >
                    <div className="text-[14px]">
                      {tr('Resetează filtrul', 'Reset Filter', 'Сбросить фильтр')}
                    </div>
                  </button>
                </div>
              </>
            ) : (
              /* SUB-MENU WITH CHECKBOXES ON THE RIGHT (Язык оригинала / Жанр / Тип / Рейтинг / Год) */
              <>
                <div className="shrink-0 px-4 py-3 flex items-center justify-between border-b border-white/10 mb-2">
                  <button
                    type="button"
                    data-drawer-close="true"
                    onClick={() => setFilterSubMenu(null)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] text-left text-white hover:bg-white/15 focus:bg-white focus:text-[#141414] focus:outline-none cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                    <span className="text-[18px] font-bold tracking-tight">
                      {filterSubMenu === 'lang'
                        ? tr('Limba originală', 'Original Language', 'Язык оригинала')
                        : filterSubMenu === 'genre'
                          ? tr('Gen', 'Genre', 'Жанр')
                          : filterSubMenu === 'rating'
                            ? tr('Notă / Rating', 'Rating', 'Рейтинг')
                            : filterSubMenu === 'year'
                              ? tr('Anul lansării', 'Release Year', 'Год')
                              : tr('Tip conținut', 'Content Type', 'Тип')}
                    </span>
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-1.5 px-1">
                  {filterSubMenu === 'type' &&
                    (
                      [
                        {
                          id: 'movie',
                          label: tr('Filme', 'Movies', 'Фильмы'),
                        },
                        {
                          id: 'series',
                          label: tr('Seriale TV', 'TV Series', 'Сериалы'),
                        },
                      ] as const
                    ).map((opt) => {
                      const checked = filterMediaType === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-initial-focus={checked ? 'true' : undefined}
                          onClick={() => {
                            setFilterMediaType(opt.id);
                            setFilterSubMenu(null);
                          }}
                          className={`w-full px-5 py-3.5 rounded-2xl flex items-center justify-between text-left transition-all focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group cursor-pointer ${checked
                              ? 'bg-white/10 border border-white/25'
                              : 'bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.05]'
                            }`}
                        >
                          <span className="text-[15px] text-white group-focus:text-[#141414] font-medium group-focus:font-semibold">
                            {opt.label}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${checked
                                ? 'border-white group-focus:border-[#141414] bg-white group-focus:bg-[#141414] text-[#141414] group-focus:text-white'
                                : 'border-zinc-500 group-focus:border-zinc-800'
                              }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {filterSubMenu === 'lang' &&
                    TV_ORIGIN_COUNTRIES.map((opt) => {
                      const checked = originCountry === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-initial-focus={checked ? 'true' : undefined}
                          onClick={() => {
                            setOriginCountry(opt.id);
                            setFilterSubMenu(null);
                          }}
                          className={`w-full px-5 py-3.5 rounded-2xl flex items-center justify-between text-left transition-all focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group cursor-pointer ${checked
                              ? 'bg-white/10 border border-white/25'
                              : 'bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.05]'
                            }`}
                        >
                          <span className="text-[15px] text-white group-focus:text-[#141414] font-medium group-focus:font-semibold">
                            {tr(opt.label, opt.labelEn, opt.labelRu)}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${checked
                                ? 'border-white group-focus:border-[#141414] bg-white group-focus:bg-[#141414] text-[#141414] group-focus:text-white'
                                : 'border-zinc-500 group-focus:border-zinc-800'
                              }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {filterSubMenu === 'genre' &&
                    TV_GENRE_PILLS.filter(
                      (opt) => adultContentEnabled || opt.id !== 'Adult'
                    ).map((opt) => {
                      const checked = selectedGenre === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-initial-focus={checked ? 'true' : undefined}
                          onClick={() => {
                            setSelectedGenre(opt.id);
                            setFilterSubMenu(null);
                          }}
                          className={`w-full px-5 py-3.5 rounded-2xl flex items-center justify-between text-left transition-all focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group cursor-pointer ${checked
                              ? 'bg-white/10 border border-white/25'
                              : 'bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.05]'
                            }`}
                        >
                          <span className="text-[15px] text-white group-focus:text-[#141414] font-medium group-focus:font-semibold">
                            {tr(opt.label, opt.labelEn, opt.labelRu)}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${checked
                                ? 'border-white group-focus:border-[#141414] bg-white group-focus:bg-[#141414] text-[#141414] group-focus:text-white'
                                : 'border-zinc-500 group-focus:border-zinc-800'
                              }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {filterSubMenu === 'rating' &&
                    LAMPA_FILTER_RATINGS.map((opt) => {
                      const checked = filterRating === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-initial-focus={checked ? 'true' : undefined}
                          onClick={() => {
                            setFilterRating(opt.id);
                            setFilterSubMenu(null);
                          }}
                          className={`w-full px-5 py-3.5 rounded-2xl flex items-center justify-between text-left transition-all focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group cursor-pointer ${checked
                              ? 'bg-white/10 border border-white/25'
                              : 'bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.05]'
                            }`}
                        >
                          <span className="text-[15px] text-white group-focus:text-[#141414] font-medium group-focus:font-semibold">
                            {tr(opt.label, opt.labelEn, opt.labelRu)}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${checked
                                ? 'border-white group-focus:border-[#141414] bg-white group-focus:bg-[#141414] text-[#141414] group-focus:text-white'
                                : 'border-zinc-500 group-focus:border-zinc-800'
                              }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {filterSubMenu === 'year' &&
                    LAMPA_FILTER_YEARS.map((opt) => {
                      const checked = filterYear === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-initial-focus={checked ? 'true' : undefined}
                          onClick={() => {
                            setFilterYear(opt.id);
                            setFilterSubMenu(null);
                          }}
                          className={`w-full px-5 py-3.5 rounded-2xl flex items-center justify-between text-left transition-all focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group cursor-pointer ${checked
                              ? 'bg-white/10 border border-white/25'
                              : 'bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.05]'
                            }`}
                        >
                          <span className="text-[15px] text-white group-focus:text-[#141414] font-medium group-focus:font-semibold">
                            {tr(opt.label, opt.labelEn, opt.labelRu)}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${checked
                                ? 'border-white group-focus:border-[#141414] bg-white group-focus:bg-[#141414] text-[#141414] group-focus:text-white'
                                : 'border-zinc-500 group-focus:border-zinc-800'
                              }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* APPLE macOS TAHOE FLOATING ROUNDED LIQUID GLASS "Каталог / Catalog" SHEET */}
      {isCatalogDrawerOpen && (
        <div
          style={{
            paddingTop: 'var(--safe-top, env(safe-area-inset-top, 0px))',
            paddingBottom: 'var(--safe-bottom, env(safe-area-inset-bottom, 0px))',
            paddingLeft: 'var(--safe-left, env(safe-area-inset-left, 0px))',
            paddingRight: 'var(--safe-right, env(safe-area-inset-right, 0px))',
          }}
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-md"
          onClick={() => setIsCatalogDrawerOpen(false)}
        >
          <div
            data-catalog-drawer="true"
            className="w-80 sm:w-[390px] m-3 sm:m-4 h-[calc(100%-1.5rem)] sm:h-[calc(100%-2rem)] rounded-[32px] tahoe-glass text-zinc-100 shadow-2xl flex flex-col overflow-hidden border border-white/15 p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 py-3 flex items-center justify-between border-b border-white/10 mb-2">
              <h2 className="text-[22px] font-bold text-white tracking-tight">
                {tr('Catalog', 'Catalog', 'Каталог')}
              </h2>
              <button
                type="button"
                data-drawer-close="true"
                onClick={() => setIsCatalogDrawerOpen(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/15 focus:bg-white focus:text-[#141414] focus:outline-none cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-1.5 px-1">
              {TV_GENRE_PILLS.filter(
                (g) => g.id !== 'top' && (adultContentEnabled || g.id !== 'Adult')
              ).map((g, idx) => {
                const active =
                  section === 'catalog' && selectedGenre === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    data-drawer-initial-focus={active || idx === 0 ? 'true' : undefined}
                    onClick={() => {
                      setOriginCountry('ALL');
                      setSelectedGenre(g.id);
                      setSection('catalog');
                      setIsCatalogDrawerOpen(false);
                    }}
                    className={`w-full px-5 py-3.5 rounded-2xl text-left text-[15px] font-medium transition-all focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:font-bold focus:outline-none cursor-pointer ${active
                        ? 'bg-white/10 border border-white/25 text-white font-bold'
                        : 'bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.05] text-white'
                      }`}
                  >
                    {tr(g.label, g.labelEn, g.labelRu)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* APPLE macOS TAHOE FLOATING ROUNDED LIQUID GLASS "Настройки / Setări Smart TV" SHEET */}
      {isSettingsDrawerOpen && (
        <div
          style={{
            paddingTop: 'var(--safe-top, env(safe-area-inset-top, 0px))',
            paddingBottom: 'var(--safe-bottom, env(safe-area-inset-bottom, 0px))',
            paddingLeft: 'var(--safe-left, env(safe-area-inset-left, 0px))',
            paddingRight: 'var(--safe-right, env(safe-area-inset-right, 0px))',
          }}
          className="fixed inset-0 z-[150] flex justify-end bg-black/75 backdrop-blur-md"
          onClick={() => {
            if (settingsSubMenu) {
              setSettingsSubMenu(null);
            } else {
              setIsSettingsDrawerOpen(false);
            }
          }}
        >
          <div
            data-settings-drawer="true"
            className="w-[min(22rem,calc(100vw-1.5rem))] sm:w-[420px] m-3 sm:m-4 h-[calc(100%-1.5rem)] sm:h-[calc(100%-2rem)] rounded-[28px] bg-[#0e121b]/95 tahoe-glass text-zinc-100 shadow-2xl flex flex-col overflow-hidden border border-white/15 p-3"
            onClick={(e) => e.stopPropagation()}
          >
            {settingsSubMenu === null ? (
              <>
                <div className="shrink-0 px-4 py-3 flex items-center justify-between border-b border-white/10 mb-2">
                  <div>
                    <h2 className="text-[22px] font-bold text-white tracking-tight">
                      {typeof document !== 'undefined' &&
                      document.documentElement.classList.contains('hardware-tv-gpu')
                        ? tr('Setări Smart TV', 'Smart TV Settings', 'Настройки')
                        : tr('Setări', 'Settings', 'Настройки')}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {tr(
                        `Profil activ: ${activeProfile.name}`,
                        `Active profile: ${activeProfile.name}`,
                        `Профиль: ${activeProfile.name}`
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-drawer-close="true"
                    onClick={() => setIsSettingsDrawerOpen(false)}
                    aria-label={tr('Închide Setări', 'Close Settings', 'Закрыть')}
                    title={tr('Închide (Esc)', 'Close (Esc)', 'Закрыть (Esc)')}
                    className="w-11 h-11 sm:w-10 sm:h-10 rounded-full flex items-center justify-center bg-white/[0.08] text-zinc-200 hover:text-white hover:bg-white/15 focus:bg-white focus:text-[#141414] cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto overflow-x-hidden space-y-2 px-1">
                  {/* 0A. Profil Activ & Schimbare Rapidă Utilizator (Prioritatea #1) */}
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`relative w-9 h-9 rounded-full bg-gradient-to-br ${activeProfile.avatarBg} flex items-center justify-center text-xs font-black text-white shadow overflow-hidden shrink-0 ring-2 ring-emerald-400`}
                        >
                          {activeProfile.avatarUrl ? (
                            <img
                              src={activeProfile.avatarUrl}
                              alt={activeProfile.name}
                              className="w-full h-full rounded-full object-cover"
                            />
                          ) : (
                            activeProfile.name.slice(0, 1).toUpperCase() || 'E'
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                            {tr('Conectat acum pe:', 'Connected now:', 'Активный профиль:')}
                          </div>
                          <div className="text-base font-black text-white truncate">
                            {activeProfile.name}
                          </div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-emerald-400 text-zinc-950 text-[11px] font-black uppercase tracking-wider shrink-0 shadow">
                        {tr('ACTIV', 'ACTIVE', 'АКТИВЕН')}
                      </span>
                    </div>

                    {/* Direct 1-Click Profile Switcher Buttons right inside Settings */}
                    {Array.isArray(tvProfiles) && tvProfiles.length > 1 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-zinc-300">
                          {typeof document !== 'undefined' &&
                          document.documentElement.classList.contains('hardware-tv-gpu')
                            ? tr(
                                'Apasă OK pe un profil pentru conectare directă:',
                                'Press OK on a profile to sign in directly:',
                                'Нажмите OK на профиль для быстрого входа:'
                              )
                            : tr(
                                'Schimbă rapid profilul:',
                                'Quick switch profile:',
                                'Быстрая смена профиля:'
                              )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {tvProfiles.map((prof: SmartTvProfile) => {
                            const isCur = prof.id === activeProfileId;
                            const hasPin = Boolean(prof.pin && prof.pin.trim());
                            return (
                              <button
                                key={`quick_switch_${prof.id}`}
                                type="button"
                                data-drawer-initial-focus={isCur ? 'true' : undefined}
                                onClick={() => {
                                  if (hasPin && !isCur) {
                                    setIsSettingsDrawerOpen(false);
                                    setEditingProfileId(null);
                                    setIsHandoffModalOpen(true);
                                    return;
                                  }
                                  handleSelectProfile(prof.id);
                                  setIsSettingsDrawerOpen(false);
                                }}
                                className={`h-11 px-3 rounded-xl flex items-center justify-between gap-2 text-left transition-all focus:outline-none focus:ring-4 focus:ring-white focus:bg-white focus:text-zinc-950 cursor-pointer border ${
                                  isCur
                                    ? 'bg-emerald-400 text-zinc-950 border-emerald-200 font-black shadow'
                                    : 'bg-white/[0.08] hover:bg-white/20 text-white border-white/15 font-bold'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-6 h-6 rounded-full bg-gradient-to-br ${prof.avatarBg} flex items-center justify-center text-[10px] font-black text-white overflow-hidden shrink-0`}
                                  >
                                    {prof.avatarUrl ? (
                                      <img
                                        src={prof.avatarUrl}
                                        alt={prof.name}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      prof.name.slice(0, 1).toUpperCase()
                                    )}
                                  </span>
                                  <span className="text-xs truncate">{prof.name}</span>
                                </span>
                                <span className="text-[10px] font-extrabold uppercase shrink-0">
                                  {isCur
                                    ? tr('Activ', 'Active', 'Актив')
                                    : hasPin
                                      ? 'PIN'
                                      : tr('Intră', 'Sign In', 'Войти')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      data-drawer-initial-focus={
                        !Array.isArray(tvProfiles) || tvProfiles.length <= 1
                          ? 'true'
                          : undefined
                      }
                      onClick={() => {
                        setIsSettingsDrawerOpen(false);
                        setEditingProfileId(null);
                        setIsHandoffModalOpen(true);
                      }}
                      className="w-full h-10 px-4 rounded-xl flex items-center justify-between gap-2 bg-white/10 hover:bg-white hover:text-zinc-950 focus:bg-white focus:text-zinc-950 focus:ring-4 focus:ring-white focus:outline-none text-white text-xs font-extrabold transition-all cursor-pointer"
                    >
                      <span>
                        {tr(
                          'Ecran Complet Profiluri (Schimbă / Adaugă / PIN)',
                          'Full Profile Screen (Switch / Add / PIN)',
                          'Все профили (Сменить / Добавить / PIN)'
                        )}
                      </span>
                      <Users className="w-4 h-4 shrink-0" />
                    </button>
                  </div>

                  {/* 0B. Limba Interfeței (EN / RO / RU) */}
                  <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/[0.06] space-y-2.5">
                    <div className="text-[14px] font-semibold text-white">
                      {tr(
                        'Limba Interfeței / Interface Language',
                        'Interface Language / Limba Interfeței',
                        'Язык интерфейса / Interface Language'
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'en', label: 'EN • English' },
                          { id: 'ro', label: 'RO • Română' },
                          { id: 'ru', label: 'RU • Русский' },
                        ] as const
                      ).map((lOpt) => {
                        const isCur = uiLang === lOpt.id;
                        return (
                          <button
                            key={`settings_lang_${lOpt.id}`}
                            type="button"
                            onClick={() => switchUiLang(lOpt.id)}
                            className={`h-9 rounded-full text-xs font-extrabold transition-all focus:outline-none focus:ring-2 focus:ring-white cursor-pointer ${isCur
                                ? 'bg-white text-zinc-950 shadow'
                                : 'bg-white/[0.06] hover:bg-white/[0.12] focus:bg-white focus:text-[#141414] text-zinc-200'
                              }`}
                          >
                            {lOpt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 0B. Temă Vizuală Smart TV (Cinema Dark vs Ambient Slate TV) */}
                  <button
                    type="button"
                    onClick={() =>
                      updateTvSetting(
                        'tvTheme',
                        tvSettings.tvTheme === 'ambient' ? 'dark' : 'ambient'
                      )
                    }
                    className="w-full px-5 py-3.5 rounded-2xl flex items-center justify-between gap-3 text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-white group-focus:text-[#141414] flex items-center gap-2">
                        <span>
                          {tr(
                            'Temă Vizuală Smart TV',
                            'Smart TV Visual Theme',
                            'Тема оформления Smart TV'
                          )}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                            tvSettings.tvTheme === 'ambient'
                              ? 'bg-amber-400 text-zinc-950'
                              : 'bg-blue-600 text-white'
                          }`}
                        >
                          {tvSettings.tvTheme === 'ambient'
                            ? tr('Ambient Deschis', 'Ambient Light', 'Светлая Ambient')
                            : tr('Cinema Dark', 'Cinema Dark', 'Темная Cinema')}
                        </span>
                      </div>
                      <div className="text-[12px] text-zinc-300 group-focus:text-zinc-800 mt-0.5 font-medium">
                        {tvSettings.tvTheme === 'ambient'
                          ? tr(
                              'Titanium Slate (Deschis confortabil pentru TV, fără alb orbitor)',
                              'Titanium Slate (Soft daylight theme for TV, no harsh white glare)',
                              'Titanium Slate (Мягкая светлая тема для ТВ без резкого белого)'
                            )
                          : tr(
                              'Cinema Dark (Negru profund pentru OLED / QLED)',
                              'Cinema Dark (Deep contrast for OLED / QLED)',
                              'Cinema Dark (Глубокий темный режим для ТВ)'
                            )}
                      </div>
                    </div>
                  </button>

                  {/* 1. Pistă Audio Implicită (Limbă Originală / Dublaj) */}
                  <button
                    type="button"
                    onClick={() => setSettingsSubMenu('audio')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr(
                        'Limbă Audio Implicită',
                        'Default Audio Track',
                        'Аудиодорожка по умолчанию'
                      )}
                    </div>
                    <div className="text-[12px] text-zinc-300 group-focus:text-zinc-800 mt-0.5 font-medium">
                      {SMART_TV_AUDIO_OPTIONS.find(
                        (o) => o.id === tvSettings.defaultAudioPref
                      )?.label || 'Limba Originală'}
                    </div>
                  </button>

                  {/* 2. Subtitrare Automată Implicită (RO / RU / EN / Oprit) */}
                  <button
                    type="button"
                    onClick={() => setSettingsSubMenu('subtitles')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr(
                        'Subtitrare Automată Implicită',
                        'Default Subtitle Language',
                        'Субтитры по умолчанию'
                      )}
                    </div>
                    <div className="text-[12px] text-zinc-200 group-focus:text-zinc-800 mt-0.5 font-medium">
                      {SMART_TV_SUB_LANG_OPTIONS.find(
                        (o) => o.id === tvSettings.defaultSubLang
                      )?.label || 'RO • Română'}
                    </div>
                  </button>

                  {/* 3. Mărime Font Subtitrare TV */}
                  <button
                    type="button"
                    onClick={() => setSettingsSubMenu('subSize')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr(
                        'Mărime Font Subtitrare',
                        'Subtitle Font Size',
                        'Размер субтитров'
                      )}
                    </div>
                    <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                      {SMART_TV_SUB_SIZE_OPTIONS.find(
                        (o) => o.id === tvSettings.defaultSubFontSize
                      )?.label || 'Mare — Smart TV (125%)'}
                    </div>
                  </button>

                  {/* 4. Calitate Video Implicită (4K / 1080p / 720p / 480p / Auto) */}
                  <button
                    type="button"
                    onClick={() => setSettingsSubMenu('quality')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr(
                        'Calitate Video Implicită',
                        'Default Video Quality',
                        'Качество видео'
                      )}
                    </div>
                    <div className="text-[12px] text-zinc-300 group-focus:text-zinc-800 mt-0.5 font-medium">
                      {SMART_TV_QUALITY_OPTIONS.find(
                        (o) => o.id === tvSettings.defaultVideoQuality
                      )?.label || 'Maximă Disponibilă (4K / 1080p)'}
                    </div>
                  </button>

                  {/* 5. Server / Sursă Video Implicită */}
                  <button
                    type="button"
                    onClick={() => setSettingsSubMenu('server')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr(
                        'Sursă Video Implicită',
                        'Default Video Source / Server',
                        'Источник видео'
                      )}
                    </div>
                    <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                      {SMART_TV_SERVER_OPTIONS.find(
                        (o) => o.id === tvSettings.defaultVodServer
                      )?.label || 'Automat — Cea mai bună calitate'}
                    </div>
                  </button>

                  {/* 6. Ascundere Automată OSD & Info în Player */}
                  <button
                    type="button"
                    onClick={() => setSettingsSubMenu('osd')}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                      {tr(
                        'Ascundere Automată Controale Player',
                        'Player Controls Auto-Hide',
                        'Автоскрытие интерфейса'
                      )}
                    </div>
                    <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                      {SMART_TV_OSD_OPTIONS.find(
                        (o) => o.id === tvSettings.osdAutoHideSec
                      )?.label || 'După 4 secunde'}
                    </div>
                  </button>

                  {/* 7. Toggle Ecran Complet Automat la Play */}
                  <button
                    type="button"
                    onClick={() =>
                      updateTvSetting(
                        'autoFullscreenOnPlay',
                        !tvSettings.autoFullscreenOnPlay
                      )
                    }
                    className="w-full px-5 py-3.5 rounded-2xl flex items-center justify-between text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div>
                      <div className="text-[15px] font-semibold text-white group-focus:text-[#141414]">
                        {tr(
                          'Fullscreen Automat la Redare',
                          'Auto-Fullscreen on Play',
                          'Полный экран при запуске'
                        )}
                      </div>
                      <div className="text-[12px] text-zinc-400 group-focus:text-zinc-800 mt-0.5">
                        {tvSettings.autoFullscreenOnPlay
                          ? tr(
                            'Activat — intră automat în Fullscreen la Play',
                            'Enabled — enters Fullscreen automatically on Play',
                            'Включено — автопереход в полный экран'
                          )
                          : tr(
                            'Dezactivat — păstrează fereastra curentă',
                            'Disabled — keeps current window size',
                            'Выключено — сохраняет размер окна'
                          )}
                      </div>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${tvSettings.autoFullscreenOnPlay
                          ? 'border-blue-400 bg-blue-400 text-[#141414]'
                          : 'border-zinc-500 group-focus:border-zinc-800'
                        }`}
                    >
                      {tvSettings.autoFullscreenOnPlay && (
                        <span className="text-xs font-black"></span>
                      )}
                    </span>
                  </button>

                  {/* 8. Conținut pentru Adulți (18+) & Mediateca iEdem — VIZIBIL EXCLUSIV PENTRU PROFILUL ADMIN JEKA DEBLOCAT */}
                  {!isPinLockRequired && isAdminJekaProfile(activeProfile) && (
                    <>
                      <div className="w-full p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-emerald-500/25 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold text-white flex flex-wrap items-center gap-2">
                              <span>
                                {tr(
                                  'Control Acces Kinozal (Doar JEKA)',
                                  'Kinozal Access Control (JEKA Admin Only)',
                                  'Управление доступом Kinozal (Только JEKA)'
                                )}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                ADMIN JEKA
                              </span>
                            </div>
                            <div className="text-[12px] text-zinc-400 mt-0.5">
                              {tr(
                                'Decizi exclusiv de aici ce profiluri au acces la modulul Kinozal (Filme & Seriale RU) și lista TV iEdem. Implicit este activ doar pentru JEKA.',
                                'Decide exclusively from here which profiles can access Kinozal (RU Movies & Series) & TV. Enabled by default only for JEKA.',
                                'Только вы решаете здесь, у каких профилей есть доступ к Kinozal. По умолчанию включено только для JEKA.'
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2 pt-1">
                          {(Array.isArray(tvProfiles) ? tvProfiles : []).map(
                            (prof: SmartTvProfile) => {
                              const isProfKids = Boolean(prof.isKids);
                              const profAllowed = canProfileAccessIedem(prof);
                              const isJeka = isAdminJekaProfile(prof);

                              return (
                                <button
                                  key={`iedem_perm_${prof.id}`}
                                  type="button"
                                  disabled={isProfKids}
                                  onClick={() => {
                                    if (isProfKids) return;
                                    const nextAllowed = !profAllowed;
                                    const nextProfiles = (
                                      Array.isArray(tvProfiles)
                                        ? tvProfiles
                                        : []
                                    ).map((p: SmartTvProfile) =>
                                      p.id === prof.id
                                        ? {
                                            ...p,
                                            allowIedemContent: nextAllowed,
                                            updatedAt: Date.now(),
                                          }
                                        : p
                                    );
                                    setTvProfiles(nextProfiles);
                                    saveTvProfiles(nextProfiles);
                                    if (
                                      prof.id === activeProfile?.id &&
                                      !nextAllowed
                                    ) {
                                      if (section === 'iedem_vod') {
                                        setSection('home');
                                      }
                                      if (tvRegionId === 'IEDEM') {
                                        setTvRegionId('FAV');
                                      }
                                    }
                                  }}
                                  className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left border transition-all focus:outline-none focus:ring-2 focus:ring-white ${
                                    isProfKids
                                      ? 'bg-white/[0.02] border-white/[0.04] opacity-55 cursor-not-allowed'
                                      : profAllowed
                                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 cursor-pointer'
                                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.07] cursor-pointer'
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    {prof.avatarUrl ? (
                                      <img
                                        src={prof.avatarUrl}
                                        alt={prof.name}
                                        className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/15"
                                      />
                                    ) : (
                                      <div
                                        className={`w-8 h-8 rounded-lg bg-gradient-to-br ${prof.avatarBg} flex items-center justify-center text-xs font-black text-white shrink-0`}
                                      >
                                        {prof.avatarEmoji ||
                                          prof.name.slice(0, 1)}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
                                        <span>{prof.name}</span>
                                        {isJeka && (
                                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 font-extrabold">
                                            TU (ADMIN)
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-zinc-400 truncate">
                                        {isProfKids
                                          ? tr(
                                              'Profil Copii — Kinozal este blocat permanent',
                                              'Kids Profile — Kinozal permanently blocked',
                                              'Детский профиль — Kinozal заблокирован'
                                            )
                                          : profAllowed
                                            ? tr(
                                                'Kinozal (Filme & Seriale RU) este PERMIS pe acest profil',
                                                'Kinozal (RU Movies & Series) is ALLOWED on this profile',
                                                'Kinozal (Медиатека и ТВ) РАЗРЕШЕН для этого профиля'
                                              )
                                            : tr(
                                                'Kinozal (Filme & Seriale RU) este ASCUNS pe acest profil',
                                                'Kinozal (RU Movies & Series) is HIDDEN on this profile',
                                                'Kinozal (Медиатека и ТВ) СКРЫТ для этого профиля'
                                              )}
                                      </div>
                                    </div>
                                  </div>

                                  <span
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${
                                      isProfKids
                                        ? 'bg-zinc-800 text-zinc-500'
                                        : profAllowed
                                          ? 'bg-emerald-600 text-white shadow'
                                          : 'bg-zinc-700 text-zinc-300'
                                    }`}
                                  >
                                    {isProfKids
                                      ? tr('BLOCAT', 'LOCKED', 'БЛОК')
                                      : profAllowed
                                        ? 'Kinozal ON'
                                        : 'OFF'}
                                  </span>
                                </button>
                              );
                            }
                          )}
                        </div>
                      </div>

                      <div className="w-full p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-rose-500/25 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold text-white flex flex-wrap items-center gap-2">
                              <span>
                                {tr(
                                  'Control Acces Canale 18+ (Doar JEKA)',
                                  '18+ Channels Access Control (JEKA Admin Only)',
                                  'Управление доступом 18+ (Только JEKA)'
                                )}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/40">
                                ADMIN JEKA
                              </span>
                            </div>
                            <div className="text-[12px] text-zinc-400 mt-0.5">
                              {tr(
                                'Decizi exclusiv de aici ce profiluri au acces la canalele și filmele pentru adulți (18+). Celelalte profiluri nu văd această setare.',
                                'Decide exclusively from here which profiles can access 18+ adult channels. Other profiles cannot see this setting.',
                                'Только вы решаете здесь, у каких профилей есть доступ к каналам 18+. Другие профили не видят эту настройку.'
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2 pt-1">
                          {(Array.isArray(tvProfiles) ? tvProfiles : []).map(
                            (prof: SmartTvProfile) => {
                              const isProfKids = Boolean(prof.isKids);
                              const profAllowed = canProfileAccessAdult(prof);
                              const isJeka = isAdminJekaProfile(prof);

                              return (
                                <button
                                  key={`adult_perm_${prof.id}`}
                                  type="button"
                                  disabled={isProfKids}
                                  onClick={() => {
                                    if (isProfKids) return;
                                    const nextAllowed = !profAllowed;
                                    const nextProfiles = (
                                      Array.isArray(tvProfiles)
                                        ? tvProfiles
                                        : []
                                    ).map((p: SmartTvProfile) =>
                                      p.id === prof.id
                                        ? {
                                            ...p,
                                            allowAdultContent: nextAllowed,
                                            updatedAt: Date.now(),
                                          }
                                        : p
                                    );
                                    setTvProfiles(nextProfiles);
                                    saveTvProfiles(nextProfiles);
                                    if (prof.id === activeProfile?.id) {
                                      setAdultContentEnabled(nextAllowed);
                                      if (!nextAllowed) {
                                        if (tvRegionId === 'ADULT')
                                          setTvRegionId('FAV');
                                        if (tvCategoryId === 'ADULT')
                                          setTvCategoryId('ALL');
                                        if (selectedGenre === 'Adult')
                                          setSelectedGenre('top');
                                      }
                                    }
                                  }}
                                  className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left border transition-all focus:outline-none focus:ring-2 focus:ring-white ${
                                    isProfKids
                                      ? 'bg-white/[0.02] border-white/[0.04] opacity-55 cursor-not-allowed'
                                      : profAllowed
                                        ? 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 cursor-pointer'
                                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.07] cursor-pointer'
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    {prof.avatarUrl ? (
                                      <img
                                        src={prof.avatarUrl}
                                        alt={prof.name}
                                        className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/15"
                                      />
                                    ) : (
                                      <div
                                        className={`w-8 h-8 rounded-lg bg-gradient-to-br ${prof.avatarBg} flex items-center justify-center text-xs font-black text-white shrink-0`}
                                      >
                                        {prof.avatarEmoji ||
                                          prof.name.slice(0, 1)}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
                                        <span>{prof.name}</span>
                                        {isJeka && (
                                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 font-extrabold">
                                            TU (ADMIN)
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-zinc-400 truncate">
                                        {isProfKids
                                          ? tr(
                                              'Profil Copii — Canalele 18+ sunt blocate permanent',
                                              'Kids Profile — 18+ channels permanently blocked',
                                              'Детский профиль — каналы 18+ заблокированы'
                                            )
                                          : profAllowed
                                            ? tr(
                                                'Canalele 18+ (Adulți) sunt PERMISE pe acest profil',
                                                '18+ Adult channels are ALLOWED on this profile',
                                                'Каналы 18+ РАЗРЕШЕНЫ для этого профиля'
                                              )
                                            : tr(
                                                'Canalele 18+ (Adulți) sunt ASCUNSE pe acest profil',
                                                '18+ Adult channels are HIDDEN on this profile',
                                                'Каналы 18+ СКРЫТЫ для этого профиля'
                                              )}
                                      </div>
                                    </div>
                                  </div>

                                  <span
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${
                                      isProfKids
                                        ? 'bg-zinc-800 text-zinc-500'
                                        : profAllowed
                                          ? 'bg-rose-500 text-white shadow'
                                          : 'bg-zinc-700 text-zinc-300'
                                    }`}
                                  >
                                    {isProfKids
                                      ? tr('BLOCAT', 'LOCKED', 'БЛОК')
                                      : profAllowed
                                        ? '18+ ON'
                                        : 'OFF'}
                                  </span>
                                </button>
                              );
                            }
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  {/* 9. Șterge Istoricul de Vizionare */}
                  <button
                    type="button"
                    onClick={handleClearAllWatchProgress}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[14px] font-medium text-zinc-300 group-focus:text-[#141414]">
                      {tr(
                        `Șterge Istoricul pentru ${activeProfile.name} (${historyList.length})`,
                        `Clear Watch History for ${activeProfile.name} (${historyList.length})`,
                        `Очистить историю (${activeProfile.name}: ${historyList.length})`
                      )}
                    </div>
                  </button>

                  {/* 10. Resetează Setările Smart TV la valorile din fabrică */}
                  <button
                    type="button"
                    onClick={() => {
                      setTvSettings(DEFAULT_SMART_TV_SETTINGS);
                      saveSmartTvSettings(
                        DEFAULT_SMART_TV_SETTINGS,
                        activeProfileId
                      );
                      setPreferredSubLang('ro');
                    }}
                    className="w-full px-5 py-3.5 rounded-2xl text-left bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] focus:bg-gradient-to-r focus:from-[#e4e4e7] focus:via-[#ffffff] focus:to-[#d4d4d8] focus:text-[#141414] focus:outline-none group transition-all cursor-pointer"
                  >
                    <div className="text-[14px] font-medium text-zinc-300 group-focus:text-[#141414]">
                      {tr(
                        'Resetează la Setările Implicite',
                        'Reset to Default Settings',
                        'Сбросить настройки'
                      )}
                    </div>
                  </button>
                </div>
              </>
            ) : (
              /* SUB-MENUS FOR SMART TV SETTINGS */
              <>
                <div className="px-7 py-6 flex items-center justify-between border-b border-white/[0.06]">
                  <button
                    type="button"
                    data-drawer-close="true"
                    onClick={() => setSettingsSubMenu(null)}
                    className="inline-flex items-center gap-2 text-left text-white hover:text-zinc-300 cursor-pointer"
                  >
                    <ChevronLeft className="w-6 h-6" />
                    <span className="text-[22px] font-normal tracking-tight">
                      {settingsSubMenu === 'audio'
                        ? 'Limbă Audio Implicită'
                        : settingsSubMenu === 'subtitles'
                          ? 'Subtitrare Automată'
                          : settingsSubMenu === 'subSize'
                            ? 'Mărime Font Subtitrare'
                            : settingsSubMenu === 'quality'
                              ? 'Calitate Video Implicită'
                              : settingsSubMenu === 'server'
                                ? 'Sursă Video Implicită'
                                : 'Ascundere Controale'}
                    </span>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto overflow-x-hidden divide-y divide-white/[0.04]">
                  {settingsSubMenu === 'audio' &&
                    SMART_TV_AUDIO_OPTIONS.map((opt) => {
                      const checked = tvSettings.defaultAudioPref === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-item="true"
                          onClick={() => {
                            updateTvSetting('defaultAudioPref', opt.id);
                            if (resolvedDirectStream?.audioNames?.length) {
                              const nextIdx = resolveAudioTrackIndexByPreference(
                                resolvedDirectStream.audioNames,
                                opt.id
                              );
                              setSelectedAudioTrackIdx(nextIdx);
                            }
                            setSettingsSubMenu(null);
                          }}
                          className={`w-full px-7 py-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#2e2e2e]'
                              : 'hover:bg-[#2e2e2e] focus:bg-[#2e2e2e]'
                          }`}
                        >
                          <div>
                            <div className="text-[15px] text-white font-medium">
                              {opt.label}
                            </div>
                            <div className="text-[12px] text-zinc-400 mt-0.5">
                              {opt.desc}
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 ${
                              checked
                                ? 'border-white bg-white text-[#212121]'
                                : 'border-zinc-500'
                            }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {settingsSubMenu === 'subtitles' &&
                    SMART_TV_SUB_LANG_OPTIONS.map((opt) => {
                      const checked = tvSettings.defaultSubLang === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-item="true"
                          onClick={() => {
                            updateTvSetting('defaultSubLang', opt.id);
                            if (opt.id === 'off') {
                              if (activeVodItem && typeof handleQuickSubLangSwitch === 'function') {
                                void handleQuickSubLangSwitch('off');
                              } else {
                                setActiveSubVttUrl(null);
                                setActiveSubLabel('');
                                setActiveSubCues([]);
                              }
                            } else {
                              setPreferredSubLang(opt.id);
                              if (activeVodItem) {
                                void handleQuickSubLangSwitch(opt.id);
                              }
                            }
                            setSettingsSubMenu(null);
                          }}
                          className={`w-full px-7 py-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#2e2e2e]'
                              : 'hover:bg-[#2e2e2e] focus:bg-[#2e2e2e]'
                          }`}
                        >
                          <div>
                            <div className="text-[15px] text-white font-medium">
                              {opt.label}
                            </div>
                            <div className="text-[12px] text-zinc-400 mt-0.5">
                              {opt.desc}
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 ${
                              checked
                                ? 'border-white bg-white text-[#212121]'
                                : 'border-zinc-500'
                            }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {settingsSubMenu === 'subSize' &&
                    SMART_TV_SUB_SIZE_OPTIONS.map((opt) => {
                      const checked = tvSettings.defaultSubFontSize === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-item="true"
                          onClick={() => {
                            updateTvSetting('defaultSubFontSize', opt.id);
                            setSettingsSubMenu(null);
                          }}
                          className={`w-full px-7 py-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#2e2e2e]'
                              : 'hover:bg-[#2e2e2e] focus:bg-[#2e2e2e]'
                          }`}
                        >
                          <span className="text-[16px] text-white font-normal">
                            {opt.label}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 ${
                              checked
                                ? 'border-white bg-white text-[#212121]'
                                : 'border-zinc-500'
                            }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {settingsSubMenu === 'quality' &&
                    SMART_TV_QUALITY_OPTIONS.map((opt) => {
                      const checked = tvSettings.defaultVideoQuality === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-item="true"
                          onClick={() => {
                            updateTvSetting('defaultVideoQuality', opt.id);
                            setSettingsSubMenu(null);
                          }}
                          className={`w-full px-7 py-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#2e2e2e]'
                              : 'hover:bg-[#2e2e2e] focus:bg-[#2e2e2e]'
                          }`}
                        >
                          <div>
                            <div className="text-[15px] text-white font-medium">
                              {opt.label}
                            </div>
                            <div className="text-[12px] text-zinc-400 mt-0.5">
                              {opt.desc}
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 ${
                              checked
                                ? 'border-white bg-white text-[#212121]'
                                : 'border-zinc-500'
                            }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {settingsSubMenu === 'server' &&
                    SMART_TV_SERVER_OPTIONS.map((opt) => {
                      const checked = tvSettings.defaultVodServer === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-item="true"
                          onClick={() => {
                            updateTvSetting('defaultVodServer', opt.id);
                            if (opt.id !== 'auto_best') {
                              setActiveServer(opt.id);
                            } else if (
                              resolvedDirectStream?.ok &&
                              (resolvedDirectStream.dashUrl ||
                                resolvedDirectStream.hlsUrl)
                            ) {
                              setActiveServer('kinogram_hls');
                            } else if (activeVodItem) {
                              setActiveServer('vidspark');
                            }
                            setSettingsSubMenu(null);
                          }}
                          className={`w-full px-7 py-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#2e2e2e]'
                              : 'hover:bg-[#2e2e2e] focus:bg-[#2e2e2e]'
                          }`}
                        >
                          <div>
                            <div className="text-[15px] text-white font-medium">
                              {opt.label}
                            </div>
                            <div className="text-[12px] text-zinc-400 mt-0.5">
                              {opt.desc}
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 ${
                              checked
                                ? 'border-white bg-white text-[#212121]'
                                : 'border-zinc-500'
                            }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                  {settingsSubMenu === 'osd' &&
                    SMART_TV_OSD_OPTIONS.map((opt) => {
                      const checked = tvSettings.osdAutoHideSec === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-drawer-item="true"
                          onClick={() => {
                            updateTvSetting('osdAutoHideSec', opt.id);
                            setSettingsSubMenu(null);
                          }}
                          className={`w-full px-7 py-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#2e2e2e]'
                              : 'hover:bg-[#2e2e2e] focus:bg-[#2e2e2e]'
                          }`}
                        >
                          <span className="text-[16px] text-white font-normal">
                            {opt.label}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 ${
                              checked
                                ? 'border-white bg-white text-[#212121]'
                                : 'border-zinc-500'
                            }`}
                          >
                            {checked && (
                              <span className="text-xs font-black"></span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* DEDICATED FULLSCREEN SMART TV RADIO PLAYER MODAL (Apple Music / Roon Obsidian & Warm Gold Studio) */}
      {isTvRadioPlayerOpen && currentStation && (() => {
        const isCurrentRadioFav = favorites.some((f: Station) =>
          isSameRadioStation(f, currentStation)
        );
        const heroCoverUrl =
          activeRadioTrack?.coverUrl || activeRadioTrack?.artistAvatarUrl || '';
        const heroTitle =
          activeRadioTrack?.title || nowPlayingTitle || currentStation.name;
        const heroArtist =
          activeRadioTrack?.artist ||
          (activeRadioTrack?.title || nowPlayingTitle
            ? currentStation.name
            : currentStation.country || 'Transmisiune în direct');
        const stationList = radioStations.length > 0 ? radioStations : favorites;
        const effectiveVolPct = Math.round((isMuted ? 0 : volume) * 100);
        const openSongInMusic = () => {
          if (!activeRadioTrack) return;
          const q = activeRadioTrack.artist
            ? `${activeRadioTrack.artist} ${activeRadioTrack.title}`
            : activeRadioTrack.title;
          window.dispatchEvent(
            new CustomEvent('smartcinema:open-music-query', {
              detail: {
                query: q,
                label: activeRadioTrack.artist
                  ? `${activeRadioTrack.title} — ${activeRadioTrack.artist}`
                  : activeRadioTrack.title,
              },
            })
          );
        };
        const openArtistInMusic = () => {
          if (!activeRadioTrack) return;
          const artistQ = activeRadioTrack.artist || activeRadioTrack.title;
          window.dispatchEvent(
            new CustomEvent('smartcinema:open-music-query', {
              detail: { query: artistQ, label: artistQ },
            })
          );
        };

        return (
          <div
            data-tv-radio-full-player="true"
            role="dialog"
            aria-modal="true"
            aria-label={currentStation.name}
            style={{
              paddingTop: 'max(1.25rem, calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.5rem))',
              paddingBottom: 'max(1.25rem, calc(var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 0.5rem))',
              paddingLeft: 'max(1.25rem, var(--safe-left, env(safe-area-inset-left, 0px)))',
              paddingRight: 'max(1.25rem, var(--safe-right, env(safe-area-inset-right, 0px)))',
            }}
            className="fixed inset-0 z-[125] w-full max-w-[100vw] bg-[#06070A] flex flex-col justify-between p-4 sm:p-8 overflow-y-auto overflow-x-hidden overscroll-x-none"
            onClick={() => setIsTvRadioPlayerOpen(false)}
          >
            {/* Full-bleed Ambient Artwork Wash */}
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
              {(heroCoverUrl || currentStation.favicon) && (
                <img
                  src={heroCoverUrl || currentStation.favicon}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="w-full h-full object-cover opacity-30 blur-[96px] scale-125 saturate-150 select-none"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-[#06070A]/75 via-[#06070A]/65 to-[#06070A]/95" />
            </div>

            {/* Minimal Top Bar */}
            <div
              className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                autoFocus
                onTouchStart={(e) => {
                  const t = e.touches?.[0];
                  if (t) modalBackTouchRef.current = { x: t.clientX, y: t.clientY };
                }}
                onTouchEnd={(e) => {
                  const start = modalBackTouchRef.current;
                  modalBackTouchRef.current = null;
                  const t = e.changedTouches?.[0];
                  if (
                    start &&
                    t &&
                    (Math.abs(t.clientX - start.x) > 20 ||
                      Math.abs(t.clientY - start.y) > 20)
                  ) {
                    return;
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  runDeduplicatedBack(() => setIsTvRadioPlayerOpen(false));
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  runDeduplicatedBack(() => setIsTvRadioPlayerOpen(false));
                }}
                className="min-h-[44px] px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.1] text-white font-semibold text-sm inline-flex items-center gap-2 backdrop-blur-xl transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E2BE74] touch-manipulation"
              >
                <ArrowLeft className="w-4 h-4 text-[#E2BE74]" />
                <span>{tr('Înapoi', 'Back', 'Назад')}</span>
              </button>

              {/* Subtle Live Station Status Pill */}
              <div className="hidden sm:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.09] backdrop-blur-xl text-xs font-medium text-white/80 min-w-0 max-w-[46vw]">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    playerStatus === 'playing'
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                      : playerStatus === 'loading'
                        ? 'bg-[#E2BE74] animate-pulse'
                        : 'bg-white/35'
                  }`}
                />
                <span className="truncate font-semibold text-white">
                  {currentStation.name}
                </span>
                {currentStation.bitrate ? (
                  <span className="text-white/45 shrink-0 tabular-nums">
                    {currentStation.bitrate} kbps
                  </span>
                ) : null}
              </div>

              {/* Right Utility Icons: Favorite (Solid Red Heart), Reload, PiP */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-tv-radio-modal-fav="true"
                  aria-pressed={isCurrentRadioFav}
                  aria-label={
                    isCurrentRadioFav
                      ? tr('Elimină de la Favorite', 'Remove from Favorites', 'Удалить из избранного')
                      : tr('Adaugă la Favorite', 'Add to Favorites', 'В избранное')
                  }
                  onClick={() => toggleFavorite(currentStation)}
                  className={`w-11 h-11 rounded-full border flex items-center justify-center backdrop-blur-xl transition active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-white ${
                    isCurrentRadioFav
                      ? 'bg-rose-500/20 border-rose-500/50 text-rose-500 hover:bg-rose-500/30'
                      : 'bg-white/[0.08] border-white/[0.1] text-white/75 hover:bg-white/[0.16] hover:text-white'
                  }`}
                >
                  <Heart
                    className={`w-5 h-5 ${
                      isCurrentRadioFav ? 'fill-rose-500 text-rose-500' : ''
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => triggerStreamReload()}
                  title={tr('Reîncarcă fluxul audio', 'Reload stream', 'Перезагрузить поток')}
                  aria-label="Reîncarcă fluxul audio"
                  className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.1] text-white/80 hover:text-white flex items-center justify-center backdrop-blur-xl transition active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-white"
                >
                  <RefreshCw className="w-[18px] h-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() => void toggleRadioPip()}
                  title={tr('MiniPlayer flotant (PiP)', 'Picture-in-Picture', 'Картинка в картинке')}
                  aria-label="MiniPlayer flotant"
                  className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.1] text-white/80 hover:text-white flex items-center justify-center backdrop-blur-xl transition active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-white"
                >
                  <PictureInPicture2 className="w-[18px] h-[18px]" />
                </button>
              </div>
            </div>

            {/* Center Editorial Hero Stage: Single Sculptural Artwork + Clean Typography + Transport & Volume */}
            <div
              className="relative z-10 my-auto py-6 sm:py-8 max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-[auto_minmax(0,1fr)] items-center gap-8 lg:gap-14"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Single Heroic Artwork (Song Cover primary, with subtle corner Station Logo badge) */}
              <div className="relative mx-auto shrink-0">
                {heroCoverUrl ? (
                  <button
                    type="button"
                    onClick={openSongInMusic}
                    title={tr(
                      'Deschide piesa în Muzică',
                      'Open song in Music',
                      'Открыть трек в Музыке'
                    )}
                    className="relative block w-60 h-60 sm:w-72 sm:h-72 lg:w-[340px] lg:h-[340px] rounded-[28px] overflow-hidden shadow-[0_32px_90px_rgba(0,0,0,0.85)] ring-1 ring-white/15 bg-zinc-950 group cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E2BE74]"
                  >
                    <img
                      src={heroCoverUrl}
                      alt={heroTitle}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                  </button>
                ) : (
                  <div className="w-60 h-60 sm:w-72 sm:h-72 lg:w-[340px] lg:h-[340px] rounded-[28px] overflow-hidden shadow-[0_32px_90px_rgba(0,0,0,0.85)] ring-1 ring-white/15 bg-[#121318]">
                    <StationAvatar
                      name={currentStation.name}
                      favicon={currentStation.favicon}
                      homepage={currentStation.homepage}
                      size="xl"
                      isPlaying={false}
                      className="!w-full !h-full !rounded-[28px]"
                    />
                  </div>
                )}

                {/* Discreet Corner Station Logo Badge when displaying Song Cover Art */}
                {heroCoverUrl && currentStation.favicon && (
                  <div className="absolute -bottom-3 -right-3 w-14 h-14 rounded-2xl overflow-hidden bg-[#0c0d12] border-2 border-[#06070A] shadow-2xl ring-1 ring-white/15">
                    <StationAvatar
                      name={currentStation.name}
                      favicon={currentStation.favicon}
                      homepage={currentStation.homepage}
                      size="sm"
                      isPlaying={false}
                      className="!w-full !h-full !rounded-2xl"
                    />
                  </div>
                )}
              </div>

              {/* Right Column: Clean Editorial Track Info + Transport + Volume */}
              <div className="min-w-0 flex flex-col items-center lg:items-start text-center lg:text-left space-y-6 w-full max-w-xl mx-auto lg:mx-0">
                <div className="w-full space-y-2.5 min-w-0">
                  {/* Subtle Live Wave Indicator */}
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-white/60">
                    <span className="inline-flex items-end gap-[2.5px] h-3.5" aria-hidden="true">
                      {[45, 90, 62, 100, 52].map((peak, i) => (
                        <span
                          key={`radio_clean_eq_${i}`}
                          style={{
                            height: playerStatus === 'playing' ? `${peak}%` : '28%',
                            animationDelay: `${i * 0.12}s`,
                            animationDuration: `${0.55 + (i % 3) * 0.14}s`,
                          }}
                          className={`w-[2.5px] rounded-full transition-all ${
                            playerStatus === 'playing'
                              ? 'bg-[#E2BE74] eq-bar'
                              : 'bg-white/30'
                          }`}
                        />
                      ))}
                    </span>
                    <span>
                      {playerStatus === 'playing'
                        ? tr('În direct', 'Live', 'В эфире')
                        : playerStatus === 'loading'
                          ? tr('Se conectează…', 'Connecting…', 'Подключение…')
                          : tr('Pauză', 'Paused', 'Пауза')}
                    </span>
                    <span className="text-white/30">·</span>
                    <span className="truncate max-w-[220px] text-white/75">
                      {currentStation.name}
                    </span>
                  </div>

                  {/* Primary Song Title */}
                  {activeRadioTrack ? (
                    <button
                      type="button"
                      onClick={openSongInMusic}
                      className="block w-full text-center lg:text-left text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white hover:text-[#E2BE74] leading-[1.1] line-clamp-2 transition-colors cursor-pointer"
                    >
                      {heroTitle}
                    </button>
                  ) : (
                    <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.1] line-clamp-2">
                      {heroTitle}
                    </h2>
                  )}

                  {/* Secondary Artist Line */}
                  {activeRadioTrack ? (
                    <button
                      type="button"
                      onClick={openArtistInMusic}
                      className="block w-full text-center lg:text-left text-xl sm:text-2xl font-semibold text-[#E2BE74] hover:opacity-90 truncate transition cursor-pointer"
                    >
                      {heroArtist}
                    </button>
                  ) : (
                    <p className="text-xl sm:text-2xl font-semibold text-white/70 truncate">
                      {heroArtist}
                    </p>
                  )}

                  {/* Calm Metadata Line: Album + Country + Codec */}
                  {(activeRadioTrack?.album || currentStation.country || currentStation.codec) && (
                    <p className="text-sm text-white/50 truncate inline-flex items-center justify-center lg:justify-start gap-2 max-w-full">
                      {activeRadioTrack?.album && (
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Disc className="w-3.5 h-3.5 shrink-0 opacity-70" />
                          <span className="truncate">{activeRadioTrack.album}</span>
                        </span>
                      )}
                      {activeRadioTrack?.album && currentStation.country && (
                        <span className="text-white/25">·</span>
                      )}
                      {currentStation.country && (
                        <span className="shrink-0">
                          {getCountryFlagEmoji(currentStation.countrycode)}{' '}
                          {currentStation.country}
                        </span>
                      )}
                    </p>
                  )}
                </div>

                {/* Sculptural Transport Controls (Sole Gold Accent Play/Pause) */}
                <div className="flex items-center justify-center lg:justify-start gap-5 pt-1">
                  <button
                    type="button"
                    aria-label={tr('Postul anterior', 'Previous station', 'Предыдущая станция')}
                    onClick={playPreviousStation}
                    className="w-13 h-13 min-w-[52px] min-h-[52px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.1] text-white flex items-center justify-center backdrop-blur-xl transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-white"
                  >
                    <SkipBack className="w-5 h-5 fill-current" />
                  </button>

                  <button
                    type="button"
                    aria-label={playerStatus === 'playing' ? 'Pauză' : 'Redă'}
                    onClick={() => {
                      if (playerStatus === 'playing') {
                        stopRadio();
                      } else {
                        playStation(currentStation, radioStations);
                      }
                    }}
                    className="w-[72px] h-[72px] rounded-full bg-[#E2BE74] hover:bg-[#ecd091] active:scale-95 text-black flex items-center justify-center shadow-[0_14px_40px_rgba(226,190,116,0.38)] transition cursor-pointer focus:outline-none focus:ring-4 focus:ring-[#E2BE74]/50"
                  >
                    {playerStatus === 'loading' ? (
                      <Loader2 className="w-7 h-7 animate-spin" />
                    ) : playerStatus === 'playing' ? (
                      <Pause className="w-7 h-7 fill-current" />
                    ) : (
                      <Play className="w-7 h-7 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    aria-label={tr('Postul următor', 'Next station', 'Следующая станция')}
                    onClick={playNextAvailableStation}
                    className="w-13 h-13 min-w-[52px] min-h-[52px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.1] text-white flex items-center justify-center backdrop-blur-xl transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-white"
                  >
                    <SkipForward className="w-5 h-5 fill-current" />
                  </button>
                </div>

                {/* Clean Interactive Volume Slider */}
                <div className="w-full max-w-sm flex items-center gap-3 px-3.5 py-2.5 rounded-full bg-white/[0.06] border border-white/[0.08] backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Activează sunetul' : 'Mut'}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white/75 hover:text-white transition cursor-pointer shrink-0"
                  >
                    {isMuted || effectiveVolPct === 0 ? (
                      <VolumeX className="w-4 h-4 text-rose-400" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-[#E2BE74]" />
                    )}
                  </button>
                  <input
                    type="range"
                    aria-label="Volum radio"
                    min={0}
                    max={100}
                    value={effectiveVolPct}
                    onChange={(e) => setVolume(Number(e.target.value) / 100)}
                    className="flex-1 h-1.5 accent-[#E2BE74] cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-white/65 tabular-nums w-9 text-right shrink-0">
                    {effectiveVolPct}%
                  </span>
                </div>
              </div>
            </div>

            {/* Clean Bottom Quick Station Switcher Rail */}
            <div
              className="relative z-10 max-w-6xl w-full mx-auto pt-4 border-t border-white/[0.08]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                {stationList.slice(0, 24).map((st: Station) => {
                  const active = isSameRadioStation(currentStation, st);
                  return (
                    <button
                      key={`modal_st_${st.stationuuid}`}
                      type="button"
                      onClick={() => playStation(st, stationList)}
                      className={`px-3.5 py-2 rounded-full border flex items-center gap-2.5 shrink-0 transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E2BE74] ${
                        active
                          ? 'bg-[#E2BE74] text-black border-[#E2BE74] font-bold shadow-lg'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/85 border-white/[0.08]'
                      }`}
                    >
                      <StationAvatar
                        name={st.name}
                        favicon={st.favicon}
                        homepage={st.homepage}
                        size="sm"
                        isPlaying={active && playerStatus === 'playing'}
                      />
                      <span className="text-xs font-semibold max-w-[135px] truncate">
                        {st.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Live HLS TV Video Player Modal (when a TV channel is clicked outside the dedicated TV Online section) */}
      {section !== 'tv' && <TvPlayerModal isSmartTvFullMode />}

{/* CINEMA FULLSCREEN TRAILER PLAYER (Native 1080p MP4 via QNAP + Referrer-Safe YouTube Fallback) */}
      {isTrailerModalOpen && activeVodItem && (
        <div
          data-trailer-fullscreen-box="true"
          className="fixed inset-0 w-full h-[100dvh] z-[260] bg-[#06070A] flex flex-col overflow-hidden select-none"
          onMouseMove={wakeTrailerHud}
          onTouchStart={wakeTrailerHud}
          onKeyDown={wakeTrailerHud}
          onClick={() => setIsTrailerModalOpen(false)}
        >
          {/* Floating Apple TV+ Cinema Top HUD (auto-hides gracefully while native video plays) */}
          <div
            data-trailer-top-bar="true"
            style={{
              paddingTop: 'max(1rem, calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.5rem))',
              paddingLeft: 'max(1.25rem, var(--safe-left, env(safe-area-inset-left, 0px)))',
              paddingRight: 'max(1.25rem, var(--safe-right, env(safe-area-inset-right, 0px)))',
            }}
            className={`absolute top-0 inset-x-0 z-30 flex flex-wrap items-center justify-between gap-3 px-5 pb-6 bg-gradient-to-b from-black/95 via-black/65 to-transparent transition-opacity duration-300 ${
              trailerHudVisible || useTrailerIframe || isLoadingTrailer
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                autoFocus
                data-trailer-back="true"
                onFocus={wakeTrailerHud}
                onTouchStart={(e) => {
                  const t = e.touches?.[0];
                  if (t) modalBackTouchRef.current = { x: t.clientX, y: t.clientY };
                }}
                onTouchEnd={(e) => {
                  const start = modalBackTouchRef.current;
                  modalBackTouchRef.current = null;
                  const t = e.changedTouches?.[0];
                  if (
                    start &&
                    t &&
                    (Math.abs(t.clientX - start.x) > 20 ||
                      Math.abs(t.clientY - start.y) > 20)
                  ) {
                    return;
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  runDeduplicatedBack(() => setIsTrailerModalOpen(false));
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  runDeduplicatedBack(() => setIsTrailerModalOpen(false));
                }}
                className="min-h-[44px] min-w-[44px] h-11 px-4 sm:px-5 rounded-full bg-zinc-950/80 border border-white/20 backdrop-blur-2xl text-white hover:bg-white hover:text-[#141414] focus:bg-[#E2BE74] focus:text-[#141414] focus:border-[#f3d99d] font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-[0_10px_28px_rgba(0,0,0,0.65)] shrink-0 cursor-pointer touch-manipulation focus:outline-none focus:ring-4 focus:ring-white/60 transition-all"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>{tr('Înapoi la Film', 'Back to Movie', 'Назад к фильму')}</span>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm sm:text-base font-bold text-white truncate drop-shadow-md">
                    {activeVodItem.name}
                  </span>
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-[#E2BE74]/18 border border-[#E2BE74]/40 text-[#E2BE74] text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                    {!useTrailerIframe && activeTrailerItem?.streamUrl ? 'TRAILER HD' : 'YOUTUBE'}
                  </span>
                </div>
                {activeTrailerItem?.title && (
                  <div className="text-xs text-zinc-300/90 truncate drop-shadow">
                    {activeTrailerItem.title}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {trailerList.length > 1 &&
                trailerList.map((trailerItem: TrailerItem, idx: number) => (
                  <button
                    key={`${trailerItem.id}_${idx}`}
                    type="button"
                    data-trailer-pill="true"
                    onFocus={wakeTrailerHud}
                    onClick={() => setActiveTrailerIdx(idx)}
                    className={`min-h-[38px] h-9 px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer border focus:outline-none focus:ring-2 focus:ring-white ${
                      activeTrailerIdx === idx
                        ? 'bg-[#E2BE74] text-[#141414] border-[#f3d99d] shadow-[0_6px_18px_rgba(226,190,116,0.35)]'
                        : 'bg-zinc-950/75 hover:bg-white/20 text-zinc-200 border-white/15 backdrop-blur-xl'
                    }`}
                  >
                    {trailerItem.title || tr(`Trailer ${idx + 1}`, `Trailer ${idx + 1}`, `Трейлер ${idx + 1}`)}
                  </button>
                ))}

              {activeTrailerItem?.streamUrl && activeTrailerItem?.embedUrl && (
                <button
                  type="button"
                  data-trailer-mode-toggle="true"
                  onFocus={wakeTrailerHud}
                  onClick={() => {
                    setTrailerVideoReady(false);
                    setTrailerFallbackKeys((prev) => ({
                      ...prev,
                      [activeTrailerKey]: !prev[activeTrailerKey],
                    }));
                  }}
                  title={
                    useTrailerIframe
                      ? tr('Comută pe player nativ HD fără reclame', 'Switch to native ad-free HD stream', 'Нативный HD плеер без рекламы')
                      : tr('Comută pe player YouTube', 'Switch to YouTube player', 'Переключить на YouTube')
                  }
                  className="min-h-[38px] h-9 px-3 rounded-full text-[11px] font-bold bg-zinc-950/75 hover:bg-white/20 text-zinc-300 hover:text-white border border-white/15 backdrop-blur-xl transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-white"
                >
                  {useTrailerIframe ? 'Nativ HD' : 'YouTube'}
                </button>
              )}
            </div>
          </div>

          {/* 100% Screen Edge-to-Edge Trailer Video Surface */}
          <div
            className="relative w-full h-full flex-1 bg-black flex items-center justify-center overflow-hidden"
            onClick={(e) => {
              e.stopPropagation();
              wakeTrailerHud();
            }}
          >
            {isLoadingTrailer ? (
              <div className="relative w-full h-full flex flex-col items-center justify-center gap-3.5 text-zinc-200 z-10">
                {(detailedMeta?.background || activeVodItem.poster) && (
                  <img
                    src={detailedMeta?.background || activeVodItem.poster}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover opacity-20 blur-xl scale-105 pointer-events-none"
                  />
                )}
                <Loader2 className="relative z-10 w-11 h-11 text-[#E2BE74] animate-spin" />
                <span className="relative z-10 text-sm sm:text-base font-semibold tracking-tight">
                  {tr('Se caută trailerul oficial HD...', 'Loading official HD trailer...', 'Поиск официального HD трейлера...')}
                </span>
              </div>
            ) : activeTrailerItem ? (
              <div className="w-full h-full relative bg-black flex items-center justify-center">
                {!useTrailerIframe && activeTrailerItem.streamUrl ? (
                  <>
                    {!trailerVideoReady && (
                      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85 pointer-events-none">
                        {(detailedMeta?.background || activeVodItem.poster) && (
                          <img
                            src={detailedMeta?.background || activeVodItem.poster}
                            alt=""
                            aria-hidden="true"
                            className="absolute inset-0 w-full h-full object-cover opacity-25 blur-xl scale-105"
                          />
                        )}
                        <Loader2 className="relative z-10 w-10 h-10 text-[#E2BE74] animate-spin" />
                        <span className="relative z-10 text-xs sm:text-sm font-semibold text-zinc-200">
                          {tr('Pornire trailer 1080p fără reclame...', 'Starting ad-free 1080p trailer...', 'Запуск 1080p трейлера без рекламы...')}
                        </span>
                      </div>
                    )}
                    <video
                      key={`tr_stream_${activeTrailerKey}`}
                      data-trailer-native-video="true"
                      src={activeTrailerItem.streamUrl}
                      poster={detailedMeta?.background || activeVodItem.poster || undefined}
                      autoPlay
                      controls
                      playsInline
                      className="w-full h-full object-contain bg-black"
                      onLoadedData={() => setTrailerVideoReady(true)}
                      onCanPlay={() => setTrailerVideoReady(true)}
                      onPlaying={() => setTrailerVideoReady(true)}
                      onEnded={() => {
                        setTrailerHudVisible(true);
                        if (activeTrailerIdx + 1 < trailerList.length) {
                          setActiveTrailerIdx(activeTrailerIdx + 1);
                        }
                      }}
                      onError={() => {
                        if (activeTrailerItem.embedUrl) {
                          setTrailerFallbackKeys((prev) => ({
                            ...prev,
                            [activeTrailerKey]: true,
                          }));
                        }
                      }}
                    />
                  </>
                ) : (
                  <iframe
                    key={`tr_embed_${activeTrailerKey}`}
                    data-trailer-embed-iframe="true"
                    src={activeTrailerItem.embedUrl}
                    title={activeTrailerItem.title || activeVodItem.name}
                    referrerPolicy="strict-origin-when-cross-origin"
                    style={{ backgroundColor: '#000000', colorScheme: 'dark' }}
                    className="w-full h-full border-0 absolute inset-0 bg-black"
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    allowFullScreen
                  />
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-4 px-6 text-center z-10">
                <div className="text-base sm:text-lg font-bold text-white">
                  {tr(
                    'Nu am găsit un trailer oficial disponibil pentru acest titlu.',
                    'No official trailer found for this title.',
                    'Официальный трейлер для этого фильма не найден.'
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setIsTrailerModalOpen(false)}
                  className="h-11 px-5 rounded-full bg-[#E2BE74] text-[#141414] font-bold text-sm cursor-pointer hover:bg-[#ecd091] transition"
                >
                  {tr('Înapoi la Film', 'Back to Movie', 'Назад к фильму')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cross-Device Handoff Modal */}
      {(isHandoffModalOpen || isPinLockRequired) && (
        <CrossDeviceHandoffModal
          isOpen={Boolean(isHandoffModalOpen || isPinLockRequired)}
          isPinLockRequired={Boolean(isPinLockRequired)}
          onClose={() => {
            setIsHandoffModalOpen(false);
          }}
          profiles={tvProfiles}
          activeProfileId={activeProfileId}
          onSelectProfile={handleSelectProfile}
          onProfilesChange={(nextProfiles) => {
            setTvProfiles(nextProfiles);
          }}
          activeMedia={
            activeVodItem
              ? {
                  id: activeVodItem.id,
                  name: activeVodItem.name,
                  type: activeVodItem.type,
                  poster: activeVodItem.poster,
                  season: selectedSeason,
                  episode: selectedEpisode,
                  currentTime: resumeStartSeconds,
                }
              : null
          }
          uiLang={uiLang}
        />
      )}

      {/* Actor Filmography Modal */}
      {selectedActor && (
        <ActorProfileModal
          actor={selectedActor}
          uiLang={uiLang}
          onClose={() => setSelectedActor(null)}
          onSelectVodItem={(filmItem) => {
            setSelectedActor(null);
            handleOpenVod({
              id: filmItem.id,
              type: filmItem.type,
              name: filmItem.name,
              poster: filmItem.poster,
              releaseInfo: filmItem.releaseInfo,
              imdbRating: filmItem.imdbRating,
            });
          }}
        />
      )}

      {/* Online Subtitle Finder Modal */}
      <OnlineSubtitleFinderModal
        isOpen={isSubFinderOpen}
        onClose={() => setIsSubFinderOpen(false)}
        initialImdbId={
          activeVodItem?.id.startsWith('tt')
            ? activeVodItem.id
            : detailedMeta?.imdbId || ''
        }
        initialTitle={activeVodItem?.name || ''}
        initialType={activeVodItem?.type || 'movie'}
        initialSeason={selectedSeason}
        initialEpisode={selectedEpisode}
        initialLangFilter={preferredSubLang}
        onApplySubtitle={({ vttBlobUrl, label, langCode2, cues }) => {
          if (typeof onApplyManualSubtitle === 'function') {
            onApplyManualSubtitle({ vttBlobUrl, label, langCode2, cues });
            return;
          }
          if (typeof setUseManualOnlineSub === 'function') {
            setUseManualOnlineSub(true);
          }
          setActiveSubVttUrl(vttBlobUrl);
          setActiveSubLabel(label);
          setActiveSubCues(cues);
        }}
      />

    </>
  );
};
