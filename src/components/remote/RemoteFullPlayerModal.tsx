import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Disc,
  Film,
  Heart,
  AudioLines,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Speaker,
  Square,
  Tv,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Station } from '../../types/radio';
import type {
  RemoteCommandType,
  RemoteLiveTvState,
  RemoteMusicState,
  RemoteRadioState,
  RemoteVodState,
} from '../../utils/remoteControlProtocol';
import { formatRemoteTime } from '../../utils/remoteControlProtocol';
import { formatRemoteVodEpisodeLabel } from '../../utils/vodSeekHelpers';
import type { RadioTrackDisplayInfo } from '../../utils/appleControlCenterHelpers';
import { isSameRadioStation } from '../../utils/radioStationMatch';
import {
  resolveSafeVodPosterUrl,
  type CinemetaItem,
} from '../../views/smartTvLampaHelpers';

interface RemoteFullPlayerModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetDeviceName: string;
  activeVod: RemoteVodState | null;
  activeLiveTv: RemoteLiveTvState | null;
  activeRadio: RemoteRadioState | null;
  activeRadioInfo: RadioTrackDisplayInfo | null;
  activeMusic: RemoteMusicState | null;
  isPlaying: boolean;
  shownVodSec: number;
  shownVodPct: number;
  liveMusicSec: number;
  shownMusicPct: number;
  onSeekVod: (sec: number) => void;
  onPlayPause: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSendCommand: (
    type: RemoteCommandType,
    payload?: Record<string, unknown>,
    feedbackLabel?: string
  ) => Promise<void> | void;
  radioFavorites: Station[];
  isCurrentRadioFavorite: boolean;
  onToggleRadioFavorite: () => void;
  onPickRadioStation: (st: Station) => void;
  onOpenDevices?: () => void;
  onOpenAudioZones?: () => void;
  onOpenVodDetails?: () => void;
  liveQualityBadge?: string;
  hardwareZoneVolume?: number | null;
  hardwareZoneMuted?: boolean;
  onSetHardwareZoneVolume?: (vol: number) => void;
  onToggleHardwareZoneMute?: () => void;
}

