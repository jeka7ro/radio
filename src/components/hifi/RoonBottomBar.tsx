import React from 'react';
import {
  Disc3,
  Heart,
  Laptop,
  Library,
  ListMusic,
  Loader2,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  Quote,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SignalPathSummary } from '../../services/audioZonesClient';
import { SignalPathCard, getSignalGradeColor } from './AudioZonesDrawer';
import { formatMusicDuration } from '../tv/spotifyMusicPremiumViews';
import { proxyMusicCover } from '../tv/SmartTvMusicSpotifySection';
import { buildLocalLibraryAssetUrl } from '../../services/musicLibraryClient';
import type { RoonHomeTrack } from './RoonHomeView';

interface RoonBottomBarProps {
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
  isLiked: boolean;
  elapsedSec: number;
  durationSec: number;
  progressRatio: number;
  waveformBars: number[];
  signalPath: SignalPathSummary;
  activeZoneLabel: string;
  isHardwareZone: boolean;
  effectiveVolume: number;
  effectiveMuted: boolean;
  queue: RoonHomeTrack[];
  likedCount: number;
  signalPathOpen: boolean;
  queueDrawerOpen: boolean;
  isNowPlayingOpen: boolean;
  onToggleSignalPath: () => void;
  onCloseSignalPath: () => void;
  onToggleQueueDrawer: () => void;
  onCloseQueueDrawer: () => void;
  onOpenNowPlaying: () => void;
  onOpenLyrics: () => void;
  onOpenArtist: () => void;
  onOpenZonesModal: () => void;
  onToggleMiniPlayer: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onPlayQueueTrack: (trk: RoonHomeTrack) => void;
  onPlayMyLibrary: () => void;
}

