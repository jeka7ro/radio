import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Disc3,
  Folder,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  type FlacDownloadJob,
  type FlacSearchSource,
  type FlacTorrentItem,
  type FlacTorrentStreamTrack,
  type LocalMusicAlbum,
  type LocalMusicTrack,
  type QnapMusicFoldersResponse,
  buildLocalLibraryAssetUrl,
  cancelFlacDownload,
  fetchFlacDownloadJobs,
  fetchFlacTorrentTracks,
  fetchMusicLibraryIndex,
  fetchQnapMusicFolders,
  importExternalFlacTorrent,
  saveQnapMusicFolder,
  searchFlacTorrents,
  startFlacTorrentDownload,
} from '../../services/musicLibraryClient';
import { resolveVerifiedAlbumCover } from '../../services/hifiCatalogService';
import { formatAudioBytes, formatLosslessBadge } from '../../server/musicLibraryHelpers';
import { formatMusicDuration } from '../tv/spotifyMusicPremiumViews';
import { proxyMusicCover } from '../tv/SmartTvMusicSpotifySection';

function formatShortQnapPath(raw: string): string {
  const clean = String(raw || '')
    .replace(/^\/share\/CACHEDEV\d+_DATA\//i, '')
    .replace(/^\/share\//i, '')
    .replace(/^\/+/, '');
  return clean ? clean.split('/').join(' / ') : 'QNAP';
}

/** Authentic minimal Apple Music Lossless waveform glyph */
const LosslessWaveIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 18 14"
    fill="none"
    aria-hidden="true"
    className={className}
  >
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

function getCompactFormatLabel(item: FlacTorrentItem): string {
  if (item.isHiRes24Bit) return '24-bit';
  if (/vinyl/i.test(item.formatLabel)) return 'Vinyl FLAC';
  if (item.isLossless) return 'Lossless';
  return item.formatLabel || 'Audio';
}

function getSourceBadgeLabel(item: FlacTorrentItem): string {
  if (item.source === 'rutor') return 'Rutor';
  if (item.source === 'magnet') return 'Magnet';
  if (item.source === 'torrent') return '.torrent';
  return 'FileList';
}

interface FlacLibraryPanelProps {
  currentTrackId?: string;
  initialSearchQuery?: string;
  onConsumeInitialQuery?: () => void;
  initialTorrentSelection?: {
    item: FlacTorrentItem;
    coverUrl?: string;
    fromHome?: boolean;
  } | null;
  onConsumeInitialTorrent?: () => void;
  onReturnToHome?: () => void;
  onPlayLocalTrack: (track: LocalMusicTrack, albumTracks: LocalMusicTrack[]) => void;
  onStreamTorrentTrack: (
    item: FlacTorrentItem,
    track: FlacTorrentStreamTrack,
    allTracks: FlacTorrentStreamTrack[],
    coverUrl?: string
  ) => void;
}

const FLAC_QUICK_SEARCHES = [
  { label: 'Cele mai noi', query: '' },
  { label: '24-bit Hi-Res', query: '24BIT FLAC' },
  { label: 'Vinyl', query: 'VINYL FLAC' },
  { label: 'Pink Floyd', query: 'Pink Floyd' },
  { label: 'Daft Punk', query: 'Daft Punk' },
  { label: 'Dire Straits', query: 'Dire Straits' },
  { label: 'Jazz', query: 'Jazz FLAC' },
];

export const FlacLibraryPanel: React.FC<FlacLibraryPanelProps> = ({
  currentTrackId,
  initialSearchQuery,
  onConsumeInitialQuery,
  initialTorrentSelection,
  onConsumeInitialTorrent,
  onReturnToHome,
  onPlayLocalTrack,
  onStreamTorrentTrack,
}) => {
  const [albums, setAlbums] = useState<LocalMusicAlbum[]>([]);
  const [tracks, setTracks] = useState<LocalMusicTrack[]>([]);
  const [musicRoot, setMusicRoot] = useState<string>('/share/CACHEDEV6_DATA/Samsung/Music');
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);

  // FileList + Rutor FLAC Search, Source Filter, View Mode & Downloads
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [losslessOnly, setLosslessOnly] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<FlacSearchSource>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [torrentResults, setTorrentResults] = useState<FlacTorrentItem[]>([]);
  const [torrentCovers, setTorrentCovers] = useState<Record<number, string>>({});
  const [isSearchingTorrents, setIsSearchingTorrents] = useState(false);
  const [torrentError, setTorrentError] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<FlacDownloadJob[]>([]);
  const [startingTorrentId, setStartingTorrentId] = useState<number | null>(null);
  const [cancellingJobId, setCancellingJobId] = useState<string | null>(null);

  // External Magnet / .torrent Import Sheet (for RuTracker or any tracker)
  const [importPanelOpen, setImportPanelOpen] = useState(false);
  const [magnetInput, setMagnetInput] = useState('');
  const [isImportingExternal, setIsImportingExternal] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const torrentFileInputRef = useRef<HTMLInputElement | null>(null);

  // Selected Torrent Album Detail (Apple Music Album Sheet) & Inline Expand in List Mode
  const [selectedTorrentItem, setSelectedTorrentItem] = useState<FlacTorrentItem | null>(
    () => initialTorrentSelection?.item || null
  );
  const [openedTorrentFromHome, setOpenedTorrentFromHome] = useState<boolean>(
    () => Boolean(initialTorrentSelection?.fromHome)
  );
  const [expandedTorrentId, setExpandedTorrentId] = useState<number | null>(null);
  const [streamingTorrentId, setStreamingTorrentId] = useState<number | null>(null);
  const [torrentTracksMap, setTorrentTracksMap] = useState<
    Record<number, { tracks: FlacTorrentStreamTrack[]; coverUrl?: string }>
  >({});
  const [loadingTracksId, setLoadingTracksId] = useState<number | null>(null);

  // QNAP Folder Picker Sheet
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [folderData, setFolderData] = useState<QnapMusicFoldersResponse | null>(null);
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [isSavingFolder, setIsSavingFolder] = useState(false);
  const [newSubfolderName, setNewSubfolderName] = useState('');

  const browseQnapFolders = useCallback(async (dir?: string) => {
    setIsLoadingFolders(true);
    try {
      const res = await fetchQnapMusicFolders(dir);
      if (res) setFolderData(res);
    } finally {
      setIsLoadingFolders(false);
    }
  }, []);

  const handleOpenFolderPicker = useCallback(() => {
    setFolderPickerOpen((prev) => {
      const next = !prev;
      if (next) {
        setNewSubfolderName('');
        void browseQnapFolders(musicRoot);
      }
      return next;
    });
  }, [browseQnapFolders, musicRoot]);

  const handleSelectQnapFolder = useCallback(
    async (targetDir: string, createSub?: string) => {
      setIsSavingFolder(true);
      setLibraryError(null);
      try {
        const idx = await saveQnapMusicFolder(targetDir, createSub);
        if (idx) {
          setAlbums(idx.albums || []);
          setTracks(idx.tracks || []);
          setMusicRoot(idx.musicRoot || targetDir);
          setSelectedAlbumId(null);
          setFolderPickerOpen(false);
          setNewSubfolderName('');
        }
      } catch (err) {
        setLibraryError(
          err instanceof Error ? err.message : 'Nu am putut salva folderul.'
        );
      } finally {
        setIsSavingFolder(false);
      }
    },
    []
  );

  const loadLibrary = useCallback(async (rescan = false) => {
    setIsLoadingLibrary(true);
    setLibraryError(null);
    try {
      const idx = await fetchMusicLibraryIndex(rescan);
      if (idx) {
        setAlbums(idx.albums || []);
        setTracks(idx.tracks || []);
        setMusicRoot(idx.musicRoot || '/share/CACHEDEV6_DATA/Samsung/Music');
        if (Array.isArray(idx.activeDownloads)) {
          setDownloads(idx.activeDownloads);
        }
      }
    } catch (err) {
      setLibraryError(
        err instanceof Error ? err.message : 'Nu am putut încărca biblioteca FLAC.'
      );
    } finally {
      setIsLoadingLibrary(false);
    }
  }, []);

  const runTorrentSearch = useCallback(
    async (q: string, onlyLossless: boolean, source: FlacSearchSource = 'all') => {
      setIsSearchingTorrents(true);
      setTorrentError(null);
      setActiveQuery(q.trim());
      setSelectedTorrentItem(null);
      try {
        const items = await searchFlacTorrents(q, onlyLossless, source);
        setTorrentResults(items);
      } catch (err) {
        setTorrentError(
          err instanceof Error ? err.message : 'Eroare la căutarea în Catalogul FLAC.'
        );
      } finally {
        setIsSearchingTorrents(false);
      }
    },
    []
  );

  const initialQuerySeedRef = React.useRef((initialSearchQuery || '').trim());
  const onConsumeRef = React.useRef(onConsumeInitialQuery);
  onConsumeRef.current = onConsumeInitialQuery;

  useEffect(() => {
    void loadLibrary(false);
    const seedQ = initialQuerySeedRef.current;
    if (seedQ) {
      initialQuerySeedRef.current = '';
      setQuery(seedQ);
      void runTorrentSearch(seedQ, true);
      onConsumeRef.current?.();
    } else {
      void runTorrentSearch('', true);
    }
    const onBridgeChanged = (ev: Event) => {
      if ((ev as CustomEvent<boolean>).detail) {
        void loadLibrary(false);
        void runTorrentSearch('', true);
      }
    };
    window.addEventListener('aether:local-bridge-changed', onBridgeChanged);
    return () => {
      window.removeEventListener('aether:local-bridge-changed', onBridgeChanged);
    };
  }, [loadLibrary, runTorrentSearch]);

  const torrentCoversRef = useRef<Record<number, string>>({});
  torrentCoversRef.current = torrentCovers;

  // Progressive verified album artwork resolution for ALL FLAC cards (batched max 6 concurrent, skipping already resolved)
  useEffect(() => {
    if (!torrentResults.length) return;
    let cancelled = false;
    const queue = torrentResults.filter((it) => !torrentCoversRef.current[it.id]);
    if (!queue.length) return;
    let idx = 0;

    const worker = async () => {
      while (!cancelled && idx < queue.length) {
        const current = queue[idx++];
        if (!current) break;
        const url = await resolveVerifiedAlbumCover(current.artist, current.album);
        if (!cancelled && url) {
          setTorrentCovers((prev) =>
            prev[current.id] === url ? prev : { ...prev, [current.id]: url }
          );
        }
      }
    };

    const workers = Array.from({ length: Math.min(6, queue.length) }, () => worker());
    void Promise.all(workers);
    return () => {
      cancelled = true;
    };
  }, [torrentResults]);

  const hasRunningDownloads = useMemo(
    () =>
      downloads.some(
        (d) =>
          d.status === 'starting' || d.status === 'downloading' || d.status === 'indexing'
      ),
    [downloads]
  );

  // Poll QNAP download progress ONLY while an active download is running
  useEffect(() => {
    if (!hasRunningDownloads) return;
    const timer = window.setInterval(() => {
      void fetchFlacDownloadJobs().then((list) => {
        if (!list.length) return;
        const hadActiveBefore = downloads.some(
          (d) => d.status === 'starting' || d.status === 'downloading' || d.status === 'indexing'
        );
        const hasActiveNow = list.some(
          (d) => d.status === 'starting' || d.status === 'downloading' || d.status === 'indexing'
        );
        setDownloads(list);
        if (hadActiveBefore && !hasActiveNow) {
          void loadLibrary(false);
        }
      });
    }, 2200);
    return () => window.clearInterval(timer);
  }, [hasRunningDownloads, downloads, loadLibrary]);

  const selectedAlbum = useMemo(
    () => (selectedAlbumId ? albums.find((a) => a.id === selectedAlbumId) || null : null),
    [albums, selectedAlbumId]
  );

  const selectedAlbumTracks = useMemo(() => {
    if (!selectedAlbumId) return [];
    return tracks
      .filter((t) => t.albumId === selectedAlbumId)
      .sort((a, b) => {
        if (a.discNumber !== b.discNumber) return a.discNumber - b.discNumber;
        if (a.trackNumber !== b.trackNumber) return a.trackNumber - b.trackNumber;
        return a.title.localeCompare(b.title);
      });
  }, [tracks, selectedAlbumId]);

  const handleDownloadTorrent = async (item: FlacTorrentItem) => {
    setStartingTorrentId(item.id);
    setTorrentError(null);
    try {
      const job = await startFlacTorrentDownload(item);
      setDownloads((prev) => [job, ...prev.filter((d) => d.jobId !== job.jobId)]);
    } catch (err) {
      setTorrentError(
        err instanceof Error ? err.message : 'Descărcarea nu a putut porni.'
      );
    } finally {
      setStartingTorrentId(null);
    }
  };

  const handleCancelDownload = async (jobId: string) => {
    setCancellingJobId(jobId);
    try {
      const updated = await cancelFlacDownload(jobId);
      setDownloads(updated);
    } catch {
      setDownloads((prev) => prev.filter((d) => d.jobId !== jobId));
    } finally {
      setCancellingJobId(null);
    }
  };

  const loadTorrentTracks = useCallback(
    async (torrentId: number) => {
      if (torrentTracksMap[torrentId]) return torrentTracksMap[torrentId];
      setLoadingTracksId(torrentId);
      setTorrentError(null);
      try {
        const res = await fetchFlacTorrentTracks(torrentId);
        setTorrentTracksMap((prev) => ({ ...prev, [torrentId]: res }));
        return res;
      } catch (err) {
        setTorrentError(
          err instanceof Error ? err.message : 'Nu am putut citi piesele din torent.'
        );
        return null;
      } finally {
        setLoadingTracksId(null);
      }
    },
    [torrentTracksMap]
  );

  const handleOpenTorrentDetail = async (item: FlacTorrentItem) => {
    setOpenedTorrentFromHome(false);
    setSelectedTorrentItem(item);
    await loadTorrentTracks(item.id);
  };

  const handleImportMagnetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = magnetInput.trim();
    if (!raw) return;
    setIsImportingExternal(true);
    setImportError(null);
    try {
      const imported = await importExternalFlacTorrent({ magnetUri: raw });
      setMagnetInput('');
      setImportPanelOpen(false);
      setTorrentResults((prev) => [imported, ...prev.filter((it) => it.id !== imported.id)]);
      await handleOpenTorrentDetail(imported);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Nu am putut deschide linkul Magnet.'
      );
    } finally {
      setIsImportingExternal(false);
    }
  };

  const handleImportTorrentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setImportError('Fișierul .torrent depășește limita de 4 MB.');
      return;
    }
    setIsImportingExternal(true);
    setImportError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Nu am putut citi fișierul .torrent.'));
        reader.readAsDataURL(file);
      });
      const imported = await importExternalFlacTorrent({
        torrentBase64: dataUrl,
        filename: file.name,
      });
      setImportPanelOpen(false);
      setTorrentResults((prev) => [imported, ...prev.filter((it) => it.id !== imported.id)]);
      await handleOpenTorrentDetail(imported);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Nu am putut importa fișierul .torrent.'
      );
    } finally {
      setIsImportingExternal(false);
    }
  };

  // Auto-open a specific FLAC album/folder when clicked from Roon Home ("FLAC & Hi-Res noi")
  useEffect(() => {
    if (!initialTorrentSelection?.item) return;
    const { item, coverUrl, fromHome } = initialTorrentSelection;
    if (coverUrl) {
      setTorrentCovers((prev) => (prev[item.id] === coverUrl ? prev : { ...prev, [item.id]: coverUrl }));
    }
    setOpenedTorrentFromHome(Boolean(fromHome));
    setSelectedTorrentItem(item);
    void loadTorrentTracks(item.id);
    onConsumeInitialTorrent?.();
  }, [initialTorrentSelection, loadTorrentTracks, onConsumeInitialTorrent]);

  const handleToggleTorrentTracks = async (item: FlacTorrentItem) => {
    if (expandedTorrentId === item.id) {
      setExpandedTorrentId(null);
      return;
    }
    setExpandedTorrentId(item.id);
    await loadTorrentTracks(item.id);
  };

  const resolveDisplayCover = (item: FlacTorrentItem): string => {
    // Always prefer verified instant 1000x1000 CDN cover FIRST so playback never waits on slow P2P cover pieces
    const verified = torrentCovers[item.id];
    if (verified) return proxyMusicCover(verified);
    const embedded = torrentTracksMap[item.id]?.coverUrl;
    return embedded ? buildLocalLibraryAssetUrl(embedded) : '';
  };

  const handleInstantStreamTorrent = async (
    item: FlacTorrentItem,
    specificTrack?: FlacTorrentStreamTrack
  ) => {
    setStreamingTorrentId(item.id);
    setTorrentError(null);
    try {
      const [data, verifiedArt] = await Promise.all([
        loadTorrentTracks(item.id),
        torrentCovers[item.id]
          ? Promise.resolve(torrentCovers[item.id])
          : resolveVerifiedAlbumCover(item.artist, item.album).catch(() => ''),
      ]);
      if (verifiedArt && torrentCovers[item.id] !== verifiedArt) {
        setTorrentCovers((prev) => ({ ...prev, [item.id]: verifiedArt }));
      }
      if (!data || data.tracks.length === 0) {
        setTorrentError('Torentul nu conține fișiere audio redabile.');
        return;
      }
      const chosen = specificTrack || data.tracks[0];
      const bestCover = verifiedArt || data.coverUrl || undefined;
      onStreamTorrentTrack(item, chosen, data.tracks, bestCover);
    } finally {
      setStreamingTorrentId(null);
    }
  };

  /* ── IN-PLACE APPLE MUSIC DETAIL VIEW FOR A SELECTED FILELIST FLAC ALBUM ── */
  if (selectedTorrentItem) {
    const item = selectedTorrentItem;
    const coverSrc = resolveDisplayCover(item);
    const activeJob = downloads.find((d) => d.torrentId === item.id);
    const isBusy =
      startingTorrentId === item.id ||
      activeJob?.status === 'starting' ||
      activeJob?.status === 'downloading' ||
      activeJob?.status === 'indexing';
    const isDone = activeJob?.status === 'done';
    const isStreamingThis = streamingTorrentId === item.id;
    const trackData = torrentTracksMap[item.id];
    const isLoadingTracks = loadingTracksId === item.id;

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => {
            setSelectedTorrentItem(null);
            if (openedTorrentFromHome && onReturnToHome) {
              setOpenedTorrentFromHome(false);
              onReturnToHome();
            }
          }}
          className="min-h-[40px] px-3.5 rounded-full apple-surface-elevated hover:bg-white/15 text-[14px] font-medium text-white/85 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          style={{ touchAction: 'manipulation' }}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{openedTorrentFromHome ? 'Acasă' : 'FLAC'}</span>
        </button>

        <div className="relative apple-surface-primary rounded-3xl p-5 sm:p-7 overflow-hidden space-y-6">
          {coverSrc && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -left-16 w-[380px] h-[380px] rounded-full opacity-[0.18] blur-[80px] bg-cover bg-center"
              style={{ backgroundImage: `url(${coverSrc})` }}
            />
          )}

          <div className="relative z-10 flex flex-col sm:flex-row gap-6 items-center sm:items-end">
            <div className="w-48 h-48 sm:w-52 sm:h-52 rounded-2xl overflow-hidden bg-[#18181F] ring-1 ring-inset ring-white/12 shadow-[0_24px_48px_rgba(0,0,0,0.65)] shrink-0 flex items-center justify-center">
              {coverSrc ? (
                <img
                  src={coverSrc}
                  alt={item.album || item.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#23232D] to-[#121217]">
                  <Disc3 className="w-16 h-16 text-white/25" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 text-center sm:text-left space-y-2.5 w-full">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/10 text-[12px] font-semibold tracking-tight">
                <LosslessWaveIcon
                  className={`w-3.5 h-3.5 ${item.isHiRes24Bit ? 'text-[#D4A853]' : 'text-white/80'}`}
                />
                <span className={item.isHiRes24Bit ? 'text-[#E8C476]' : 'text-white/90'}>
                  {item.formatLabel}
                </span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-white/95 leading-tight">
                {item.album || item.title}
              </h2>

              <div className="text-[16px] font-medium text-[#D4A853]">{item.artist}</div>

              <div className="text-[13px] text-white/55 tabular-nums flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                {item.year && <span>{item.year}</span>}
                {item.year && <span className="text-white/25">·</span>}
                <span>{item.sizeFormatted}</span>
                <span className="text-white/25">·</span>
                <span>{item.seeders} seederi</span>
                {trackData?.tracks.length ? (
                  <>
                    <span className="text-white/25">·</span>
                    <span>{trackData.tracks.length} piese</span>
                  </>
                ) : null}
              </div>

              {/* Single Prominent Primary CTA + Secondary Action (Apple HIG Buttons › Style) */}
              <div className="pt-2 flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
                <button
                  type="button"
                  disabled={isStreamingThis || item.seeders === 0}
                  onClick={() => void handleInstantStreamTorrent(item)}
                  className={`min-h-[44px] px-6 rounded-full text-[15px] font-semibold inline-flex items-center gap-2 transition-transform active:scale-95 ${
                    item.seeders === 0
                      ? 'bg-white/10 text-white/35 cursor-not-allowed'
                      : 'bg-white hover:bg-white/90 text-black cursor-pointer'
                  }`}
                  style={{ touchAction: 'manipulation' }}
                >
                  {isStreamingThis ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                  <span>Redă</span>
                </button>

                {isBusy && activeJob ? (
                  <button
                    type="button"
                    disabled={cancellingJobId === activeJob.jobId}
                    onClick={() => void handleCancelDownload(activeJob.jobId)}
                    className="min-h-[44px] px-4 rounded-full text-[14px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-400/30 inline-flex items-center gap-1.5 cursor-pointer tabular-nums transition-colors"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <X className="w-4 h-4" />
                    <span>
                      {activeJob.percent ? `Anulează (${activeJob.percent}%)` : 'Anulează'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy || isDone || item.seeders === 0}
                    onClick={() => void handleDownloadTorrent(item)}
                    className={`min-h-[44px] px-5 rounded-full text-[14px] font-medium inline-flex items-center gap-2 transition-colors ${
                      isDone
                        ? 'bg-white/[0.08] text-white/80 cursor-default'
                        : item.seeders === 0
                          ? 'bg-white/[0.04] text-white/30 cursor-not-allowed'
                          : 'apple-surface-elevated hover:bg-white/15 text-white/90 cursor-pointer'
                    }`}
                    style={{ touchAction: 'manipulation' }}
                  >
                    {isDone ? <Check className="w-4 h-4 text-[#D4A853]" /> : <ArrowDownToLine className="w-4 h-4" />}
                    <span>{isDone ? 'Salvat pe QNAP' : 'Salvează'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {torrentError && (
            <div className="relative z-10 text-[13px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-2xl px-4 py-3">
              {torrentError}
            </div>
          )}

          {/* LIVE STREAMING TRACKLIST */}
          <div className="relative z-10 border-t border-white/[0.08] pt-3">
            {isLoadingTracks ? (
              <div className="py-10 flex items-center justify-center gap-2.5 text-[14px] text-white/55">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Se încarcă piesele...</span>
              </div>
            ) : trackData && trackData.tracks.length > 0 ? (
              <div className="divide-y divide-white/[0.06]">
                {trackData.tracks.map((t) => {
                  const streamId = `fl_stream_${item.id}_${t.fileIndex}`;
                  const isCur = currentTrackId === streamId;
                  return (
                    <button
                      key={t.fileIndex}
                      type="button"
                      onClick={() =>
                        onStreamTorrentTrack(
                          item,
                          t,
                          trackData.tracks,
                          torrentCovers[item.id] || trackData.coverUrl
                        )
                      }
                      className={`w-full min-h-[54px] px-3 py-2.5 rounded-xl flex items-center gap-3.5 text-left transition-colors cursor-pointer group ${
                        isCur ? 'bg-white/[0.08]' : 'hover:bg-white/[0.045]'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      <span className="w-6 text-right text-[13px] font-medium text-white/40 tabular-nums shrink-0">
                        {t.trackNumber}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[15px] font-medium truncate ${
                            isCur ? 'text-[#D4A853] font-semibold' : 'text-white/95 group-hover:text-white'
                          }`}
                        >
                          {t.title}
                        </div>
                      </div>
                      <span className="text-[12px] text-white/45 tabular-nums shrink-0">
                        {t.codec} · {formatAudioBytes(t.sizeBytes)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-[14px] text-white/50">Nicio piesă audio</div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* UNIFIED APPLE TOOLBAR: Title + QNAP Folder Pill + Rescan + Grid/List */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <LosslessWaveIcon className="w-6 h-6 text-[#D4A853] shrink-0" />
          <h2 className="text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-white/95 leading-none">
            FLAC
          </h2>
          {albums.length > 0 && (
            <span className="text-[13px] text-white/45 tabular-nums ml-1">
              {albums.length} pe QNAP
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            data-hifi-import-btn="true"
            onClick={() => {
              setImportError(null);
              setImportPanelOpen((v) => !v);
            }}
            className={`min-h-[38px] px-3.5 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              importPanelOpen
                ? 'bg-[#D4A853] text-black font-semibold'
                : 'apple-surface-elevated hover:bg-white/15 text-[#E8C476]'
            }`}
            style={{ touchAction: 'manipulation' }}
            title="Importă Magnet sau .torrent (ex. de pe RuTracker)"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>Magnet / .torrent</span>
          </button>

          <button
            type="button"
            onClick={handleOpenFolderPicker}
            className={`min-h-[38px] px-3.5 rounded-full text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
              folderPickerOpen
                ? 'bg-[#D4A853] text-black font-semibold'
                : 'apple-surface-elevated hover:bg-white/15 text-white/85'
            }`}
            style={{ touchAction: 'manipulation' }}
            title="Folder QNAP"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="max-w-[170px] truncate">{formatShortQnapPath(musicRoot)}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadLibrary(true)}
            disabled={isLoadingLibrary}
            aria-label="Rescanează"
            title="Rescanează"
            className="w-[38px] h-[38px] rounded-full apple-surface-elevated hover:bg-white/15 text-white/80 hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            style={{ touchAction: 'manipulation' }}
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingLibrary ? 'animate-spin' : ''}`} />
          </button>

          {/* Apple Segmented View Control (Grid vs List) */}
          <div
            role="group"
            aria-label="Mod afișare"
            className="inline-flex items-center p-0.5 rounded-full bg-[#141418] border border-white/[0.08]"
          >
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grilă coperți"
              aria-pressed={viewMode === 'grid'}
              className={`w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[#2C2C36] text-white'
                  : 'text-white/45 hover:text-white/80'
              }`}
              style={{ touchAction: 'manipulation' }}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="Listă"
              aria-pressed={viewMode === 'list'}
              className={`w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                viewMode === 'list'
                  ? 'bg-[#2C2C36] text-white'
                  : 'text-white/45 hover:text-white/80'
              }`}
              style={{ touchAction: 'manipulation' }}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* INLINE MAGNET / .TORRENT IMPORT SHEET (RuTracker or any tracker) */}
      {importPanelOpen && (
        <div className="apple-surface-primary rounded-3xl p-4 sm:p-5 space-y-3 border border-[#D4A853]/30">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-white/95">
                Deschide Magnet sau fișier .torrent
              </div>
              <div className="text-[12px] text-white/50 mt-0.5">
                Lipește link-ul Magnet (ex. de pe RuTracker) sau încarcă fișierul .torrent pentru redare instant pe Sonos / salvare pe QNAP.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setImportPanelOpen(false)}
              className="w-9 h-9 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/60 hover:text-white cursor-pointer shrink-0"
              aria-label="Închide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form
            onSubmit={(e) => void handleImportMagnetSubmit(e)}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <input
              type="text"
              value={magnetInput}
              onChange={(e) => setMagnetInput(e.target.value)}
              placeholder="magnet:?xt=urn:btih:..."
              aria-label="Link Magnet"
              className="flex-1 min-w-0 min-h-[44px] px-4 rounded-full bg-black/50 border border-white/15 text-base text-white/95 placeholder:text-white/35 focus:outline-none focus:border-[#D4A853]/60"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={isImportingExternal || !magnetInput.trim()}
                className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-full bg-white hover:bg-white/90 disabled:opacity-40 text-black text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                style={{ touchAction: 'manipulation' }}
              >
                {isImportingExternal ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                <span>Deschide</span>
              </button>

              <input
                ref={torrentFileInputRef}
                type="file"
                accept=".torrent,application/x-bittorrent"
                onChange={(e) => void handleImportTorrentFile(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isImportingExternal}
                onClick={() => torrentFileInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-full apple-surface-elevated hover:bg-white/15 disabled:opacity-40 text-[13px] font-medium text-white/90 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                style={{ touchAction: 'manipulation' }}
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>.torrent</span>
              </button>
            </div>
          </form>

          {importError && (
            <div className="text-[13px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-2xl px-3.5 py-2.5">
              {importError}
            </div>
          )}
        </div>
      )}

      {/* INLINE QNAP FOLDER PICKER SHEET (Only when opened via folder pill) */}
      {folderPickerOpen && (
        <div className="apple-surface-primary rounded-3xl p-4 sm:p-5 space-y-3.5 border border-white/15">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {folderData?.browseDir && (
                <button
                  type="button"
                  onClick={() => void browseQnapFolders(folderData.parentDir || '')}
                  className="w-9 h-9 rounded-full apple-surface-elevated hover:bg-white/15 inline-flex items-center justify-center text-white/85 shrink-0 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                  aria-label="Folder părinte"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div className="text-[15px] font-semibold text-white/95 truncate">
                {folderData?.browseDisplayPath || 'QNAP'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFolderPickerOpen(false)}
              className="w-9 h-9 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-white/60 hover:text-white cursor-pointer shrink-0"
              aria-label="Închide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isLoadingFolders ? (
            <div className="py-6 flex items-center justify-center gap-2 text-[14px] text-white/55">
              <Loader2 className="w-4 h-4 animate-spin" />
              Se încarcă...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto">
              {(folderData?.folders || []).map((f) => {
                const isCurrent = f.path === musicRoot;
                return (
                  <div
                    key={f.path}
                    className={`rounded-2xl px-3 py-2.5 flex items-center gap-2.5 transition-colors ${
                      isCurrent
                        ? 'bg-[#D4A853]/15 border border-[#D4A853]/45'
                        : 'apple-surface-elevated hover:bg-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void browseQnapFolders(f.path)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      <Folder className="w-4 h-4 text-[#D4A853] shrink-0" />
                      <span className="text-[14px] font-medium text-white/95 truncate">
                        {f.name}
                      </span>
                      {f.audioCount > 0 && (
                        <span className="text-[11px] text-white/50 tabular-nums shrink-0">
                          ({f.audioCount})
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isSavingFolder}
                      onClick={() => void handleSelectQnapFolder(f.path)}
                      className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white text-white/90 hover:text-black text-[12px] font-semibold shrink-0 cursor-pointer transition-colors"
                      style={{ touchAction: 'manipulation' }}
                    >
                      {isCurrent ? 'Activ' : 'Alege'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void browseQnapFolders(f.path)}
                      className="text-white/40 hover:text-white shrink-0 cursor-pointer"
                      aria-label={`Deschide ${f.name}`}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {folderData?.browseDir && (
            <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newSubfolderName.trim()) return;
                  void handleSelectQnapFolder(folderData.browseDir, newSubfolderName);
                }}
                className="flex items-center gap-2 flex-1 min-w-0"
              >
                <input
                  type="text"
                  value={newSubfolderName}
                  onChange={(e) => setNewSubfolderName(e.target.value)}
                  placeholder="Folder nou"
                  className="flex-1 min-w-0 min-h-[40px] px-3.5 rounded-full bg-black/50 border border-white/15 text-base text-white/95 placeholder:text-white/40 focus:outline-none focus:border-white/35"
                />
                <button
                  type="submit"
                  disabled={isSavingFolder || !newSubfolderName.trim()}
                  className="min-h-[40px] px-4 rounded-full apple-surface-elevated hover:bg-white/15 disabled:opacity-40 text-[13px] font-medium text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <FolderPlus className="w-4 h-4" />
                  Creează
                </button>
              </form>

              <button
                type="button"
                disabled={isSavingFolder}
                onClick={() => void handleSelectQnapFolder(folderData.browseDir)}
                className="min-h-[40px] px-4 rounded-full bg-white text-black hover:bg-white/90 text-[13px] font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                {isSavingFolder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Folosește {folderData.browseDisplayPath}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ACTIVE DOWNLOADS STRIP WITH INSTANT CANCEL */}
      {downloads.length > 0 && (
        <section className="space-y-2">
          {downloads.slice(0, 6).map((job) => {
            const isRunning =
              job.status === 'starting' ||
              job.status === 'downloading' ||
              job.status === 'indexing';
            const isCancelling = cancellingJobId === job.jobId;
            return (
              <div
                key={job.jobId}
                className="apple-surface-elevated rounded-2xl px-4 py-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold text-white/95 truncate">
                      {job.title}
                    </div>
                    <div className="text-[12px] text-white/55 tabular-nums mt-0.5">
                      {job.status === 'done'
                        ? `Salvat · ${job.filesDone} fișiere`
                        : job.status === 'error'
                          ? job.error || 'Eroare'
                          : job.status === 'indexing'
                            ? 'Se indexează...'
                            : job.status === 'starting'
                              ? 'Se conectează...'
                              : `${job.percent}% · ${formatAudioBytes(job.speedBps)}/s · ${job.filesDone}/${job.filesTotal} · ${job.peers} peers`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isCancelling}
                      onClick={() => void handleCancelDownload(job.jobId)}
                      className={`min-h-[34px] px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                        isRunning
                          ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-400/25'
                          : 'bg-white/[0.07] hover:bg-white/15 text-white/70 hover:text-white'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                      aria-label={isRunning ? 'Anulează descărcarea' : 'Închide'}
                    >
                      {isCancelling ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <X className="w-3.5 h-3.5" />
                      )}
                      {isRunning && <span>Anulează</span>}
                    </button>
                  </div>
                </div>
                {isRunning && (
                  <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D4A853] transition-all duration-300"
                      style={{ width: `${Math.max(4, job.percent)}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {libraryError && (
        <div className="text-[13px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-2xl px-4 py-3">
          {libraryError}
        </div>
      )}

      {/* LOCAL QNAP ALBUM DETAIL OR SAVED ALBUMS GRID (Shown ONLY when albums exist on QNAP) */}
      {selectedAlbum ? (
        <div className="apple-surface-primary rounded-3xl p-5 sm:p-7 space-y-6">
          <button
            type="button"
            onClick={() => setSelectedAlbumId(null)}
            className="min-h-[38px] px-3.5 rounded-full apple-surface-elevated hover:bg-white/15 text-[14px] font-medium text-white/85 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ touchAction: 'manipulation' }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Înapoi</span>
          </button>

          <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-end">
            <div className="w-44 h-44 rounded-2xl overflow-hidden bg-[#18181F] ring-1 ring-inset ring-white/12 shadow-2xl shrink-0 flex items-center justify-center">
              {selectedAlbum.coverUrl ? (
                <img
                  src={buildLocalLibraryAssetUrl(selectedAlbum.coverUrl)}
                  alt={selectedAlbum.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-12 h-12 text-white/25" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/10 text-[12px] font-semibold tabular-nums">
                <LosslessWaveIcon
                  className={`w-3.5 h-3.5 ${selectedAlbum.isHiRes ? 'text-[#D4A853]' : 'text-white/80'}`}
                />
                <span className={selectedAlbum.isHiRes ? 'text-[#E8C476]' : 'text-white/90'}>
                  {selectedAlbum.qualityBadge}
                </span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-bold text-white/95 tracking-tight">
                {selectedAlbum.title}
              </h3>
              <p className="text-[15px] text-white/60">
                <span className="text-[#D4A853] font-medium">{selectedAlbum.artist}</span>
                {selectedAlbum.year ? ` · ${selectedAlbum.year}` : ''} ·{' '}
                {selectedAlbum.trackCount} piese ·{' '}
                {formatAudioBytes(selectedAlbum.totalSizeBytes)}
              </p>
              {selectedAlbumTracks.length > 0 && (
                <div className="pt-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onPlayLocalTrack(selectedAlbumTracks[0], selectedAlbumTracks)
                    }
                    className="min-h-[44px] px-6 rounded-full bg-white hover:bg-white/90 text-black font-semibold text-[15px] inline-flex items-center gap-2 cursor-pointer transition-transform active:scale-95"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Redă
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="divide-y divide-white/[0.06] border-t border-white/[0.08] pt-2">
            {selectedAlbumTracks.map((trk, idx) => {
              const isCur = currentTrackId === trk.id;
              return (
                <button
                  key={trk.id}
                  type="button"
                  onClick={() => onPlayLocalTrack(trk, selectedAlbumTracks)}
                  className={`w-full min-h-[54px] px-3 py-2.5 rounded-xl flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                    isCur ? 'bg-white/[0.08]' : 'hover:bg-white/[0.045]'
                  }`}
                  style={{ touchAction: 'manipulation' }}
                >
                  <span className="w-6 text-right text-[13px] font-medium text-white/40 tabular-nums shrink-0">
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
                    <div className="text-[12px] text-white/45 tabular-nums mt-0.5">
                      {formatLosslessBadge(trk.codec, trk.bitDepth, trk.sampleRateHz)}
                      {trk.bitrateKbps > 0 ? ` · ${trk.bitrateKbps} kbps` : ''}
                    </div>
                  </div>
                  <span className="text-[13px] text-white/50 tabular-nums shrink-0">
                    {formatMusicDuration(trk.durationSec)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : albums.length > 0 ? (
        <section className="space-y-3.5">
          <h3 className="text-[17px] font-semibold tracking-tight text-white/90">
            Pe QNAP
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-5 gap-y-6">
            {albums.map((alb) => (
              <button
                key={alb.id}
                type="button"
                onClick={() => setSelectedAlbumId(alb.id)}
                className="group text-left space-y-2.5 focus:outline-none cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#16161C] ring-1 ring-inset ring-white/10 shadow-[0_14px_32px_rgba(0,0,0,0.5)]">
                  {alb.coverUrl ? (
                    <img
                      src={buildLocalLibraryAssetUrl(alb.coverUrl)}
                      alt={alb.title}
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="absolute inset-0 w-full h-full flex items-center justify-center bg-gradient-to-br from-[#22222C] to-[#121217]">
                      <Disc3 className="w-12 h-12 text-white/25" />
                    </div>
                  )}
                  <span className="apple-liquid-glass-clear absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums">
                    <LosslessWaveIcon
                      className={`w-3 h-3 ${alb.isHiRes ? 'text-[#D4A853]' : 'text-white/85'}`}
                    />
                    <span className={alb.isHiRes ? 'text-[#E8C476]' : 'text-white/90'}>
                      {alb.qualityBadge}
                    </span>
                  </span>
                </div>
                <div className="px-0.5 min-w-0">
                  <div className="text-[15px] font-semibold text-white/95 truncate leading-snug">
                    {alb.title}
                  </div>
                  <div className="text-[13px] text-white/55 truncate mt-0.5">
                    {alb.artist}
                    {alb.year ? ` · ${alb.year}` : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* APPLE SPOTLIGHT SEARCH CAPSULE + SEGMENTED SCOPE BAR + FILTER TOKENS */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runTorrentSearch(query, losslessOnly, sourceFilter);
            }}
            className="relative flex-1 min-w-0"
          >
            {isSearchingTorrents ? (
              <Loader2 className="w-4 h-4 text-white/55 animate-spin absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            ) : (
              <Search className="w-4 h-4 text-white/45 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            )}
            <input
              type="text"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Caută (FileList + Rutor Hi-Res)"
              aria-label="Caută albume FLAC"
              className="w-full min-h-[44px] pl-11 pr-10 rounded-full bg-[#16161C] border border-white/[0.09] text-base text-white/95 placeholder:text-white/40 focus:outline-none focus:border-white/25 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  void runTorrentSearch('', losslessOnly, sourceFilter);
                }}
                aria-label="Șterge căutarea"
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white inline-flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                style={{ touchAction: 'manipulation' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          {/* Source Segmented Control (All vs FileList vs Rutor Hi-Res) */}
          <div
            role="group"
            aria-label="Sursă catalog"
            className="inline-flex items-center p-1 rounded-full bg-[#141418] border border-white/[0.08] self-start sm:self-auto shrink-0"
          >
            {(
              [
                { id: 'all', label: 'Toate' },
                { id: 'filelist', label: 'FileList' },
                { id: 'rutor', label: 'Rutor Hi-Res' },
              ] as const
            ).map((src) => {
              const active = sourceFilter === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (active) return;
                    setSourceFilter(src.id);
                    void runTorrentSearch(query, losslessOnly, src.id);
                  }}
                  className={`min-h-[34px] px-3 rounded-full text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#2C2C36] text-white font-semibold'
                      : 'text-white/55 hover:text-white/85'
                  }`}
                  style={{ touchAction: 'manipulation' }}
                >
                  {src.label}
                </button>
              );
            })}
          </div>

          {/* Apple HIG Segmented Scope Control (replaces raw browser checkbox) */}
          <div
            role="group"
            aria-label="Filtru calitate"
            className="inline-flex items-center p-1 rounded-full bg-[#141418] border border-white/[0.08] self-start sm:self-auto shrink-0"
          >
            <button
              type="button"
              aria-pressed={losslessOnly}
              onClick={() => {
                if (losslessOnly) return;
                setLosslessOnly(true);
                void runTorrentSearch(query, true, sourceFilter);
              }}
              className={`min-h-[34px] px-3.5 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                losslessOnly
                  ? 'bg-[#2C2C36] text-white font-semibold'
                  : 'text-white/55 hover:text-white/85'
              }`}
              style={{ touchAction: 'manipulation' }}
            >
              <LosslessWaveIcon className="w-3.5 h-3.5 text-[#D4A853]" />
              <span>Doar FLAC</span>
            </button>
            <button
              type="button"
              aria-pressed={!losslessOnly}
              onClick={() => {
                if (!losslessOnly) return;
                setLosslessOnly(false);
                void runTorrentSearch(query, false, sourceFilter);
              }}
              className={`min-h-[34px] px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                !losslessOnly
                  ? 'bg-[#2C2C36] text-white font-semibold'
                  : 'text-white/55 hover:text-white/85'
              }`}
              style={{ touchAction: 'manipulation' }}
            >
              Toate
            </button>
          </div>
        </div>

        {/* Apple Filter Tokens Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {FLAC_QUICK_SEARCHES.map((chip) => {
            const isSelected = activeQuery.toLowerCase() === chip.query.toLowerCase();
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setQuery(chip.query);
                  void runTorrentSearch(chip.query, losslessOnly, sourceFilter);
                }}
                className={`min-h-[34px] px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                  isSelected
                    ? 'bg-white text-black font-semibold'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/75 hover:text-white'
                }`}
                style={{ touchAction: 'manipulation' }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {torrentError && (
          <div className="text-[13px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-2xl px-4 py-3">
            {torrentError}
          </div>
        )}

        {/* RESULTS: APPLE MUSIC ALBUM COVER GRID (Default) OR COMPACT ARTWORK LIST */}
        {isSearchingTorrents && torrentResults.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-5 gap-y-7 pt-1">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="space-y-2.5 animate-pulse">
                <div className="aspect-square rounded-2xl bg-white/[0.06]" />
                <div className="h-4 w-3/4 rounded bg-white/[0.06]" />
                <div className="h-3 w-1/2 rounded bg-white/[0.04]" />
              </div>
            ))}
          </div>
        ) : torrentResults.length === 0 ? (
          <div className="py-12 text-center text-[14px] text-white/50">Niciun rezultat</div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-5 gap-y-7 pt-1">
            {torrentResults.map((item) => {
              const coverSrc = resolveDisplayCover(item);
              const activeJob = downloads.find((d) => d.torrentId === item.id);
              const isBusy =
                startingTorrentId === item.id ||
                activeJob?.status === 'starting' ||
                activeJob?.status === 'downloading' ||
                activeJob?.status === 'indexing';
              const isDone = activeJob?.status === 'done';
              const isStreamingThis = streamingTorrentId === item.id;
              const albumDisplay = item.album || item.title;

              return (
                <div key={item.id} className="group flex flex-col min-w-0">
                  {/* Square Apple Music Album Artwork Tile */}
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-[#16161C] ring-1 ring-inset ring-white/[0.09] shadow-[0_14px_34px_rgba(0,0,0,0.55)]">
                    <button
                      type="button"
                      onClick={() => void handleOpenTorrentDetail(item)}
                      className="absolute inset-0 w-full h-full block cursor-pointer focus:outline-none"
                      style={{ touchAction: 'manipulation' }}
                      aria-label={`Deschide ${albumDisplay}`}
                    >
                      {coverSrc ? (
                        <img
                          src={coverSrc}
                          alt={albumDisplay}
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#23232E] via-[#17171E] to-[#0E0E13] p-4">
                          <Disc3 className="w-14 h-14 text-white/20" />
                        </div>
                      )}
                    </button>

                    {/* Subtle dark legibility gradient only along bottom edge for floating Clear Glass controls */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 via-black/25 to-transparent"
                    />

                    {/* Top-Left Clear Liquid Glass Lossless Badge */}
                    <span className="pointer-events-none apple-liquid-glass-clear absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tracking-tight">
                      <LosslessWaveIcon
                        className={`w-3 h-3 ${item.isHiRes24Bit ? 'text-[#D4A853]' : 'text-white/85'}`}
                      />
                      <span className={item.isHiRes24Bit ? 'text-[#E8C476]' : 'text-white/95'}>
                        {getCompactFormatLabel(item)}
                      </span>
                    </span>

                    {/* Bottom-Left Subtle Save / Cancel Clear Glass Orb */}
                    {isBusy && activeJob ? (
                      <button
                        type="button"
                        disabled={cancellingJobId === activeJob.jobId}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCancelDownload(activeJob.jobId);
                        }}
                        aria-label="Anulează descărcarea"
                        title="Anulează descărcarea"
                        className="absolute bottom-2.5 left-2.5 h-9 px-2.5 rounded-full bg-rose-500/85 hover:bg-rose-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer tabular-nums shadow-lg backdrop-blur-md transition-colors"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{activeJob.percent}%</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || isDone || item.seeders === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDownloadTorrent(item);
                        }}
                        aria-label={isDone ? 'Salvat pe QNAP' : 'Salvează pe QNAP'}
                        title={isDone ? 'Salvat pe QNAP' : 'Salvează pe QNAP'}
                        className={`apple-liquid-glass-clear absolute bottom-2.5 left-2.5 w-9 h-9 rounded-full inline-flex items-center justify-center transition-all shadow-lg ${
                          isDone
                            ? 'text-[#D4A853] opacity-100 cursor-default'
                            : item.seeders === 0
                              ? 'opacity-30 cursor-not-allowed text-white/50'
                              : 'text-white/90 hover:bg-white/25 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer'
                        }`}
                        style={{ touchAction: 'manipulation' }}
                      >
                        {isDone ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <ArrowDownToLine className="w-4 h-4" />
                        )}
                      </button>
                    )}

                    {/* Bottom-Right Clear Liquid Glass Instant Stream Play Orb */}
                    <button
                      type="button"
                      disabled={isStreamingThis || item.seeders === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleInstantStreamTorrent(item);
                      }}
                      aria-label={`Redă ${albumDisplay}`}
                      title={`Redă ${albumDisplay}`}
                      className={`apple-liquid-glass-clear absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full inline-flex items-center justify-center shadow-lg transition-all active:scale-95 ${
                        item.seeders === 0
                          ? 'opacity-35 text-white/50 cursor-not-allowed'
                          : 'text-white hover:bg-white hover:text-black cursor-pointer'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      {isStreamingThis ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>

                  {/* Clean Apple Music 3-Line Typography Below Cover */}
                  <button
                    type="button"
                    onClick={() => void handleOpenTorrentDetail(item)}
                    className="mt-2.5 px-0.5 text-left min-w-0 cursor-pointer"
                    style={{ touchAction: 'manipulation' }}
                  >
                    <div className="text-[15px] font-semibold text-white/95 group-hover:text-white truncate leading-snug">
                      {albumDisplay}
                    </div>
                    <div className="text-[13px] text-white/60 truncate mt-0.5">
                      {item.artist}
                    </div>
                    <div className="text-[12px] text-white/40 tabular-nums truncate mt-0.5">
                      {getSourceBadgeLabel(item)}
                      {item.year ? ` · ${item.year}` : ''}
                      {item.sizeBytes > 0 ? ` · ${item.sizeFormatted}` : ''} · {item.seeders}S
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          /* COMPACT ARTWORK LIST VIEW (Zero Blinding White Pill Spam) */
          <div className="apple-surface-primary rounded-3xl divide-y divide-white/[0.06] overflow-hidden">
            {torrentResults.map((item) => {
              const coverSrc = resolveDisplayCover(item);
              const activeJob = downloads.find((d) => d.torrentId === item.id);
              const isBusy =
                startingTorrentId === item.id ||
                activeJob?.status === 'starting' ||
                activeJob?.status === 'downloading' ||
                activeJob?.status === 'indexing';
              const isDone = activeJob?.status === 'done';
              const isExpanded = expandedTorrentId === item.id;
              const isStreamingThis = streamingTorrentId === item.id;
              const trackData = torrentTracksMap[item.id];
              const isLoadingTracks = loadingTracksId === item.id;
              const albumDisplay = item.album || item.title;

              return (
                <div key={item.id} className="hover:bg-white/[0.03] transition-colors">
                  <div className="px-4 py-3 flex items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => void handleInstantStreamTorrent(item)}
                      disabled={isStreamingThis || item.seeders === 0}
                      aria-label={`Redă ${albumDisplay}`}
                      className="relative w-13 h-13 w-[52px] h-[52px] rounded-xl overflow-hidden bg-[#1C1C22] ring-1 ring-inset ring-white/10 shrink-0 flex items-center justify-center group/art cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      {coverSrc ? (
                        <img
                          src={coverSrc}
                          alt={albumDisplay}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Disc3 className="w-6 h-6 text-white/25" />
                      )}
                      <span className="absolute inset-0 bg-black/45 opacity-0 group-hover/art:opacity-100 flex items-center justify-center transition-opacity">
                        {isStreamingThis ? (
                          <Loader2 className="w-4 h-4 text-white animate-spin" />
                        ) : (
                          <Play className="w-4 h-4 text-white fill-current" />
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleTorrentTracks(item)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                      style={{ touchAction: 'manipulation' }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[15px] font-semibold text-white/95 truncate">
                          {albumDisplay}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] text-[11px] font-medium shrink-0">
                          <LosslessWaveIcon
                            className={`w-3 h-3 ${item.isHiRes24Bit ? 'text-[#D4A853]' : 'text-white/75'}`}
                          />
                          <span className={item.isHiRes24Bit ? 'text-[#E8C476]' : 'text-white/80'}>
                            {getCompactFormatLabel(item)}
                          </span>
                        </span>
                      </div>
                      <div className="text-[13px] text-white/55 truncate mt-0.5 tabular-nums">
                        {item.artist}
                        {item.year ? ` · ${item.year}` : ''} · {item.sizeFormatted} ·{' '}
                        {item.seeders} seederi
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isStreamingThis || item.seeders === 0}
                        onClick={() => void handleInstantStreamTorrent(item)}
                        aria-label={`Redă ${albumDisplay}`}
                        title="Redă"
                        className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors ${
                          item.seeders === 0
                            ? 'bg-white/[0.04] text-white/25 cursor-not-allowed'
                            : 'apple-surface-elevated hover:bg-white hover:text-black text-white/90 cursor-pointer'
                        }`}
                        style={{ touchAction: 'manipulation' }}
                      >
                        {isStreamingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>

                      {isBusy && activeJob ? (
                        <button
                          type="button"
                          disabled={cancellingJobId === activeJob.jobId}
                          onClick={() => void handleCancelDownload(activeJob.jobId)}
                          className="h-9 px-3 rounded-full text-[12px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-400/25 inline-flex items-center gap-1 cursor-pointer tabular-nums"
                          style={{ touchAction: 'manipulation' }}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{activeJob.percent}%</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy || isDone || item.seeders === 0}
                          onClick={() => void handleDownloadTorrent(item)}
                          aria-label={isDone ? 'Salvat pe QNAP' : 'Salvează pe QNAP'}
                          title={isDone ? 'Salvat pe QNAP' : 'Salvează pe QNAP'}
                          className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors ${
                            isDone
                              ? 'bg-white/[0.07] text-[#D4A853] cursor-default'
                              : item.seeders === 0
                                ? 'bg-white/[0.03] text-white/25 cursor-not-allowed'
                                : 'hover:bg-white/10 text-white/60 hover:text-white cursor-pointer'
                          }`}
                          style={{ touchAction: 'manipulation' }}
                        >
                          {isDone ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <ArrowDownToLine className="w-4 h-4" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleToggleTorrentTracks(item)}
                        aria-label="Afișează piesele"
                        className="w-8 h-8 rounded-full hover:bg-white/10 text-white/45 hover:text-white inline-flex items-center justify-center cursor-pointer"
                        style={{ touchAction: 'manipulation' }}
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-[#D4A853]" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-3.5 pl-[80px]">
                      {isLoadingTracks ? (
                        <div className="py-3 flex items-center gap-2 text-[13px] text-white/50">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Se încarcă piesele...
                        </div>
                      ) : trackData && trackData.tracks.length > 0 ? (
                        <div className="rounded-2xl bg-black/40 border border-white/[0.07] divide-y divide-white/[0.05] overflow-hidden">
                          {trackData.tracks.map((t) => {
                            const streamId = `fl_stream_${item.id}_${t.fileIndex}`;
                            const isCur = currentTrackId === streamId;
                            return (
                              <button
                                key={t.fileIndex}
                                type="button"
                                onClick={() =>
                                  onStreamTorrentTrack(
                                    item,
                                    t,
                                    trackData.tracks,
                                    torrentCovers[item.id] || trackData.coverUrl
                                  )
                                }
                                className={`w-full min-h-[44px] px-3.5 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                                  isCur ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
                                }`}
                                style={{ touchAction: 'manipulation' }}
                              >
                                <span className="w-5 text-right text-[12px] text-white/40 tabular-nums shrink-0">
                                  {t.trackNumber}
                                </span>
                                <span
                                  className={`flex-1 min-w-0 text-[14px] truncate ${
                                    isCur ? 'text-[#D4A853] font-semibold' : 'text-white/90'
                                  }`}
                                >
                                  {t.title}
                                </span>
                                <span className="text-[12px] text-white/40 tabular-nums shrink-0">
                                  {t.codec} · {formatAudioBytes(t.sizeBytes)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-2 text-[13px] text-white/45">Nicio piesă audio</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
