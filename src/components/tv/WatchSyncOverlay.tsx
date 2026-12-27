import React from 'react';
import {
  Pause,
  Play,
  RefreshCw,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { RemoteDeviceState } from '../../utils/remoteControlProtocol';
import type { WatchSyncHudState } from '../../hooks/useWatchSync';

interface WatchSyncInviteBannerProps {
  leader: RemoteDeviceState;
  onJoin: () => void;
  onDismiss: () => void;
}

export const WatchSyncInviteBanner: React.FC<WatchSyncInviteBannerProps> = ({
  leader,
  onJoin,
  onDismiss,
}) => {
  const title =
    leader.mode === 'vod' && leader.vod
      ? leader.vod.name
      : leader.mode === 'live_tv' && leader.liveTv
        ? leader.liveTv.name
        : leader.deviceName;
  const sub =
    leader.mode === 'vod' && leader.vod?.type === 'series' && leader.vod.season && leader.vod.episode
      ? `S${leader.vod.season} · Ep. ${leader.vod.episode}`
      : leader.mode === 'live_tv'
        ? leader.liveTv?.epgTitle || 'TV Live'
        : leader.vod?.year || '';

  return (
    <div
      data-watch-sync-invite="true"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[220] w-[min(94vw,640px)] px-3.5 py-2.5 rounded-2xl bg-[#0e1320]/95 backdrop-blur-xl border border-[#E2BE74]/40 shadow-[0_12px_40px_rgba(0,0,0,0.65)] flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="w-9 h-9 rounded-xl bg-[#E2BE74]/15 border border-[#E2BE74]/35 flex items-center justify-center text-[#E2BE74] shrink-0 relative">
          <Tv className="w-4 h-4" aria-hidden="true" />
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0e1320] animate-pulse" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 truncate">
            Pe {leader.deviceName} acum
          </div>
          <div className="text-xs sm:text-sm font-semibold text-white truncate">
            {title}
            {sub ? <span className="text-zinc-400 font-normal"> · {sub}</span> : null}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          data-watch-sync-join-btn="true"
          onClick={onJoin}
          style={{ touchAction: 'manipulation' }}
          className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#E2BE74] hover:bg-[#ecd091] text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 shadow cursor-pointer whitespace-nowrap active:scale-95 transition"
        >
          <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
          <span>Urmărește Sincron</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Închide notificarea Super Sync"
          style={{ touchAction: 'manipulation' }}
          className="min-w-[34px] min-h-[34px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

interface WatchSyncActiveHudProps {
  hud: WatchSyncHudState;
  onToggleLocalMute: () => void;
  onToggleSharedPlayPause: () => void;
  onForceResync: () => void;
  onStopSync: () => void;
}

export const WatchSyncActiveHud: React.FC<WatchSyncActiveHudProps> = ({
  hud,
  onToggleLocalMute,
  onToggleSharedPlayPause,
  onForceResync,
  onStopSync,
}) => {
  const absMs = Math.abs(hud.driftMs);
  const isLocked = hud.lockState === 'locked';
  const isPaused =
    hud.lockState === 'paused_with_leader' ||
    hud.lockState === 'buffering_with_leader';

  const statusText = isPaused
    ? hud.lockState === 'buffering_with_leader'
      ? `Buffering (${hud.leaderName})`
      : `Pauză (${hud.leaderName})`
    : isLocked
      ? `±${absMs}ms`
      : hud.lockState === 'seeking'
        ? 'Aliniere...'
        : `${hud.driftMs >= 0 ? '+' : '-'}${(absMs / 1000).toFixed(1)}s`;

  const dotClass = isPaused
    ? 'bg-sky-400'
    : isLocked
      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
      : 'bg-amber-400 animate-pulse';

  return (
    <div
      data-watch-sync-hud="true"
      data-watch-sync-state={hud.lockState}
      data-watch-sync-drift-ms={String(hud.driftMs)}
      style={{
        bottom: 'max(4.75rem, calc(env(safe-area-inset-bottom, 0px) + 4.25rem))',
      }}
      className="fixed right-3 z-[360] max-w-[94vw] px-3 py-1.5 rounded-full bg-black/82 hover:bg-black/95 backdrop-blur-xl border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.75)] flex items-center gap-2 text-xs text-white select-none"
    >
      <div className="flex items-center gap-2 min-w-0 pr-1">
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
        <span className="font-extrabold tracking-wide text-[11px] uppercase text-[#E2BE74] shrink-0">
          SUPER SYNC
        </span>
        <span className="text-zinc-300 truncate max-w-[140px] sm:max-w-[200px] hidden sm:inline">
          {hud.leaderName}
        </span>
        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
            isLocked
              ? 'bg-emerald-500/20 text-emerald-300'
              : isPaused
                ? 'bg-sky-500/20 text-sky-300'
                : 'bg-amber-500/20 text-amber-300'
          }`}
        >
          {statusText}
        </span>
      </div>

      <div className="flex items-center gap-1 shrink-0 border-l border-white/15 pl-2">
        <button
          type="button"
          data-watch-sync-mute-btn="true"
          onClick={onToggleLocalMute}
          title={
            hud.isLocalMuted
              ? 'Pornește sunetul pe acest device'
              : 'Oprește sunetul local (TV rămâne cu sunet)'
          }
          style={{ touchAction: 'manipulation' }}
          className={`min-w-[32px] min-h-[32px] px-2 rounded-full flex items-center justify-center gap-1 cursor-pointer transition ${
            hud.isLocalMuted
              ? 'bg-amber-500/25 text-amber-300 border border-amber-400/40'
              : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          {hud.isLocalMuted ? (
            <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          data-watch-sync-playpause-btn="true"
          onClick={onToggleSharedPlayPause}
          title="Pauză / Redare sincron pe ambele ecrane"
          style={{ touchAction: 'manipulation' }}
          className="min-w-[32px] min-h-[32px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition"
        >
          {hud.leaderPaused ? (
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
          ) : (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          data-watch-sync-resync-btn="true"
          onClick={onForceResync}
          title="Re-sincronizează instant"
          style={{ touchAction: 'manipulation' }}
          className="min-w-[32px] min-h-[32px] rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer transition"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          data-watch-sync-stop-btn="true"
          onClick={onStopSync}
          title="Oprește Super Sync (continuă independent)"
          style={{ touchAction: 'manipulation' }}
          className="min-h-[32px] px-2.5 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Stop Sync</span>
        </button>
      </div>
    </div>
  );
};
