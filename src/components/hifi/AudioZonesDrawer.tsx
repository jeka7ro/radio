import React, { useEffect, useState } from 'react';
import {
  Bluetooth,
  Cable,
  Check,
  Laptop,
  Link2,
  Loader2,
  Minus,
  Moon,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Speaker,
  Unlink2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  type AudioZoneInfo,
  LOCAL_AUDIO_ZONE_ID,
  type SignalPathGrade,
  type SignalPathSummary,
  buildLocalDeviceSignalPath,
  filterVisibleAudioZones,
  formatDevialetSourceLabel,
  groupAudioZones,
  refreshAudioZones,
  resolveSonosGroupHost,
  saveManualAudioZone,
  setAudioZoneHidden,
  setAudioZoneMute,
  setAudioZoneSyncOffset,
  setAudioZoneVolume,
  setDevialetNightMode,
  setDevialetSource,
  useAudioZones,
} from '../../services/audioZonesClient';

export function getSignalGradeColor(grade?: SignalPathGrade): string {
  if (grade === 'lossless') return '#D4A853';
  if (grade === 'enhanced') return '#E8C476';
  return '#34D399';
}

function formatCleanZoneSubtitle(
  zone: AudioZoneInfo,
  isGrouped: boolean,
  coordinatorName?: string,
  airplaySyncLive = false
): string {
  const raw = (zone.subtitle || '').trim();
  const cleanName = (zone.name || '').trim().toLowerCase();
  const parts = raw
    .split('·')
    .map((p) => p.trim())
    .filter((p) => p && p.toLowerCase() !== cleanName);
  const base =
    parts.join(' · ') ||
    (zone.kind === 'devialet' ? 'Hi-Res 24-bit / 192 kHz' : zone.model || 'Difuzor rețea');
  if (zone.airplaySyncGrouped && airplaySyncLive) {
    const count = zone.airplaySyncMemberIds?.length || 2;
    return `${base} · AirPlay 2 Sync (${count})`;
  }
  if (zone.kind === 'devialet') {
    // Only show active input source (AirPlay 2 / Optical / Bluetooth) while Phantom is actually playing;
    // when PAUSED/STOPPED, DOS2 still returns the stale last input which falsely looks "connected".
    const srcLabel =
      zone.transportState === 'PLAYING'
        ? formatDevialetSourceLabel(zone.devialetSourceType)
        : '';
    return srcLabel ? `${base} · ${srcLabel}` : base;
  }
  if (!isGrouped) return base;
  if (!zone.isCoordinator && coordinatorName && coordinatorName !== zone.name) {
    return `${base} · Grup cu ${coordinatorName}`;
  }
  return `${base} · Grup (${zone.groupMemberIds.length})`;
}

interface SignalPathCardProps {
  signalPath: SignalPathSummary;
  compact?: boolean;
}

