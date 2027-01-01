import {
  isProfileRememberedOnDevice,
  loadSharedProfiles,
} from './deviceContinuityService';
import {
  buildPublicShareUrl,
  type SharedVodAdminSummary,
  type SharedVodItemSnapshot,
  type SharedVodPreview,
  type SharedVodScope,
} from '../utils/vodShareHelpers';

export function readVerifiedAdminPin(): string {
  if (typeof window === 'undefined') return '';
  try {
    // 1. Authoritative check: if JEKA (p1) is already unlocked/remembered on this device, use p1's live synced PIN automatically
    const profiles = loadSharedProfiles();
    const adminProf = profiles.find((p) => p.id === 'p1');
    if (adminProf && isProfileRememberedOnDevice(adminProf)) {
      const livePin = String(adminProf.pin || '').trim();
      if (livePin) return livePin;
    }
    // 2. Fallback to direct session/local verified token
    const s =
      window.sessionStorage.getItem('smartcinema_pin_verified_p1') ||
      window.localStorage.getItem('smartcinema_pin_verified_p1') ||
      window.sessionStorage.getItem('filmio_remote_pin_verified_p1') ||
      window.localStorage.getItem('filmio_remote_pin_verified_p1') ||
      '';
    return s.trim();
  } catch {
    return '';
  }
}

export interface CreateVodShareResponse {
  ok: boolean;
  code?: string;
  token?: string;
  pin?: string;
  ttlHours?: number;
  expiresAt?: number;
  allowDownload?: boolean;
  allowSearch?: boolean;
  shareUrl?: string;
  summary?: SharedVodAdminSummary;
}

export async function createVodShareLink(params: {
  item: SharedVodItemSnapshot;
  pin?: string;
  ttlHours?: number;
  scope?: SharedVodScope;
  allowDownload?: boolean;
  allowSearch?: boolean;
  note?: string;
  adminPin?: string;
}): Promise<CreateVodShareResponse> {
  const adminPin = (params.adminPin || readVerifiedAdminPin()).trim();
  try {
    const res = await fetch('/api/vod-share', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminPin ? { 'X-Filmio-Admin-Pin': adminPin } : {}),
      },
      body: JSON.stringify({
        action: 'create',
        adminPin,
        item: params.item,
        pin: params.pin || undefined,
        ttlHours: params.ttlHours || 72,
        scope: params.scope || { mode: 'full' },
        allowDownload: params.allowDownload !== false,
        allowSearch: params.allowSearch === true,
        note: params.note || undefined,
      }),
    });
    const data = (await res.json().catch(() => null)) as CreateVodShareResponse | null;
    if (!data || typeof data !== 'object') {
      return { ok: false, code: 'network_error' };
    }
    if (data.ok && data.token) {
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      return {
        ...data,
        shareUrl: buildPublicShareUrl(data.token, origin),
      };
    }
    return data;
  } catch {
    return { ok: false, code: 'network_error' };
  }
}

export async function listVodShareLinks(params?: {
  vodId?: string;
  adminPin?: string;
}): Promise<{ ok: boolean; code?: string; shares: SharedVodAdminSummary[] }> {
  const adminPin = (params?.adminPin || readVerifiedAdminPin()).trim();
  try {
    const res = await fetch('/api/vod-share', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminPin ? { 'X-Filmio-Admin-Pin': adminPin } : {}),
      },
      body: JSON.stringify({
        action: 'list',
        adminPin,
        vodId: params?.vodId || undefined,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      shares?: SharedVodAdminSummary[];
    } | null;
    if (!data?.ok) {
      return { ok: false, code: data?.code || 'network_error', shares: [] };
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    const shares = Array.isArray(data.shares)
      ? data.shares.map((s) => ({
          ...s,
          shareUrl: buildPublicShareUrl(s.token, origin),
        }))
      : [];
    return { ok: true, shares };
  } catch {
    return { ok: false, code: 'network_error', shares: [] };
  }
}

export async function revokeVodShareLink(
  token: string,
  explicitAdminPin?: string
): Promise<{ ok: boolean; code?: string }> {
  const adminPin = (explicitAdminPin || readVerifiedAdminPin()).trim();
  try {
    const res = await fetch('/api/vod-share', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminPin ? { 'X-Filmio-Admin-Pin': adminPin } : {}),
      },
      body: JSON.stringify({
        action: 'revoke',
        adminPin,
        token,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
    } | null;
    return { ok: Boolean(data?.ok), code: data?.code };
  } catch {
    return { ok: false, code: 'network_error' };
  }
}

export async function fetchVodSharePreview(token: string): Promise<{
  ok: boolean;
  code?: string;
  retryAfterSec?: number;
  expiresAt?: number;
  preview?: SharedVodPreview;
}> {
  try {
    const res = await fetch(
      `/api/vod-share?token=${encodeURIComponent(String(token || '').trim())}`
    );
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      retryAfterSec?: number;
      expiresAt?: number;
      preview?: SharedVodPreview;
    } | null;
    if (!data) return { ok: false, code: 'network_error' };
    return {
      ok: Boolean(data.ok),
      code: data.code,
      retryAfterSec: data.retryAfterSec,
      expiresAt: data.expiresAt,
      preview: data.preview,
    };
  } catch {
    return { ok: false, code: 'network_error' };
  }
}

export async function verifyVodSharePin(
  token: string,
  pin: string
): Promise<{
  ok: boolean;
  code?: string;
  attemptsLeft?: number;
  retryAfterSec?: number;
  expiresAt?: number;
  scope?: SharedVodScope;
  allowDownload?: boolean;
  allowSearch?: boolean;
  item?: SharedVodItemSnapshot;
}> {
  try {
    const res = await fetch('/api/vod-share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify',
        token,
        pin,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      attemptsLeft?: number;
      retryAfterSec?: number;
      expiresAt?: number;
      scope?: SharedVodScope;
      allowDownload?: boolean;
      allowSearch?: boolean;
      item?: SharedVodItemSnapshot;
    } | null;
    if (!data) return { ok: false, code: 'network_error' };
    return {
      ok: Boolean(data.ok),
      code: data.code,
      attemptsLeft: data.attemptsLeft,
      retryAfterSec: data.retryAfterSec,
      expiresAt: data.expiresAt,
      scope: data.scope,
      allowDownload: data.allowDownload !== false,
      allowSearch: data.allowSearch === true,
      item: data.item,
    };
  } catch {
    return { ok: false, code: 'network_error' };
  }
}