export const RoonBottomBar: React.FC<RoonBottomBarProps> = ({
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
  isLiked,
  elapsedSec,
  durationSec,
  progressRatio,
  waveformBars,
  signalPath,
  activeZoneLabel,
  isHardwareZone,
  effectiveVolume,
  effectiveMuted,
  queue,
  likedCount,
  signalPathOpen,
  queueDrawerOpen,
  isNowPlayingOpen,
  onToggleSignalPath,
  onCloseSignalPath,
  onToggleQueueDrawer,
  onCloseQueueDrawer,
  onOpenNowPlaying,
  onOpenLyrics,
  onOpenArtist,
  onOpenZonesModal,
  onToggleMiniPlayer,
  onTogglePlayPause,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onPlayQueueTrack,
  onPlayMyLibrary,
}) => {
  const signalDotColor = getSignalGradeColor(signalPath.grade);
  const compactBars = waveformBars.slice(0, 48);

  return (
    <>
      {/* FLOATING ROON SIGNAL PATH POPOVER (Anchored cleanly above the Signal Path light) */}
      {signalPathOpen && (
        <div
          className="fixed inset-0 z-50"
          onClick={onCloseSignalPath}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed bottom-[98px] left-1/2 -translate-x-1/2 w-[min(92vw,380px)] shadow-[0_24px_64px_rgba(0,0,0,0.85)] rounded-3xl"
          >
            <SignalPathCard signalPath={signalPath} />
          </div>
        </div>
      )}

      {/* SLIDE-OVER ROON QUEUE DRAWER (Right side, accessible from ANY screen!) */}
      {queueDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex justify-end"
          onClick={onCloseQueueDrawer}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            aria-label="Coadă de redare"
            className="w-full max-w-[380px] h-full bg-[#111116] border-l border-white/10 flex flex-col pb-[88px] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-[17px] font-bold text-white/95">Coadă ({queue.length})</h3>
                <div className="text-[12px] text-[#D4A853] truncate">{activeZoneLabel}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {likedCount > 0 && (
                  <button
                    type="button"
                    onClick={onPlayMyLibrary}
                    className="min-h-[32px] px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-[12px] font-semibold text-[#D4A853] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Library className="w-3.5 h-3.5" />
                    <span>Mediateca ({likedCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCloseQueueDrawer}
                  aria-label="Închide coada"
                  className="w-8 h-8 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {queue.map((trk, idx) => {
                const isCur = !isRadio && currentTrack.id === trk.id;
                const rawArt = trk.coverSmall || trk.cover || '';
                const artSrc = rawArt.startsWith('/api/')
                  ? buildLocalLibraryAssetUrl(rawArt)
                  : trk.localStreamPath
                    ? rawArt
                    : proxyMusicCover(rawArt);
                return (
                  <button
                    key={`${trk.id}_q_${idx}`}
                    type="button"
                    onClick={() => onPlayQueueTrack(trk)}
                    className={`w-full min-h-[54px] px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      isCur ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#1C1C22] shrink-0 flex items-center justify-center">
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
                        <Disc3 className="w-4 h-4 text-white/30" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[14px] font-semibold truncate ${
                          isCur ? 'text-[#D4A853]' : 'text-white/90'
                        }`}
                      >
                        {trk.title}
                      </div>
                      <div className="text-[12px] text-white/50 truncate">{trk.artist}</div>
                    </div>
                    <span className="text-[12px] text-white/40 tabular-nums shrink-0">
                      {formatMusicDuration(trk.durationSec || 200)}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {/* DESKTOP / TABLET PERSISTENT FULL-WIDTH ROON BOTTOM TRANSPORT BAR */}
      <footer
        aria-label="Bară de redare Roon"
        className="hidden sm:block fixed bottom-0 inset-x-0 z-40 apple-liquid-glass border-t border-white/[0.12] border-x-0 border-b-0 rounded-none"
      >
        <div className="h-[86px] px-4 lg:px-6 flex items-center justify-between gap-4">
          {/* LEFT: Artwork + Title/Artist + Favorite Heart */}
          <div className="w-[220px] lg:w-[250px] xl:w-[310px] flex items-center gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={onOpenNowPlaying}
              title="Now Playing"
              aria-label="Deschide Now Playing"
              className="group relative w-[54px] h-[54px] rounded-xl overflow-hidden bg-[#1C1C22] ring-1 ring-inset ring-white/12 shadow-lg shrink-0 flex items-center justify-center cursor-pointer"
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
                <Disc3 className="w-6 h-6 text-white/30" />
              )}
              <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Maximize2 className="w-4 h-4 text-white" />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={onOpenNowPlaying}
                className="block w-full text-left text-[14px] font-semibold text-white/95 hover:text-white truncate leading-snug cursor-pointer"
              >
                {displayTitle}
              </button>
              {isRadio ? (
                <div className="text-[12px] text-white/55 truncate mt-0.5">{radioSubtitle}</div>
              ) : (
                <button
                  type="button"
                  onClick={onOpenArtist}
                  className="block w-full text-left text-[12px] text-white/55 hover:text-[#D4A853] truncate mt-0.5 cursor-pointer"
                >
                  {currentTrack.artist}
                </button>
              )}
            </div>

            {!isRadio && (
              <button
                type="button"
                onClick={onToggleLike}
                aria-label={isLiked ? 'Scoate din favorite' : 'Salvează în Mediatecă'}
                className={`w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  isLiked
                    ? 'text-rose-400 hover:bg-rose-500/15'
                    : 'text-white/40 hover:text-white hover:bg-white/10'
                }`}
                style={{ touchAction: 'manipulation' }}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>
            )}
          </div>

          {/* CENTER: Transport Controls + Roon Signal Path Light + Interactive Waveform */}
          <div className="flex-1 max-w-[660px] min-w-0 flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label="Shuffle"
                className={`w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                  isShuffle ? 'text-[#D4A853]' : 'text-white/50 hover:text-white'
                }`}
              >
                <Shuffle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onPrev}
                aria-label="Piesa anterioară"
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                disabled={isStartingPlay}
                aria-label={isPlaying ? 'Pauză' : 'Redă'}
                className="w-10 h-10 rounded-full bg-white hover:bg-white/90 text-black inline-flex items-center justify-center shadow-lg cursor-pointer transition-transform active:scale-95"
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
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={onToggleRepeat}
                aria-label="Repetă"
                className={`w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                  isRepeat ? 'text-[#D4A853]' : 'text-white/50 hover:text-white'
                }`}
              >
                <Repeat className="w-4 h-4" />
              </button>
            </div>

            {/* Roon Signal Path Glowing Dot + Interactive Scrub Waveform */}
            <div className="w-full flex items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleSignalPath}
                title={`Signal Path: ${signalPath.headline} (${signalPath.formatBadge})`}
                aria-label="Afișează Signal Path"
                className={`w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  signalPathOpen ? 'bg-white/15' : 'hover:bg-white/10'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{
                    backgroundColor: signalDotColor,
                    boxShadow: `0 0 10px ${signalDotColor}`,
                  }}
                />
              </button>

              <span className="text-[11px] text-white/50 tabular-nums w-9 text-right shrink-0">
                {isRadio ? 'LIVE' : formatMusicDuration(elapsedSec)}
              </span>

              <div
                role="slider"
                tabIndex={0}
                aria-label="Poziție redare"
                aria-valuemin={0}
                aria-valuemax={durationSec || 100}
                aria-valuenow={Math.floor(elapsedSec)}
                onClick={(e) => {
                  if (isRadio || durationSec <= 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  onSeek(ratio * durationSec);
                }}
                className="flex-1 h-5 flex items-end gap-[2px] cursor-pointer py-0.5"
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
                        backgroundColor: played ? '#D4A853' : 'rgba(255,255,255,0.18)',
                      }}
                    />
                  );
                })}
              </div>

              <span className="text-[11px] text-white/50 tabular-nums w-9 shrink-0">
                {isRadio ? '' : formatMusicDuration(durationSec)}
              </span>
            </div>
          </div>

          {/* RIGHT: Lyrics + Queue + MiniPlayer + Zone Picker + Volume */}
          <div className="w-[285px] md:w-[375px] xl:w-[410px] flex items-center justify-end gap-1.5 shrink-0">
            {!isRadio && (
              <button
                type="button"
                onClick={onOpenLyrics}
                title="Versuri live"
                aria-label="Versuri live"
                className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                  isNowPlayingOpen ? 'text-[#D4A853] bg-white/10' : 'text-white/60 hover:text-white hover:bg-white/10'
                }`}
              >
                <Quote className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleQueueDrawer}
              title="Coadă de redare"
              aria-label="Coadă de redare"
              className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                queueDrawerOpen ? 'text-[#D4A853] bg-white/10' : 'text-white/60 hover:text-white hover:bg-white/10'
              }`}
            >
              <ListMusic className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-hifi-pip-btn="true"
              onClick={onToggleMiniPlayer}
              title="MiniPlayer flotant (Picture-in-Picture)"
              aria-label="MiniPlayer flotant (Picture-in-Picture)"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 cursor-pointer transition-colors shrink-0"
              style={{ touchAction: 'manipulation' }}
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenZonesModal}
              title={`Ieșire audio: ${activeZoneLabel}`}
              className="h-9 px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/10 text-[12px] font-medium text-white/90 inline-flex items-center gap-1.5 max-w-[130px] cursor-pointer transition-colors"
            >
              {isHardwareZone ? (
                <Speaker className="w-3.5 h-3.5 text-[#D4A853] shrink-0" />
              ) : (
                <Laptop className="w-3.5 h-3.5 text-white/70 shrink-0" />
              )}
              <span className="truncate">{activeZoneLabel}</span>
            </button>

            <div className="hidden md:flex items-center gap-1.5 pl-1">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={effectiveMuted ? 'Activează sunetul' : 'Mute'}
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-white/65 hover:text-white cursor-pointer shrink-0"
                style={{ touchAction: 'manipulation' }}
              >
                {effectiveMuted || effectiveVolume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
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
                className="w-20 xl:w-24 accent-[#D4A853] cursor-pointer h-8"
                style={{ touchAction: 'none' }}
              />
              <span className="text-[11px] text-white/60 tabular-nums w-8 text-right shrink-0">
                {effectiveMuted ? 0 : effectiveVolume}%
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* MOBILE FLOATING COMPACT MINI-PLAYER DOCK (Right above iOS 26 Floating 5-Tab Bar) */}
      <div className="sm:hidden fixed bottom-[76px] inset-x-3 z-30 pointer-events-none">
        <div className="pointer-events-auto apple-liquid-glass rounded-2xl px-2.5 py-2 flex items-center gap-2.5 max-w-md mx-auto">
          <button
            type="button"
            onClick={onOpenNowPlaying}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            style={{ touchAction: 'manipulation' }}
          >
            <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#1C1C22] ring-1 ring-white/10 shrink-0 flex items-center justify-center">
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
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-white/95 truncate">{displayTitle}</div>
              <div className="text-[11px] text-white/55 truncate flex items-center gap-1.5">
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: signalDotColor }}
                />
                <span className="truncate">
                  {isRadio ? radioSubtitle : currentTrack.artist} · {activeZoneLabel}
                </span>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            disabled={isStartingPlay}
            aria-label={isPlaying ? 'Pauză' : 'Redă'}
            className="w-9 h-9 rounded-full bg-white text-black inline-flex items-center justify-center shrink-0 cursor-pointer"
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
            className="w-8 h-8 rounded-full text-white/80 inline-flex items-center justify-center shrink-0 cursor-pointer"
            style={{ touchAction: 'manipulation' }}
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>
        </div>
      </div>
    </>
  );
};
