import React, { useState } from 'react';
import {
  Activity,
  Check,
  Laptop,
  Link2,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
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
  groupAudioZones,
  refreshAudioZones,
  saveManualAudioZone,
  setAudioZoneMute,
  setAudioZoneVolume,
  setDevialetNightMode,
  useAudioZones,
} from '../../services/audioZonesClient';

export function getSignalGradeColor(grade?: SignalPathGrade): string {
  if (grade === 'lossless') return '#A78BFA';
  if (grade === 'enhanced') return '#38BDF8';
  return '#34D399';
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
      className={`rounded-2xl border border-white/10 bg-[#11151B]/95 ${
        compact ? 'p-3.5' : 'p-4'
      }`}
    >
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{
              backgroundColor: accent,
              boxShadow: `0 0 12px ${accent}`,
            }}
          />
          <span className="text-sm font-semibold text-[#ECEEF2] truncate">
            {signalPath.headline}
          </span>
        </div>
        <span className="text-xs font-medium text-[#8B95A5] tabular-nums shrink-0 px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08]">
          {signalPath.formatBadge}
        </span>
      </div>

      <div className="relative pl-4 space-y-2.5">
        <div className="absolute left-[5px] top-2 bottom-2 w-px bg-white/15" />
        {signalPath.stages.map((stage, idx) => {
          const dotColor = getSignalGradeColor(stage.grade);
          return (
            <div key={`${stage.kind}_${idx}`} className="relative flex items-start gap-3">
              <span
                className="absolute -left-[15px] top-1.5 w-2 h-2 rounded-full border border-[#090B0E]"
                style={{ backgroundColor: dotColor }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-[#8B95A5] leading-tight">
                  {stage.label}
                </div>
                <div className="text-xs font-medium text-[#ECEEF2] leading-snug break-words">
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
  const { zones, activeZoneId, isLoading, error, coreAvailable, lanIp, coreName } =
    useAudioZones(true);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [showAddIp, setShowAddIp] = useState(false);
  const [manualIp, setManualIp] = useState('');
  const [manualName, setManualName] = useState('Devialet 108 dB');
  const [manualError, setManualError] = useState<string | null>(null);

  const onlineSonosZones = zones.filter((z) => z.kind === 'sonos' && z.online);
  const activeHardware = zones.find((z) => z.id === activeZoneId) || null;
  const effectiveSignalPath =
    currentSignalPath ||
    activeHardware?.signalPath ||
    buildLocalDeviceSignalPath({ title: currentTrackTitle });

  const canGroupAllSonos =
    onlineSonosZones.length >= 2 &&
    new Set(onlineSonosZones.map((z) => z.coordinatorId)).size > 1;

  const handleGroupAction = async (
    key: string,
    payload: {
      action: 'join' | 'ungroup' | 'group_all';
      coordinatorId?: string;
      memberId?: string;
    }
  ) => {
    setBusyActionId(key);
    try {
      await groupAudioZones(payload);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSaveManualIp = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const cleanIp = manualIp.trim();
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(cleanIp)) {
      setManualError('Introduceți un IP local valid (ex. 192.168.2.50).');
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
      setManualError(err instanceof Error ? err.message : 'Eroare salvare IP');
    } finally {
      setBusyActionId(null);
    }
  };

  const renderZoneCard = (zone: AudioZoneInfo) => {
    const isSelected = activeZoneId === zone.id;
    const isGrouped = zone.groupMemberIds.length > 1;
    const groupHost =
      onlineSonosZones.find((z) => z.id === activeZoneId) || onlineSonosZones[0];
    const isJoinedToHost =
      Boolean(groupHost) && zone.coordinatorId === groupHost.coordinatorId;

    return (
      <div
        key={zone.id}
        className={`rounded-2xl border transition-colors ${
          isSelected
            ? 'border-[#D4A853]/70 bg-[#19202A]'
            : 'border-white/[0.08] bg-[#11151B] hover:border-white/20'
        } ${compact ? 'p-3' : 'p-3.5'}`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <button
            type="button"
            disabled={!zone.online}
            onClick={() => onSelectZone(zone.id)}
            className={`flex-1 min-w-0 text-left flex items-start gap-3 min-h-[44px] focus:outline-none ${
              zone.online ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
            }`}
            style={{ touchAction: 'manipulation' }}
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                isSelected
                  ? 'bg-[#D4A853]/20 border-[#D4A853]/60 text-[#D4A853]'
                  : zone.kind === 'devialet'
                    ? 'bg-violet-500/15 border-violet-400/30 text-violet-300'
                    : 'bg-white/[0.05] border-white/10 text-[#ECEEF2]'
              }`}
            >
              <Speaker className="w-4 h-4" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-[#ECEEF2] truncate">
                  {zone.name}
                </span>
                {zone.kind === 'devialet' && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/30">
                    24/192
                  </span>
                )}
                {isSelected && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D4A853]">
                    <Check className="w-3 h-3" /> Activ
                  </span>
                )}
                {!zone.online && (
                  <span className="text-[11px] text-[#8B95A5]">Standby</span>
                )}
                {zone.online && zone.transportState === 'PLAYING' && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#34D399]">
                    <Activity className="w-3 h-3" /> Redă
                  </span>
                )}
              </div>
              <div className="text-xs text-[#8B95A5] truncate mt-0.5">
                {zone.subtitle}
                {isGrouped ? ` · Grup (${zone.groupMemberIds.length})` : ''}
              </div>
            </div>
          </button>

          {/* Sonos multi-room join/ungroup controls */}
          {zone.kind === 'sonos' && zone.online && onlineSonosZones.length >= 2 && (
            <div className="shrink-0 flex items-center gap-1">
              {isGrouped && !zone.isCoordinator ? (
                <button
                  type="button"
                  disabled={busyActionId !== null}
                  onClick={() =>
                    void handleGroupAction(`ungroup_${zone.id}`, {
                      action: 'ungroup',
                      memberId: zone.id,
                    })
                  }
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#ECEEF2] border border-white/10 inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                  title="Separă camera din grup"
                >
                  {busyActionId === `ungroup_${zone.id}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Unlink2 className="w-3.5 h-3.5" />
                  )}
                  Separă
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
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] border border-[#D4A853]/35 inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ touchAction: 'manipulation' }}
                  title={`Grupează cu ${groupHost.name}`}
                >
                  {busyActionId === `join_${zone.id}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  Grupează
                </button>
              ) : null}
            </div>
          )}

          {/* Devialet Night Mode toggle */}
          {zone.kind === 'devialet' && zone.online && zone.supportsNightMode && (
            <button
              type="button"
              onClick={() => void setDevialetNightMode(zone.id, !zone.nightMode)}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer ${
                zone.nightMode
                  ? 'bg-[#D4A853]/20 text-[#D4A853] border-[#D4A853]/40'
                  : 'bg-white/[0.05] text-[#8B95A5] border-white/10 hover:text-white'
              }`}
              style={{ touchAction: 'manipulation' }}
              title="Devialet Night Mode"
            >
              <Moon className="w-3.5 h-3.5" />
              Night
            </button>
          )}
        </div>

        {/* Precision Volume Slider */}
        {zone.online && (
          <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] flex items-center gap-2.5">
            <button
              type="button"
              aria-label={zone.muted ? 'Dezactivează mute' : 'Mute'}
              onClick={() => void setAudioZoneMute(zone.id, !zone.muted)}
              className="w-9 h-9 rounded-lg hover:bg-white/10 inline-flex items-center justify-center text-[#8B95A5] hover:text-white shrink-0 cursor-pointer"
              style={{ touchAction: 'manipulation' }}
            >
              {zone.muted || zone.volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={100}
              value={zone.muted ? 0 : zone.volume}
              aria-label={`Volum ${zone.name}`}
              onChange={(e) => {
                const next = Number(e.target.value);
                void setAudioZoneVolume(zone.id, next);
              }}
              className="flex-1 min-w-0 h-1.5 accent-[#D4A853] cursor-pointer"
            />

            <span className="w-9 text-right text-xs font-medium text-[#ECEEF2] tabular-nums shrink-0">
              {zone.muted ? 0 : zone.volume}%
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Core Header + Rescan + Group All */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[#8B95A5] truncate">
            {coreAvailable
              ? `${coreName}${lanIp ? ` · ${lanIp}` : ''}`
              : 'QNAP Audio Core offline'}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {canGroupAllSonos && (
            <button
              type="button"
              disabled={busyActionId !== null}
              onClick={() =>
                void handleGroupAction('group_all', {
                  action: 'group_all',
                  coordinatorId:
                    onlineSonosZones.find((z) => z.id === activeZoneId)?.coordinatorId ||
                    onlineSonosZones[0].coordinatorId,
                })
              }
              className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] border border-[#D4A853]/35 inline-flex items-center gap-1.5 cursor-pointer"
              style={{ touchAction: 'manipulation' }}
            >
              {busyActionId === 'group_all' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              Grupează toate
            </button>
          )}
          <button
            type="button"
            onClick={() => void refreshAudioZones(true)}
            disabled={isLoading}
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#ECEEF2] border border-white/10 inline-flex items-center gap-1.5 cursor-pointer"
            style={{ touchAction: 'manipulation' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Scanează
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
          {error}
        </div>
      )}

      {/* Local Browser Device Option */}
      <button
        type="button"
        onClick={() => onSelectZone(LOCAL_AUDIO_ZONE_ID)}
        className={`w-full rounded-2xl border text-left transition-colors flex items-center gap-3 min-h-[56px] cursor-pointer focus:outline-none ${
          activeZoneId === LOCAL_AUDIO_ZONE_ID
            ? 'border-[#D4A853]/70 bg-[#19202A]'
            : 'border-white/[0.08] bg-[#11151B] hover:border-white/20'
        } ${compact ? 'p-3' : 'p-3.5'}`}
        style={{ touchAction: 'manipulation' }}
      >
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
            activeZoneId === LOCAL_AUDIO_ZONE_ID
              ? 'bg-[#D4A853]/20 border-[#D4A853]/60 text-[#D4A853]'
              : 'bg-white/[0.05] border-white/10 text-[#ECEEF2]'
          }`}
        >
          <Laptop className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[#ECEEF2]">Acest dispozitiv</span>
            {activeZoneId === LOCAL_AUDIO_ZONE_ID && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D4A853]">
                <Check className="w-3 h-3" /> Activ
              </span>
            )}
          </div>
          <div className="text-xs text-[#8B95A5]">
            Redare locală pe telefon, iPad, Mac sau TV
          </div>
        </div>
      </button>

      {/* Discovered Hardware Zones (Sonos + Devialet) */}
      <div className="space-y-2.5">
        {zones.map((zone) => renderZoneCard(zone))}
      </div>

      {/* Add Manual Speaker IP (e.g. Devialet Phantom 108 dB) */}
      <div className="pt-1">
        {!showAddIp ? (
          <button
            type="button"
            onClick={() => setShowAddIp(true)}
            className="min-h-[38px] px-3 rounded-xl text-xs font-medium text-[#8B95A5] hover:text-[#ECEEF2] bg-white/[0.03] hover:bg-white/[0.07] border border-dashed border-white/15 inline-flex items-center gap-1.5 cursor-pointer"
            style={{ touchAction: 'manipulation' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Adaugă boxă după IP (ex. Devialet 108 dB)
          </button>
        ) : (
          <form
            onSubmit={handleSaveManualIp}
            className="rounded-2xl border border-white/15 bg-[#11151B] p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#ECEEF2]">
                Adaugă Devialet / boxă LAN
              </span>
              <button
                type="button"
                onClick={() => setShowAddIp(false)}
                className="w-7 h-7 rounded-lg hover:bg-white/10 inline-flex items-center justify-center text-[#8B95A5] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Nume (ex. Devialet 108 dB)"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#090B0E] border border-white/15 text-base text-[#ECEEF2] placeholder:text-[#8B95A5]/60 focus:outline-none focus:border-[#D4A853]"
              />
              <input
                type="text"
                inputMode="decimal"
                value={manualIp}
                onChange={(e) => setManualIp(e.target.value)}
                placeholder="IP LAN (ex. 192.168.2.50)"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#090B0E] border border-white/15 text-base text-[#ECEEF2] placeholder:text-[#8B95A5]/60 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
            {manualError && <div className="text-xs text-rose-400">{manualError}</div>}
            <button
              type="submit"
              disabled={busyActionId === 'manual'}
              className="min-h-[44px] px-4 rounded-xl bg-[#D4A853] text-[#090B0E] text-sm font-semibold cursor-pointer inline-flex items-center gap-2"
              style={{ touchAction: 'manipulation' }}
            >
              {busyActionId === 'manual' && <Loader2 className="w-4 h-4 animate-spin" />}
              Salvează și scanează
            </button>
          </form>
        )}
      </div>

      {/* Signal Path schematic */}
      {showSignalPath && <SignalPathCard signalPath={effectiveSignalPath} compact={compact} />}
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
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Zone Audio & Signal Path"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#090B0E] text-[#ECEEF2] shadow-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-3 pb-2 border-b border-white/10">
          <div>
            <h2 className="text-lg font-semibold text-[#ECEEF2] tracking-tight">
              Zone Audio & Signal Path
            </h2>
            <p className="text-xs text-[#8B95A5]">
              Sonos multi-room, Devialet Hi-Res și redare locală
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenHiFiStudio && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHiFiStudio();
                }}
                className="min-h-[40px] px-3 rounded-xl text-xs font-semibold bg-[#D4A853]/15 hover:bg-[#D4A853]/25 text-[#D4A853] border border-[#D4A853]/40 cursor-pointer"
                style={{ touchAction: 'manipulation' }}
              >
                Deschide Hi-Fi
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Închide"
              className="w-10 h-10 rounded-full hover:bg-white/10 inline-flex items-center justify-center text-[#8B95A5] hover:text-white cursor-pointer"
              style={{ touchAction: 'manipulation' }}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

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
  );
};
