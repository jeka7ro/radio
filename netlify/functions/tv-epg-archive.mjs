import {
  fetchAndParseXmltvFeed,
  getEpgFeedUrlsForCountry,
  normalizeEpgKey,
} from './_epgUtils.mjs';

export default async (req) => {
  try {
    const reqUrl = new URL(req.url);
    const country = reqUrl.searchParams.get('country') || 'RU';
    const tvgId = (reqUrl.searchParams.get('tvgId') || '').trim();
    const name = (reqUrl.searchParams.get('name') || '').trim();

    const feedUrls = getEpgFeedUrlsForCountry(country);

    const lookupInFeed = (feed) => {
      const arch = feed?.archiveChannels || {};
      const km = feed?.keyMap || {};
      let found;
      if (tvgId) {
        const cleanId = tvgId.replace(/@\w+$/, '');
        found =
          arch[tvgId] ||
          arch[cleanId] ||
          arch[km[normalizeEpgKey(cleanId, false)]] ||
          arch[km[normalizeEpgKey(cleanId, true)]];
      }
      if ((!found || !found.programmes?.length) && name) {
        const nk1 = normalizeEpgKey(name, false);
        const nk2 = normalizeEpgKey(name, true);
        found =
          (nk1 && arch[km[nk1]]) ||
          (nk2 && arch[km[nk2]]) ||
          found;
      }
      return found;
    };

    // Query primary feed FIRST (avoids parsing two massive 20MB+ gzipped 7-day XMLTV feeds in parallel
    // which caused 10s Netlify serverless timeouts); only fall back to secondary feed if primary misses.
    let matchedEntry;
    for (const u of feedUrls) {
      try {
        const feed = await fetchAndParseXmltvFeed(u, { includeArchive: true });
        const cand = lookupInFeed(feed);
        if (cand && (cand.programmes?.length || 0) > (matchedEntry?.programmes?.length || 0)) {
          matchedEntry = cand;
        }
        if ((matchedEntry?.programmes?.length || 0) > 0) {
          break;
        }
      } catch {
        // try next fallback feed
      }
    }

    return new Response(
      JSON.stringify({
        programmes: matchedEntry ? matchedEntry.programmes : [],
        icon: matchedEntry?.icon || '',
        displayName: matchedEntry?.displayName || name,
      }),
      {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'EPG archive error',
        programmes: [],
      }),
      {
        status: 500,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/json; charset=utf-8',
        },
      }
    );
  }
};