export const RemoteFullPlayerModal: React.FC<RemoteFullPlayerModalProps> = ({
  isOpen,
  onClose,
  targetDeviceName,
  activeVod,
  activeLiveTv,
  activeRadio,
  activeRadioInfo,
  activeMusic,
  isPlaying,
  shownVodSec,
  shownVodPct,
  liveMusicSec,
  shownMusicPct,
  onSeekVod,
  onPlayPause,
  onStop,
  onPrev,
  onNext,
  onSendCommand,
  radioFavorites,
  isCurrentRadioFavorite,
  onToggleRadioFavorite,
  onPickRadioStation,
  onOpenDevices,
  onOpenAudioZones,
  onOpenVodDetails,
  liveQualityBadge,
  hardwareZoneVolume,
  hardwareZoneMuted,
  onSetHardwareZoneVolume,
  onToggleHardwareZoneMute,
}) => {
  const [failedHeroSrc, setFailedHeroSrc] = useState<string>('');
  const [failedBadgeSrc, setFailedBadgeSrc] = useState<string>('');
  const [failedArtistSrc, setFailedArtistSrc] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  if (!activeVod && !activeLiveTv && !activeRadio && !activeMusic) return null;

  const isVod = Boolean(activeVod);
  const isRadio = Boolean(activeRadio && activeRadioInfo);
  const isMusic = Boolean(activeMusic);
  const isLiveTv = Boolean(activeLiveTv);

  const resolvedVodPoster = activeVod
    ? resolveSafeVodPosterUrl(activeVod as unknown as Partial<CinemetaItem>) || activeVod.poster || ''
    : '';
  const rawHeroArt =
    resolvedVodPoster ||
    activeVod?.backdrop ||
    activeRadioInfo?.coverUrl ||
    activeMusic?.artwork ||
    activeLiveTv?.logo ||
    '';
  const heroArt = rawHeroArt && rawHeroArt !== failedHeroSrc ? rawHeroArt : '';

  const rawAmbientArt =
    activeVod?.backdrop ||
    activeVod?.poster ||
    activeRadioInfo?.coverUrl ||
    activeMusic?.artwork ||
    activeLiveTv?.logo ||
    '';
  const ambientArt = rawAmbientArt && rawAmbientArt !== failedHeroSrc ? rawAmbientArt : '';

  const badgeArt =
    activeRadioInfo?.stationLogoUrl && activeRadioInfo.stationLogoUrl !== failedBadgeSrc
      ? activeRadioInfo.stationLogoUrl
      : '';
  const artistAvatarArt =
    isRadio &&
    activeRadioInfo?.artistAvatarUrl &&
    activeRadioInfo.artistAvatarUrl !== failedArtistSrc &&
    activeRadioInfo.artistAvatarUrl !== heroArt
      ? activeRadioInfo.artistAvatarUrl
      : '';

  const heroTitle = activeVod
    ? activeVod.name
    : activeRadioInfo
      ? activeRadioInfo.title
      : activeMusic
        ? activeMusic.title
        : activeLiveTv?.name || 'Filmio';

  const heroSubtitle = activeVod
    ? activeVod.type === 'series' && activeVod.season && activeVod.episode
      ? formatRemoteVodEpisodeLabel(activeVod.season, activeVod.episode)
      : activeVod.year || 'Film'
    : activeRadioInfo
      ? activeRadioInfo.artist
      : activeMusic
        ? activeMusic.artist
        : activeLiveTv?.epgTitle || 'TV Live';

  const heroMetaLine = activeVod
    ? [activeVod.qualityBadge, activeVod.activeAudioLabel].filter(Boolean).join(' · ')
    : activeRadioInfo
      ? [
          activeRadioInfo.album,
          activeRadioInfo.hasSongInfo ? activeRadioInfo.stationName : '',
          activeRadio?.country,
        ]
          .filter(Boolean)
          .join(' · ')
      : activeMusic
        ? [activeMusic.album, activeMusic.zoneName].filter(Boolean).join(' · ')
        : activeLiveTv?.epgNext
          ? `Urmează: ${activeLiveTv.epgNext}`
          : '';

  const outputLabel =
    activeRadio?.zoneName || activeMusic?.zoneName || targetDeviceName || 'LG Smart TV';

  const musicDuration = activeMusic?.duration || 0;
  const vodDuration = activeVod?.duration || 0;

  return createPortal(
    <div
      data-remote-full-player="true"
      role="dialog"
      aria-modal="true"
      aria-label={heroTitle}
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
      className="fixed inset-0 z-50 bg-[#06070A] text-white flex flex-col justify-between overflow-y-auto overflow-x-hidden"
    >
      {/* Full-bleed Ambient Artwork Glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        {ambientArt && (
          <img
            src={ambientArt}
            alt=""
            onError={() => setFailedHeroSrc(ambientArt)}
            className="w-full h-full object-cover opacity-35 blur-[90px] scale-125 saturate-150 select-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#06070A]/70 via-[#06070A]/65 to-[#06070A]/96" />
      </div>

      {/* Top Bar */}
      <div className="relative z-10 max-w-5xl w-full mx-auto flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Închide playerul mare"
          style={{ touchAction: 'manipulation' }}
          className="min-h-[44px] px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.1] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 backdrop-blur-xl transition cursor-pointer shrink-0"
        >
          <ChevronDown className="w-4 h-4 text-[#E2BE74]" />
          <span>Închide</span>
        </button>

        {onOpenDevices ? (
          <button
            type="button"
            data-remote-full-device-btn="true"
            onClick={onOpenDevices}
            aria-label={`Schimbă dispozitivul activ: ${outputLabel}`}
            style={{ touchAction: 'manipulation' }}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.1] backdrop-blur-xl text-xs font-semibold text-white/90 min-w-0 max-w-[48vw] transition cursor-pointer"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isPlaying
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                  : 'bg-white/35'
              }`}
            />
            <span className="truncate">{outputLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 text-white/60 shrink-0" />
          </button>
        ) : (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.09] backdrop-blur-xl text-xs font-medium text-white/80 min-w-0 max-w-[48vw]">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isPlaying
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                  : 'bg-white/35'
              }`}
            />
            <span className="truncate">{outputLabel}</span>
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {isRadio && (
            <button
              type="button"
              data-remote-full-radio-fav="true"
              aria-pressed={isCurrentRadioFavorite}
              aria-label={
                isCurrentRadioFavorite
                  ? 'Elimină postul din Favorite'
                  : 'Adaugă postul la Favorite'
              }
              onClick={onToggleRadioFavorite}
              style={{ touchAction: 'manipulation' }}
              className={`w-11 h-11 rounded-full border flex items-center justify-center backdrop-blur-xl transition active:scale-95 cursor-pointer ${
                isCurrentRadioFavorite
                  ? 'bg-rose-500/20 border-rose-500/50 text-rose-500 hover:bg-rose-500/30'
                  : 'bg-white/[0.08] border-white/[0.1] text-white/75 hover:bg-white/[0.16] hover:text-white'
              }`}
            >
              <Heart
                className={`w-5 h-5 ${
                  isCurrentRadioFavorite ? 'fill-rose-500 text-rose-500' : ''
                }`}
              />
            </button>
          )}
          {onOpenAudioZones && (
            <button
              type="button"
              onClick={onOpenAudioZones}
              aria-label="Surse Audio"
              title="Surse Audio"
              style={{ touchAction: 'manipulation' }}
              className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.1] text-[#E2BE74] flex items-center justify-center backdrop-blur-xl transition cursor-pointer"
            >
              <Speaker className="w-[18px] h-[18px]" />
            </button>
          )}
        </div>
      </div>

      {/* Center Editorial Hero Stage */}
      <div className="relative z-10 my-auto py-6 sm:py-8 max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-[auto_minmax(0,1fr)] items-center gap-7 lg:gap-14">
        {/* Single Sculptural Artwork */}
        <div className="relative mx-auto shrink-0">
          {heroArt ? (
            <img
              src={heroArt}
              alt={heroTitle}
              data-remote-full-player-cover="true"
              onError={() => setFailedHeroSrc(heroArt)}
              className={`${
                isVod
                  ? 'w-[210px] h-[312px] sm:w-[240px] sm:h-[356px]'
                  : 'w-[244px] h-[244px] sm:w-[296px] sm:h-[296px] lg:w-[330px] lg:h-[330px]'
              } rounded-[28px] object-cover shadow-[0_32px_90px_rgba(0,0,0,0.85)] ring-1 ring-white/15 bg-zinc-950`}
            />
          ) : (
            <div
              data-remote-full-player-cover="true"
              className="w-[244px] h-[244px] sm:w-[296px] sm:h-[296px] lg:w-[330px] lg:h-[330px] rounded-[28px] bg-[#121318] ring-1 ring-white/15 shadow-[0_32px_90px_rgba(0,0,0,0.85)] flex items-center justify-center text-[#E2BE74]"
            >
              {isRadio ? (
                <Radio className="w-20 h-20" />
              ) : isMusic ? (
                <AudioLines className="w-20 h-20" />
              ) : isLiveTv ? (
                <Tv className="w-20 h-20" />
              ) : (
                <Film className="w-20 h-20" />
              )}
            </div>
          )}

          {isRadio && badgeArt && (
            <img
              src={badgeArt}
              alt={activeRadioInfo?.stationName || ''}
              onError={() => setFailedBadgeSrc(badgeArt)}
              className="w-14 h-14 rounded-2xl object-cover bg-[#0c0d12] border-2 border-[#06070A] ring-1 ring-white/15 shadow-2xl absolute -bottom-3 -right-3"
            />
          )}
        </div>

        {/* Track / Media Typography + Timeline + Transport + Volume */}
        <div className="min-w-0 w-full max-w-lg mx-auto lg:mx-0 flex flex-col items-center lg:items-start text-center lg:text-left space-y-6">
          <div className="w-full space-y-2 min-w-0">
            {/* Calm Status Indicator */}
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-white/60">
              {isRadio && (
                <span className="inline-flex items-end gap-[2.5px] h-3.5" aria-hidden="true">
                  {[45, 90, 62, 100, 52].map((peak, i) => (
                    <span
                      key={`rfp_eq_${i}`}
                      style={{
                        height: isPlaying ? `${peak}%` : '28%',
                        animationDelay: `${i * 0.12}s`,
                        animationDuration: `${0.55 + (i % 3) * 0.14}s`,
                      }}
                      className={`w-[2.5px] rounded-full ${
                        isPlaying ? 'bg-[#E2BE74] eq-bar' : 'bg-white/30'
                      }`}
                    />
                  ))}
                </span>
              )}
              <span>
                {isRadio
                  ? isPlaying
                    ? 'Radio Live'
                    : 'Radio în pauză'
                  : isMusic
                    ? isPlaying
                      ? 'Muzică'
                      : 'Muzică în pauză'
                    : isLiveTv
                      ? 'TV Live'
                      : isPlaying
                        ? 'Redă acum'
                        : 'Pauză'}
              </span>
              {liveQualityBadge && (
                <span
                  data-remote-live-quality="true"
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    /4k|2160|uhd|hi-res|lossless|flac/i.test(liveQualityBadge)
                      ? 'bg-[#E2BE74]/15 text-[#E2BE74] border-[#E2BE74]/35'
                      : 'bg-white/[0.1] text-white/90 border-white/[0.14]'
                  }`}
                >
                  {liveQualityBadge}
                </span>
              )}
              {isRadio && activeRadioInfo?.stationName && (
                <>
                  <span className="text-white/30">·</span>
                  <span className="text-white/80 truncate max-w-[200px]">
                    {activeRadioInfo.stationName}
                  </span>
                </>
              )}
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-[1.1] line-clamp-2">
              {heroTitle}
            </h1>

            <div className="flex items-center justify-center lg:justify-start gap-2.5 min-w-0 max-w-full">
              {artistAvatarArt && (
                <img
                  src={artistAvatarArt}
                  alt={heroSubtitle}
                  data-remote-full-artist-avatar="true"
                  onError={() => setFailedArtistSrc(artistAvatarArt)}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 ring-1 ring-[#E2BE74]/50 bg-zinc-900 shadow"
                />
              )}
              <p className="text-lg sm:text-xl font-semibold text-[#E2BE74] truncate">
                {heroSubtitle}
              </p>
            </div>

            {heroMetaLine && (
              <p className="text-xs sm:text-sm text-white/55 truncate inline-flex items-center justify-center lg:justify-start gap-1.5 max-w-full">
                {(isRadio || isMusic) && <Disc className="w-3.5 h-3.5 shrink-0 opacity-70" />}
                <span className="truncate">{heroMetaLine}</span>
              </p>
            )}
          </div>

          {/* Interactive Timeline (VOD) or Live Progress Bar (Music) */}
          {isVod && vodDuration > 0 && (
            <div className="w-full space-y-2">
              <input
                type="range"
                aria-label="Poziție redare"
                min={0}
                max={Math.max(1, vodDuration)}
                value={Math.min(Math.max(0, shownVodSec), Math.max(1, vodDuration))}
                onChange={(e) => onSeekVod(Number(e.target.value))}
                className="filmio-remote-scrubber w-full cursor-pointer"
                style={{
                  background: `linear-gradient(to right, #E2BE74 0%, #E2BE74 ${shownVodPct}%, rgba(255,255,255,0.16) ${shownVodPct}%, rgba(255,255,255,0.16) 100%)`,
                }}
              />
              <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-white/75 tabular-nums">
                <span>{formatRemoteTime(shownVodSec)}</span>
                <span>-{formatRemoteTime(Math.max(0, vodDuration - shownVodSec))}</span>
              </div>
            </div>
          )}

          {isMusic && musicDuration > 0 && (
            <div className="w-full space-y-1.5">
              <div className="h-2 w-full rounded-full bg-white/[0.15] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#E2BE74] transition-[width] duration-300"
                  style={{ width: `${shownMusicPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-white/75 tabular-nums">
                <span>{formatRemoteTime(liveMusicSec)}</span>
                <span>-{formatRemoteTime(Math.max(0, musicDuration - liveMusicSec))}</span>
              </div>
            </div>
          )}

          {/* Sculptural Transport Row */}
          <div className="flex items-center justify-center lg:justify-start gap-4 sm:gap-5 w-full">
            {isVod ? (
              <button
                type="button"
                aria-label="Înapoi 15 secunde"
                onClick={() => void onSendCommand('seek_by', { deltaSec: -15 }, '-15s')}
                className="w-[52px] h-[52px] min-w-[52px] min-h-[52px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.1] text-white flex flex-col items-center justify-center backdrop-blur-xl transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="text-[10px] font-semibold tabular-nums text-white/75 -mt-0.5">15</span>
              </button>
            ) : (
              <button
                type="button"
                aria-label={isLiveTv ? 'Canal anterior' : isRadio ? 'Post anterior' : 'Piesa anterioară'}
                onClick={onPrev}
                className="w-[52px] h-[52px] min-w-[52px] min-h-[52px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.1] text-white flex items-center justify-center backdrop-blur-xl transition cursor-pointer"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
            )}

            <button
              type="button"
              aria-label={isPlaying ? 'Pauză' : 'Redă'}
              onClick={onPlayPause}
              className="w-[72px] h-[72px] rounded-full bg-[#E2BE74] hover:bg-[#ecd091] active:scale-95 text-black flex items-center justify-center shadow-[0_14px_40px_rgba(226,190,116,0.38)] transition cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-0.5" />
              )}
            </button>

            {isVod ? (
              <button
                type="button"
                aria-label="Înainte 15 secunde"
                onClick={() => void onSendCommand('seek_by', { deltaSec: 15 }, '+15s')}
                className="w-[52px] h-[52px] min-w-[52px] min-h-[52px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.1] text-white flex flex-col items-center justify-center backdrop-blur-xl transition cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                <span className="text-[10px] font-semibold tabular-nums text-white/75 -mt-0.5">15</span>
              </button>
            ) : (
              <button
                type="button"
                aria-label={isLiveTv ? 'Canal următor' : isRadio ? 'Post următor' : 'Piesa următoare'}
                onClick={onNext}
                className="w-[52px] h-[52px] min-w-[52px] min-h-[52px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.1] text-white flex items-center justify-center backdrop-blur-xl transition cursor-pointer"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
            )}

            <button
              type="button"
              aria-label="Oprește redarea"
              title="Oprește redarea"
              onClick={() => {
                onStop();
                onClose();
              }}
              className="w-11 h-11 rounded-full bg-white/[0.07] hover:bg-red-500/20 active:scale-95 border border-white/[0.1] text-white/75 hover:text-red-300 flex items-center justify-center backdrop-blur-xl transition cursor-pointer"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          </div>

          {/* Volume Control Row */}
          <div className="w-full max-w-sm">
            {typeof hardwareZoneVolume === 'number' && onSetHardwareZoneVolume ? (
              <div className="flex items-center gap-3 px-3.5 py-2.5 rounded-full bg-white/[0.06] border border-white/[0.08] backdrop-blur-xl">
                <button
                  type="button"
                  aria-label={hardwareZoneMuted ? 'Activează sunetul' : 'Mut'}
                  onClick={() => onToggleHardwareZoneMute?.()}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white/80 hover:text-white cursor-pointer shrink-0"
                >
                  {hardwareZoneMuted || hardwareZoneVolume === 0 ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#E2BE74]" />
                  )}
                </button>
                <input
                  type="range"
                  aria-label="Volum boxă"
                  min={0}
                  max={100}
                  value={hardwareZoneMuted ? 0 : hardwareZoneVolume}
                  onChange={(e) => onSetHardwareZoneVolume(Number(e.target.value))}
                  className="flex-1 h-1.5 accent-[#E2BE74] cursor-pointer"
                />
                <span className="text-xs font-semibold text-white/65 tabular-nums w-9 text-right shrink-0">
                  {hardwareZoneMuted ? 0 : hardwareZoneVolume}%
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  aria-label="Volum jos"
                  onClick={() => void onSendCommand('volume_delta', { delta: -0.1 }, 'Volum -')}
                  className="min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.09] text-white inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition"
                >
                  <Volume1 className="w-4 h-4 text-white/80" />
                  <span>Vol -</span>
                </button>
                <button
                  type="button"
                  aria-label="Mut"
                  onClick={() => void onSendCommand('mute_toggle', undefined, 'Mut / Sunet')}
                  className="min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.09] text-white inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition"
                >
                  <VolumeX className="w-4 h-4 text-white/75" />
                  <span>Mut</span>
                </button>
                <button
                  type="button"
                  aria-label="Volum sus"
                  onClick={() => void onSendCommand('volume_delta', { delta: 0.1 }, 'Volum +')}
                  className="min-h-[44px] rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 border border-white/[0.09] text-white inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition"
                >
                  <Volume2 className="w-4 h-4 text-[#E2BE74]" />
                  <span>Vol +</span>
                </button>
              </div>
            )}
          </div>

          {isVod && onOpenVodDetails && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenVodDetails();
              }}
              className="min-h-[42px] px-5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.1] text-white text-xs font-semibold cursor-pointer transition"
            >
              Detalii & Episoade
            </button>
          )}
        </div>
      </div>

      {/* Bottom Quick Favorite Stations Switcher (when Radio is active) */}
      {isRadio && radioFavorites.length > 0 ? (
        <div className="relative z-10 max-w-5xl w-full mx-auto pt-4 border-t border-white/[0.08]">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {radioFavorites.slice(0, 24).map((st) => {
              const active = Boolean(
                activeRadio &&
                  isSameRadioStation(st, {
                    stationuuid: activeRadio.stationuuid,
                    name: activeRadio.name,
                    url: activeRadio.streamUrl || '',
                    url_resolved: activeRadio.streamUrl || '',
                  })
              );
              return (
                <button
                  key={`rfp_st_${st.stationuuid}`}
                  type="button"
                  onClick={() => onPickRadioStation(st)}
                  className={`px-3.5 py-2 rounded-full border flex items-center gap-2 shrink-0 transition cursor-pointer ${
                    active
                      ? 'bg-[#E2BE74] text-black border-[#E2BE74] font-bold shadow-lg'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/85 border-white/[0.08]'
                  }`}
                >
                  {st.favicon ? (
                    <img
                      src={st.favicon}
                      alt=""
                      className="w-5 h-5 rounded-full object-cover shrink-0 bg-black/40"
                    />
                  ) : (
                    <Radio className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="text-xs font-semibold max-w-[130px] truncate">
                    {st.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="h-2 shrink-0" />
      )}
    </div>,
    document.body
  );
};
