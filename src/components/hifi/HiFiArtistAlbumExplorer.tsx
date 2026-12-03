import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Disc3,
  HardDrive,
  Loader2,
  Play,
  Sparkles,
  UserRound,
} from 'lucide-react';
import {
  type HiFiAlbumExplorerData,
  type HiFiArtistExplorerData,
  type HiFiCatalogAlbum,
  type HiFiCatalogTrack,
  formatFanCount,
  loadAlbumExplorerData,
  loadArtistExplorerData,
} from '../../services/hifiCatalogService';
import {
  type LocalMusicTrack,
  buildLocalLibraryAssetUrl,
} from '../../services/musicLibraryClient';
import { formatLosslessBadge } from '../../server/musicLibraryHelpers';
import { proxyMusicCover } from '../tv/SmartTvMusicSpotifySection';
import { formatMusicDuration } from '../tv/spotifyMusicPremiumViews';

export type HiFiExplorerTarget =
  | {
      kind: 'artist';
      artistName: string;
      albumHint?: string;
      trackTitleHint?: string;
      genreHint?: string;
    }
  | {
      kind: 'album';
      artistName: string;
      albumName: string;
      collectionId?: number;
      fallbackCover?: string;
      fallbackYear?: number;
    };

interface HiFiArtistAlbumExplorerProps {
  target: HiFiExplorerTarget;
  activeZoneLabel: string;
  currentTrackId?: string;
  currentTrackTitle?: string;
  canGoBack: boolean;
  backLabel: string;
  onBack: () => void;
  onOpenArtist: (artistName: string) => void;
  onOpenAlbum: (album: {
    artistName: string;
    albumName: string;
    collectionId?: number;
    fallbackCover?: string;
    fallbackYear?: number;
  }) => void;
  onPlayCatalogTrack: (track: HiFiCatalogTrack, queue: HiFiCatalogTrack[]) => void;
  onPlayLocalFlacTrack: (track: LocalMusicTrack, queue: LocalMusicTrack[]) => void;
  onSearchFlacTorrents: (query: string) => void;
}

