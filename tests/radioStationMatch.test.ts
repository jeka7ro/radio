import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Station } from '../src/types/radio.ts';
import {
  normalizeRadioStreamKey,
  extractRadioStationNameKeys,
  isSameRadioStation,
  dedupeRadioFavoriteStations,
} from '../src/utils/radioStationMatch.ts';

function makeStation(partial: Partial<Station> & { name: string }): Station {
  return {
    stationuuid: partial.stationuuid || 'uuid-' + Math.random().toString(36).slice(2, 8),
    name: partial.name,
    url: partial.url || '',
    url_resolved: partial.url_resolved || partial.url || '',
    homepage: '',
    favicon: '',
    tags: '',
    country: partial.country || '',
    countrycode: partial.countrycode || '',
    state: '',
    language: '',
    votes: 0,
    codec: '',
    bitrate: 128,
    hls: 0,
    clickcount: 0,
  };
}

describe('Radio Station Matching & Favorites Deduplication', () => {
  it('canonicalizes stream URLs across codec extensions, ports, mirrors and load-balancer edges', () => {
    assert.equal(
      normalizeRadioStreamKey('https://live.kissfm.ro/kissfm.aacp'),
      normalizeRadioStreamKey('https://live.kissfm.ro:443/kissfm.mp3?token=abc')
    );
    assert.equal(
      normalizeRadioStreamKey('https://icy.unitedradio.it/rmcweb007'),
      normalizeRadioStreamKey('http://edge.radiomontecarlo.net/rmcweb007.mp3')
    );
    assert.equal(
      normalizeRadioStreamKey('https://edge76.rcs-rds.ro/digifm/digifm.mp3'),
      normalizeRadioStreamKey('https://edge126.rcs-rds.ro/digifm/digifm.aacp')
    );
  });

  it('matches same station across different UUIDs, stream mirrors, and country suffix / alias names', () => {
    const favKiss = makeStation({
      stationuuid: 'fav-radio-kissfm-ro',
      name: 'Kiss FM Romania',
      url: 'https://live.kissfm.ro/kissfm.aacp',
      countrycode: 'RO',
    });
    const rbKiss = makeStation({
      stationuuid: '9617a958-1234-4567-89ab-000000000001',
      name: 'Kiss FM',
      url: 'https://live.kissfm.ro/kissfm.mp3',
      countrycode: 'RO',
    });
    assert.equal(isSameRadioStation(favKiss, rbKiss), true);

    const favEuropaPlus = makeStation({
      stationuuid: 'fav-radio-europaplus-ru',
      name: 'Европа Плюс (Europa Plus)',
      url: 'https://hls-02-europaplus.emgsound.ru/11/playlist.m3u8',
      countrycode: 'RU',
    });
    const rbEuropaPlus = makeStation({
      stationuuid: 'other-uuid-ep',
      name: 'Europa Plus',
      url: 'https://ep256.hostingradio.ru:8052/europaplus256.mp3',
      countrycode: 'RU',
    });
    assert.equal(isSameRadioStation(favEuropaPlus, rbEuropaPlus), true);
    assert.ok(extractRadioStationNameKeys('Европа Плюс (Europa Plus)').includes('europa plus'));

    const favRmcGreat = makeStation({
      stationuuid: '962869c5-0601-11e8-ae97-52543be04c81',
      name: 'RMC Great Artists',
      url: 'https://icy.unitedradio.it/rmcweb007',
      countrycode: 'IT',
    });
    const remoteRmcGreat = makeStation({
      stationuuid: 'different-uuid-rmc',
      name: 'RMC Great Artists',
      url: 'http://edge.radiomontecarlo.net/rmcweb007.mp3',
      countrycode: 'IT',
    });
    assert.equal(isSameRadioStation(favRmcGreat, remoteRmcGreat), true);
  });

  it('keeps distinct RMC and DFM sub-channels strictly separate with zero false positives', () => {
    const stations = [
      makeStation({ name: 'RMC Hits', url: 'https://icy.unitedradio.it/rmcweb001', countrycode: 'IT' }),
      makeStation({ name: 'RMC Great Artists', url: 'https://icy.unitedradio.it/rmcweb007', countrycode: 'IT' }),
      makeStation({ name: 'RMC 80', url: 'https://icy.unitedradio.it/rmcweb008', countrycode: 'IT' }),
      makeStation({ name: 'RMC 90', url: 'https://icy.unitedradio.it/rmcweb009', countrycode: 'IT' }),
      makeStation({ name: 'RMC Italia', url: 'https://icy.unitedradio.it/rmcweb005', countrycode: 'IT' }),
      makeStation({ name: 'Radio Monte Carlo', url: 'https://icy.unitedradio.it/RMC.mp3', countrycode: 'IT' }),
      makeStation({ name: 'DFM RUSSIAN DANCE', url: 'https://hls-01-dfm.hostingradio.ru/dfmrusdance/playlist.m3u8', countrycode: 'RU' }),
      makeStation({ name: 'DFM Дискач 90-х', url: 'https://hls-01-dfm.hostingradio.ru/disc90/playlist.m3u8', countrycode: 'RU' }),
    ];

    const deduped = dedupeRadioFavoriteStations(stations);
    assert.equal(deduped.length, stations.length);
  });

  it('deduplicates duplicate radio favorites while preserving first-seen order', () => {
    const s1 = makeStation({
      stationuuid: 'fav-radio-zu-ro',
      name: 'Radio ZU',
      url: 'https://live4ro.antenaplay.ro/radiozu/radiozu-48000.m3u8',
      countrycode: 'RO',
    });
    const s2 = makeStation({
      stationuuid: 'fav-radio-kissfm-ro',
      name: 'Kiss FM Romania',
      url: 'https://live.kissfm.ro/kissfm.aacp',
      countrycode: 'RO',
    });
    const dupZu = makeStation({
      stationuuid: 'rb-uuid-zu-dup',
      name: 'Radio ZU',
      url: 'https://live7digi.antenaplay.ro/radiozu/radiozu-48000.m3u8',
      countrycode: 'RO',
    });
    const dupKiss = makeStation({
      stationuuid: 'rb-uuid-kiss-dup',
      name: 'Kiss FM',
      url: 'https://live.kissfm.ro/kissfm.mp3',
      countrycode: 'RO',
    });

    const deduped = dedupeRadioFavoriteStations([s1, s2, dupZu, dupKiss]);
    assert.equal(deduped.length, 2);
    assert.equal(deduped[0].stationuuid, 'fav-radio-zu-ro');
    assert.equal(deduped[1].stationuuid, 'fav-radio-kissfm-ro');
  });
});
