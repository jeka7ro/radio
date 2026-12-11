import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeRemoteId,
  inferRemoteDeviceKind,
  pruneStaleRemoteDevices,
  pickDefaultTargetDevice,
  shouldAcceptRemoteCommand,
  computeRemoteDeviceStateSignature,
  summarizeRemoteProfiles,
  formatRemoteTime,
  type RemoteDeviceState,
  type RemoteCommand,
} from '../src/utils/remoteControlProtocol.ts';
import { RemoteControlHub } from '../src/server/remoteControlServer.ts';
import {
  buildSilentPcmWavBytes,
  buildAppleMediaSessionSnapshot,
  readAppleControlCenterAutoPref,
  writeAppleControlCenterAutoPref,
  APPLE_CONTROL_CENTER_AUTO_STORAGE_KEY,
} from '../src/utils/appleControlCenterHelpers.ts';

describe('Filmio Super Smart Remote Protocol', () => {
  it('sanitizes profile and device IDs safely', () => {
    assert.equal(sanitizeRemoteId('p1'), 'p1');
    assert.equal(sanitizeRemoteId('  ../etc/passwd  ', 'fallback'), 'etcpasswd');
    assert.equal(sanitizeRemoteId('!!!', 'p1'), 'p1');
  });

  it('infers TV vs tablet vs phone vs desktop accurately', () => {
    assert.equal(inferRemoteDeviceKind('LG Smart TV (webOS)'), 'tv');
    assert.equal(inferRemoteDeviceKind('Sony Bravia 4K'), 'tv');
    assert.equal(inferRemoteDeviceKind('iPad Pro'), 'tablet');
    assert.equal(inferRemoteDeviceKind('iPhone 16 Pro'), 'phone');
    assert.equal(inferRemoteDeviceKind('MacBook Pro'), 'desktop');
  });

  it('prunes stale devices and prioritizes active LG Smart TV over idle phone/desktop', () => {
    const now = 1_700_000_000_000;
    const devices: RemoteDeviceState[] = [
      {
        deviceId: 'dev_old',
        deviceName: 'Old TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        updatedAt: now - 150_000,
        mode: 'vod',
      },
      {
        deviceId: 'dev_mac',
        deviceName: 'MacBook Pro',
        deviceType: 'desktop',
        profileId: 'p1',
        profileName: 'JEKA',
        updatedAt: now - 2_000,
        mode: 'idle',
      },
      {
        deviceId: 'dev_lg',
        deviceName: 'LG Smart TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        updatedAt: now - 5_000,
        mode: 'vod',
        vod: {
          id: 'kp_100',
          name: 'Полярный',
          type: 'series',
          season: 4,
          episode: 5,
          currentTime: 320,
          duration: 1500,
          paused: false,
          muted: false,
          volume: 1,
        },
      },
    ];

    const fresh = pruneStaleRemoteDevices(devices, now);
    assert.equal(fresh.length, 2);
    assert.equal(fresh[0].deviceId, 'dev_lg');

    const picked = pickDefaultTargetDevice(fresh);
    assert.equal(picked?.deviceId, 'dev_lg');

    const explicit = pickDefaultTargetDevice(fresh, 'dev_mac');
    assert.equal(explicit?.deviceId, 'dev_mac');
  });

  it('deduplicates commands by cmdId and rejects expired commands', () => {
    const now = 1_700_000_000_000;
    const seen = new Set<string>();
    const validCmd: RemoteCommand = {
      cmdId: 'rcmd_1',
      profileId: 'p1',
      targetDeviceId: 'dev_lg',
      createdAt: now - 1_500,
      type: 'play_pause',
    };
    const expiredCmd: RemoteCommand = {
      cmdId: 'rcmd_old',
      profileId: 'p1',
      targetDeviceId: 'dev_lg',
      createdAt: now - 40_000,
      type: 'pause',
    };

    assert.equal(shouldAcceptRemoteCommand(validCmd, seen, now), true);
    seen.add(validCmd.cmdId);
    assert.equal(shouldAcceptRemoteCommand(validCmd, seen, now), false);
    assert.equal(shouldAcceptRemoteCommand(expiredCmd, seen, now), false);
  });

  it('computes stable state signature ignoring updatedAt and sub-second float jitter', () => {
    const base: RemoteDeviceState = {
      deviceId: 'dev_lg',
      deviceName: 'LG Smart TV',
      deviceType: 'tv',
      profileId: 'p1',
      profileName: 'JEKA',
      updatedAt: 1000,
      mode: 'vod',
      vod: {
        id: 'tt123',
        name: 'Dexter',
        type: 'series',
        season: 1,
        episode: 10,
        currentTime: 42.12,
        duration: 2700.4,
        paused: false,
        muted: false,
        volume: 1,
      },
    };
    const sameSecondLater: RemoteDeviceState = {
      ...base,
      updatedAt: 9999,
      vod: { ...base.vod!, currentTime: 42.89 },
    };
    const nextSecond: RemoteDeviceState = {
      ...base,
      updatedAt: 10500,
      vod: { ...base.vod!, currentTime: 43.01 },
    };

    assert.equal(
      computeRemoteDeviceStateSignature(base),
      computeRemoteDeviceStateSignature(sameSecondLater)
    );
    assert.notEqual(
      computeRemoteDeviceStateSignature(base),
      computeRemoteDeviceStateSignature(nextSecond)
    );
  });

  it('summarizes active profiles with currently playing titles', () => {
    const now = 1_700_000_000_000;
    const summaries = summarizeRemoteProfiles(
      [
        {
          deviceId: 'dev_lg',
          deviceName: 'LG Smart TV',
          deviceType: 'tv',
          profileId: 'p1',
          profileName: 'JEKA',
          updatedAt: now - 1000,
          mode: 'vod',
          vod: {
            id: 'kp_1',
            name: 'Кстати',
            type: 'series',
            season: 1,
            episode: 113,
            currentTime: 900,
            duration: 3600,
            paused: false,
            muted: false,
            volume: 1,
          },
        },
        {
          deviceId: 'dev_kids',
          deviceName: 'iPad Kids',
          deviceType: 'tablet',
          profileId: 'p_kids',
          profileName: 'Kids',
          updatedAt: now - 1000,
          mode: 'idle',
        },
      ],
      now
    );

    assert.equal(summaries.length, 2);
    assert.equal(summaries[0].profileId, 'p1');
    assert.equal(summaries[0].playingCount, 1);
    assert.equal(summaries[0].primaryTitle, 'Кстати · S1:E113');
    assert.equal(summaries[1].profileId, 'p_kids');
    assert.equal(summaries[1].playingCount, 0);
  });

  it('formats playback timestamps cleanly', () => {
    assert.equal(formatRemoteTime(0), '0:00');
    assert.equal(formatRemoteTime(65), '1:05');
    assert.equal(formatRemoteTime(3661), '1:01:01');
  });
});

