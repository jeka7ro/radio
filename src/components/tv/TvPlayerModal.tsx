import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  X,
  Heart,
  SkipBack,
  SkipForward,
  RotateCcw,
  Maximize,
  PictureInPicture2,
  AlertCircle,
  Tv,
  Clock,
  Calendar,
  Languages,
  Subtitles,
  Upload,
  ListFilter,
  History,
  Play,
  Globe,
  VolumeX,
  Airplay,
  Expand,
} from 'lucide-react';
import { EpgProgramme, TvChannel } from '../../types/radio';
import { useRadioStore } from '../../store/useRadioStore';
import { StationAvatar } from '../common/StationAvatar';
import { FilmioStartupLoader } from '../common/FilmioStartupLoader';
import {
  TvOsdChannelList,
  setActiveTvPlaylistContext,
} from './TvOsdChannelList';
import { OnlineSubtitleFinderModal } from './OnlineSubtitleFinderModal';
import { useTranslation } from '../../i18n/useTranslation';
import {
  getCountryFlagEmoji,
  getLocalizedCountryName,
} from '../../services/geoLanguageService';
import {
  useChannelEpg,
  formatEpgTime,
  getEpgTimingStats,
  normalizeEpgLookupKey,
  fetchChannelEpgArchive,
  getEpgDayKey,
  formatEpgDayLabel,
} from '../../services/epgService';
import {
  buildCatchupStreamCandidates,
  isAdultTvChannel,
} from '../../services/tvApi';
import {
  getActiveProfileMediaPrefs,
  saveActiveProfileMediaPrefs,
  hasLocalLoopbackBridge,
  isDirectLocalHost,
  isLocalHomeServer,
} from '../../services/deviceContinuityService';
import { buildFileListApiUrl } from '../../views/smartTvLampaHelpers';
import {
  claimMediaSession,
  releaseMediaSession,
  updateMediaSessionPlaybackState,
  loadPreferredVideoFitMode,
  savePreferredVideoFitMode,
  acquirePlaybackWakeLock,
  releasePlaybackWakeLock,
  resolveCinemaFitClass,
  isSmartTvDevice,
  isMobilePhoneDevice,
  type VideoFitMode,
} from '../../utils/mediaSessionManager';
import { shouldPreferNativeLiveHls } from '../../utils/platformCapabilities';
import {
  resolveAudioTrackIndexByPreference,
  inferAudioPrefFromTrackName,
} from '../../services/subtitleSearchService';

// Map iEdem raw DVB-S2 "orig" / "FHD" streams (which carry MP2 0x04 / AC-3 0x81 audio or HEVC 0x24 that browser MSE/Hls.js cannot demux)
// to their official iEdem H.264 + AAC (0x1b + 0x0f) HD stream IDs on the exact same server & token.
const IEDEM_AAC_COMPATIBLE_CHANNEL_ID_MAP: Record<string, string> = {
  // Первый канал (orig/FHD MP2/AC3 -> HD AAC 204)
  '7253': '204',
  '2402': '204',
  '9201': '204',
  // Россия 1 (FHD/orig MP2/AC3 -> HD AAC 205)
  '2409': '205',
  '7252': '205',
  '9202': '205',
  '15133': '205',
  // РЕН ТВ (HD orig/orig MP2/AC3 -> HD AAC 2024)
  '9002': '2024',
  '9205': '2024',
  // НТВ (orig/HD orig MP2/AC3 -> HD AAC 213)
  '9203': '213',
  '9028': '213',
  // Пятница! HD (orig MP2/AC3 -> HD H.264+AAC 5031)
  '9207': '5031',
  '2006': '5031',
  // Известия (orig MP2 -> HD AAC 18039)
  '9216': '18039',
  // РБК (dead 404 FHD 2404 / MPEG-2+MP2 orig 9213 -> HD 1080p H.264+AAC 16075)
  '2404': '16075',
  '9213': '16075',
  // Кухня (dead 404 HD 15132 / MP2 orig 9270 -> H.264+AAC 152)
  '15132': '152',
  '9270': '152',
  // ТНТ (FHD/orig MP2/AC3 -> HD 50 AAC 10024)
  '2417': '10024',
  '7251': '10024',
  '9204': '237',
  '9208': '6370',
  // Кинопремьера (HD orig MP2/AC3 -> HD AAC 224)
  '9020': '224',
  // Viju+ Megahit / Premiere / Serial (HD orig MP2/AC3 -> HD AAC 201 / 202 / 2443)
  '5081': '201',
  '5079': '202',
  '9245': '2443',
  // Amedia Premium / Hit / 1 / 2 (orig/FHD MP2/AC3 -> HD AAC 229 / 6010 / 2046)
  '9233': '229',
  '9022': '229',
  '9070': '6010',
  '9234': '6010',
  '9129': '2046',
  '9069': '554',
  '9137': '554',
  // Кинохит & Остросюжетное (orig MP2/AC3 -> HD AAC 7250 / 904)
  '9128': '7250',
  '9044': '904',
};

// Map iEdem live HD channel IDs that have tvg-rec="0" (HTTP 404 on archive) to their verified
// iEdem H.264 + AAC sibling IDs with 3-7 days of working /arch/ catchup.
const IEDEM_ARCHIVE_CHANNEL_ID_MAP: Record<string, string> = {
  '10024': '237', // ТНТ HD 50 (no archive) -> ТНТ HD (7-day archive, H.264+AAC)
  '2417': '237',
  '7251': '237',
  '18039': '2008', // Известия HD (no archive) -> Известия (7-day archive, H.264+AAC)
  '9216': '2008',
  '16075': '106', // РБК HD (no archive) -> РБК (7-day archive, H.264+AAC)
  '2404': '106',
  '9213': '106',
  '7250': '516', // Кинохит HD (no archive) -> Кинохит (7-day archive, H.264+AAC)
  '9128': '516',
  '19452': '2456', // Pro TV Chisinau HD MD (no archive) -> Pro TV Chisinau MD (3-day archive, H.264+AAC)
  '7055': '6997', // Pro TV RO archive: 6997 has full 3-day archive even past 24h
};

function resolveArchiveBaseUrl(rawUrl: string): string {
  const m = rawUrl.match(/^(https?:\/\/[^/]+\/iptv\/[^/]+\/)(\d+)(\/index\.m3u8.*)$/i);
  if (!m) return rawUrl;
  const archiveCid = IEDEM_ARCHIVE_CHANNEL_ID_MAP[m[2]];
  return archiveCid ? `${m[1]}${archiveCid}${m[3]}` : rawUrl;
}

function resolveWorkingStreamUrl(
  rawUrl: string,
  channel?: TvChannel | null
): string {
  const iedemMatch = rawUrl.match(
    /^(https?:\/\/[^/]+\/iptv\/[^/]+\/)(\d+)(\/index\.m3u8.*)$/i
  );
  if (iedemMatch) {
    const cid = iedemMatch[2];
    const isProTvRoChannel = Boolean(
      channel &&
      (/\/6997\/index\.m3u8/i.test(channel.id || '') ||
        /^Pro\s*TV\s*RO$/i.test((channel.name || '').trim()))
    );
    if (cid === '6997' || (isProTvRoChannel && cid === '7055')) {
      return `${iedemMatch[1]}${isLocalHomeServer() ? '6997' : '7055'}${iedemMatch[3]}`;
    }
    const mappedCid = IEDEM_AAC_COMPATIBLE_CHANNEL_ID_MAP[cid];
    if (mappedCid) {
      return `${iedemMatch[1]}${mappedCid}${iedemMatch[3]}`;
    }
  }
  if (/rdsnet\.ro\/.*digi24/i.test(rawUrl)) {
    return 'https://edge-ar.rcs-rds.ro/digi24ar/index.m3u8';
  }
  if (/rpprod\.hbbtv\.cdn\.cra\.cz:8080\/hbbTV\/cme-ro-protv/i.test(rawUrl)) {
    return 'https://cmero-ott-live.ssl.cdn.cra.cz/channels/cme-ro-voyo-news/playlist.m3u8?offsetSeconds=0&url=0';
  }
  if (/31\.148\.48\.15\/Pervii_kanal_HD/i.test(rawUrl)) {
    return 'https://flussonic.mkpnet.ru/tv-4f9598ab5f91dca4/video.m3u8';
  }
  if (
    /45\.153\.24\.78\/TNT|89\.33\.29\.115:8080\/TNTHD|185\.46\.16\.239:8000\/TNT/i.test(
      rawUrl
    )
  ) {
    return 'http://stream.mcquack.net/135/index.m3u8';
  }
  if (/45\.153\.24\.78\/NTV/i.test(rawUrl)) {
    return 'https://cdn.ntv.ru/ntv-msk_hd/index.m3u8';
  }
  if (/77\.232\.131\.211\/Rossiya24/i.test(rawUrl)) {
    return 'https://streaming.televizor-24-tochka.ru/live/7.m3u8';
  }
  if (/31\.148\.48\.15\/REN-TV/i.test(rawUrl)) {
    return 'https://streaming.televizor-24-tochka.ru/live/14.m3u8';
  }
  if (/31\.148\.48\.15\/Dom_Kino_Premium_HD/i.test(rawUrl)) {
    return 'http://stream.mcquack.net/108/index.m3u8';
  }
  if (/31\.148\.48\.15\/Amedia_Premium_HD/i.test(rawUrl)) {
    return 'http://stream.mcquack.net/162/index.m3u8';
  }
  if (/31\.148\.48\.15\/Karusel_HD/i.test(rawUrl)) {
    return 'https://streaming102.interskytech.com/live/232.m3u8';
  }
  if (/51\.158\.144\.33:2021\/zvezda/i.test(rawUrl)) {
    return 'https://tvchannelstream1.tvzvezda.ru/cdn/tvzvezda/playlist.m3u8';
  }
  if (/\.cfd\/vhis\//i.test(rawUrl)) {
    return 'http://stream.mcquack.net/101/index.m3u8';
  }
  if (/\.cfd\/vexplr\//i.test(rawUrl)) {
    return 'http://stream.mcquack.net/239/index.m3u8';
  }
  if (/\.cfd\/vnature\//i.test(rawUrl)) {
    return 'https://flussonic.mkpnet.ru/tv-7a85ea25208f5bf7/video.m3u8';
  }

  return rawUrl;
}

const KNOWN_CHANNEL_BACKUPS: Array<[RegExp, string[]]> = [
  [
    /Viasat History|viju\+? History/i,
    [
      'http://stream.mcquack.net/101/index.m3u8',
      'https://flussonic.mkpnet.ru/tv-687ba838ca927b9a/video.m3u8',
    ],
  ],
  [
    /Viasat Explore|viju\+? Explore/i,
    [
      'https://flussonic.mkpnet.ru/tv-7c57a4c3f9a896ea/video.m3u8',
      'http://stream.mcquack.net/239/index.m3u8',
    ],
  ],
  [
    /Viasat Nature|viju\+? Nature/i,
    [
      'https://flussonic.mkpnet.ru/tv-7a85ea25208f5bf7/video.m3u8',
    ],
  ],
  [
    /^National Geographic|^Nat Geo/i,
    [
      'http://stream.mcquack.net/116/index.m3u8',
    ],
  ],
  [
    /^Discovery/i,
    [
      'http://stream.mcquack.net/177/index.m3u8',
    ],
  ],
  [
    /^ТНТ\b|^TNT\b/i,
    [
      'https://bl.rutube.ru/livestream/546602986e6a424d74d594876ddb3f04/index.m3u8?s=K-z3nz49R1oGQ-5yPSd8pg&e=2082157024&scheme=https',
      'http://stream.mcquack.net/135/index.m3u8',
    ],
  ],
  [
    /^Первый канал|Channel One/i,
    [
      'https://flussonic.mkpnet.ru/tv-4f9598ab5f91dca4/video.m3u8',
      'https://streaming.thestream.cyou/live/210-req_offset_28000000-req_window_0-3k_v5.m3u8',
    ],
  ],
  [
    /^Россия 1\b|Russia 1/i,
    [
      'https://live.smotrim.ru/vgtrk/0/russia1-hd/index.m3u8',
    ],
  ],
  [
    /^НТВ\b|^NTV\b/i,
    [
      'https://cdn.ntv.ru/ntv-msk_hd/index.m3u8',
      'https://cdn.ntv.ru/ntv0/index.m3u8',
    ],
  ],
  [
    /^СТС\b|^STS\b/i,
    [
      'https://flussonic.linkintel.ru/sts/index.m3u8',
      'http://stream.mcquack.net/138/index.m3u8',
    ],
  ],
];

function getCandidateStreams(
  channel: TvChannel | null,
  queue: TvChannel[],
  customChannels: TvChannel[] = []
): string[] {
  if (!channel) return [];
  const urls: string[] = [];
  const seen = new Set<string>();

  const add = (u?: string, chCtx?: TvChannel | null) => {
    if (!u) return;
    const resolved = resolveWorkingStreamUrl(u.trim(), chCtx);
    if (!resolved || seen.has(resolved)) return;
    seen.add(resolved);
    urls.push(resolved);
  };

  add(channel.url, channel);

  const iedemPrefixMatch = `${channel.id || ''} ${channel.url || ''}`.match(
    /(https?:\/\/[^/\s]+\/iptv\/[^/\s]+\/)\d+\/index\.m3u8/i
  );
  if (iedemPrefixMatch) {
    const prefix = iedemPrefixMatch[1];
    if (
      /^Pro\s*TV\s*RO\b|^PRO\s*TV\s*HD/i.test(channel.name || '') ||
      /\/6997\/index\.m3u8/i.test(channel.id || '')
    ) {
      const ordered = isLocalHomeServer()
        ? [
            `${prefix}6997/index.m3u8`,
            `${prefix}19452/index.m3u8`,
            `${prefix}7055/index.m3u8`,
            `${prefix}2456/index.m3u8`,
            'https://cmero-ott-live.ssl.cdn.cra.cz/channels/cme-ro-voyo-news/playlist.m3u8?offsetSeconds=0&url=0',
          ]
        : [
            `${prefix}7055/index.m3u8`,
            `${prefix}19452/index.m3u8`,
            `${prefix}2456/index.m3u8`,
            'https://cmero-ott-live.ssl.cdn.cra.cz/channels/cme-ro-voyo-news/playlist.m3u8?offsetSeconds=0&url=0',
          ];
      for (const cand of ordered) add(cand, null);
    } else if (/Pro\s*TV\s*Chisinau/i.test(channel.name || '')) {
      const ordered = [
        `${prefix}19452/index.m3u8`,
        `${prefix}2456/index.m3u8`,
        isLocalHomeServer()
          ? `${prefix}6997/index.m3u8`
          : `${prefix}7055/index.m3u8`,
      ];
      for (const cand of ordered) add(cand, null);
    }
  }

  const targetKey = normalizeEpgLookupKey(channel.name, true);
  if (targetKey) {
    // Prefer non-orig HD / standard AAC streams from queue & customChannels before external fallbacks
    const combinedPool = [...queue, ...customChannels];
    const nonOrigMatches: string[] = [];
    const otherMatches: string[] = [];
    for (const q of combinedPool) {
      if (q.id === channel.id) continue;
      if (normalizeEpgLookupKey(q.name, true) === targetKey) {
        if (!/\borig\b|\bfhd\b|\buhd\b|\b4k\b/i.test(q.name)) {
          nonOrigMatches.push(q.url);
        } else {
          otherMatches.push(q.url);
        }
      }
    }
    for (const u of nonOrigMatches) add(u, null);
    for (const u of otherMatches) add(u, null);
  }

  // Never pollute paid iEdem VIP channels with random free third-party backups
  // (free streams often redirect to geo-blocked / promo slates like cinerama.uz/blocked).
  // Paid iEdem channels already have their own paid sibling streams above + clean live reconnect.
  if (!iedemPrefixMatch) {
    for (const [pattern, backups] of KNOWN_CHANNEL_BACKUPS) {
      if (pattern.test(channel.name)) {
        for (const b of backups) add(b, null);
      }
    }
  }

  return urls;
}

