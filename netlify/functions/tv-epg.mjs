import {
  fetchAndParseXmltvFeed,
  getEpgFeedUrlsForCountry,
  mergeEpgFeedResults,
} from './_epgUtils.mjs';

export default async (req) => {
  try {
    const reqUrl = new URL(req.url);
    const country = (reqUrl.searchParams.get('country') || 'RO').trim().toUpperCase();
    const feedUrls = getEpgFeedUrlsForCountry(country);

    const fulfilledFeeds = [];
    const isRuMultiFeed =
      ['RU', 'BY', 'KZ', 'AM', 'UZ', 'KG', 'TJ'].includes(country) &&
      feedUrls.length >= 2;

    if (isRuMultiFeed) {
      // Try primary fresh RU feed first (epg.one/ru.xml.gz); only download backup if primary failed or has too few live channels
      try {
        const primary = await fetchAndParseXmltvFeed(feedUrls[0], {
          includeArchive: false,
        });
        fulfilledFeeds.push(primary);
        const liveCount = Object.values(primary.channels || {}).filter(
          (c) => (c?.programmes?.length || 0) > 0
        ).length;
        if (liveCount < 400) {
          const backup = await fetchAndParseXmltvFeed(feedUrls[1], {
            includeArchive: false,
          }).catch(() => null);
          if (backup) fulfilledFeeds.push(backup);
        }
      } catch {
        const backup = await fetchAndParseXmltvFeed(feedUrls[1], {
          includeArchive: false,
        }).catch(() => null);
        if (backup) fulfilledFeeds.push(backup);
      }
    } else {
      const results = await Promise.allSettled(
        feedUrls.map((u) => fetchAndParseXmltvFeed(u, { includeArchive: false }))
      );
      for (const r of results) {
        if (r.status === 'fulfilled') fulfilledFeeds.push(r.value);
      }
    }

    const { channels: mergedChannels, keyMap: mergedKeyMap } =
      mergeEpgFeedResults(fulfilledFeeds);

    return new Response(
      JSON.stringify({
        channels: mergedChannels,
        keyMap: mergedKeyMap,
      }),
      {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=600',
          'Netlify-CDN-Cache-Control': 'public, s-maxage=1200, stale-while-revalidate=2400',
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'EPG error',
        channels: {},
        keyMap: {},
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

