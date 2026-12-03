import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Disc3,
  HardDrive,
  Heart,
  Library,
  ListMusic,
  Loader2,
  Minus,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Quote,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { HiFiArtistExplorerData } from '../../services/hifiCatalogService';
import { formatFanCount } from '../../services/hifiCatalogService';
import {
  type TrackLyricsResult,
  fetchTrackLyrics,
  findActiveLyricIndex,
} from '../../services/hifiLyricsService';
import type { SignalPathSummary } from '../../services/audioZonesClient';
import { SignalPathCard, getSignalGradeColor } from './AudioZonesDrawer';
import { proxyMusicCover } from '../tv/SmartTvMusicSpotifySection';
import { buildLocalLibraryAssetUrl } from '../../services/musicLibraryClient';
import { formatMusicDuration } from '../tv/spotifyMusicPremiumViews';
import type { RoonHomeTrack } from './RoonHomeView';

export type RoonNowPlayingMode = 'cover' | 'lyrics' | 'story' | 'queue';

interface RoonNowPlayingViewProps {
  mode: RoonNowPlayingMode;
  onModeChange: (mode: RoonNowPlayingMode) => void;
  onClose: () => void;
  displayTitle: string;
  displayCover: string;
  coverBroken: boolean;
  onCoverError: () => void;
  isRadio: boolean;
  radioSubtitle?: string;
  currentTrack: RoonHomeTrack;
  isPlaying: boolean;
  isStartingPlay: boolean;
  isShuffle: boolean;
  isRepeat: boolean;
  elapsedSec: number;
  durationSec: number;
  progressRatio: number;
  waveformBars: number[];
  isLiked: boolean;
  onToggleLike: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  activeZoneLabel: string;
  signalPath: SignalPathSummary;
  effectiveVolume: number;
  effectiveMuted: boolean;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleMiniPlayer: () => void;
  onOpenZonesModal: () => void;
  artistProfile: HiFiArtistExplorerData | null;
  isLoadingArtistProfile: boolean;
  queue: RoonHomeTrack[];
  likedCount: number;
  onPlayQueueTrack: (trk: RoonHomeTrack) => void;
  onPlayMyLibrary: () => void;
  onSeekToSec: (sec: number) => void;
  onOpenArtist: (artistName: string, hints?: { albumHint?: string; trackTitleHint?: string; genreHint?: string }) => void;
  onOpenAlbum: (album: {
    artistName: string;
    albumName: string;
    collectionId?: number;
    fallbackCover?: string;
    fallbackYear?: number;
  }) => void;
  onSearchFlac: (query: string) => void;
}