function buildProxyStreamUrl(
  rawUrl: string,
  referrer?: string,
  userAgent?: string,
  forceRelativeCloud = false
): string {
  const params = new URLSearchParams();
  params.set('url', rawUrl);
  if (referrer) params.set('ref', referrer);
  if (userAgent) params.set('ua', userAgent);
  const rel = `/api/tv-proxy?${params.toString()}`;
  const onLocalOrigin = isDirectLocalHost();
  if (!forceRelativeCloud && !onLocalOrigin && hasLocalLoopbackBridge()) {
    return buildFileListApiUrl(rel);
  }
  return rel;
}

function convertSrtToVtt(srtText: string): string {
  const normalized = srtText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${normalized}`;
}

interface HlsTrackItem {
  id: number;
  name: string;
  lang?: string;
}

interface TvPlayerModalProps {
  isSmartTvFullMode?: boolean;
  inlineEmbeddedMode?: boolean;
}

export const TvPlayerModal: React.FC<TvPlayerModalProps> = ({
  isSmartTvFullMode = false,
  inlineEmbeddedMode = false,
}) => {
  const { t, language, format } = useTranslation();
  const [isMobilePhone, setIsMobilePhone] = useState(() =>
    isMobilePhoneDevice()
  );
  useEffect(() => {
    const syncMob = () => setIsMobilePhone(isMobilePhoneDevice());
    window.addEventListener('resize', syncMob);
    window.addEventListener('orientationchange', syncMob);
    return () => {
      window.removeEventListener('resize', syncMob);
      window.removeEventListener('orientationchange', syncMob);
    };
  }, []);
  const tvBackTouchRef = useRef<{ x: number; y: number } | null>(null);
  const tvFullBackBtnAtRef = useRef<number>(0);
  const [isFullModeExpanded, setIsFullModeExpanded] = useState(() => {
    if (inlineEmbeddedMode && typeof window !== 'undefined') {
      const win = window as Window & { __filmioLaunchTvFullOnce?: boolean };
      if (win.__filmioLaunchTvFullOnce) {
        win.__filmioLaunchTvFullOnce = false;
        return true;
      }
    }
    return !isMobilePhone && isSmartTvFullMode;
  });
  const [isSplitFullscreen, setIsSplitFullscreen] = useState(false);
  const effectiveTvFullMode =
    isFullModeExpanded ||
    (!isMobilePhone && (inlineEmbeddedMode ? false : isSmartTvFullMode));

  const storeTvChannel = useRadioStore((state) => state.currentTvChannel);
  const tvQueue = useRadioStore((state) => state.tvQueue);
  const favoriteTvChannels = useRadioStore((state) => state.favoriteTvChannels);
  const customTvChannels = useRadioStore((state) => state.customTvChannels);
  const adultContentEnabled = useRadioStore(
    (state) => state.adultContentEnabled
  );
  const playTvChannel = useRadioStore((state) => state.playTvChannel);
  const closeTvPlayer = useRadioStore((state) => state.closeTvPlayer);
  const playNextTvChannel = useRadioStore((state) => state.playNextTvChannel);
  const playPreviousTvChannel = useRadioStore(
    (state) => state.playPreviousTvChannel
  );
  const toggleFavoriteTvChannel = useRadioStore(
    (state) => state.toggleFavoriteTvChannel
  );

  const currentTvChannel = useMemo(() => {
    if (storeTvChannel) return storeTvChannel;
    if (!inlineEmbeddedMode) return null;
    const favPool = favoriteTvChannels.filter(
      (c) => adultContentEnabled || !isAdultTvChannel(c)
    );
    return favPool[0] || null;
  }, [
    storeTvChannel,
    inlineEmbeddedMode,
    favoriteTvChannels,
    adultContentEnabled,
  ]);

  useEffect(() => {
    if (inlineEmbeddedMode && !storeTvChannel && currentTvChannel) {
      const favPool = favoriteTvChannels.filter(
        (c) => adultContentEnabled || !isAdultTvChannel(c)
      );
      setActiveTvPlaylistContext('FAV', 'FAV');
      playTvChannel(currentTvChannel, favPool);
    }
  }, [
    inlineEmbeddedMode,
    storeTvChannel,
    currentTvChannel,
    favoriteTvChannels,
    adultContentEnabled,
    playTvChannel,
  ]);

  const epg = useChannelEpg(currentTvChannel);
  const epgStats = getEpgTimingStats(epg?.now);

  const [activeArchiveProg, setActiveArchiveProg] =
    useState<EpgProgramme | null>(null);
  const [archiveProgrammes, setArchiveProgrammes] = useState<EpgProgramme[]>(
    []
  );
  const [selectedArchiveDay, setSelectedArchiveDay] = useState<string>('');
  const [archiveSeekOffsetSec, setArchiveSeekOffsetSec] = useState<number>(0);
  const [archiveVideoTimeSec, setArchiveVideoTimeSec] = useState<number>(0);

  useEffect(() => {
    setArchiveSeekOffsetSec(0);
    setArchiveVideoTimeSec(0);
    window.dispatchEvent(
      new CustomEvent('aether:tv-archive-changed', {
        detail: activeArchiveProg
          ? {
              title: activeArchiveProg.title,
              start: activeArchiveProg.start,
              stop: activeArchiveProg.stop,
            }
          : null,
      })
    );
  }, [activeArchiveProg?.start, activeArchiveProg?.stop, activeArchiveProg?.title, currentTvChannel?.id]);

  const archiveTotalSec = activeArchiveProg
    ? Math.max(
      60,
      Math.round((activeArchiveProg.stop - activeArchiveProg.start) / 1000)
    )
    : 0;
  const archiveElapsedSec = activeArchiveProg
    ? Math.min(
      archiveTotalSec,
      Math.max(0, archiveSeekOffsetSec + archiveVideoTimeSec)
    )
    : 0;
  const archiveProgressPct =
    activeArchiveProg && archiveTotalSec > 0
      ? Math.min(
        100,
        Math.max(0, Math.round((archiveElapsedSec / archiveTotalSec) * 100))
      )
      : 0;
  const archiveRemainingMin = activeArchiveProg
    ? Math.max(0, Math.ceil((archiveTotalSec - archiveElapsedSec) / 60))
    : 0;

  const archiveNextProgrammes = useMemo(() => {
    if (!activeArchiveProg || archiveProgrammes.length === 0) return [];
    return archiveProgrammes
      .filter((p) => p.start >= activeArchiveProg.stop)
      .slice(0, 3);
  }, [activeArchiveProg, archiveProgrammes]);

  const formatArchiveClock = (sec: number): string => {
    const s = Math.max(0, Math.floor(sec));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const remSec = s % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
  };

  const handleSeekArchiveProgress = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeArchiveProg || archiveTotalSec <= 0) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(
      0.98,
      Math.max(0, (e.clientX - rect.left) / rect.width)
    );
    const targetSec = Math.floor(ratio * archiveTotalSec);
    const vid = videoRef.current;
    if (
      vid &&
      Number.isFinite(vid.duration) &&
      vid.duration >= archiveTotalSec * 0.85 &&
      archiveSeekOffsetSec === 0
    ) {
      vid.currentTime = targetSec;
      setArchiveVideoTimeSec(targetSec);
    } else {
      setArchiveSeekOffsetSec(targetSec);
      setArchiveVideoTimeSec(0);
      setStreamIndex(0);
    }
  };

  const candidateStreams = useMemo(() => {
    const baseCandidates = getCandidateStreams(
      currentTvChannel,
      tvQueue,
      customTvChannels
    );
    if (!activeArchiveProg || !currentTvChannel) {
      return baseCandidates;
    }
    const effectiveStartMs =
      activeArchiveProg.start + archiveSeekOffsetSec * 1000;
    const archiveBaseOrder: string[] = [];
    for (const baseUrl of baseCandidates) {
      const archMapped = resolveArchiveBaseUrl(baseUrl);
      if (archMapped && !archiveBaseOrder.includes(archMapped)) {
        archiveBaseOrder.push(archMapped);
      }
      if (baseUrl && !archiveBaseOrder.includes(baseUrl)) {
        archiveBaseOrder.push(baseUrl);
      }
    }
    const catchupUrls: string[] = [];
    for (const baseUrl of archiveBaseOrder) {
      const generated = buildCatchupStreamCandidates(
        baseUrl,
        effectiveStartMs,
        activeArchiveProg.stop,
        currentTvChannel.catchupSource,
        false
      );
      for (const u of generated) {
        if (!catchupUrls.includes(u)) {
          catchupUrls.push(u);
        }
      }
    }
    // Live fallback strictly AFTER all archive-capable sibling candidates are exhausted
    for (const baseUrl of baseCandidates) {
      if (baseUrl && !catchupUrls.includes(baseUrl)) {
        catchupUrls.push(baseUrl);
      }
    }
    return catchupUrls;
  }, [
    currentTvChannel,
    tvQueue,
    customTvChannels,
    activeArchiveProg,
    archiveSeekOffsetSec,
  ]);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveSurfaceBtnRef = useRef<HTMLButtonElement | null>(null);
  const osdClosedAtRef = useRef<number>(0);
  const lastTvBackAtRef = useRef<number>(0);
  const hlsRef = useRef<Hls | null>(null);
  const subFileInputRef = useRef<HTMLInputElement | null>(null);
  const channelGridBtnRef = useRef<HTMLButtonElement | null>(null);
  const osdTimerRef = useRef<number | null>(null);

  const [videoStatus, setVideoStatus] = useState<
    'loading' | 'playing' | 'error'
  >('loading');
  const [isAutoMuted, setIsAutoMuted] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [streamIndex, setStreamIndex] = useState(0);
  const [isOsdOverlayOpen, setIsOsdOverlayOpen] = useState(false);
  const [osdViewMode, setOsdViewMode] = useState<
    'channels' | 'groups' | 'epg_detail' | 'epg'
  >('channels');
  const [videoResolution, setVideoResolution] = useState<string>('');
  const [isTvOsdVisible, setIsTvOsdVisible] = useState(true);
  const [isSidePanelOpen, setIsSidePanelOpen] = useState(() =>
    isMobilePhone
      ? true
      : effectiveTvFullMode
        ? false
        : inlineEmbeddedMode
          ? true
          : typeof window !== 'undefined'
            ? window.innerWidth >= 1024
            : true
  );
  const [sidePanelTab, setSidePanelTab] = useState<'channels' | 'archive'>(
    'channels'
  );
  const [isInfoPanelOpen, setIsInfoPanelOpen] = useState(
    () => isMobilePhone || !effectiveTvFullMode
  );

  const wakeTvOsd = () => {
    setIsTvOsdVisible(true);
    if (osdTimerRef.current) {
      window.clearTimeout(osdTimerRef.current);
    }
    osdTimerRef.current = window.setTimeout(() => {
      setIsTvOsdVisible(false);
    }, 4500);
  };

  const enterTvFullMode = () => {
    setIsFullModeExpanded(true);
    setIsSidePanelOpen(false);
    setIsInfoPanelOpen(false);
    setIsOsdOverlayOpen(false);
    wakeTvOsd();
    window.setTimeout(() => {
      liveSurfaceBtnRef.current?.focus({ preventScroll: true });
    }, 40);
  };

  const exitTvFullMode = () => {
    const now = Date.now();
    if (now - tvFullBackBtnAtRef.current < 380) return;
    tvFullBackBtnAtRef.current = now;
    if (typeof document !== 'undefined') {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (doc.fullscreenElement && doc.exitFullscreen) {
        void doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        void doc.webkitExitFullscreen();
      }
    }
    setIsFullModeExpanded(false);
    setIsSplitFullscreen(false);
    setIsSidePanelOpen(
      isMobilePhone || (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true)
    );
    setIsInfoPanelOpen(true);
    setIsOsdOverlayOpen(false);
    window.setTimeout(() => {
      const selectedRow =
        dialogRef.current?.querySelector<HTMLElement>(
          '[data-osd-channel-row="true"][aria-selected="true"]'
        ) ||
        dialogRef.current?.querySelector<HTMLElement>(
          '[data-osd-channel-row="true"]'
        );
      selectedRow?.focus({ preventScroll: true });
    }, 45);
  };

  useEffect(() => {
    return () => {
      if (osdTimerRef.current) {
        window.clearTimeout(osdTimerRef.current);
      }
    };
  }, []);

  const [audioTracks, setAudioTracks] = useState<HlsTrackItem[]>([]);
  const [activeAudioTrack, setActiveAudioTrack] = useState<number>(0);
  const [subtitleTracks, setSubtitleTracks] = useState<HlsTrackItem[]>([]);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState<number>(-1);
  const [customSubtitleUrl, setCustomSubtitleUrl] = useState<string | null>(
    null
  );
  const [customSubtitleName, setCustomSubtitleName] = useState<string>('');
  const [isOnlineSubFinderOpen, setIsOnlineSubFinderOpen] =
    useState<boolean>(false);
  const [profileSubFontPx, setProfileSubFontPx] = useState<number>(
    () => getActiveProfileMediaPrefs().defaultSubFontPx || 24
  );

  useEffect(() => {
    const syncPrefs = () => {
      setProfileSubFontPx(getActiveProfileMediaPrefs().defaultSubFontPx || 24);
    };
    window.addEventListener('aether:active-profile-changed', syncPrefs);
    window.addEventListener('aether:profile-media-prefs-changed', syncPrefs);
    return () => {
      window.removeEventListener('aether:active-profile-changed', syncPrefs);
      window.removeEventListener('aether:profile-media-prefs-changed', syncPrefs);
    };
  }, []);

  const isOpen = Boolean(currentTvChannel);

  useEffect(() => {
    setStreamIndex(0);
    setIsAutoMuted(false);
    setVideoResolution('');
    setAudioTracks([]);
    setActiveAudioTrack(0);
    setSubtitleTracks([]);
    setActiveSubtitleTrack(-1);
    setActiveArchiveProg(currentTvChannel?.archiveProgram || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentTvChannel?.id,
    currentTvChannel?.url,
    currentTvChannel?.archiveProgram?.start,
  ]);

  useEffect(() => {
    const isFull =
      Boolean(currentTvChannel) &&
      (!inlineEmbeddedMode || effectiveTvFullMode || isSplitFullscreen);
    if (typeof document !== 'undefined') {
      if (isFull) {
        document.documentElement.setAttribute('data-tv-full-mode', 'true');
      } else {
        document.documentElement.removeAttribute('data-tv-full-mode');
      }
    }
    window.dispatchEvent(
      new CustomEvent('aether:tv-full-mode-change', {
        detail: { isFullMode: isFull },
      })
    );
    return () => {
      window.setTimeout(() => {
        const stillFull = document.querySelector(
          '#aether-tv-player-modal[data-full-mode="true"]'
        );
        if (!stillFull) {
          if (typeof document !== 'undefined') {
            document.documentElement.removeAttribute('data-tv-full-mode');
          }
          window.dispatchEvent(
            new CustomEvent('aether:tv-full-mode-change', {
              detail: { isFullMode: false },
            })
          );
        }
      }, 0);
    };
  }, [
    currentTvChannel,
    effectiveTvFullMode,
    inlineEmbeddedMode,
    isSplitFullscreen,
  ]);

  useEffect(() => {
    if (effectiveTvFullMode) {
      setIsSidePanelOpen(false);
      setIsInfoPanelOpen(false);
      setIsOsdOverlayOpen(false);
      wakeTvOsd();
      window.setTimeout(() => {
        if (!isOsdOverlayOpen) {
          liveSurfaceBtnRef.current?.focus({ preventScroll: true });
        }
      }, 45);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveTvFullMode]);

  useEffect(() => {
    const onEnterFullModeEvent = () => {
      setIsSplitFullscreen(false);
      setIsFullModeExpanded(false);
      setIsSidePanelOpen(true);
      setIsInfoPanelOpen(true);
      setIsOsdOverlayOpen(false);
      window.setTimeout(() => {
        const firstRow =
          dialogRef.current?.querySelector<HTMLElement>(
            '[data-osd-channel-row="true"][aria-selected="true"]'
          ) ||
          dialogRef.current?.querySelector<HTMLElement>(
            '[data-osd-channel-row="true"]'
          );
        firstRow?.focus({ preventScroll: true });
      }, 50);
    };
    const onLaunchFullscreenEvent = () => {
      if (!inlineEmbeddedMode) return;
      if (typeof window !== 'undefined') {
        (window as Window & { __filmioLaunchTvFullOnce?: boolean }).__filmioLaunchTvFullOnce = false;
      }
      enterTvFullMode();
    };
    window.addEventListener('aether:tv-enter-full-mode', onEnterFullModeEvent);
    window.addEventListener('aether:tv-launch-fullscreen', onLaunchFullscreenEvent);
    return () => {
      window.removeEventListener('aether:tv-enter-full-mode', onEnterFullModeEvent);
      window.removeEventListener('aether:tv-launch-fullscreen', onLaunchFullscreenEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically unmute on the very first key press or click anywhere on the page
  useEffect(() => {
    if (!isAutoMuted) return;
    const unlockAudio = () => {
      const v = videoRef.current;
      if (v) {
        if (v.dataset.syncLocalMuted === '1') return;
        v.muted = false;
        if (v.volume === 0) v.volume = 1;
      }
      setIsAutoMuted(false);
    };
    window.addEventListener('keydown', unlockAudio, true);
    window.addEventListener('pointerdown', unlockAudio, true);
    return () => {
      window.removeEventListener('keydown', unlockAudio, true);
      window.removeEventListener('pointerdown', unlockAudio, true);
    };
  }, [isAutoMuted]);

  useEffect(() => {
    if (!currentTvChannel) return;
    const onBackEvent = () => {
      if (document.querySelector('[data-osd-subview="true"]')) {
        return;
      }
      const now = Date.now();
      if (now - lastTvBackAtRef.current < 140) {
        return;
      }
      lastTvBackAtRef.current = now;

      if (isOnlineSubFinderOpen) {
        setIsOnlineSubFinderOpen(false);
        return;
      }
      if (isOsdOverlayOpen) {
        osdClosedAtRef.current = Date.now();
        setIsOsdOverlayOpen(false);
        return;
      }
      if (effectiveTvFullMode || isFullModeExpanded) {
        exitTvFullMode();
        return;
      }
      if (inlineEmbeddedMode) {
        if (isSplitFullscreen) {
          setIsSplitFullscreen(false);
        }
        window.setTimeout(() => {
          const navBtn = document.querySelector<HTMLElement>(
            'aside [data-nav-section="tv"], aside button'
          );
          navBtn?.focus();
        }, 30);
        return;
      }
      closeTvPlayer();
    };
    const onWakeEvent = () => {
      wakeTvOsd();
    };
    const onDirectEscOrBackKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'SELECT' ||
        target?.tagName === 'TEXTAREA';
      const isBackKey =
        e.key === 'Escape' ||
        e.key === 'GoBack' ||
        e.key === 'BrowserBack' ||
        e.keyCode === 27 ||
        e.keyCode === 461 ||
        e.keyCode === 10009 ||
        ((e.key === 'Backspace' || e.keyCode === 8) &&
          !isInput &&
          !document.querySelector('[data-tv-osd-search-open="true"]'));
      if (!isBackKey) return;
      if (document.querySelector('[data-osd-subview="true"]')) {
        return;
      }
      e.preventDefault();
      onBackEvent();
    };
    window.addEventListener('aether:tv-player-back', onBackEvent);
    window.addEventListener('aether:tv-player-wake-osd', onWakeEvent);
    window.addEventListener('keydown', onDirectEscOrBackKey);
    return () => {
      window.removeEventListener('aether:tv-player-back', onBackEvent);
      window.removeEventListener('aether:tv-player-wake-osd', onWakeEvent);
      window.removeEventListener('keydown', onDirectEscOrBackKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentTvChannel,
    isTvOsdVisible,
    isOnlineSubFinderOpen,
    isOsdOverlayOpen,
    isFullModeExpanded,
    isSplitFullscreen,
    effectiveTvFullMode,
    inlineEmbeddedMode,
    isSidePanelOpen,
    isInfoPanelOpen,
    closeTvPlayer,
  ]);

  // Ensure focus moves into TvPlayerModal (and off background SmartTvLampaView cards) whenever watching fullscreen Live TV
  useEffect(() => {
    if (
      !currentTvChannel ||
      isOsdOverlayOpen ||
      isOnlineSubFinderOpen ||
      isSidePanelOpen
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      liveSurfaceBtnRef.current?.focus();
    }, 35);
    return () => window.clearTimeout(timer);
  }, [
    currentTvChannel?.id,
    isOsdOverlayOpen,
    isOnlineSubFinderOpen,
    isSidePanelOpen,
  ]);

  // Smart IPTV Remote Control Listener when watching fullscreen Live TV (OSD closed)
  useEffect(() => {
    if (
      !currentTvChannel ||
      isOsdOverlayOpen ||
      isOnlineSubFinderOpen ||
      isSidePanelOpen
    ) {
      return;
    }
    const onTvRemoteKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'SELECT' ||
        target?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      const isOkKey =
        e.key === 'Enter' ||
        e.key === 'Select' ||
        e.key === 'Execute' ||
        e.key === ' ' ||
        e.keyCode === 13 ||
        e.keyCode === 29443;

      // OK (Enter) or ArrowDown or ArrowUp -> Opens Smart IPTV Single-Column Channel List OSD (Photo 1)
      if (isOkKey || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (Date.now() - osdClosedAtRef.current < 320) {
          return;
        }
        if (videoRef.current && videoRef.current.muted) {
          videoRef.current.muted = false;
          setIsAutoMuted(false);
        }
        setOsdViewMode('channels');
        setIsOsdOverlayOpen(true);
        return;
      }

      // Green Button (404) -> Opens Detailed EPG Window
      if (e.keyCode === 404) {
        e.preventDefault();
        e.stopPropagation();
        setOsdViewMode('epg_detail');
        setIsOsdOverlayOpen(true);
        return;
      }

      // ArrowRight or Yellow Button (405) -> Opens Catchup Archive Window
      if (e.key === 'ArrowRight' || e.keyCode === 405) {
        e.preventDefault();
        e.stopPropagation();
        setOsdViewMode('epg');
        setIsOsdOverlayOpen(true);
        return;
      }

      // Blue Button (406) -> Opens Groups / Playlists Window
      if (e.keyCode === 406) {
        e.preventDefault();
        e.stopPropagation();
        setOsdViewMode('groups');
        setIsOsdOverlayOpen(true);
        return;
      }

      // ArrowLeft or Info Button (457 / 'i') -> Wakes Smart IPTV Bottom Info Banner (Photo 2)
      if (
        e.key === 'ArrowLeft' ||
        e.key === 'i' ||
        e.key === 'I' ||
        e.keyCode === 457
      ) {
        e.preventDefault();
        e.stopPropagation();
        wakeTvOsd();
        return;
      }

      // ChannelUp / PageUp -> Next TV Channel + Bottom Info Banner
      if (e.key === 'PageUp' || e.keyCode === 33 || e.keyCode === 427) {
        e.preventDefault();
        e.stopPropagation();
        playNextTvChannel();
        wakeTvOsd();
        return;
      }

      // ChannelDown / PageDown -> Previous TV Channel + Bottom Info Banner
      if (e.key === 'PageDown' || e.keyCode === 34 || e.keyCode === 428) {
        e.preventDefault();
        e.stopPropagation();
        playPreviousTvChannel();
        wakeTvOsd();
        return;
      }

      // Red Button (403) -> Toggle Favorite
      if (e.keyCode === 403) {
        e.preventDefault();
        e.stopPropagation();
        toggleFavoriteTvChannel(currentTvChannel);
        wakeTvOsd();
        return;
      }

      // Play / Pause / PlayPause Buttons on Smart TV Remote (415, 19, 179, 250, MediaPlay, MediaPause, MediaPlayPause)
      if (
        e.keyCode === 415 ||
        e.keyCode === 19 ||
        e.keyCode === 179 ||
        e.keyCode === 250 ||
        e.key === 'MediaPlay' ||
        e.key === 'MediaPause' ||
        e.key === 'MediaPlayPause' ||
        e.key === 'Play' ||
        e.key === 'Pause'
      ) {
        e.preventDefault();
        e.stopPropagation();
        const v = videoRef.current;
        if (v) {
          if (v.paused) {
            v.play().catch(() => { });
            setVideoStatus('playing');
          } else {
            v.pause();
          }
        }
        wakeTvOsd();
        return;
      }
    };

    const onTvRemoteWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1 && Math.abs(e.deltaX) < 1) return;
      if (Date.now() - osdClosedAtRef.current < 320) return;
      e.preventDefault();
      e.stopPropagation();
      setOsdViewMode('channels');
      setIsOsdOverlayOpen(true);
    };

    window.addEventListener('keydown', onTvRemoteKeyDown, true);
    window.addEventListener('wheel', onTvRemoteWheel, {
      passive: false,
      capture: true,
    });
    return () => {
      window.removeEventListener('keydown', onTvRemoteKeyDown, true);
      window.removeEventListener('wheel', onTvRemoteWheel, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentTvChannel,
    isOsdOverlayOpen,
    isOnlineSubFinderOpen,
    isSidePanelOpen,
    playNextTvChannel,
    playPreviousTvChannel,
    toggleFavoriteTvChannel,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!currentTvChannel) {
      setArchiveProgrammes([]);
      return;
    }
    // Never slam QNAP CPU / browser socket pool with 7-day XMLTV archive fetches on every Live TV channel zap!
    // Load archive EPG strictly when the user actually opens the Archive tab or plays an Archive programme.
    if (sidePanelTab !== 'archive' && !activeArchiveProg) {
      return;
    }
    void fetchChannelEpgArchive(currentTvChannel).then((list) => {
      if (cancelled) return;
      setArchiveProgrammes(list);
      const todayKey = getEpgDayKey(Date.now());
      const availableDays = Array.from(
        new Set(list.map((p) => getEpgDayKey(p.start)))
      );
      if (availableDays.includes(todayKey)) {
        setSelectedArchiveDay(todayKey);
      } else if (availableDays.length > 0) {
        setSelectedArchiveDay(availableDays[availableDays.length - 1]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentTvChannel, sidePanelTab, activeArchiveProg]);

  const archiveDays = useMemo(() => {
    const keys = Array.from(
      new Set(archiveProgrammes.map((p) => getEpgDayKey(p.start)))
    );
    return keys.sort();
  }, [archiveProgrammes]);

  const programmesForSelectedDay = useMemo(() => {
    if (!selectedArchiveDay) return [];
    return archiveProgrammes.filter(
      (p) => getEpgDayKey(p.start) === selectedArchiveDay
    );
  }, [archiveProgrammes, selectedArchiveDay]);

  // Attach HLS stream whenever currentTvChannel, streamIndex, or reloadCount changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentTvChannel) return;

    let cancelled = false;
    let frameWatchdogTimer: number | null = null;
    let stallWatchdogInterval: number | null = null;
    setVideoStatus('loading');

    const clearWatchdog = () => {
      if (frameWatchdogTimer !== null) {
        window.clearTimeout(frameWatchdogTimer);
        frameWatchdogTimer = null;
      }
    };

    const cleanupHls = () => {
      clearWatchdog();
      if (stallWatchdogInterval !== null) {
        window.clearInterval(stallWatchdogInterval);
        stallWatchdogInterval = null;
      }
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // ignore
        }
        hlsRef.current = null;
      }
    };

    cleanupHls();
    video.pause();
    video.removeAttribute('src');

    const activeRawUrl =
      candidateStreams[streamIndex] ||
      candidateStreams[0] ||
      currentTvChannel.url;
    // Archive candidate URLs already applied IEDEM_ARCHIVE_CHANNEL_ID_MAP; never re-map them back to live-only IDs
    const directUrl = activeArchiveProg
      ? activeRawUrl
      : resolveWorkingStreamUrl(
          activeRawUrl,
          streamIndex === 0 ? currentTvChannel : null
        );
    const proxiedUrl = buildProxyStreamUrl(
      directUrl,
      currentTvChannel.httpReferrer,
      currentTvChannel.httpUserAgent
    );
    const cloudFallbackProxiedUrl = buildProxyStreamUrl(
      directUrl,
      currentTvChannel.httpReferrer,
      currentTvChannel.httpUserAgent,
      true
    );

    const safeAutoPlay = async () => {
      if (cancelled) return;
      try {
        video.muted = false;
        setIsAutoMuted(false);
        await video.play();
      } catch (err: unknown) {
        if (cancelled) return;
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: string }).name)
            : '';
        // Only fall back to muted autoplay if the browser explicitly rejected unmuted playback with NotAllowedError
        if (errName === 'NotAllowedError') {
          try {
            video.muted = true;
            setIsAutoMuted(true);
            await video.play();
          } catch {
            // ignore
          }
        }
      }
    };

    const isRealIosWebKit =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('-webkit-touch-callout', 'none');
    const isHardwareSmartTv = isSmartTvDevice();
    const canVideoPlayNativeHls = Boolean(
      video.canPlayType('application/vnd.apple.mpegurl') ||
      video.canPlayType('audio/mpegurl')
    );
    const preferNativeAppleHls = shouldPreferNativeLiveHls({
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      platform: typeof navigator !== 'undefined' ? navigator.platform : '',
      maxTouchPoints:
        typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
      isRealIosWebKit,
      canPlayNativeHls: canVideoPlayNativeHls,
    });
    const isAppleWebKit = isRealIosWebKit || preferNativeAppleHls;
    const canTryDirectHttp =
      typeof window === 'undefined' ||
      window.location.protocol !== 'https:' ||
      directUrl.startsWith('https://');
    let switchedToNativeHls = false;
    let triedHlsJsFallback = false;

    const resetVideoElementForNative = () => {
      try {
        video.disableRemotePlayback = false;
        const staleSources = video.querySelectorAll('source');
        staleSources.forEach((s) => s.remove());
      } catch {
        // ignore
      }
    };

    const switchToNativeVideoHls = (
      targetUrl: string,
      onExhaustedFallback?: () => void
    ) => {
      if (cancelled || switchedToNativeHls) return;
      switchedToNativeHls = true;
      cleanupHls();
      resetVideoElementForNative();

      let activeNativeUrl = targetUrl;
      let triedCloudNative = targetUrl === cloudFallbackProxiedUrl;
      let triedDirectNative = targetUrl === directUrl;
      let nativeLastTime = -1;
      let nativeFrozenCycles = 0;

      const advanceNativeFallback = () => {
        if (cancelled) return;
        clearWatchdog();
        if (!triedCloudNative && activeNativeUrl !== cloudFallbackProxiedUrl) {
          triedCloudNative = true;
          attachNativeUrl(cloudFallbackProxiedUrl);
          return;
        }
        if (!triedDirectNative && activeNativeUrl !== directUrl && canTryDirectHttp) {
          triedDirectNative = true;
          attachNativeUrl(directUrl);
          return;
        }
        if (onExhaustedFallback && !triedHlsJsFallback && Hls.isSupported()) {
          triedHlsJsFallback = true;
          video.onerror = null;
          video.onloadedmetadata = null;
          if (stallWatchdogInterval !== null) {
            window.clearInterval(stallWatchdogInterval);
            stallWatchdogInterval = null;
          }
          video.removeAttribute('src');
          video.load();
          onExhaustedFallback();
          return;
        }
        if (streamIndex + 1 < candidateStreams.length) {
          setStreamIndex((prev) => prev + 1);
          return;
        }
        setVideoStatus('error');
      };

      const attachNativeUrl = (nextUrl: string) => {
        if (cancelled) return;
        activeNativeUrl = nextUrl;
        clearWatchdog();
        video.src = nextUrl;
        try {
          video.load();
        } catch {
          // ignore
        }
        // If cross-origin bridge or upstream stalls before first frame, fail over to same-origin filmio.my cloud proxy
        frameWatchdogTimer = window.setTimeout(() => {
          if (cancelled) return;
          if (
            video.readyState < 2 &&
            video.videoWidth === 0 &&
            video.currentTime === 0
          ) {
            advanceNativeFallback();
          }
        }, 9000);
        void safeAutoPlay();
      };

      video.onloadedmetadata = () => {
        if (cancelled) return;
        clearWatchdog();
        const vAny = video as unknown as {
          audioTracks?: ArrayLike<{
            id?: string;
            label?: string;
            language?: string;
            enabled?: boolean;
          }>;
        };
        if (vAny.audioTracks && vAny.audioTracks.length > 0) {
          const aTracks: HlsTrackItem[] = [];
          let activeIdx = 0;
          for (let i = 0; i < vAny.audioTracks.length; i += 1) {
            const tr = vAny.audioTracks[i];
            if (tr.enabled) activeIdx = i;
            aTracks.push({
              id: i,
              name: tr.label || tr.language || `Audio ${i + 1}`,
              lang: tr.language,
            });
          }
          setAudioTracks(aTracks);
          setActiveAudioTrack(activeIdx);
        }
        if (video.paused && !userPausedTvRef.current) {
          void safeAutoPlay();
        }
      };

      video.onerror = () => {
        advanceNativeFallback();
      };

      // Native live-stream freeze watchdog (recovers 1-2h upstream session rotations cleanly on Safari/iOS)
      stallWatchdogInterval = window.setInterval(() => {
        if (cancelled || userPausedTvRef.current || activeArchiveProg) return;
        if (video.readyState >= 2 || video.currentTime > 0) {
          clearWatchdog();
          if (Math.abs(video.currentTime - nativeLastTime) > 0.05) {
            nativeLastTime = video.currentTime;
            nativeFrozenCycles = 0;
            return;
          }
          nativeFrozenCycles += 1;
          if (nativeFrozenCycles >= 5) {
            nativeFrozenCycles = 0;
            attachNativeUrl(activeNativeUrl);
          }
        }
      }, 3500);

      attachNativeUrl(targetUrl);
    };

    const startHlsJsPlayback = (
      initialHlsUrl: string,
      allowNativeFallback: boolean
    ) => {
      if (cancelled) return;
      // Required by Apple WebKit if ManagedMediaSource is used
      if ('ManagedMediaSource' in window && !('MediaSource' in window)) {
        video.disableRemotePlayback = true;
      }
      let triedDirectFallback = false;
      let triedCloudProxyFallback = initialHlsUrl === cloudFallbackProxiedUrl;
      let networkRetryCount = 0;
      let mediaRecoveryCount = 0;
      let liveReconnectCount = 0;
      let lastProgressTime = -1;
      let healthyTicksSinceReset = 0;
      let frozenCycles = 0;

      const hls = new Hls({
        enableWorker: !isHardwareSmartTv,
        lowLatencyMode: false,
        progressive: !isAppleWebKit,
        preferManagedMediaSource: false,
        startFragPrefetch: true,
        liveSyncDurationCount: 1.5,
        liveMaxLatencyDurationCount: 5,
        maxLiveSyncPlaybackRate: 1.05,
        backBufferLength: 10,
        maxBufferLength: 20,
        maxMaxBufferLength: 45,
        maxBufferSize: 40 * 1000 * 1000,
        maxBufferHole: 0.8,
        highBufferWatchdogPeriod: 2,
        nudgeOffset: 0.25,
        nudgeMaxRetry: 10,
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 4,
        manifestLoadingRetryDelay: 400,
        levelLoadingTimeOut: 12000,
        levelLoadingMaxRetry: 4,
        levelLoadingRetryDelay: 400,
        fragLoadingTimeOut: 22000,
        fragLoadingMaxRetry: 6,
        fragLoadingRetryDelay: 400,
      });
      hlsRef.current = hls;

      stallWatchdogInterval = window.setInterval(() => {
        if (cancelled || userPausedTvRef.current || activeArchiveProg) return;
        if (video.readyState >= 2 || video.currentTime > 0) {
          if (Math.abs(video.currentTime - lastProgressTime) > 0.05) {
            lastProgressTime = video.currentTime;
            frozenCycles = 0;
            healthyTicksSinceReset += 1;
            // After ~35s of healthy continuous playback, reset retry budgets so 1-2h session rotations reconnect cleanly on the paid stream!
            if (healthyTicksSinceReset >= 10) {
              networkRetryCount = 0;
              mediaRecoveryCount = 0;
              liveReconnectCount = 0;
            }
            return;
          }
          healthyTicksSinceReset = 0;
          frozenCycles += 1;
          if (frozenCycles === 3) {
            hlsRef.current?.startLoad();
            if (video.buffered && video.buffered.length > 0) {
              const bEnd = video.buffered.end(video.buffered.length - 1);
              if (bEnd > video.currentTime + 1.2) {
                try {
                  video.currentTime = Math.max(
                    video.currentTime + 0.4,
                    bEnd - 2.5
                  );
                } catch {
                  // ignore seek error on live buffer
                }
              }
            }
            if (video.paused) {
              void safeAutoPlay();
            }
          } else if (frozenCycles >= 6) {
            frozenCycles = 0;
            const activeReloadUrl = triedCloudProxyFallback
              ? cloudFallbackProxiedUrl
              : proxiedUrl;
            if (liveReconnectCount < 2) {
              liveReconnectCount += 1;
              hlsRef.current?.loadSource(activeReloadUrl);
              hlsRef.current?.startLoad();
            } else if (streamIndex + 1 < candidateStreams.length) {
              cleanupHls();
              setStreamIndex((prev) => prev + 1);
            } else {
              liveReconnectCount = 0;
              hlsRef.current?.loadSource(activeReloadUrl);
              hlsRef.current?.startLoad();
            }
          }
        }
      }, 3500);

      let hasAppliedInitialProfileTracks = false;
      const syncTracks = () => {
        if (cancelled) return;
        const profilePrefs = getActiveProfileMediaPrefs();
        const aTracks = (hls.audioTracks || []).map((trk, idx) => ({
          id: idx,
          name: trk.name || trk.lang || `Audio ${idx + 1}`,
          lang: trk.lang,
        }));
        setAudioTracks(aTracks);
        if (!hasAppliedInitialProfileTracks && aTracks.length > 1) {
          const prefIdx = resolveAudioTrackIndexByPreference(
            aTracks.map((t) => `${t.name} ${t.lang || ''}`),
            profilePrefs.defaultAudioPref
          );
          if (prefIdx >= 0 && prefIdx < aTracks.length) {
            hls.audioTrack = prefIdx;
            setActiveAudioTrack(prefIdx);
          } else if (hls.audioTrack >= 0) {
            setActiveAudioTrack(hls.audioTrack);
          }
        } else if (hls.audioTrack >= 0) {
          setActiveAudioTrack(hls.audioTrack);
        }

        const sTracks = (hls.subtitleTracks || []).map((trk, idx) => ({
          id: idx,
          name: trk.name || trk.lang || `Subtitrare ${idx + 1}`,
          lang: trk.lang,
        }));
        setSubtitleTracks(sTracks);
        if (!hasAppliedInitialProfileTracks && sTracks.length > 0) {
          if (profilePrefs.defaultSubLang === 'off') {
            hls.subtitleDisplay = false;
            hls.subtitleTrack = -1;
            setActiveSubtitleTrack(-1);
          } else {
            const targetLang = profilePrefs.defaultSubLang || 'ro';
            const matchIdx = sTracks.findIndex((t) => {
              const hay = `${t.name} ${t.lang || ''}`.toLowerCase();
              if (targetLang === 'ro') return /ro|rum|ron|român/i.test(hay);
              if (targetLang === 'ru') return /ru|rus|рус/i.test(hay);
              if (targetLang === 'en') return /en|eng|english/i.test(hay);
              return hay.includes(targetLang);
            });
            if (matchIdx >= 0) {
              hls.subtitleDisplay = true;
              hls.subtitleTrack = matchIdx;
              setActiveSubtitleTrack(matchIdx);
            } else {
              setActiveSubtitleTrack(hls.subtitleTrack);
            }
          }
        } else {
          setActiveSubtitleTrack(hls.subtitleTrack);
        }
        if (aTracks.length > 0 || sTracks.length > 0) {
          hasAppliedInitialProfileTracks = true;
        }
      };

      // Start fetching .m3u8 immediately IN PARALLEL with attachMedia (overlaps MediaSource init
      // with network fetch -> saves 150-300 ms on every LG Smart TV channel switch!).
      hls.loadSource(initialHlsUrl);
      hls.attachMedia(video);

      let lastFragActivityMs = Date.now();
      const markFragActivity = () => {
        lastFragActivityMs = Date.now();
      };
      hls.on(Hls.Events.FRAG_LOADING, markFragActivity);
      hls.on(Hls.Events.BUFFER_APPENDING, markFragActivity);
      hls.on(Hls.Events.FRAG_LOADED, markFragActivity);

      let triggeredFirstChunkPlay = false;
      hls.on(Hls.Events.BUFFER_APPENDED, () => {
        markFragActivity();
        if (cancelled || triggeredFirstChunkPlay) return;
        triggeredFirstChunkPlay = true;
        if (video.paused && !userPausedTvRef.current) {
          void safeAutoPlay();
        }
      });

      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        markFragActivity();
        clearWatchdog();
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return;
        syncTracks();
        void safeAutoPlay();
        clearWatchdog();
        frameWatchdogTimer = window.setTimeout(() => {
          if (cancelled) return;
          if (
            video.videoWidth === 0 &&
            video.readyState === 0 &&
            (!video.buffered || video.buffered.length === 0)
          ) {
            if (allowNativeFallback && canVideoPlayNativeHls && !switchedToNativeHls) {
              switchToNativeVideoHls(
                triedCloudProxyFallback ? cloudFallbackProxiedUrl : proxiedUrl
              );
              return;
            }
            if (streamIndex + 1 < candidateStreams.length) {
              cleanupHls();
              setStreamIndex((prev) => prev + 1);
              return;
            }
          }
        }, 12000);
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, syncTracks);
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, syncTracks);

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled) return;
        if (!data.fatal) {
          if (
            data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
            data.details === Hls.ErrorDetails.BUFFER_NUDGE_ON_STALL
          ) {
            // Never call hls.startLoad() while a live .ts fragment is actively streaming/parsing:
            // hls.startLoad() triggers streamController.stopLoad() and aborts the in-flight .ts segment (net::ERR_ABORTED),
            // causing 6-12s black-screen startup delays and rebuffer loops on Netlify/cloud proxy streams.
            const sc = (
              hls as unknown as {
                streamController?: { state?: string; fragCurrent?: unknown };
              }
            ).streamController;
            const isActivelyLoadingFrag =
              Boolean(sc?.fragCurrent) ||
              sc?.state === 'FRAG_LOADING' ||
              sc?.state === 'PARSING' ||
              Date.now() - lastFragActivityMs < 12000;
            if (!isActivelyLoadingFrag) {
              hls.startLoad();
            }
            if (video.paused && !userPausedTvRef.current) {
              void safeAutoPlay();
            }
          }
          return;
        }
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (!triedCloudProxyFallback && proxiedUrl !== cloudFallbackProxiedUrl) {
            triedCloudProxyFallback = true;
            hls.loadSource(cloudFallbackProxiedUrl);
            hls.startLoad();
            return;
          }
          if (networkRetryCount < 3) {
            networkRetryCount += 1;
            if (networkRetryCount >= 2) {
              // Fresh manifest reload recovers 1-2h IPTV upstream session rotations on the exact same paid channel
              hls.loadSource(
                triedCloudProxyFallback ? cloudFallbackProxiedUrl : proxiedUrl
              );
            }
            hls.startLoad();
            return;
          }
          if (
            !triedDirectFallback &&
            canTryDirectHttp &&
            !/(rossteleccom\.net|iedem\.com|jmeekos\.com)/i.test(directUrl)
          ) {
            triedDirectFallback = true;
            hls.loadSource(directUrl);
            hls.startLoad();
            return;
          }
        }
        if (
          data.type === Hls.ErrorTypes.MEDIA_ERROR &&
          mediaRecoveryCount < 3
        ) {
          mediaRecoveryCount += 1;
          if (mediaRecoveryCount === 2) {
            hls.swapAudioCodec();
          }
          hls.recoverMediaError();
          void safeAutoPlay();
          return;
        }
        if (allowNativeFallback && canVideoPlayNativeHls && !switchedToNativeHls) {
          switchToNativeVideoHls(
            triedCloudProxyFallback ? cloudFallbackProxiedUrl : proxiedUrl
          );
          return;
        }
        if (streamIndex + 1 < candidateStreams.length) {
          cleanupHls();
          setStreamIndex((prev) => prev + 1);
          return;
        }
        cleanupHls();
        setVideoStatus('error');
      });
    };

    const startPlayback = async () => {
      try {
        // Direct MP4 / WebM / MKV VOD file support
        if (/\.(mp4|webm|mkv|avi|mov)(\?.*)?$/i.test(directUrl)) {
          video.src = directUrl;
          await safeAutoPlay();
          return;
        }

        if (cancelled) return;

        // On Apple Safari (macOS Safari + iOS/iPadOS Safari & CriOS), prefer native AVFoundation HLS
        // (<video src>) over Hls.js ManagedMediaSource so MPEG-TS live streams decode in hardware without hanging,
        // with automatic QNAP bridge -> filmio.my cloud proxy failover and hls.js fallback if needed.
        if (preferNativeAppleHls) {
          switchToNativeVideoHls(
            proxiedUrl,
            Hls.isSupported()
              ? () => startHlsJsPlayback(cloudFallbackProxiedUrl, false)
              : undefined
          );
          return;
        }

        if (Hls.isSupported()) {
          startHlsJsPlayback(proxiedUrl, canVideoPlayNativeHls);
          return;
        }

        // Native HLS fallback (Safari / Smart TV WebKit)
        switchToNativeVideoHls(proxiedUrl);
      } catch {
        if (!cancelled) {
          setVideoStatus('error');
        }
      }
    };

    void startPlayback();

    return () => {
      cancelled = true;
      video.onloadedmetadata = null;
      video.onerror = null;
      cleanupHls();
      video.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentTvChannel?.id,
    currentTvChannel?.url,
    activeArchiveProg?.start,
    activeArchiveProg?.stop,
    archiveSeekOffsetSec,
    streamIndex,
    reloadCount,
  ]);

  const [tvFitMode, setTvFitMode] = useState<VideoFitMode>(() =>
    loadPreferredVideoFitMode()
  );
  const userPausedTvRef = useRef<boolean>(false);

  const cycleTvFitMode = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    wakeTvOsd();
    setTvFitMode((prev) => {
      const next: VideoFitMode =
        prev === 'contain' ? 'cinema' : prev === 'cinema' ? 'cover' : 'contain';
      savePreferredVideoFitMode(next);
      return next;
    });
  };

  useEffect(() => {
    const onCarModeChanged = (ev: Event) => {
      const enabled = Boolean((ev as CustomEvent<{ enabled?: boolean }>).detail?.enabled);
      if (enabled) {
        setTvFitMode('cover');
      }
    };
    window.addEventListener('aether:car-mode-change', onCarModeChanged);
    return () =>
      window.removeEventListener('aether:car-mode-change', onCarModeChanged);
  }, []);

  // Apple CarPlay Now Playing + Mercedes GLE Steering-Wheel Channel Switching (⏮ / ⏭)
  useEffect(() => {
    if (!currentTvChannel) {
      releasePlaybackWakeLock('tv');
      releaseMediaSession('tv');
      return;
    }
    userPausedTvRef.current = false;
    acquirePlaybackWakeLock('tv');
    const chLogo =
      !currentTvChannel.logo ||
        /imgur\.com|wikia\.nocookie\.net/i.test(currentTvChannel.logo)
        ? epg?.icon || currentTvChannel.logo
        : currentTvChannel.logo;
    const showSubtitle = activeArchiveProg?.title
      ? `[Arhivă] ${activeArchiveProg.title}`
      : epg?.now?.title ||
      (currentTvChannel.group &&
        currentTvChannel.group.toLowerCase() !== 'undefined'
        ? currentTvChannel.group
        : 'TV Live');

    claimMediaSession(
      'tv',
      {
        title: currentTvChannel.name,
        artist: showSubtitle,
        album: 'Filmio TV Live',
        artworkUrl: chLogo || '/apple-touch-icon.png',
      },
      {
        onPlay: () => {
          userPausedTvRef.current = false;
          acquirePlaybackWakeLock('tv');
          videoRef.current?.play().catch(() => { });
          setVideoStatus('playing');
        },
        onPause: () => {
          userPausedTvRef.current = true;
          releasePlaybackWakeLock('tv');
          videoRef.current?.pause();
        },
        onStop: () => {
          userPausedTvRef.current = true;
          releasePlaybackWakeLock('tv');
          closeTvPlayer();
        },
        onPrev: () => {
          playPreviousTvChannel();
        },
        onNext: () => {
          playNextTvChannel();
        },
        onSeekBackward: null,
        onSeekForward: null,
        onSeekTo: null,
      }
    );
    updateMediaSessionPlaybackState(
      'tv',
      videoStatus === 'playing' ? 'playing' : 'paused'
    );
  }, [
    currentTvChannel,
    epg?.icon,
    epg?.now?.title,
    activeArchiveProg?.title,
    videoStatus,
    closeTvPlayer,
    playPreviousTvChannel,
    playNextTvChannel,
  ]);

  useEffect(() => {
    return () => {
      releasePlaybackWakeLock('tv');
      releaseMediaSession('tv');
    };
  }, []);

  // iOS CarPlay Lock-Screen / Waze Background Audio Continuity Guard for Live TV
  useEffect(() => {
    if (
      !currentTvChannel ||
      typeof document === 'undefined' ||
      typeof navigator === 'undefined'
    ) {
      return;
    }
    const isIosDevice = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    if (!isIosDevice) return;
    let timer: number | null = null;
    const onVisChange = () => {
      if (document.hidden && !userPausedTvRef.current) {
        timer = window.setTimeout(() => {
          const v = videoRef.current;
          if (v && v.paused && !userPausedTvRef.current) {
            v.play().catch(() => { });
          }
        }, 180);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [currentTvChannel]);

  if (!currentTvChannel) return null;

  const isFavorite = favoriteTvChannels.some(
    (c) => c.id === currentTvChannel.id
  );

  const effectiveLogo =
    !currentTvChannel.logo ||
      /imgur\.com|wikia\.nocookie\.net/i.test(currentTvChannel.logo)
      ? epg?.icon || currentTvChannel.logo
      : currentTvChannel.logo;

  const displayGroup =
    currentTvChannel.group &&
      currentTvChannel.group.toLowerCase() !== 'undefined'
      ? currentTvChannel.group
      : 'General';

  const handleTriggerTvAirPlay = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    wakeTvOsd();
    const vid = videoRef.current as
      | (HTMLVideoElement & {
        webkitShowPlaybackTargetPicker?: () => void;
        remote?: { prompt?: () => Promise<void> };
      })
      | null;
    if (!vid) return;
    try {
      vid.disableRemotePlayback = false;
      vid.setAttribute('x-webkit-airplay', 'allow');
    } catch {
      // ignore
    }
    if (typeof vid.webkitShowPlaybackTargetPicker === 'function') {
      try {
        vid.webkitShowPlaybackTargetPicker();
        return;
      } catch {
        // fallback below
      }
    }
    if (vid.remote && typeof vid.remote.prompt === 'function') {
      void vid.remote.prompt().catch(() => { });
    }
  };

  const handleFullscreen = () => {
    const container = videoContainerRef.current as
      | (HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      })
      | null;
    const vid = videoRef.current as
      | (HTMLVideoElement & {
        webkitEnterFullscreen?: () => void;
        webkitExitFullscreen?: () => void;
        webkitDisplayingFullscreen?: boolean;
      })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    if (
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      vid?.webkitDisplayingFullscreen
    ) {
      if (doc.exitFullscreen) {
        void doc.exitFullscreen().catch(() => { });
      } else if (doc.webkitExitFullscreen) {
        void doc.webkitExitFullscreen();
      } else if (vid?.webkitExitFullscreen) {
        try {
          vid.webkitExitFullscreen();
        } catch {
          // ignore
        }
      }
      exitTvFullMode();
      return;
    }

    const fsTarget =
      (typeof document !== 'undefined'
        ? (document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        })
        : null) || container;
    const reqFs =
      fsTarget?.requestFullscreen?.bind(fsTarget) ||
      fsTarget?.webkitRequestFullscreen?.bind(fsTarget);

    if (reqFs) {
      Promise.resolve(reqFs())
        .then(() => {
          enterTvFullMode();
        })
        .catch(() => {
          if (effectiveTvFullMode) {
            exitTvFullMode();
          } else {
            enterTvFullMode();
          }
        });
      return;
    }

    if (effectiveTvFullMode) {
      exitTvFullMode();
    } else {
      enterTvFullMode();
    }
  };

  const handlePip = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (video.requestPictureInPicture) {
        await video.requestPictureInPicture();
      }
    } catch {
      // PiP not supported or not ready
    }
  };

  const handleAudioTrackChange = (trackIdx: number) => {
    setActiveAudioTrack(trackIdx);
    const picked = audioTracks[trackIdx];
    if (picked) {
      saveActiveProfileMediaPrefs({
        defaultAudioPref: inferAudioPrefFromTrackName(
          `${picked.name} ${picked.lang || ''}`
        ),
      });
    }
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackIdx;
    }
    const video = videoRef.current as
      | (HTMLVideoElement & {
        audioTracks?: ArrayLike<{ enabled: boolean }>;
      })
      | null;
    if (video?.audioTracks) {
      for (let i = 0; i < video.audioTracks.length; i += 1) {
        video.audioTracks[i].enabled = i === trackIdx;
      }
    }
  };

  const handleSubtitleTrackChange = (trackIdx: number) => {
    if (trackIdx === -98) {
      setIsOnlineSubFinderOpen(true);
      return;
    }
    if (trackIdx === -99) {
      subFileInputRef.current?.click();
      return;
    }
    setActiveSubtitleTrack(trackIdx);
    const video = videoRef.current;

    if (trackIdx === 999) {
      // Custom uploaded .SRT / .VTT track
      if (hlsRef.current) {
        hlsRef.current.subtitleDisplay = false;
        hlsRef.current.subtitleTrack = -1;
      }
      if (video) {
        for (let i = 0; i < video.textTracks.length; i += 1) {
          video.textTracks[i].mode = 'showing';
        }
      }
      return;
    }

    if (hlsRef.current) {
      hlsRef.current.subtitleDisplay = trackIdx >= 0;
      hlsRef.current.subtitleTrack = trackIdx;
    }
    if (video) {
      for (let i = 0; i < video.textTracks.length; i += 1) {
        video.textTracks[i].mode = trackIdx >= 0 ? 'showing' : 'disabled';
      }
    }
  };

  const handleUploadSubtitleFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rawText = await file.text();
      const vttContent = file.name.toLowerCase().endsWith('.srt')
        ? convertSrtToVtt(rawText)
        : rawText;
      if (customSubtitleUrl) {
        URL.revokeObjectURL(customSubtitleUrl);
      }
      const blobUrl = URL.createObjectURL(
        new Blob([vttContent], { type: 'text/vtt;charset=utf-8' })
      );
      setCustomSubtitleUrl(blobUrl);
      setCustomSubtitleName(file.name.replace(/\.(srt|vtt)$/i, ''));
      setActiveSubtitleTrack(999);

      // Enable the custom text track on the <video> element
      setTimeout(() => {
        const video = videoRef.current;
        if (!video) return;
        for (let i = 0; i < video.textTracks.length; i += 1) {
          video.textTracks[i].mode = 'showing';
        }
      }, 150);
    } catch {
      // ignore invalid file
    } finally {
      e.target.value = '';
    }
  };

  const showSideColumn = isMobilePhone
    ? !effectiveTvFullMode && !isOsdOverlayOpen
    : !effectiveTvFullMode && isSidePanelOpen && !isOsdOverlayOpen;

  return (
    <div
      id="aether-tv-player-modal"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      data-full-mode={
        effectiveTvFullMode || (inlineEmbeddedMode && isSplitFullscreen)
          ? 'true'
          : 'false'
      }
      data-osd-visible={isTvOsdVisible ? 'true' : 'false'}
      data-osd-overlay={isOsdOverlayOpen ? 'true' : 'false'}
      aria-label={currentTvChannel.name}
      onMouseMove={() => {
        if (effectiveTvFullMode) wakeTvOsd();
      }}
      onTouchStart={() => {
        if (effectiveTvFullMode) wakeTvOsd();
      }}
      onKeyDown={() => {
        if (effectiveTvFullMode) wakeTvOsd();
      }}
      onClick={(e) => {
        if (
          e.target === dialogRef.current &&
          !effectiveTvFullMode &&
          !inlineEmbeddedMode
        ) {
          closeTvPlayer();
        }
      }}
      style={
        effectiveTvFullMode
          ? isMobilePhone
            ? {
              height: 'var(--ios-pwa-app-height, 100vh)',
              minHeight: 'var(--ios-pwa-app-height, 100vh)',
              maxHeight: 'var(--ios-pwa-app-height, 100vh)',
            }
            : {
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              width: '100%',
              height: '100%',
            }
          : undefined
      }
      data-tv-inline-shell={inlineEmbeddedMode && !effectiveTvFullMode && !isSplitFullscreen ? 'true' : undefined}
      className={
        effectiveTvFullMode
          ? 'fixed inset-0 z-[190] m-0 w-full h-full max-w-none max-h-none rounded-none bg-black text-zinc-100 border-0 shadow-2xl p-0 overflow-hidden flex flex-col'
          : inlineEmbeddedMode && isSplitFullscreen
            ? 'fixed inset-0 z-[190] m-0 w-full h-[100vh] max-w-none max-h-none rounded-none bg-[#090d16] text-zinc-100 border-0 shadow-2xl p-0 overflow-hidden'
            : inlineEmbeddedMode
              ? 'relative w-full h-[calc(100vh-7.75rem)] md:h-[calc(100vh-5.25rem)] min-h-[420px] flex flex-col overflow-hidden rounded-2xl bg-[#090d16] text-zinc-100 border border-white/15 shadow-2xl'
              : 'fixed inset-0 z-[190] w-full max-w-[100vw] bg-slate-950/85 backdrop-blur-md flex items-start sm:items-center justify-center p-0 sm:p-3 overflow-y-auto overflow-x-hidden overscroll-x-none no-scrollbar'
      }
    >
      <div
        className={
          effectiveTvFullMode
            ? 'relative flex flex-col flex-1 min-h-0 w-full h-full overflow-hidden bg-black'
            : inlineEmbeddedMode && isSplitFullscreen
              ? 'relative flex flex-col w-full h-full overflow-hidden bg-[#090d16]'
              : inlineEmbeddedMode
                ? 'relative flex flex-col w-full h-full flex-1 min-h-0 overflow-hidden bg-[#090d16]'
                : 'mx-auto m-0 sm:my-auto w-screen h-[100vh] sm:h-auto sm:w-[96vw] max-w-[1440px] rounded-none sm:rounded-3xl bg-[#090d16] text-zinc-100 border-0 sm:border sm:border-zinc-800 shadow-2xl flex flex-col max-h-none sm:max-h-[94vh] overflow-hidden'
        }
      >
        {/* Top bar — Normal Web Mode only (Smart TV Full Mode uses authentic Smart IPTV Bottom Info Banner & OK Channel List OSD) */}
        {!effectiveTvFullMode && (
          <div
            style={
              !inlineEmbeddedMode
                ? {
                  paddingTop:
                    'max(0.375rem, calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.25rem))',
                  paddingLeft:
                    'max(0.75rem, var(--safe-left, env(safe-area-inset-left, 0px)))',
                  paddingRight:
                    'max(0.75rem, var(--safe-right, env(safe-area-inset-right, 0px)))',
                }
                : undefined
            }
            className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 sm:py-2 bg-[#0b111e] border-b border-white/10"
          >
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <StationAvatar
                name={currentTvChannel.name}
                favicon={effectiveLogo}
                size="sm"
                isPlaying={false}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <h2 className="text-sm sm:text-lg font-bold text-white truncate">
                    {currentTvChannel.name}
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold rounded-full bg-rose-600 text-white shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    {currentTvChannel.resolution || 'LIVE'}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-zinc-300 flex items-center gap-1.5 truncate">
                  {currentTvChannel.countryCode && (
                    <span className="shrink-0">
                      {getCountryFlagEmoji(currentTvChannel.countryCode)}{' '}
                      {getLocalizedCountryName(
                        currentTvChannel.countryCode,
                        currentTvChannel.countryCode,
                        language
                      )}
                    </span>
                  )}
                  <span>•</span>
                  <span className="truncate">{displayGroup}</span>
                  {(activeArchiveProg?.title || epg?.now?.title) && (
                    <>
                      <span>•</span>
                      <span className="text-amber-300 font-semibold truncate">
                        {activeArchiveProg
                          ? `[ARHIVĂ] ${activeArchiveProg.title}`
                          : epg?.now?.title}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                data-tv-archive-btn="true"
                onClick={() => {
                  if (effectiveTvFullMode || !showSideColumn) {
                    setOsdViewMode('epg');
                    setIsOsdOverlayOpen(true);
                  } else {
                    setSidePanelTab((prev) =>
                      prev === 'archive' ? 'channels' : 'archive'
                    );
                  }
                }}
                title="Arhivă TV (7 zile)"
                aria-label="Arhivă TV"
                className={`min-w-[34px] min-h-[34px] sm:min-h-[40px] px-2 sm:px-3 flex items-center justify-center gap-1.5 rounded-full text-xs font-bold transition-all focus:outline-none focus:ring-4 focus:ring-white cursor-pointer ${activeArchiveProg || sidePanelTab === 'archive'
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-200 bg-zinc-800/80 hover:text-white hover:bg-amber-500/20'
                  }`}
              >
                <History className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Arhivă</span>
              </button>

              <button
                type="button"
                onClick={() => toggleFavoriteTvChannel(currentTvChannel)}
                aria-pressed={isFavorite}
                aria-label={format(
                  isFavorite ? t.favorites.removeFav : t.favorites.addFav,
                  { name: currentTvChannel.name }
                )}
                className={`min-w-[34px] min-h-[34px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-full transition-all focus:outline-none focus:ring-4 focus:ring-white ${isFavorite
                  ? 'text-rose-400 bg-rose-950/60 hover:bg-rose-950/90'
                  : 'text-zinc-300 bg-zinc-800/80 hover:text-white hover:bg-zinc-700'
                  }`}
              >
                <Heart
                  aria-hidden="true"
                  className={`w-4 h-4 sm:w-5 sm:h-5 ${isFavorite ? 'fill-current' : ''}`}
                />
              </button>

              <button
                type="button"
                data-tv-aspect-btn="true"
                onClick={cycleTvFitMode}
                title={
                  tvFitMode === 'cover'
                    ? 'Format Ecran: Ecran Plin 100% (Fără Margini) — Apasă pentru Original'
                    : tvFitMode === 'cinema'
                      ? 'Format Ecran: Zoom Cinema 21:9 — Apasă pentru Ecran Plin'
                      : 'Format Ecran: Original 16:9 — Apasă pentru Zoom / Ecran Plin GLE'
                }
                aria-label={
                  tvFitMode === 'cover'
                    ? 'Format Ecran Plin fără margini'
                    : tvFitMode === 'cinema'
                      ? 'Format Zoom Cinema 21:9'
                      : 'Schimbă formatul ecranului TV'
                }
                className={`min-w-[34px] min-h-[34px] sm:min-h-[40px] px-2 sm:px-2.5 flex items-center justify-center gap-1 rounded-full text-xs font-extrabold transition-all focus:outline-none focus:ring-4 focus:ring-white cursor-pointer ${tvFitMode !== 'contain'
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-200 bg-zinc-800/80 hover:text-white hover:bg-zinc-700'
                  }`}
              >
                <Expand className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline uppercase">
                  {tvFitMode === 'cover'
                    ? 'PLIN'
                    : tvFitMode === 'cinema'
                      ? '21:9'
                      : '16:9'}
                </span>
              </button>

              <button
                type="button"
                data-tv-airplay-btn="true"
                onClick={handleTriggerTvAirPlay}
                title="AirPlay / CarPlay Audio & TV"
                aria-label="AirPlay / Redare pe TV sau CarPlay"
                className="min-w-[34px] min-h-[34px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-full text-zinc-200 bg-zinc-800/80 hover:text-white hover:bg-blue-600 transition-all focus:outline-none focus:ring-4 focus:ring-white cursor-pointer"
              >
                <Airplay className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (
                    typeof window !== 'undefined' &&
                    isMobilePhone &&
                    !/iPhone|iPad|iPod/i.test(navigator.userAgent)
                  ) {
                    handleFullscreen();
                    return;
                  }
                  enterTvFullMode();
                }}
                aria-label="Full Mode TV"
                title="Ecran Complet (Player Nativ pe Mobil / Full Mode pe TV)"
                className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-full text-zinc-200 bg-zinc-800/80 hover:text-white hover:bg-blue-600 transition-all focus:outline-none focus:ring-4 focus:ring-white cursor-pointer touch-manipulation"
              >
                <Maximize className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
              </button>

              {!inlineEmbeddedMode && (
                <button
                  type="button"
                  onClick={closeTvPlayer}
                  aria-label={t.tv.closeTvPlayer}
                  className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-full text-zinc-200 bg-zinc-800/90 hover:text-white hover:bg-rose-600 transition-all focus:outline-none focus:ring-4 focus:ring-white focus:bg-rose-600 touch-manipulation"
                >
                  <X className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Catch-up / TV Archive Playback Banner */}
        {activeArchiveProg && (!effectiveTvFullMode || isTvOsdVisible) && (
          <div className="shrink-0 px-3 sm:px-6 py-2 bg-amber-950/90 border-b border-amber-600/60 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[11px] font-extrabold uppercase tracking-wider shrink-0">
                ARHIVĂ TV (CATCH-UP)
              </span>
              <span className="text-xs sm:text-sm font-bold text-amber-200 truncate">
                {activeArchiveProg.title}
              </span>
              <span className="text-xs text-amber-300/90 tabular-nums shrink-0">
                • {formatEpgDayLabel(getEpgDayKey(activeArchiveProg.start))}{' '}
                ({formatEpgTime(activeArchiveProg.start)} –{' '}
                {formatEpgTime(activeArchiveProg.stop)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveArchiveProg(null);
                setStreamIndex(0);
              }}
              className="min-h-[30px] px-3.5 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
              <span>Înapoi la LIVE</span>
            </button>
          </div>
        )}

        {/* SMART BODY: Sticky Video + Compact EPG on Top + Full-Height Scrollable Channel List on Mobile (<1024px) | Strict 2/3 Left + 1/3 Right Flex-Row on Desktop/TV */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col lg:flex-row w-full h-full">
          {/* LEFT COLUMN (2/3 of screen on Desktop/TV; full height in Full Mode across all viewports) */}
          <div
            className={`${showSideColumn
              ? 'shrink-0 lg:w-2/3 xl:w-2/3 lg:h-full lg:flex-1 lg:shrink lg:min-h-0 lg:overflow-hidden bg-[#090d16]'
              : 'w-full h-full flex-1 min-h-0 overflow-hidden bg-black'
              } flex flex-col no-scrollbar`}
          >
            {/* Video Area (Full height in TV Full Mode, or flex-1 above compact EPG in Split-View so EPG + Upcoming Shows are never pushed off screen) */}
            <div
              ref={videoContainerRef}
              style={effectiveTvFullMode ? { height: '100%', minHeight: 0 } : undefined}
              className={`group/video relative w-full bg-black flex items-center justify-center overflow-hidden ${effectiveTvFullMode
                ? 'h-full flex-1 min-h-0'
                : 'aspect-video shrink-0 lg:aspect-auto lg:flex-1 lg:min-h-0'
                }`}
            >
              <style>{`
                #aether-tv-player-modal video::cue {
                  font-size: ${profileSubFontPx}px !important;
                  font-weight: 800 !important;
                  color: #ffffff !important;
                  background-color: rgba(0, 0, 0, 0.78) !important;
                  text-shadow: 0 2px 4px rgba(0,0,0,0.95) !important;
                }
              `}</style>
              <video
                ref={videoRef}
                controls={false}
                playsInline
                webkit-playsinline="true"
                {...({ 'x-webkit-airplay': 'allow' } as Record<string, string>)}
                autoPlay
                onClick={() => {
                  if (effectiveTvFullMode) {
                    setOsdViewMode('channels');
                    setIsOsdOverlayOpen(true);
                  } else {
                    enterTvFullMode();
                  }
                }}
                onCanPlay={(e) => {
                  setVideoStatus('playing');
                  const vid = e.currentTarget;
                  if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                    setVideoResolution(`${vid.videoWidth}x${vid.videoHeight}`);
                  }
                }}
                onPlaying={(e) => {
                  setVideoStatus('playing');
                  const vid = e.currentTarget;
                  if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                    setVideoResolution(`${vid.videoWidth}x${vid.videoHeight}`);
                  }
                }}
                onLoadedData={(e) => {
                  setVideoStatus('playing');
                  const vid = e.currentTarget;
                  if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                    setVideoResolution(`${vid.videoWidth}x${vid.videoHeight}`);
                  }
                }}
                onVolumeChange={(e) => {
                  if (!e.currentTarget.muted && isAutoMuted) {
                    setIsAutoMuted(false);
                  }
                }}
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                    setVideoResolution(`${vid.videoWidth}x${vid.videoHeight}`);
                  }
                  if (!currentTvChannel?.url || !Number.isFinite(vid.duration) || vid.duration <= 90) return;
                  try {
                    const raw = localStorage.getItem('aether_native_video_progress_v1');
                    const map = raw ? JSON.parse(raw) : {};
                    const savedTime = Number(map[currentTvChannel.url]);
                    if (Number.isFinite(savedTime) && savedTime > 5 && savedTime < vid.duration - 15) {
                      vid.currentTime = savedTime;
                    }
                  } catch {
                    // ignore storage errors
                  }
                }}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  if (videoStatus === 'loading' && !vid.paused && vid.currentTime > 0.15) {
                    setVideoStatus('playing');
                  }
                  if (vid.videoWidth > 0 && vid.videoHeight > 0 && !videoResolution) {
                    setVideoResolution(`${vid.videoWidth}x${vid.videoHeight}`);
                  }
                  if (activeArchiveProg) {
                    const cur = Math.max(0, Math.floor(vid.currentTime || 0));
                    setArchiveVideoTimeSec((prev) => (prev !== cur ? cur : prev));
                  }
                  if (!currentTvChannel?.url || !Number.isFinite(vid.duration) || vid.duration <= 90) return;
                  if (vid.currentTime < 5) return;
                  try {
                    const raw = localStorage.getItem('aether_native_video_progress_v1');
                    const map = raw ? JSON.parse(raw) : {};
                    if (vid.currentTime >= vid.duration - 15) {
                      delete map[currentTvChannel.url];
                    } else {
                      map[currentTvChannel.url] = Math.floor(vid.currentTime);
                    }
                    localStorage.setItem('aether_native_video_progress_v1', JSON.stringify(map));
                  } catch {
                    // ignore storage errors
                  }
                }}
                className={`w-full h-full ${tvFitMode === 'cover'
                  ? 'object-cover object-[50%_28%]'
                  : tvFitMode === 'cinema'
                    ? (() => {
                      const [rw, rh] = (videoResolution || '')
                        .split('x')
                        .map(Number);
                      return resolveCinemaFitClass(
                        rw || videoRef.current?.videoWidth,
                        rh || videoRef.current?.videoHeight
                      );
                    })()
                    : 'object-contain'
                  } bg-black`}
              >
                {customSubtitleUrl && (
                  <track
                    key={customSubtitleUrl}
                    kind="subtitles"
                    src={customSubtitleUrl}
                    srcLang={language}
                    label={customSubtitleName || 'Subtitrare externă'}
                    default
                  />
                )}
              </video>

              {/* Unmute banner ONLY if browser genuinely forced muted autoplay AND video frames are playing */}
              {isAutoMuted && videoStatus === 'playing' && Boolean(videoResolution) && (
                <button
                  type="button"
                  onClick={() => {
                    const v = videoRef.current;
                    if (v) {
                      v.muted = false;
                      v.volume = 1;
                      setIsAutoMuted(false);
                    }
                  }}
                  style={{
                    top: isMobilePhone ? 'calc(56px + var(--safe-top, 0px))' : '56px',
                  }}
                  className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-2xl animate-pulse cursor-pointer"
                >
                  <VolumeX className="w-4 h-4" />
                  <span>Sunet oprit de browser — Apasă OK pentru Sunet</span>
                </button>
              )}

              {/* Focusable TV Remote Surface when watching fullscreen Live TV (captures OK/Enter on all Smart TV browsers) */}
              {effectiveTvFullMode && !isOsdOverlayOpen && (
                <button
                  ref={liveSurfaceBtnRef}
                  type="button"
                  aria-label="Deschide Lista de Canale Smart IPTV (OK)"
                  onClick={() => {
                    if (Date.now() - osdClosedAtRef.current < 320) return;
                    if (videoRef.current && videoRef.current.muted) {
                      videoRef.current.muted = false;
                      setIsAutoMuted(false);
                    }
                    if (isMobilePhone && !isTvOsdVisible) {
                      wakeTvOsd();
                      return;
                    }
                    setOsdViewMode('channels');
                    setIsOsdOverlayOpen(true);
                  }}
                  style={{
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    bottom: 0,
                    left: 0,
                    zIndex: 20,
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    cursor: 'pointer',
                  }}
                />
              )}

              {/* Top-Right Exit Full Mode Pill (shown when OSD is awake in Full Mode) */}
              {effectiveTvFullMode &&
                isTvOsdVisible &&
                videoStatus !== 'loading' &&
                !isOsdOverlayOpen && (
                  <div
                    style={{
                      position: 'fixed',
                      top: isMobilePhone
                        ? 'calc(12px + var(--safe-top, 0px))'
                        : '28px',
                      right: isMobilePhone
                        ? 'calc(12px + var(--safe-right, 0px))'
                        : '24px',
                      left: isMobilePhone
                        ? 'calc(12px + var(--safe-left, 0px))'
                        : 'auto',
                      bottom: 'auto',
                      zIndex: 210,
                    }}
                    className="fixed top-3 sm:top-7 right-3 sm:right-6 z-[210] flex items-center justify-end gap-1.5 sm:gap-2"
                  >
                    <button
                      type="button"
                      data-tv-fullmode-aspect-btn="true"
                      onClick={cycleTvFitMode}
                      aria-label="Schimbă formatul ecranului (Original / Zoom Cinema / Ecran Plin)"
                      style={{
                        backgroundColor:
                          tvFitMode !== 'contain'
                            ? 'rgba(37, 99, 235, 0.92)'
                            : 'rgba(10, 15, 28, 0.88)',
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold text-zinc-100 hover:text-white backdrop-blur-xl shadow-2xl inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Expand className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {tvFitMode === 'cover'
                          ? 'Ecran Plin 100%'
                          : tvFitMode === 'cinema'
                            ? 'Zoom 21:9'
                            : 'Format 16:9'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTriggerTvAirPlay}
                      aria-label="AirPlay / Redare pe TV sau CarPlay"
                      style={{
                        backgroundColor: 'rgba(10, 15, 28, 0.88)',
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                      }}
                      className="min-w-[40px] min-h-[40px] p-2 rounded-full text-zinc-100 hover:text-white hover:bg-slate-800/95 backdrop-blur-xl shadow-2xl inline-flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Airplay className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onTouchStart={(e) => {
                        wakeTvOsd();
                        const pt = e.touches?.[0];
                        if (pt) {
                          tvBackTouchRef.current = { x: pt.clientX, y: pt.clientY };
                        }
                      }}
                      onTouchEnd={(e) => {
                        const start = tvBackTouchRef.current;
                        tvBackTouchRef.current = null;
                        const pt = e.changedTouches?.[0];
                        if (
                          start &&
                          pt &&
                          (Math.abs(pt.clientX - start.x) > 20 ||
                            Math.abs(pt.clientY - start.y) > 20)
                        ) {
                          return;
                        }
                        e.preventDefault();
                        e.stopPropagation();
                        exitTvFullMode();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        exitTvFullMode();
                      }}
                      style={{
                        backgroundColor: 'rgba(10, 15, 28, 0.88)',
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                      }}
                      className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold text-zinc-100 hover:text-white hover:bg-slate-800/95 backdrop-blur-xl shadow-2xl inline-flex items-center gap-2 cursor-pointer touch-manipulation transition-colors"
                    >
                      <span>← Înapoi</span>
                    </button>
                  </div>
                )}

              {/* Smart IPTV Bottom Info Banner (shows IMMEDIATELY on channel switch, even while first frame decodes) */}
              {effectiveTvFullMode &&
                isTvOsdVisible &&
                !isOsdOverlayOpen && (
                  <div
                    data-tv-fullscreen-osd-bar="true"
                    onClick={() => {
                      if (Date.now() - osdClosedAtRef.current < 320) return;
                      setOsdViewMode('channels');
                      setIsOsdOverlayOpen(true);
                    }}
                    style={{
                      position: 'fixed',
                      top: 'auto',
                      bottom: isMobilePhone
                        ? 'calc(12px + var(--safe-bottom, 0px))'
                        : '56px',
                      left: isMobilePhone
                        ? 'calc(12px + var(--safe-left, 0px))'
                        : '36px',
                      right: isMobilePhone
                        ? 'calc(12px + var(--safe-right, 0px))'
                        : '36px',
                      zIndex: 210,
                      backgroundColor: 'rgba(10, 15, 28, 0.93)',
                      border: '1px solid rgba(148, 163, 184, 0.26)',
                      borderRadius: isMobilePhone ? '20px' : '28px',
                      boxShadow: '0 28px 72px rgba(0, 0, 0, 0.86)',
                    }}
                    className="fixed bottom-3 sm:bottom-14 inset-x-3 sm:inset-x-9 z-[210] rounded-2xl sm:rounded-3xl backdrop-blur-2xl shadow-2xl overflow-hidden cursor-pointer select-none"
                  >
                    {/* Top Edge Full-Width EPG / Archive Progress Line (clickable to seek when playing from Archive) */}
                    <div
                      onClick={
                        activeArchiveProg ? handleSeekArchiveProgress : undefined
                      }
                      title={
                        activeArchiveProg
                          ? 'Click pe bară pentru a derula emisiunea din Arhivă'
                          : undefined
                      }
                      className={`w-full ${
                        activeArchiveProg
                          ? 'h-3 cursor-pointer'
                          : isMobilePhone
                            ? 'h-1.5'
                            : 'h-3'
                      } bg-white/15 overflow-hidden`}
                    >
                      <div
                        className={`h-full transition-all duration-300 ${activeArchiveProg ? 'bg-[#f59e0b]' : 'bg-[#38bdf8]'
                          }`}
                        style={{
                          width: `${activeArchiveProg
                            ? archiveProgressPct
                            : epg?.now
                              ? epgStats.progress
                              : 100
                            }%`,
                        }}
                      />
                    </div>

                    {isMobilePhone ? (
                      <div className="px-4 py-3.5 space-y-1.5">
                        {/* Mobile Row 1: # + Fav + Channel Name | Resolution + Clock */}
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center min-w-0">
                            <span className="text-sm font-extrabold text-zinc-400 mr-2 shrink-0 tabular-nums">
                              {Math.max(
                                1,
                                tvQueue.findIndex(
                                  (c) => c.id === currentTvChannel.id
                                ) + 1
                              )}
                            </span>
                            {isFavorite && (
                              <span
                                className="text-amber-400 text-sm mr-1.5 shrink-0"
                                aria-hidden="true"
                              >
                                ★
                              </span>
                            )}
                            <span className="text-base font-extrabold text-white truncate">
                              {currentTvChannel.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold text-sky-400 shrink-0 tabular-nums">
                              {videoResolution ||
                                currentTvChannel.resolution ||
                                '1920x1080'}
                            </span>
                            <span className="text-sm font-bold text-zinc-200 tabular-nums shrink-0">
                              {new Date().toLocaleTimeString('ro-RO', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        {/* Mobile Row 2: Current EPG/Archive Time & Title | Remaining Time */}
                        {(activeArchiveProg || epg?.now) && (
                          <div className="flex items-center justify-between gap-2 text-sm text-zinc-300 min-w-0">
                            <span className="truncate">
                              <span className="tabular-nums text-zinc-400 mr-1.5">
                                {activeArchiveProg
                                  ? `${formatEpgTime(activeArchiveProg.start)}–${formatEpgTime(activeArchiveProg.stop)}`
                                  : epg?.now
                                    ? `${formatEpgTime(epg.now.start)}–${formatEpgTime(epg.now.stop)}`
                                    : ''}
                              </span>
                              <span className="font-semibold text-zinc-100">
                                {activeArchiveProg
                                  ? `[ARHIVĂ] ${activeArchiveProg.title}`
                                  : epg?.now?.title || ''}
                              </span>
                            </span>
                            <span
                              className={`shrink-0 font-semibold tabular-nums ${
                                activeArchiveProg
                                  ? 'text-amber-300'
                                  : 'text-sky-300'
                              }`}
                            >
                              {activeArchiveProg
                                ? `${formatArchiveClock(archiveElapsedSec)} / ${formatArchiveClock(archiveTotalSec)}`
                                : epg?.now
                                  ? `încă ${epgStats.remainingMin}m`
                                  : ''}
                            </span>
                          </div>
                        )}
                        {/* Mobile Row 3: Next EPG Programme + Countdown */}
                        {(() => {
                          const nextMobProg = activeArchiveProg
                            ? archiveNextProgrammes[0]
                            : epg?.upcoming?.[0];
                          if (!nextMobProg) return null;
                          const startsInMin = Math.max(
                            1,
                            Math.ceil((nextMobProg.start - Date.now()) / 60000)
                          );
                          const startsInLabel =
                            startsInMin >= 60
                              ? `${Math.floor(startsInMin / 60)}h ${startsInMin % 60 > 0 ? `${startsInMin % 60}m` : ''}`.trim()
                              : `${startsInMin} min`;
                          return (
                            <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 min-w-0">
                              <span className="truncate">
                                <span className="text-sky-400 font-bold mr-1">Urmează:</span>
                                <span className="tabular-nums mr-1.5">
                                  {formatEpgTime(nextMobProg.start)}
                                </span>
                                <span className="text-zinc-200 font-medium">
                                  {nextMobProg.title}
                                </span>
                              </span>
                              {!activeArchiveProg && (
                                <span className="shrink-0 font-bold text-amber-300 tabular-nums">
                                  în {startsInLabel}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    ) : (() => {
                      const isLargeTv =
                        typeof window !== 'undefined' && window.innerWidth >= 1500;
                      const fmtMins = (mins: number) => {
                        const m = Math.max(1, Math.round(mins));
                        if (m >= 60) {
                          const h = Math.floor(m / 60);
                          const rem = m % 60;
                          return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
                        }
                        return `${m} min`;
                      };
                      const nextProg = activeArchiveProg
                        ? archiveNextProgrammes[0]
                        : epg?.upcoming?.[0];
                      const nextStartsInMin = nextProg
                        ? Math.max(1, Math.ceil((nextProg.start - Date.now()) / 60000))
                        : 0;
                      const timeColW = isLargeTv ? '220px' : '182px';
                      const rightMetaColW = isLargeTv ? '215px' : '172px';
                      return (
                      <div
                        style={{
                          display: 'table',
                          tableLayout: 'fixed',
                          width: '100%',
                          padding: isLargeTv ? '30px 42px' : '24px 32px',
                        }}
                      >
                        {/* Left (27%): Channel Number + Favorite Star + Channel Name */}
                        <div
                          style={{
                            display: 'table-cell',
                            width: '27%',
                            verticalAlign: 'middle',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            paddingRight: '26px',
                          }}
                        >
                          <span
                            style={{
                              fontSize: isLargeTv ? '42px' : '34px',
                              fontWeight: 800,
                              color: '#ffffff',
                              marginRight: '14px',
                              verticalAlign: 'middle',
                            }}
                          >
                            {Math.max(
                              1,
                              tvQueue.findIndex(
                                (c) => c.id === currentTvChannel.id
                              ) + 1
                            )}
                          </span>
                          {isFavorite && (
                            <span
                              style={{
                                color: '#fbbf24',
                                fontSize: isLargeTv ? '30px' : '24px',
                                marginRight: '10px',
                                verticalAlign: 'middle',
                              }}
                              aria-hidden="true"
                            >
                              ★
                            </span>
                          )}
                          <span
                            style={{
                              fontSize: isLargeTv ? '38px' : '30px',
                              fontWeight: 800,
                              color: '#ffffff',
                              verticalAlign: 'middle',
                            }}
                          >
                            {currentTvChannel.name}
                          </span>
                        </div>

                        {/* Center (57%): Now Playing & Next EPG Programmes with exact countdown */}
                        <div
                          style={{
                            display: 'table-cell',
                            width: '57%',
                            verticalAlign: 'middle',
                            paddingRight: '26px',
                          }}
                        >
                          {/* Row 1: Current Programme */}
                          <div
                            style={{
                              display: 'table',
                              tableLayout: 'fixed',
                              width: '100%',
                              marginBottom: isLargeTv ? '14px' : '10px',
                            }}
                          >
                            <span
                              style={{
                                display: 'table-cell',
                                width: timeColW,
                                fontSize: isLargeTv ? '28px' : '22px',
                                fontWeight: 600,
                                color: '#e4e4e7',
                                whiteSpace: 'nowrap',
                                verticalAlign: 'middle',
                              }}
                            >
                              {activeArchiveProg
                                ? `${formatEpgTime(activeArchiveProg.start)} - ${formatEpgTime(activeArchiveProg.stop)}`
                                : epg?.now
                                  ? `${formatEpgTime(epg.now.start)} - ${formatEpgTime(epg.now.stop)}`
                                  : ''}
                            </span>
                            <span
                              style={{
                                display: 'table-cell',
                                fontSize: isLargeTv ? '36px' : '28px',
                                fontWeight: 800,
                                color: '#ffffff',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                verticalAlign: 'middle',
                                paddingRight: '16px',
                              }}
                            >
                              {activeArchiveProg
                                ? `[ARHIVĂ] ${activeArchiveProg.title}`
                                : epg?.now?.title || ''}
                            </span>
                            <span
                              style={{
                                display: 'table-cell',
                                width: rightMetaColW,
                                textAlign: 'right',
                                fontSize: isLargeTv ? '27px' : '22px',
                                color: activeArchiveProg ? '#fbbf24' : '#38bdf8',
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                                verticalAlign: 'middle',
                              }}
                            >
                              {activeArchiveProg
                                ? `${formatArchiveClock(archiveElapsedSec)} / ${formatArchiveClock(archiveTotalSec)}`
                                : epg?.now
                                  ? `încă ${fmtMins(epgStats.remainingMin)}`
                                  : ''}
                            </span>
                          </div>

                          {/* Row 2: Next Programme + In How Much Time */}
                          <div
                            style={{
                              display: 'table',
                              tableLayout: 'fixed',
                              width: '100%',
                            }}
                          >
                            <span
                              style={{
                                display: 'table-cell',
                                width: timeColW,
                                fontSize: isLargeTv ? '25px' : '20px',
                                fontWeight: 600,
                                color: '#a1a1aa',
                                whiteSpace: 'nowrap',
                                verticalAlign: 'middle',
                              }}
                            >
                              {nextProg
                                ? `${formatEpgTime(nextProg.start)} - ${formatEpgTime(nextProg.stop)}`
                                : ''}
                            </span>
                            <span
                              style={{
                                display: 'table-cell',
                                fontSize: isLargeTv ? '28px' : '23px',
                                fontWeight: 600,
                                color: '#f4f4f5',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                verticalAlign: 'middle',
                                paddingRight: '16px',
                              }}
                            >
                              {nextProg ? (
                                <>
                                  <span style={{ color: '#38bdf8', fontWeight: 700, marginRight: '10px' }}>
                                    Urmează:
                                  </span>
                                  <span>{nextProg.title}</span>
                                </>
                              ) : (
                                ''
                              )}
                            </span>
                            <span
                              style={{
                                display: 'table-cell',
                                width: rightMetaColW,
                                textAlign: 'right',
                                fontSize: isLargeTv ? '25px' : '21px',
                                fontWeight: 700,
                                color: '#fbbf24',
                                whiteSpace: 'nowrap',
                                verticalAlign: 'middle',
                              }}
                            >
                              {activeArchiveProg
                                ? `-${archiveRemainingMin}m (${archiveProgressPct}%)`
                                : nextProg
                                  ? `în ${fmtMins(nextStartsInMin)}`
                                  : ''}
                            </span>
                          </div>
                        </div>

                        {/* Right (16%): Wall Clock + Channel Logo + Video Resolution */}
                        <div
                          style={{
                            display: 'table-cell',
                            width: '16%',
                            verticalAlign: 'middle',
                            textAlign: 'right',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <div
                            style={{
                              fontSize: isLargeTv ? '38px' : '30px',
                              fontWeight: 800,
                              color: '#ffffff',
                              lineHeight: 1.12,
                            }}
                          >
                            {new Date().toLocaleTimeString('ro-RO', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                          {effectiveLogo && (
                            <div style={{ margin: '8px 0' }}>
                              <img
                                src={effectiveLogo}
                                alt=""
                                style={{
                                  height: isLargeTv ? '50px' : '42px',
                                  maxWidth: isLargeTv ? '152px' : '132px',
                                  objectFit: 'contain',
                                  display: 'inline-block',
                                }}
                              />
                            </div>
                          )}
                          <div
                            style={{
                              fontSize: isLargeTv ? '22px' : '19px',
                              fontWeight: 700,
                              color: '#38bdf8',
                              lineHeight: 1.2,
                            }}
                          >
                            {videoResolution ||
                              currentTvChannel.resolution ||
                              '1920x1080'}
                          </div>
                        </div>
                      </div>
                      );
                    })()}
                  </div>
                )}

              {/* Floating Smart IPTV OSD Channel List / EPG Overlay (when triggered by OK or Arrows) */}
              {isOsdOverlayOpen && (
                <div
                  id="aether-tv-osd-overlay"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) {
                      osdClosedAtRef.current = Date.now();
                      setIsOsdOverlayOpen(false);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    bottom: 0,
                    left: 0,
                    zIndex: 45,
                    backgroundColor: 'rgba(0, 0, 0, 0.22)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    data-tv-osd-overlay-box="true"
                    style={{
                      width: isMobilePhone ? '94vw' : '76vw',
                      maxWidth: '1380px',
                      height: isMobilePhone ? '84%' : '82vh',
                      maxHeight: '860px',
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                    }}
                  >
                    <TvOsdChannelList
                      currentChannel={currentTvChannel}
                      channels={tvQueue}
                      isOverlayMode
                      initialViewMode={osdViewMode}
                      onToggleOverlayMode={() => {
                        osdClosedAtRef.current = Date.now();
                        setIsOsdOverlayOpen(false);
                        setIsSidePanelOpen(true);
                        setSidePanelTab('channels');
                      }}
                      onCloseOverlay={() => {
                        osdClosedAtRef.current = Date.now();
                        setIsOsdOverlayOpen(false);
                        wakeTvOsd();
                      }}
                      onToggleInfoPanel={() => {
                        osdClosedAtRef.current = Date.now();
                        setIsOsdOverlayOpen(false);
                        wakeTvOsd();
                      }}
                      isInfoPanelOpen={isInfoPanelOpen}
                      onPlayArchiveProgramme={(ch, prog) => {
                        if (ch.id !== currentTvChannel.id) {
                          useRadioStore.getState().playTvChannel(
                            { ...ch, archiveProgram: prog || undefined },
                            tvQueue
                          );
                        } else {
                          setActiveArchiveProg(prog);
                          setStreamIndex(0);
                        }
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Loading overlay — single lightweight Filmio Icon only, zero double backdrop-blur */}
              {videoStatus === 'loading' && <FilmioStartupLoader />}

              {/* Error overlay */}
              {videoStatus === 'error' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center bg-zinc-950/95">
                  <div className="w-12 h-12 rounded-2xl bg-rose-950/80 border border-rose-800/60 flex items-center justify-center text-rose-400">
                    <AlertCircle className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="max-w-md space-y-1">
                    <h3 className="text-base font-bold text-white">
                      {t.player.error}
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-400">
                      {t.tv.streamError}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setStreamIndex(0);
                        setReloadCount((c) => c + 1);
                      }}
                      className="min-h-[42px] px-4 py-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-medium inline-flex items-center gap-2 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      <span>{t.player.retryStream}</span>
                    </button>
                    <button
                      type="button"
                      onClick={playNextTvChannel}
                      className="min-h-[42px] px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <Tv className="w-4 h-4" aria-hidden="true" />
                      <span>{t.tv.tryAnotherChannel}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Compact EPG / Archive Program Guide & Progress Line Section */}
            {!effectiveTvFullMode &&
              isInfoPanelOpen &&
              (activeArchiveProg ||
                epg?.now ||
                (epg?.upcoming && epg.upcoming.length > 0)) && (
                <div className="shrink-0 flex flex-col justify-start px-3 sm:px-4 py-1.5 sm:py-2.5 bg-[#090d16] border-t border-white/10 gap-1.5 sm:gap-2">
                  {activeArchiveProg ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[11px] font-extrabold uppercase tracking-wider shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                            ARHIVĂ TV
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-200 tabular-nums shrink-0">
                            <Clock
                              className="w-3.5 h-3.5 text-amber-400"
                              aria-hidden="true"
                            />
                            {formatEpgTime(activeArchiveProg.start)} –{' '}
                            {formatEpgTime(activeArchiveProg.stop)}
                          </span>
                          {activeArchiveProg.category && (
                            <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 text-[11px] font-medium truncate">
                              {activeArchiveProg.category}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-bold text-amber-300 tabular-nums">
                          {formatArchiveClock(archiveElapsedSec)} /{' '}
                          {formatArchiveClock(archiveTotalSec)} • mai sunt{' '}
                          {archiveRemainingMin} min ({archiveProgressPct}%)
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-white truncate">
                          {activeArchiveProg.title}
                        </h3>
                      </div>

                      {/* Interactive Archive Progress Line (click anywhere to seek inside the archive show) */}
                      <div
                        onClick={handleSeekArchiveProgress}
                        title="Click pe bară pentru a derula în emisiunea din Arhivă"
                        className="group/archbar relative w-full h-2.5 rounded-full bg-zinc-800 overflow-hidden shadow-inner cursor-pointer"
                      >
                        <div
                          className="h-full bg-gradient-to-r from-amber-500 via-amber-400 to-sky-400 rounded-full transition-all duration-300"
                          style={{ width: `${archiveProgressPct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    epg?.now && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-950/90 border border-blue-700/50 text-blue-300 text-[11px] font-extrabold uppercase tracking-wider shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                              EPG ACUM
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-200 tabular-nums shrink-0">
                              <Clock
                                className="w-3.5 h-3.5 text-blue-400"
                                aria-hidden="true"
                              />
                              {formatEpgTime(epg.now.start)} –{' '}
                              {formatEpgTime(epg.now.stop)}
                            </span>
                            {epg.now.category && (
                              <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 text-[11px] font-medium truncate">
                                {epg.now.category}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-bold text-blue-400 tabular-nums">
                            {epgStats.remainingShort} ({epgStats.progress}%)
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-white truncate">
                            {epg.now.title}
                          </h3>
                        </div>

                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden shadow-inner">
                          <div
                            className="h-full bg-gradient-to-r from-[#1e3a8a] via-[#2563eb] to-[#38bdf8] rounded-full transition-all duration-300"
                            style={{ width: `${epgStats.progress}%` }}
                          />
                        </div>
                      </div>
                    )
                  )}

                  {(() => {
                    const nextList = activeArchiveProg
                      ? archiveNextProgrammes
                      : epg?.upcoming?.slice(0, 3) || [];
                    if (nextList.length === 0) return null;
                    return (
                      <div className="hidden lg:block pt-1.5 border-t border-white/10">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                            <Calendar
                              className="w-3.5 h-3.5 text-blue-400"
                              aria-hidden="true"
                            />
                            <span>
                              {activeArchiveProg
                                ? 'Urmează în arhivă'
                                : 'Urmează în program'}
                            </span>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                          {nextList.map((item, idx) => {
                            const canPlayArchiveItem =
                              Boolean(activeArchiveProg) &&
                              item.stop <= Date.now();
                            return (
                              <div
                                key={`${item.start}_${idx}`}
                                onClick={
                                  canPlayArchiveItem
                                    ? () => {
                                      setActiveArchiveProg(item);
                                      setStreamIndex(0);
                                    }
                                    : undefined
                                }
                                className={`px-2.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 flex flex-col min-w-0 ${canPlayArchiveItem
                                  ? 'hover:border-amber-500/50 hover:bg-white/[0.08] cursor-pointer transition-colors'
                                  : ''
                                  }`}
                              >
                                <span
                                  className={`text-[11px] font-bold tabular-nums ${activeArchiveProg
                                    ? 'text-amber-400'
                                    : 'text-blue-400'
                                    }`}
                                >
                                  {formatEpgTime(item.start)} –{' '}
                                  {formatEpgTime(item.stop)}
                                </span>
                                <span
                                  className="text-xs font-medium text-zinc-200 truncate"
                                  title={item.title}
                                >
                                  {item.title}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
          </div>

          {/* RIGHT COLUMN (1/3 of screen on Desktop/TV; remaining full height below video on Mobile): Side-by-Side Channel Switcher OR Multi-Day TV Archive */}
          {showSideColumn && (
            <div className="flex-1 min-h-0 lg:flex-initial lg:w-1/3 xl:w-1/3 lg:h-full border-t lg:border-t-0 lg:border-l border-white/10 bg-[#090d16] flex flex-col overflow-hidden">
              {/* Tab 1: Clean Channel List */}
              {sidePanelTab === 'channels' ? (
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  <TvOsdChannelList
                    currentChannel={currentTvChannel}
                    channels={tvQueue}
                    isOverlayMode={false}
                    onToggleOverlayMode={() => setIsOsdOverlayOpen(true)}
                    onToggleInfoPanel={() => setIsInfoPanelOpen((v) => !v)}
                    isInfoPanelOpen={isInfoPanelOpen}
                    onSelectChannel={(selectedCh) => {
                      if (
                        typeof window !== 'undefined' &&
                        window.innerWidth < 640
                      ) {
                        if (selectedCh.id === currentTvChannel.id) {
                          enterTvFullMode();
                        }
                        return;
                      }
                      const isMobileViewport =
                        typeof window !== 'undefined' &&
                        window.innerWidth < 1024;
                      if (
                        !isMobileViewport ||
                        selectedCh.id === currentTvChannel.id
                      ) {
                        enterTvFullMode();
                      }
                    }}
                    onPlayArchiveProgramme={(ch, prog) => {
                      if (ch.id !== currentTvChannel.id) {
                        useRadioStore.getState().playTvChannel(
                          { ...ch, archiveProgram: prog || undefined },
                          tvQueue
                        );
                      } else {
                        setActiveArchiveProg(prog);
                        setStreamIndex(0);
                      }
                      enterTvFullMode();
                    }}
                  />
                </div>
              ) : (
                /* Tab 2: Interactive 7-Day TV Archive / Catch-up Browser */
                <div className="flex-1 min-h-0 p-3 sm:p-4 flex flex-col gap-3 overflow-hidden">
                  <div className="shrink-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setSidePanelTab('channels')}
                          className="min-h-[28px] px-2.5 py-0.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          ← Canale
                        </button>
                        <History
                          className="w-4 h-4 text-blue-400 shrink-0"
                          aria-hidden="true"
                        />
                        <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                          Arhivă TV — {currentTvChannel.name}
                        </h3>
                      </div>
                      <span className="text-[11px] text-zinc-400">
                        {archiveProgrammes.length} emisiuni
                      </span>
                    </div>

                    {/* Single-row Day Tabs */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                      {archiveDays.map((dayKey) => {
                        const isSelected = dayKey === selectedArchiveDay;
                        return (
                          <button
                            key={dayKey}
                            type="button"
                            onClick={() => setSelectedArchiveDay(dayKey)}
                            className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${isSelected
                              ? 'bg-blue-500 text-zinc-950 font-bold shadow-xs'
                              : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
                              }`}
                          >
                            {formatEpgDayLabel(dayKey)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Programmes list for selected day */}
                  <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-1.5 divide-y divide-zinc-900">
                    {programmesForSelectedDay.map((prog, idx) => {
                      const nowMs = Date.now();
                      const isPast = prog.stop <= nowMs;
                      const isLiveNow = prog.start <= nowMs && prog.stop > nowMs;
                      const isSelectedArchive =
                        activeArchiveProg?.start === prog.start &&
                        activeArchiveProg?.title === prog.title;

                      return (
                        <div
                          key={`${prog.start}_${idx}`}
                          className={`py-2 px-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors ${isSelectedArchive
                            ? 'bg-amber-950/60 border border-amber-500/70'
                            : isLiveNow
                              ? 'bg-blue-950/40 border border-blue-700/50'
                              : 'bg-zinc-900/60 hover:bg-zinc-900'
                            }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-bold tabular-nums text-zinc-300 shrink-0">
                                {formatEpgTime(prog.start)} –{' '}
                                {formatEpgTime(prog.stop)}
                              </span>

                              {isLiveNow ? (
                                <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-[10px] font-bold shrink-0">
                                  ACUM
                                </span>
                              ) : isPast ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0">
                                  ARHIVĂ
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 text-[10px] font-medium shrink-0">
                                  URMEAZĂ
                                </span>
                              )}
                            </div>

                            <p className="text-xs font-semibold text-zinc-100 truncate">
                              {prog.title}
                            </p>
                            {prog.desc && (
                              <p className="text-[11px] text-zinc-400 truncate">
                                {prog.desc}
                              </p>
                            )}
                          </div>

                          {(isPast || isLiveNow) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isLiveNow) {
                                  setActiveArchiveProg(null);
                                } else {
                                  setActiveArchiveProg(prog);
                                }
                                setStreamIndex(0);
                                enterTvFullMode();
                              }}
                              className={`min-h-[30px] px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors ${isSelectedArchive
                                ? 'bg-amber-500 text-zinc-950'
                                : isLiveNow
                                  ? 'bg-blue-600 hover:bg-blue-500 text-white'
                                  : 'bg-zinc-800 hover:bg-amber-500 hover:text-zinc-950 text-amber-300 border border-amber-500/40'
                                }`}
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>
                                {isSelectedArchive
                                  ? 'Activ'
                                  : isLiveNow
                                    ? 'LIVE'
                                    : 'Redă'}
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <OnlineSubtitleFinderModal
        isOpen={isOnlineSubFinderOpen}
        onClose={() => setIsOnlineSubFinderOpen(false)}
        initialTitle={
          activeArchiveProg?.title ||
          epg?.now?.title ||
          currentTvChannel.name.replace(/\b(HD|FHD|4K|SD|RO|RU|MD)\b/gi, '').trim()
        }
        initialType="movie"
        onApplySubtitle={({ vttBlobUrl, label }) => {
          if (customSubtitleUrl) {
            URL.revokeObjectURL(customSubtitleUrl);
          }
          setCustomSubtitleUrl(vttBlobUrl);
          setCustomSubtitleName(label);
          setActiveSubtitleTrack(999);
          window.setTimeout(() => {
            const video = videoRef.current;
            if (!video) return;
            for (let i = 0; i < video.textTracks.length; i += 1) {
              video.textTracks[i].mode = 'showing';
            }
          }, 150);
        }}
      />
    </div>
  );
};