describe('RemoteControlHub (Multi-Profile Isolation & Command Queue)', () => {
  it('isolates devices per profile and evicts old profile when a TV switches account', () => {
    const hub = new RemoteControlHub();
    const now = 1_700_000_000_000;

    hub.upsertDeviceState(
      {
        deviceId: 'tv_lg_living',
        deviceName: 'LG Smart TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        mode: 'vod',
        vod: {
          id: 'kp_1',
          name: 'Полярный',
          type: 'series',
          season: 4,
          episode: 5,
          currentTime: 100,
          duration: 1500,
          paused: false,
          muted: false,
          volume: 1,
        },
      },
      now
    );

    hub.upsertDeviceState(
      {
        deviceId: 'ipad_kids',
        deviceName: 'iPad Kids',
        deviceType: 'tablet',
        profileId: 'p_kids',
        profileName: 'Kids',
        mode: 'idle',
      },
      now
    );

    assert.equal(hub.getDevicesForProfile('p1', now).length, 1);
    assert.equal(hub.getDevicesForProfile('p_kids', now).length, 1);
    assert.equal(hub.getAllFreshDevices(now).length, 2);

    // Same TV switches profile to p2 -> must disappear from p1
    hub.upsertDeviceState(
      {
        deviceId: 'tv_lg_living',
        deviceName: 'LG Smart TV',
        deviceType: 'tv',
        profileId: 'p2',
        profileName: 'Elena',
        mode: 'idle',
      },
      now + 1000
    );

    assert.equal(hub.getDevicesForProfile('p1', now + 1000).length, 0);
    assert.equal(hub.getDevicesForProfile('p2', now + 1000).length, 1);
  });

  it('queues commands for target device and delivers them cleanly once', () => {
    const hub = new RemoteControlHub();
    const now = 1_700_000_000_000;

    hub.upsertDeviceState(
      {
        deviceId: 'tv_lg_living',
        deviceName: 'LG Smart TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        mode: 'vod',
      },
      now
    );

    const dispatched = hub.dispatchCommand(
      {
        profileId: 'p1',
        targetDeviceId: 'auto',
        type: 'select_episode',
        payload: { season: 2, episode: 7 },
      },
      now + 500
    );

    assert.equal(dispatched.ok, true);
    assert.equal(dispatched.command.targetDeviceId, 'tv_lg_living');

    const firstRead = hub.consumeCommands('p1', 'tv_lg_living', 0, now + 800);
    assert.equal(firstRead.length, 1);
    assert.equal(firstRead[0].type, 'select_episode');
    assert.deepEqual(firstRead[0].payload, { season: 2, episode: 7 });

    // Second consume is empty (idempotent once-delivery)
    const secondRead = hub.consumeCommands('p1', 'tv_lg_living', 0, now + 900);
    assert.equal(secondRead.length, 0);
  });

  it('deduplicates Netlify Blobs writes on tv-remote cloud fallback', async () => {
    let setJsonCount = 0;
    const storeMap = new Map<string, unknown>();
    (globalThis as Record<string, unknown>).__aetherTestRemoteBlobStore = {
      async get(key: string) {
        return storeMap.has(key) ? storeMap.get(key) : null;
      },
      async setJSON(key: string, val: unknown) {
        setJsonCount += 1;
        storeMap.set(key, JSON.parse(JSON.stringify(val)));
      },
    };

    try {
      const mod = await import('../netlify/functions/tv-remote.mjs');
      const handler = mod.default as (req: Request) => Promise<Response>;
      const payload = JSON.stringify({
        deviceId: 'tv_cloud_test',
        deviceName: 'LG Smart TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        mode: 'vod',
        vod: {
          id: 'tt999',
          name: 'Test Movie',
          type: 'movie',
          currentTime: 120,
          duration: 5400,
          paused: false,
          muted: false,
          volume: 1,
        },
      });

      const res1 = await handler(
        new Request('https://filmio.my/api/remote/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        })
      );
      assert.equal(res1.status, 200);
      assert.equal(setJsonCount, 1);

      // Identical second POST within same 5s bucket must NOT write Blobs again
      const res2 = await handler(
        new Request('https://filmio.my/api/remote/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        })
      );
      assert.equal(res2.status, 200);
      assert.equal(setJsonCount, 1);
    } finally {
      delete (globalThis as Record<string, unknown>).__aetherTestRemoteBlobStore;
    }
  });

  it('generates a valid RIFF/WAVE silent PCM audio buffer for Apple Control Center bridge', () => {
    const wav = buildSilentPcmWavBytes(5, 8000);
    // 44-byte WAV header + 5s * 8000 samples * 2 bytes = 80,044 bytes
    assert.equal(wav.byteLength, 44 + 5 * 8000 * 2);
    assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
    assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
    assert.equal(String.fromCharCode(wav[36], wav[37], wav[38], wav[39]), 'data');
  });

  it('builds sanitized Apple MediaSession snapshots with clamped position across VOD/TV/Radio/Idle', () => {
    const vodSnap = buildAppleMediaSessionSnapshot({
      activeVod: {
        id: 'tt13795610',
        name: 'Полярный',
        type: 'series',
        season: 3,
        episode: 12,
        poster: 'https://images.metahub.space/poster/medium/tt13795610/img',
        qualityBadge: '1080p Full HD',
        currentTime: 350,
        duration: 1429,
        paused: false,
      },
      activeLiveTv: null,
      activeRadio: null,
      activeMusic: null,
      shownVodSec: 9999,
      targetDeviceName: 'LG Smart TV',
    });
    assert.equal(vodSnap.hasMedia, true);
    assert.equal(vodSnap.title, 'Полярный');
    assert.equal(vodSnap.artist, 'S3:E12 · LG Smart TV');
    assert.equal(vodSnap.positionSec, 1429); // safely clamped to duration
    assert.equal(vodSnap.isPlaying, true);

    const idleSnap = buildAppleMediaSessionSnapshot({
      activeVod: null,
      activeLiveTv: null,
      activeRadio: null,
      activeMusic: null,
      shownVodSec: 0,
      targetDeviceName: 'LG Smart TV',
    });
    assert.equal(idleSnap.hasMedia, false);
    assert.equal(idleSnap.mediaKind, 'idle');
  });

  it('defaults Apple Control Center auto-activation to ON and respects explicit OFF persistence', () => {
    const bag = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => (bag.has(k) ? bag.get(k)! : null),
      setItem: (k: string, v: string) => {
        bag.set(k, v);
      },
    };

    // Default when unset is auto-enabled
    assert.equal(readAppleControlCenterAutoPref(fakeStorage), true);

    // Explicit OFF persists across reloads
    writeAppleControlCenterAutoPref(false, fakeStorage);
    assert.equal(bag.get(APPLE_CONTROL_CENTER_AUTO_STORAGE_KEY), '0');
    assert.equal(readAppleControlCenterAutoPref(fakeStorage), false);

    // Turning back ON re-enables automatic activation
    writeAppleControlCenterAutoPref(true, fakeStorage);
    assert.equal(bag.get(APPLE_CONTROL_CENTER_AUTO_STORAGE_KEY), '1');
    assert.equal(readAppleControlCenterAutoPref(fakeStorage), true);
  });
});
