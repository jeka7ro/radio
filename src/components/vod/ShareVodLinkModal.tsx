import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  createVodShareLink,
  listVodShareLinks,
  readVerifiedAdminPin,
  revokeVodShareLink,
} from '../../services/vodShareService';
import {
  formatShareInviteMessage,
  formatShareRemainingLabel,
  type SharedVodAdminSummary,
  type SharedVodItemSnapshot,
  type SharedVodScope,
} from '../../utils/vodShareHelpers';

interface ShareVodLinkModalProps {
  isOpen: boolean;
  item: SharedVodItemSnapshot | null;
  selectedSeason?: number;
  selectedEpisode?: number;
  adminPin?: string;
  onClose: () => void;
}

const TTL_OPTIONS = [
  { hours: 24, label: '24 ore' },
  { hours: 72, label: '3 zile' },
  { hours: 168, label: '7 zile' },
  { hours: 720, label: '30 zile' },
] as const;

function makeClientRandomPin(): string {
  const n = Math.floor(1000 + Math.random() * 9000);
  return String(n);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const ShareVodLinkModal: React.FC<ShareVodLinkModalProps> = ({
  isOpen,
  item,
  selectedSeason = 1,
  selectedEpisode = 1,
  adminPin,
  onClose,
}) => {
  const [pinInput, setPinInput] = useState<string>(() => makeClientRandomPin());
  const [ttlHours, setTtlHours] = useState<number>(72);
  const [scopeMode, setScopeMode] = useState<'full' | 'season' | 'episode'>('full');
  const [allowDownload, setAllowDownload] = useState<boolean>(true);
  const [allowSearch, setAllowSearch] = useState<boolean>(false);
  const [noteInput, setNoteInput] = useState<string>('');
  const [adminPinOverride, setAdminPinOverride] = useState<string>('');
  const [needsAdminPinPrompt, setNeedsAdminPinPrompt] = useState<boolean>(false);

  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdShare, setCreatedShare] = useState<{
    token: string;
    shareUrl: string;
    pin: string;
    ttlHours: number;
    expiresAt: number;
    scope: SharedVodScope;
  } | null>(null);
  const [copiedMode, setCopiedMode] = useState<'invite' | 'link' | null>(null);

  const [activeShares, setActiveShares] = useState<SharedVodAdminSummary[]>([]);
  const [isLoadingShares, setIsLoadingShares] = useState<boolean>(false);
  const [revokingToken, setRevokingToken] = useState<string | null>(null);

  const effectiveAdminPin =
    adminPinOverride.trim() || String(adminPin || '').trim() || readVerifiedAdminPin();

  const refreshActiveShares = useCallback(async () => {
    if (!item?.id) return;
    setIsLoadingShares(true);
    try {
      const res = await listVodShareLinks({
        vodId: item.imdbId || item.id,
        adminPin: effectiveAdminPin || undefined,
      });
      if (res.ok) {
        setActiveShares(res.shares);
        setNeedsAdminPinPrompt(false);
      } else if (res.code === 'unauthorized') {
        setNeedsAdminPinPrompt(true);
      }
    } finally {
      setIsLoadingShares(false);
    }
  }, [item?.id, item?.imdbId, effectiveAdminPin]);

  useEffect(() => {
    if (!isOpen || !item) return;
    setPinInput(makeClientRandomPin());
    setTtlHours(72);
    setScopeMode('full');
    setAllowDownload(true);
    setAllowSearch(false);
    setNoteInput('');
    setCreatedShare(null);
    setErrorMsg(null);
    setCopiedMode(null);
    void refreshActiveShares();
  }, [isOpen, item?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  const activeScope = useMemo<SharedVodScope>(() => {
    if (!item || item.type !== 'series' || scopeMode === 'full') {
      return { mode: 'full' };
    }
    if (scopeMode === 'episode') {
      return { mode: 'episode', season: selectedSeason, episode: selectedEpisode };
    }
    return { mode: 'season', season: selectedSeason };
  }, [item, scopeMode, selectedSeason, selectedEpisode]);

  const inviteText = useMemo(() => {
    if (!createdShare || !item) return '';
    return formatShareInviteMessage({
      title: item.name,
      year: item.year || (item.releaseInfo ? String(item.releaseInfo).slice(0, 4) : undefined),
      shareUrl: createdShare.shareUrl,
      pin: createdShare.pin,
      ttlHours: createdShare.ttlHours,
      scope: createdShare.scope,
    });
  }, [createdShare, item]);

  if (!isOpen || !item) return null;

  const handleGenerate = async () => {
    const cleanPin = pinInput.replace(/\D+/g, '').trim();
    if (cleanPin.length < 4 || cleanPin.length > 8) {
      setErrorMsg('Codul PIN trebuie să aibă între 4 și 8 cifre.');
      return;
    }
    setIsCreating(true);
    setErrorMsg(null);
    try {
      const res = await createVodShareLink({
        item,
        pin: cleanPin,
        ttlHours,
        scope: activeScope,
        allowDownload,
        allowSearch,
        note: noteInput.trim() || undefined,
        adminPin: effectiveAdminPin || undefined,
      });
      if (!res.ok || !res.token || !res.shareUrl || !res.pin) {
        if (res.code === 'unauthorized') {
          setNeedsAdminPinPrompt(true);
          setErrorMsg('Introdu PIN-ul profilului JEKA pentru a genera linkul privat.');
        } else if (res.code === 'invalid_item') {
          setErrorMsg('Acest titlu nu poate fi partajat.');
        } else {
          setErrorMsg('Nu am putut genera linkul acum. Verifică conexiunea și încearcă din nou.');
        }
        return;
      }
      setNeedsAdminPinPrompt(false);
      setCreatedShare({
        token: res.token,
        shareUrl: res.shareUrl,
        pin: res.pin,
        ttlHours: res.ttlHours || ttlHours,
        expiresAt: res.expiresAt || Date.now() + ttlHours * 3600 * 1000,
        scope: activeScope,
      });
      void refreshActiveShares();
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!inviteText) return;
    if (await copyTextToClipboard(inviteText)) {
      setCopiedMode('invite');
      window.setTimeout(() => setCopiedMode(null), 2400);
    }
  };

  const handleCopyLinkOnly = async () => {
    if (!createdShare?.shareUrl) return;
    if (await copyTextToClipboard(createdShare.shareUrl)) {
      setCopiedMode('link');
      window.setTimeout(() => setCopiedMode(null), 2400);
    }
  };

  const handleNativeShare = async () => {
    if (!createdShare || !item) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: item.name,
          text: inviteText,
        });
        return;
      } catch {
        // user cancelled or unsupported -> fall back to copy
      }
    }
    await handleCopyInvite();
  };

  const handleRevoke = async (token: string) => {
    setRevokingToken(token);
    try {
      const res = await revokeVodShareLink(token, effectiveAdminPin || undefined);
      if (res.ok) {
        setActiveShares((prev) => prev.filter((s) => s.token !== token));
        if (createdShare?.token === token) {
          setCreatedShare(null);
        }
      }
    } finally {
      setRevokingToken(null);
    }
  };

  return (
    <div
      data-share-vod-modal="true"
      className="fixed inset-0 z-[260] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Trimite link cu PIN pentru ${item.name}`}
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        className="relative w-full sm:max-w-lg max-h-[90dvh] rounded-t-[28px] sm:rounded-[28px] bg-[#111319] border border-white/15 shadow-[0_28px_90px_rgba(0,0,0,0.88)] overflow-hidden flex flex-col text-white"
      >
        {/* Pinned Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Închide fereastra de partajare"
          style={{ touchAction: 'manipulation' }}
          className="absolute top-3.5 right-3.5 z-20 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center cursor-pointer transition active:scale-95"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Header: Movie Poster + Title */}
          <div className="flex items-center gap-3.5 pr-12 min-w-0">
            {item.poster ? (
              <img
                src={item.poster}
                alt={item.name}
                referrerPolicy="no-referrer"
                className="w-12 h-[72px] rounded-xl object-cover shrink-0 border border-white/15 bg-zinc-900"
              />
            ) : (
              <div className="w-12 h-[72px] rounded-xl bg-white/10 border border-white/15 shrink-0 flex items-center justify-center text-[#E2BE74]">
                <Lock className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E2BE74]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Link privat cu PIN</span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-white truncate mt-0.5">
                {item.name}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 leading-snug">
                Persoana vede strict acest {item.type === 'series' ? 'serial' : 'film'}, fără acces la catalog sau conturi.
              </p>
            </div>
          </div>

          {!createdShare ? (
            <div className="space-y-4">
              {needsAdminPinPrompt && (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3.5 space-y-2">
                  <label
                    htmlFor="share-admin-pin"
                    className="block text-xs font-semibold text-amber-200"
                  >
                    Confirmă PIN-ul administratorului (JEKA)
                  </label>
                  <input
                    id="share-admin-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={adminPinOverride}
                    onChange={(e) => setAdminPinOverride(e.target.value.replace(/\D+/g, ''))}
                    placeholder="PIN profil JEKA"
                    className="w-full h-11 px-3.5 rounded-xl bg-black/50 border border-white/20 text-base font-semibold tracking-widest text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#E2BE74] tabular-nums"
                  />
                </div>
              )}

              {/* Guest PIN Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="share-guest-pin"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Cod PIN pentru invitat (4–8 cifre)
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <KeyRound className="w-4 h-4 text-[#E2BE74] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="share-guest-pin"
                      data-share-pin-input="true"
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D+/g, '').slice(0, 8))}
                      className="w-full h-12 pl-10 pr-4 rounded-2xl bg-white/[0.06] border border-white/15 text-lg font-bold tracking-[0.22em] text-white focus:outline-none focus:border-[#E2BE74] tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPinInput(makeClientRandomPin())}
                    title="Generează alt PIN aleatoriu"
                    style={{ touchAction: 'manipulation' }}
                    className="h-12 px-3.5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition active:scale-95"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Alt PIN</span>
                  </button>
                </div>
              </div>

              {/* Expiration Selector */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-zinc-300">
                  Valabilitate link
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {TTL_OPTIONS.map((opt) => {
                    const active = ttlHours === opt.hours;
                    return (
                      <button
                        key={opt.hours}
                        type="button"
                        onClick={() => setTtlHours(opt.hours)}
                        style={{ touchAction: 'manipulation' }}
                        className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                          active
                            ? 'bg-[#E2BE74] text-black border-[#E2BE74] shadow'
                            : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border-white/12'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Series Scope (Full Series vs Current Season vs Current Episode) */}
              {item.type === 'series' && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-zinc-300">
                    Acces la episoade
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'full', label: 'Tot serialul' },
                        { id: 'season', label: `Doar Sez. ${selectedSeason}` },
                        { id: 'episode', label: `Doar S${selectedSeason}:E${selectedEpisode}` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScopeMode(opt.id)}
                        style={{ touchAction: 'manipulation' }}
                        className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border transition cursor-pointer truncate ${
                          scopeMode === opt.id
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border-white/12'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Guest Permissions: Download (ON by default) & Optional Search (OFF by default) */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-zinc-300">
                  Permisiuni invitat
                </span>
                <div className="space-y-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowDownload}
                    data-share-toggle-download="true"
                    onClick={() => setAllowDownload((v) => !v)}
                    style={{ touchAction: 'manipulation' }}
                    className={`w-full min-h-[50px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                      allowDownload
                        ? 'bg-[#E2BE74]/14 border-[#E2BE74]/40 text-white'
                        : 'bg-white/[0.04] border-white/12 text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Download className={`w-4 h-4 shrink-0 ${allowDownload ? 'text-[#E2BE74]' : 'text-zinc-400'}`} />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold leading-tight">
                          Permite descărcare (Video + Subtitrare .SRT)
                        </div>
                        <div className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                          Poate salva fișierul MP4 + subtitrarea RO/EN/RU sau offline.
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-11 h-6 rounded-full p-0.5 transition shrink-0 flex items-center ${
                        allowDownload ? 'bg-[#E2BE74] justify-end' : 'bg-white/15 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow" />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowSearch}
                    data-share-toggle-search="true"
                    onClick={() => setAllowSearch((v) => !v)}
                    style={{ touchAction: 'manipulation' }}
                    className={`w-full min-h-[50px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                      allowSearch
                        ? 'bg-[#E2BE74]/14 border-[#E2BE74]/40 text-white'
                        : 'bg-white/[0.04] border-white/12 text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Search className={`w-4 h-4 shrink-0 ${allowSearch ? 'text-[#E2BE74]' : 'text-zinc-400'}`} />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold leading-tight">
                          Permite căutare și alte filme / seriale
                        </div>
                        <div className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                          Opțional — doar filme & seriale normale (zero 18+, TV sau conturi).
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-11 h-6 rounded-full p-0.5 transition shrink-0 flex items-center ${
                        allowSearch ? 'bg-[#E2BE74] justify-end' : 'bg-white/15 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow" />
                    </span>
                  </button>
                </div>
              </div>

              {/* Optional label (who you sent it to) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="share-note-input"
                  className="block text-xs font-semibold text-zinc-400"
                >
                  Notiță opțională (ex. „pentru Mihai”)
                </label>
                <input
                  id="share-note-input"
                  type="text"
                  maxLength={80}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Doar pentru tine, nu apare la destinatar"
                  className="w-full h-11 px-3.5 rounded-2xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs font-semibold"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                data-share-generate-btn="true"
                disabled={isCreating}
                onClick={() => void handleGenerate()}
                style={{ touchAction: 'manipulation' }}
                className="w-full min-h-[50px] rounded-2xl bg-[#E2BE74] hover:bg-[#ecd091] active:scale-[0.99] text-black font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-[0_10px_28px_rgba(226,190,116,0.28)] disabled:opacity-60"
              >
                {isCreating ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Link2 className="w-5 h-5" />
                )}
                <span>Generează link privat cu PIN</span>
              </button>
            </div>
          ) : (
            <div data-share-created-panel="true" className="space-y-4">
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5">
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Link privat pregătit</span>
                  </span>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    {formatShareRemainingLabel(createdShare.expiresAt)}
                  </span>
                </div>

                <div className="rounded-xl bg-black/50 border border-white/10 p-3 space-y-2">
                  <div className="text-xs text-zinc-400">Link direct (fără acces la platformă)</div>
                  <div
                    data-share-created-url="true"
                    className="text-sm font-semibold text-white break-all select-all"
                  >
                    {createdShare.shareUrl}
                  </div>
                  <div className="pt-1.5 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="text-xs text-zinc-400">Cod PIN</span>
                    <span
                      data-share-created-pin="true"
                      className="px-3 py-1 rounded-lg bg-[#E2BE74]/20 border border-[#E2BE74]/40 text-[#E2BE74] text-base font-extrabold tracking-[0.2em] tabular-nums select-all"
                    >
                      {createdShare.pin}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    data-share-copy-invite-btn="true"
                    onClick={() => void handleCopyInvite()}
                    style={{ touchAction: 'manipulation' }}
                    className="min-h-[46px] px-4 rounded-xl bg-[#E2BE74] hover:bg-[#ecd091] text-black font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98]"
                  >
                    {copiedMode === 'invite' ? (
                      <>
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>Copiat!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copiază Link + PIN</span>
                      </>
                    )}
                  </button>

                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                    <button
                      type="button"
                      onClick={() => void handleNativeShare()}
                      style={{ touchAction: 'manipulation' }}
                      className="min-h-[46px] px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white font-semibold text-sm border border-white/15 inline-flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98]"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Trimite pe WhatsApp…</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleCopyLinkOnly()}
                      style={{ touchAction: 'manipulation' }}
                      className="min-h-[46px] px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white font-semibold text-sm border border-white/15 inline-flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98]"
                    >
                      {copiedMode === 'link' ? (
                        <>
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>Link copiat!</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="w-4 h-4" />
                          <span>Copiază doar link</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCreatedShare(null);
                  setPinInput(makeClientRandomPin());
                }}
                style={{ touchAction: 'manipulation' }}
                className="w-full min-h-[44px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-xs font-semibold border border-white/10 cursor-pointer"
              >
                Generează încă un link cu alt PIN
              </button>
            </div>
          )}

          {/* Active links list with instant Revoke */}
          {(isLoadingShares || activeShares.length > 0) && (
            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-400">
                  Linkuri active pentru acest titlu ({activeShares.length})
                </span>
                {isLoadingShares && <Loader2 className="w-3.5 h-3.5 text-zinc-400 animate-spin" />}
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {activeShares.map((sh) => (
                  <div
                    key={sh.token}
                    className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white truncate">
                        {sh.note || `/share/${sh.token}`}
                      </div>
                      <div className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
                        {formatShareRemainingLabel(sh.expiresAt)} · {sh.viewsCount}{' '}
                        {sh.viewsCount === 1 ? 'accesare' : 'accesări'}
                        {sh.allowDownload ? ' · Download' : ''}
                        {sh.allowSearch ? ' · Search' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={revokingToken === sh.token}
                      onClick={() => void handleRevoke(sh.token)}
                      style={{ touchAction: 'manipulation' }}
                      className="min-h-[36px] px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-400/30 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {revokingToken === sh.token ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>Revocă</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
