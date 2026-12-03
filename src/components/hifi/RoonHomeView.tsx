import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Disc3, Play, Shuffle, UserRound } from 'lucide-react';
import {
  type FlacTorrentItem,
  type FlacTorrentStreamTrack,
  buildLocalLibraryAssetUrl,
  fetchFlacTorrentTracks,
  searchFlacTorrents,
} from '../../services/musicLibraryClient';
import { resolveVerifiedAlbumCover } from '../../services/hifiCatalogService';
import { proxyMusicCover } from '../tv/SmartTvMusicSpotifySection';
import type { SpotifyTrackItem } from '../tv/SmartTvMusicSpotifySection';

export interface RoonHomeTrack extends SpotifyTrackItem {
  localStreamPath?: string;
  codec?: string;
  sampleRateHz?: number;
  bitDepth?: number;
  bitrateKbps?: number;
  isLossless?: boolean;
}

export interface RoonHomeArtist {
  name: string;
  count: number;
  cover: string;
}

interface RoonHomeViewProps {
  profileName: string;
  activeZoneLabel: string;
  isPlaying: boolean;
  currentTrack: RoonHomeTrack;
  likedTracks: RoonHomeTrack[];
  recentTracks: RoonHomeTrack[];
  myArtists: RoonHomeArtist[];
  referenceTracks: RoonHomeTrack[];
  onPlayTrack: (track: RoonHomeTrack, queue?: RoonHomeTrack[]) => void;
  onShuffleLibrary: () => void;
  onOpenArtist: (artistName: string, hints?: { albumHint?: string; trackTitleHint?: string; genreHint?: string }) => void;
  onOpenAlbum: (album: { artistName: string; albumName: string; fallbackCover?: string; fallbackYear?: number }) => void;
  onOpenNowPlaying: () => void;
  onOpenSection: (section: 'library' | 'flac' | 'discover' | 'radio', subTab?: 'favorites' | 'recent' | 'artists') => void;
  onOpenFlacTorrent: (item: FlacTorrentItem, coverUrl?: string) => void;
  onStreamFlacTorrent: (
    item: FlacTorrentItem,
    track: FlacTorrentStreamTrack,
    allTracks: FlacTorrentStreamTrack[],
    coverUrl?: string
  ) => void;
}

/** Minimal Apple Music / Roon Lossless waveform glyph */
const LosslessGlyph: React.FC<{ className?: string }> = ({ className = 'w-3 h-3' }) => (
  <svg viewBox="0 0 18 14" fill="none" aria-hidden="true" className={className}>
    <path
      d="M1.5 7C2.6 4.2 3.9 2.8 5.2 2.8C6.6 2.8 7.5 4.9 9 7C10.5 9.1 11.4 11.2 12.8 11.2C14.1 11.2 15.4 9.8 16.5 7"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    <path
      d="M1.5 7C2.6 9.8 3.9 11.2 5.2 11.2C6.6 11.2 7.5 9.1 9 7C10.5 4.9 11.4 2.8 12.8 2.8C14.1 2.8 15.4 4.2 16.5 7"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      opacity="0.55"
    />
  </svg>
);

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Bună dimineața';
  if (hr < 18) return 'Bună ziua';
  return 'Bună seara';
}