function formatTotalMinutes(totalSec: number): string {
  if (!totalSec || totalSec <= 0) return '';
  const mins = Math.round(totalSec / 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h} h ${m} min`;
  }
  return `${mins} min`;
}

export const HiFiArtistAlbumExplorer: React.FC<HiFiArtistAlbumExplorerProps> = ({
  target,
  activeZoneLabel,
  currentTrackId,
  currentTrackTitle,
  canGoBack,
  backLabel,
  onBack,
  onOpenArtist,
  onOpenAlbum,
  onPlayCatalogTrack,
  onPlayLocalFlacTrack,
  onSearchFlacTorrents,
}) => {
  const [artistData, setArtistData] = useState<HiFiArtistExplorerData | null>(null);
  const [albumData, setAlbumData] = useState<HiFiAlbumExplorerData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [heroImgBroken, setHeroImgBroken] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setBioExpanded(false);
    setHeroImgBroken(false);

    if (target.kind === 'artist') {
      setAlbumData(null);
      void loadArtistExplorerData(target.artistName, {
        albumHint: target.albumHint,
        trackTitleHint: target.trackTitleHint,
        genreHint: target.genreHint,
      })
        .then((res) => {
          if (!cancelled) setArtistData(res);
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    } else {
      setArtistData(null);
      void loadAlbumExplorerData({
        collectionId: target.collectionId,
        artistName: target.artistName,
        albumName: target.albumName,
        fallbackCover: target.fallbackCover,
        fallbackYear: target.fallbackYear,
      })
        .then((res) => {
          if (!cancelled) setAlbumData(res);
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    target.kind,
    target.artistName,
    target.kind === 'album' ? target.albumName : target.albumHint,
    target.kind === 'album' ? target.collectionId : target.trackTitleHint,
  ]);

  const isTrackCurrentlyPlaying = (id: string, title: string): boolean => {
    if (currentTrackId && id === currentTrackId) return true;
    if (
      currentTrackTitle &&
      title.trim().toLowerCase() === currentTrackTitle.trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  };

  if (isLoading) {
    return (
      <section className="space-y-5">
        <button
          type="button"
          onClick={onBack}
          className="apple-surface-elevated min-h-[44px] px-4 rounded-full inline-flex items-center gap-2 text-[14px] font-medium text-white/90 hover:text-white cursor-pointer"
          style={{ touchAction: 'manipulation' }}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{canGoBack ? backLabel : 'Înapoi la Consolă'}</span>
        </button>

        <div className="apple-surface-primary rounded-[28px] p-8 sm:p-12 flex flex-col items-center justify-center gap-3 min-h-[340px]">
          <Loader2 className="w-7 h-7 animate-spin text-[#D4A853]" />
          <div className="text-[15px] font-medium text-white/80">
            {target.kind === 'artist'
              ? `Se încarcă profilul și discografia ${target.artistName}...`
              : `Se încarcă albumul „${target.albumName}”...`}
          </div>
        </div>
      </section>
    );
  }

  // ==================== ARTIST EDITORIAL PAGE ====================
  if (target.kind === 'artist' && artistData) {
    const enc = artistData.encyclopedia;
    const heroPhoto = artistData.imageUrl || '';
    const bioText = enc?.artistBio || '';
    const isLongBio = bioText.length > 440;
    const visibleBio = isLongBio && !bioExpanded ? `${bioText.slice(0, 440).trim()}…` : bioText;
    const fanText = formatFanCount(artistData.fans);
    const subtitleParts = [
      enc?.artistTypeLabel,
      enc?.artistOrigin,
      enc?.artistActiveYears,
      fanText,
    ].filter(Boolean);

    return (
      <section className="space-y-7">
        {/* Top Back Navigation */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="apple-surface-elevated min-h-[44px] px-4 rounded-full inline-flex items-center gap-2 text-[14px] font-medium text-white/90 hover:text-white transition-colors cursor-pointer"
            style={{ touchAction: 'manipulation' }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{canGoBack ? backLabel : 'Înapoi la Consolă'}</span>
          </button>
        </div>

        {/* EDITORIAL ARTIST HERO */}
        <div className="relative overflow-hidden apple-surface-primary rounded-[30px] p-5 sm:p-8 lg:p-10 shadow-2xl">
          {heroPhoto && !heroImgBroken && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-25 blur-[64px] scale-125 bg-cover bg-center"
              style={{ backgroundImage: `url(${heroPhoto})` }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141418] via-[#141418]/70 to-transparent"
          />

          <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-end gap-6 sm:gap-8">
            {/* Crisp Real Artist Portrait */}
            <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-[26px] overflow-hidden bg-[#1C1C22] border border-white/15 shadow-[0_24px_48px_rgba(0,0,0,0.65)] shrink-0 flex items-center justify-center">
              {heroPhoto && !heroImgBroken ? (
                <img
                  src={heroPhoto}
                  alt={artistData.artistName}
                  onError={() => setHeroImgBroken(true)}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <UserRound className="w-16 h-16 text-white/30" />
              )}
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-left space-y-3.5">
              <div>
                <h2 className="text-[30px] sm:text-[42px] font-bold tracking-[-0.03em] text-white leading-[1.08]">
                  {artistData.artistName}
                </h2>
                {enc?.artistTagline && (
                  <p className="text-[15px] sm:text-[16px] text-white/75 mt-1.5">
                    {enc.artistTagline}
                  </p>
                )}
                {subtitleParts.length > 0 && (
                  <p className="text-[13px] sm:text-[14px] text-white/55 mt-1 tabular-nums">
                    {subtitleParts.join(' · ')}
                  </p>
                )}
              </div>

              {enc && enc.artistStyles.length > 0 && (
                <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                  {enc.artistStyles.slice(0, 5).map((style) => (
                    <span
                      key={style}
                      className="text-[12px] font-medium px-3 py-1 rounded-full bg-white/[0.09] border border-white/10 text-white/85"
                    >
                      {style}
                    </span>
                  ))}
                </div>
              )}

              {/* Primary & Secondary Actions */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                {artistData.topTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onPlayCatalogTrack(artistData.topTracks[0], artistData.topTracks)
                    }
                    className="min-h-[44px] px-5 rounded-full bg-white hover:bg-white/90 text-black text-[14px] font-semibold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Redă pe {activeZoneLabel}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onSearchFlacTorrents(artistData.artistName)}
                  className="min-h-[44px] px-4 rounded-full apple-surface-elevated hover:bg-white/15 text-[14px] font-medium text-white/90 inline-flex items-center gap-2 transition-colors cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <HardDrive className="w-4 h-4 text-[#D4A853]" />
                  <span>Caută albume FLAC</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* LOCAL QNAP FLAC TRACKS BY THIS ARTIST (if already owned!) */}
        {artistData.localFlacTracks.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[19px] font-bold tracking-tight text-white/95 inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D4A853]" />
                <span>În biblioteca ta FLAC ({artistData.localFlacTracks.length})</span>
              </h3>
            </div>
            <div className="apple-surface-primary rounded-3xl divide-y divide-white/[0.07] overflow-hidden">
              {artistData.localFlacTracks.slice(0, 8).map((lt) => {
                const isCur = isTrackCurrentlyPlaying(lt.id, lt.title);
                const cover = lt.coverUrl ? buildLocalLibraryAssetUrl(lt.coverUrl) : '';
                return (
                  <button
                    key={lt.id}
                    type="button"
                    onClick={() => onPlayLocalFlacTrack(lt, artistData.localFlacTracks)}
                    className={`w-full min-h-[60px] px-4 py-2.5 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                      isCur ? 'bg-[#22222B]' : 'hover:bg-white/[0.04]'
                    }`}
                    style={{ touchAction: 'manipulation' }}
                  >
                    <div className="w-11 h-11 rounded-xl overflow-hidden bg-[#1C1C22] shrink-0 flex items-center justify-center">
                      {cover ? (
                        <img src={cover} alt={lt.title} className="w-full h-full object-cover" />
                      ) : (
                        <Disc3 className="w-5 h-5 text-white/30" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[15px] font-semibold truncate ${
                          isCur ? 'text-[#D4A853]' : 'text-white/95'
                        }`}
                      >
                        {lt.title}
                      </div>
                      <div className="text-[13px] text-white/55 truncate">{lt.album}</div>
                    </div>
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#D4A853]/15 text-[#E8C476] tabular-nums shrink-0">
                      {formatLosslessBadge(lt.codec, lt.bitDepth, lt.sampleRateHz)}
                    </span>
                    <span className="text-[13px] text-white/55 tabular-nums shrink-0">
                      {formatMusicDuration(lt.durationSec)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TOP TRACKS + BIOGRAPHY TWO-COLUMN EDITORIAL SPLIT */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Top Tracks */}
          {artistData.topTracks.length > 0 && (
            <div className="lg:col-span-7 space-y-3">
              <h3 className="text-[20px] font-bold tracking-tight text-white/95">
                Piese populare
              </h3>
              <div className="apple-surface-primary rounded-3xl divide-y divide-white/[0.07] overflow-hidden">
                {artistData.topTracks.slice(0, 10).map((trk, idx) => {
                  const isCur = isTrackCurrentlyPlaying(trk.id, trk.title);
                  return (
                    <div
                      key={`${trk.id}_${idx}`}
                      className={`min-h-[62px] px-4 py-2.5 flex items-center gap-3.5 transition-colors ${
                        isCur ? 'bg-[#22222B]' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPlayCatalogTrack(trk, artistData.topTracks)}
                        className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <span className="w-5 text-right text-[13px] text-white/40 tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <img
                          src={proxyMusicCover(trk.coverSmall || trk.cover)}
                          alt={trk.title}
                          className="w-11 h-11 rounded-xl object-cover bg-[#1C1C22] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-[15px] font-semibold truncate ${
                              isCur ? 'text-[#D4A853]' : 'text-white/95'
                            }`}
                          >
                            {trk.title}
                          </div>
                          <div className="text-[13px] text-white/55 truncate">{trk.album}</div>
                        </div>
                      </button>

                      {trk.collectionId && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenAlbum({
                              artistName: artistData.artistName,
                              albumName: trk.album,
                              collectionId: trk.collectionId,
                              fallbackCover: trk.cover,
                              fallbackYear: trk.year,
                            })
                          }
                          title={`Deschide albumul ${trk.album}`}
                          className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[12px] text-white/60 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
                          style={{ touchAction: 'manipulation' }}
                        >
                          <span>Album</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <span className="text-[13px] text-white/55 tabular-nums shrink-0">
                        {formatMusicDuration(trk.durationSec)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Editorial Bio Card */}
          <div
            className={`${
              artistData.topTracks.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
            } space-y-3`}
          >
            <h3 className="text-[20px] font-bold tracking-tight text-white/95">
              Despre {artistData.artistName}
            </h3>
            <div className="apple-surface-primary rounded-3xl p-5 sm:p-6 space-y-4">
              {visibleBio && (
                <>
                  <p className="text-[15px] text-white/85 leading-[1.65] whitespace-pre-line max-w-[65ch]">
                    {visibleBio}
                  </p>
                  {isLongBio && (
                    <button
                      type="button"
                      onClick={() => setBioExpanded((v) => !v)}
                      className="text-[13px] font-semibold text-[#D4A853] hover:text-[#e6be70] cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      {bioExpanded ? 'Restrânge' : 'Citește mai mult'}
                    </button>
                  )}
                </>
              )}

              {(enc?.artistOrigin || enc?.artistActiveYears || artistData.genre) && (
                <dl className="pt-4 border-t border-white/10 grid grid-cols-2 gap-3 text-[13px]">
                  {enc?.artistOrigin && (
                    <div>
                      <dt className="text-white/45">Origine</dt>
                      <dd className="text-white/90 font-medium mt-0.5">{enc.artistOrigin}</dd>
                    </div>
                  )}
                  {enc?.artistActiveYears && (
                    <div>
                      <dt className="text-white/45">Activitate</dt>
                      <dd className="text-white/90 font-medium mt-0.5 tabular-nums">
                        {enc.artistActiveYears}
                      </dd>
                    </div>
                  )}
                  {artistData.genre && (
                    <div>
                      <dt className="text-white/45">Gen principal</dt>
                      <dd className="text-white/90 font-medium mt-0.5">{artistData.genre}</dd>
                    </div>
                  )}
                  {artistData.albums.length > 0 && (
                    <div>
                      <dt className="text-white/45">Discografie</dt>
                      <dd className="text-white/90 font-medium mt-0.5 tabular-nums">
                        {artistData.albums.length} albume & lansări
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          </div>
        </div>

        {/* FULL DISCOGRAPHY GRID */}
        {artistData.albums.length > 0 && (
          <div className="space-y-3.5">
            <h3 className="text-[20px] font-bold tracking-tight text-white/95">
              Albume & Discografie
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {artistData.albums.map((alb: HiFiCatalogAlbum) => (
                <button
                  key={alb.collectionId}
                  type="button"
                  onClick={() =>
                    onOpenAlbum({
                      artistName: alb.artist || artistData.artistName,
                      albumName: alb.title,
                      collectionId: alb.collectionId,
                      fallbackCover: alb.cover,
                      fallbackYear: alb.year,
                    })
                  }
                  className="group text-left space-y-2.5 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <div className="aspect-square rounded-2xl overflow-hidden bg-[#1C1C22] border border-white/10 shadow-lg transition-transform duration-200 group-hover:scale-[1.02]">
                    {alb.coverSmall || alb.cover ? (
                      <img
                        src={proxyMusicCover(alb.coverSmall || alb.cover)}
                        alt={alb.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Disc3 className="w-10 h-10 text-white/25" />
                      </div>
                    )}
                  </div>
                  <div className="px-0.5">
                    <div className="text-[14px] font-semibold text-white/95 group-hover:text-[#D4A853] transition-colors line-clamp-2 leading-snug">
                      {alb.title}
                    </div>
                    <div className="text-[12px] text-white/50 mt-0.5 tabular-nums">
                      {[
                        alb.year > 0 ? String(alb.year) : '',
                        alb.trackCount > 0 ? `${alb.trackCount} piese` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* SIMILAR ARTISTS (ROON DISCOVERY RABBIT HOLE) */}
        {artistData.relatedArtists.length > 0 && (
          <div className="space-y-3.5">
            <h3 className="text-[20px] font-bold tracking-tight text-white/95">
              Artiști similari
            </h3>
            <div className="flex gap-4 overflow-x-auto pb-2">
              {artistData.relatedArtists.map((rel) => (
                <button
                  key={rel.name}
                  type="button"
                  onClick={() => onOpenArtist(rel.name)}
                  className="group w-28 sm:w-32 shrink-0 flex flex-col items-center text-center gap-2 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-[#1C1C22] border border-white/15 shadow-lg transition-transform duration-200 group-hover:scale-105 flex items-center justify-center">
                    {rel.imageUrl ? (
                      <img
                        src={rel.imageUrl}
                        alt={rel.name}
                        loading="lazy"
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <UserRound className="w-9 h-9 text-white/30" />
                    )}
                  </div>
                  <span className="text-[13px] font-semibold text-white/90 group-hover:text-[#D4A853] transition-colors line-clamp-2 leading-tight">
                    {rel.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  // ==================== ALBUM EDITORIAL PAGE ====================
  if (target.kind === 'album' && albumData) {
    const coverSrc = albumData.cover ? proxyMusicCover(albumData.cover) : '';
    const metaParts = [
      albumData.genre,
      albumData.year > 0 ? String(albumData.year) : '',
      albumData.trackCount > 0 ? `${albumData.trackCount} piese` : '',
      formatTotalMinutes(albumData.totalDurationSec),
    ].filter(Boolean);

    return (
      <section className="space-y-7">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="apple-surface-elevated min-h-[44px] px-4 rounded-full inline-flex items-center gap-2 text-[14px] font-medium text-white/90 hover:text-white transition-colors cursor-pointer"
            style={{ touchAction: 'manipulation' }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{canGoBack ? backLabel : 'Înapoi la Consolă'}</span>
          </button>
        </div>

        {/* EDITORIAL ALBUM HERO */}
        <div className="relative overflow-hidden apple-surface-primary rounded-[30px] p-5 sm:p-8 lg:p-10 shadow-2xl">
          {coverSrc && !heroImgBroken && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20 blur-[64px] scale-125 bg-cover bg-center"
              style={{ backgroundImage: `url(${coverSrc})` }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141418] via-[#141418]/75 to-transparent"
          />

          <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-end gap-6 sm:gap-8">
            <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-2xl overflow-hidden bg-[#1C1C22] border border-white/15 shadow-[0_24px_48px_rgba(0,0,0,0.65)] shrink-0 flex items-center justify-center">
              {coverSrc && !heroImgBroken ? (
                <img
                  src={coverSrc}
                  alt={albumData.title}
                  onError={() => setHeroImgBroken(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-16 h-16 text-white/30" />
              )}
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-left space-y-3.5">
              <div>
                <h2 className="text-[28px] sm:text-[38px] font-bold tracking-[-0.03em] text-white leading-[1.1]">
                  {albumData.title}
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenArtist(albumData.artist)}
                  className="mt-2 inline-flex items-center gap-2 text-[17px] font-semibold text-[#D4A853] hover:text-[#ebd08c] transition-colors cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  {albumData.artistImageUrl && (
                    <img
                      src={albumData.artistImageUrl}
                      alt={albumData.artist}
                      className="w-6 h-6 rounded-full object-cover object-top border border-white/20"
                    />
                  )}
                  <span>{albumData.artist}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
                {metaParts.length > 0 && (
                  <p className="text-[13px] sm:text-[14px] text-white/55 mt-1.5 tabular-nums">
                    {metaParts.join(' · ')}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                {albumData.tracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onPlayCatalogTrack(albumData.tracks[0], albumData.tracks)}
                    className="min-h-[44px] px-5 rounded-full bg-white hover:bg-white/90 text-black text-[14px] font-semibold inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Redă albumul pe {activeZoneLabel}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onSearchFlacTorrents(`${albumData.artist} ${albumData.title}`)
                  }
                  className="min-h-[44px] px-4 rounded-full apple-surface-elevated hover:bg-white/15 text-[14px] font-medium text-white/90 inline-flex items-center gap-2 transition-colors cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <HardDrive className="w-4 h-4 text-[#D4A853]" />
                  <span>Caută FLAC Lossless</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* TRACKLIST + ALBUM EDITORIAL NOTES */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div
            className={`${albumData.albumStory ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-3`}
          >
            <h3 className="text-[20px] font-bold tracking-tight text-white/95">
              Piesele albumului
            </h3>
            {albumData.tracks.length > 0 ? (
              <div className="apple-surface-primary rounded-3xl divide-y divide-white/[0.07] overflow-hidden">
                {albumData.tracks.map((trk, idx) => {
                  const isCur = isTrackCurrentlyPlaying(trk.id, trk.title);
                  return (
                    <button
                      key={`${trk.id}_${idx}`}
                      type="button"
                      onClick={() => onPlayCatalogTrack(trk, albumData.tracks)}
                      className={`w-full min-h-[56px] px-4 py-2.5 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                        isCur ? 'bg-[#22222B]' : 'hover:bg-white/[0.04]'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      <span className="w-6 text-right text-[13px] font-medium text-white/45 tabular-nums shrink-0">
                        {trk.trackNumber || idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[15px] font-medium truncate ${
                            isCur ? 'text-[#D4A853] font-semibold' : 'text-white/95'
                          }`}
                        >
                          {trk.title}
                        </div>
                        {trk.artist !== albumData.artist && (
                          <div className="text-[12px] text-white/50 truncate">{trk.artist}</div>
                        )}
                      </div>
                      <span className="text-[13px] text-white/55 tabular-nums shrink-0">
                        {formatMusicDuration(trk.durationSec)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="apple-surface-primary rounded-3xl p-6 text-[14px] text-white/55">
                Piesele nu sunt disponibile
              </div>
            )}

            {albumData.copyright && (
              <p className="text-[12px] text-white/40 px-1 pt-1">{albumData.copyright}</p>
            )}
          </div>

          {albumData.albumStory && (
            <div className="lg:col-span-5 space-y-3">
              <h3 className="text-[20px] font-bold tracking-tight text-white/95">
                Despre album
              </h3>
              <div className="apple-surface-primary rounded-3xl p-5 sm:p-6">
                <p className="text-[15px] text-white/85 leading-[1.65] whitespace-pre-line max-w-[65ch]">
                  {albumData.albumStory}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* OTHER ALBUMS BY THE SAME ARTIST */}
        {albumData.otherAlbums.length > 0 && (
          <div className="space-y-3.5">
            <h3 className="text-[20px] font-bold tracking-tight text-white/95">
              Alte albume de la {albumData.artist}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {albumData.otherAlbums.map((alb) => (
                <button
                  key={alb.collectionId}
                  type="button"
                  onClick={() =>
                    onOpenAlbum({
                      artistName: alb.artist || albumData.artist,
                      albumName: alb.title,
                      collectionId: alb.collectionId,
                      fallbackCover: alb.cover,
                      fallbackYear: alb.year,
                    })
                  }
                  className="group text-left space-y-2 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <div className="aspect-square rounded-2xl overflow-hidden bg-[#1C1C22] border border-white/10 shadow-lg transition-transform duration-200 group-hover:scale-[1.02]">
                    {alb.coverSmall || alb.cover ? (
                      <img
                        src={proxyMusicCover(alb.coverSmall || alb.cover)}
                        alt={alb.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Disc3 className="w-9 h-9 text-white/25" />
                      </div>
                    )}
                  </div>
                  <div className="text-[14px] font-semibold text-white/95 group-hover:text-[#D4A853] transition-colors line-clamp-2 leading-snug">
                    {alb.title}
                  </div>
                  {alb.year > 0 && (
                    <div className="text-[12px] text-white/50 tabular-nums">{alb.year}</div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  return null;
};
