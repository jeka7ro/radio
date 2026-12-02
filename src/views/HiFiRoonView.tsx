import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Disc3,
  Heart,
  Laptop,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Radio,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AudioZonesListPanel,
  AudioZonesModal,
  SignalPathCard,
  getSignalGradeColor,
} from '../components/hifi/AudioZonesDrawer';
import {
  type AudioZoneTrackSnapshot,
  LOCAL_AUDIO_ZONE_ID,
  type SignalPathSummary,
  buildLocalDeviceSignalPath,
  playTrackOnAudioZone,
  pollAudioZoneState,
  refreshAudioZones,
  sendAudioZoneTransport,
  setActiveAudioZoneId,
  setAudioZoneMute,
  setAudioZoneVolume,
  useAudioZones,
} from '../services/audioZonesClient';
import {
  INITIAL_SPOTIFY_TRACKS,
  type SpotifyTrackItem,
  proxyMusicCover,
} from '../components/tv/SmartTvMusicSpotifySection';
import { buildDirectFullAudioUrl } from '../services/musicStreamEngine';
import {
  type MusicEncyclopediaData,
  loadMusicEncyclopedia,
} from '../services/musicEncyclopediaService';
import { fetchStationsByCountry } from '../services/radioBrowserApi';
import type { Station } from '../types/radio';
import { formatMusicDuration } from '../components/tv/spotifyMusicPremiumViews';

interface HiFiRoonViewProps {
  onBackToFilmio: () => void;
}

const REFERENCE_HIFI_TRACKS: SpotifyTrackItem[] = [
  {
    id: 'hifi_ref_1',
    title: 'Keith Don’t Go (Live)',
    artist: 'Nils Lofgren',
    album: 'Acoustic Live',
    cover:
      'https://is1-ssl.mzstatic.com/image/thumb/Music/2b/a3/4b/mzi.khizhqet.jpg/1000x1000bb.jpg',
    durationSec: 413,
    year: 1997,
    genre: 'Acoustic Reference',
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent('Nils Lofgren Keith Dont Go Acoustic Live')}&dur=413`,
  },
  {
    id: 'hifi_ref_2',
    title: 'Giorgio by Moroder',
    artist: 'Daft Punk',
    album: 'Random Access Memories',
    cover:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/e8/43/5f/e8435ffa-b6b9-b171-40ab-4ff3959ab661/886443919266.jpg/1000x1000bb.jpg',
    durationSec: 544,
    year: 2013,
    genre: 'Electronic Reference',
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent('Daft Punk Giorgio by Moroder Official Audio')}&dur=544`,
  },
  {
    id: 'hifi_ref_3',
    title: 'Bubbles',
    artist: 'Yosi Horikawa',
    album: 'Wandering',
    cover:
      'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/ea/41/14/ea411480-9996-404b-fd5f-3474d92cbbdc/5050580994171.jpg/1000x1000bb.jpg',
    durationSec: 274,
    year: 2012,
    genre: 'Soundstage Test',
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent('Yosi Horikawa Bubbles Official Audio')}&dur=274`,
  },
  {
    id: 'hifi_ref_4',
    title: 'Money',
    artist: 'Pink Floyd',
    album: 'The Dark Side of the Moon',
    cover:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/21/69/f7/2169f7b5-ae60-4bb8-2329-49c8f1f5f24b/18UMGIM63096.rgb.jpg/1000x1000bb.jpg',
    durationSec: 382,
    year: 1973,
    genre: 'Progressive Rock',
    fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent('Pink Floyd Money Official Audio')}&dur=382`,
  },
  ...INITIAL_SPOTIFY_TRACKS.slice(0, 6),
];

const CURATED_QUERIES = [
  { label: 'Referință Hi-Fi', query: 'Audiophile Jazz Acoustic Reference' },
  { label: 'Daft Punk · Electronic', query: 'Daft Punk Random Access Memories' },
  { label: 'Jazz & Vocal', query: 'Diana Krall Norah Jones' },
  { label: 'Classic Rock', query: 'Pink Floyd Dire Straits Fleetwood Mac' },
  { label: 'România Top', query: "Carla's Dreams Alternosfera Subcarpati" },
  { label: 'Deep House', query: 'Rufus Du Sol Ben Bohmer Lane 8' },
];

function generateDeterministicWaveform(seedStr: string, bars = 64): number[] {
  let hash = 2166136261;
  const text = seedStr || 'filmio-hifi';
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const raw = (hash >>> 0) / 4294967295;
    // Gentle musical envelope: quieter intro/outro, fuller body
    const env = Math.sin(((i + 1) / (bars + 1)) * Math.PI);
    const val = Math.max(0.16, Math.min(1, 0.24 + raw * 0.62 * (0.55 + env * 0.55)));
    out.push(Number(val.toFixed(3)));
  }
  return out;
}

function trackToZoneSnapshot(track: SpotifyTrackItem): AudioZoneTrackSnapshot {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist || 'Filmio',
    album: track.album || 'Filmio Hi-Fi',
    cover: track.cover || track.coverSmall,
    durationSec: track.durationSec || 200,
    videoId: track.videoId,
    fullAudioUrl: track.fullAudioUrl,
    isRadio: false,
  };
}