export const RoonNowPlayingView: React.FC<RoonNowPlayingViewProps> = ({
  mode,
  onModeChange,
  onClose,
  displayTitle,
  displayCover,
  coverBroken,
  onCoverError,
  isRadio,
  radioSubtitle,
  currentTrack,
  isPlaying,
  isStartingPlay,
  isShuffle,
  isRepeat,
  elapsedSec,
  durationSec,
  progressRatio,
  waveformBars,
  isLiked,
  onToggleLike,
  onTogglePlayPause,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  activeZoneLabel,
  signalPath,
  effectiveVolume,
  effectiveMuted,
  onVolumeChange,
  onToggleMute,
  onToggleMiniPlayer,
  onOpenZonesModal,
  artistProfile,
  isLoadingArtistProfile,
  queue,
  likedCount,
  onPlayQueueTrack,
  onPlayMyLibrary,
  onSeekToSec,
  onOpenArtist,
  onOpenAlbum,
  onSearchFlac,
}) => {
  const [lyrics, setLyrics] = useState<TrackLyricsResult | null>(null);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [bioExpanded, setBioExpanded] = useState(false);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setBioExpanded(false);
  }, [currentTrack.id]);

  // Fetch live synced lyrics when Lyrics view is active (or pre-warmed for current track)
  useEffect(() => {
    if (isRadio || mode !== 'lyrics') return;
    let cancelled = false;
    setIsLoadingLyrics(true);
    void fetchTrackLyrics(currentTrack.artist, currentTrack.title)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLyrics(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isRadio, mode, currentTrack.artist, currentTrack.title]);

  const activeLyricIdx = useMemo(
    () => (lyrics?.synced?.length ? findActiveLyricIndex(lyrics.synced, elapsedSec) : -1),
    [lyrics, elapsedSec]
  );

  // Smoothly keep the active synced lyric line centered in view
  useEffect(() => {
    if (mode !== 'lyrics' || activeLyricIdx < 0) return;
    activeLyricRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [mode, activeLyricIdx]);

  const signalDotColor = getSignalGradeColor(signalPath.grade);
  const artistPortrait = artistProfile?.imageUrl || '';
  const playerBars = waveformBars.slice(0, 64);
  const compactBars = waveformBars.slice(0, 44);
  const playedBarColor = '#D4A853';

  const handleWaveformSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isRadio || durationSec <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeekToSec(ratio * durationSec);
  };

  const handleWaveformKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isRadio || durationSec <= 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeekToSec(Math.min(durationSec, elapsedSec + 10));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeekToSec(Math.max(0, elapsedSec - 10));
    }
  };

  return (
    <div className="relative space-y-6">
      {/* Top Bar inside Roon Now Playing: Back + Roon Mode Switcher Pills */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[38px] px-3.5 rounded-full apple-surface-elevated hover:bg-white/15 text-[13px] font-medium text-white/85 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          style={{ touchAction: 'manipulation' }}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Înapoi</span>
        </button>

        {/* Roon-Signature Now Playing Mode Switcher (Copertă · Versuri · Artist · Coadă) */}
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#141418] border border-white/[0.08] overflow-x-auto max-w-full">
          {(
            [
              { id: 'cover', label: 'Copertă', icon: Disc3 },
              { id: 'lyrics', label: 'Versuri', icon: Quote },
              { id: 'story', label: 'Artist & Album', icon: BookOpen },
              { id: 'queue', label: `Coadă (${queue.length})`, icon: ListMusic },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onModeChange(tab.id)}
                className={`min-h-[34px] px-3.5 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active ? 'bg-white text-black font-semibold' : 'text-white/60 hover:text-white'
                }`}
                style={{ touchAction: 'manipulation' }}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* COMPACT IN-WINDOW PLAYER BAR ON LYRICS / STORY / QUEUE SUB-TABS (since global bottom bar is hidden on Now Playing) */}
      {mode !== 'cover' && (
        <div
          data-hifi-nowplaying-controls="true"
          className="apple-surface-primary rounded-[24px] px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3.5"
        >
          <div className="flex items-center gap-3 min-w-0 lg:w-[240px] shrink-0">
            <button
              type="button"
              onClick={() => onModeChange('cover')}
              title="Înapoi la copertă"
              className="w-11 h-11 rounded-xl overflow-hidden bg-[#18181F] ring-1 ring-white/12 shrink-0 flex items-center justify-center cursor-pointer"
              style={{ touchAction: 'manipulation' }}
            >
              {displayCover && !coverBroken ? (
                <img
                  src={displayCover}
                  alt={displayTitle}
                  onError={onCoverError}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-5 h-5 text-white/30" />
              )}
            </button>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-semibold text-white/95 truncate leading-snug">
                {displayTitle}
              </div>
              <div className="text-[12px] text-white/55 truncate">
                {isRadio ? radioSubtitle : currentTrack.artist} ·{' '}
                <span className="text-[#D4A853]">{activeZoneLabel}</span>
              </div>
            </div>
          </div>

          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center justify-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onPrev}
                aria-label="Piesa anterioară"
                className="w-10 h-10 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                disabled={isStartingPlay}
                aria-label={isPlaying ? 'Pauză' : 'Redă'}
                className="w-11 h-11 rounded-full bg-white hover:bg-white/90 text-black inline-flex items-center justify-center shadow-lg cursor-pointer transition-transform active:scale-95"
                style={{ touchAction: 'manipulation' }}
              >
                {isStartingPlay ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Piesa următoare"
                className="w-10 h-10 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
            </div>

            <div className="flex-1 min-w-0 flex items-center gap-2.5">
              <span className="text-[11px] font-medium text-white/55 tabular-nums w-9 text-right shrink-0">
                {isRadio ? 'LIVE' : formatMusicDuration(elapsedSec)}
              </span>
              <div
                role="slider"
                tabIndex={0}
                aria-label="Poziție redare"
                aria-valuemin={0}
                aria-valuemax={durationSec || 100}
                aria-valuenow={Math.floor(elapsedSec)}
                onClick={handleWaveformSeek}
                onKeyDown={handleWaveformKeyDown}
                className="flex-1 h-7 flex items-end gap-[2px] cursor-pointer py-0.5"
              >
                {compactBars.map((amp, i) => {
                  const barRatio = (i + 0.5) / compactBars.length;
                  const played = !isRadio && barRatio <= progressRatio;
                  return (
                    <span
                      key={i}
                      className="flex-1 rounded-full transition-colors duration-150"
                      style={{
                        height: `${Math.round(amp * 100)}%`,
                        backgroundColor: played ? playedBarColor : 'rgba(255,255,255,0.18)',
                      }}
                    />
                  );
                })}
              </div>
              <span className="text-[11px] font-medium text-white/55 tabular-nums w-9 shrink-0">
                {isRadio ? '' : formatMusicDuration(durationSec)}
              </span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-1.5 lg:w-[175px] shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={effectiveMuted ? 'Activează sunetul' : 'Mute'}
              className="w-9 h-9 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/75 hover:text-white shrink-0 cursor-pointer"
              style={{ touchAction: 'manipulation' }}
            >
              {effectiveMuted || effectiveVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#D4A853]" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={effectiveMuted ? 0 : effectiveVolume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation();
              }}
              aria-label={`Volum ${activeZoneLabel}`}
              className="flex-1 min-w-0 h-8 accent-[#D4A853] cursor-pointer"
              style={{ touchAction: 'none' }}
            />
            <span className="w-9 text-right text-[11px] font-semibold text-white/75 tabular-nums shrink-0">
              {effectiveMuted ? 0 : effectiveVolume}%
            </span>
          </div>
        </div>
      )}

      {/* MODE 1: ROON FULL-CANVAS ALBUM SLEEVE & INTEGRATED IN-WINDOW PLAYER */}
      {mode === 'cover' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 relative apple-surface-primary rounded-[32px] p-6 sm:p-8 overflow-hidden">
            {displayCover && !coverBroken && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -left-24 w-[460px] h-[460px] rounded-full opacity-[0.22] blur-[90px] bg-cover bg-center"
                style={{ backgroundImage: `url(${displayCover})` }}
              />
            )}

            <div className="relative z-10 flex flex-col md:flex-row items-center md:items-center gap-6 sm:gap-7">
              <button
                type="button"
                disabled={isRadio}
                onClick={() =>
                  !isRadio &&
                  onOpenAlbum({
                    artistName: currentTrack.artist,
                    albumName: currentTrack.album || currentTrack.title,
                    fallbackCover: currentTrack.cover || currentTrack.coverSmall,
                    fallbackYear: currentTrack.year,
                  })
                }
                className={`w-56 h-56 sm:w-64 sm:h-64 rounded-2xl overflow-hidden bg-[#18181F] ring-1 ring-inset ring-white/12 shadow-[0_28px_60px_rgba(0,0,0,0.7)] shrink-0 flex items-center justify-center ${
                  isRadio ? '' : 'cursor-pointer transition-transform hover:scale-[1.015]'
                }`}
                style={{ touchAction: 'manipulation' }}
              >
                {displayCover && !coverBroken ? (
                  <img
                    src={displayCover}
                    alt={displayTitle}
                    onError={onCoverError}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-16 h-16 text-white/25" />
                )}
              </button>

              <div className="min-w-0 flex-1 text-center md:text-left space-y-3.5 w-full">
                <button
                  type="button"
                  onClick={onOpenZonesModal}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-[12px] font-semibold text-white/90 cursor-pointer transition-colors"
                  style={{ touchAction: 'manipulation' }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: signalDotColor,
                      boxShadow: `0 0 8px ${signalDotColor}`,
                    }}
                  />
                  <span>{signalPath.headline}</span>
                  <span className="text-white/60 tabular-nums">{signalPath.formatBadge}</span>
                </button>

                <h2 className="text-[28px] sm:text-[36px] font-bold tracking-[-0.03em] text-white/95 leading-[1.1]">
                  {displayTitle}
                </h2>

                {isRadio ? (
                  <p className="text-[16px] text-white/65">{radioSubtitle}</p>
                ) : (
                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-2 gap-y-1 text-[16px] sm:text-[18px]">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenArtist(currentTrack.artist, {
                          albumHint: currentTrack.album,
                          trackTitleHint: currentTrack.title,
                          genreHint: currentTrack.genre,
                        })
                      }
                      className="inline-flex items-center gap-2 text-white/95 hover:text-[#D4A853] font-semibold transition-colors cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      {artistPortrait && (
                        <img
                          src={artistPortrait}
                          alt={currentTrack.artist}
                          className="w-6 h-6 rounded-full object-cover object-top border border-white/15 shrink-0"
                        />
                      )}
                      <span>{currentTrack.artist}</span>
                    </button>
                    {currentTrack.album && (
                      <>
                        <span className="text-white/30">·</span>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenAlbum({
                              artistName: currentTrack.artist,
                              albumName: currentTrack.album,
                              fallbackCover: currentTrack.cover || currentTrack.coverSmall,
                              fallbackYear: currentTrack.year,
                            })
                          }
                          className="text-white/60 hover:text-white hover:underline underline-offset-4 cursor-pointer"
                          style={{ touchAction: 'manipulation' }}
                        >
                          {currentTrack.album}
                          {currentTrack.year ? ` (${currentTrack.year})` : ''}
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div className="pt-1 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenZonesModal}
                    className="min-h-[36px] px-3.5 rounded-full apple-surface-elevated hover:bg-white/15 text-[13px] font-medium text-white/85 inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <span className="text-white/50">Ieșire:</span>
                    <span className="text-[#D4A853] font-semibold">{activeZoneLabel}</span>
                  </button>

                  {!isRadio && (
                    <>
                      <button
                        type="button"
                        onClick={onToggleLike}
                        className={`min-h-[36px] px-3.5 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isLiked
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                            : 'apple-surface-elevated text-white/75 hover:text-white'
                        }`}
                        style={{ touchAction: 'manipulation' }}
                      >
                        <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                        <span>{isLiked ? 'În Mediatecă' : 'Salvează'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onModeChange('lyrics')}
                        className="min-h-[36px] px-3.5 rounded-full apple-surface-elevated hover:bg-white/15 text-[13px] font-medium text-white/85 inline-flex items-center gap-1.5 cursor-pointer"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <Quote className="w-3.5 h-3.5 text-[#D4A853]" />
                        <span>Versuri live</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    data-hifi-pip-btn="true"
                    onClick={onToggleMiniPlayer}
                    className="min-h-[36px] px-3.5 rounded-full apple-surface-elevated hover:bg-white/15 text-[13px] font-medium text-white/85 inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5 text-[#D4A853]" />
                    <span>MiniPlayer</span>
                  </button>
                </div>
              </div>
            </div>

            {/* INTEGRATED IN-WINDOW PLAYER DECK (Waveform Scrubber + Transport Controls + Precision Volume) */}
            <div
              data-hifi-nowplaying-controls="true"
              className="relative z-10 mt-7 pt-6 border-t border-white/[0.08] space-y-5"
            >
              {/* Full-Width Interactive Waveform Scrubber */}
              <div className="space-y-2">
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Poziție redare"
                  aria-valuemin={0}
                  aria-valuemax={durationSec || 100}
                  aria-valuenow={Math.floor(elapsedSec)}
                  onClick={handleWaveformSeek}
                  onKeyDown={handleWaveformKeyDown}
                  className="w-full h-11 sm:h-12 flex items-end gap-[2px] sm:gap-[3px] cursor-pointer py-1"
                  style={{ touchAction: 'manipulation' }}
                >
                  {playerBars.map((amp, i) => {
                    const barRatio = (i + 0.5) / playerBars.length;
                    const played = !isRadio && barRatio <= progressRatio;
                    return (
                      <span
                        key={i}
                        className="flex-1 rounded-full transition-colors duration-150"
                        style={{
                          height: `${Math.max(14, Math.round(amp * 100))}%`,
                          backgroundColor: played ? playedBarColor : 'rgba(255,255,255,0.16)',
                        }}
                      />
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-[12px] font-medium text-white/55 tabular-nums">
                  <span>
                    {isRadio ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        LIVE
                      </span>
                    ) : (
                      formatMusicDuration(elapsedSec)
                    )}
                  </span>
                  <span>{isRadio ? 'Radio Stream' : formatMusicDuration(durationSec)}</span>
                </div>
              </div>

              {/* Transport Controls (Shuffle · Prev · Play/Pause · Next · Repeat) */}
              <div className="flex items-center justify-center gap-3 sm:gap-5">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  aria-label="Shuffle"
                  className={`w-11 h-11 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                    isShuffle
                      ? 'text-[#D4A853] bg-[#D4A853]/15'
                      : 'text-white/55 hover:text-white hover:bg-white/[0.08]'
                  }`}
                  style={{ touchAction: 'manipulation' }}
                >
                  <Shuffle className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Piesa anterioară"
                  className="w-11 h-11 rounded-full hover:bg-white/[0.08] inline-flex items-center justify-center text-white/85 hover:text-white cursor-pointer transition-colors"
                  style={{ touchAction: 'manipulation' }}
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  disabled={isStartingPlay}
                  aria-label={isPlaying ? 'Pauză' : 'Redă'}
                  className="w-14 h-14 rounded-full bg-white hover:bg-white/90 text-black inline-flex items-center justify-center shadow-[0_12px_32px_rgba(255,255,255,0.2)] cursor-pointer transition-transform active:scale-95"
                  style={{ touchAction: 'manipulation' }}
                >
                  {isStartingPlay ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Piesa următoare"
                  className="w-11 h-11 rounded-full hover:bg-white/[0.08] inline-flex items-center justify-center text-white/85 hover:text-white cursor-pointer transition-colors"
                  style={{ touchAction: 'manipulation' }}
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onToggleRepeat}
                  aria-label="Repetă"
                  className={`w-11 h-11 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                    isRepeat
                      ? 'text-[#D4A853] bg-[#D4A853]/15'
                      : 'text-white/55 hover:text-white hover:bg-white/[0.08]'
                  }`}
                  style={{ touchAction: 'manipulation' }}
                >
                  <Repeat className="w-5 h-5" />
                </button>
              </div>

              {/* Precision Volume Control */}
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.05] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={effectiveMuted ? 'Activează sunetul' : 'Mute'}
                  className="w-9 h-9 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/75 hover:text-white shrink-0 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  {effectiveMuted || effectiveVolume === 0 ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#D4A853]" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Scade volumul cu 5%"
                  onClick={() => onVolumeChange(Math.max(0, (effectiveMuted ? 0 : effectiveVolume) - 5))}
                  className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] inline-flex items-center justify-center text-white/80 hover:text-white shrink-0 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={effectiveMuted ? 0 : effectiveVolume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                      e.stopPropagation();
                    }
                  }}
                  aria-label={`Volum ${activeZoneLabel}`}
                  className="flex-1 min-w-0 h-9 accent-[#D4A853] cursor-pointer"
                  style={{ touchAction: 'none' }}
                />
                <button
                  type="button"
                  aria-label="Crește volumul cu 5%"
                  onClick={() => onVolumeChange(Math.min(100, (effectiveMuted ? 0 : effectiveVolume) + 5))}
                  className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] inline-flex items-center justify-center text-white/80 hover:text-white shrink-0 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-right text-[12px] font-semibold text-white/85 tabular-nums shrink-0">
                  {effectiveMuted ? 0 : effectiveVolume}%
                </span>
              </div>
            </div>
          </div>

          {/* Right column: Signal Path + Up Next Preview */}
          <div className="lg:col-span-4 space-y-4">
            <SignalPathCard signalPath={signalPath} />

            {artistProfile?.encyclopedia?.artistBio && (
              <div className="apple-surface-primary rounded-3xl p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-white/95">
                    Despre {artistProfile.artistName}
                  </span>
                  <button
                    type="button"
                    onClick={() => onModeChange('story')}
                    className="text-[12px] font-semibold text-[#D4A853] hover:text-[#ebd08c] cursor-pointer"
                  >
                    Mai mult
                  </button>
                </div>
                <p className="text-[13px] text-white/70 leading-relaxed line-clamp-5">
                  {artistProfile.encyclopedia.artistBio}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: LIVE TIME-SYNCED LYRICS (Roon / Apple Music Style!) */}
      {mode === 'lyrics' && (
        <div className="relative apple-surface-primary rounded-[32px] p-6 sm:p-10 min-h-[480px] overflow-hidden">
          {displayCover && !coverBroken && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.14] blur-[90px] scale-125 bg-cover bg-center"
              style={{ backgroundImage: `url(${displayCover})` }}
            />
          )}

          <div className="relative z-10 max-w-3xl mx-auto">
            <div className="flex items-center gap-3.5 pb-6 mb-6 border-b border-white/[0.08]">
              {displayCover && !coverBroken && (
                <img
                  src={displayCover}
                  alt={displayTitle}
                  className="w-12 h-12 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="text-[17px] font-bold text-white/95 truncate">{displayTitle}</div>
                <div className="text-[13px] text-white/60 truncate">{currentTrack.artist}</div>
              </div>
            </div>

            {isLoadingLyrics ? (
              <div className="py-20 flex items-center justify-center gap-2.5 text-[15px] text-white/55">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Se încarcă versurile...</span>
              </div>
            ) : lyrics?.synced && lyrics.synced.length > 0 ? (
              <div className="space-y-4 py-4 max-h-[540px] overflow-y-auto pr-2">
                {lyrics.synced.map((line, idx) => {
                  const isActive = idx === activeLyricIdx;
                  const isPast = activeLyricIdx >= 0 && idx < activeLyricIdx;
                  return (
                    <button
                      key={`${line.timeSec}_${idx}`}
                      ref={isActive ? activeLyricRef : undefined}
                      type="button"
                      onClick={() => onSeekToSec(line.timeSec)}
                      className={`block w-full text-left font-bold tracking-[-0.02em] leading-[1.35] transition-all duration-300 cursor-pointer ${
                        isActive
                          ? 'text-[24px] sm:text-[30px] text-white scale-[1.01] origin-left'
                          : isPast
                            ? 'text-[20px] sm:text-[24px] text-white/35 hover:text-white/75'
                            : 'text-[20px] sm:text-[24px] text-white/50 hover:text-white/85'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      {line.text}
                    </button>
                  );
                })}
              </div>
            ) : lyrics?.plain ? (
              <pre className="whitespace-pre-wrap font-sans text-[18px] sm:text-[20px] font-medium text-white/80 leading-[1.7] max-h-[540px] overflow-y-auto pr-2">
                {lyrics.plain}
              </pre>
            ) : (
              <div className="py-20 text-center text-[15px] text-white/50">
                {lyrics?.instrumental
                  ? 'Piesă instrumentală'
                  : 'Versurile nu sunt disponibile pentru această piesă.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: ROON EDITORIAL ARTIST & ALBUM LINER NOTES */}
      {mode === 'story' && (
        <div className="apple-surface-primary rounded-[32px] overflow-hidden">
          {isLoadingArtistProfile ? (
            <div className="py-20 flex items-center justify-center gap-2.5 text-[15px] text-white/55">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Se încarcă profilul artistului...</span>
            </div>
          ) : artistProfile ? (
            <>
              <div className="relative p-6 sm:p-8 border-b border-white/[0.08] overflow-hidden">
                {artistPortrait && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-20 blur-3xl scale-125 bg-cover bg-center"
                    style={{ backgroundImage: `url(${artistPortrait})` }}
                  />
                )}
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-5">
                  <button
                    type="button"
                    onClick={() => onOpenArtist(artistProfile.artistName)}
                    className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-[#1C1C22] ring-1 ring-white/20 shadow-2xl shrink-0 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    {artistPortrait ? (
                      <img
                        src={artistPortrait}
                        alt={artistProfile.artistName}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <UserRound className="w-10 h-10 text-white/30" />
                      </div>
                    )}
                  </button>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenArtist(artistProfile.artistName)}
                      className="text-left text-2xl sm:text-3xl font-bold text-white/95 hover:text-[#D4A853] transition-colors cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      {artistProfile.artistName}
                    </button>
                    {artistProfile.encyclopedia?.artistTagline && (
                      <div className="text-[14px] text-white/65">
                        {artistProfile.encyclopedia.artistTagline}
                      </div>
                    )}
                    <div className="text-[13px] text-white/50 tabular-nums flex items-center gap-2 flex-wrap">
                      {artistProfile.encyclopedia?.artistOrigin && (
                        <span>{artistProfile.encyclopedia.artistOrigin}</span>
                      )}
                      {artistProfile.encyclopedia?.artistActiveYears && (
                        <span>· {artistProfile.encyclopedia.artistActiveYears}</span>
                      )}
                      {artistProfile.fans && <span>· {formatFanCount(artistProfile.fans)}</span>}
                    </div>
                    <div className="pt-2 flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onOpenArtist(artistProfile.artistName)}
                        className="min-h-[36px] px-4 rounded-full bg-white text-black hover:bg-white/90 text-[13px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <span>Pagina artistului</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSearchFlac(artistProfile.artistName)}
                        className="min-h-[36px] px-3.5 rounded-full apple-surface-elevated hover:bg-white/15 text-[13px] font-medium text-white/85 inline-flex items-center gap-1.5 cursor-pointer"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <HardDrive className="w-3.5 h-3.5 text-[#D4A853]" />
                        <span>Albume FLAC</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 sm:p-8 space-y-7">
                {artistProfile.encyclopedia?.artistBio && (() => {
                  const bio = artistProfile.encyclopedia.artistBio;
                  const isLong = bio.length > 520;
                  const shown = isLong && !bioExpanded ? `${bio.slice(0, 520).trim()}…` : bio;
                  return (
                    <div className="max-w-3xl space-y-2">
                      <p className="text-[15px] text-white/85 leading-[1.68] whitespace-pre-line">
                        {shown}
                      </p>
                      {isLong && (
                        <button
                          type="button"
                          onClick={() => setBioExpanded((v) => !v)}
                          className="text-[13px] font-semibold text-[#D4A853] hover:text-[#ebd08c] cursor-pointer"
                        >
                          {bioExpanded ? 'Restrânge' : 'Citește mai mult'}
                        </button>
                      )}
                    </div>
                  );
                })()}

                {artistProfile.albums.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[16px] font-bold text-white/95">
                        Discografie ({artistProfile.albums.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => onOpenArtist(artistProfile.artistName)}
                        className="text-[13px] font-medium text-[#D4A853] hover:text-[#ebd08c] cursor-pointer"
                      >
                        Vezi tot
                      </button>
                    </div>
                    <div className="flex gap-4 overflow-x-auto pb-2">
                      {artistProfile.albums.slice(0, 10).map((alb) => (
                        <button
                          key={alb.collectionId}
                          type="button"
                          onClick={() =>
                            onOpenAlbum({
                              artistName: alb.artist || artistProfile.artistName,
                              albumName: alb.title,
                              collectionId: alb.collectionId,
                              fallbackCover: alb.cover,
                              fallbackYear: alb.year,
                            })
                          }
                          className="group w-32 shrink-0 text-left space-y-1.5 cursor-pointer"
                          style={{ touchAction: 'manipulation' }}
                        >
                          <div className="w-32 h-32 rounded-xl overflow-hidden bg-[#1C1C22] ring-1 ring-white/10">
                            {alb.coverSmall || alb.cover ? (
                              <img
                                src={proxyMusicCover(alb.coverSmall || alb.cover)}
                                alt={alb.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Disc3 className="w-7 h-7 text-white/25" />
                              </div>
                            )}
                          </div>
                          <div className="text-[13px] font-semibold text-white/90 group-hover:text-[#D4A853] line-clamp-2 leading-tight">
                            {alb.title}
                          </div>
                          {alb.year > 0 && (
                            <div className="text-[12px] text-white/45 tabular-nums">{alb.year}</div>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {artistProfile.relatedArtists.length > 0 && (
                  <div className="space-y-3 pt-4 border-t border-white/[0.08]">
                    <h3 className="text-[16px] font-bold text-white/95">Artiști similari</h3>
                    <div className="flex gap-4 overflow-x-auto pb-2">
                      {artistProfile.relatedArtists.slice(0, 10).map((rel) => (
                        <button
                          key={rel.name}
                          type="button"
                          onClick={() => onOpenArtist(rel.name)}
                          className="group w-20 shrink-0 flex flex-col items-center text-center gap-1.5 cursor-pointer"
                          style={{ touchAction: 'manipulation' }}
                        >
                          <div className="w-16 h-16 rounded-full overflow-hidden bg-[#1C1C22] ring-1 ring-white/15 flex items-center justify-center">
                            {rel.imageUrl ? (
                              <img
                                src={rel.imageUrl}
                                alt={rel.name}
                                loading="lazy"
                                className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <UserRound className="w-6 h-6 text-white/30" />
                            )}
                          </div>
                          <span className="text-[12px] font-medium text-white/80 group-hover:text-[#D4A853] line-clamp-2 leading-tight">
                            {rel.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-[14px] text-white/50">Nicio informație</div>
          )}
        </div>
      )}

      {/* MODE 4: INTERACTIVE QUEUE */}
      {mode === 'queue' && (
        <div className="apple-surface-primary rounded-[28px] p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
            <span className="text-[15px] font-bold text-white/95">
              Coadă de redare ({queue.length})
            </span>
            {likedCount > 0 && (
              <button
                type="button"
                onClick={onPlayMyLibrary}
                className="text-[13px] font-semibold text-[#D4A853] hover:text-[#ebd08c] inline-flex items-center gap-1.5 cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                <Library className="w-3.5 h-3.5" />
                <span>Redă Mediateca mea ({likedCount})</span>
              </button>
            )}
          </div>
          <div className="divide-y divide-white/[0.05]">
            {queue.map((trk, idx) => {
              const isCur = !isRadio && currentTrack.id === trk.id;
              const rawArt = trk.coverSmall || trk.cover || '';
              const artSrc = rawArt.startsWith('/api/')
                ? buildLocalLibraryAssetUrl(rawArt)
                : trk.localStreamPath
                  ? rawArt
                  : proxyMusicCover(rawArt);
              return (
                <div
                  key={`${trk.id}_${idx}`}
                  className={`min-h-[58px] px-2.5 py-2 rounded-xl flex items-center gap-3 transition-colors ${
                    isCur ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPlayQueueTrack(trk)}
                    className="w-11 h-11 rounded-xl overflow-hidden bg-[#1C1C22] shrink-0 flex items-center justify-center cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    {artSrc ? (
                      <img
                        src={artSrc}
                        alt={trk.title}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3 className="w-5 h-5 text-white/30" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onPlayQueueTrack(trk)}
                      className={`block w-full text-left text-[15px] font-semibold truncate cursor-pointer ${
                        isCur ? 'text-[#D4A853]' : 'text-white/95 hover:text-white'
                      }`}
                    >
                      {trk.title}
                    </button>
                    <div className="text-[13px] text-white/55 truncate">
                      {trk.artist}
                      {trk.album ? ` · ${trk.album}` : ''}
                    </div>
                  </div>
                  <span className="text-[13px] text-white/45 tabular-nums shrink-0">
                    {formatMusicDuration(trk.durationSec || 200)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