export const RoonHomeView: React.FC<RoonHomeViewProps> = ({
  profileName,
  activeZoneLabel,
  isPlaying,
  currentTrack,
  likedTracks,
  recentTracks,
  myArtists,
  referenceTracks,
  onPlayTrack,
  onShuffleLibrary,
  onOpenArtist,
  onOpenAlbum,
  onOpenNowPlaying,
  onOpenSection,
  onOpenFlacTorrent,
  onStreamFlacTorrent,
}) => {
  const [recentFlac, setRecentFlac] = useState<FlacTorrentItem[]>([]);
  const [flacCovers, setFlacCovers] = useState<Record<number, string>>({});
  const [streamingFlacId, setStreamingFlacId] = useState<number | null>(null);

  // Load 5 newest Hi-Res / FLAC releases for the Roon Home Lossless showcase shelf (and re-run when Remote ARC bridge connects)
  useEffect(() => {
    let cancelled = false;
    const loadFlac = () => {
      void searchFlacTorrents('', true)
        .then((items) => {
          if (!cancelled && Array.isArray(items) && items.length > 0) {
            setRecentFlac(items.slice(0, 5));
          }
        })
        .catch(() => {
          // QNAP Core may still be probing remotely
        });
    };
    loadFlac();
    const onBridgeChanged = (ev: Event) => {
      if ((ev as CustomEvent<boolean>).detail) {
        loadFlac();
      }
    };
    window.addEventListener('aether:local-bridge-changed', onBridgeChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('aether:local-bridge-changed', onBridgeChanged);
    };
  }, []);

  useEffect(() => {
    if (!recentFlac.length) return;
    let cancelled = false;
    void Promise.all(
      recentFlac.map(async (item) => {
        const url = await resolveVerifiedAlbumCover(item.artist, item.album).catch(() => '');
        if (!cancelled && url) {
          setFlacCovers((prev) => (prev[item.id] === url ? prev : { ...prev, [item.id]: url }));
        }
      })
    );
    return () => {
      cancelled = true;
    };
  }, [recentFlac]);

  // Deduplicate recent tracks by album/title for clean Roon "Ascultate recent" shelf
  const recentShelf = useMemo(() => {
    const source = recentTracks.length > 0 ? recentTracks : referenceTracks;
    const seen = new Set<string>();
    const out: RoonHomeTrack[] = [];
    for (const t of source) {
      const key = `${t.artist.toLowerCase()}::${(t.album || t.title).toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
      if (out.length >= 10) break;
    }
    return out;
  }, [recentTracks, referenceTracks]);

  const favoritesShelf = useMemo(() => {
    const source = likedTracks.length > 0 ? likedTracks : referenceTracks;
    return source.slice(0, 10);
  }, [likedTracks, referenceTracks]);

  const handleQuickStreamFlac = async (item: FlacTorrentItem) => {
    setStreamingFlacId(item.id);
    try {
      const [data, cover] = await Promise.all([
        fetchFlacTorrentTracks(item.id),
        flacCovers[item.id]
          ? Promise.resolve(flacCovers[item.id])
          : resolveVerifiedAlbumCover(item.artist, item.album).catch(() => ''),
      ]);
      if (data?.tracks?.length) {
        onStreamFlacTorrent(item, data.tracks[0], data.tracks, cover || data.coverUrl);
      }
    } catch {
      onOpenSection('flac');
    } finally {
      setStreamingFlacId(null);
    }
  };

  const resolveCardCover = (trk: RoonHomeTrack): string => {
    const raw = trk.cover || trk.coverSmall || '';
    if (!raw) return '';
    if (raw.startsWith('/api/')) return buildLocalLibraryAssetUrl(raw);
    return trk.localStreamPath ? raw : proxyMusicCover(raw);
  };

  const heroCover = resolveCardCover(currentTrack);

  return (
    <div className="space-y-9">
      {/* ROON EDITORIAL HEADER + LIBRARY STATS */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="text-[28px] sm:text-[34px] font-bold tracking-[-0.03em] text-white/95 leading-none">
            {getGreeting()}, {profileName}
          </h2>
          <div className="text-[13px] text-white/50 tabular-nums flex items-center gap-2 flex-wrap">
            <span>{likedTracks.length} favorite</span>
            <span className="text-white/25">·</span>
            <span>{myArtists.length} artiști</span>
            <span className="text-white/25">·</span>
            <span className="text-[#D4A853] font-medium">{activeZoneLabel}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          {likedTracks.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onPlayTrack(likedTracks[0], likedTracks)}
                className="min-h-[42px] px-5 rounded-full bg-white hover:bg-white/90 text-black text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-transform active:scale-95"
                style={{ touchAction: 'manipulation' }}
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Redă Mediateca</span>
              </button>
              <button
                type="button"
                onClick={onShuffleLibrary}
                className="min-h-[42px] px-4 rounded-full apple-surface-elevated hover:bg-white/15 text-white/90 text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                style={{ touchAction: 'manipulation' }}
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* ACTIVE NOW PLAYING FEATURED BANNER (Roon signature card when playing or quick jump) */}
      {isPlaying && (
        <section
          onClick={onOpenNowPlaying}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenNowPlaying();
            }
          }}
          className="group relative apple-surface-primary rounded-3xl p-4 sm:p-5 overflow-hidden flex items-center gap-4 sm:gap-5 cursor-pointer hover:border-white/20 transition-colors"
        >
          {heroCover && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-25 blur-[56px] scale-125 bg-cover bg-center"
              style={{ backgroundImage: `url(${heroCover})` }}
            />
          )}
          <div className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-[#18181F] ring-1 ring-inset ring-white/15 shadow-xl shrink-0">
            {heroCover ? (
              <img src={heroCover} alt={currentTrack.title} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Disc3 className="w-7 h-7 text-white/30" />
              </div>
            )}
          </div>
          <div className="relative z-10 min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-[#D4A853] inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D4A853] animate-pulse" />
              <span>În redare pe {activeZoneLabel}</span>
            </div>
            <div className="text-[18px] sm:text-[21px] font-bold text-white/95 truncate mt-0.5">
              {currentTrack.title}
            </div>
            <div className="text-[14px] text-white/65 truncate">
              {currentTrack.artist}
              {currentTrack.album ? ` · ${currentTrack.album}` : ''}
            </div>
          </div>
          <div className="relative z-10 hidden sm:inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-white/[0.08] group-hover:bg-white/[0.15] text-[13px] font-medium text-white/90 shrink-0 transition-colors">
            <span>Now Playing</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </section>
      )}

      {/* SHELF 1: RECENTLY PLAYED (Horizontal Roon Album Cover Carousel) */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[19px] font-bold tracking-tight text-white/95">
            Ascultate recent
          </h3>
          {recentTracks.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenSection('library', 'recent')}
              className="text-[13px] font-medium text-white/55 hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
              style={{ touchAction: 'manipulation' }}
            >
              <span>Vezi tot</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-6">
          {recentShelf.slice(0, 5).map((trk, idx) => {
            const cover = resolveCardCover(trk);
            const openRecentAlbum = () => {
              if (trk.album) {
                onOpenAlbum({
                  artistName: trk.artist,
                  albumName: trk.album,
                  fallbackCover: trk.cover || trk.coverSmall,
                  fallbackYear: trk.year,
                });
              } else {
                onPlayTrack(trk, recentShelf);
              }
            };
            return (
              <div key={`${trk.id}_rec_${idx}`} className="group flex flex-col min-w-0">
                <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#16161C] ring-1 ring-inset ring-white/[0.09] shadow-[0_14px_30px_rgba(0,0,0,0.5)]">
                  <button
                    type="button"
                    onClick={openRecentAlbum}
                    className="absolute inset-0 w-full h-full block cursor-pointer focus:outline-none"
                    style={{ touchAction: 'manipulation' }}
                    aria-label={trk.album ? `Deschide albumul ${trk.album}` : `Redă ${trk.title}`}
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt={trk.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#23232E] to-[#121217]">
                        <Disc3 className="w-12 h-12 text-white/20" />
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayTrack(trk, recentShelf);
                    }}
                    aria-label={`Redă ${trk.title}`}
                    className="apple-liquid-glass-clear absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full inline-flex items-center justify-center text-white hover:bg-white hover:text-black transition-all shadow-lg cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
                <div className="mt-2.5 px-0.5 min-w-0">
                  <button
                    type="button"
                    onClick={openRecentAlbum}
                    className="block w-full text-left text-[15px] font-semibold text-white/95 hover:text-[#D4A853] truncate leading-snug cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    {trk.title}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenArtist(trk.artist, {
                        albumHint: trk.album,
                        trackTitleHint: trk.title,
                        genreHint: trk.genre,
                      })
                    }
                    className="block w-full text-left text-[13px] text-white/55 hover:text-white/90 truncate mt-0.5 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    {trk.artist}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SHELF 2: YOUR ARTISTS (Roon Signature Circular Portraits Strip) */}
      {myArtists.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[19px] font-bold tracking-tight text-white/95">
              Artiștii tăi
            </h3>
            <button
              type="button"
              onClick={() => onOpenSection('library', 'artists')}
              className="text-[13px] font-medium text-white/55 hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
              style={{ touchAction: 'manipulation' }}
            >
              <span>Vezi toți ({myArtists.length})</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-start gap-5 overflow-x-auto pb-2">
            {myArtists.slice(0, 14).map((art) => (
              <button
                key={art.name}
                type="button"
                onClick={() => onOpenArtist(art.name)}
                className="group w-28 sm:w-32 shrink-0 flex flex-col items-center text-center gap-2 cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-[#18181F] ring-1 ring-inset ring-white/12 shadow-[0_12px_28px_rgba(0,0,0,0.45)] flex items-center justify-center">
                  {art.cover ? (
                    <img
                      src={proxyMusicCover(art.cover)}
                      alt={art.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <UserRound className="w-9 h-9 text-white/25" />
                  )}
                </div>
                <div className="w-full min-w-0">
                  <div className="text-[14px] font-semibold text-white/90 group-hover:text-[#D4A853] truncate">
                    {art.name}
                  </div>
                  <div className="text-[12px] text-white/45 tabular-nums">
                    {art.count} {art.count === 1 ? 'piesă' : 'piese'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* SHELF 3: NEW LOSSLESS FLAC / 24-BIT HI-RES RELEASES (Direct QNAP/FileList Streaming) */}
      {recentFlac.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[19px] font-bold tracking-tight text-white/95 inline-flex items-center gap-2">
              <LosslessGlyph className="w-4 h-4 text-[#D4A853]" />
              <span>FLAC & Hi-Res noi</span>
            </h3>
            <button
              type="button"
              onClick={() => onOpenSection('flac')}
              className="text-[13px] font-medium text-white/55 hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
              style={{ touchAction: 'manipulation' }}
            >
              <span>Catalog FLAC</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-6">
            {recentFlac.map((item) => {
              const cover = flacCovers[item.id] ? proxyMusicCover(flacCovers[item.id]) : '';
              const isBusy = streamingFlacId === item.id;
              const openFlacFolder = () => onOpenFlacTorrent(item, flacCovers[item.id]);
              return (
                <div key={item.id} className="group flex flex-col min-w-0">
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#16161C] ring-1 ring-inset ring-white/[0.09] shadow-[0_14px_30px_rgba(0,0,0,0.5)]">
                    <button
                      type="button"
                      onClick={openFlacFolder}
                      className="absolute inset-0 w-full h-full block cursor-pointer focus:outline-none"
                      style={{ touchAction: 'manipulation' }}
                      aria-label={`Deschide folderul ${item.album || item.title}`}
                    >
                      {cover ? (
                        <img
                          src={cover}
                          alt={item.album || item.title}
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#23232E] to-[#121217]">
                          <Disc3 className="w-12 h-12 text-white/20" />
                        </div>
                      )}
                    </button>
                    <span className="pointer-events-none apple-liquid-glass-clear absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                      <LosslessGlyph
                        className={`w-3 h-3 ${item.isHiRes24Bit ? 'text-[#D4A853]' : 'text-white/85'}`}
                      />
                      <span className={item.isHiRes24Bit ? 'text-[#E8C476]' : 'text-white/95'}>
                        {item.isHiRes24Bit ? '24-bit' : 'Lossless'}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleQuickStreamFlac(item);
                      }}
                      aria-label={`Redă ${item.album || item.title}`}
                      className="apple-liquid-glass-clear absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full inline-flex items-center justify-center text-white hover:bg-white hover:text-black transition-all shadow-lg cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={openFlacFolder}
                    className="mt-2.5 px-0.5 text-left min-w-0 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <div className="text-[15px] font-semibold text-white/95 group-hover:text-[#D4A853] truncate leading-snug">
                      {item.album || item.title}
                    </div>
                    <div className="text-[13px] text-white/55 truncate mt-0.5">{item.artist}</div>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SHELF 4: FROM YOUR LIBRARY (Visual Cover Grid of JEKA's Favorites) */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[19px] font-bold tracking-tight text-white/95">
            Din Mediateca ta
          </h3>
          <button
            type="button"
            onClick={() => onOpenSection('library', 'favorites')}
            className="text-[13px] font-medium text-white/55 hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
            style={{ touchAction: 'manipulation' }}
          >
            <span>Toate favoritele ({likedTracks.length})</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-6">
          {favoritesShelf.map((trk, idx) => {
            const cover = resolveCardCover(trk);
            const openFavAlbum = () => {
              if (trk.album) {
                onOpenAlbum({
                  artistName: trk.artist,
                  albumName: trk.album,
                  fallbackCover: trk.cover || trk.coverSmall,
                  fallbackYear: trk.year,
                });
              } else {
                onPlayTrack(trk, likedTracks.length > 0 ? likedTracks : referenceTracks);
              }
            };
            return (
              <div key={`${trk.id}_fav_${idx}`} className="group flex flex-col min-w-0">
                <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#16161C] ring-1 ring-inset ring-white/[0.09] shadow-[0_14px_30px_rgba(0,0,0,0.5)]">
                  <button
                    type="button"
                    onClick={openFavAlbum}
                    className="absolute inset-0 w-full h-full block cursor-pointer focus:outline-none"
                    style={{ touchAction: 'manipulation' }}
                    aria-label={trk.album ? `Deschide albumul ${trk.album}` : `Redă ${trk.title}`}
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt={trk.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#23232E] to-[#121217]">
                        <Disc3 className="w-12 h-12 text-white/20" />
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayTrack(trk, likedTracks.length > 0 ? likedTracks : referenceTracks);
                    }}
                    aria-label={`Redă ${trk.title}`}
                    className="apple-liquid-glass-clear absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full inline-flex items-center justify-center text-white hover:bg-white hover:text-black transition-all shadow-lg cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
                <div className="mt-2.5 px-0.5 min-w-0">
                  <button
                    type="button"
                    onClick={openFavAlbum}
                    className="block w-full text-left text-[15px] font-semibold text-white/95 hover:text-[#D4A853] truncate leading-snug cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    {trk.title}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenArtist(trk.artist, {
                        albumHint: trk.album,
                        trackTitleHint: trk.title,
                        genreHint: trk.genre,
                      })
                    }
                    className="block w-full text-left text-[13px] text-white/55 hover:text-white/90 truncate mt-0.5 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    {trk.artist}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
