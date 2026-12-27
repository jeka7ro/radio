import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeRemoteId,
  inferRemoteDeviceKind,
  pruneStaleRemoteDevices,
  pickDefaultTargetDevice,
  resolveStrictTargetDevice,
  resolveAutoActiveTargetDevice,
  isRemoteDeviceActivelyPlaying,
  shouldAcceptRemoteCommand,
  computeRemoteDeviceStateSignature,
  summarizeRemoteProfiles,
  formatRemoteTime,
  formatLiveVideoQualityBadge,
  inferLiveTvQualityBadge,
  type RemoteDeviceState,
  type RemoteCommand,
} from '../src/utils/remoteControlProtocol.ts';
import { RemoteControlHub } from '../src/server/remoteControlServer.ts';
import {
  buildSilentPcmWavBytes,
  buildAppleMediaSessionSnapshot,
  mergeLiveRadioTrackState,
  resolveRadioTrackDisplay,
  readAppleControlCenterAutoPref,
  shouldForwardAppleMediaSessionPause,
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

  it('defaults Apple Control Center opt-in to OFF so /remote never silently hijacks PC/iPad/iPhone MediaSession', () => {
    const bag = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => (bag.has(k) ? bag.get(k)! : null),
      setItem: (k: string, v: string) => {
        bag.set(k, v);
      },
    };

    // Default when unset MUST be OFF (no silent audio / MediaSession hijack)
    assert.equal(readAppleControlCenterAutoPref(fakeStorage), false);

    // Explicit ON persists cleanly
    writeAppleControlCenterAutoPref(true, fakeStorage);
    assert.equal(bag.get(APPLE_CONTROL_CENTER_AUTO_STORAGE_KEY), '1');
    assert.equal(readAppleControlCenterAutoPref(fakeStorage), true);

    // Turning back OFF persists across reloads
    writeAppleControlCenterAutoPref(false, fakeStorage);
    assert.equal(bag.get(APPLE_CONTROL_CENTER_AUTO_STORAGE_KEY), '0');
    assert.equal(readAppleControlCenterAutoPref(fakeStorage), false);
  });

  it('resolves live song artwork, title & artist for Radio and Music in /remote & Apple Control Center', () => {
    const radioWithSong = resolveRadioTrackDisplay({
      stationuuid: 'kiss-fm',
      name: 'Kiss FM',
      favicon: 'https://radio.example/kiss-logo.png',
      artwork: 'https://cover.example/daft-punk-ram.jpg',
      trackTitle: 'Get Lucky',
      trackArtist: 'Daft Punk',
      album: 'Random Access Memories',
      country: 'Romania',
    });
    assert.equal(radioWithSong.hasSongInfo, true);
    assert.equal(radioWithSong.title, 'Get Lucky');
    assert.equal(radioWithSong.artist, 'Daft Punk');
    assert.equal(radioWithSong.coverUrl, 'https://cover.example/daft-punk-ram.jpg');
    assert.equal(radioWithSong.stationLogoUrl, 'https://radio.example/kiss-logo.png');

    const radioFallbackSplit = resolveRadioTrackDisplay({
      stationuuid: 'europa-fm',
      name: 'Europa FM',
      favicon: 'https://radio.example/europa.png',
      nowPlaying: 'The Weeknd — Blinding Lights',
    });
    assert.equal(radioFallbackSplit.hasSongInfo, true);
    assert.equal(radioFallbackSplit.artist, 'The Weeknd');
    assert.equal(radioFallbackSplit.title, 'Blinding Lights');
    assert.equal(radioFallbackSplit.coverUrl, 'https://radio.example/europa.png');
    assert.equal(radioFallbackSplit.stationLogoUrl, '');

    const musicSnap = buildAppleMediaSessionSnapshot({
      activeVod: null,
      activeLiveTv: null,
      activeRadio: null,
      activeMusic: {
        id: 'trk-1',
        title: 'Instant Crush',
        artist: 'Daft Punk',
        album: 'Random Access Memories',
        artwork: 'https://cover.example/ram.jpg',
        currentTime: 95,
        duration: 337,
        paused: false,
      },
      shownVodSec: 0,
      targetDeviceName: 'LG Smart TV',
    });
    assert.equal(musicSnap.title, 'Instant Crush');
    assert.equal(musicSnap.artworkUrl, 'https://cover.example/ram.jpg');
    assert.equal(musicSnap.positionSec, 95);
    assert.equal(musicSnap.durationSec, 337);
  });

  it('merges live /api/radio-meta updates when playing tab is backgrounded without overwriting fresher TV pushes', () => {
    const stationKey = 'rmc-great::RMC Great Artists';
    const stuckBase = {
      stationuuid: 'rmc-great',
      name: 'RMC Great Artists',
      favicon: 'https://radio.example/rmc.png',
      country: 'Italy',
      nowPlaying: 'Simple Minds — Let There Be Love',
      paused: false,
    };

    const mergedFresh = mergeLiveRadioTrackState(
      stuckBase,
      {
        stationKey,
        title: 'Keeping your head up',
        artist: 'Birdy',
        album: 'Keeping Your Head Up',
        coverUrl: 'https://cover.example/birdy-1000.jpg',
        baseNowPlayingAtFetch: 'Simple Minds — Let There Be Love',
      },
      stationKey
    );
    assert.equal(mergedFresh?.trackTitle, 'Keeping your head up');
    assert.equal(mergedFresh?.trackArtist, 'Birdy');
    assert.equal(mergedFresh?.artwork, 'https://cover.example/birdy-1000.jpg');
    assert.equal(mergedFresh?.nowPlaying, 'Birdy — Keeping your head up');

    const tvNewerBase = {
      ...stuckBase,
      nowPlaying: 'Coldplay — Clocks',
      trackTitle: 'Clocks',
      trackArtist: 'Coldplay',
      artwork: 'https://cover.example/coldplay.jpg',
    };
    const respectedTv = mergeLiveRadioTrackState(
      tvNewerBase,
      {
        stationKey,
        title: 'Keeping your head up',
        artist: 'Birdy',
        coverUrl: 'https://cover.example/birdy-1000.jpg',
        baseNowPlayingAtFetch: 'Simple Minds — Let There Be Love',
      },
      stationKey
    );
    assert.equal(respectedTv?.trackTitle, 'Clocks');
    assert.equal(respectedTv?.trackArtist, 'Coldplay');

    const otherStation = mergeLiveRadioTrackState(
      { stationuuid: 'kiss-fm', name: 'Kiss FM', paused: false },
      {
        stationKey,
        title: 'Keeping your head up',
        artist: 'Birdy',
        coverUrl: 'https://cover.example/birdy-1000.jpg',
      },
      'kiss-fm::Kiss FM'
    );
    assert.equal(otherStation?.trackTitle, undefined);
    assert.equal(otherStation?.name, 'Kiss FM');
  });

  it('resolveStrictTargetDevice NEVER falls back from pinned Laptop to Home LG TV when Laptop is offline', () => {
    const now = 1_700_000_000_000;
    const homeTvOnly: RemoteDeviceState[] = [
      {
        deviceId: 'dev_lg_home',
        deviceName: 'LG Smart TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        updatedAt: now,
        mode: 'idle',
      },
    ];

    // User explicitly pinned Mac / Laptop (dev_mac_office), which is currently offline
    const strict = resolveStrictTargetDevice(homeTvOnly, 'dev_mac_office');
    assert.equal(strict, null);

    // When both are online, strict picks the exact pinned Laptop (not Home TV!)
    const both: RemoteDeviceState[] = [
      ...homeTvOnly,
      {
        deviceId: 'dev_mac_office',
        deviceName: 'Mac / Laptop',
        deviceType: 'desktop',
        profileId: 'p1',
        profileName: 'JEKA',
        updatedAt: now,
        mode: 'radio',
      },
    ];
    assert.equal(resolveStrictTargetDevice(both, 'dev_mac_office')?.deviceId, 'dev_mac_office');
    assert.equal(resolveStrictTargetDevice(both, 'dev_lg_home')?.deviceId, 'dev_lg_home');

    // Only when unpinned (empty string) does it fall back to default priority
    assert.equal(resolveStrictTargetDevice(homeTvOnly, '')?.deviceId, 'dev_lg_home');
  });

  it('resolveAutoActiveTargetDevice always selects first actively playing source on LAN while preserving Office Cloud safety', () => {
    const now = 1_700_000_000_000;
    const idleTv: RemoteDeviceState = {
      deviceId: 'dev_lg_home',
      deviceName: 'LG Smart TV',
      deviceType: 'tv',
      profileId: 'p1',
      profileName: 'JEKA',
      updatedAt: now,
      mode: 'idle',
    };
    const playingTv: RemoteDeviceState = {
      ...idleTv,
      mode: 'live_tv',
      liveTv: {
        id: 'ch_1',
        name: 'Пятница! HD',
        url: 'http://stream.local/ch1.m3u8',
      },
    };
    const playingMacRadio: RemoteDeviceState = {
      deviceId: 'dev_mac',
      deviceName: 'Mac / Laptop',
      deviceType: 'desktop',
      profileId: 'p1',
      profileName: 'JEKA',
      updatedAt: now,
      mode: 'radio',
      radio: {
        stationuuid: 'rmc-hits',
        name: 'RMC Hits',
        paused: false,
      },
    };
    const pausedMacRadio: RemoteDeviceState = {
      ...playingMacRadio,
      radio: {
        stationuuid: 'rmc-hits',
        name: 'RMC Hits',
        paused: true,
      },
    };
    const idleMac: RemoteDeviceState = {
      deviceId: 'dev_mac',
      deviceName: 'Mac / Laptop',
      deviceType: 'desktop',
      profileId: 'p1',
      profileName: 'JEKA',
      updatedAt: now,
      mode: 'idle',
    };

    assert.equal(isRemoteDeviceActivelyPlaying(idleTv), false);
    assert.equal(isRemoteDeviceActivelyPlaying(playingTv), true);
    assert.equal(isRemoteDeviceActivelyPlaying(playingMacRadio), true);
    assert.equal(isRemoteDeviceActivelyPlaying(pausedMacRadio), false);

    // 1. Actively playing Laptop beats idle LG Smart TV automatically!
    assert.equal(
      pickDefaultTargetDevice([idleTv, playingMacRadio])?.deviceId,
      'dev_mac'
    );

    // 2. Stale OFFLINE localStorage pin on Home LAN immediately recovers to playing LG TV (never blank!)
    assert.equal(
      resolveAutoActiveTargetDevice([playingTv], {
        pinnedDeviceId: 'dev_closed_mac_tab',
        isSessionExplicitPin: false,
        isHomeLan: true,
      })?.deviceId,
      'dev_lg_home'
    );

    // 3. Stale IDLE localStorage pin on Home LAN immediately switches to first actively playing source
    assert.equal(
      resolveAutoActiveTargetDevice([idleMac, playingTv], {
        pinnedDeviceId: 'dev_mac',
        isSessionExplicitPin: false,
        isHomeLan: true,
      })?.deviceId,
      'dev_lg_home'
    );

    // 4. Explicit in-session user click on idle Mac stays honored while Mac is online
    assert.equal(
      resolveAutoActiveTargetDevice([idleMac, playingTv], {
        pinnedDeviceId: 'dev_mac',
        isSessionExplicitPin: true,
        isHomeLan: true,
      })?.deviceId,
      'dev_mac'
    );

    // 5. Safety guard on Cloud (Office): offline pinned Office Mac NEVER hijacks Home LG Smart TV!
    assert.equal(
      resolveAutoActiveTargetDevice([playingTv], {
        pinnedDeviceId: 'dev_mac_office',
        isSessionExplicitPin: false,
        isHomeLan: false,
      }),
      null
    );

    // 6. Safety guard on Cloud (Office): idle pinned Office Mac NEVER auto-jumps to Home LG Smart TV!
    assert.equal(
      resolveAutoActiveTargetDevice([idleMac, playingTv], {
        pinnedDeviceId: 'dev_mac',
        isSessionExplicitPin: false,
        isHomeLan: false,
      })?.deviceId,
      'dev_mac'
    );
  });

  it('surfaces artist portrait avatar alongside song cover in Radio display info', () => {
    const merged = mergeLiveRadioTrackState(
      {
        stationuuid: 'rus-radio',
        name: 'Русское Радио',
        favicon: 'https://top-radio.ru/assets/image/radio/180/rusradio.png',
        nowPlaying: 'Smash!! — Молитва',
      },
      {
        stationKey: 'rus-radio::Русское Радио',
        title: 'Ой, какая ты',
        artist: 'Хабиб',
        album: 'Ой какая ты',
        coverUrl: 'https://cdn-images.dzcdn.net/images/cover/song.jpg',
        artistAvatarUrl: 'https://cdn-images.dzcdn.net/images/artist/khabib.jpg',
        baseNowPlayingAtFetch: 'Smash!! — Молитва',
      },
      'rus-radio::Русское Радио'
    );
    const info = resolveRadioTrackDisplay(merged!);
    assert.equal(info.coverUrl, 'https://cdn-images.dzcdn.net/images/cover/song.jpg');
    assert.equal(info.artistAvatarUrl, 'https://cdn-images.dzcdn.net/images/artist/khabib.jpg');
    assert.equal(info.stationLogoUrl, 'https://top-radio.ru/assets/image/radio/180/rusradio.png');

    // Fallback to artist photo as cover when song cover is missing
    const artistOnly = resolveRadioTrackDisplay({
      stationuuid: 'st-2',
      name: 'Kiss FM',
      favicon: 'https://radio.example/kiss.png',
      trackTitle: 'Track X',
      trackArtist: 'Artist Y',
      artistAvatarUrl: 'https://cdn-images.dzcdn.net/images/artist/y.jpg',
    });
    assert.equal(artistOnly.coverUrl, 'https://cdn-images.dzcdn.net/images/artist/y.jpg');
  });

  it('formats live video & TV quality badges accurately for /remote Now Playing cards', () => {
    assert.equal(formatLiveVideoQualityBadge(3840, 2160), '4K UHD');
    assert.equal(formatLiveVideoQualityBadge(3840, 1600), '4K UHD');
    assert.equal(formatLiveVideoQualityBadge(1920, 1080), '1080p FHD');
    assert.equal(formatLiveVideoQualityBadge(1920, 800), '1080p FHD');
    assert.equal(formatLiveVideoQualityBadge(1280, 720), '720p HD');
    assert.equal(formatLiveVideoQualityBadge(720, 576), '576p SD');
    assert.equal(formatLiveVideoQualityBadge(0, 0), undefined);

    assert.equal(inferLiveTvQualityBadge('4K', 2160, 'НТВ 4K'), '4K UHD');
    assert.equal(inferLiveTvQualityBadge('FHD', 1080, 'Первый канал HD orig'), '1080p FHD');
    assert.equal(inferLiveTvQualityBadge(undefined, 0, 'Пятница! HD'), '720p HD');
    assert.equal(inferLiveTvQualityBadge(undefined, 0, 'Россия 1 FHD'), '1080p FHD');
  });

  it('NEVER forwards OS mediaSession pause from /remote to TV (blocks calls, Continuity calls, tab close, lid close, AirPods)', () => {
    // Even when keepalive <audio> is active and audioSession is null (Mac/PC Chrome/Safari Continuity call, tab close, lid close) -> MUST NOT pause TV!
    assert.equal(
      shouldForwardAppleMediaSessionPause({
        snapshotIsPlaying: true,
        isBridgeActive: true,
        audioElementPaused: false,
        wasInterruptedExternally: false,
        audioSessionState: null,
        msSinceLastAudioPause: -1,
        msSinceAudioInterruption: -1,
      }),
      false
    );

    // Incoming phone call interrupts AVAudioSession -> MUST NOT pause TV!
    assert.equal(
      shouldForwardAppleMediaSessionPause({
        snapshotIsPlaying: true,
        isBridgeActive: true,
        audioElementPaused: false,
        wasInterruptedExternally: false,
        audioSessionState: 'interrupted',
        msSinceLastAudioPause: -1,
        msSinceAudioInterruption: -1,
      }),
      false
    );

    // iOS paused silent <audio> element during call / Siri / WhatsApp -> MUST NOT pause TV!
    assert.equal(
      shouldForwardAppleMediaSessionPause({
        snapshotIsPlaying: true,
        isBridgeActive: false,
        audioElementPaused: true,
        wasInterruptedExternally: true,
        audioSessionState: 'active',
        msSinceLastAudioPause: 40,
        msSinceAudioInterruption: 40,
      }),
      false
    );

    // Active bridge -> still MUST NOT forward OS mediaSession pause to TV!
    assert.equal(
      shouldForwardAppleMediaSessionPause({
        snapshotIsPlaying: true,
        isBridgeActive: true,
        audioElementPaused: false,
        wasInterruptedExternally: false,
        audioSessionState: 'active',
        msSinceLastAudioPause: -1,
        msSinceAudioInterruption: -1,
      }),
      false
    );
  });

  it('stores Watch Sync anchor ticks on RemoteControlHub and preserves sub-second mediaTimeSec', () => {
    const hub = new RemoteControlHub();
    const now = 1_798_200_000_000;
    hub.upsertDeviceState(
      {
        deviceId: 'dev_lg_tv',
        deviceName: 'LG Smart TV',
        deviceType: 'tv',
        profileId: 'p1',
        profileName: 'JEKA',
        mode: 'vod',
        vod: {
          id: 'tt13795610',
          name: 'Полярный',
          type: 'series',
          season: 5,
          episode: 2,
          currentTime: 410,
          duration: 1500,
          paused: false,
          muted: false,
          volume: 1,
        },
      },
      now
    );

    const res = hub.updateDeviceSyncTick(
      {
        profileId: 'p1',
        deviceId: 'dev_lg_tv',
        mode: 'vod',
        syncAnchor: {
          mediaTimeSec: 412.635,
          serverAtMs: now + 50,
          paused: false,
          buffering: false,
          playbackRate: 1,
          activeServer: 'filelist_torrent',
          activeTorrentId: 895404,
          seq: 12,
        },
      },
      now + 55
    );

    assert.equal(res.ok, true);
    const devices = hub.getDevicesForProfile('p1', now + 100);
    assert.equal(devices.length, 1);
    assert.equal(devices[0].syncAnchor?.mediaTimeSec, 412.635);
    assert.equal(devices[0].syncAnchor?.activeTorrentId, 895404);
    assert.equal(devices[0].syncAnchor?.seq, 12);
    assert.equal(devices[0].vod?.currentTime, 412);
  });
});