export const SignalPathCard: React.FC<SignalPathCardProps> = ({
  signalPath,
  compact = false,
}) => {
  const accent = getSignalGradeColor(signalPath.grade);
  return (
    <div
      className={`rounded-[22px] bg-[#16161C]/90 border border-white/[0.08] ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{
              backgroundColor: accent,
              boxShadow: `0 0 12px ${accent}`,
            }}
          />
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-white/95 truncate">
            {signalPath.headline}
          </span>
        </div>
        <span className="text-[12px] font-semibold text-white/75 tabular-nums shrink-0 px-2.5 py-1 rounded-full bg-white/[0.07]">
          {signalPath.formatBadge}
        </span>
      </div>

      <div className="relative pl-4 space-y-3.5">
        <div className="absolute left-[5px] top-2 bottom-2 w-px bg-white/[0.12]" />
        {signalPath.stages.map((stage, idx) => {
          const dotColor = getSignalGradeColor(stage.grade);
          return (
            <div key={`${stage.kind}_${idx}`} className="relative flex items-start gap-3">
              <span
                className="absolute -left-[15px] top-1.5 w-2 h-2 rounded-full ring-2 ring-[#16161C]"
                style={{ backgroundColor: dotColor }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-white/55 leading-tight">
                  {stage.label}
                </div>
                <div className="text-[14px] font-medium text-white/92 leading-snug break-words mt-0.5">
                  {stage.detail}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface AudioZonesListPanelProps {
  onSelectZone: (zoneId: string) => void;
  currentTrackTitle?: string;
  currentSignalPath?: SignalPathSummary | null;
  showSignalPath?: boolean;
  compact?: boolean;
}

export const AudioZonesListPanel: React.FC<AudioZonesListPanelProps> = ({
  onSelectZone,
  currentTrackTitle,
  currentSignalPath,
  showSignalPath = true,
  compact = false,
}) => {
  const {
    zones,
    activeZoneId,
    remoteNetwork,
    airplaySyncAvailable,
    airplaySyncMemberIds,
    airplaySyncTelemetry,
    isLoading,
    error,
    lanIp,
  } = useAudioZones(true);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [showAddIp, setShowAddIp] = useState(false);
  const [manualIp, setManualIp] = useState('');
  const [manualName, setManualName] = useState('Devialet 108 dB');
  const [manualError, setManualError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showSyncCalibration, setShowSyncCalibration] = useState(false);

  const handleFullScan = async () => {
    const subnetHint = lanIp ? `${lanIp.split('.').slice(0, 3).join('.')}.x` : 'LAN';
    setScanNotice(`Se scanează rețeaua ${subnetHint} pentru Sonos și Devialet…`);
    try {
      const found = await refreshAudioZones(true);
      const online = found.filter((z) => z.online);
      const hasDevialet = online.some((z) => z.kind === 'devialet');
      if (online.length === 0) {
        setScanNotice(`Nicio boxă găsită pe ${subnetHint}. Verifică Wi-Fi-ul boxelor.`);
      } else if (hasDevialet) {
        setScanNotice(`Găsite ${online.length} boxe (${online.map((z) => z.name).join(', ')}).`);
      } else {
        setScanNotice(
          `Găsite ${online.length} boxe (${online.map((z) => z.name).join(', ')}). Dacă Devialet nu apare, verifică să fie pornită pe Wi-Fi ${subnetHint}.`
        );
      }
    } catch {
      setScanNotice('Scanarea rețelei a eșuat.');
    }
  };

  const { visible: visibleZones, hidden: hiddenZones } = filterVisibleAudioZones(zones);
  const onlineSonosZones = visibleZones.filter((z) => z.kind === 'sonos' && z.online);
  const onlineAirPlayZones = visibleZones.filter(
    (z) => z.online && (z.kind === 'devialet' || z.kind === 'sonos')
  );
  const isAirPlaySyncActive =
    airplaySyncMemberIds.length >= 2 && Boolean(airplaySyncTelemetry?.active);
  const hasActiveFilmioTrack = visibleZones.some(
    (z) => z.online && z.transportState === 'PLAYING' && Boolean(z.currentTrack)
  );
  const sonosGroupHost = resolveSonosGroupHost(visibleZones, activeZoneId);
  const activeHardware = zones.find((z) => z.id === activeZoneId) || null;
  const effectiveSignalPath =
    currentSignalPath ||
    activeHardware?.signalPath ||
    (isAirPlaySyncActive
      ? zones.find((z) => z.airplaySyncGrouped && z.signalPath)?.signalPath || null
      : null) ||
    buildLocalDeviceSignalPath({ title: currentTrackTitle });

  const canGroupAllSonos = isAirPlaySyncActive
    ? onlineAirPlayZones.length > airplaySyncMemberIds.length
    : onlineSonosZones.length >= 2 &&
      Boolean(sonosGroupHost) &&
      new Set(onlineSonosZones.map((z) => z.coordinatorId)).size > 1;

  const handleGroupAction = async (
    key: string,
    payload: {
      action: 'join' | 'ungroup' | 'group_all' | 'sync_all' | 'sync_clear' | 'resync';
      mode?: 'sonos' | 'airplay';
      coordinatorId?: string;
      memberId?: string;
    }
  ) => {
    setBusyActionId(key);
    setActionError(null);
    try {
      await groupAudioZones(payload);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Nu am putut actualiza grupul audio.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSyncOffsetChange = async (zoneId: string, nextOffsetMs: number) => {
    const clamped = Math.max(-250, Math.min(250, Math.round(nextOffsetMs)));
    const key = `syncoff_${zoneId}`;
    setBusyActionId(key);
    setActionError(null);
    try {
      await setAudioZoneSyncOffset(zoneId, clamped);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Nu am putut aplica calibrarea acustică.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDevialetSourceAction = async (
    zoneId: string,
    sourceType: 'optical' | 'bluetooth'
  ) => {
    const key = `devsrc_${zoneId}_${sourceType}`;
    setBusyActionId(key);
    setActionError(null);
    try {
      await setDevialetSource(zoneId, sourceType);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : `Nu am putut comuta Phantom pe ${sourceType}.`
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleToggleZoneHidden = async (zone: AudioZoneInfo, nextHidden: boolean) => {
    const key = `hide_${zone.id}`;
    setBusyActionId(key);
    setActionError(null);
    try {
      await setAudioZoneHidden(
        zone.id,
        nextHidden,
        nextHidden && zone.isManual ? zone.ip : undefined
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : nextHidden
            ? 'Nu am putut ascunde boxa din listă.'
            : 'Nu am putut restaura boxa.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSaveManualIp = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const cleanIp = manualIp.trim();
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(cleanIp)) {
      setManualError('Introduceți un IP local valid (ex. 192.168.2.96).');
      return;
    }
    setBusyActionId('manual');
    try {
      await saveManualAudioZone({
        ip: cleanIp,
        name: manualName.trim() || 'Devialet 108 dB',
        kind: 'devialet',
      });
      setManualIp('');
      setShowAddIp(false);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Eroare la salvarea adresei IP.');
    } finally {
      setBusyActionId(null);
    }
  };

  const renderZoneRow = (zone: AudioZoneInfo) => {
    const isSelected = activeZoneId === zone.id;
    const isGrouped = zone.groupMemberIds.length > 1;
    const groupHost = sonosGroupHost;
    const coordinatorZone = zones.find((z) => z.id === zone.coordinatorId);
    const isJoinedToHost =
      Boolean(groupHost) && zone.coordinatorId === groupHost?.coordinatorId;
    const cleanSubtitle = formatCleanZoneSubtitle(
      zone,
      isGrouped,
      coordinatorZone?.name,
      isAirPlaySyncActive
    );

    return (
      <div
        key={zone.id}
        className={`transition-colors ${
          isSelected ? 'bg-[#D4A853]/[0.07]' : 'hover:bg-white/[0.025]'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-3 ${
            compact ? 'px-3.5 py-3' : 'px-4 py-3.5'
          }`}
        >
          <button
            type="button"
            disabled={!zone.online}
            onClick={() => onSelectZone(zone.id)}
            className={`flex-1 min-w-0 text-left flex items-center gap-3.5 min-h-[44px] rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${
              zone.online ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
            }`}
            style={{ touchAction: 'manipulation' }}
          >
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                isSelected
                  ? 'bg-[#D4A853] text-black shadow-[0_0_20px_rgba(212,168,83,0.32)]'
                  : 'bg-white/[0.08] text-white/80'
              }`}
            >
              <Speaker className="w-[18px] h-[18px]" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[15px] font-semibold tracking-[-0.01em] text-white/95 truncate">
                  {zone.name}
                </span>
                {zone.online && zone.transportState === 'PLAYING' && (
                  <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#34D399] shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
                    Redă
                  </span>
                )}
                {!zone.online && (
                  <span className="text-[12px] font-medium text-white/45 shrink-0">Standby</span>
                )}
              </div>
              <div className="text-[13px] text-white/58 truncate mt-0.5 leading-snug">
                {cleanSubtitle}
              </div>
            </div>
          </button>

          {/* Trailing row accessories (Apple HIG: capsule controls + active checkmark) */}
          <div className="shrink-0 flex items-center gap-2">
            {/* Cross-Brand AirPlay 2 PTP Multi-Room Sync (ONLY when actively streaming Filmio Music/Radio — never hijack native Sonos groups!) */}
            {zone.online &&
            airplaySyncAvailable &&
            onlineAirPlayZones.length >= 2 &&
            ((isAirPlaySyncActive && zone.airplaySyncGrouped) ||
              (zone.kind === 'devialet' && (isAirPlaySyncActive || hasActiveFilmioTrack)) ||
              (isAirPlaySyncActive && !isGrouped)) ? (
              zone.airplaySyncGrouped && isAirPlaySyncActive ? (
                <button
                  type="button"
                  disabled={busyActionId !== null}
                  onClick={() =>
                    void handleGroupAction(`ap_ungroup_${zone.id}`, {
                      action: 'ungroup',
                      mode: 'airplay',
                      memberId: zone.id,
                    })
                  }
                  className="min-h-[34px] px-3 rounded-full text-[12px] font-medium bg-[#D4A853]/20 hover:bg-[#D4A853]/30 text-[#E8C476] inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                  style={{ touchAction: 'manipulation' }}
                  title="Scoate boxa din grupul AirPlay 2 Sync"
                >
                  {busyActionId === `ap_ungroup_${zone.id}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Unlink2 className="w-3.5 h-3.5" />
                  )}
                  <span>Separă</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyActionId !== null}
                  onClick={() =>
                    void handleGroupAction(`ap_join_${zone.id}`, {
                      action: 'join',
                      mode: 'airplay',
                      coordinatorId:
                        (isAirPlaySyncActive ? airplaySyncMemberIds[0] : undefined) ||
                        sonosGroupHost?.coordinatorId ||
                        onlineAirPlayZones.find((z) => z.id !== zone.id)?.id,
                      memberId: zone.id,
                    })
                  }
                  className="min-h-[34px] px-3 rounded-full text-[12px] font-medium bg-white/[0.08] hover:bg-white/[0.15] text-white/90 inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                  style={{ touchAction: 'manipulation' }}
                  title="Grupează sincronizat prin AirPlay 2 (Muzică Hi-Fi & Radio)"
                >
                  {busyActionId === `ap_join_${zone.id}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>Grupează</span>
                </button>
              )
            ) : zone.kind === 'sonos' && zone.online && onlineSonosZones.length >= 2 ? (
              <>
                {isGrouped ? (
                  <button
                    type="button"
                    data-audio-zone-ungroup={zone.id}
                    disabled={busyActionId !== null}
                    onClick={() =>
                      void handleGroupAction(`ungroup_${zone.id}`, {
                        action: 'ungroup',
                        memberId: zone.id,
                      })
                    }
                    className="min-h-[34px] px-3 rounded-full text-[12px] font-medium bg-white/[0.08] hover:bg-white/[0.15] text-white/90 inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                    style={{ touchAction: 'manipulation' }}
                    title={
                      zone.isCoordinator
                        ? 'Scoate această boxă din grup (redarea continuă pe celelalte)'
                        : 'Separă camera din grup'
                    }
                  >
                    {busyActionId === `ungroup_${zone.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Unlink2 className="w-3.5 h-3.5" />
                    )}
                    <span>Separă</span>
                  </button>
                ) : !isJoinedToHost && groupHost && groupHost.id !== zone.id ? (
                  <button
                    type="button"
                    disabled={busyActionId !== null}
                    onClick={() =>
                      void handleGroupAction(`join_${zone.id}`, {
                        action: 'join',
                        coordinatorId: groupHost.coordinatorId,
                        memberId: zone.id,
                      })
                    }
                    className="min-h-[34px] px-3 rounded-full text-[12px] font-medium bg-white/[0.08] hover:bg-white/[0.15] text-white/90 inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                    style={{ touchAction: 'manipulation' }}
                    title={`Grupează cu ${groupHost.name}`}
                  >
                    {busyActionId === `join_${zone.id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    <span>Grupează</span>
                  </button>
                ) : null}
              </>
            ) : null}

            {isSelected && (
              <span
                aria-label="Dispozitiv activ"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#D4A853]"
              >
                <Check className="w-[18px] h-[18px]" strokeWidth={2.5} />
              </span>
            )}

            {/* Hide / Remove unwanted speaker from list (1-tap reversible at bottom of sheet) */}
            {zone.transportState !== 'PLAYING' && !isGrouped && !zone.airplaySyncGrouped && (
              <button
                type="button"
                data-audio-zone-hide={zone.id}
                disabled={busyActionId !== null}
                onClick={() => void handleToggleZoneHidden(zone, true)}
                aria-label={`Ascunde ${zone.name} din listă`}
                title="Scoate boxa din listă (o poți restaura oricând)"
                className="w-8 h-8 rounded-full text-white/35 hover:text-rose-400 hover:bg-rose-500/15 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                style={{ touchAction: 'manipulation' }}
              >
                {busyActionId === `hide_${zone.id}` ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <X className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Devialet Phantom Quick Controls Strip (Optical / Bluetooth / Night) */}
        {zone.kind === 'devialet' && zone.online && (
          <div
            className={`${compact ? 'px-3.5 pb-2.5' : 'px-4 pb-2.5'} flex items-center gap-1.5 flex-wrap`}
          >
            {(() => {
              const curSrc = String(zone.devialetSourceType || '').toLowerCase();
              const isOptical = curSrc === 'optical' || curSrc.startsWith('optical');
              const isBluetooth = curSrc === 'bluetooth';
              return (
                <>
                  <button
                    type="button"
                    disabled={busyActionId !== null}
                    aria-pressed={isOptical}
                    onClick={() => void handleDevialetSourceAction(zone.id, 'optical')}
                    className={`min-h-[34px] px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${
                      isOptical
                        ? 'bg-[#D4A853]/20 text-[#E8C476]'
                        : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14] hover:text-white'
                    }`}
                    style={{ touchAction: 'manipulation' }}
                    title="Comută intrarea Phantom pe Optical (TV / Sonos Port)"
                  >
                    {busyActionId === `devsrc_${zone.id}_optical` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Cable className="w-3.5 h-3.5" />
                    )}
                    <span>Optical</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyActionId !== null}
                    aria-pressed={isBluetooth}
                    onClick={() => void handleDevialetSourceAction(zone.id, 'bluetooth')}
                    className={`min-h-[34px] px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${
                      isBluetooth
                        ? 'bg-[#D4A853]/20 text-[#E8C476]'
                        : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14] hover:text-white'
                    }`}
                    style={{ touchAction: 'manipulation' }}
                    title="Comută intrarea Phantom pe Bluetooth"
                  >
                    {busyActionId === `devsrc_${zone.id}_bluetooth` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Bluetooth className="w-3.5 h-3.5" />
                    )}
                    <span>Bluetooth</span>
                  </button>

                  {zone.supportsNightMode && (
                    <button
                      type="button"
                      aria-pressed={Boolean(zone.nightMode)}
                      onClick={() => void setDevialetNightMode(zone.id, !zone.nightMode)}
                      className={`min-h-[34px] px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${
                        zone.nightMode
                          ? 'bg-[#D4A853]/20 text-[#E8C476]'
                          : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14] hover:text-white'
                      }`}
                      style={{ touchAction: 'manipulation' }}
                      title="Devialet Night Mode"
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>Night</span>
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Inline Precision Volume Strip (Apple Control Center inspired, tactile steppers + slider) */}
        {zone.online && (
          <div className={`${compact ? 'px-3.5 pb-3' : 'px-4 pb-3.5'} pt-0.5 flex items-center gap-2`}>
            <button
              type="button"
              aria-label={zone.muted ? `Activează sunetul ${zone.name}` : `Mute ${zone.name}`}
              onClick={() => void setAudioZoneMute(zone.id, !zone.muted).catch(() => {})}
              className="w-9 h-9 rounded-full hover:bg-white/[0.08] inline-flex items-center justify-center text-white/60 hover:text-white shrink-0 cursor-pointer transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
              style={{ touchAction: 'manipulation' }}
            >
              {zone.muted || zone.volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              aria-label={`Scade volum ${zone.name}`}
              onClick={() =>
                void setAudioZoneVolume(
                  zone.id,
                  Math.max(0, (zone.muted ? 0 : zone.volume) - 5)
                ).catch(() => {})
              }
              className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] inline-flex items-center justify-center text-white/85 shrink-0 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
              style={{ touchAction: 'manipulation' }}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={0}
              max={100}
              value={zone.muted ? 0 : zone.volume}
              aria-label={`Volum ${zone.name}`}
              onChange={(e) => {
                const next = Number(e.target.value);
                void setAudioZoneVolume(zone.id, next).catch(() => {});
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.stopPropagation();
                }
              }}
              className="flex-1 min-w-0 h-8 accent-[#D4A853] cursor-pointer"
              style={{ touchAction: 'none' }}
            />

            <button
              type="button"
              aria-label={`Crește volum ${zone.name}`}
              onClick={() =>
                void setAudioZoneVolume(
                  zone.id,
                  Math.min(100, (zone.muted ? 0 : zone.volume) + 5)
                ).catch(() => {})
              }
              className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] inline-flex items-center justify-center text-white/85 shrink-0 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
              style={{ touchAction: 'manipulation' }}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            <span className="w-10 text-right text-[13px] font-semibold text-white/80 tabular-nums shrink-0">
              {zone.muted ? 0 : zone.volume}%
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* SECTION 1: APPLE INSET GROUPED AUDIO OUTPUT LIST */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap px-1">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-white/50">
            Difuzoare și dispozitive
          </h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            {canGroupAllSonos && (
              <button
                type="button"
                disabled={busyActionId !== null}
                onClick={() =>
                  void handleGroupAction('group_all', {
                    action: isAirPlaySyncActive ? 'sync_all' : 'group_all',
                    mode: isAirPlaySyncActive ? 'airplay' : 'sonos',
                    coordinatorId:
                      sonosGroupHost?.coordinatorId || onlineSonosZones[0]?.coordinatorId,
                  })
                }
                className="min-h-[34px] px-3 rounded-full text-[12px] font-medium bg-white/[0.08] hover:bg-white/[0.14] text-white/90 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                style={{ touchAction: 'manipulation' }}
              >
                {busyActionId === 'group_all' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                <span>Grupează toate</span>
              </button>
            )}
            {isAirPlaySyncActive && (
              <button
                type="button"
                disabled={busyActionId !== null}
                onClick={() =>
                  void handleGroupAction('sync_clear', {
                    action: 'sync_clear',
                    mode: 'airplay',
                  })
                }
                className="min-h-[34px] px-3 rounded-full text-[12px] font-medium bg-[#D4A853]/20 hover:bg-[#D4A853]/30 text-[#E8C476] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                style={{ touchAction: 'manipulation' }}
                title="Dezactivează grupul AirPlay 2 Multi-Room"
              >
                {busyActionId === 'sync_clear' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Unlink2 className="w-3.5 h-3.5" />
                )}
                <span>Separă ({airplaySyncMemberIds.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleFullScan()}
              disabled={isLoading}
              className="min-h-[34px] px-3 rounded-full text-[12px] font-medium bg-white/[0.08] hover:bg-white/[0.14] text-white/90 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
              style={{ touchAction: 'manipulation' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#D4A853]' : ''}`} />
              <span>{isLoading ? 'Scanez…' : 'Scanează rețeaua'}</span>
            </button>
          </div>
        </div>

        {scanNotice && (
          <div
            role="status"
            className="text-[13px] text-[#E8C476] bg-[#D4A853]/[0.1] rounded-2xl px-4 py-2.5 leading-snug"
          >
            {scanNotice}
          </div>
        )}

        {(actionError || error) && (
          <div
            role="alert"
            className="text-[13px] text-amber-300 bg-amber-500/12 rounded-2xl px-4 py-2.5 leading-snug"
          >
            {actionError || error}
          </div>
        )}

        {/* Active Cross-Brand AirPlay 2 PTP Sync Telemetry & Optional Acoustic Delay Calibration */}
        {!remoteNetwork && isAirPlaySyncActive && (
          <div className="rounded-2xl bg-[#16161C]/90 border border-[#D4A853]/25 px-3.5 py-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    airplaySyncTelemetry?.active
                      ? airplaySyncTelemetry.maxSkewMs > 20 ||
                        airplaySyncTelemetry.timingMode === 'mixed'
                        ? 'bg-amber-400'
                        : 'bg-[#34D399]'
                      : 'bg-[#D4A853]'
                  }`}
                />
                <span className="text-[12px] font-semibold text-white/90 truncate tabular-nums">
                  {airplaySyncTelemetry?.active
                    ? airplaySyncTelemetry.timingMode === 'ptp'
                      ? `PTP Sync · ${airplaySyncTelemetry.maxSkewMs} ms${airplaySyncTelemetry.buffered ? ' · Buffered' : ''}`
                      : `AirPlay 2 Sync · ${airplaySyncTelemetry.maxSkewMs} ms`
                    : `AirPlay 2 PTP Pregătit (${airplaySyncMemberIds.length})`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {airplaySyncTelemetry?.active && (
                  <button
                    type="button"
                    disabled={busyActionId !== null}
                    onClick={() =>
                      void handleGroupAction('resync', {
                        action: 'resync',
                        mode: 'airplay',
                      })
                    }
                    className="min-h-[32px] px-2.5 rounded-full text-[11px] font-medium bg-white/[0.08] hover:bg-white/[0.15] text-white/90 inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                    style={{ touchAction: 'manipulation' }}
                    title="Re-ancorează toate boxele pe același ceas PTP"
                  >
                    {busyActionId === 'resync' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    <span>Resincronizează</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={showSyncCalibration}
                  onClick={() => setShowSyncCalibration((prev) => !prev)}
                  className={`min-h-[32px] px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70 ${
                    showSyncCalibration
                      ? 'bg-[#D4A853]/20 text-[#E8C476]'
                      : 'bg-white/[0.08] hover:bg-white/[0.15] text-white/85'
                  }`}
                  style={{ touchAction: 'manipulation' }}
                  title="Ajustare fină acustică în milisecunde pe fiecare boxă"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Calibrare ms</span>
                </button>
              </div>
            </div>

            {showSyncCalibration && (
              <div className="pt-2 border-t border-white/[0.07] space-y-2">
                <p className="text-[11px] text-white/50 leading-snug">
                  Dacă o boxă se aude ușor în urmă, scade (ex. -15 ms) sau crește pe cealaltă. Setarea se salvează pe QNAP.
                </p>
                {zones
                  .filter((z) => z.online && airplaySyncMemberIds.includes(z.id))
                  .map((z) => {
                    const offset = z.syncOffsetMs || 0;
                    const busy = busyActionId === `syncoff_${z.id}`;
                    const memberDiag = airplaySyncTelemetry?.members.find(
                      (m) => m.zoneId === z.id
                    );
                    return (
                      <div
                        key={`cal_${z.id}`}
                        className="flex items-center justify-between gap-2 py-1"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[12px] font-medium text-white/90 truncate">
                            {z.name}
                          </div>
                          {memberDiag && memberDiag.deviceRenderMs > 0 && (
                            <div className="text-[10px] text-white/45 tabular-nums">
                              DSP auto: {memberDiag.deviceRenderMs} ms
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyActionId !== null || offset <= -250}
                            aria-label={`Avansează ${z.name} cu 5 ms`}
                            onClick={() => void handleSyncOffsetChange(z.id, offset - 5)}
                            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-40 inline-flex items-center justify-center text-white/90 cursor-pointer transition-all active:scale-95"
                            style={{ touchAction: 'manipulation' }}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyActionId !== null || offset === 0}
                            onClick={() => void handleSyncOffsetChange(z.id, 0)}
                            className="min-w-[60px] h-8 px-2 rounded-full bg-white/[0.05] hover:bg-white/[0.12] disabled:hover:bg-white/[0.05] text-[12px] font-semibold text-white/90 tabular-nums text-center cursor-pointer transition-colors"
                            style={{ touchAction: 'manipulation' }}
                            title="Apasă pentru reset la 0 ms"
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" />
                            ) : offset > 0 ? (
                              `+${offset} ms`
                            ) : (
                              `${offset} ms`
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busyActionId !== null || offset >= 250}
                            aria-label={`Întârzie ${z.name} cu 5 ms`}
                            onClick={() => void handleSyncOffsetChange(z.id, offset + 5)}
                            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-40 inline-flex items-center justify-center text-white/90 cursor-pointer transition-all active:scale-95"
                            style={{ touchAction: 'manipulation' }}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* Unified Apple Inset Grouped Container (zero stacked boxes) */}
        <div
          data-apple-grouped-zones="true"
          className="rounded-[22px] bg-[#16161C]/90 border border-white/[0.08] divide-y divide-white/[0.07] overflow-hidden"
        >
          {/* Row 1: Local Device */}
          <button
            type="button"
            onClick={() => onSelectZone(LOCAL_AUDIO_ZONE_ID)}
            className={`w-full text-left flex items-center justify-between gap-3 min-h-[64px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D4A853]/70 ${
              activeZoneId === LOCAL_AUDIO_ZONE_ID
                ? 'bg-[#D4A853]/[0.07]'
                : 'hover:bg-white/[0.03]'
            } ${compact ? 'px-3.5 py-3' : 'px-4 py-3.5'}`}
            style={{ touchAction: 'manipulation' }}
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  activeZoneId === LOCAL_AUDIO_ZONE_ID
                    ? 'bg-[#D4A853] text-black shadow-[0_0_20px_rgba(212,168,83,0.32)]'
                    : 'bg-white/[0.08] text-white/80'
                }`}
              >
                <Laptop className="w-[18px] h-[18px]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold tracking-[-0.01em] text-white/95 truncate">
                  Acest dispozitiv
                </div>
                <div className="text-[13px] text-white/58 truncate mt-0.5">Redare locală</div>
              </div>
            </div>
            {activeZoneId === LOCAL_AUDIO_ZONE_ID && (
              <span
                aria-label="Dispozitiv activ"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#D4A853] shrink-0"
              >
                <Check className="w-[18px] h-[18px]" strokeWidth={2.5} />
              </span>
            )}
          </button>

          {/* Discovered Hardware Speakers (Devialet + Sonos) — only on Home LAN */}
          {!remoteNetwork && visibleZones.map((zone) => renderZoneRow(zone))}

          {/* Hidden Speakers 1-Tap Restore Strip */}
          {!remoteNetwork && hiddenZones.length > 0 && (
            <div
              data-audio-zones-hidden-bar="true"
              className="px-4 py-2.5 bg-white/[0.015] flex items-center gap-2 flex-wrap"
            >
              <span className="text-[12px] text-white/45 shrink-0">
                Ascunse ({hiddenZones.length}):
              </span>
              {hiddenZones.map((hz) => (
                <button
                  key={`restore_${hz.id}`}
                  type="button"
                  data-audio-zone-restore={hz.id}
                  disabled={busyActionId !== null}
                  onClick={() => void handleToggleZoneHidden(hz, false)}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[30px] px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-[12px] font-medium text-white/75 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors active:scale-95"
                  title={`Afișează din nou ${hz.name}`}
                >
                  {busyActionId === `hide_${hz.id}` ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Plus className="w-3 h-3 text-[#D4A853]" />
                  )}
                  <span>{hz.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Progressive Disclosure Row: Add Speaker by IP… (only on Home LAN) */}
          {!remoteNetwork && (!showAddIp ? (
            <button
              type="button"
              onClick={() => setShowAddIp(true)}
              className="w-full min-h-[52px] px-4 py-3 flex items-center gap-3.5 text-left hover:bg-white/[0.03] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D4A853]/70"
              style={{ touchAction: 'manipulation' }}
            >
              <span className="w-8 h-8 rounded-full bg-[#D4A853]/15 text-[#D4A853] inline-flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4" />
              </span>
              <span className="text-[14px] font-medium text-[#E8C476]">
                Adaugă boxă după IP…
              </span>
            </button>
          ) : (
            <form onSubmit={handleSaveManualIp} className="p-4 space-y-3 bg-white/[0.02]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-semibold text-white/92">
                  Adaugă boxă manual
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddIp(false)}
                  aria-label="Anulează adăugarea IP"
                  className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] inline-flex items-center justify-center text-white/70 hover:text-white cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Nume boxă"
                  aria-label="Nume boxă"
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-black/40 border border-white/[0.12] text-[16px] text-white/95 placeholder:text-white/40 focus:outline-none focus:border-[#D4A853]"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value)}
                  placeholder="ex. 192.168.2.96"
                  aria-label="Adresă IP boxă"
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-black/40 border border-white/[0.12] text-[16px] text-white/95 placeholder:text-white/40 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
              {manualError && <div className="text-[13px] text-rose-400">{manualError}</div>}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busyActionId === 'manual'}
                  className="min-h-[44px] px-5 rounded-full bg-[#D4A853] hover:brightness-110 text-black text-[14px] font-semibold cursor-pointer inline-flex items-center gap-2 transition-all active:scale-95"
                  style={{ touchAction: 'manipulation' }}
                >
                  {busyActionId === 'manual' && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Salvează</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddIp(false)}
                  className="min-h-[44px] px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white/85 text-[14px] font-medium cursor-pointer transition-all active:scale-95"
                  style={{ touchAction: 'manipulation' }}
                >
                  Anulează
                </button>
              </div>
            </form>
          ))}
        </div>
      </section>

      {/* SECTION 2: SIGNAL PATH (Apple Inset Grouped Section) */}
      {showSignalPath && (
        <section className="space-y-2.5">
          <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-white/50 px-1">
            Cale semnal
          </h3>
          <SignalPathCard signalPath={effectiveSignalPath} compact={compact} />
        </section>
      )}
    </div>
  );
};

interface AudioZonesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectZone: (zoneId: string) => void;
  currentTrackTitle?: string;
  currentSignalPath?: SignalPathSummary | null;
  onOpenHiFiStudio?: () => void;
}

export const AudioZonesModal: React.FC<AudioZonesModalProps> = ({
  isOpen,
  onClose,
  onSelectZone,
  currentTrackTitle,
  currentSignalPath,
  onOpenHiFiStudio,
}) => {
  const { coreAvailable, lanIp, isLoading } = useAudioZones(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-5 apple-hifi-root"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.65)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ieșire audio"
        data-audio-zones-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[460px] max-h-[88dvh] overflow-y-auto rounded-t-[32px] sm:rounded-[32px] apple-liquid-glass text-white/95 shadow-[0_32px_80px_rgba(0,0,0,0.75)]"
      >
        {/* Apple HIG 2026 Sheet Header: Grabber (mobile) + Clean Title + Circular Close */}
        <div className="sticky top-0 z-10 px-5 pt-2.5 pb-4 bg-[#1C1C22]/85 backdrop-blur-2xl border-b border-white/[0.08]">
          <div className="sm:hidden flex justify-center pb-2.5">
            <span className="w-9 h-[5px] rounded-full bg-white/30" aria-hidden="true" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-white/95 leading-tight">
                Ieșire audio
              </h2>
              <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-white/55">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    coreAvailable
                      ? 'bg-[#34D399]'
                      : isLoading
                        ? 'bg-[#D4A853] animate-pulse'
                        : 'bg-white/30'
                  }`}
                />
                <span className="truncate tabular-nums">
                  {coreAvailable
                    ? `QNAP Core${lanIp ? ` · ${lanIp}` : ''}`
                    : isLoading
                      ? 'Se conectează la QNAP Core…'
                      : 'QNAP Audio Core offline'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onOpenHiFiStudio && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenHiFiStudio();
                  }}
                  className="min-h-[38px] px-4 rounded-full text-[13px] font-semibold bg-[#D4A853] hover:brightness-110 text-black cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]"
                  style={{ touchAction: 'manipulation' }}
                >
                  Deschide Hi-Fi
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Închide"
                className="w-10 h-10 rounded-full bg-white/[0.1] hover:bg-white/[0.16] inline-flex items-center justify-center text-white/85 hover:text-white cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]/70"
                style={{ touchAction: 'manipulation' }}
              >
                <X className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
          <AudioZonesListPanel
            onSelectZone={(id) => {
              onSelectZone(id);
            }}
            currentTrackTitle={currentTrackTitle}
            currentSignalPath={currentSignalPath}
            showSignalPath
          />
        </div>
      </div>
    </div>
  );
};
