import type { Station } from '../types/radio.ts';
import { upgradeRussianAdPrerollStreamUrl } from './radioStreamRules.ts';

/**
 * Canonicalizes a radio stream URL so minor mirror/codec/protocol differences
 * (http vs https, :443, .mp3 vs .aacp, edge76 vs edge126, hls-01 vs hls-02, query params)
 * still resolve to the same logical station stream.
 */
export function normalizeRadioStreamKey(rawUrl?: string): string {
  if (!rawUrl) return '';
  const base = rawUrl
    .trim()
    .replace(/^http:\/\/edge\.radiomontecarlo\.net\//i, 'https://icy.unitedradio.it/')
    .replace(/\/\/live7digi\.antenaplay\.ro\//gi, '//live4ro.antenaplay.ro/')
    .replace(/\/\/edge\d+\.rcs-rds\.ro\//gi, '//edge.rcs-rds.ro/')
    .replace(/\/\/hls-0\d-([a-z0-9-]+)\./gi, '//hls-$1.');
  const upgraded = upgradeRussianAdPrerollStreamUrl(base);
  return (upgraded.upgraded ? upgraded.url : base)
    .toLowerCase()
    .replace(/^http:\/\//i, 'https://')
    .replace(/:443(?=\/|$)/, '')
    .replace(/:80(?=\/|$)/, '')
    .replace(/\?.*$/, '')
    .replace(/\/+$/, '')
    .replace(/\/playlist\.m3u8$/i, '')
    .replace(/(?:[-_](?:aacp?|mp3|ogg|opus|\d{2,5}))?\.(?:m3u8|aacp|aac|mp3|ogg|opus)$/i, '')
    .replace(/(?:_aac|_mp3)$/i, '');
}

function cleanSingleStationName(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s+(?:romania|ro|moldova|md|russia|ru|italy|it|live|online|hd|hq)$/i, '')
    .trim();
}

/**
 * Extracts canonical name aliases for a radio station.
 * Example: "Европа Плюс (Europa Plus)" -> ["европа плюс", "europa plus"].
 * Example: "Kiss FM Romania" -> ["kiss fm"].
 * Keeps distinct sub-channels strictly separate ("RMC Hits" vs "RMC 80" vs "RMC Italia").
 */
export function extractRadioStationNameKeys(rawName?: string): string[] {
  const input = (rawName || '').trim();
  if (!input) return [];
  const keys = new Set<string>();

  // Parenthetical aliases (e.g. "Европа Плюс (Europa Plus)")
  const parenRegex = /\(([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = parenRegex.exec(input)) !== null) {
    const inner = cleanSingleStationName(match[1]);
    if (inner.length >= 4) keys.add(inner);
  }

  // Name without parentheticals
  const stripped = cleanSingleStationName(input.replace(/\([^)]*\)/g, ' '));
  if (stripped.length >= 4) keys.add(stripped);

  // Full cleaned name as fallback
  const full = cleanSingleStationName(input);
  if (full.length >= 4) keys.add(full);

  return Array.from(keys);
}

/**
 * Returns true when two Station entries represent the same radio station —
 * whether matched by stationuuid, canonicalized stream URL, or canonicalized station name.
 */
export function isSameRadioStation(
  a?: Partial<Station> | null,
  b?: Partial<Station> | null
): boolean {
  if (!a || !b) return false;
  if (a.stationuuid && b.stationuuid && a.stationuuid === b.stationuuid) {
    return true;
  }

  const urlA = normalizeRadioStreamKey(a.url_resolved || a.url);
  const urlB = normalizeRadioStreamKey(b.url_resolved || b.url);
  if (urlA && urlB && urlA === urlB) {
    return true;
  }

  const namesA = extractRadioStationNameKeys(a.name);
  const namesB = extractRadioStationNameKeys(b.name);
  if (namesA.length > 0 && namesB.length > 0) {
    const ccA = (a.countrycode || '').trim().toUpperCase();
    const ccB = (b.countrycode || '').trim().toUpperCase();
    const countryCompatible = !ccA || !ccB || ccA === ccB;
    if (countryCompatible) {
      for (const na of namesA) {
        if (namesB.includes(na)) return true;
      }
    }
  }

  return false;
}

/**
 * Deduplicates a list of favorite radio stations while preserving first-seen order.
 */
export function dedupeRadioFavoriteStations(stations: Station[]): Station[] {
  const out: Station[] = [];
  for (const st of stations) {
    if (!st) continue;
    if (!out.some((existing) => isSameRadioStation(existing, st))) {
      out.push(st);
    }
  }
  return out;
}