export const HiFiRoonView: React.FC<HiFiRoonViewProps> = ({ onBackToFilmio }) => {
  const { zones, activeZoneId, coreAvailable, lanIp } = useAudioZones(true);
  const activeHardwareZone = useMemo(
    () =>
      activeZoneId !== LOCAL_AUDIO_ZONE_ID
        ? zones.find((z) => z.id === activeZoneId && z.online) || null
        : null,
    [zones, activeZoneId]
  );

  const [tab, setTab] = useState<'console' | 'discover' | 'radio'>('console');
  const [rightPanelTab, setRightPanelTab] = useState<'zones' | 'queue' | 'story'>('zones');
  const [isZonesModalOpen, setIsZonesModalOpen] = useState(false);

  const [queue, setQueue] = useState<SpotifyTrackItem[]>(REFERENCE_HIFI_TRACKS);
  const [currentTrack, setCurrentTrack] = useState<SpotifyTrackItem>(REFERENCE_HIFI_TRACKS[0]);
  const [activeRadioStation, setActiveRadioStation] = useState<Station | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isStartingPlay, setIsStartingPlay] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [durationSec, setDurationSec] = useState(REFERENCE_HIFI_TRACKS[0].durationSec || 200);
  const [localVolume, setLocalVolume] = useState(80);
  const [localMuted, setLocalMuted] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [isRepeat, setIsRepeat] = useState(false);
  const [activeSignalPath, setActiveSignalPath] = useState<SignalPathSummary>(() =>
    buildLocalDeviceSignalPath({ title: REFERENCE_HIFI_TRACKS[0].title })
  );

  // Discover & Search state
  const [searchInput, setSearchInput] = useState('');
  const [searchTracks, setSearchTracks] = useState<SpotifyTrackItem[]>(REFERENCE_HIFI_TRACKS);
  const [isSearching, setIsSearching] = useState(false);

  // Live Radio state
  const [radioStations, setRadioStations] = useState<Station[]>([]);
  const [isLoadingRadio, setIsLoadingRadio] = useState(false);

  // Roon Magazine Encyclopedia state
  const [encyclopedia, setEncyclopedia] = useState<MusicEncyclopediaData | null>(null);
  const [isLoadingEncyclopedia, setIsLoadingEncyclopedia] = useState(false);
  const [coverBroken, setCoverBroken] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playSeqRef = useRef(0);
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const activeRadioRef = useRef(activeRadioStation);
  activeRadioRef.current = activeRadioStation;
  const elapsedRef = useRef(elapsedSec);
  elapsedRef.current = elapsedSec;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    document.title = currentTrack
      ? `${isPlaying ? '▶ ' : ''}${currentTrack.title} — Filmio Hi-Fi`
      : 'Filmio Hi-Fi';
  }, [currentTrack, isPlaying]);

  // Load Encyclopedia data whenever current track changes
  useEffect(() => {
    if (!currentTrack || activeRadioStation) {
      setEncyclopedia(null);
      return;
    }
    let cancelled = false;
    setIsLoadingEncyclopedia(true);
    void loadMusicEncyclopedia({
      artist: currentTrack.artist,
      title: currentTrack.title,
      album: currentTrack.album,
      genre: currentTrack.genre,
      year: currentTrack.year,
      lang: 'ro',
    })
      .then((data) => {
        if (!cancelled) setEncyclopedia(data);
      })
      .catch(() => {
        if (!cancelled) setEncyclopedia(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingEncyclopedia(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack, activeRadioStation]);

  // Lazy-load Romanian radio stations when Radio tab opens
  useEffect(() => {
    if (tab !== 'radio' || radioStations.length > 0 || isLoadingRadio) return;
    let cancelled = false;
    setIsLoadingRadio(true);
    void fetchStationsByCountry('RO', false)
      .then((list: Station[]) => {
        if (!cancelled) setRadioStations(list.slice(0, 42));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingRadio(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, radioStations.length, isLoadingRadio]);

  // Sync hardware zone position/state cleanly while hardware zone is selected
  useEffect(() => {
    if (!activeHardwareZone) return;
    let cancelled = false;
    const syncOnce = async () => {
      const live = await pollAudioZoneState(activeHardwareZone.id);
      if (cancelled || !live) return;
      if (live.transportState === 'PLAYING') {
        setIsPlaying(true);
      } else if (live.transportState === 'PAUSED' || live.transportState === 'STOPPED') {
        setIsPlaying(false);
      }
      if (typeof live.elapsedSec === 'number' && live.elapsedSec >= 0) {
        setElapsedSec(live.elapsedSec);
      }
      if (typeof live.durationSec === 'number' && live.durationSec > 0) {
        setDurationSec(live.durationSec);
      }
      if (live.signalPath) {
        setActiveSignalPath(live.signalPath);
      }
    };
    void syncOnce();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncOnce();
      }
    }, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeHardwareZone?.id]);

  // Smooth 1-second local clock tick between hardware zone polls
  useEffect(() => {
    if (!activeHardwareZone || !isPlaying || activeRadioStation) return;
    const tick = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        return durationSec > 0 ? Math.min(durationSec, next) : next;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [activeHardwareZone, isPlaying, activeRadioStation, durationSec]);

  const stopLocalAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
  }, []);

  const playTrack = useCallback(
    async (
      track: SpotifyTrackItem,
      nextQueue?: SpotifyTrackItem[],
      options?: { startSec?: number; overrideZoneId?: string }
    ) => {
      const seq = ++playSeqRef.current;
      const targetZoneId = options?.overrideZoneId ?? activeZoneId;
      const hwZone =
        targetZoneId !== LOCAL_AUDIO_ZONE_ID
          ? zones.find((z) => z.id === targetZoneId && z.online) || null
          : null;

      setPlayError(null);
      setActiveRadioStation(null);
      setCurrentTrack(track);
      if (nextQueue && nextQueue.length > 0) setQueue(nextQueue);
      const startAt = Math.max(0, Math.floor(options?.startSec || 0));
      setElapsedSec(startAt);
      setDurationSec(track.durationSec || 200);

      if (hwZone) {
        stopLocalAudio();
        setIsStartingPlay(true);
        try {
          const result = await playTrackOnAudioZone(
            hwZone.id,
            trackToZoneSnapshot(track),
            startAt
          );
          if (playSeqRef.current !== seq) return;
          setIsPlaying(true);
          setActiveSignalPath(result.signalPath);
          if (result.durationSec > 0) setDurationSec(result.durationSec);
        } catch (err) {
          if (playSeqRef.current !== seq) return;
          setIsPlaying(false);
          setPlayError(
            err instanceof Error
              ? err.message
              : 'Nu am putut porni redarea pe zona selectată.'
          );
        } finally {
          if (playSeqRef.current === seq) setIsStartingPlay(false);
        }
        return;
      }

      // Local browser playback via QNAP/Filmio M4A audio engine
      const el = audioRef.current;
      if (!el) return;
      setIsStartingPlay(true);
      setActiveSignalPath(buildLocalDeviceSignalPath({ title: track.title }));
      try {
        el.src = buildDirectFullAudioUrl(track, 0);
        el.volume = localMuted ? 0 : localVolume / 100;
        if (startAt > 1) {
          const seekOnce = () => {
            try {
              el.currentTime = startAt;
            } catch {
              // ignore
            }
          };
          el.addEventListener('loadedmetadata', seekOnce, { once: true });
        }
        await el.play();
        if (playSeqRef.current === seq) setIsPlaying(true);
      } catch (err) {
        if (playSeqRef.current === seq) {
          setIsPlaying(false);
          setPlayError(
            err instanceof Error ? err.message : 'Redarea locală a fost blocată de browser.'
          );
        }
      } finally {
        if (playSeqRef.current === seq) setIsStartingPlay(false);
      }
    },
    [activeZoneId, zones, stopLocalAudio, localMuted, localVolume]
  );

  const playRadioStation = useCallback(
    async (station: Station, overrideZoneId?: string) => {
      const seq = ++playSeqRef.current;
      const targetZoneId = overrideZoneId ?? activeZoneId;
      const hwZone =
        targetZoneId !== LOCAL_AUDIO_ZONE_ID
          ? zones.find((z) => z.id === targetZoneId && z.online) || null
          : null;

      setPlayError(null);
      setActiveRadioStation(station);
      setElapsedSec(0);
      setDurationSec(0);

      const streamUrl = station.url_resolved || station.url;
      if (hwZone) {
        stopLocalAudio();
        setIsStartingPlay(true);
        try {
          const res = await playTrackOnAudioZone(hwZone.id, {
            id: `radio_${station.stationuuid}`,
            title: station.name,
            artist: station.country || 'Radio Live',
            album: station.tags || 'Radio Live',
            cover: station.favicon || undefined,
            durationSec: 0,
            isRadio: true,
            streamUrl,
            codec: station.codec || 'MP3',
            bitrateKbps: station.bitrate || 128,
            sourceLabel: 'Radio Live',
          });
          if (playSeqRef.current !== seq) return;
          setIsPlaying(true);
          setActiveSignalPath(res.signalPath);
        } catch (err) {
          if (playSeqRef.current !== seq) return;
          setIsPlaying(false);
          setPlayError(
            err instanceof Error ? err.message : 'Eroare la redarea postului radio.'
          );
        } finally {
          if (playSeqRef.current === seq) setIsStartingPlay(false);
        }
        return;
      }

      const el = audioRef.current;
      if (!el) return;
      setIsStartingPlay(true);
      setActiveSignalPath(
        buildLocalDeviceSignalPath({
          title: station.name,
          isRadio: true,
          codec: station.codec || 'MP3',
          bitrateKbps: station.bitrate,
        })
      );
      try {
        el.src = streamUrl;
        el.volume = localMuted ? 0 : localVolume / 100;
        await el.play();
        if (playSeqRef.current === seq) setIsPlaying(true);
      } catch (err) {
        if (playSeqRef.current === seq) {
          setIsPlaying(false);
          setPlayError(
            err instanceof Error ? err.message : 'Nu am putut porni postul radio.'
          );
        }
      } finally {
        if (playSeqRef.current === seq) setIsStartingPlay(false);
      }
    },
    [activeZoneId, zones, stopLocalAudio, localMuted, localVolume]
  );

  // Seamless Roon-style Zone Transfer!
  const handleSelectZone = useCallback(
    async (nextZoneId: string) => {
      const prevZoneId = activeZoneId;
      setActiveAudioZoneId(nextZoneId);
      if (prevZoneId === nextZoneId) return;

      // Stop previous output cleanly
      if (prevZoneId === LOCAL_AUDIO_ZONE_ID) {
        stopLocalAudio();
      } else {
        void sendAudioZoneTransport(prevZoneId, 'pause').catch(() => {});
      }

      // If music or radio was actively playing, transfer seamlessly to the new zone!
      if (isPlayingRef.current) {
        if (activeRadioRef.current) {
          void playRadioStation(activeRadioRef.current, nextZoneId);
        } else if (currentTrackRef.current) {
          void playTrack(currentTrackRef.current, undefined, {
            startSec: Math.floor(elapsedRef.current || 0),
            overrideZoneId: nextZoneId,
          });
        }
      }
    },
    [activeZoneId, stopLocalAudio, playRadioStation, playTrack]
  );

  const handleTogglePlayPause = useCallback(async () => {
    setPlayError(null);
    if (activeHardwareZone) {
      try {
        if (isPlaying) {
          await sendAudioZoneTransport(activeHardwareZone.id, 'pause');
          setIsPlaying(false);
        } else if (activeHardwareZone.currentTrack) {
          await sendAudioZoneTransport(activeHardwareZone.id, 'play');
          setIsPlaying(true);
        } else if (activeRadioStation) {
          await playRadioStation(activeRadioStation, activeHardwareZone.id);
        } else {
          await playTrack(currentTrack, undefined, { startSec: elapsedSec });
        }
      } catch (err) {
        setPlayError(err instanceof Error ? err.message : 'Eroare control zonă.');
      }
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    if (!el.getAttribute('src')) {
      if (activeRadioStation) {
        await playRadioStation(activeRadioStation, LOCAL_AUDIO_ZONE_ID);
      } else {
        await playTrack(currentTrack, undefined, { startSec: elapsedSec });
      }
      return;
    }
    if (el.paused) {
      await el.play().catch(() => {});
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [
    activeHardwareZone,
    isPlaying,
    activeRadioStation,
    playRadioStation,
    playTrack,
    currentTrack,
    elapsedSec,
  ]);

  const handleNextTrack = useCallback(() => {
    if (queue.length === 0) return;
    if (isShuffle && queue.length > 1) {
      const rest = queue.filter((t) => t.id !== currentTrack.id);
      const pick = rest[Math.floor(Math.random() * rest.length)] || queue[0];
      void playTrack(pick);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const next = queue[(idx + 1) % queue.length] || queue[0];
    void playTrack(next);
  }, [queue, isShuffle, currentTrack.id, playTrack]);

  const handlePrevTrack = useCallback(() => {
    if (queue.length === 0) return;
    if (elapsedSec > 5 && !activeRadioStation) {
      if (activeHardwareZone) {
        void sendAudioZoneTransport(activeHardwareZone.id, 'seek', 0);
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setElapsedSec(0);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const prev = queue[idx <= 0 ? queue.length - 1 : idx - 1] || queue[0];
    void playTrack(prev);
  }, [queue, elapsedSec, activeRadioStation, activeHardwareZone, currentTrack.id, playTrack]);

  const handleSeek = useCallback(
    (targetSec: number) => {
      if (activeRadioStation || durationSec <= 0) return;
      const clamped = Math.max(0, Math.min(durationSec, Math.floor(targetSec)));
      setElapsedSec(clamped);
      if (activeHardwareZone) {
        void sendAudioZoneTransport(activeHardwareZone.id, 'seek', clamped).catch(() => {});
      } else if (audioRef.current && audioRef.current.getAttribute('src')) {
        audioRef.current.currentTime = clamped;
      }
    },
    [activeRadioStation, durationSec, activeHardwareZone]
  );

  const handleSearchMusic = useCallback(async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/youtube/music-catalog?q=${encodeURIComponent(q)}&country=RO&limit=30`
      );
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; tracks?: SpotifyTrackItem[] };
        if (data.ok && Array.isArray(data.tracks) && data.tracks.length > 0) {
          setSearchTracks(data.tracks);
          setIsSearching(false);
          return;
        }
      }
    } catch {
      // fallback to iTunes search below
    }
    try {
      const itRes = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=RO&media=music&entity=song&limit=25`
      );
      if (itRes.ok) {
        const d = (await itRes.json()) as { results?: Array<Record<string, unknown>> };
        const mapped: SpotifyTrackItem[] = (d.results || [])
          .filter((r) => r.trackName && r.artistName)
          .map((item, idx) => {
            const art = String(item.artworkUrl100 || '');
            const cover = art ? art.replace(/\d+x\d+bb/, '1000x1000bb') : '';
            const durSec = Math.max(
              45,
              Math.round((Number(item.trackTimeMillis) || 200000) / 1000)
            );
            const audioQuery = `${item.artistName} - ${item.trackName} Official Audio`;
            return {
              id: `hifi_it_${item.trackId || idx}`,
              title: String(item.trackName),
              artist: String(item.artistName),
              album: String(item.collectionName || item.trackName),
              cover,
              coverSmall: art,
              durationSec: durSec,
              year: item.releaseDate ? Number(String(item.releaseDate).slice(0, 4)) || 2024 : 2024,
              genre: String(item.primaryGenreName || 'Music'),
              fullAudioUrl: `/api/youtube/audio?q=${encodeURIComponent(audioQuery)}&dur=${durSec}`,
            };
          });
        if (mapped.length > 0) setSearchTracks(mapped);
      }
    } finally {
      setIsSearching(false);
    }
  }, []);

  const waveformBars = useMemo(
    () =>
      generateDeterministicWaveform(
        activeRadioStation
          ? activeRadioStation.stationuuid
          : `${currentTrack.id}_${currentTrack.title}`,
        64
      ),
    [activeRadioStation, currentTrack.id, currentTrack.title]
  );

  const progressRatio =
    !activeRadioStation && durationSec > 0
      ? Math.max(0, Math.min(1, elapsedSec / durationSec))
      : 0;

  const displayTitle = activeRadioStation ? activeRadioStation.name : currentTrack.title;
  const displaySubtitle = activeRadioStation
    ? `${activeRadioStation.country || 'Radio Live'}${activeRadioStation.bitrate ? ` · ${activeRadioStation.bitrate} kbps` : ''}`
    : `${currentTrack.artist} — ${currentTrack.album}${currentTrack.year ? ` (${currentTrack.year})` : ''}`;
  const displayCover = activeRadioStation
    ? activeRadioStation.favicon || ''
    : proxyMusicCover(currentTrack.cover || currentTrack.coverSmall || '');

  useEffect(() => {
    setCoverBroken(false);
  }, [displayCover]);

  const signalDotColor = getSignalGradeColor(activeSignalPath.grade);
  const effectiveVolume = activeHardwareZone ? activeHardwareZone.volume : localVolume;
  const effectiveMuted = activeHardwareZone ? activeHardwareZone.muted : localMuted;

  return (
    <div className="min-h-[100dvh] w-full bg-[#090B0E] text-[#ECEEF2] flex flex-col selection:bg-[#D4A853]/30">
      {/* Hidden local HTML5 audio element */}
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={(e) => {
          if (activeHardwareZone) return;
          const ct = e.currentTarget.currentTime || 0;
          const dur = e.currentTarget.duration || 0;
          setElapsedSec(ct);
          if (Number.isFinite(dur) && dur > 5) setDurationSec(dur);
        }}
        onEnded={() => {
          if (activeHardwareZone) return;
          if (isRepeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            void audioRef.current.play().catch(() => {});
            return;
          }
          handleNextTrack();
        }}
      />

      {/* TOP INSTRUMENT BAR */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090B0E]/92 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-0 sm:h-16 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToFilmio}
              className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-xl hover:bg-white/[0.08] text-[#8B95A5] hover:text-[#ECEEF2] inline-flex items-center gap-1.5 text-sm font-medium transition-colors cursor-pointer shrink-0"
              style={{ touchAction: 'manipulation' }}
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Filmio</span>
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full border border-[#D4A853]/50 bg-[#D4A853]/10 flex items-center justify-center shrink-0">
                <Disc3 className="w-4 h-4 text-[#D4A853]" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[#ECEEF2] truncate">
                  Filmio Hi-Fi
                </h1>
                <div className="text-[11px] text-[#8B95A5] truncate hidden sm:block">
                  {coreAvailable
                    ? `QNAP Core${lanIp ? ` · ${lanIp}` : ''}`
                    : 'Mod local'}
                </div>
              </div>
            </div>
          </div>

          {/* Active Zone & Signal Path Pill */}
          <button
            type="button"
            onClick={() => {
              void refreshAudioZones(false);
              setIsZonesModalOpen(true);
            }}
            className="sm:order-3 min-h-[44px] px-3 rounded-xl bg-[#11151B] hover:bg-[#19202A] border border-white/12 inline-flex items-center gap-2.5 max-w-[210px] cursor-pointer transition-colors shrink-0"
            style={{ touchAction: 'manipulation' }}
            title="Schimbă zona audio și vezi Signal Path"
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor: signalDotColor,
                boxShadow: `0 0 10px ${signalDotColor}`,
              }}
            />
            {activeHardwareZone ? (
              <Speaker className="w-4 h-4 text-[#D4A853] shrink-0" />
            ) : (
              <Laptop className="w-4 h-4 text-[#8B95A5] shrink-0" />
            )}
            <span className="text-xs sm:text-sm font-medium text-[#ECEEF2] truncate">
              {activeHardwareZone ? activeHardwareZone.name : 'Zone'}
            </span>
          </button>

          {/* Navigation Switcher (full-width second row on phone, centered on tablet/desktop) */}
          <nav className="w-full sm:w-auto sm:order-2 flex items-center gap-1 bg-[#11151B] border border-white/[0.08] rounded-xl p-1">
            {(
              [
                { id: 'console', label: 'Consolă', icon: Disc3 },
                { id: 'discover', label: 'Descoperă', icon: Compass },
                { id: 'radio', label: 'Radio', icon: Radio },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex-1 sm:flex-initial min-h-[38px] px-2.5 sm:px-3.5 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#19202A] text-[#ECEEF2] border border-white/10'
                      : 'text-[#8B95A5] hover:text-[#ECEEF2]'
                  }`}
                  style={{ touchAction: 'manipulation' }}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* MAIN STAGE */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-8">
        {tab === 'console' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* LEFT: THE ACOUSTIC DECK */}
            <section className="lg:col-span-7 space-y-6">
              <div className="relative rounded-3xl border border-white/[0.08] bg-[#11151B] p-5 sm:p-8 overflow-hidden">
                {/* Subtle artwork-derived halo */}
                {displayCover && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full opacity-20 blur-3xl bg-cover bg-center"
                    style={{ backgroundImage: `url(${displayCover})` }}
                  />
                )}

                <div className="relative flex flex-col sm:flex-row gap-6 items-center sm:items-end">
                  {/* 1:1 Reference Cover */}
                  <div className="w-56 h-56 sm:w-64 sm:h-64 rounded-2xl overflow-hidden bg-[#19202A] border border-white/10 shadow-2xl shrink-0 flex items-center justify-center">
                    {displayCover && !coverBroken ? (
                      <img
                        src={displayCover}
                        alt={displayTitle}
                        onError={() => setCoverBroken(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3 className="w-16 h-16 text-[#D4A853]/50" />
                    )}
                  </div>

                  {/* Track Title & Signal Path Status */}
                  <div className="min-w-0 flex-1 text-center sm:text-left space-y-3 w-full">
                    <button
                      type="button"
                      onClick={() => setIsZonesModalOpen(true)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#090B0E]/80 border border-white/10 text-xs font-medium text-[#ECEEF2] hover:border-[#D4A853]/50 transition-colors cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{
                          backgroundColor: signalDotColor,
                          boxShadow: `0 0 8px ${signalDotColor}`,
                        }}
                      />
                      <span>{activeSignalPath.headline}</span>
                      <span className="text-[#8B95A5] tabular-nums">
                        {activeSignalPath.formatBadge}
                      </span>
                    </button>

                    <div>
                      <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#ECEEF2] leading-tight line-clamp-2">
                        {displayTitle}
                      </h2>
                      <p className="text-sm sm:text-base text-[#8B95A5] mt-1.5 line-clamp-2">
                        {displaySubtitle}
                      </p>
                    </div>

                    <div className="text-xs text-[#8B95A5]">
                      Ieșire:{' '}
                      <span className="text-[#D4A853] font-medium">
                        {activeHardwareZone
                          ? `${activeHardwareZone.name} (${activeHardwareZone.subtitle})`
                          : 'Acest dispozitiv'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* INTERACTIVE ACOUSTIC WAVEFORM SCRUBBER */}
                <div className="relative mt-7 space-y-2">
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Poziție redare audio"
                    aria-valuemin={0}
                    aria-valuemax={Math.max(1, Math.floor(durationSec))}
                    aria-valuenow={Math.floor(elapsedSec)}
                    onClick={(e) => {
                      if (activeRadioStation || durationSec <= 0) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(
                        0,
                        Math.min(1, (e.clientX - rect.left) / rect.width)
                      );
                      handleSeek(ratio * durationSec);
                    }}
                    className={`h-14 w-full flex items-end gap-[3px] px-1 select-none ${
                      activeRadioStation ? 'opacity-70' : 'cursor-pointer'
                    }`}
                  >
                    {waveformBars.map((height, idx) => {
                      const barRatio = idx / waveformBars.length;
                      const isPlayed = activeRadioStation
                        ? isPlaying && idx % 2 === 0
                        : barRatio <= progressRatio;
                      return (
                        <div
                          key={idx}
                          className="flex-1 rounded-full transition-colors duration-150"
                          style={{
                            height: `${Math.round(height * 100)}%`,
                            backgroundColor: isPlayed
                              ? '#D4A853'
                              : 'rgba(236, 238, 242, 0.16)',
                          }}
                        />
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-xs font-medium text-[#8B95A5] tabular-nums">
                    <span>
                      {activeRadioStation ? 'LIVE' : formatMusicDuration(elapsedSec)}
                    </span>
                    <span>
                      {activeRadioStation ? 'Stream continuu' : formatMusicDuration(durationSec)}
                    </span>
                  </div>
                </div>

                {playError && (
                  <div className="mt-4 text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3.5 py-2.5">
                    {playError}
                  </div>
                )}

                {/* TACTILE TRANSPORT & MASTER VOLUME */}
                <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setIsShuffle((v) => !v)}
                      aria-label="Shuffle"
                      className={`w-11 h-11 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                        isShuffle
                          ? 'text-[#D4A853] bg-[#D4A853]/15'
                          : 'text-[#8B95A5] hover:text-white hover:bg-white/[0.06]'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      <Shuffle className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handlePrevTrack}
                      aria-label="Piesa anterioară"
                      className="w-11 h-11 rounded-full text-[#ECEEF2] hover:bg-white/[0.08] inline-flex items-center justify-center cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      <SkipBack className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleTogglePlayPause()}
                      disabled={isStartingPlay}
                      aria-label={isPlaying ? 'Pauză' : 'Redă'}
                      className="w-14 h-14 rounded-full bg-[#ECEEF2] hover:bg-[#D4A853] text-[#090B0E] inline-flex items-center justify-center shadow-lg transition-colors cursor-pointer"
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
                      onClick={handleNextTrack}
                      aria-label="Piesa următoare"
                      className="w-11 h-11 rounded-full text-[#ECEEF2] hover:bg-white/[0.08] inline-flex items-center justify-center cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      <SkipForward className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsRepeat((v) => !v)}
                      aria-label="Repeat"
                      className={`w-11 h-11 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                        isRepeat
                          ? 'text-[#D4A853] bg-[#D4A853]/15'
                          : 'text-[#8B95A5] hover:text-white hover:bg-white/[0.06]'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      <Repeat className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Active Output Volume */}
                  <div className="flex items-center gap-2.5 w-full sm:w-52">
                    <button
                      type="button"
                      aria-label={effectiveMuted ? 'Unmute' : 'Mute'}
                      onClick={() => {
                        if (activeHardwareZone) {
                          void setAudioZoneMute(activeHardwareZone.id, !effectiveMuted, {
                            group: activeHardwareZone.groupMemberIds.length > 1,
                          });
                        } else {
                          const next = !localMuted;
                          setLocalMuted(next);
                          if (audioRef.current) {
                            audioRef.current.volume = next ? 0 : localVolume / 100;
                          }
                        }
                      }}
                      className="w-10 h-10 rounded-xl hover:bg-white/[0.08] inline-flex items-center justify-center text-[#8B95A5] hover:text-white shrink-0 cursor-pointer"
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
                      aria-label="Volum ieșire activă"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (activeHardwareZone) {
                          void setAudioZoneVolume(activeHardwareZone.id, val, {
                            group: activeHardwareZone.groupMemberIds.length > 1,
                          });
                        } else {
                          setLocalVolume(val);
                          setLocalMuted(val === 0);
                          if (audioRef.current) audioRef.current.volume = val / 100;
                        }
                      }}
                      className="flex-1 min-w-0 h-1.5 accent-[#D4A853] cursor-pointer"
                    />

                    <span className="w-9 text-right text-xs font-medium text-[#ECEEF2] tabular-nums shrink-0">
                      {effectiveMuted ? 0 : effectiveVolume}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact Signal Path Strip on Desktop */}
              <SignalPathCard signalPath={activeSignalPath} compact />
            </section>

            {/* RIGHT: LIVE ZONES RACK / QUEUE / ROON MAGAZINE STORY */}
            <aside className="lg:col-span-5 space-y-4">
              <div className="flex items-center gap-1 bg-[#11151B] border border-white/[0.08] rounded-xl p-1">
                {(
                  [
                    { id: 'zones', label: 'Zone & Camere', icon: Speaker },
                    { id: 'queue', label: `Coadă (${queue.length})`, icon: ListMusic },
                    { id: 'story', label: 'Enciclopedie', icon: BookOpen },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = rightPanelTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setRightPanelTab(item.id)}
                      className={`flex-1 min-h-[40px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#19202A] text-[#ECEEF2] border border-white/10'
                          : 'text-[#8B95A5] hover:text-[#ECEEF2]'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {rightPanelTab === 'zones' && (
                <div className="rounded-3xl border border-white/[0.08] bg-[#11151B]/70 p-4">
                  <AudioZonesListPanel
                    onSelectZone={(id) => void handleSelectZone(id)}
                    currentTrackTitle={displayTitle}
                    currentSignalPath={activeSignalPath}
                    showSignalPath={false}
                    compact
                  />
                </div>
              )}

              {rightPanelTab === 'queue' && (
                <div className="rounded-3xl border border-white/[0.08] bg-[#11151B] p-3 space-y-1 max-h-[560px] overflow-y-auto">
                  {queue.map((trk, idx) => {
                    const isCur = !activeRadioStation && currentTrack.id === trk.id;
                    return (
                      <button
                        key={`${trk.id}_${idx}`}
                        type="button"
                        onClick={() => void playTrack(trk)}
                        className={`w-full min-h-[56px] px-2.5 py-2 rounded-2xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          isCur
                            ? 'bg-[#19202A] border border-[#D4A853]/40'
                            : 'hover:bg-white/[0.05] border border-transparent'
                        }`}
                        style={{ touchAction: 'manipulation' }}
                      >
                        <img
                          src={proxyMusicCover(trk.coverSmall || trk.cover || '')}
                          alt={trk.title}
                          className="w-10 h-10 rounded-lg object-cover bg-[#19202A] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-sm font-medium truncate ${
                              isCur ? 'text-[#D4A853]' : 'text-[#ECEEF2]'
                            }`}
                          >
                            {trk.title}
                          </div>
                          <div className="text-xs text-[#8B95A5] truncate">
                            {trk.artist} · {trk.album}
                          </div>
                        </div>
                        <span className="text-xs text-[#8B95A5] tabular-nums shrink-0">
                          {formatMusicDuration(trk.durationSec || 200)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {rightPanelTab === 'story' && (
                <div className="rounded-3xl border border-white/[0.08] bg-[#11151B] p-5 space-y-4">
                  {isLoadingEncyclopedia ? (
                    <div className="flex items-center gap-2 text-sm text-[#8B95A5] py-8 justify-center">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Se încarcă notele muzicale...
                    </div>
                  ) : encyclopedia ? (
                    <>
                      <div>
                        <h3 className="text-lg font-semibold text-[#ECEEF2]">
                          {encyclopedia.artistName}
                        </h3>
                        {(encyclopedia.artistOrigin || encyclopedia.artistActiveYears) && (
                          <p className="text-xs text-[#8B95A5] mt-0.5">
                            {[encyclopedia.artistOrigin, encyclopedia.artistActiveYears]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      {encyclopedia.artistStyles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {encyclopedia.artistStyles.slice(0, 6).map((st) => (
                            <span
                              key={st}
                              className="text-xs px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[#ECEEF2]"
                            >
                              {st}
                            </span>
                          ))}
                        </div>
                      )}
                      {encyclopedia.artistBio && (
                        <p className="text-sm text-[#ECEEF2]/85 leading-relaxed max-w-[65ch]">
                          {encyclopedia.artistBio}
                        </p>
                      )}
                      {encyclopedia.albumStory && (
                        <div className="pt-3 border-t border-white/10 space-y-1">
                          <div className="text-xs font-semibold text-[#D4A853]">
                            Despre album
                          </div>
                          <p className="text-sm text-[#8B95A5] leading-relaxed">
                            {encyclopedia.albumStory}
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-sm text-[#8B95A5] py-6">
                      Selectează o piesă pentru a citi biografia artistului, genurile și
                      contextul albumului.
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
        )}

        {/* DISCOVER & LIVE SEARCH */}
        {tab === 'discover' && (
          <section className="space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSearchMusic(searchInput);
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#8B95A5] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Caută artist, album sau piesă (ex. Pink Floyd, Nils Lofgren, Sade)..."
                  className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-[#11151B] border border-white/12 text-base text-[#ECEEF2] placeholder:text-[#8B95A5]/70 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="min-h-[48px] px-6 rounded-2xl bg-[#D4A853] text-[#090B0E] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
                style={{ touchAction: 'manipulation' }}
              >
                {isSearching && <Loader2 className="w-4 h-4 animate-spin" />}
                Caută
              </button>
            </form>

            {/* Quick Curated Listening Shelves */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {CURATED_QUERIES.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setSearchInput(preset.query);
                    void handleSearchMusic(preset.query);
                  }}
                  className="min-h-[40px] px-3.5 rounded-full bg-[#11151B] hover:bg-[#19202A] border border-white/10 text-xs sm:text-sm font-medium text-[#ECEEF2] whitespace-nowrap cursor-pointer shrink-0"
                  style={{ touchAction: 'manipulation' }}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Track Table */}
            <div className="rounded-3xl border border-white/[0.08] bg-[#11151B] divide-y divide-white/[0.06] overflow-hidden">
              {searchTracks.map((trk, idx) => {
                const isCur = !activeRadioStation && currentTrack.id === trk.id;
                return (
                  <button
                    key={`${trk.id}_${idx}`}
                    type="button"
                    onClick={() => {
                      void playTrack(trk, searchTracks);
                      setTab('console');
                    }}
                    className={`w-full min-h-[64px] px-4 py-3 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                      isCur ? 'bg-[#19202A]' : 'hover:bg-white/[0.04]'
                    }`}
                    style={{ touchAction: 'manipulation' }}
                  >
                    <img
                      src={proxyMusicCover(trk.coverSmall || trk.cover || '')}
                      alt={trk.title}
                      className="w-11 h-11 rounded-xl object-cover bg-[#19202A] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-medium truncate ${
                          isCur ? 'text-[#D4A853]' : 'text-[#ECEEF2]'
                        }`}
                      >
                        {trk.title}
                      </div>
                      <div className="text-xs text-[#8B95A5] truncate mt-0.5">
                        {trk.artist} · {trk.album}
                      </div>
                    </div>
                    <span className="text-xs text-[#8B95A5] tabular-nums shrink-0">
                      {formatMusicDuration(trk.durationSec || 200)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* LIVE RADIO TO SONOS & DEVIALET */}
        {tab === 'radio' && (
          <section className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#ECEEF2]">
                  Radio Live pe {activeHardwareZone ? activeHardwareZone.name : 'Acest dispozitiv'}
                </h2>
                <p className="text-xs text-[#8B95A5] mt-0.5">
                  Redare directă prin QNAP Core către Sonos / Devialet
                </p>
              </div>
              <Heart className="w-4 h-4 text-[#D4A853] shrink-0 opacity-60" />
            </div>

            {isLoadingRadio ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#8B95A5]">
                <Loader2 className="w-5 h-5 animate-spin" />
                Se încarcă posturile radio...
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {radioStations.map((st) => {
                  const isActive = activeRadioStation?.stationuuid === st.stationuuid;
                  return (
                    <button
                      key={st.stationuuid}
                      type="button"
                      onClick={() => {
                        void playRadioStation(st);
                        setTab('console');
                      }}
                      className={`min-h-[72px] p-3.5 rounded-2xl border text-left flex items-center gap-3.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#19202A] border-[#D4A853]/70'
                          : 'bg-[#11151B] border-white/[0.08] hover:border-white/20'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      <div className="w-11 h-11 rounded-xl bg-[#090B0E] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                        {st.favicon ? (
                          <img
                            src={st.favicon}
                            alt={st.name}
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <Radio className="w-5 h-5 text-[#D4A853]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-[#ECEEF2] truncate">
                          {st.name}
                        </div>
                        <div className="text-xs text-[#8B95A5] truncate mt-0.5 tabular-nums">
                          {st.codec || 'MP3'}
                          {st.bitrate ? ` · ${st.bitrate} kbps` : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <AudioZonesModal
        isOpen={isZonesModalOpen}
        onClose={() => setIsZonesModalOpen(false)}
        onSelectZone={(id) => {
          void handleSelectZone(id);
        }}
        currentTrackTitle={displayTitle}
        currentSignalPath={activeSignalPath}
      />
    </div>
  );
};
