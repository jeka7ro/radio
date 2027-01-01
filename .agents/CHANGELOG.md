# Registru de Modificări (Antigravity ↔ Paperclip)

Acest fișier ține evidența tuturor modificărilor făcute în proiect, indiferent dacă sunt făcute din **Antigravity** (la PC) sau de **Agenții Paperclip** (de pe telefon).

**Regulă:** Orice agent care lucrează în acest proiect trebuie să citească acest fișier la începutul sesiunii și să adauge o intrare nouă (sus, sub această linie) după fiecare modificare aplicată.

---

### 2027-01-01 21:26 — **Blocare strictă dublaj rusesc (`iEdem VIP`) pe filme străine în `/share/<token>` + selecție automată 1080p H.264 Original Audio (pornire <2s pe iPhone 5G)** (`vodShareHelpers.ts`, `SharedVodGuestView.tsx`, `vodShare.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Eliminat complet dublajul rusesc pe filme străine ([vodShareHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodShareHelpers.ts), [SharedVodGuestView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SharedVodGuestView.tsx)):** eliminat fallback-ul care reîncerca `/api/vod-stream` fără `ru=0` și adăugat gardul strict `shouldRejectRussianDubDirectStream` — pe filmele străine (ex. *Gladiator*) sursa `Русский (iEdem VIP • 1080p)` nu mai poate fi încărcată, redată sau afișată în lista de surse.
  - **Pornire instant <2s pe iPhone Safari / 5G ([vodShareHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodShareHelpers.ts), [SharedVodGuestView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SharedVodGuestView.tsx)):** `pickFastOriginalFileListTorrent` alege automat varianta nativă `1080p x264` cu audio Original Engleză (ex. `id=799148`, `Gladiator.2000.Theatrical.Cut.1080p.BluRay.DD5.1.x264-playHD`, zero transcodare video pe QNAP, verificat live `<2s` pe `/api/filelist/hls.m3u8`) în locul torrentului de `35.12 GB` 4K HEVC care dădea timeout pe iPhone 5G. La eroare de stream, face failover tot pe următorul torrent Original Audio, niciodată pe dublaj rusesc.
  - **Teste unitare ([vodShare.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodShare.test.ts)):** acoperire pentru `shouldRejectRussianDubDirectStream` și `pickFastOriginalFileListTorrent`.
- **De ce:** Screenshot utilizator de pe iPhone 5G pe `filmio.my/share/...`: torrentul 4K HEVC de 35 GB a dat timeout pe HLS mobil și a căzut pe dublajul rusesc `Русский (iEdem VIP • 1080p)`.
- **Fișiere:** `src/utils/vodShareHelpers.ts`, `src/views/SharedVodGuestView.tsx`, `tests/vodShare.test.ts`, `.agents/CHANGELOG.md`

---

### 2027-01-01 21:05 — **Redesign Apple TV+ pentru `/share/<token>` (eliminat bug-ul `.aspect-[2/3]` de 832px, hidratare completă Cinemeta) + Fix „Fără subtitrare” alb activ în player + Fix parametri FileList `q/s/e` & sincronizare MKV** (`SharedVodGuestView.tsx`, `VodNativeHlsPlayer.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - **Fix layout spart pe `/share/<token>` ([SharedVodGuestView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SharedVodGuestView.tsx)):** regula globală LG webOS din `src/index.css` (`:not(img).aspect-[2/3] { width: 100% !important }`) marea posterul la `832×1250px` și comprima titlul/butoanele într-o coloană de `120px`. Eliminat complet `.aspect-[2/3]` și refăcut ecranul în stil Apple TV+ (backdrop full-bleed cu scrim cinematografic, bară top floating Liquid Glass, poster fix `224×336px` desktop / `172×258px` mobil, butoane single-line `whitespace-nowrap` egale de `50px`, hidratare completă Cinemeta pentru descriere/rating/durată/genuri/regie/distribuție).
  - **Fix „Fără subtitrare” evidențiat alb când subtitrările sunt PORNITE ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)):** sincronizat automat `activeSubTrackId` când părintele încarcă o subtitrare online (astfel `#1` devine verde activ), oprit auto-focus-ul forțat pe „Fără subtitrare” la click de mouse/touch și trecut focus-ul pe `focus-visible` + badge clar `Activă: <limbă>`.
  - **Fix stream & sincronizare subtitrări pe `/share/<token>` ([SharedVodGuestView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SharedVodGuestView.tsx)):** corectat parametrii `/api/filelist/resolve` din `title/season/episode` în `q/s/e/ru`, conectat `subReferenceUrl` (`/api/filelist/live-sub?...&ref=1` pentru auto-aliniere 25↔23.976fps și offset-uri), conectat `onSelectEmbeddedSubtitle` pentru subtitrările MKV încorporate (100% sincron, ex. *Gladiator* `MKV • Română` index 27).
  - **Fix selecție subtitrare CD2/CD1 la filme lungi ([subtitleSearchService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/subtitleSearchService.ts), [SharedVodGuestView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SharedVodGuestView.tsx)):** `scoreSubtitleCandidateCoverage` + `expectedDurationSec` resping automat subtitrările parțiale CD1/CD2 (ex. la *Gladiator*, OpenSubtitles servea fișierul CD2 de 592 linii care începea la `00:00` cu dialogul de la ora 1!) și aleg subtitrarea completă (1305 linii) potrivită duratei reale a montajului (Theatrical vs Extended).
- **De ce:** Screenshot-uri utilizator de pe `https://filmio.my/share/n6jxt3xcb2` (poster uriaș care strica pagina + „Fără subtitrare” afișat alb în timp ce subtitrările apăreau desincronizate).
- **Fișiere:** `src/views/SharedVodGuestView.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/services/subtitleSearchService.ts`, `.agents/CHANGELOG.md`

---

### 2027-01-01 20:47 — **Fix autentificare automată Admin JEKA la generarea linkurilor cu PIN (`profiles_state_v1` Blobs key + citire PIN live fără prompt inutil)** (`vod-share.mjs`, `vodShareService.ts`, `ShareVodLinkModal.tsx`, `SmartTvLampaViewCore.tsx`, `vodShare.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină #1 ([vod-share.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-share.mjs)):** `vod-share.mjs` citea cheia greșită `profiles_v1` în loc de cheia reală `profiles_state_v1` (`{ profiles, deletedMap }`) scrisă de `tv-sync.mjs`, căzând pe PIN-ul de seed și respingând PIN-ul real live al profilului JEKA (`p1`). Schimbat la `profiles_state_v1` (cu fallback `profiles_v1` și auto-refresh la mismatch).
  - **Cauză rădăcină #2 ([vodShareService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodShareService.ts), [ShareVodLinkModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/vod/ShareVodLinkModal.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):** `readVerifiedAdminPin()` folosește acum `loadSharedProfiles()` + `isProfileRememberedOnDevice(p1)`, iar `SmartTvLampaViewCore.tsx` transmite direct `activeProfile.pin` când JEKA e deja logat — modalul nu mai cere niciodată reintroducerea PIN-ului JEKA.
- **De ce:** Screenshot utilizator din producție (`filmio.my`): fereastra cerea „Confirmă PIN-ul administratorului (JEKA)” și respingea PIN-ul real din cauza cheii `profiles_v1` greșite.
- **Fișiere:** `netlify/functions/vod-share.mjs`, `src/services/vodShareService.ts`, `src/components/vod/ShareVodLinkModal.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `tests/vodShare.test.ts`, `.agents/CHANGELOG.md`

---

### 2027-01-01 20:32 — **Linkuri private cu PIN pentru partajare izolat pe un singur titlu (`/share/<token>`), cu Descărcare Video `.MP4` + Subtitrări `.SRT` și Căutare opțională per link** (`vodShareLogic.mjs`, `vod-share.mjs`, `vodShareHelpers.ts`, `vodShareService.ts`, `ShareVodLinkModal.tsx`, `SharedVodGuestView.tsx`, `App.tsx`, `SmartTvLampaViewCore.tsx`, `RemoteVodDetailModal.tsx`, `netlify.toml`, `stream-server.ts`, `index.css`, `vodShare.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Backend securizat + logică pură ([vodShareLogic.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/shared/vodShareLogic.mjs), [vod-share.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-share.mjs), [netlify.toml](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify.toml)):**
    - Endpoint `/api/vod-share` persistat în `@netlify/blobs` (`filmio-vod-shares-v1`, strong consistency, write-dedupe) cu PIN hash-uit SHA-256 cu salt + verificare constant-time, blocare anti brute-force după 8 greșeli (10 min), expirare configurabilă (24h / 3z / 7z / 30z), revocare instantanee și blocare strictă a oricărui conținut 18+.
    - Acțiunile de administrare (`create`, `list`, `revoke`) verifică dinamic PIN-ul profilului admin (`p1` JEKA) din `filmio-tv-sync-v1`, fără secrete hardcodate.
    - Suport per link pentru `allowDownload` (ON implicit) și `allowSearch` (OFF implicit — opțional, doar filme/seriale non-18+).
  - **UI Admin „Trimite link cu PIN” ([ShareVodLinkModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/vod/ShareVodLinkModal.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx)):**
    - Buton disponibil doar pentru Admin (`p1`) pe filme/seriale normale (exclus 18+ și YouTube), atât din pagina de detalii VOD cât și din `/remote`.
    - Generare PIN aleatoriu/personalizat, alegere valabilitate, scop serial (Tot serialul / Sezon / Episod), 2 bife separate (`Permite descărcare Video + Subtitrare .SRT` ON implicit + `Permite căutare alte filme/seriale` OFF implicit), copiere rapidă „Link + PIN” (mereu cu `https://filmio.my/share/<token>` chiar dacă e generat din LAN), listă linkuri active + buton **Revocă**.
  - **Cameră de proiecție izolată pentru invitat (`/share/<token>`, [SharedVodGuestView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SharedVodGuestView.tsx), [App.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/App.tsx), [index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)):**
    - Montat cu prioritate maximă în `App.tsx` (nu montează niciodată Smart TV, `/remote`, `/hifi`, sidebar, profiluri, TV Live, Radio, Muzică sau 18+).
    - Ecran PIN cu poster/titlu -> redare nativă `<VodNativeHlsPlayer>` (QNAP Cloudflare tunnel FileList 1080p/4K cu **0 MB egress Netlify** + fallback Cloud 1080p, subtitrări auto RO/EN/RU, resume strict local).
    - **Descărcare cu subtitrări (`allowDownload`):** salvează `.mp4` (prin QNAP `?download=1` sau CDN direct, **zero proxy Netlify**) + subtitrare UTF-8 BOM `.srt` (RO/EN/RU) cu același nume de bază (`Gladiator (2000).mp4` + `Gladiator (2000).ro.srt`), buton instant „Doar subtitrarea (.SRT)” și redare Offline direct pe `/share/<token>` (stocată izolat sub `share_<token>`).
    - **Căutare opțională (`allowSearch`):** activă doar dacă administratorul a bifat-o pe link; caută Cinemeta direct din browser (**0 KB trafic Netlify**), filtrează strict 18+, permite redare + descărcare `.mp4` + `.srt` pe orice rezultat și revenire rapidă la titlul inițial.
  - **Teste unitare ([vodShare.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodShare.test.ts)):** acoperire completă pentru token/PIN/lockout/revocare/18+/SRT/nume fișiere/handler serverless.
- **De ce:** Solicitare utilizator: partajare privată prin link cu PIN pentru un film (ex. *Gladiator*) fără acces la restul platformei Filmio, cu opțiune de descărcare cu subtitrări și opțiune configurabilă de căutare/descărcare alte filme.
- **Fișiere:** `src/shared/vodShareLogic.mjs`, `src/utils/vodShareHelpers.ts`, `netlify/functions/vod-share.mjs`, `src/services/vodShareService.ts`, `src/components/vod/ShareVodLinkModal.tsx`, `src/views/SharedVodGuestView.tsx`, `src/App.tsx`, `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/remote/RemoteVodDetailModal.tsx`, `netlify.toml`, `server/stream-server.ts`, `tests/vodShare.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-27 20:54 — **Fix dublu OSD la redare Offline / Mod Avion și poster offline încorporat pentru `Полярный` (și toate descărcările)** (`vodSeekHelpers.ts`, `SmartTvLampaViewCore.tsx`, `offlineMediaService.ts`, `VodNativeHlsPlayer.tsx`, `smartTvLampaHelpers.ts`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Eliminare OSD dublu suprapus în modul Offline / Avion — [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx):**
    - Bara veche fallback de jos (`tahoe-emerald-osd`, linia ~20225) nu verifica `!matchedOfflineVodItem`; în Mod Avion (unde `resolvedDirectStream.ok` și `resolvedFileListStream.ok` sunt `false`) se monta direct peste OSD-ul real al `<VodNativeHlsPlayer>`. Introdus helper-ul testat `shouldShowVodIframeFallbackBottomBar` (returnează strict `false` la redare offline/nativă) + `hasOfflineItemReady` în `shouldShowVodTopBar` astfel încât și bara de sus să se ascundă curat la redare offline.
  - **Poster & backdrop încorporate offline în IndexedDB pentru `Полярный` și toate filmele/serialele copiate — [offlineMediaService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/offlineMediaService.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts):**
    - Adăugat `cacheOfflineArtworkDataUrl` (comprimă posterul/backdrop-ul în `data:image/jpeg;base64,...` ~22 KB direct în IndexedDB, cu fallback automat TMDB `ru-RU` + Metahub CORS-safe pentru titluri rusești ale căror URL-uri Kinopoisk blochează CORS / dau 403 / pică în Mod Avion, inclusiv `Полярный` `tt13795610`).
    - Adăugat `backfillOfflineItemPosters` (auto-hidratează o singură dată la revenirea pe Wi-Fi descărcările deja existente din IndexedDB fără a redescarca fișierele video).
    - Adăugat `referrerPolicy="no-referrer"` + `onError` curat pe cardurile din `Descărcări` și pe OSD-ul playerului (eliminat fallback-ul greșit `/posters/zvyozdy.jpg` pe alte titluri; `effectivePlayerPoster` prioritizează acum posterul offline `data:image/` din IndexedDB).
    - `resolveExternalVodPosterFallback` folosește `language=ru-RU` pentru seriale/filme rusești și `resolveSafeVodPosterUrl` păstrează intacte imaginile `data:image/`.
  - **Teste unitare ([vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts)):** adăugat test pentru `shouldShowVodIframeFallbackBottomBar` și `shouldShowVodTopBar` în modul Offline / Avion.
- **De ce:** Mesaj vocal utilizator (`mesaj-vocal-20261227-204557.wav`) + screenshot iPad Mod Avion: în modul offline apărea un al doilea OSD suprapus sub/peste OSD-ul playerului, iar `Полярный` nu avea poză de copertă/meta.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/services/offlineMediaService.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/smartTvLampaHelpers.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-27 12:32 — **Fix `Кстати` (`85 din 85` → `126 Ep.`, listă completă 126 episoade pe `/remote`, paginare inteligentă ≤24 carduri/pagină anti-îngheț LG TV + buton Închidere fixat) și fix `The Gentlemen` (`2 sezoane`, ieșire automată din „Continuă vizionarea” după vizionarea ambelor sezoane)** (`vodSeekHelpers.ts`, `smartTvLampaHelpers.ts`, `SmartTvLampaViewCore.tsx`, `RemoteVodDetailModal.tsx`, `FilmioRemoteView.tsx`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Fix `Кстати` (`tt27998787` / `kp=5318639`) — contor real 126 episoade (nu `85 din 85`) + zero blocaj / ieșire instant:**
    - [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts): incrementat cheia de cache `SERIES_EP_STATS_STORAGE_KEY` de la `aether_series_ep_stats_v1` la **`aether_series_ep_stats_v2`** (invalidează automat cache-ul vechi `85 din 85` la `Кстати` și `3 Sez.` la `The Gentlemen` pe toate dispozitivele); `resolveSeriesEpisodeStats` și `formatSeriesCardSubtitleText` nu mai retrogradează show-urile VK/RU la plafonul vechi Kinopoisk (85), citesc lista autoritară VK pe LAN (`126 Ep.`) și exportă `cacheSeriesEpisodeStats`.
    - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugat `buildEpisodePageChunks` + `findEpisodeChunkIndex` (paginare automată în tranșe de câte 24 episoade doar pentru sezoane cu `> 30` episoade, auto-selectând tranșa episodului curent, ex. `Ep. 127–104` pentru `S1:E125`) — elimină montarea simultană a 126 imagini HD VK și blocarea browserului pe LG Smart TV / iPad.
    - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): aplicată paginarea în tranșe atât în pagina de detalii VOD, cât și în sertarul de episoade din player; sincronizare instantă `seriesEpStatsMap` când VK încarcă episoadele reale; oprit ascunderea barei `< Înapoi` pe `activeVodItem` la scroll mobil/iPad (`isMobileChromeHidden`).
    - [RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx): butonul de închidere `X` a fost mutat din zona scrollabilă pe cadrul fix al modalului (rămâne mereu vizibil/accesibil la scroll); show-urile rusești VK (`isRussianTvShowItem`) preiau lista completă de 126 episoade din `/api/vod-stream` în locul plafonului Kinopoisk de 85, cu aceleași tranșe de 24 episoade.
  - **Fix `The Gentlemen` (`tt13210838`) — 2 sezoane reale & eliminare din „Continuă vizionarea” după finalizarea ambelor sezoane:**
    - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): `resolveSeriesContinueTarget` prioritizează numărul autoritar de sezoane din metadata (`seasonsCount: 2` / `episodesBySeason`) peste un `totalSeasons: 3` vechi rămas pe disc și detectează corect finalul serialului (`S2E8` vizionat fără alt episod în curs de redare → `allCompleted: true`) în loc să rămână blocat pe `S1:E1 Urm.`.
    - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): `handleToggleSeasonWatched` nu mai sare înapoi la Sezonul 1 când utilizatorul marchează ultimul sezon ca văzut — marchează serialul complet (`isWatched: true`) și salvează `totalSeasons` real.
    - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): `setContinueItems` verifică statisticile autoritare ale serialelor (`aether_series_ep_stats_v2`) și elimină imediat serialele finalizate din „Continuă vizionarea” și pe `/remote`.
  - **Teste unitare ([vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts)):** adăugate teste pentru `resolveSeriesContinueTarget` (`The Gentlemen` 2 sezoane vs `totalSeasons: 3` vechi, rewatch, sezon 3 viitor) și `buildEpisodePageChunks` / `findEpisodeChunkIndex` (126 episoade `Кстати`).
- **De ce:** Raportare utilizator: 1) `Кстати` afișa `85 din 85` deși are peste 125 episoade și se bloca fără să poată ieși din el; 2) `The Gentlemen` avea 2 sezoane ambele văzute, dar rămânea în „Continuă vizionarea” cu „3 sezoane”.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/remote/RemoteVodDetailModal.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-27 10:42 — **Izolare strictă Kinopoisk API: ZERO apeluri Kinopoisk pe filme și seriale străine (exclusiv conținut rusesc)** (`SmartTvLampaViewCore.tsx`, `smartTvLampaHelpers.ts`, `SmartTvCatalogSections.tsx`, `actorService.ts`, `ActorProfileModal.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): eliminate apelurile Kinopoisk (`/films/${kp}`, `/films/${kp}/seasons`, `/films/${kp}/videos`, spotlight fallback) pentru orice film/serial străin sau românesc (`!isRussianVodItem`); adăugat `countries=34` pe noutățile Kinopoisk din Home; transmis `isRussianContent={isRussianVodItem(activeVodItem)}` către Cast & Related.
  - [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts): `resolveSeriesEpisodeStats` returnează imediat statisticile Cinemeta pentru serialele străine și blochează apelul Kinopoisk `/seasons` strict la `isRussianVodItem(item)`.
  - [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx): adăugat `countries=34` + filtru `if (!isRuKp) continue;` în catalogul 4K UHD astfel încât Kinopoisk să nu mai injecteze `kpId`/date rusești pe filme străine.
  - [actorService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/actorService.ts) & [ActorProfileModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/ActorProfileModal.tsx): `fetchCastForVodItem` și `fetchRelatedVodSuggestions` nu mai apelează Kinopoisk (`films?imdbId`, `staff`, `sequels_and_prequels`, `similars`) pe conținut străin — folosesc exclusiv Cinemeta + Wikipedia pentru titluri străine și Kinopoisk doar pentru conținut rusesc.
- **De ce:** Mesaj vocal utilizator (`mesaj-vocal-20261227-103849.wav`): Kinopoisk trebuie folosit STRICT pentru conținut rusesc, niciodată pentru filme/seriale străine.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/services/actorService.ts`, `src/components/tv/ActorProfileModal.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-27 10:18 — **Fix redare `Шоу Воли` S4 (HTTP 410 pe segmente `interkh.com`), curățare filme fără progress bar + buton Delete permanent în „Continuă vizionarea” și eliminare Sezon 3 fantomă la `The Gentlemen`** (`tv-proxy.mjs`, `vodSeekHelpers.ts`, `SmartTvLampaViewCore.tsx`, `smartTvLampaHelpers.ts`, `FilmioRemoteView.tsx`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Fix `Шоу Воли` (și toate stream-urile Kinogram `interkh.com`) — [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs):** segmentele `.ts` de pe `interkh.com` folosesc semnătură `hu=` legată de `User-Agent` (`Chrome/128`) și `fckz2=`; `tv-proxy.mjs` nu le includea în `requiresSignedProxy` / `mustPipeSignedHttps`, trimițând URL direct / redirect `302` pe care TV-ul/iPad-ul primeau **`HTTP 410 Gone`**. Adăugate `interkh\.com|[?&]hu=|[?&]fckz2=` în ambele liste — segmentele se stream-uiesc acum local prin QNAP proxy (`0 B` trafic Netlify) cu `200 OK`.
  - **Fix „Continuă vizionarea” (fără filme fantomă 0–5s + buton Ștergere mereu disponibil) — [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx):**
    - Adăugat `hasMeaningfulWatchProgress` (`currentTime > 5` pe film/episod sau `isWatched === true`) și aplicat atât în `historyList` (TV/iPad/Web), cât și în `setContinueItems` (`/remote`) — elimină automat din „Continuă vizionarea” toate intrările accidentale de `0–5s` care nu aveau progress bar.
    - Pe pagina de detalii VOD ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)), butonul **Șterge din istoric** (`SfTrashIcon`) este acum afișat **întotdeauna** cât timp titlul există în istoric (inclusiv la `0%`, pe alt episod neînceput sau pe titluri marcate văzute), iar `handleRemoveWatchProgressItem` curăță acum și toate cheile alias (`id`, `imdbId`, `kpId`, `areVodItemsSame`).
  - **Fix Sezonul 3 fantomă la `The Gentlemen` (și alte seriale) — [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts):**
    - Kinopoisk `/seasons` pentru `The Gentlemen` (`kp=1435343`) returna un Sezon 3 placeholder (`7/8` episoade cu `releaseDate: null` și titlu generic `Episode #3.N`), iar linia 11165 suprascria cele 16 episoade reale Cinemeta (`S1–S2`) cu cele 24 de la Kinopoisk.
    - Adăugat `isPhantomKinopoiskSeason` pe toate cele 4 puncte de citire Kinopoisk `/seasons` + opțiunea `allowNewSeasons: !isForeignVod` în `mergeRussianSeriesEpisodes` astfel încât Cinemeta să rămână autoritar pentru serialele străine.
  - **Teste unitare ([vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts)):** adăugate teste pentru `hasMeaningfulWatchProgress`, `isPhantomKinopoiskSeason` și `mergeRussianSeriesEpisodes(allowNewSeasons: false)`.
- **De ce:** Mesaj vocal utilizator (`mesaj-vocal-20261227-100742.wav`): 1) `Шоу Воли` nu pornește; 2) în „Continuă vizionarea” apar filme fără progress bar și nu se pot șterge fără progress bar; 3) la `The Gentlemen` apare Sezonul 3 inexistent.
- **Fișiere:** `netlify/functions/tv-proxy.mjs`, `src/utils/vodSeekHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/views/FilmioRemoteView.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-25 11:36 — **Eliminare completă auto-pauză TV din `/remote` la închidere filă/capac PC, blocare iPad sau apel telefonic/Continuity** (`useAppleControlCenterBridge.ts`, `appleControlCenterHelpers.ts`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** `useAppleControlCenterBridge` pornea automat (`readAppleControlCenterAutoPref` = `true` implicit) un `<audio>` silențios și înregistra `navigator.mediaSession.setActionHandler('pause', ...)` pe orice PC/Mac/iPad/iPhone care deschidea `/remote`. La închiderea filei/capacului, blocarea iPad-ului, deconectarea AirPods sau un apel Continuity/telefonic (mai ales pe Chrome/macOS care nu expune `navigator.audioSession`), sistemul de operare trimitea `mediaSession.pause` fără să oprească `<audio>`, iar `/remote` trimitea automat `play_pause` către TV-ul LG.
  - [appleControlCenterHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/appleControlCenterHelpers.ts): schimbat cheia la `filmio_apple_cc_auto_v2` cu implicit strict **`false`** (dezactivat implicit — nu mai pornește audio silențios și nu mai preia MediaSession pe PC/iPad/iPhone), iar `shouldForwardAppleMediaSessionPause` returnează acum mereu **`false`**.
  - [useAppleControlCenterBridge.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useAppleControlCenterBridge.ts): eliminată complet trimiterea de `play_pause` către TV din `mediaSession.pause` și `mediaSession.play`, eliminată auto-activarea la primul click/tap pe pagină, și adăugat cleanup silențios pe `pagehide`/`beforeunload`.
  - [remoteControl.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteControl.test.ts): actualizate testele unitare să garanteze că `/remote` nu pornește automat MediaSession și nu trimite niciodată pauză către TV din evenimente OS.
- **De ce:** Cerința utilizatorului („Scoate prostia de a se pune pe pauză dacă remote este deschis pe PC sau iPad și eu închid sau mă sună cineva”).
- **Fișiere:** `src/utils/appleControlCenterHelpers.ts`, `src/hooks/useAppleControlCenterBridge.ts`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-25 11:40 — **Smart Subtitle Auto-Sync: aliniere automată cross-correlation pe referința MKV (±120s + detecție drift 25↔23.976fps), ranking OpenSubtitles după release/FPS, randare <100ms fără freeze dual-speaker, calibrare keyframe pe torrent nou, „A vorbit acum” 1-tap + memorie per serial și fix `<track>` iOS fullscreen** (`subtitleSyncEngine.ts`, `subtitleSearchService.ts`, `filelistServer.ts`, `VodNativeHlsPlayer.tsx`, `SmartTvLampaViewCore.tsx`, `FilmioRemoteView.tsx`, `remoteControlProtocol.ts`, `useFilmioRemoteReceiver.ts`, `subtitleSyncEngine.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Motor pur Smart Auto-Sync ([subtitleSyncEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/subtitleSyncEngine.ts), [subtitleSyncEngine.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/subtitleSyncEngine.test.ts)):**
    - **Ranking inteligent OpenSubtitles (`scoreOnlineSubtitleForRelease` / `rankOnlineSubtitlesForRelease`)**: folosește metadatele `fpsMilli`, `releaseFormat`, `releaseGroup`, `movieReleaseName` și `subtitleFileName` vs release-ul activ al torrentului (`NF`/`AMZN`/`ATVP`/`WEB-DL`/`BluRay` vs `HDTV`/`DVD`/`25fps`), astfel încât `#1` să fie varianta cu sincronizare nativă (nu o subtitrare HDTV 25fps ordonată alfabetic).
    - **Auto-Sync automat cross-correlation independent de limbă (`autoAlignSubtitleCuesToReference`)**: când se încarcă o subtitrare online (ex. Română OpenSubtitles) pe un torrent MKV care are orice pistă text încorporată (chiar EN/RU), aliniază automat cadența replicilor împotriva pistei de referință MKV (detectează atât decalaj constant `±120s` din recap/logo, cât și drift progresiv `25fps ↔ 23.976fps` / `24fps ↔ 23.976fps`, cu prag strict de încredere `SNR >= 2.2`, `matchFraction >= 0.32`).
    - **1-Tap „A vorbit acum” + auto-corecție drift FPS în 2 puncte (`computeSnapToCueCalibration`, `getNearbyDialogueCuesForSnap`)**: afișează cele mai apropiate 3 replici din jurul momentului curent (pe TV și buton 1-tap pe `/remote`), iar la a doua apăsare la `>= 3 min` distanță calculează și blochează automat raportul FPS.
    - **Memorie persistentă per serial/release (`localStorage` LRU 60 intrări)** pentru subtitrări online (piste MKV native rămân mereu blocate la `0s`).
  - **Server QNAP ([filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts)):** suport `subLang=any` / `?ref=1` pe `/api/filelist/live-sub` și extracție automată pe `pipe:3` a pistei de referință MKV atunci când limba dorită nu există încorporată în MKV (fără niciun proces FFmpeg suplimentar).
  - **Player VOD & Telecomandă ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx), [remoteControlProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteControlProtocol.ts), [useFilmioRemoteReceiver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useFilmioRemoteReceiver.ts)):**
    - Eliminat freeze-ul de `2.5s` pe replici suprapuse (dual-speaker) și throttle-ul de `500ms` cu OSD deschis; adăugat ticker RAM-only la `100ms` strict pe schimbare de replică (`<100ms` precizie tranziție).
    - Retry automat `/api/filelist/actual-start` după primul chunk video pe torrente ne-cachate (dacă headerul `X-Actual-Start-Sec` a lipsit la start).
    - Fixat `<track>` WebVTT dinamic decalat (`buildShiftedWebVttFromCues`) pentru iOS/iPadOS Safari Native Fullscreen & AirPlay după seek.
    - Fixat `SmartTvLampaViewCore` să nu mai șteargă subtitrarea de rezervă în gol cât timp `live-sub` așteaptă prima replică și să folosească prioritar limba titlului în `fileListPlayerHlsUrl`.
- **De ce:** Raportul utilizatorului privind desincronizarea repetată a subtitrărilor; rezolvă toate cauzele măsurate (keyframe seek, OpenSubtitles 25fps/alt release, dual-speaker lag, iOS fullscreen `<track>` și lipsa calibrării inteligente).
- **Fișiere:** `src/utils/subtitleSyncEngine.ts`, `tests/subtitleSyncEngine.test.ts`, `src/services/subtitleSearchService.ts`, `src/server/filelistServer.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/FilmioRemoteView.tsx`, `src/utils/remoteControlProtocol.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-25 11:10 — **Fix artefacte/linii la redare 4K HEVC pe QNAP & LG Smart TV: upgrade VA-API `iHD` + VME High@L4.1 (fără `i965 -low_power 1` pe 1080p), `scale_vaapi=mode=hq` și corecție BT.709 + `procamp_vaapi` pe DoVi/HDR** (`transcodePlanner.ts`, `transcodePlanner.test.ts`, QNAP `ffmpeg-vaapi.sh` & `start-filmio.sh`)
- **Autor:** Antigravity
- **Ce:**
  - **Eliminare `i965` Gen9LP VDENC (`-low_power 1`) pe 1080p ([transcodePlanner.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/transcodePlanner.ts)):** pe QNAP Apollo Lake (J3455), `-low_power 1` este folosit acum exclusiv pentru full 4K (`3840x2160`, unde `iHD` atinge `31 fps / 1.31×`); pentru Smart TV / iPad (`<=1080p`), encodarea folosește acum encoderul hardware complet **VME** pe driverul modern Intel **`iHD`** (`46 fps / 1.90×` realtime, fără artefacte de linii/macroblocuri specifice `i965` VDENC), cu profil explicit `-profile:v high -level 41` (respectiv `51` pe 4K) și bitrate crescut (`10M/14M` pe 1080p, `16M/22M` pe 4K).
  - **Scalare `mode=hq` + color space BT.709 + `procamp_vaapi` pentru DoVi/HDR:** `scale_vaapi` folosește acum `:mode=hq:out_color_matrix=bt709:out_color_primaries=bt709:out_color_transfer=bt709` (elimină aliasing-ul de downscale și semnalizarea falsă HDR10 `smpte2084` pe H.264 8-bit care producea benzi/banding pe LG OLED/4K TV), iar pe sursele DoVi/HDR adaugă `procamp_vaapi=c=1.35:s=1.35:b=-4` direct pe GPU (fără imagine spălăcită).
  - **Driver Intel `iHD` pe QNAP:** actualizate `ffmpeg-vaapi.sh` și `start-filmio.sh` de la `LIBVA_DRIVER_NAME=i965` la `LIBVA_DRIVER_NAME=iHD` (`iHD_drv_video.so` deja prezent în EmbyServer).
- **De ce:** Raportul utilizatorului la testarea `The Gentlemen S2E8` 4K (`974434` SDR 10-bit HEVC + `974426` DoVi HDR 10-bit HEVC) pe LG Smart TV („afișează prost cu niște linii între imagini”).
- **Fișiere:** `src/server/transcodePlanner.ts`, `tests/transcodePlanner.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-25 10:56 — **Ascundere bannere de pagină (Hero + bannere secțiuni) și banner flotant Super Sync strict pe iPad** (`SmartTvLampaViewCore.tsx`, `index.css`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat `isIpadTablet` (via `isIpadTabletDevice()` din `platformCapabilities.ts`) și atributul `data-ipad-tablet="true|false"` pe `[data-lampa-root="true"]` în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx).
  - Ascuns `<HomeHeroBillboard />` (Acasă) și `<WatchSyncInviteBanner />` (banner flotant Super Sync de sus — butonul `Sincron` din `/remote` și HUD-ul activ rămân disponibile) exclusiv pe iPad.
  - Extins regula `[data-mobile-hide-banner="true"]` în [index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css) pentru `[data-ipad-tablet="true"]`, ascunzând exclusiv pe iPad și bannerele Hero / de secțiune din Platforme (Netflix, HBO Max, Apple TV+, Disney+, Prime, Sky), Kinozal RU / Emisiuni RU, 4K UHD, YouTube Premium și Calendar, fără a afecta LG Smart TV, Mac/Desktop sau iPhone.
- **De ce:** Cerința explicită a utilizatorului („scoate bannerele de pe pagini de pe iPad, doar iPad — ambele: banner flotant + Hero bannere de catalog”).
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-25 10:45 — **Calibrare frame-exactă PTS keyframe (`X-Actual-Start-Sec` + `/api/filelist/actual-start`) & snap 0ms în RAM buffer pentru Filmio Super Sync** (`watchSyncEngine.ts`, `filelistServer.ts`, `VodNativeHlsPlayer.tsx`, `useWatchSync.ts`, `SmartTvLampaViewCore.tsx`, `watchSyncEngine.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza rădăcină a decalajului de 3–9 secunde (măsurată live pe QNAP pe `The Gentlemen S2E7`, GOP `8.9s`):** la orice `start > 1`, FFmpeg folosește `-noaccurate_seek -ss <start> -c:v copy` și sare înapoi la cel mai apropiat keyframe IDR (ex. `start=346 -> 344.333s`, `start=1979 -> 1971.875s`, `-7.125s` decalaj real!). Cum ambele dispozitive (LG TV și iPad) setau `streamOffsetSec = requestedStart`, HUD-ul afișa `±15ms` în timp ce imaginea și sunetul erau defazate cu **3–9 secunde**.
  - **Calibrare server QNAP la milisecundă ([filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts), [watchSyncEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/watchSyncEngine.ts)):** adăugat `parseFrameCrcFirstVideoPtsSec` + `probeActualSeekStartSec` (120ms pe SSD, cu cache RAM + deduplicare in-flight), expus header `X-Actual-Start-Sec` pe `/api/filelist/stream` și `/api/filelist/hls.m3u8` + endpoint 1ms `GET /api/filelist/actual-start` pentru Safari iOS/iPadOS.
  - **Aplicare în player + snap instant 0ms în buffer ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [useWatchSync.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useWatchSync.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):** `VodNativeHlsPlayer` aplică `actualStartSec` exact în `streamOffsetSec` (cu guard `data-actual-start-ready` și protecție anti-dublare pe Safari HLS); `onMirrorLeaderContent` pornește la `Math.floor(projectedTimeSec)` (keyframe `<= leaderNow`, garantând că poziția TV-ului cade în bufferul local RAM pentru snap instant `0ms` fără restart FFmpeg); păstrat `pendingSyncSourceRef.torrentId` și la redeschidere/schimbare episod pe același serial; fixat `onTimeUpdate` pe leader să compare poziția absolută (`streamOffsetSec + currentTime`).
- **De ce:** Raportul utilizatorului (`Tot proastă sincronizarea`) confirmat prin măsurarea PTS-ului real al segmentelor QNAP pe `The Gentlemen S2E7`.
- **Fișiere:** `src/utils/watchSyncEngine.ts`, `src/server/filelistServer.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/hooks/useWatchSync.ts`, `src/views/SmartTvLampaViewCore.tsx`, `tests/watchSyncEngine.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-24 22:10 — **Filmio Super Sync: vizionare simultană 100% sincronă sub 50ms între LG Smart TV și iPad/iPhone/Mac (VOD + Live TV + Arhivă)** (`watchSyncEngine.ts`, `remoteControlProtocol.ts`, `remoteControlServer.ts`, `remoteControlClient.ts`, `useWatchSync.ts`, `WatchSyncOverlay.tsx`, `SmartTvLampaViewCore.tsx`, `TvPlayerModal.tsx`, `FilmioRemoteView.tsx`, `watchSyncEngine.test.ts`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Motor NTP + PLL în 4 zone ([watchSyncEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/watchSyncEngine.ts)):** calibrare ceas pe cel mai mic RTT (`GET /api/remote/clock` pe QNAP LAN -> precizie `±3–8ms`), deadband `±45ms` blocat la `1.0×`, micro-PLL imperceptibil cu `preservesPitch = true` (`0.93–1.07×`), catch-up lin (`0.84–1.20×`), snap cu compensare decodare și aliniere Live TV pe `liveEdgeLatencySec` (funcționează identic între `hls.js` pe LG TV și AVFoundation nativ pe iPad Safari).
  - **Hub QNAP SSE sub 10ms ([remoteControlServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/remoteControlServer.ts), [remoteControlClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/remoteControlClient.ts)):** adăugate `GET /api/remote/clock` și `POST /api/remote/sync-tick` (difuzează eveniment SSE dedicat `sync_tick` `< 250B`, strict pe LAN/Bridge SSE — **0 trafic Netlify**).
  - **Leader/Follower automat + oglindire episod/canal/arhivă ([useWatchSync.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useWatchSync.ts), [WatchSyncOverlay.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/WatchSyncOverlay.tsx)):** transmite automat `mediaTimeSec` (precizie milisecundă), `activeServer`, `activeTorrentId` (ca iPad-ul să deschidă exact același torrent/stream cu același timeline!) și `archiveProgram`; urmărește automat Pauză/Play, Seek, schimbare episod/canal/arhivă.
  - **Acces 1-tap din 2 locuri:** (1) banner floating automat în Filmio (`Pe LG Smart TV acum · [Titlu] · ▶ Urmărește Sincron`) în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx); (2) buton **`Sincron`** direct în cardul Now Playing din `/remote` ([FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)) care deschide `/?syncFrom=<deviceId>` și blochează instant playerul. HUD compact `SUPER SYNC · ±ms` cu Mute local independent (`🔊/🔇`), Pauză/Play comun, `Re-sync` și `Stop Sync`.
  - **Fix loop FFmpeg `streamOffsetSec` + `syncAnchor: null` + auto-stop ([watchSyncEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/watchSyncEngine.ts), [useWatchSync.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useWatchSync.ts), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [WatchSyncOverlay.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/WatchSyncOverlay.tsx), [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx)):** expus `data-stream-offset-sec` + `data-is-filelist-stream` pe `<video>` în `VodNativeHlsPlayer` astfel încât Super Sync să citească poziția absolută `streamOffsetSec + video.currentTime` (nu `0s` pe stream-urile QNAP FFmpeg cu `start>0`) și să dea seek out-of-buffer prin `aether:remote-vod-cmd` (`seek_to`) cu cooldown `9s` + grace `4.5s` (zero bucle de seek); adăugat `resolveEffectiveLeaderAnchor` ca să ruleze fluid și când LG TV nu a fost încă reîncărcat (`syncAnchor: null`, deadband `±450ms`, prag hard-seek `3.8s`); auto-oprire Super Sync la închiderea playerului pe follower, mute local persistent (`data-sync-local-muted`) și HUD mutat jos-dreapta (nu mai acoperă bara de sus).
  - **Fix izolarea multi-dispozitiv `/api/filelist/hls.m3u8` pe QNAP + pornire instant-lock (`filelistServer.ts`, `useWatchSync.ts`, `SmartTvLampaViewCore.tsx`):** eliminată instrucțiunea nucleară `gState.activeStreamProcess.kill('SIGKILL')` și golirea `entry.activeStreams` din `/api/filelist/hls.m3u8`, care omorau stream-ul fMP4 al LG Smart TV în secunda în care iPad Safari pornea Super Sync și generau bucla de reconectare; adăugată deduplicare `hlsInitPromiseByKey` pentru cererile paralele AVFoundation; adăugat avans de compensare startup `+2s` la join VOD (pentru blocare instant sub `±0.5s`), histerezis `0.02` pe `playbackRate` (fără micro-clicuri audio pe Safari AVFoundation) și auto-detașare Super Sync când utilizatorul schimbă manual filmul, episodul sau canalul TV pe follower.
- **De ce:** Cerința utilizatorului de a putea viziona simultan pe alt device (ex. iPad) exact ce rulează pe TV LG, sincronizat 100% super sincron + remedierea buclei raportate la testarea live pe `Полярный S6E4` (`filelist_torrent`).
- **Fișiere:** `src/utils/watchSyncEngine.ts`, `src/utils/remoteControlProtocol.ts`, `src/server/remoteControlServer.ts`, `src/server/filelistServer.ts`, `src/services/remoteControlClient.ts`, `src/hooks/useWatchSync.ts`, `src/components/tv/WatchSyncOverlay.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/TvPlayerModal.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/watchSyncEngine.test.ts`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-24 21:58 — **Fix complet Arhivă TV (Catch-up 3–7 zile) pe canale live RU + RO/MD, QNAP LAN și `filmio.my`** (`_epgUtils.mjs`, `tv-epg-archive.mjs`, `tv-proxy.mjs`, `epgService.ts`, `tvApi.ts`, `TvPlayerModal.tsx`, `epgFeeds.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină #1 (0 emisiuni în Arhivă pe canalele RO/MD):** `normalizeEpgKey` ([_epgUtils.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/_epgUtils.mjs)) și `normalizeEpgLookupKey` ([epgService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/epgService.ts)) nu eliminau sufixele de țară `RO`/`MD` fără punct, astfel că `Pro TV RO`, `DIGI 24 HD RO`, `Antena 1 HD RO`, `HBO HD RO` și `Pro TV Chisinau HD MD` întorceau `0` programe în Arhivă. Acum toate se potrivesc exact (`Pro TV`: 31, `Digi 24`: 42, `Antena 1`: 24, `HBO`: 28).
  - **Cauză rădăcină #2 (Canale RU/MD cu HTTP 404 pe Arhivă care săreau silențios la LIVE TV):** în [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx) adăugat `IEDEM_ARCHIVE_CHANNEL_ID_MAP` pentru redare Arhivă pe ID-urile iEdem verificate cu `tvg-rec="3..7"` și H.264+AAC (`ТНТ` -> `237`, `Известия` -> `2008`, `РБК` -> `106`, `Кинохит` -> `516`, `Pro TV Chisinau` -> `2456`, `Pro TV RO >24h` -> `6997`). În [tvApi.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/tvApi.ts) eliminate rescrierile false Flussonic (`/index-START-DUR.m3u8` / `/archive-START-DUR.m3u8`) pe URL-urile iEdem, care întorceau HTTP 200 de LIVE TV și blocau failover-ul pe sursa reală de arhivă.
  - **Cauză rădăcină #3 (Timeout >10s pe `https://filmio.my/api/tv-epg-archive`):** în [tv-epg-archive.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-epg-archive.mjs) interogarea merge acum primary-first (`feedUrls[0]` primul, fallback pe `feedUrls[1]` doar la lipsă) în loc să parseze în paralel două arhive XMLTV de 20+ MB în același Lambda.
  - **Cauză rădăcină #4 (Segmentele `/arch/` nu intrau pe acceleratorul paralel):** în [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs) extins `isIedemThrottledSeg` de la `/iptv/` la `/(?:iptv|arch)/` pentru streaming rapid fără sacadări pe arhivă.
  - **UX 1-tap Arhivă:** adăugat buton direct **`Arhivă`** în bara de sus a playerului TV ([TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx)) + buton `← Canale` în panoul de arhivă.
- **De ce:** Raportul utilizatorului (`DE CE NU POT SA VAD DIN ARHIVA la canale live`), confirmat prin auditul celor 30 de canale favorite (11/30 aveau 0 programe EPG sau HTTP 404 pe arhivă + timeout pe `filmio.my/api/tv-epg-archive`).
- **Fișiere:** `netlify/functions/_epgUtils.mjs`, `netlify/functions/tv-epg-archive.mjs`, `netlify/functions/tv-proxy.mjs`, `src/services/epgService.ts`, `src/services/tvApi.ts`, `src/components/tv/TvPlayerModal.tsx`, `tests/epgFeeds.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-24 21:48 — **Optimizare masivă viteză încărcare pagina Acasă (de la 11–26s la ~1s rece / 0ms din cache): decuplare Kinopoisk non-blocking, cache SWR și oprire furtună de request-uri la startup** (`SmartTvLampaViewCore.tsx`, `StreamingPlatformLogo.tsx`, `smartTvLampaHelpers.ts`, `SmartTvCatalogSections.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină #1 (Spinner full-screen 10.5–26s blocat pe Kinopoisk):** în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), `section === 'home'` aștepta `kinopoiskapiunofficial.tech` (7–25s, fără timeout) în același `Promise.all` blocant cu Cinemeta și ascundea inclusiv „Continuă vizionarea” sub spinner. Acum: (a) `homeShelves` + `vodItems` se hidratează instant (`0ms`) din cache SWR `localStorage` (TTL 30 min) și revalidează silențios; (b) `kinopoiskapiunofficial.tech` pornește complet non-blocking (timeout 5.5s) și adaugă titlurile rusești 2025–2026 în fundal fără să blocheze randarea Acasă; (c) toate apelurile Cinemeta au timeout 5s; (d) `HomeHeroBillboard` și „Continuă vizionarea” se randează imediat (`0ms`) fără să fie blocate de `isVodLoading`.
  - **Cauză rădăcină #2 (Furtună 10+ request-uri Kinopoisk la `t=0s` pe fiecare deschidere):** `needsLocalizedCard` în `useEffect`-ul de istoric re-interoga `kinopoiskapiunofficial.tech` la fiecare încărcare pentru toate cardurile rusești `kp_*` (deși cardurile rusești păstrează intenționat titlul în rusă), saturând Kinopoisk la 10–25s. Exclus `isRussianVodItem` din `needsLocalizedCard`, amânat enrichment-ul de istoric cu `2.5s` în loturi de 2 (cu timeout 6s), amânat `resolveSeriesEpisodeStats` la `2s` (`batchSize=3` + timeout 6s în [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts)) și amânat preîncărcarea celor 12 cataloage `baby-beamup.club` cu `3.5s` în loturi de 3 ([StreamingPlatformLogo.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/common/StreamingPlatformLogo.tsx)).
  - **Bonus 4K UHD:** adăugat timeout 4s pe Kinopoisk în [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx) ca să nu blocheze pagina 4K UHD.
- **De ce:** Raportul utilizatorului (`pe acasă se încarcă extrem de greu`), reprodus direct cu Playwright (`11.2s` pe QNAP LAN și `>26s` pe `filmio.my`, cu 15+ apeluri Kinopoisk concurente de `10s+` și 12 apeluri `baby-beamup.club` la `t=0s`).
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/components/common/StreamingPlatformLogo.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/components/tv/SmartTvCatalogSections.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-24 00:36 — **Fix Live TV pe `filmio.my` (Safari macOS/iOS + QNAP Cloudflare tunnel 403 + stream cancel + canale moarte 404)** (`tv-proxy.mjs`, `TvPlayerModal.tsx`, `platformCapabilities.ts`, `tvApi.ts`, `tvProxyAccelerator.test.ts`, `platformCapabilities.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină #1 (HTTP 403 `Forbidden proxy caller` pe tunelul QNAP `trycloudflare.com`):** `filmio.my` trimite `Referrer-Policy: no-referrer`, iar Safari / iOS `<video src="https://<tunel>.trycloudflare.com/api/tv-proxy?...">` (fără `crossorigin`) trimite `Sec-Fetch-Site: cross-site` fără `Origin`/`Referer`. Regula `isAllowedProxyCaller` introdusă în `v94` bloca orice `cross-site` fără `Origin`/`Referer` și pe tunelul QNAP, întorcând instant `HTTP 403` pentru redarea nativă Safari/iOS. În [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs), restricția `secFetchSite === 'cross-site'` fără `Origin`/`Referer` rămâne strictă pe Netlify public (`filmio.my` / `*.netlify.app`, unde cererile legitime sunt `same-origin`/`same-site`), dar permite cererile media no-referrer pe tunelul privat QNAP/LAN (păstrând blocarea oricărui `Origin`/`Referer` străin explicit).
  - **Cauză rădăcină #2 (Safari macOS `ManagedMediaSource` + `progressive: true` din `v94`):** în [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx) și [platformCapabilities.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/platformCapabilities.ts), `shouldPreferNativeLiveHls` activează acum motorul nativ hardware Apple AVFoundation HLS și pe macOS Safari (nu doar pe iOS/iPadOS), cu failover automat `QNAP bridge -> /api/tv-proxy` pe `filmio.my` la eroare sau blocaj de 9s, watchdog de îngheț live și fallback curat către `hls.js` (`progressive: false`, `preferManagedMediaSource: false`).
  - **Cauză rădăcină #3 (`[UnhandledRejection] Invalid state: ReadableStream is locked` pe QNAP):** înlocuit `async start(ctrl)` + `restStream.cancel()` pe stream blocat cu `createCombinedLiveTsStream` (backpressure real `pull()` + `reader.cancel().catch()` curat la deconectare/schimbare de canal).
  - **Cauză rădăcină #4 (2 canale favorite cu HTTP 404):** remapat automat în `IEDEM_AAC_COMPATIBLE_CHANNEL_ID_MAP` și `DEFAULT_SMART_FAVORITE_TV_CHANNELS` (`tvApi.ts`): `РБК FHD` (`2404`/`9213` -> `16075`, 1080p H.264+AAC) și `Кухня HD` (`15132`/`9270` -> `152`, H.264+AAC).
  - **Cauză rădăcină #5 (Auto-abort `net::ERR_ABORTED` + ecran negru 6–12.6s pe Chrome/Edge `filmio.my` fără bridge LAN):** în [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx), handler-ul de erori non-fatale (`BUFFER_STALLED_ERROR` / `BUFFER_NUDGE_ON_STALL`) apela necondiționat `hls.startLoad()`, ceea ce executa `streamController.stopLoad()` și avorta segmentul `.ts` aflat activ în descărcare progresivă (exact aceeași problemă deja protejată în `VodNativeHlsPlayer.tsx`), declanșând re-descărcări repetate și blocaje de 6–12.6s la pornirea canalelor live. Adăugat gard `isActivelyLoadingFrag` (verifică `streamController.fragCurrent`, `state === 'FRAG_LOADING' | 'PARSING'` și `lastFragActivityMs < 12000` actualizat pe `FRAG_LOADING` / `BUFFER_APPENDING` / `FRAG_LOADED` / `BUFFER_APPENDED` / `FRAG_BUFFERED`).
- **De ce:** Raportul utilizatorului (`Nu merge canale live pe live`), confirmat prin logurile live Netlify (`22:10Z` macOS Safari `27.3.1`), logurile QNAP (`ReadableStream is locked`), reproducerea directă `HTTP 403 Forbidden proxy caller` pe tunelul Cloudflare și stack trace-ul live `AbortController.abort -> H4.stopLoad -> rl.startLoad` pe `https://filmio.my/`.
- **Fișiere:** `netlify/functions/tv-proxy.mjs`, `src/utils/platformCapabilities.ts`, `src/components/tv/TvPlayerModal.tsx`, `src/services/tvApi.ts`, `tests/tvProxyAccelerator.test.ts`, `tests/platformCapabilities.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-23 11:12 — **YouTube complet în `/remote`: secțiune dedicată în sidebar, căutare unificată (ex. „Жара Новый Год 2026”) și redare 1-tap direct pe TV (`play_youtube`)** (`remoteControlProtocol.ts`, `useFilmioRemoteReceiver.ts`, `SmartTvLampaViewCore.tsx`, `remoteSmartHelpers.ts`, `RemoteCatalogBrowser.tsx`, `FilmioRemoteView.tsx`, `remoteSmartHelpers.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [remoteControlProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteControlProtocol.ts), [useFilmioRemoteReceiver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useFilmioRemoteReceiver.ts) & [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): adăugată comanda `play_youtube` care pornește instant orice clip YouTube în player-ul nativ 1080p fără reclame de pe LG Smart TV (cu oprire automată TV/Radio și sincronizare Now Playing / Seek / Play-Pause înapoi în `/remote`).
  - [remoteSmartHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteSmartHelpers.ts) & [remoteSmartHelpers.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteSmartHelpers.test.ts): extins motorul de căutare cu categoria `YouTube` (păstrează rezultatele YouTube la concerte/emisiuni precum `Жара Новый Год 2026` fără a detrona filmele/serialele exacte).
  - [RemoteCatalogBrowser.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteCatalogBrowser.tsx) & [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): adăugată secțiunea **YouTube** în sidebar (`Catalog & Categorii`, cu categorii + carduri 16:9 și redare 1-tap pe TV), integrat `/api/youtube/search` (via QNAP local pe LAN, 0 trafic Netlify) în bara unică de căutare din header și adăugat filtrul `YouTube (N)` cu carduri 16:9 și buton direct `Redă`.
- **De ce:** Raportul utilizatorului cu screenshot: căutarea `Жара Новый Год 2026` în `/remote` întorcea 0 rezultate deoarece lipsea complet integrarea YouTube din `/remote`.
- **Fișiere:** `src/utils/remoteControlProtocol.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/utils/remoteSmartHelpers.ts`, `src/components/remote/RemoteCatalogBrowser.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/remoteSmartHelpers.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-22 16:36 — **Eliminare status fals „Phantom conectat / AirPlay 2 Sync” când Phantom nu redă nimic + protejare grup nativ Sonos (`Sonos Kitchen`)** (`audioZonesProtocol.ts`, `audioZonesServer.ts`, `AudioZonesDrawer.tsx`, `audioZonesProtocol.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** (1) `annotateAirPlaySyncMetadata` și `/api/audio-zones/group` păstrau în memorie un grup fantomă `airplaySyncMemberIds = [Living Room, Phantom]` („AirPlay 2 PTP Pregătit (2)”) chiar și când nu rula niciun stream Filmio (TV/surse externe Sonos) sau conexiunea AirPlay 2 eșua — afișând fals Phantom ca fiind conectat/grupat și furând butonul `Separă` de pe `Sonos Kitchen`. (2) `formatCleanZoneSubtitle` afișa `· AirPlay 2` pe Phantom chiar și în `PAUSED`/`STOPPED`, din ultima sursă veche raportată de DOS2.
  - [audioZonesProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesProtocol.ts) & [audioZonesProtocol.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/audioZonesProtocol.test.ts): adăugat `resolveLiveAirPlaySyncMemberIds` care reconciliază grupul strict cu worker-ii AirPlay 2 activi în timp real.
  - [audioZonesServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesServer.ts): eliminat grupul fantomă când `syncState.active === false`; blocată crearea unui grup AirPlay 2 fals fără piesă/radio activ din Filmio (cu rollback automat dacă conexiunea pe Phantom eșuează).
  - [AudioZonesDrawer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/hifi/AudioZonesDrawer.tsx): ascuns `· AirPlay 2` / `· Bluetooth` / `· Optical` în subtitlul Phantom când boxa nu redă (`transportState !== 'PLAYING'`), ascuns butonul `Grupează` pe Phantom când nu există redare activă Filmio Music/Radio și păstrat mereu butonul nativ `Separă` pe boxele Sonos grupate.
- **De ce:** Raportul utilizatorului cu screenshot: Phantom apărea fals conectat/grupat prin AirPlay 2 când era oprit/pauză, iar `Sonos Kitchen` (grupat cu `Living Room`) avea `Grupează` în loc de `Separă`.
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-22 16:26 — **Scoatere din grup pentru ORICE boxă Sonos (inclusiv coordonatorul `Living Room`) + ascundere/restaurare 1-tap boxe nedorite în „Ieșire audio”** (`audioZonesProtocol.ts`, `audioZonesServer.ts`, `audioZonesClient.ts`, `AudioZonesDrawer.tsx`, `FilmioRemoteView.tsx`, `audioZonesProtocol.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** (1) În `AudioZonesDrawer.tsx`, condiția `isGrouped && !zone.isCoordinator` ascundea butonul `Separă` de pe coordonatorul grupului Sonos (`Living Room`), făcând imposibilă scoaterea lui `Living Room` dintr-un grup activ (`Living Room` + `Sonos Kitchen`). (2) Nu exista niciun buton de ascundere/scoatere din listă a unei boxe nedorite (ex. `Living Room 2 · Sonos Port`).
  - [audioZonesProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesProtocol.ts) & [audioZonesProtocol.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/audioZonesProtocol.test.ts): adăugate `resolveDelegatedSonosCoordinator`, `filterVisibleAudioZones` și `hidden?: boolean` pe `AudioZoneInfo`.
  - [audioZonesServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesServer.ts):
    - La `action === 'ungroup'` pe un coordonator Sonos (`Living Room`), Sonos S2 delegă nativ redarea către boxa rămasă (`Sonos Kitchen`, `DelegatedGroupCoordinatorID`), serverul migrează sesiunea/coada QNAP și returnează `nextActiveZoneId` pentru preluarea automată a controlului.
    - Adăugat endpoint `POST /api/audio-zones/hidden` (persistență pe QNAP în `audio-zones-hidden.json`, sincronizat pe toate dispozitivele, exclus automat din `Grupează toate`).
  - [audioZonesClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/audioZonesClient.ts), [AudioZonesDrawer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/hifi/AudioZonesDrawer.tsx) & [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx):
    - Butonul `Separă` apare acum pe TOATE boxele din grup (inclusiv coordonatorul `Living Room`) și mută automat selecția `✓` pe boxa care continuă redarea.
    - Adăugat buton discret `×` pe boxele oprite/negrupate pentru scoaterea/ascunderea din listă, plus bară `Ascunse (N)` jos cu restaurare 1-tap.
- **De ce:** Raportul utilizatorului cu screenshot „Ieșire audio”: nu putea scoate boxa nedorită din grup (`Living Room` nu avea `Separă`) sau din lista de difuzoare.
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-17 15:58 — **Eliminare duplicate UI în `/remote` (a doua bară de căutare, butoanele de categorii duplicate din sidebar, titlul redundant + butonul „Deschide pe TV” și textul „Atinge un titlu pentru detalii”)** (`RemoteCatalogBrowser.tsx`, `FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [RemoteCatalogBrowser.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteCatalogBrowser.tsx): eliminate complet bara de căutare duplicată (`Caută filme, seriale...`, deja existentă în header), rândul cu titlu + butonul `Deschide pe LG Smart TV` și textul redundant `N titluri · Atinge un titlu pentru detalii`; păstrate strict filtrele de gen/subcategorie și grila de postere.
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): eliminat rândul duplicat de pilule de categorii (`Acasă / Filme / Seriale / Top IMDb / 4K UHD / Kinozal RU / Emisiuni RU`, deja prezente în sidebar-ul din stânga) din tab-urile `search` și `catalog`.
- **De ce:** Raportul utilizatorului cu 4 screenshot-uri: aceleași butoane și bare de căutare erau dublate pe ecran și ocupau inutil spațiu vertical.
- **Fișiere:** `src/components/remote/RemoteCatalogBrowser.tsx`, `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-17 15:52 — **Recuperare automată postere reale din TMDB/TVmaze la 404 Metahub + ascundere automată stub-uri IMDb fantomă fără poster în căutare (`/remote` și aplicația principală)** (`smartTvLampaHelpers.ts`, `remoteSmartHelpers.ts`, `FilmioRemoteView.tsx`, `SmartTvCatalogSections.tsx`, `remoteSmartHelpers.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** (1) `images.metahub.space` returnează `404` pentru seriale noi sau mai puțin populare, iar `handleVodPosterImgError` punea direct placeholder-ul albastru fără să încerce TMDB (`/3/find/{imdbId}`) sau TVmaze (`/lookup/shows?imdb=`). (2) Cinemeta returnează în căutare și stub-uri IMDb fantomă/nepublicate (`Tell Your Friends`, `Your Church Friends`, `Kill Your Content`, `Keep Your Friends Close`) fără poster nici pe Metahub, nici pe TMDB, nici pe TVmaze și fără episoade (`CinemetaMeta 403`), iar penalizarea pe lungime din `scoreRemoteSearchItem` elimina serialele reale cu poze de 5–6 cuvinte (`How to Kill Your Sister`, `50 Ways to Kill Your Mammy`) lăsând stub-urile de 3 cuvinte deasupra `Your Friends & Neighbors`.
  - [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts): adăugat `resolveExternalVodPosterFallback` (cu cache per sesiune, CORS direct în browser, 0 trafic Netlify) în `handleVodPosterImgError` — recuperează automat posterele reale din TMDB și TVmaze, iar dacă un titlu nu are poster nicăieri apelează callback-ul opțional `onNoRealPoster`.
  - [remoteSmartHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteSmartHelpers.ts), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx), [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx): păstrat rangul de popularitate al catalogului (`sourceOrder`), corectată penalizarea pentru titluri reale de 5–6 cuvinte, eliminate stub-urile fără an/rating și ascunse automat stub-urile parțiale fără poster confirmat când există titluri reale cu postere în categorie (păstrând mereu potrivirile exacte).
- **De ce:** Raportul utilizatorului cu screenshot: lista de seriale din căutare era plină de carduri cu placeholder albastru fără poze.
- **Fișiere:** `src/views/smartTvLampaHelpers.ts`, `src/utils/remoteSmartHelpers.ts`, `src/views/FilmioRemoteView.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `tests/remoteSmartHelpers.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-17 15:42 — **Aliniere exactă la pixel (`0px` diferență) între bara de sus (`<header>`), sidebar (`<aside>`) și containerele principale pe `/remote`** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** `<header>` avea padding-ul `px-3` ÎN AFARA containerului `${wideMaxWidthCls}`, în timp ce `<main>` avea `px-3.5` ÎN INTERIORUL `${wideMaxWidthCls}` — micșorând sidebar-ul și coloanele principale cu `14px` pe stânga și `14px` pe dreapta față de bara de sus (și `2px` pe mobile/laptop); în plus, `wideMaxWidthCls` sărea între `max-w-5xl`, `max-w-7xl` și `max-w-[1440px]` la deschiderea/închiderea sidebar-ului sau schimbarea tab-urilor.
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx):
    - Unificat `wideMaxWidthCls` pe o singură lățime stabilă (`max-w-[1440px]` pe desktop/iPad, `max-w-5xl` pe mobil).
    - Aplicat exact același gutter exterior (`px-3.5`) pe `<header>`, `<main>` și bara mobilă de jos, cu wrapper interior identic `w-full ${wideMaxWidthCls} mx-auto`, astfel încât bara de sus, sidebar-ul și containerele de conținut să fie perfect aliniate la stânga și la dreapta pe orice rezoluție.
- **De ce:** Raportul utilizatorului cu screenshot: bara de sus ieșea în afara sidebar-ului și a containerelor de dedesubt pe ambele laturi.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-17 15:36 — **Motor de căutare inteligent în `/remote` cu scor de relevanță, grupare pe categorii (`Filme` / `Seriale` / `Emisiuni`), filtre de ani și sortare** (`remoteSmartHelpers.ts`, `FilmioRemoteView.tsx`, `remoteSmartHelpers.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** Căutarea din `/remote` concatena brut rezultatele din 5 surse fără scor de relevanță, fără deduplicare după `imdbId` (pierdea ratingul și genurile), fără eliminare de zgomot (ex. `The Parent Trip` sau rom-com-uri la căutarea `Kill Your Friends`), fără grupare pe categorii și fără niciun filtru de tip/an/sortare.
  - [remoteSmartHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteSmartHelpers.ts) & [remoteSmartHelpers.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteSmartHelpers.test.ts): adăugate `scoreRemoteSearchItem`, `processRemoteSearchResults`, `extractRemoteItemYear`, `classifyRemoteSearchBucket` + test unitar exact pe `Kill Your Friends` (206/206 PASS).
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx):
    - Fuziune și clasare inteligentă a tuturor surselor (potrivirile exacte pe #1, eliminat zgomotul irelevant, combinat rating + genuri Kinopoisk cu poster/IMDb Cinemeta).
    - Bară de filtre pe categorii cu contoare live (`Toate`, `Filme`, `Seriale`, `Emisiuni`), filtre pe ani (`Toți anii`, `2026`, `2025`, `2020–2024`, `2010–2019`, `< 2010`) și sortare (`Relevanță`, `An ↓ Noi`, `An ↑ Vechi`, `Rating ★`).
    - Rezultatele sunt grupate clar pe secțiuni (`Filme` / `Seriale` / `Emisiuni`, cu categoria celui mai relevant titlu prima) și carduri cu badge-uri colorate de tip, an, rating ★ și gen.
- **De ce:** Raportul utilizatorului cu screenshot pe căutarea `Kill Your Friends`: rezultatele erau dezorganizate, fără categorii, ani sau filtre.
- **Fișiere:** `src/utils/remoteSmartHelpers.ts`, `src/views/FilmioRemoteView.tsx`, `tests/remoteSmartHelpers.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-17 13:42 — **Fix logo-uri canale TV sparte (`[?]`) în `/remote` & OSD TV (`Euronews`, `Известия`, `РБК`, `Viju+`, `Amedia`, `Кухня`, `Остросюжетное`, `VF`)** (`tvApi.ts`, `FilmioRemoteView.tsx`, `TvOsdChannelList.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** 15 din cele 30 de canale favorite salvate aveau fie URL-uri 404/400 (`ngrch.github.io/iptv/logos/izvestia.png`, `rbk.png`, `viju_megahit.png`, `viju_premiere.png`, `viju_serial.png`, `amedia_premium.png`, `amedia_hit.png`, `ostrosyuzhetnoe.png`, `wikimedia/.../240px-Euronews`), fie `logo: ''`, iar `<img>` în `FilmioRemoteView.tsx` nu avea `onError` fallback (afișa iconița albastră `[?]` în Safari/Chrome).
  - [tvApi.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/tvApi.ts): înlocuite toate URL-urile moarte în `FALLBACK_LOGO_RULES` și `DEFAULT_SMART_FAVORITE_TV_CHANNELS` cu logo-uri oficiale HTTPS `200 OK` verificate din `epg.one/img/*.png` + exportat `resolveSafeTvChannelLogo(name, existingLogo, epgIcon)` care vindecă automat inclusiv favoritele deja salvate pe QNAP.
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) & [TvOsdChannelList.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvOsdChannelList.tsx): adăugat componenta `RemoteTvLogo` cu `resolveSafeTvChannelLogo` + fallback `onError` pe toate cardurile/listele Live TV, eliminând complet iconițele sparte `[?]`.
- **De ce:** Screenshot-ul utilizatorului pe `/remote` (Canale favorite) arăta iconițe sparte `[?]` la `Euronews Россия orig`, `Известия orig`, `РБК FHD` etc.
- **Fișiere:** `src/services/tvApi.ts`, `src/views/FilmioRemoteView.tsx`, `src/components/tv/TvOsdChannelList.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-16 20:02 — **Buton Refresh în header bar pe `/remote` + resincronizare automată completă la trezirea laptopului/tab-ului** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** Când laptopul/tab-ul rămânea închis 1 oră, socket-ul SSE (`/api/remote/events`) murea tăcut, iar `loadLib` (`/api/tv-progress` + `/api/tv-saved`) nu se re-executa niciodată la `visibilitychange` / `pageshow` / `online` — deci progresul și cardurile „Continuă vizionarea” rămâneau înghețate.
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx):
    - Adăugat `syncTick` + handler `handleManualFullSync` și buton dedicat **Refresh** (`RefreshCw`, `data-remote-header-refresh="true"`) direct în bara de sus (`<header>`) pe mobil, iPad și desktop: 1 tap reconectează curat SSE, reîncarcă `/api/tv-progress?fresh=1`, `/api/tv-saved`, favoritele TV/Radio și zonele Sonos/Phantom (cu animație spin și toast `Sincronizat`, fără `.reload()`).
    - Adăugată resincronizare automată la trezire (`visibilitychange` după >= `15s` în fundal/sleep, `online` și `pageshow` din bfcache), astfel încât progresul și conexiunea live se actualizează singure imediat ce redeschizi laptopul/tab-ul.
- **De ce:** Raportul utilizatorului: după ce ținea tab-ul/laptopul închis o oră nu se mai sincroniza progresul/conținutul și a cerut buton de Refresh în header-ul `/remote`.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-16 18:04 — **Protecție PIN la prima conectare pe `/remote` (același PIN și memorie per-device ca în Filmio)** (`remoteSmartHelpers.ts`, `FilmioRemoteView.tsx`, `remoteSmartHelpers.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [remoteSmartHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteSmartHelpers.ts) & [remoteSmartHelpers.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteSmartHelpers.test.ts): adăugate `verifyRemoteProfilePin` și `isRemoteProfileUnlockedForDevice` + teste unitare (205/205 PASS).
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx):
    - Eliminată deblocarea automată implicită a profilului `p1` (`JEKA`) pe device-uri noi.
    - La prima deschidere a `/remote` pe un dispozitiv nou (inclusiv cu `?profile=p1` în URL), afișează ecranul complet de **Alege profil + PIN (4 cifre)** (suport tactil + tastatură `0-9`/`Backspace`/`Esc`) și blochează complet conexiunea SSE, citirea istoricului/favoritelor/18+ și trimiterea comenzilor TV până la deblocare.
    - Folosește exact același `isProfileRememberedOnDevice` / `rememberProfileOnDevice` din `deviceContinuityService.ts`: odată introdus PIN-ul pe un device, rămâne logat permanent (și se recunoaște reciproc cu aplicația principală), iar dacă PIN-ul profilului este schimbat, device-urile vechi se reblochează automat.
    - Adăugat buton **Blochează & deconectează acest dispozitiv** (`forgetProfileOnDevice`) în selectorul de conturi.
- **De ce:** Cerința utilizatorului: `/remote` era accesibil fără PIN de pe orice dispozitiv nou, cu risc de acces neautorizat la profilul `JEKA`, TV și boxe.
- **Fișiere:** `src/utils/remoteSmartHelpers.ts`, `src/views/FilmioRemoteView.tsx`, `tests/remoteSmartHelpers.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-16 17:01 — **Fix episod/film rămas blocat la „95%” în Continuă vizionarea (`The Murder of JonBenét Ramsey S1:E4`)** (`vodSeekHelpers.ts`, `smartTvLampaHelpers.ts`, `SmartTvLampaViewCore.tsx`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină dublă:**
    1. Cardul afișa `Math.round((3036 / 3204) * 100) = 95%`, dar `isSeriesEpisodeFinished` / `isMovieProgressWatched` verificau strict `cur >= dur * 0.95` (`3043.8s`), ratând `3036s` (`94.76%`) cu `7.8` secunde.
    2. În `SmartTvLampaViewCore.tsx` (`updateWatchProgress` + `syncLiveProgress`), la seriale tick-urile `onTimeUpdate` de după `onCreditsReached` suprascriau `isWatched: true` înapoi în `false` dacă procentul era sub `95.00%`.
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts) & [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts): adăugat `hasReachedWatchedPercent(cur, dur, 95)` bazat pe același `Math.round((cur / dur) * 100) >= 95` afișat pe carduri, aplicat unitar în `isSeriesEpisodeFinished`, `isMovieProgressWatched` și `isEpisodeProgressWatched`.
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): păstrat `isWatched: true` setat la generic pe seriale (`>= 90%` sau `<= 120s` rămase) ca tick-urile `onTimeUpdate` să nu îl mai șteargă.
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): test de regresie exact pe datele reale `The Murder of JonBenét Ramsey S1:E4 (3036/3204)` → avansează curat la `S1:E5 (0s)`.
- **De ce:** Raportul utilizatorului: *The Murder of JonBenét Ramsey* arăta `S1:E4 · 95%` și nu avansa la episodul 5.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-16 16:07 — **Auto-Next automat la următorul episod la titrări (countdown 5s fără să apeși nimic)** (`vodSeekHelpers.ts`, `VodNativeHlsPlayer.tsx`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts) & [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): adăugat `shouldArmCreditsAutoNext` + test unitar (203/203 PASS).
  - [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx): când episodul ajunge la titrări (IntroDB / TheIntroDB / IntroHater / MKV chapter / final dialog subtitrări — sau ultimele `30s` pe fallback de durată), pornește automat numărătoarea inversă de `5s` (`5s → 4s → 3s → 2s → 1s`) pe pilula `Următorul Episod` și trece automat la următorul episod fără să mai aștepte finalul genericului și fără să apeși nimic (poți apăsa OK ca să sară instant, sau `×` dacă vrei să rămâi la generic).
- **De ce:** Utilizatorul a confirmat explicit că vrea ca la titrări să treacă automat la următorul episod, fără să apese nimic.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-16 15:48 — **5 funcții Smart 1-Tap în `/remote` & Player VOD (#2 Ce a zis?, #3 Sleep Timer, #4 Badge-uri interactive, #5 Volum Sonos/Phantom `%` + Ultimul canal, #6 Continuă pe TV)** (`remoteSmartHelpers.ts`, `remoteControlProtocol.ts`, `useFilmioRemoteReceiver.ts`, `VodNativeHlsPlayer.tsx`, `FilmioRemoteView.tsx`, `SmartTvLampaViewCore.tsx`, `remoteSmartHelpers.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [remoteSmartHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteSmartHelpers.ts) & [remoteSmartHelpers.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteSmartHelpers.test.ts): funcții pure testate unitar (8 teste noi, 202/202 PASS) pentru planul „Ce a zis?”, Sleep Timer (`15/30/60 min` + `La final de episod`), memoria canalului TV anterior (Recall) și selecția TV-ului online pentru handoff.
  - **#2 „Ce a zis?” (`what_did_they_say`)** ([remoteControlProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteControlProtocol.ts), [useFilmioRemoteReceiver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useFilmioRemoteReceiver.ts), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)): 1 tap dă înapoi `-10s` și afișează subtitrări temporare `15s` într-un overlay local (fără să modifice preferința salvată „Subtitrări Oprite” a utilizatorului), apoi le stinge singur.
  - **#3 Sleep Timer** ([FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)): buton `🌙` în header-ul cardului player (cu numărătoare live când e activ) și sheet `15 / 30 / 60 min` + `Final de episod / film`; la expirare oprește automat TV-ul și boxele Sonos / Phantom.
  - **#4 Badge-uri interactive 1-tap** ([FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)): tap pe badge-ul `4K UHD` / `1080p FHD` deschide direct Sursă & Calitate, tap pe `Audio` deschide pista audio, tap pe `Sub` (sau `Sub: Oprit`) deschide direct Subtitrările.
  - **#5 Procent Volum Hardware live + Ultimul canal (`PREV CH`)** ([FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)): butonul central de volum afișează live procentul real al Sonos / Phantom (`54%` / `Mut`) pe toate cardurile player; în TV Live apare butonul 1-tap `Ultimul canal` pentru comutare instant între ultimele 2 canale.
  - **#6 1-Tap „Continuă pe TV”** ([FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): buton 1-tap în `/remote` (când redă pe Mac/iPhone/iPad și LG Smart TV e online) și buton `Pe TV` în bara de sus a playerului VOD pe telefon/iPad/laptop care trimite filmul/episodul exact la secunda curentă pe LG Smart TV și oprește redarea locală.
- **De ce:** Cerința utilizatorului: implementarea funcțiilor Smart 1-tap #2–#6 pentru `/remote`.
- **Fișiere:** `src/utils/remoteSmartHelpers.ts`, `tests/remoteSmartHelpers.test.ts`, `src/utils/remoteControlProtocol.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/FilmioRemoteView.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-16 15:02 — **Fix apel telefonic iPhone care punea TV-ul pe pauză prin Apple Control Center Bridge** (`useAppleControlCenterBridge.ts`, `appleControlCenterHelpers.ts`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină:** Când suna telefonul pe iPhone (cu `/remote` deschis), iOS întrerupea `AVAudioSession` pe elementul silențios `<audio>` al bridge-ului Control Center și trimitea simultan evenimentul `mediaSession.pause`, iar `useAppleControlCenterBridge.ts` trimitea imediat `play_pause` la TV-ul LG.
  - [appleControlCenterHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/appleControlCenterHelpers.ts) & [useAppleControlCenterBridge.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useAppleControlCenterBridge.ts):
    - Adăugat `shouldForwardAppleMediaSessionPause` + fereastră de verificare de `280ms` și ascultător `navigator.audioSession.statechange` (`interrupted`/`inactive`) + anulare imediată din `el.onpause`: întreruperile de apel, FaceTime, Siri, WhatsApp sau YouTube/Instagram de pe telefon nu mai trimit NICIODATĂ `play_pause` sau `close_player` către TV, păstrând funcțională doar apăsarea intenționată pe Pause din Lock Screen / Control Center.
  - [remoteControl.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteControl.test.ts): test unitar pentru blocarea întreruperilor de apel iOS.
- **De ce:** Raportul utilizatorului: când suna telefonul, filmul/TV-ul se punea singur pe pauză.
- **Fișiere:** `src/utils/appleControlCenterHelpers.ts`, `src/hooks/useAppleControlCenterBridge.ts`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-16 13:26 — **Afișare live a calității redate curent în toate cardurile player `/remote` (VOD, TV Live, Radio, Muzică)** (`remoteControlProtocol.ts`, `useFilmioRemoteReceiver.ts`, `SmartTvLampaViewCore.tsx`, `FilmioRemoteView.tsx`, `RemoteFullPlayerModal.tsx`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [remoteControlProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteControlProtocol.ts) & [useFilmioRemoteReceiver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useFilmioRemoteReceiver.ts): adăugat `formatLiveVideoQualityBadge` și `inferLiveTvQualityBadge`; receiver-ul TV citește live dimensiunile reale decodate din `<video>` (`videoWidth × videoHeight` → `4K UHD`, `1080p FHD`, `720p HD`, `576p SD`) atât pentru VOD cât și pentru TV Live și le trimite instant prin SSE către `/remote`.
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): transmis `qualityBadge` exact în telemetria VOD (inclusiv Direct HLS / VK, nu doar FileList), TV Live (rezoluție canal) și Radio (codec + bitrate kbps).
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) & [RemoteFullPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteFullPlayerModal.tsx): afișat badge-ul live de calitate (`4K UHD` / `1080p FHD` / `720p HD` / `Hi-Res 24-bit` / `320 kbps`) în toate cele 4 vederi player din `/remote` (cardul principal, Mini Player detașabil, bara restrânsă și Full Player).
  - [remoteControl.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteControl.test.ts): test unitar pentru `formatLiveVideoQualityBadge` și `inferLiveTvQualityBadge`.
- **De ce:** Cerința utilizatorului: în `/remote`, pe cardul de player să apară vizibil calitatea redată acum live.
- **Fișiere:** `src/utils/remoteControlProtocol.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/FilmioRemoteView.tsx`, `src/components/remote/RemoteFullPlayerModal.tsx`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-16 13:20 — **Memorare sursă 4K pe serial între episoade + butoanele de volum din cardul Remote controlează direct boxa activă (Sonos / Devialet)** (`vodSeekHelpers.ts`, `SmartTvLampaViewCore.tsx`, `filelistServer.ts`, `remoteAudioZoneRouting.ts`, `FilmioRemoteView.tsx`, `vodSeekAndEpisodeNav.test.ts`, `remoteAudioZoneRouting.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Persistență sursă 4K pe serial între episoade:**
    - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugat `loadSeriesPreferredSource`, `saveSeriesPreferredSource`, `inferVodQualityTier`, `isSeriesSeasonPackRelease` și `resolveSeriesSavedSourceForEpisode`.
    - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): când utilizatorul alege manual o sursă `4K UHD` (torent / pack de sezon / VK / Cloud) pe un episod de serial, alegerea este salvată per serial pe toate cheile alias; la trecerea pe episodul următor/anterior (sau la redeschidere) se reutilizează automat același pack 4K de sezon și/sau se trimite `maxQ=4k` pe toate apelurile `/api/filelist/resolve` (inclusiv pre-încărcare), fără a suprascrie preferința la failover automat.
    - [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts): când se cere explicit `maxQ=4k` și nu există torent 4K single-episod, caută automat și pack-ul 4K de sezon din `episodeMatchedList`.
  - **Volum hardware real din cardul player `/remote` (Sonos / Devialet, fără limitare la 100% intern `<video>`):**
    - [remoteAudioZoneRouting.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteAudioZoneRouting.ts): adăugat `isSonosHomeTheaterSoundbar` și `resolveRemoteCardVolumeTargetZone` — pe Home LAN, butoanele `- / Mut / +` din toate cele 3 carduri player (`/remote` principal, Mini Player, bară restrânsă) și slider-ul Full Player controlează direct boxa hardware activă (Devialet Phantom / Sonos selectat / grup AirPlay Sync / Sonos Arc al TV-ului pe HDMI eARC `0–100%`) și readuc automat volumul intern `<video>` la `100%` dacă fusese atenuat anterior; în afara rețelei de acasă sau pe laptop/telefon local rămâne pe volumul dispozitivului.
  - **Teste:** adăugat teste unitare dedicate în [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts) și [remoteAudioZoneRouting.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteAudioZoneRouting.test.ts).
- **De ce:** Cerința utilizatorului: (1) sursa 4K aleasă la un episod să rămână automat și pe episoadele următoare; (2) butoanele de volum din cardul de player `/remote` să acționeze direct pe Sonos/boxa activă, nu pe volumul intern al playerului limitat la 100% din volumul deja setat pe Sonos.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/server/filelistServer.ts`, `src/utils/remoteAudioZoneRouting.ts`, `src/views/FilmioRemoteView.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `tests/remoteAudioZoneRouting.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 22:40 — **Fix pornire torenți mari FileList pe LG TV (`VodNativeHlsPlayer.tsx`, `vodSeekHelpers.ts`): eliminare timeout fals de `8s` pe header fMP4 `<1536 bytes`**
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină dovedită live pe QNAP (`The Odyssey` `983503`, `19.2 GB`, seek la `42:52`):** `ffmpeg` trimite imediat header-ul `ftyp+moov` de `1252 bytes` (care conține deja box-ul `avcC`), iar apoi are nevoie de ~`8.5–10s` să aducă piesa de `8 MB` la minutul `42:52` înainte de a livra `32 Mbps` (`47.7 MB` în `12s`). Bucla `while (initBuf.length < 1536)` din `VodNativeHlsPlayer.tsx` bloca pe `readChunkWithTimeout(8000)` și omora torentul sănătos fix la `8.0s`, aruncând TV-ul LG pe un HLS 720p cu `fragLoadError`.
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts) & [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx):
    - Adăugat `extractAvcCodecHexFromMp4Init`: iese imediat (`0ms`) din citirea init-ului de îndată ce `avcC` e găsit în `1252 bytes`, fără a mai bloca cu timeout de `8s`.
    - Aliniat timeout-urile MSE la pornire/seek la rece (`24s` header/init, `28s` primul cadru video) astfel încât torenții mari de `15–25 GB` cu piese de `8 MB` să pornească curat (torenții morți cu 0 peers pică în continuare la `12s` din watchdog-ul serverului).
    - Setat `receivedFirstChunk = true` doar după sosirea cadrelor reale (`> 4 KB`), nu doar pe header-ul `empty_moov`.
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): test unitar pentru `extractAvcCodecHexFromMp4Init`.
- **De ce:** Filmul `The Odyssey` (și orice torent FileList mare reluat de la mijloc pe LG TV) nu pornea pe QNAP imediat după reboot.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 15:05 — **Corecție completă fiabilitate VOD / Redare / Kinozal / Remote (eliminare încurcături de conținut, blocaje la pornire și desincronizări Remote)** (`SmartTvLampaViewCore.tsx`, `VodNativeHlsPlayer.tsx`, `IedemMediatekaSection.tsx`, `iedemVodService.ts`, `FilmioRemoteView.tsx`, `useFilmioRemoteReceiver.ts`, `remoteControlProtocol.ts`, `vodSeekHelpers.ts`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Eliminare încurcături de conținut (Group A):**
    - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): adăugat `activeVodItem` în dependențele `handleOpenVod` (evită păstrarea `detailedMeta` și a sezoanelor vechi la schimbarea serialului); adăugat secvență + verificare strictă item/sezon/episod în `handleSelectFileListTorrent` (blochează răspunsurile întârziate chiar și după resetarea selecției); validat rezultatele Cinemeta prin `isCinemetaTitleMatch` și păstrat `id` original la merge `...d.meta`; în îmbogățirea Kinopoisk pentru iEdem, omis `search-by-keyword` când `kpId` există deja și eliminat fallback-urile care amestecau filme cu seriale.
    - [IedemMediatekaSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/IedemMediatekaSection.tsx): verificat `type`/`kpId`/`year` pe matching-ul bannerului hero, eliminat forțarea `S1:E1` la deschiderea serialelor (păstrează poziția de reluare salvată) și adăugat secvență anti-race la schimbarea rapidă a categoriilor.
    - [iedemVodService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/iedemVodService.ts): înlocuit posterul greșit de la `Звёзды в Африке` (`4761950.jpg`) cu posterul oficial al emisiunii `Звёзды в джунглях`.
    - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) & [remoteControlProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteControlProtocol.ts): transmis `kpId`, `iedemFid`, `country` și `nameOriginal` în telemetria VOD și în modalul de detalii + restrâns potrivirea pe nume la același `type` (`movie`/`series`).
  - **Eliminare blocaje la pornire și failover silențios (Group B):**
    - [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx): reparat eroarea fatală `hls.js` pe manifest gol (`hls.loadSource` max 1 dată apoi failover real); strâns `playlistLoadPolicy` (`10s/15s`, 2 retry-uri); adăugat timeout `16s` pe header-ul `fetch` MSE FileList + tratat toate erorile de rețea/reset și eșecurile `appendBuffer` cu failover real; tratat eroarea fatală DASH fără `hlsUrl`; reparat watchdog-ul în faza `loading` (eliminat ieșirea falsă pe `remainingTimeSec <= 35` și adăugat gardă anti-blocaj de `22s`); înlocuit regex-urile corupte de query params cu `replaceUrlQueryParams`; sincronizat `streamOffsetRef` la downgrade 4K→1080p și curățat timerul de retry Safari.
    - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): afișat ecran explicit de eroare cu **Reîncearcă / Înapoi** când ambele surse termină fără stream (fără spinner infinit); adăugat `.finally()` pe rezolvarea directă iEdem; curățat `lastPlaybackTimeRef` la schimbarea episodului și protejat timestamp-ul de failover prin `resolveSameEpisodePlaybackCurSec`; reparat `isPlayableNativeVodRef` în efectul de heartbeat/salvare progres la autoplay; actualizat dependențele `handleStartVodPlayback` și `flushPlaybackOnCloseRef` în `handleHeaderCatalogBack`.
  - **Remote & Navigare (Group C):**
    - [useFilmioRemoteReceiver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useFilmioRemoteReceiver.ts): permis ID-uri negative Kinozal/Torrentio (`torrentId !== 0`).
    - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): permis `startSec === 0` din Remote („Redă de la început”) și adăugat `isDownloadModalOpen` în dependențele `onPopState` & `onKeyDown` (Back închide modalul de descărcare).
    - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): ignorat automat EPG-ul expirat (`epgEnd <= Date.now()`) prin `resolveEffectiveLiveTvEpg`.
  - **Teste:** adăugat 4 suite noi în [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts) pentru `replaceUrlQueryParams`, `isCinemetaTitleMatch`, `resolveSameEpisodePlaybackCurSec` și `resolveEffectiveLiveTvEpg`.
- **De ce:** Audit complet de fiabilitate cerut de utilizator pentru a elimina încurcăturile de conținut, pornirile blocate și desincronizările pe TV și Remote.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/utils/remoteControlProtocol.ts`, `src/services/iedemVodService.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/components/tv/IedemMediatekaSection.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/FilmioRemoteView.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 14:46 — **Eliminare salt layout (CLS 0px) pe bannerul Kinozal / Emisiuni RU (`IedemMediatekaSection.tsx`)**
- **Autor:** Antigravity
- **Ce:**
  - [IedemMediatekaSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/IedemMediatekaSection.tsx):
    - Blocat bannerul hero la înălțime fixă absolută (`height: 360px`, `minHeight: 360px`, `maxHeight: 360px`, `contain: layout paint`, `overflowAnchor: none` — identic cu `HomeHeroBillboard.tsx`), plus slot fix pentru titlu/logo (`h-14 sm:h-20`) și sinopsis (`h-10 sm:h-11`), astfel încât rândurile de filme de dedesubt să nu se mai miște nici cu 1px de la un film la altul.
    - Fallback automat la titlul `<h2>` dacă `logoUrl` eșuează la încărcare + pauză auto-rotire când utilizatorul a derulat în jos, are hover sau focus în banner (`12s`).
- **De ce:** Raportul utilizatorului: în pagina Kinozal bannerul își schimba dimensiunea de la un film la altul și muta toate rândurile de dedesubt.
- **Fișiere:** `src/components/tv/IedemMediatekaSection.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-15 14:35 — **Accelerare masivă pornire „Кстати” / VK Video pe QNAP & LG TV (~60s → ~2–3s): `/api/vod-stream` nativ pe QNAP, cache RAM `moov` 4 MB (`0.5ms`), slice-uri optime `256 KB × 12` (~18.5 Mbps), limitare anti-tarpit 14 socket-uri VK și amânare scraping torenți inutil** (`tv-proxy.mjs`, `vod-stream.mjs`, `stream-server.ts`, `SmartTvLampaViewCore.tsx`, `tvProxyAccelerator.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauze rădăcină măsurate live pe QNAP (`Кстати #93`, `828 MB` MP4 cu atom `moov` de `3.65 MB`, reluare la `40:39`):**
    1. `tv-proxy.mjs` trimitea toate cererile Range explicite `<= 512 KB` (ex. sondajele secvențiale `MultiBufferDataSource` ale LG TV pentru `moov` de `3.65 MB`) pe **o singură conexiune neaccelerată de `1.28 Mbps`** (`3.3s` per `512 KB` × ~10 cereri = `33s+`).
    2. `sliceBytes` de `512 KB` bloca livrarea în ordine cu `2.65–5.07s` per slice (`9.49 Mbps`), iar `maxSockets: 64` pe suprapunerea `Range: 0-` + `Range: 500MB-` depășea pragul anti-flood VK (`24+` socket-uri → tarpit la `7.99 Mbps`), plus timeout de `15s` per slice blocat.
    3. `/api/vod-stream` de pe QNAP făcea round-trip la Netlify AWS (`srcIp=3.142.152.185`), forțând QNAP să re-semneze `al_video.php` a doua oară + `HEAD`, iar `SmartTvLampaViewCore.tsx` pornea în paralel un scrape Kinozal/FileList/Torrentio de `6s` chiar pentru emisiunile VK curated (`Кстати`).
  - [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs):
    - Agent HTTPS dedicat `vkCdnHttpsAgent` (`maxSockets: 14, maxFreeSockets: 12`) — menține VK în zona optimă măsurată **`18.45 Mbps`** fără a declanșa vreodată tarpit-ul la 24+ conexiuni.
    - `sliceBytes: 256 * 1024` pe QNAP (`18.45 Mbps`, `0.35–1.36s` per slice față de `2.65–5.07s` la `512 KB`), prag single-fetch redus de la `512 KB` la **`64 KB`** (toate Range-urile `> 64 KB` sunt accelerate paralel), timeout progresiv pe slice **`5.5s / 8s / 13s`** (în loc de `15s`), probă zero-`HEAD` (`GET Range: 0-65535`) și cache RAM `moov` pe QNAP (`vkHeadBufferCache`, max 2 intrări × `4 MB` = `8 MB` RAM, TTL 5 min, `0` RAM pe Netlify) care servește întregul atom `moov` de `3.65 MB` în ~20ms fără a lansa conexiuni inutile după `4 MB` când TV-ul sare la `#t=2439`.
  - [vod-stream.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-stream.mjs) & [stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts):
    - `/api/vod-stream` rulează acum **nativ direct pe QNAP** (`0ms` Netlify, `vkPlaylistCache` cald permanent în RAM, o singură semnare VK pe IP-ul rezidențial cu flag `&lns=1` + pre-warm instant în fundal al primilor `4 MB` `moov` imediat ce se rezolvă episodul!).
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): pentru emisiunile rusești VK (`isRuTvShow`), amână cu `2.5s` și sare complet peste scrape-ul Kinozal/FileList/Torrentio de `6s` dacă VK Direct a răspuns deja.
  - [tvProxyAccelerator.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/tvProxyAccelerator.test.ts): actualizat testul pentru configurația optimă `256 KB × 12` pe QNAP.
- **De ce:** Raportul utilizatorului: episodul **Кстати** a durat ~1 minut să pornească pe LG TV.
- **Fișiere:** `netlify/functions/tv-proxy.mjs`, `netlify/functions/vod-stream.mjs`, `server/stream-server.ts`, `src/views/SmartTvLampaViewCore.tsx`, `tests/tvProxyAccelerator.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 13:52 — **Scurtătură globală „3× Back → Acasă direct” de oriunde din aplicație (Live TV + OSD, VOD, Klubnichka, Radio, Muzică, modal-uri, telecomandă LG/Samsung/telefon)** (`vodSeekHelpers.ts`, `SmartTvLampaViewCore.tsx`, `TvPlayerModal.tsx`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugat `evaluateTripleBackToHome()` (3 apăsări autentice de Back în fereastra de `1800ms`, cu filtru anti-bounce `110ms` ca dubla declanșare hardware `keydown(461)` + `popstate` de pe LG webOS să nu fie numărată de 2 ori și resetare după declanșare).
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx):
    - Listener în faza de captură (`window.addEventListener('keydown', ..., true)`) + integrare în `popstate`, astfel încât **3× Back rapid** să funcționeze inclusiv din interiorul OSD-ului OK TV / Grupuri / Arhivă / VOD / Klubnichka / modal-uri (fără a afecta ștergerea textului cu `Backspace` în câmpuri `<input>` și respectând 100% blocarea PIN `isPinLockRequired`).
    - `goDirectlyHomeRef` salvează progresul VOD curent, oprește Live TV, închide toate overlay-urile/drawer-ele/tastaturile/Klubnichka și duce direct pe ecranul **Acasă** (`top: 0`).
    - Redus debounce-ul anti-bounce de la `320ms` (`250ms` în [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx)) la `140ms` ca apăsările rapide consecutive să nu fie pierdute.
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): test unitar TDD pentru 3× Back rapid, filtrare bounce `keydown+popstate` și navigare normală lentă pas-cu-pas.
- **De ce:** Cerința utilizatorului: „când dau de 3 ori Back să meargă direct Acasă”.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/TvPlayerModal.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 13:45 — **OSD OK (15 canale) redimensionat la fereastră flotantă adevărată (`76vw / 1380px × 82vh / 860px`) peste video-ul TV live** (`TvPlayerModal.tsx`, `TvOsdChannelList.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx): redus `data-tv-osd-overlay-box` de la aproape full-screen (`96vw / 1860px × 94vh / 1030px`) la **fereastră flotantă echilibrată (`76vw / max 1380px × 82vh / max 860px`, ~57% din suprafața ecranului 1080p cu margini generoase pe toate cele 4 laturi)** și fundalul overlay-ului mai transparent (`rgba(0,0,0,0.22)`), astfel încât canalul live să rămână vizibil în jurul ferestrei.
  - [TvOsdChannelList.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvOsdChannelList.tsx): recalibrat proporțiile interioare (rânduri `44–49px` pe 1080p / `31–35px` pe 720p, panou EPG dreapta compact `30%`, `370–420px`) astfel încât toate cele 15 canale, bara de progres mare (`138×12px` / `104×10px`), `Urmează:` aliniat dreapta sub minute și panoul `ACUM / URMEAZĂ` să încapă fără scroll în fereastra flotantă.
- **De ce:** Raportul utilizatorului: varianta anterioară (`96vw × 94vh`) acoperea aproape tot ecranul ca o pagină în loc să fie o fereastră flotantă peste video.
- **Fișiere:** `src/components/tv/TvPlayerModal.tsx`, `src/components/tv/TvOsdChannelList.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-15 13:40 — **OSD OK (15 canale): „Urmează” aliniat spre dreapta fix sub minute + bară de progres mult mai mare și mai clară** (`TvOsdChannelList.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [TvOsdChannelList.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvOsdChannelList.tsx):
    - Mutat textul **`Urmează: <emisiune>`** din centrul rândului în coloana din dreapta, **aliniat spre dreapta (`alignItems: 'flex-end'`, `textAlign: 'right'`) exact sub `+Xm` și bara de progres** (pe ambele rezoluții TV `1920×1080` și `1280×720`), lăsând emisiunea curentă curată în stânga.
    - Mărit substanțial și clarificat contrastul barei de progres pe fiecare rând: **`148×14px`** pe `1080p` (de la `56×10px`, +164% lățime) și **`112×11px`** pe `720p` (de la `44×8px`), cu fundal închis contrastant, contur vizibil `1.5px` și umplere luminoasă cyan/alb (`#22d3ee` / `#ffffff`); mărită și bara de progres din panoul `ACUM` dreapta la **`15px` / `11px`**.
- **De ce:** Cerința utilizatorului: „ce urmează să fie aliniat spre dreapta sub minute și bara de progres, care și ea trebuie făcută mai mare — este mult prea mică și nu prea clară”.
- **Fișiere:** `src/components/tv/TvOsdChannelList.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-15 13:34 — **OSD OK (lista de 15 canale pe LG TV) extins pe aproape tot ecranul (`96vw × 94vh` / `1860×1030`), fonturi mari TV pe 1080p și 720p + panou dreapta EPG dedicat „ACUM” & „URMEAZĂ (în X min)”** (`TvPlayerModal.tsx`, `TvOsdChannelList.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx): extins containerul `data-tv-osd-overlay-box` de la `90vw / 1160px × 90vh / 940px` la **`96vw / 1860px × 94vh / 1030px`** astfel încât fereastra OSD OK cu 15 canale să umple curat ecranul LG Smart TV (atât pe `1920×1080`, cât și pe `1280×720`).
  - [TvOsdChannelList.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvOsdChannelList.tsx):
    - **Layout TV în 2 coloane (`>= 1024px` în `isOverlayMode`)**:
      - **Stânga (~63%) — Lista de 15 canale mari**: fonturi explicite în `px` (fără `clamp()` și fără dependență de flexbox `gap`, 100% compatibil LG webOS Chromium): pe `1080p` nume canal **`24px`**, număr **`23px`**, logo **`50×34px`**, emisiune curentă **`18px`**, indicator inline **`• Urm: <următoarea emisiune>` (`16px`, amber)** și `+Xm` **`19px`**; pe `720p` nume canal **`21px`**, emisiune **`18px`**, număr **`19px`**, toate cele 15 rânduri încadrându-se fără tăiere și fără scroll.
      - **Dreapta (~37%) — Panou EPG live mare (`data-tv-osd-epg-preview`)** pentru canalul evidențiat din telecomandă: logo mare (`70×48px`), nume canal (`30px` / `22px`), card **`ACUM`** (`29px` / `21px`, interval orar, **`încă X min`**, bară progres groasă, descriere), card **`URMEAZĂ`** evidențiat amber (`27px` / `20px`, interval orar, **`în X min`** la `24px` / `18px`, descriere) și lista **`Mai târziu`** (următoarele 2 emisiuni cu ore și `în X min`).
    - Pe ecrane înguste (`< 1024px`) afișează linia `Urmează: <titlu> (în X min)` direct pe rândul selectat; reparată și iconița `<X />` din butonul de închidere al header-ului OSD.
- **De ce:** Raportul utilizatorului: pe OSD la apăsarea OK (lista de 15 canale) fereastra rămăsese la fel de mică și nu se vedea emisiunea următoare.
- **Fișiere:** `src/components/tv/TvPlayerModal.tsx`, `src/components/tv/TvOsdChannelList.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-15 13:26 — **OSD Live TV pe LG cu fonturi mari de 10-foot TV (`36–42px`), afișare clară „Urmează: <emisiune>” + numărătoare „în X min” și fonturi mărite pe lista OK** (`TvPlayerModal.tsx`, `TvOsdChannelList.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx):
    - Mărit fonturile bannerului OSD de jos pentru vizionare de pe canapea pe LG TV `1920×1080` (compatibil și cu LG webOS Chromium 68, fără `clamp()`): număr canal `42px`, nume canal `38px`, emisiune curentă `36px`, ore `28px`, ora ceas `38px`, logo `50px`, bară progres `h-3`, rezoluție `22px`.
    - Pe rândul 1 afișat clar **`încă X min`** (sau `1h Xm`), iar pe rândul 2 afișat clar **`Urmează: <titlu>`** (`28px`) și numărătoarea reală până la start **`în X min`** (`25px`, amber — în loc de durata emisiunii următoare), plus afișarea rândului „Urmează” și pe mobil.
  - [TvOsdChannelList.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvOsdChannelList.tsx): mărit fonturile în lista OK de 15 canale (`19px` nume canal, `15px` EPG live, `16px` număr canal, `15px` minute rămase).
- **De ce:** Cerința utilizatorului: pe OSD pe TV să se vadă clar și următoarea emisiune cu în cât timp începe, cu font mai mare ușor de citit de pe TV.
- **Fișiere:** `src/components/tv/TvPlayerModal.tsx`, `src/components/tv/TvOsdChannelList.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-15 13:20 — **Accelerare masivă schimbare canale Live TV (~3–5s → ~0.6–1.2s, nivel Smart IPTV pe LG): eliminare apel `tv-epg-archive` la fiecare zap, streaming `.ts` zero-`HEAD` cu pre-warm instant în RAM pe QNAP și `hls.js progressive: true`** (`tv-proxy.mjs`, `TvPlayerModal.tsx`, `tvProxyAccelerator.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauze rădăcină măsurate live pe QNAP (`rossteleccom.net` segmente de 10s, `2.58 MB`):**
    1. `TvPlayerModal.tsx` chema `fetchChannelEpgArchive(currentTvChannel)` la **fiecare schimbare de canal**, bombardând CPU-ul Celeron al QNAP-ului și pool-ul de conexiuni HTTP al TV-ului chiar când tab-ul de Arhivă nu era deschis.
    2. `tv-proxy.mjs` trimitea un `HEAD` blocant (`+175 ms`) înainte de fiecare segment `.ts` nou (cache miss mereu pe live), ridicând TTFB la `369 ms`.
    3. `hls.js` rula fără `progressive: true` (aștepta 100% din cei `2.58 MB` înainte să trimită 1 byte la decodorul hardware!), aștepta `MEDIA_ATTACHED` înainte de `hls.loadSource()`, folosea `liveSyncDurationCount: 3` (30s în spate pe segmente de 10s) și suprapunea 2 overlay-uri de loading cu `backdrop-blur`.
  - [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs):
    - Cale rapidă zero-`HEAD` pentru segmente live `.ts`/`.m4s`/`.aac`: trimite direct `GET Range: bytes=0-196607` (192 KB inițial cu primul keyframe IDR + `totalBytes` din `Content-Range`), emite imediat cei 192 KB către `hls.js` și descarcă restul în paralel.
    - Pre-warm în RAM exclusiv pe QNAP (`!IS_SERVERLESS_RUNTIME`, max 4 intrări / `768 KB`, TTL 12s, `0` cost Netlify): imediat ce QNAP rescrie `.m3u8` live iEdem, pornește în fundal descărcarea primilor 192 KB ai `segs[len - 2]` (`pickLivePrewarmSegmentUrl`), astfel încât cererea `.ts` a TV-ului de peste 40 ms primește TTFB de câțiva milisecunde!
  - [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx):
    - `fetchChannelEpgArchive` rulează doar când tab-ul `archive` este deschis sau rulează o emisiune din arhivă.
    - `hls.js` optimizat pentru zap instant: `progressive: true`, `liveSyncDurationCount: 1.5`, `liveMaxLatencyDurationCount: 5`, `maxBufferLength: 20`, `hls.loadSource()` lansat în paralel cu `hls.attachMedia()`, `safeAutoPlay()` la `FRAG_PARSING_DATA`, `onCanPlay` → `playing`.
    - Bannerul OSD de jos apare instant la schimbarea canalului (ca în Smart IPTV) și eliminat overlay-ul duplicat `backdrop-blur` `Loader2`.
  - [tvProxyAccelerator.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/tvProxyAccelerator.test.ts): test unitar TDD pentru `pickLivePrewarmSegmentUrl`.
- **De ce:** Raportul utilizatorului: pe LG TV schimbarea canalelor live dura 3–5+ secunde față de ~1s în aplicația Smart IPTV cu același abonament iEdem.
- **Fișiere:** `netlify/functions/tv-proxy.mjs`, `src/components/tv/TvPlayerModal.tsx`, `tests/tvProxyAccelerator.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 13:09 — **LG Smart TV Live TV OSD mărit & ridicat mai sus + listă canale OK la 15 canale/pagină, schimbare pagină Stânga/Dreapta și reparare bug canal #1 ascuns sub bara de sus** (`TvPlayerModal.tsx`, `TvOsdChannelList.tsx`, `vodSeekHelpers.ts`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx):
    - Mărit bannerul OSD de jos pe LG TV / desktop (`padding: 26px 36px`, bară progres `h-2.5`, cifră canal `34px`, nume canal `30px`, titlu EPG curent `27px`, oră `28px`, logo `42px`, stea favorit `★`) și ridicat mai sus (`bottom: 56px`, `left/right: 36px`).
    - Extins containerul ferestrei de canale OK (`maxHeight: 940px`, `height: 90vh`, `maxWidth: 1160px`) ca să încapă toate cele 15 canale complet vizibile.
  - [TvOsdChannelList.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvOsdChannelList.tsx) + [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts):
    - Schimbat `pageSize` din `10` în `15` (`TV_OSD_PAGE_SIZE = 15`) cu paginare reală `15 canale/pagină` în modul overlay OK (`1–15`, `16–30`, etc.) auto-scalată pe toată înălțimea ecranului (2 linii pe 1080p, 1 linie compactă pe 720p).
    - Săgețile Stânga/Dreapta (inclusiv `keyCode 37/39` și `Left/Right` pentru telecomanda LG webOS) schimbă pagina curat cu `computeTvOsdPageJump` aterizând pe primul canal al paginii noi.
    - **Cauză rădăcină reparată pentru canalul #1 ascuns sub OSD-ul de sus la retur pe pagina 1:** `listContainerRef` nu avea `position: 'relative'` (în timp ce `osdRootRef` avea), deci `btn.offsetTop` pentru canalul #1 includea înălțimea header-ului (`~67px`), făcând `scrollTop = btnTop - 6` să ascundă prima înregistrare exact sub bara de sus! Adăugat `position: 'relative'` pe toate listele scrollabile + `scrollTop = 0` garantat la pagina 1 / modul overlay.
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): test unitar TDD pentru paginarea de 15 canale și săritura Stânga/Dreapta.
- **De ce:** Cerința utilizatorului pentru TV Online pe LG Smart TV: OSD mai mare și mai sus, 15 canale pe pagină în lista OK cu navigare Stânga/Dreapta între pagini și fix pentru prima intrare de canal ascunsă sub bara OSD de sus.
- **Fișiere:** `src/components/tv/TvPlayerModal.tsx`, `src/components/tv/TvOsdChannelList.tsx`, `src/utils/vodSeekHelpers.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 11:03 — **Eliminat definitiv ecranul promo „CINERAMA.UZ/TV (30 kun - 900 UZS)” apărut după 1–2 ore de Live TV + reconectare curată pe fluxul plătit iEdem** (`TvPlayerModal.tsx`, `tvApi.ts`, `tv-proxy.mjs`, `public/msx/tv.json`, `tvProxyAccelerator.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauză rădăcină dovedită live (`curl -I https://stream3.cinerama.uz/1214/mono.m3u8` → `HTTP 302 → https://stream8.cinerama.uz/blocked/index.m3u8`):** după 1–2 ore de Live TV pe `Первый канал HD orig` (flux plătit iEdem `rossteleccom.net`), la o scurtă rotație de sesiune IPTV (`frozenCycles >= 6`), `TvPlayerModal.tsx` abandona imediat stream-ul plătit iEdem și sărea pe backup-ul gratuit `cinerama.uz`, care servește o buclă video infinită de reclamă „CINERAMA.UZ/TV” (din care `hls.js` nu mai ieșea niciodată fără restart).
  - [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx): eliminate toate URL-urile `cinerama.uz`; canalele plătite iEdem (`rossteleccom.net`) nu mai primesc backup-uri terțe gratuite din `KNOWN_CHANNEL_BACKUPS`; adăugată resetare automată a contoarelor după ~35s de redare sănătoasă + până la 2 reconectări curate (`loadSource` + `startLoad`) pe fluxul plătit curent înainte de orice failover.
  - [tvApi.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/tvApi.ts) + [public/msx/tv.json](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/msx/tv.json): adăugat `cinerama.uz` și `/blocked/index.m3u8` în `DEAD_OR_PLACEHOLDER_PATTERNS` și eliminate toate cele 9 intrări `cinerama.uz` din listele curate.
  - [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs): protecție `isBlockedUpstreamSlateUrl` → respinge cu `HTTP 410 Gone` orice redirect upstream care aterizează pe `cinerama.uz/blocked/` / `/blocked/index.m3u8` / `nosignal*.antenaplay.ro`, plus test unitar TDD în [tvProxyAccelerator.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/tvProxyAccelerator.test.ts).
- **De ce:** Raportul utilizatorului cu poză de pe LG TV: după 1–2 ore de Live TV apărea banner-ul „CINERAMA — 30 kun - 900 UZS — CINERAMA.UZ/TV” și nu dispărea decât cu restart.
- **Fișiere:** `src/components/tv/TvPlayerModal.tsx`, `src/services/tvApi.ts`, `netlify/functions/tv-proxy.mjs`, `public/msx/tv.json`, `tests/tvProxyAccelerator.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 10:50 — **Protecție multi-user consum Netlify (Varianta B: 0 MB video/EPG pe Netlify prin tunelul QNAP cu fallback automat + anti-hotlink `tv-proxy` + `-99%` răspuns `POST /api/tv-progress`)** (`deviceContinuityService.ts`, `vodStreamClient.ts`, `SmartTvLampaViewCore.tsx`, `smartTvLampaHelpers.ts`, `FilmioRemoteView.tsx`, `MediatecaView.tsx`, `epgService.ts`, `tvApi.ts`, `klubnichkaService.ts`, `iedemVodService.ts`, `tv-proxy.mjs`, `tv-sync.mjs`, `tvProxyAccelerator.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts): adăugate `buildPreferredHomeProxyUrl` și `fetchWithPreferredHomeProxy` (încearcă mai întâi tunelul QNAP când bridge-ul e online → `0 MB` Netlify, cu fallback automat o singură dată pe ruta relativă Netlify dacă QNAP e offline — fără bucle).
  - [vodStreamClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodStreamClient.ts): reparat bug-ul prin care `bridgeOrigin` devenea gol după răspunsul `501` al QNAP pe `/api/vod-stream` — acum `rewriteVodStreamUrlsForBridge` rescrie toate URL-urile video `/api/tv-proxy` din `hlsUrl`/`proxyHlsUrl`/`backupHlsUrls`/`vkQualities` spre tunelul QNAP, păstrând URL-ul relativ în `fallbackHlsUrl` ca rezervă Netlify.
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [epgService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/epgService.ts), [tvApi.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/tvApi.ts), [klubnichkaService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/klubnichkaService.ts), [iedemVodService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/iedemVodService.ts), [MediatecaView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/MediatecaView.tsx): rutate automat fluxurile iEdem VIP, EPG/Archive, M3U, Klubnichka și catalog iEdem prin tunelul QNAP când e activ (cu fallback automat Netlify). În `epgService.ts` adăugat și cooldown 60s pe răspunsuri `!res.ok`.
  - [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs): adăugat `isAllowedProxyCaller` (anti-hotlink `403` pe `Origin`/`Referer` străine, `Sec-Fetch-Site: cross-site` neautorizat și boți scraper pe host-urile publice Netlify, păstrând 100% compatibilitate cu `Referrer-Policy: no-referrer` pe `filmio.my`, QNAP LAN/Tunnel, LG webOS și Apple AVPlayer).
  - [tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs) + [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts) + [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) + [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): suport `?ack=1` pe `POST /api/tv-progress` (`{"ok":true}` 11 bytes în loc de 21 KB JSON la fiecare salvare, 100% retro-compatibil fără `ack=1`) și interval cloud playback mărit de la `25–30s` la `75s` (păstrând salvarea instantă la start/pauză/stop/schimbare episod/închidere).
  - [tvProxyAccelerator.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/tvProxyAccelerator.test.ts): 3 suite noi TDD (anti-hotlink, slim `ack=1` + persistență, rescriere VOD bridge + fallback).
- **De ce:** Auditul Netlify Observability (11–15 dec) a arătat că `tv-proxy` (`55 MB` în 90 cereri) și `tv-progress` (`40.5 MB` în 2.268 apeluri) sunt singurele rute care ar scala costisitor la distribuirea `filmio.my` către mai mulți utilizatori; Varianta B mută traficul greu pe tunelul QNAP (`0 MB` Netlify) păstrând rezerva Netlify intactă.
- **Fișiere:** `src/services/deviceContinuityService.ts`, `src/services/vodStreamClient.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/views/FilmioRemoteView.tsx`, `src/views/MediatecaView.tsx`, `src/services/epgService.ts`, `src/services/tvApi.ts`, `src/services/klubnichkaService.ts`, `src/services/iedemVodService.ts`, `netlify/functions/tv-proxy.mjs`, `netlify/functions/tv-sync.mjs`, `tests/tvProxyAccelerator.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-15 10:25 — **Eliminat definitiv timeout-ul de 45s pe EPG RU (`epg.one/ru.xml.gz`, 221 MB) pe QNAP: parser XMLTV O(N) fără regex/`Date.parse`, cache persistent pe SSD, pre-warm automat la pornirea QNAP și blocare caching răspuns gol în client** (`_epgUtils.mjs`, `stream-server.ts`, `epgService.ts`, `epgFeeds.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [_epgUtils.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/_epgUtils.mjs) + [tv-epg.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-epg.mjs):
    - Eliminată scanarea `O(N²)` `buffer.indexOf('<channel ', cursor)` repetată pe fiecare din ~800.000 de `<programme>` (25.6 GB de scanări inutile care făceau QNAP Celeron J3455 să depășească timeout-ul de 45s cu `DOMException [AbortError]`).
    - Înlocuit `Date.parse()` + regex cu `parseXmltvTimestampFast` pe aritmetică întreagă `charCodeAt` + pre-filtru pe zi `YYYYMMDD` (elimină ~80% din programele din alte zile în nanosecunde; parsare 221.5 MB XML în `796ms` CPU, curățând canalele goale și reducând payload-ul live RU cu **-65%**: de la `1.96 MB` → `~670 KB` raw / `~170 KB` gzip, păstrând 4 programe live și descrierea doar pe Now/Next max 120 caractere).
    - Adăugat cache atomic pe disc local (`os.tmpdir()/filmio-epg-v1-*.json`, 4h SWR), protecție `.on('error')` pe stream-ul gunzip, helper `warmLiveEpgFeedsForCountries` și `Netlify-CDN-Cache-Control: public, s-maxage=1200, stale-while-revalidate=2400` pe `/api/tv-epg`.
  - [stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts): pre-încărcare automată în fundal `RU` + `RO` exclusiv pe QNAP NAS (0 invocări Netlify!) la 2s după pornire și reîmprospătare la 25 min, astfel încât `/api/tv-epg` răspunde în `<5 ms` chiar imediat după restart QNAP.
  - [epgService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/epgService.ts): cache `sessionStorage` 20 min (zero cereri la refresh / navigare), TTL memorie 20 min și cooldown anti-loop 60s pe eșecuri (nu mai blochează 10 min la gol și nici nu lovește Netlify repetat).
  - [epgFeeds.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/epgFeeds.test.ts): adăugat test unitar TDD pentru `parseXmltvTimestampFast` și curățarea canalelor fără programe.
- **De ce:** Raportul utilizatorului după deschiderea `/remote`: EPG nu apărea deoarece la restartul QNAP din seara precedentă cache-ul EPG pornise gol, iar parserul vechi O(N²) pe 221 MB XML depășea 45s pe procesorul Celeron J3455 al QNAP-ului.
- **Fișiere:** `netlify/functions/_epgUtils.mjs`, `server/stream-server.ts`, `src/services/epgService.ts`, `tests/epgFeeds.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-14 21:38 — **Reparat încărcarea lentă și înghețarea la fiecare 10 secunde pe QNAP / LG Smart TV (VA-API VDENC `low_power=1 -bf 0` de la `0.84x` → `1.5x–3.0x` realtime, selecție default 1080p H.264 zero-CPU pe Smart TV și failover automat la rebuffer-storm pe torrente lente)** (`transcodePlanner.ts`, `filelistServer.ts`, `fastTorrentEngine.cjs`, `vodSourceResolver.ts`, `vodSeekHelpers.ts`, `VodNativeHlsPlayer.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [transcodePlanner.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/transcodePlanner.ts) + [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts):
    - **Cauză #1 măsurată live pe QNAP Celeron J3455 (`TS-253Be`):** `h264_vaapi` fără `-low_power 1 -bf 0` rula la doar `0.844x` (`22 fps`, primul cadru în `1.52s`) pe surse 4K H.265 — matematic imposibil să țină pasul cu redarea 24fps, cauzând blocaj garantat la fiecare ~10 secunde chiar și pe torrente 100% în cache! Adăugată sondă la pornire `LINUX_VAAPI_LOW_POWER` (Intel VDENC) și flag-urile `-low_power 1 -bf 0` pe fMP4 și Safari HLS (măsurat live pe același stream: primul cadru `0.32s`, viteză `1.48x–1.74x` chiar și sub încărcare concurentă GPU).
    - **Cauză #2 (contradicție `/resolve` vs `/stream` pe Smart TV):** `/api/filelist/stream` scala automat pe Smart TV la `1080p` (`capTo1080p = true`), dar `/api/filelist/resolve` nu ținea cont de `isSmartTvUserAgent` și alegea implicit torrente 4K H.265 masive de 51.84 GB (20 seederi) în locul versiunii 1080p H.264 de 12.88 GB (49 seederi) care merge instant cu `-c:v copy` (0% GPU, `236 fps`, `0.04s` primul cadru). Adăugat `shouldPreferFast1080DefaultTorrent` în [vodSourceResolver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodSourceResolver.ts) și legat în `/api/filelist/resolve` (păstrând toate torrente 4K în selectorul manual și pe desktop).
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts) + [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx):
    - **Cauză #3 (torrente lente gen `Fisher S03E01` cu `0.2 MB/s`, 5 peers, blocat de 10× la rând):** adăugat detectorul pur `evaluateMidPlaybackRebufferStorm` pe `onWaiting` și watchdog — la 3 blocaje reale în 75s (ignorând pauze, seek-uri și ultimele 35s), comută automat pe un torrent mai rapid (`1080p H.264`) sau Direct HLS la secunda exactă curentă.
  - [fastTorrentEngine.cjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/fastTorrentEngine.cjs): corectată inversarea `maxRequestsForWire` (peer-ii lenți <128 KB/s primeau 24 blocuri față de 14 pentru peer-ii mai rapizi).
  - [transcodePlanner.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/transcodePlanner.test.ts), [vodSourceResolver.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSourceResolver.test.ts), [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): 3 suite noi de teste TDD (`177/177` PASS).
- **De ce:** Raportul utilizatorului + diagnosticul live QNAP: filmele/serialele se încărcau greu și se opreau la fiecare ~10 secunde (confirmat live: `id=985653` transcodat 4K→1080p la `0.844x` și `id=-121978549` blocat de 10× la `0.2 MB/s` fără failover).
- **Fișiere:** `src/server/transcodePlanner.ts`, `src/server/filelistServer.ts`, `src/server/fastTorrentEngine.cjs`, `src/services/vodSourceResolver.ts`, `src/utils/vodSeekHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `tests/transcodePlanner.test.ts`, `tests/vodSourceResolver.test.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-14 16:38 — **Carduri și metadata 100% în limba originală (rusă) pentru tot conținutul rusesc (TV shows, seriale, filme) pe TV și `/remote`** (`vodSeekHelpers.ts`, `smartTvLampaHelpers.ts`, `SmartTvLampaViewCore.tsx`, `RemoteVodDetailModal.tsx`, `FilmioRemoteView.tsx`, `RemoteCatalogBrowser.tsx`, `SmartTvCatalogSections.tsx`, `HomeHeroBillboard.tsx`, `StreamingPlatformView.tsx`, `actorService.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugate 3 funcții pure testate unitar (`resolveOriginalCardPosterPreference`, `pickKinopoiskCardFields`, `mergeRussianSeriesEpisodes`) care garantează că conținutul rusesc afișează mereu posterul original rusesc Kinopoisk (nu `images.metahub.space` în engleză gen `STREET CREED` / `THE TERRITORY` și nu posterul greșit `/posters/zvyozdy.jpg` pe `Звёзды в Африке`), titlul/genurile/descrierea în rusă indiferent de `uiLang`, iar titlurile și sinopsisurile episoadelor în rusă au prioritate peste textul englezesc din Cinemeta — păstrând neschimbate cardurile filmelor/serialelor străine.
  - [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts):
    - `resolveSafeVodPosterUrl` preferă automat posterul original rusesc Kinopoisk (`kp/<kpId>.jpg`) pentru orice titlu rusesc (înlocuind automat `images.metahub.space` salvat în istoric/progres), cu fallback sigur în `handleVodPosterImgError`.
    - Adăugate `resolveRussianCardDisplayTitle` (repară sincron titluri romanizate precum `Sokrovishcha imperatora` → `Сокровища императора`) și `fetchRussianOriginalMetadata` (Kinopoisk detail + `/seasons` + TMDB `language=ru-RU` cu cache în memorie pentru descrieri, postere, backdrop-uri și titluri/sinopsisuri/imagini de episoade în rusă).
  - [RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx), [RemoteFullPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteFullPlayerModal.tsx), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx), [RemoteCatalogBrowser.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteCatalogBrowser.tsx):
    - Înlăturată restricția `if (!imdbId && item.kpId)` care sărea complet peste Kinopoisk pe `/remote` pentru toate serialele rusești cu IMDb ID (`Слово пацана`, `Полярный`, `Кстати`, `Сокровища императора`); modalul de detalii, playerul mare (`RemoteFullPlayerModal`) și cardul Now Playing afișează acum titlul, posterul original Kinopoisk, backdrop-ul, genurile, descrierea și episoadele în rusă (Kinopoisk + TMDB `ru-RU`), cu badge `KP` și healing automat pe Continue Watching / Recente / Favorite / Căutare.
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx), [HomeHeroBillboard.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/HomeHeroBillboard.tsx), [StreamingPlatformView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/StreamingPlatformView.tsx), [actorService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/actorService.ts): eliminată suprascrierea cu engleză (`uiLang !== 'ru' ? metahub/nameOriginal`) pe preview focus, catalog RU, căutare, 4K UHD, detalii VOD, filmografie/similare și self-heal progres.
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): adăugate 3 suite noi de teste unitare TDD.
- **De ce:** Cerința utilizatorului: conținutul rusesc (TV shows, seriale, filme) să afișeze cardurile (poster + metadata: titlu, descriere, episoade) în limba originală (rusă), nu cu postere/descrieri în engleză (`STREET CREED`, `THE TERRITORY`, descrieri Cinemeta în engleză).
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/remote/RemoteVodDetailModal.tsx`, `src/views/FilmioRemoteView.tsx`, `src/components/remote/RemoteCatalogBrowser.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/components/tv/HomeHeroBillboard.tsx`, `src/components/tv/StreamingPlatformView.tsx`, `src/services/actorService.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-14 09:52 — **Reparat EPG Live TV RU (`Первый канал`, `Россия 1`, `РЕН ТВ`, `НТВ`, `Пятница!`) + progress bar și „Urmează” pe `/remote` & TV (feed primar `epg.one/ru.xml.gz` + parser XMLTV streaming cu memorie redusă + fuziune inteligentă `keyMap`)** (`_epgUtils.mjs`, `tv-epg.mjs`, `tv-epg-archive.mjs`, `epgService.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [_epgUtils.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/_epgUtils.mjs):
    - Adăugat `https://epg.one/ru.xml.gz` ca sursă primară pentru canalele RU/CSI (cu `https://iptvx.one/epg/epg_lite.xml.gz` backup automat), eliminând golul de luni dimineață când `iptvx.one` expiră la `09:00 MSK` și lasă toate canalele rusești cu `0` programe.
    - Înlocuit `gunzipSync().toString()` (care aloca un string gigant de 145MB+) cu parser streaming `parseXmltvStreamChunks` (`zlib.createGunzip` + `includeArchive: false` pe live EPG) și deduplicare `inflightFeedFetches`.
    - Rezoluție inteligentă a `keyMap`: alege mereu canalul candidat care are programe live (`programmes.length > 0`) în locul canalelor goale/timeshift (ex. `Пятница! id=1003` vs `Пятница +2 id=3016`), plus funcția pură `mergeEpgFeedResults`.
  - [tv-epg.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-epg.mjs), [tv-epg-archive.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-epg-archive.mjs) și [epgService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/epgService.ts): fuziunea multi-feed nu mai blochează `keyMap` pe un canal gol (`0` programe) când un alt feed are programe live active și nu mai suprascrie canalele populate cu intrări goale.
  - [epgFeeds.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/epgFeeds.test.ts): adăugate 3 teste TDD pentru feed-urile RU, `mergeEpgFeedResults` și parserul streaming chunk-by-chunk.
- **De ce:** Raportul + screenshot-ul utilizatorului de luni dimineață (09:46): pe `/remote` nu mai apăreau EPG-ul curent, „Urmează”, progress bar-ul și nici EPG-ul pe lista `Canale favorite`, deoarece `iptvx.one/epg/epg_lite.xml.gz` avea ultimele programe până la `09:00 MSK`.
- **Fișiere:** `netlify/functions/_epgUtils.mjs`, `netlify/functions/tv-epg.mjs`, `netlify/functions/tv-epg-archive.mjs`, `src/services/epgService.ts`, `tests/epgFeeds.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 22:38 — **Reparat „Următorul Episod” / Skip la sfârșitul episodului pe torrente FileList/Kinozal + întărit Skip Intro (3 API-uri prin proxy LG TV, capitole MKV, subtitrări RU/RO și învățare inteligentă per serial)** (`VodNativeHlsPlayer.tsx`, `SmartTvLampaViewCore.tsx`, `filelistServer.ts`, `vodSeekHelpers.ts`, `smartTvLampaHelpers.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugate funcțiile pure `resolveVodOutroStartSec`, `parseMkvChaptersForSkip`, `recordLearnedSeriesSkipIntro` și `resolveLearnedSeriesSkipIntro`.
  - [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx):
    - **Reparat „Următorul Episod” (Skip la sfârșit de episod) pe toate serialele torrent (FileList / Kinozal — ex. `Слово пацана`, `Полярный`, `Dexter`):** eliminată condiția greșită `!isFileListStream` care bloca `durationHintSec` când `<video>.duration` era `Infinity`, nu se mai șterge `videoDurationSec` pe reload în același episod, pragul de tick-uri redus de la `6` la `3` (răspunde prompt și după seek aproape de generic), iar `onCreditsReached` se declanșează acum și pe seriale (inclusiv la click pe „Următorul Episod”).
    - **Întărit Skip Intro & Recapitulare:** adăugată rutare `/api/tv-proxy` cu fallback direct pentru **TheIntroDB v2** (repară eșecurile TLS/CORS pe LG webOS TV), adăugată a 3-a sursă de consens **IntroHater** (`introhater.com/api/segments/...`), suport pentru **capitole MKV** (`Intro`/`Opening`/`Заставка`/`Recap`/`Credits`/`Титры`), extins detectorul pe subtitrări cu markeri **RU/RO** (`заставка`, `главная тема`, `♪`, `[музыка]`, `[титры]`, `genericul`) și adăugat **Learned Skip Intro** per serial (`aether_series_learned_skip_v1` — dacă sari manual intro-ul 20–130s în primele 8 minute pe un serial neindexat în IntroDB precum `Слово пацана` / `Полярный`, butonul „Sari peste Intro” apare automat la episoadele următoare).
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): inclus `activeVodItem.imdbId` în prop-ul `imdbId` trimis către ambele instanțe `VodNativeHlsPlayer` + pasare `mkvChapters={resolvedFileListStream.chapters}`.
  - [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) + [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts): parsare capitole MKV direct din stderr-ul `ffmpeg` din `probeTorrentVideoFile` (0 procese extra) și expunere opțională `chapters` pe `/api/filelist/resolve`.
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): adăugate 3 suite noi de teste TDD pentru `resolveVodOutroStartSec`, `parseMkvChaptersForSkip` și `recordLearnedSeriesSkipIntro`/`resolveLearnedSeriesSkipIntro`.
- **De ce:** Raportul utilizatorului: pe serialele rulate prin torrent (ex. `Слово пацана`, `Полярный`) nu apărea „Următorul Episod” la sfârșitul episodului (blocat de `!isFileListStream`), iar Skip Intro nu apărea pe serialele rusești neindexate în IntroDB și putea eșua pe LG TV pe TheIntroDB v2 fără proxy.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/server/filelistServer.ts`, `src/views/smartTvLampaHelpers.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 22:22 — **Persistență reală „Fără subtitrare” per serial/film (nu mai reapar subtitrările la fiecare Play / episod nou)** (`SmartTvLampaViewCore.tsx`, `VodNativeHlsPlayer.tsx`, `SmartTvDrawersAndModals.tsx`, `smartTvLampaHelpers.ts`, `vodSeekHelpers.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts) + [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts): adăugată rezoluția și persistența preferinței de subtitrare per titlu (`collectVodTitleSubtitleKeys`, `resolveVodTitleSubtitlePref`, `VOD_TITLE_SUB_PREF_STORAGE_KEY`, `subLang: SubtitleLangId | 'off'` în `VodWatchProgressEntry`) pe toate alias-urile titlului (`id`, `imdbId`, `kp_<id>`) + sincronizare cross-device prin `watchProgressMap`.
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx):
    - Oprirea subtitrărilor (din player TV, buton Verde, selector rapid, Setări sau `/remote`) salvează acum `'off'` per serial/film în `localStorage` și în `watchProgressMap.subLang` (cu sync imediat) și oprește instant subtitrările fără a reîncărca video-ul (`fileListPlayerHlsUrl` memoizat).
    - Eliminată resetarea `userDisabledSubRef.current = false` la schimbare de episod / rezolvare torrent; toate cele 4 apeluri `autoResolveAndFetchBestRoRuSubtitle`, bucla `/api/filelist/live-sub` și `VodNativeHlsPlayer` (`preferredSubLang={effectiveTitleSubLang}`) respectă acum strict `'off'` per titlu.
    - `updateWatchProgress` nu mai suprascrie `subLang: 'off'` cu `preferredSubLang` (`'ro'`) la fiecare 4 secunde.
  - [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) + [SmartTvDrawersAndModals.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvDrawersAndModals.tsx): `onApplyAutoSubtitle` distinge acum între auto-load (`isManual: false`, blocat când titlul are `'off'`) și alegere explicită a utilizatorului (`isManual: true`, care reactivează și salvează noua limbă aleasă).
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): adăugate teste unitare pentru persistența `'off'` pe episoade, alias-uri `kp_`/`tt`, cross-device sync și reactivare explicită.
- **De ce:** Raportul utilizatorului: după ce dezactiva subtitrările la `Слово пацана`, la fiecare Play sau episod nou subtitrările reapăreau automat.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 22:08 — **Reparată contaminarea episoadelor/sezoanelor între seriale (`Слово пацана` afișa cele 120 episoade `КСТАТИ #1..#120`)** (`SmartTvLampaViewCore.tsx`, `vod-stream.mjs`, `continuitySync.mjs`, `RemoteVodDetailModal.tsx`, `vodSeekHelpers.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx):
    - `handleOpenVod` golește acum imediat `detailedMeta` și `cachedSeriesSeasonsRef` când schimbi serialul (eliminând complet scurgerea `nameOriginal: 'By the Way'` de la `Кстати` pe `Слово пацана` / `Полярный` / `Звёзды`).
    - `updateWatchProgress` nu mai potrivește `detailedMeta` din alt serial prin `activeVodItem?.id === item.id` sau `undefined === undefined`, nu mai împrumută `seasonsMap` al altui titlu și curăță automat `nameOriginal: 'By the Way'` de pe titlurile non-`Кстати`.
    - `resolveDirectVodStreamClient` trimite acum pentru seriale rusești titlul rusesc (`resolveVodDirectQueryTitle`), nu `nameOriginal` otrăvit (`By the Way`).
    - `seasonsMap` tratează acum `resolvedDirectStream.seasons` și `detailedMeta.videos` ca autoritative și pentru seriale rusești (fără sezoane fantomă S2–S4 injectate din progres contaminat).
  - [vod-stream.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-stream.mjs) + [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugată gardă strictă ID vs titlu (`shouldMatchCuratedVkShow` / `matchCuratedShow`) astfel încât un titlu cu `imdb=tt28429213` / `kp=5304403` (`Слово пацана`) să nu poată potrivi niciodată show-ul VK `Кстати` (`tt27998787` / `5318639`) pe regex de titlu.
  - [continuitySync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/shared/continuitySync.mjs): `areVodItemsSame()` nu mai fuzionează două seriale diferite cu nume primare distincte doar pe baza unui `nameOriginal` identic; `compactProgressItem()` curăță automat `nameOriginal: 'By the Way'` de pe titluri non-`Кстати`.
  - [RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx): respinge automat lista de episoade de la TV dacă aceasta conține episoade `КСТАТИ #` pe alt serial sau o listă otrăvită de >4× episoade față de Cinemeta, afișând curat cele 8 episoade reale ale `Слово пацана`.
  - [continuitySync.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/continuitySync.test.ts) + [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): adăugate teste TDD pentru izolarea `Слово пацана` vs `Кстати`.
- **De ce:** Raportul + screenshot-ul utilizatorului: în cardul `Слово пацана` (`tt28429213`) apăreau 120 de episoade `КСТАТИ #1..#120` din cauza contaminării `nameOriginal: "By the Way"`.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `netlify/functions/vod-stream.mjs`, `src/shared/continuitySync.mjs`, `src/components/remote/RemoteVodDetailModal.tsx`, `src/utils/vodSeekHelpers.ts`, `tests/continuitySync.test.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 20:51 — **Card Now Playing pe telefon/fereastră restrânsă mutat din header-ul sticky în `<main>` (scroll natural în sus, fără carduri care trec pe sub el) + butoane Play / ±15s centrate jos** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): mutat cardul `data-remote-narrow-now-playing="true"` din `<header className="sticky top-0">` la începutul `<main>` (peste `Continuă` / `Caută` / `Live & Muzică`). Astfel `<header>` rămâne doar bara subțire (~76px), iar cardul Now Playing urcă natural din ecran când dai scroll prin carduri, eliberând 100% din ecran pentru navigare.
  - Mutate butoanele de transport (`↺15 / ⏮ · ⏸/▶ · ↻15 / ⏭`) din dreapta posterului pe un rând dedicat, centrat jos (`data-remote-narrow-transport="true"`), oferind 100% din lățime titlului și episodului/EPG-ului.
- **De ce:** Cererea explicită a utilizatorului — pe telefon cardurile rulau pe sub un player blocat în header, iar butoanele Play / ±15s erau înghesuite în dreapta în loc să fie centrate jos.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 20:18 — **Izolare strictă `Звёзды` vs `Звёзды в Африке` (poster + identificare) & reparare explozie header 605px pe telefon `/remote` (`w-13`/`h-18` inexistente în Tailwind v3)** (`vodSeekHelpers.ts`, `smartTvLampaHelpers.ts`, `SmartTvLampaViewCore.tsx`, `FilmioRemoteView.tsx`, `RemoteVodDetailModal.tsx`, `RemoteFullPlayerModal.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugată funcția pură `isExactZvyozdyShowItem()` care potrivește strict doar show-ul „Звёзды” (`tt31712367` / `kp_5508530`) și respinge categoric alte titluri precum „Звёзды в Африке” (`tt16294922`), „Новые звёзды в Африке”, „Звёзды в джунглях” și „Звёздные войны”.
  - [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts) + [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): înlocuit regex-ul prea larg `/zvyozdy|зв[её]зд/i` (care punea posterul `/posters/zvyozdy.jpg` peste „Звёзды в Африке” în modal și pe ecranul de încărcare TV) cu `isExactZvyozdyShowItem()`.
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) + [RemoteFullPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteFullPlayerModal.tsx): reparate clasele inexistente în Tailwind v3 (`w-13 h-13` pe cover-ul sticky din modul telefon care exploda posterul la 250×380px și mărea header-ul la `605px` / 70% din ecranul iPhone, `w-12 h-18` în rezultate căutare și `w-13 h-13` pe transport) înlocuindu-le cu `w-11 h-11` (`44×44px` fix), `w-12 h-[72px]` și `w-[52px] h-[52px]`. Toate cardurile din `/remote` (`Recente`, `Emisiuni`, `Seriale`, `Caută`, `Now Playing`) folosesc acum `resolveSafeVodPosterUrl(item)` + fallback `onError` (0 iconițe de imagine ruptă pe `Звёзды` și poster propriu pe `Звёзды в Африке`).
  - [RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx): curățate câmpurile de progres (`season`, `episode`, `currentTime`, `isNextUp`, `episodeProgressMap`) din payload-ul `item` la trimiterea `open_vod`.
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): adăugat test unitar TDD pentru `isExactZvyozdyShowItem()`.
- **De ce:** Raportul utilizatorului: pe telefon `/remote` arăta groaznic (header sticky de 605px din cauza `w-13 h-13` inexistent în Tailwind v3), iar `Звёзды` avea iconiță ruptă în timp ce `Звёзды в Африке` afișa posterul `Звёзды` în modal și pe TV.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/FilmioRemoteView.tsx`, `src/components/remote/RemoteVodDetailModal.tsx`, `src/components/remote/RemoteFullPlayerModal.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 18:10 — **Seriale la ≥95%/generic avansează automat la episodul următor în Continuă vizionarea (`S4:E7 99% → S4:E8`, `S1:E8 97% → S1:E9`) + protecție anti-corupere timestamp între episoade** (`vodSeekHelpers.ts`, `continuitySync.mjs`, `smartTvLampaHelpers.ts`, `SmartTvLampaViewCore.tsx`, `FilmioRemoteView.tsx`, `RemoteVodDetailModal.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugate `EPISODE_WATCHED_PROGRESS_THRESHOLD = 0.95`, `isSeriesEpisodeFinished()` și `resolveSeriesContinueTarget()` — orice episod terminat (≥ 95% sau generic final / marcat văzut) avansează automat la următorul episod nevăzut din sezonul curent sau la episodul 1 din sezonul următor (`S4:E17 → S5:E1`), sărind episoadele deja văzute și păstrând progresul parțial; dacă e ultimul episod din ultimul sezon, marchează `allCompleted: true` și iese din Continuă vizionarea.
  - [continuitySync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/shared/continuitySync.mjs): reparat bug-ul din `mergeTwoProgressEntries()` unde la schimbarea episodului în fereastra de 1500ms copia `currentTime` de pe episodul vechi (`1406s` de pe `S4:E7`) pe episodul nou (`S4:E8`); curățate câmpurile stale (`season`, `episode`, `currentTime`, `duration`, `episodeProgressMap`) din `compactProgressItem()`.
  - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) + [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts): integrat `resolveSeriesContinueTarget()` pe cardurile „Continuă vizionarea” (afișează `S4:E8 · Urm.` cu bară goală în loc de `S4:E7 · 99%`), în `handleOpenVod`, `handleCardPlayKey`, quick-play, `onCreditsReached` (acum activ și pe seriale!) și la închiderea playerului (`updateWatchProgress` / `markPlayingState`).
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) + [RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx): integrat `resolveSeriesContinueTarget()` în `Recente`, `Seriale`, `Cinema 18+`, butonul Play (`launchCatalogItem`) și modalul de detalii (`Redă S4:E8 pe TV`).
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts) + [continuitySync.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/continuitySync.test.ts): adăugate teste unitare TDD pentru toate scenariile (Polyarny S4:E7→S4:E8, Dexter S1:E8→S1:E9, final de sezon S4:E17→S5:E1, final de serial, pauză la 86% și protecție merge cross-episod).
- **De ce:** Raportul utilizatorului — un serial cu episodul la 99% (`Полярный S4:E7`) rămânea blocat pe episodul terminat în „Continuă vizionarea” în loc să treacă automat la episodul următor.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/shared/continuitySync.mjs`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/FilmioRemoteView.tsx`, `src/components/remote/RemoteVodDetailModal.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `tests/continuitySync.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 12:54 — **Card Now Playing unificat (identic cu Telecomandă) pe `Continuă` / tab-uri restrânse + `Recente` pe 2 coloane** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): cardul persistent Now Playing din modul restrâns (`data-remote-narrow-now-playing="true"`) are acum aceeași structură ca în Telecomandă — rândul de sus cu badge (`TV Live` / `Redă acum` / `Radio` / `Muzică`) + iconițele PiP & AirPlay alăturate, titlu + EPG + `Urmează`, transport complet (`⏮ · ⏸/▶ · ⏭`), bară de progres cu ore live (`ora start · -X min · ora final`) și rândul complet de control (`← · 🏠 · Vol- · Mut · Vol+`).
  - `Recente` se afișează acum pe **2 coloane** (`grid-cols-2 gap-2`) cu carduri responsive compacte și în modul fereastră restrânsă (în `Continuă` și sub bara de volum), reducând la jumătate înălțimea verticală.
- **De ce:** Cererile utilizatorului pentru consistență vizuală între Telecomandă și tab-ul `Continuă` + afișare compactă pe 2 coloane a listei `Recente` în modul restrâns.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 12:34 — **Eliminat tab-ul duplicat `Surse Audio (4)` din `Live & Muzică` + afișat direct catalogul complet `Filme / Seriale` în `Caută & Catalog` (`/remote`)** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): scos tab-ul duplicat `Surse Audio (4)` din bara `Live & Muzică` (rămân curat doar `TV Live | Radio Live | Muzică`; sursele audio se controlează direct din iconița din header și din sidebar → modal).
  - În tab-ul `Caută` / `Caută & Catalog`, înlocuit placeholder-ul gol „Emisiuni populare” cu catalogul real complet `<RemoteCatalogBrowser>` (`Acasă`, `Filme`, `Seriale`, `Top IMDb`, `4K UHD`, `Kinozal RU`, `Emisiuni RU`) accesibil instant la 1 click.
- **De ce:** Cererea utilizatorului — `Surse Audio` era duplicat cu header-ul, iar catalogul de `Filme` și `Seriale` lipsea din fluxul principal pe `/remote`.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 12:30 — **Adăugată bară de progres EPG + interval orar pe fiecare canal TV Online din `/remote`** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): adăugată bară de progres aurie live (`getEpgProgressPercent`) + interval orar (`ora start–ora final`) pe fiecare canal din lista `Canale favorite` (sub bara de volum) și din tab-ul `TV Live`, plus încărcare EPG `RU` alături de `RO` pe tab-ul `TV Live`.
- **De ce:** Cererea utilizatorului pentru bară de progres EPG pe cardurile canalelor TV Online din `/remote`.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 12:27 — **Dublu-tap stânga/dreapta pe ecran pentru derulare ±10s (stil YouTube / VLC) pe iPad și iPhone** (`vodSeekHelpers.ts`, `VodNativeHlsPlayer.tsx`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): adăugate funcțiile pure `resolveStageTapZone()` (35% stânga / 30% centru / 35% dreapta) și `evaluateDoubleTapSeek()` (dublu-tap `±10s` cu lanț rapid cumulativ `-10s → -20s → -30s` / `+10s → +20s → +30s`, centru 1-tap OSD instant).
  - [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx): integrat dublu-tap stânga/dreapta pe iPhone & iPad (cu `touch-action: manipulation`, dezactivarea `onDoubleClick` fullscreen pe ecrane tactile, protecție pinch-to-zoom 2 degete și indicator vizual semitransparent stânga/dreapta `-10s` / `+10s`).
  - [vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts): adăugate teste unitare complete pentru zonele de tap, lanțul cumulativ și schimbarea părții.
- **De ce:** Cererea utilizatorului pentru derulare rapidă prin atingere stânga/dreapta pe iPad și iPhone ca în YouTube / VLC Player.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 12:12 — **Bara Now Playing din modul restrâns (`/remote`) mărită cu butoane de volum & eliminată bara dublă de căutare din header** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): eliminată bara de căutare mobilă permanentă din `<header>` (mutată curat exclusiv în interiorul tab-ului `Caută` din bara de instrumente de jos).
  - Mărit cardul persistent Now Playing din modul restrâns (`data-remote-narrow-now-playing="true"` — copertă `56×56px`, titlu `15px` bold, bară de progres live inclusiv pentru TV EPG) și adăugat rândul de butoane de volum (`Vol-`, `Mut`, `Vol+`) direct în el (`data-remote-narrow-volume="true"`).
- **De ce:** Cererea utilizatorului — în modul restrâns bara de conținut trebuia să fie mai generoasă și cu butoane de volum, iar bara de căutare din header dubla butonul `Caută` din bara de instrumente.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 12:08 — **Aliniat badge-ul `TV Live` / status și cele 2 iconițe (Mini Player + AirPlay) într-un singur rând orizontal pe cardul Now Playing din `/remote`** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): înlocuit blocul vertical `absolute flex-col` cu un rând unic orizontal (`data-remote-hero-header="true"`, badge stânga + cele 2 iconițe alăturate dreapta), eliberând 100% din lățimea cardului pentru titlu și EPG pe TV Live, Film/Serial, Radio și Muzică.
- **De ce:** Cererea utilizatorului — cele 2 iconițe suprapuse vertical lângă `TV Live` arătau înghesuit și tăiau din lățimea textului.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 12:04 — **Filme văzute la generic/95% ascunse din Continuă vizionarea + EPG cu bară progres live pe TV Remote + listă contextuală Favorite TV/Radio sub volum** (`smartTvLampaHelpers.ts`, `VodNativeHlsPlayer.tsx`, `SmartTvLampaViewCore.tsx`, `remoteControlProtocol.ts`, `FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts) + [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) + [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) + [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): adăugat `MOVIE_WATCHED_PROGRESS_THRESHOLD = 0.95`, `isMovieProgressWatched()` și callback-ul `onCreditsReached` la atingerea genericului final; filmele care au ajuns la generic sau ≥ 95% sunt marcate automat „Văzut” și eliminate din „Continuă vizionarea” / `Recente` / `Filme` atât pe aplicația principală cât și pe `/remote` (păstrând badge-ul `Văzut` în căutare/detalii).
  - [remoteControlProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteControlProtocol.ts) + [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) + [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): `remoteLiveTvState` se actualizează reactiv cu `epgRevision` și transmite `epgStart`/`epgEnd`/`epgNextStart`; `/remote` rezolvă și local EPG-ul canalului TV activ (RO/RU) și afișează titlul emisiunii + **bara de progres live** (`ora start · -X min · ora final`) + emisiunea următoare.
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): zona de sub bara de volum se adaptează inteligent la ce redă acum — **Canale favorite** când ești pe TV Live (cu EPG live & schimbare instant), **Radio favorite** când ești pe Radio Live, și **Recente** când ești pe Filme/Seriale/Idle.
- **De ce:** Cererile utilizatorului: ascunderea filmelor terminate (generic/95%) din Continuă vizionarea, afișarea EPG + bară progres pe cardul TV Live din Remote și afișarea favoritelor TV/Radio sub volum în funcție de modul activ.
- **Fișiere:** `src/views/smartTvLampaHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/utils/remoteControlProtocol.ts`, `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:55 — **Mutată secțiunea `Recente` fix sub bara de volum în coloana Telecomandă (`/remote`)** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): adăugată secțiunea `Recente` (`data-remote-deck-recent="true"`, ultimele 4 titluri cu progres + buton rapid Play) fix sub bara de volum `[← · 🏠 · Vol- · Mut · Vol+]` (și deasupra butonului pliabil `Touchpad & Tastatură TV`).
  - Pe desktop split-view, ascuns duplicatul `Recente` din coloana din dreapta (`Biblioteca mea`) astfel încât cele 4 carduri să nu se dubleze vizual pe ecran; pe mobil / mod detașat rămâne accesibil și în tab-ul `Continuă & Favorite`.
- **De ce:** Cererea explicită a utilizatorului — spațiul de sub butoanele de volum să afișeze imediat titlurile `Recente`.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:49 — **Mutată bara de volum (`← 🏠 🔉 🔇 🔊`) fix sub cardul de conținut + Play/Pauză & ascuns implicit Touchpad + Tastatură TV pe `/remote`** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): mutat rândul `← · 🏠 · Vol- · Mut · Vol+` într-o bară compactă permanent vizibilă (`data-remote-volume-strip="true"`) fix sub cardul de conținut și butoanele Play/Pauză.
  - Secțiunea `Touchpad / Săgeți & Tastatură TV` pornește acum **ascunsă / restrânsă implicit** (`isNavPadOpen = false`) într-un buton pliabil compact (`Touchpad & Tastatură TV ⌄`) și se extinde la atingere.
- **De ce:** Utilizatorul a cerut acces imediat la volum sub cardul de conținut și butoanele de redare, fără ca Touchpad-ul mare și Tastatura TV să ocupe ecranul permanent.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:36 — **Auto-selectare automată a primei surse care se redă pe `/remote`** (`remoteControlProtocol.ts`, `FilmioRemoteView.tsx`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - [remoteControlProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteControlProtocol.ts): adăugat `isRemoteDeviceActivelyPlaying()` și `resolveAutoActiveTargetDevice()`, iar `scoreRemoteDevicePriority()` prioritizează acum orice dispozitiv care **redă activ** (`+100_000`, VOD/Live TV/Radio/Muzică) peste orice dispozitiv `idle` sau în pauză.
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): pe Home LAN, un pin vechi din `localStorage` (tab închis/offline sau dispozitiv `idle`) nu mai blochează Telecomanda pe ecran gol — afișează imediat prima sursă care se redă activ și o urmărește automat când o altă sursă pornește redarea. Păstrat 100% guard-ul de siguranță pe Cloud (Birou ≠ LG TV acasă). Lista de dispozitive afișează de asemenea sursele active primele.
  - [remoteControl.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteControl.test.ts): adăugate 6 verificări unitare pentru auto-selectarea sursei active + protecția Cloud Birou.
- **De ce:** Utilizatorul trebuia să deschidă lista și să aleagă manual sursa care reda (ex. LG Smart TV) din cauza unui pin vechi rămas în `localStorage` și a prioritizării TV `idle` peste Laptop activ.
- **Fișiere:** `src/utils/remoteControlProtocol.ts`, `src/views/FilmioRemoteView.tsx`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:32 — **Auto-închidere automată a sidebar-ului `/remote` la micșorarea lățimii ferestrei** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): la încărcarea pe ecrane `< 1180px`, sidebar-ul pornește întotdeauna închis (nu mai preia starea deschisă de pe desktop din `localStorage`).
  - Adăugat listener `resize` (pasiv, bazat strict pe micșorarea `window.innerWidth`) care ascunde automat sidebar-ul/drawer-ul imediat ce fereastra este micșorată sub `1180px` (inclusiv când fereastra îngustă este redusă spre lățime minimă), și reafișează bara laterală pe desktop când fereastra revine `>= 1180px` (dacă utilizatorul nu a închis-o explicit).
- **De ce:** La micșorarea ferestrei Chrome pe `/remote`, `isSidebarOpen` rămânea `true` și deschidea automat drawer-ul mobil `Categorii Filmio` peste telecomandă.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:30 — **Eliminat tab-ul duplicat de surse (`LG Smart TV` / `Mac / Laptop`) de deasupra cardului Now Playing pe `/remote`** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Eliminat blocul `data-remote-source-switcher` (bara de tab-uri `LG Smart TV` / `Mac / Laptop` de deasupra cardului „Redă acum") din [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx), deoarece schimbarea sursei se face deja direct din iconița compactă din bara de sus.
- **De ce:** Cererea utilizatorului — bara de tab-uri era redundantă și încărca ecranul inutil.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:29 — **Butoane sursă ecran & sursă audio din bara de sus `/remote` exclusiv iconițe + curățare rapidă 5s tab-uri închise + bară surse lizibilă** (`FilmioRemoteView.tsx`, `remoteControlServer.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Eliminat complet textul de pe ambele butoane din bara de sus (`/remote`) din [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) — atât selectorul de ecran (`TV / Laptop`), cât și selectorul de sursă audio sunt acum butoane circulare identice `44×44px` doar cu iconiță + punct discret de stare.
  - [remoteControlServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/remoteControlServer.ts): la închiderea socket-ului SSE al unui tab/dispozitiv, `detachDeviceSub()` îl elimină automat după 5 secunde de grație (suficient pentru `Cmd+R`), astfel încât tab-urile închise nu mai rămân blocate ca surse fantomă timp de 95s.
  - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): pastilele din bara rapidă de schimbare sursă nu se mai striveasc la o singură literă (`L...`, `M..`) — păstrează nume complete (`shrink-0 min-w-[138px]`) cu scroll orizontal fin și sufix distinct (`Radio`, `Muzică`, `TV`) când există mai multe tab-uri pe același dispozitiv.
- **De ce:** Utilizatorul a cerut eliminarea completă a textului de pe butoanele sursă ecran & audio din bara de sus `/remote` și repararea surselor fantomă / strivite din bara de surse.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/server/remoteControlServer.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:26 — **OSD de jos & Lista de Canale OK mai mari pe TV Online + Buton Verde de pe Acasă pornește direct primul canal TV Online** (`TvPlayerModal.tsx`, `TvOsdChannelList.tsx`, `SmartTvLampaViewCore.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - **OSD de jos mărit pe TV Online ([TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx)):** mărite curat padding-ul (`18px 28px`), numărul și numele canalului (`26px` / `24px`), emisiunea curentă & următoare EPG (`19px`/`21px`/`18px`), ceasul (`21px`), logo-ul canalului (`30px`), rezoluția (`15px`) și bara de progres (`h-1.5`), plus scalare proporțională pe mobil.
  - **Overlay-ul OK (Lista de Canale) mărit ([TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx), [TvOsdChannelList.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvOsdChannelList.tsx)):** container overlay mărit de la `880×600px` la `1060×740px` (`90vw × 84vh`), rânduri de canal în overlay mărite de la `48px` la `58px`, logo `40×28px`, titlu canal `17px`, EPG `14px`, header și bara de legendă mărite proporțional (păstrând split-view-ul compact).
  - **Butonul Verde pe ecranul Acasă ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx)):** apăsarea butonului Verde de pe telecomandă (`keyCode 404 / 184 / ColorF1Green / Green / VK_GREEN / F2`) pe ecranul `home` oprește Radio dacă rulează, trece direct în `tv` și pornește imediat în ecran complet primul canal din TV Online (`favoriteTvChannels[0]` cu fallback pe `DEFAULT_SMART_FAVORITE_TV_CHANNELS[0]`).
- **De ce:** Cerință explicită a utilizatorului pentru lizibilitate mai bună pe TV Online și acces rapid cu 1 buton la TV Live din ecranul Acasă.
- **Fișiere:** `src/components/tv/TvPlayerModal.tsx`, `src/components/tv/TvOsdChannelList.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:18 — **Fix transfer instant Radio & Muzică pe Devialet Phantom (și Sonos) din `/remote` & Filmio + eliminare iconiță Hi-Fi din bara de sus și cuvântul „boxe” din etichetele Surse Audio** (`remoteAudioZoneRouting.ts`, `FilmioRemoteView.tsx`, `SmartTvLampaViewCore.tsx`, `AudioZonesDrawer.tsx`, `RemoteFullPlayerModal.tsx`, `audioZonesServer.ts`, `remoteAudioZoneRouting.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza rădăcină dovedită (loguri QNAP + `/api/remote/state`):** când Radio (`RMC Hits`) sau Muzică (`Blinding Lights`) rula pe `Mac / Laptop`, `handleSelectAudioZone` din [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) nu transfera niciodată redarea de pe `targetDevice` către `Phantom Ultimate 108 dB` (nu se trimitea niciun `/api/audio-zones/play` spre QNAP), iar `playingHardwareZone` / `baseActiveRadio` / `activeMusic` / `hardwareOnlyZoneId` erau anulate ori de câte ori pe Mac/TV rămânea un Radio sau o piesă în pauză. În plus, `handleSelectAudioZone` din [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) ignora complet Radio (`currentStation`), iar Devialet Phantom (`LibRygelRenderer`) nu primea un UPnP `Stop` înainte de `SetAVTransportURI` atunci când avea un track anterior în `PAUSED`.
  - **Fix complet & determinist:**
    - Creat helper pur + teste TDD [remoteAudioZoneRouting.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/remoteAudioZoneRouting.ts) & [remoteAudioZoneRouting.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/remoteAudioZoneRouting.test.ts): `resolveRemoteAudioTransferAction()` + `resolveRemoteActivePlaybackOwner()`.
    - [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): la selectarea `Phantom Ultimate 108 dB` (din modalul `Ieșire audio`, din tabul `Surse Audio` sau din barele `Redă Radio/Muzică pe`), oprește/pauzează instant redarea locală de pe Mac/TV și pornește imediat Radio/Muzica curentă direct pe Phantom; butoanele Play/Pause/Stop/Prev/Next controlează corect Phantom chiar și dacă pe Mac a rămas un media în pauză.
    - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): `handleSelectAudioZone` transferă acum și Radio (`currentStation`) pe Phantom/Sonos (pauzând browserul local).
    - [audioZonesServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesServer.ts): trimite UPnP `Stop` curat pe Devialet Phantom înainte de `SetAVTransportURI` (curăță orice pipeline `PAUSED` anterior) și adaugă headere DLNA `transferMode.dlna.org: Streaming` + `Accept-Ranges: none` pe stream-urile live `radio-proxy`.
    - **UI bara de sus `/remote`:** eliminată iconița `Hi-Fi` (căști aurii `<Headphones>`) din bara de sus ([FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)); eliminat cuvântul `Boxe` / `boxe` din butonul de surse audio (`Boxe (4)` → `Surse (4)`), tooltip-uri, `Grup Sync` și badge-ul AirPlay PTP ([AudioZonesDrawer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/hifi/AudioZonesDrawer.tsx), [RemoteFullPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteFullPlayerModal.tsx)).
- **De ce:** Utilizatorul nu reușea să transfere redarea pe Devialet Phantom din `/remote`, și a cerut scoaterea iconiței Hi-Fi din bara de sus și eliminarea cuvântului „boxe” din eticheta de sursă audio.
- **Fișiere:** `src/utils/remoteAudioZoneRouting.ts`, `tests/remoteAudioZoneRouting.test.ts`, `src/views/FilmioRemoteView.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/components/remote/RemoteFullPlayerModal.tsx`, `src/server/audioZonesServer.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 11:02 — **Persistență secțiune activă și player Radio Live la Refresh (`Cmd+R` / Reload) + tratare curată Autoplay browser** (`sessionPlaybackPersistence.ts`, `useRadioStore.ts`, `useAudioPlayer.ts`, `SmartTvLampaViewCore.tsx`, `FilmioRemoteView.tsx`, `sessionPlaybackPersistence.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza rădăcină:** la refresh-ul paginii, `section` / `radioCountry` din [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), `activeTab` / `liveSubTab` / `radioRegion` din [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) și starea activă de redare radio (`currentStation`, `stationQueue`, `playerStatus`, `nowPlayingMeta`) din [useRadioStore.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/store/useRadioStore.ts) erau exclusiv în memorie — astfel încât orice refresh arunca utilizatorul înapoi pe Home și ștergea complet playerul Radio. În plus, [useAudioPlayer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useAudioPlayer.ts) trata `NotAllowedError` (blocare autoplay browser după refresh) ca eroare de stream cu retry-uri.
  - **Fix chirurgical (`sessionStorage`, izolat pe profil + TTL 12h):**
    - Creat helper pur [sessionPlaybackPersistence.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/sessionPlaybackPersistence.ts) cu `save/load/clearRadioSessionToStorage`, `resolveRestoredTvSessionNav`, `resolveRestoredRemoteSessionNav`, `isAutoplayBlockedError`, `isPlayInterruptedError` și verificări stricte de acces (`isPinLocked`, `isAdminJeka`, `canAccessAdult`, `canAccessIedem`).
    - [useRadioStore.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/store/useRadioStore.ts): salvează în `sessionStorage` postul activ, coada, piesa curentă și `wasPlaying` la redare/pauză; șterge imediat snapshot-ul la `stopRadio()` și `playTvChannel()`; restaurează sincron la reload fără flicker.
    - [useAudioPlayer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useAudioPlayer.ts): reia automat stream-ul radio după refresh când browserul permite; dacă browserul blochează autoplay fără click (`NotAllowedError`), păstrează postul și playerul vizibil în stare curată `'paused'` (fără eroare și fără retry-uri); respectă blocarea PIN (`suppressAutoPlay`).
    - [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) & [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): păstrează secțiunea activă (ex. `radio`, `music`, `tv`, `movies`, `series`, `recommendations`), filtrul `radioCountry` / `tvRegionId`, starea playerului mare Radio și tab-urile `/remote` (`Live & Muzică` → `Radio Live`) la refresh, fără a atinge invarianța de siguranță `LOCAL_AUDIO_ZONE_ID` pe boxele de acasă.
  - **Teste TDD:** adăugat [sessionPlaybackPersistence.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/sessionPlaybackPersistence.test.ts) (5 suite — round-trip radio, izolare profil/TTL, clasificare autoplay `NotAllowedError`/`AbortError`, restaurare secțiune TV + acces PIN/18+, restaurare tab-uri `/remote`).
- **De ce:** La refresh în timpul ascultării Radio, aplicația arunca utilizatorul pe Home și făcea playerul Radio să dispară complet.
- **Fișiere:** `src/utils/sessionPlaybackPersistence.ts`, `src/store/useRadioStore.ts`, `src/hooks/useAudioPlayer.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/sessionPlaybackPersistence.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 10:45 — **Fix critic anti-wipe & recuperare automată Favorite Radio și Canale TV între dispozitive (Birou Mac ↔ Acasă QNAP ↔ Live `filmio.my`)** (`continuitySync.mjs`, `continuitySync.d.mts`, `useRadioStore.ts`, `tv-sync.mjs`, `FilmioRemoteView.tsx`, `continuitySync.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza rădăcină dovedită (`2026-12-12 13:31:56` pe `https://filmio.my/api/tv-radio-favorites?profileId=p1`):** în [useRadioStore.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/store/useRadioStore.ts), `switchRadioFavoritesProfile('p1')` pe orice dispozitiv/browser/PWA nou cu `localStorage` gol crea cele 11 posturi implicite cu `updatedAt: Date.now()` și apela imediat `pushProfileRadioFavsToRemote()` ÎNAINTE de a descărca lista din cloud — suprascriind în Netlify Blobs toate posturile de radio (și canalele TV) salvate anterior de utilizator. În plus, `netlify/functions/tv-sync.mjs` înlocuia orb toată lista pe bază de `incomingTs >= currentTs`, fără protecție anti-wipe și fără tombstones.
  - **Protecție izomorfă client + server ([continuitySync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/shared/continuitySync.mjs), [continuitySync.d.mts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/shared/continuitySync.d.mts)):**
    - Adăugate `mergeRadioFavoritesPayload()` și `mergeTvChannelFavoritesPayload()` cu `removedMap` (tombstones pe ștergeri explicite) + union pe adăugări multi-dispozitiv.
    - Blochează strict orice suprascriere din partea unui dispozitiv nou (`isDefaultSeed: true` / `updatedAt <= 0` / listă pur-implicită de 11 posturi fără ștergeri explicite).
    - **Auto-recuperare pentru Mac-ul de la birou:** dacă în cloud sunt doar cele 11 posturi implicite iar dispozitivul local (ex. Mac-ul de la birou) are încă posturile reale ale utilizatorului în `localStorage`, sincronizarea le recuperează automat și le urcă în cloud cu timestamp proaspăt chiar dacă timestamp-ul local era anterior suprascrierii de ieri!
  - **Client ([useRadioStore.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/store/useRadioStore.ts), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)):**
    - `switchRadioFavoritesProfile()` și `persist.merge` nu mai pun niciodată `Date.now()` și nu mai fac `POST` la inițializare pe dispozitive goale (`updatedAt: 0, isDefaultSeed: true`); scos și push-ul forțat `RMC_HITS_STATION`.
    - `toggleFavorite()` / `toggleFavoriteTvChannel()` / `/remote` `handleToggleRemoteRadioFavorite()` salvează `removedMap` și folosesc `?fresh=1` la citire.
  - **Server ([tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs)):** `/api/tv-radio-favorites` și `/api/tv-channel-favorites` folosesc merge anti-wipe + `?fresh=1` + write-dedupe în Netlify Blobs.
  - **Teste TDD ([continuitySync.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/continuitySync.test.ts)):** adăugate suite pentru anti-wipe, auto-recuperare Mac birou, union multi-dispozitiv și tombstones (`10/10` PASS).
- **De ce:** Posturile de radio adăugate ieri la favorite de pe Mac-ul de la birou au fost suprascrise în cloud de un seed implicit venit dintr-o sesiune proaspătă cu `localStorage` gol.
- **Fișiere:** `src/shared/continuitySync.mjs`, `src/shared/continuitySync.d.mts`, `src/store/useRadioStore.ts`, `netlify/functions/tv-sync.mjs`, `src/views/FilmioRemoteView.tsx`, `tests/continuitySync.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-13 02:27 — **Eliminat toate subtitlurile descriptive/instructive inutile din `/remote`** (`FilmioRemoteView.tsx`, `RemoteCatalogBrowser.tsx`)
- **Autor:** Antigravity
- **Ce:** Eliminate din [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) și [RemoteCatalogBrowser.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteCatalogBrowser.tsx) subtitlurile descriptive redundante („Pornește instant pe …”, „Catalog separat 18+ · pornește direct pe …”, „Privat · fără istoric · redă direct pe …”, „Scrie aici cu tastatura telefonului …”, „Explorează filme… / vezi detalii înainte de a porni pe TV” etc.), păstrând doar titlurile curate ale secțiunilor.
- **De ce:** Cerință explicită a utilizatorului.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/components/remote/RemoteCatalogBrowser.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-13 02:26 — **Eliminat textul descriptiv inutil din cardul idle al `/remote`** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:** Scos paragraful „Alege un film, serial, canal TV sau post Radio și pornește-l direct pe ecran.” (și fallback-ul de text lung) din cardul de stare `Pregătit` al [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx), lăsând doar titlul curat (`<Dispozitiv> · Pregătit`) și cele 3 butoane rapide.
- **De ce:** Cerință explicită a utilizatorului.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-12 17:20 — **Fix `/remote` (Кстати & seriale): episod complet vizibil (`S1 · Ep. 105`), memorare & sincronizare sortare episoade (`1 → N` / `N → 1`) și eliminare sezoane fantomă goale (`2, 3, 4`) pe TV și Remote** (`vodSeekHelpers.ts`, `RemoteVodDetailModal.tsx`, `FilmioRemoteView.tsx`, `RemoteFullPlayerModal.tsx`, `SmartTvLampaViewCore.tsx`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Episod trunchiat în cardul „Redă acum” ([FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx), [RemoteFullPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteFullPlayerModal.tsx), [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts)):** `Sezonul 1 · Episodul 105` era tăiat la `Sezonul 1 · Episodul 1...` din cauza lățimii + `truncate`. Introdus `formatRemoteVodEpisodeLabel()` (`S1 · Ep. 105`) fără `truncate` pe numărul episodului, vizibil complet pe orice ecran.
  - **Memorare sortare episoade per serial în `/remote` ([RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)):** `RemoteVodDetailModal` făcea `setSortDesc(false)` la fiecare deschidere/tick și ignora `episodesSortDesc` salvat în `/api/tv-progress` și `localStorage` (`aether_series_episode_sort_v1`). Acum păstrează `episodesSortDesc` la încărcarea `/api/tv-progress`, îl citește prin `resolveRemoteSeriesSortDesc()` la deschidere (inclusiv preferința `N → 1` deja salvată de TV pentru *Кстати*), și salvează imediat orice schimbare atât în `localStorage` cât și în `/api/tv-progress` (sincronizat TV ↔ iPhone ↔ iPad ↔ Mac).
  - **Eliminare sezoane fantomă goale (`Sezonul 2, 3, 4`) la *Кстати* și emisiuni cu un singur sezon continuu ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)):**
    - Pe TV (`SmartTvLampaViewCore.tsx`), pentru `isSyntheticVkShow` cu episoade reale deja încărcate din VK Video, blocat padding-ul din `activeVodItem.seasonsCount` și din vechiul `savedProg.totalSeasons` / `progSeasons` (care fabrica sezoane goale `2, 3, 4`).
    - Pe `/remote`, adăugat `resolveRemoteAvailableSeasons()` care elimină automat sezoanele goale fantomă `> 1` pe show-uri continue cu un singur sezon (ex. *Кстати* 120 episoade în S1), păstrând intacte toate sezoanele serialelor multi-sezon reale (ex. *Полярный* S1–S4).
  - **Teste TDD ([vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts)):** adăugate 3 suite noi (`15/15` PASS).
- **De ce:** Utilizatorul a arătat pe *Кстати* în `/remote` că nu se vedea numărul episodului (`Episodul 1...`), sortarea episoadelor se reseta mereu la `1 → N` și apăreau 4 sezoane din care 2, 3 și 4 erau goale.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/components/remote/RemoteVodDetailModal.tsx`, `src/components/remote/RemoteFullPlayerModal.tsx`, `src/views/FilmioRemoteView.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-12 15:25 — **Sincronizare multi-room de precizie sub-milisecundă pe boxe (Devialet Phantom + Sonos Arc/Port/One): handoff curat Sonos, compensare automată DSP/acustică la nivel de eșantion, barieră PTP completă, telemetrie live și calibrare persistentă ms** (`audioZonesProtocol.ts`, `airplaySyncEngine.ts`, `audioZonesServer.ts`, `audioZonesClient.ts`, `AudioZonesDrawer.tsx`, `audioZonesProtocol.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Audit hardware live pe QNAP (read-only `/info` port 7000 + `cliairplay v0.5.24`):** confirmat că toate cele 4 boxe (`Phantom Ultimate 108 dB`, `Living Room` Sonos Arc, `Living Room 2` Sonos Port, `Sonos Kitchen` Sonos One) suportă nativ `AirPlay 2`, `SupportsPTP=1` (IEEE 1588) și `SupportsBufferedAudio=1` (Type 103 TCP + ancoră PTP), iar QNAP rulează ca `uid=0` cu UDP `319/320` libere. Identificate și reparate 6 cauze reale de desincronizare/ecou:
    1. **Coliziune cu grupul nativ Sonos ([audioZonesServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesServer.ts), [audioZonesProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesProtocol.ts)):** când `Living Room` și `Sonos Kitchen` erau grupate nativ prin `x-rincon:` și se adăuga `Phantom Ultimate`, `Sonos Kitchen` rămânea slave și primea semnal re-transmis prin Sonos (+75–120 ms ecou) sau intra în coliziune cu AirPlay 2 direct. Adăugate `expandAirPlaySyncGroupJoinMembers()` (absoarbe automat toate camerele active ale grupului Sonos în grupul PTP) și `collectSonosSlavesToUngroupForAirPlaySync()` (apelează `BecomeCoordinatorOfStandaloneGroup` pe fiecare slave Sonos înainte de pornirea AirPlay 2 direct, apoi 350 ms settle).
    2. **Compensare automată a latenței hardware `device_render_ms` + calibrare acustică la nivel de eșantion ([airplaySyncEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/airplaySyncEngine.ts)):** `cliairplay` raportează `[STATUS] latency ... device_render_ms=...` dar nu îl aplică automat. Pornirea se face acum în 2 faze (conectare + citire `device_render_ms` → calcul `computeNormalizedSpeakerDelayBytes()` → prefix de liniște digitală exact aliniat la 4 bytes stereo s16le → FFmpeg decoder unic cu `-af aresample=async=1:first_pts=0`).
    3. **Barieră strictă PTP + buffer anti-starvation `--latency 1000` + resume sincronizat (`computeAirPlaySyncStartUnixMs`):** crescut bufferul de recepție de la `600 ms` la `1000 ms` (previne `PCM starvation` / `REANCHOR` pe Wi-Fi și pe Sonos Arc 5.1 cu sateliți wireless), extinsă bariera `clockReady && audioBuffered` la `9s`, și reparat `START_UNIX_MS` atât la pornire cât și la `ACTION=PLAY` după pauză (`>= now + maxLeadMs + 450 ms` în loc de `+350 ms`).
    4. **Aliniere strictă PCM 4 bytes + backpressure fără pierdere tăcută de pachete (`alignPcmFrameChunk`):** eliminat riscul de desincronizare permanentă / inversare canale L↔R pe citiri parțiale din pipe sau bypass prematur de backpressure în timpul handshake-ului; un speaker blocat >10s după pornire este evacuat curat fără a decala restul boxelor.
    5. **Telemetrie live PTP + auto-resincronizare cu protecție anti-loop + calibrare fină persistentă (`POST /api/audio-zones/sync-offset` și `action: 'resync'`):** persistare per boxă în `audio-zones-sync-offsets.json` (`-250 … +250 ms`), auto-resync limitat la max 1/30s dacă apare `maxSkewMs > 25 ms` sau `REANCHOR > 15 ms`, plus păstrarea poziției `elapsedSec` la gruparea în mijlocul unei piese.
    6. **UI discret Apple HIG ([AudioZonesDrawer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/hifi/AudioZonesDrawer.tsx), [audioZonesClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/audioZonesClient.ts)):** afișează `PTP Sync · X ms`, buton rapid `Resincronizează` și panou pliabil `Calibrare ms` (`-5 ms / +5 ms / reset 0 ms`) doar când grupul AirPlay 2 Multi-Room este activ.
  - **Teste TDD ([audioZonesProtocol.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/audioZonesProtocol.test.ts)):** adăugate 5 suite unitare noi (`19/19` PASS).
- **De ce:** Utilizatorul a cerut să ne asigurăm că atunci când grupează mai multe surse/boxe audio există sincronizare perfectă între boxe (fără ecou, fără derivă la pauză/reluare și fără coliziuni între gruparea nativă Sonos și Devialet Phantom AirPlay 2).
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/server/airplaySyncEngine.ts`, `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-12 14:26 — **Fix durată episoade pe `/remote` (fără 30/45/60 min false + fără skew de ceas) + fix bară OSD superioară blocată și ceas înghețat în playerul TV** (`vodSeekHelpers.ts`, `SmartTvLampaViewCore.tsx`, `VodNativeHlsPlayer.tsx`, `FilmioRemoteView.tsx`, `filelistServer.ts`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Ceas înghețat în playerul TV ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):** `setInterval`-ul pentru `clockNow` avea `if (isPlayingVodRef.current) return;`, ceea ce îngheța ora pe minutul pornirii filmului/episodului pe toată durata redării. Înlocuit cu componenta izolată `<VodTopBarClock />` (care își actualizează propria oră la fiecare 10s, fără re-randarea `SmartTvLampaViewCore`), plus resincronizare `clockNow` la ieșirea din player.
  - **Bară OSD superioară blocată pe ecran (`Înapoi`, `Temperatura`, `Ora`):** în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), `isDirectStreamLoading || isFileListStreamLoading` forța `[data-vod-top-bar="true"]` vizibil chiar și când serverul activ (`filelist_torrent`) deja reda video și OSD-ul se ascunsese. Adăugat helper pur `shouldShowVodTopBar()` în [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts) (verifică doar serverul activ), `opacity`/`visibility` inline explicite pentru LG webOS, auto-armare `wakeVodOsd()` dacă OSD-ul rămâne deschis la pornire și `hideVodOsd()` la schimbarea episodului din `/remote`.
  - **Durată reală episoade pe `/remote` (ex. *Полярный* ~23 min în loc de 30/45 min):**
    - Adăugat `resolveSeriesEpisodeDurationHintSec()` în [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts): prioritizează durata reală probată FFmpeg → durata salvată a episodului curent → mediana episoadelor reale vizionate din serial (~23 min) ÎNAINTEA `detailedMeta.runtime` generic (`30 min`) și elimină fallback-urile false de `45/60 min`.
    - În [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx): inclus `detail.duration` în `metaKey` pentru sincronizare instant pe `/remote`, eliminat trimiterea estimărilor false `3600s`/`7200s` către `/remote`, adăugat poll rapid la `1.5s` pentru `/api/filelist/stats`.
    - În [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts): `/api/filelist/stats` cu `fileIdx` explicit nu mai scurge durata probată a altui episod din `probeCache`.
    - În [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx): ancorat tick-ul local de 1s la ceasul local al dispozitivului (elimină skew-ul între ceasul TV/QNAP și iPhone/Mac) cu plafon de derivă `+15s`.
  - **Teste TDD ([vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts)):** adăugate teste unitare pentru `resolveSeriesEpisodeDurationHintSec` și `shouldShowVodTopBar`.
- **De ce:** Utilizatorul a semnalat pe *Полярный* că `/remote` afișa durate ireale (~30 min la episoade de ~20 min), iar pe TV bara superioară de OSD (`Înapoi`, temperatură, oră) rămânea blocată pe ecran cu ceasul înghețat.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/FilmioRemoteView.tsx`, `src/server/filelistServer.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-12 14:05 — **Optimizare majoră streaming Cinema 18+ (și filme cu seeders puțini): selecție inteligentă 1080p compact cu seeders mari, pre-buffer automat pe SSD QNAP, eliminare discuri BDMV/3D și watchdog adaptiv pe seek** (`vodSourceResolver.ts`, `filelistServer.ts`, `vodSourceResolver.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza rădăcină dovedită din logurile și cache-ul live QNAP (`filmio.log`, `torrent-cache/`):**
    1. Pentru filmele din **Cinema 18+** (ex. *Pleasure 2021*, *Wetlands 2013*, *Lie With Me 2005*, *Love 2015*), FileList avea doar release-uri enorme (`12–14 GB` cu bucăți de `8 MB` și doar `2–6` seeders, sau `720p` cu `4` seeders la `0.7 MB/s`) și discuri **raw Blu-Ray BDMV** (`44–92 GB`), care blocau automat fallback-ul Torrentio unde există release-uri `1080p H.264/MP4` de `1.7–2.6 GB` cu `15–108` seeders.
    2. Discurile raw Blu-Ray (`Movies Blu-Ray` / `Blu-ray.AVC` / `Blu-ray.MPEG-2`) și release-urile `3D` (`Full UO` / `HSBS`) nu erau eliminate din lista de failover, astfel failover-ul sărea într-un disc BDMV de 44 GB (`0x00 at pos 0 EBML header parsing failed` din cauza `Content-Type: video/x-matroska` hardcodat pe `.m2ts`).
    3. Watchdog-ul fix de `12s` (`startupStallTimer`) omora FFmpeg chiar când torrentul descărca activ `8–10 MB` dintr-o piesă de `8 MB` sau în timpul unui seek (`startSec > 1`), declanșând un cerc vicios de failover; în plus, `restrictTorrentSelectionToFile()` descărca `14 MB` de la începutul filmului și pornea full-file select în timp ce utilizatorul făcea seek.
    4. Pe torrente YTS/TPB unde `files[0]` era `.jpg`/`.srt`/`.txt`, `fileIdx=0` trimitea imaginea în FFmpeg.
  - **Modificări implementate:**
    - **[vodSourceResolver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodSourceResolver.ts):**
      - `isRawBluRayDiscTorrent()` detectează acum și `Blu-ray.AVC`/`MPEG-2`/`VC-1` (fără `x264`/`REMUX`) și release-urile stereoscopice `3D`/`HSBS`/`Full UO`; excluse complet și din `planTorrentStreamFailover()`.
      - `hasHealthyPlayableFileListTorrent()` verifică raportul real bitrate/seeders (`1080p/4K` cu `>=12` seeders pentru `>10 GB`, `>=8` pentru `<=6 GB`, `>=10` altfel), activând automat Torrentio pentru filmele lente/720p-only; `selectBestTorrentCandidatePool()` clasează pe locul #1 release-urile compacte `1080p H.264` (`<=6.5 GB`) cu seeders mulți.
      - Exportat helper pur `evaluateStreamStartupWatchdog()` (oprire rapidă la `12s` pentru torrente moarte cu `0` peers / `0 KB/s`, dar protecție activă până la `32s` la pornire / `38s` la seek cât timp curg date reale).
    - **[filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts):**
      - Cache 10 min pe `fetchTorrentioStreams` + pre-warm instant în fundal pe QNAP SSD imediat ce deschizi pagina de detalii a filmului (conectare peers + metadata + primele 14 MB + `moov`/`Cues` înainte să apeși Play).
      - Eliminat discurile raw BDMV / 3D din `matchingTorrents`, adăugat `resolveSafeVideoFileIndex()` în `/api/filelist/stream`, `/api/filelist/hls.m3u8` și `/api/filelist/stats`, reparat `Content-Type` în `ensureInternalRangeServer()` (`.m2ts`/`.ts` → `video/mp2t`, `.avi` → `video/x-msvideo`).
      - Optimizat `restrictTorrentSelectionToFile(..., { isSeek })`: la seek nu mai fură lățime de bandă cu `prewarmVideoHead(14 MB)` și amână 10s descărcarea full-file pentru a dedica 100% din viteza peer-ilor exact pieselor de la poziția de seek.
      - Conectat watchdog-ul adaptiv `evaluateStreamStartupWatchdog()` în `/api/filelist/stream`.
    - **[vodSourceResolver.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSourceResolver.test.ts):** adăugate teste TDD pentru *Pleasure 2021*, *Wetlands 2013*, *Love 3D*, failover fără BDMV/3D și watchdog-ul adaptiv pe seek.
- **De ce:** Utilizatorul a raportat că filmele din Cinema 18+ se încarcă foarte greu, se derulează extrem de greu și se blochează mereu.
- **Fișiere:** `src/services/vodSourceResolver.ts`, `src/server/filelistServer.ts`, `tests/vodSourceResolver.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-12 13:52 — **Fix player VOD: tastele Stânga/Dreapta (`ArrowLeft` / `ArrowRight`) derulează direct înapoi/înainte implicit, și se plimbă prin OSD doar când ești explicit în navigarea OSD** (`vodSeekHelpers.ts`, `VodNativeHlsPlayer.tsx`, `SmartTvLampaViewCore.tsx`, `vodSeekAndEpisodeNav.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza rădăcină:** la pornirea unui film/episod sau la orice mișcare de mouse / Magic Remote, `VodNativeHlsPlayer.tsx` forța automat focus pe `[data-vod-play-btn="true"]` la 30ms după ce OSD-ul devenea vizibil; astfel `SmartTvLampaViewCore` trata `ArrowLeft`/`ArrowRight` ca plimbare prin butoanele OSD în loc de derulare; în plus, dacă utilizatorul dădea click cu mouse-ul pe Play/Mute, `ArrowLeft`/`ArrowRight` pe tastatură se plimbau prin OSD, iar invers, când utilizatorul chiar naviga prin OSD, `isSeekBtn` din `VodNativeHlsPlayer` fura săgețile și ascundea OSD-ul la `-15s`/`+15s`.
  - **Logică deterministă unificată (`resolveVodArrowKeyBehavior` în [vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts)):**
    - Implicit în timpul vizionării (la pornire video, OSD ascuns, OSD apărut pasiv la hover/mouse/Magic Remote sau după click cu mouse-ul pe OSD): `ArrowLeft` / `ArrowRight` **derulează întotdeauna înapoi / înainte** (inclusiv hold pentru accelerare).
    - Doar când utilizatorul intră explicit în navigarea OSD din telecomandă/tastatură (`OK`/`Enter`, `ArrowDown` pe film sau la revenirea din meniurile Subtitrări/Audio/Episoade/Info → `data-vod-osd-nav="true"`), `ArrowLeft` / `ArrowRight` mută focusul curat între butoanele OSD (inclusiv peste `-15s`/`+15s` fără furt de eveniment, cu `stopImmediatePropagation()`).
    - Pe bara de timeline (`[data-vod-timeline-slider="true"]`), `ArrowLeft` / `ArrowRight` derulează cu un singur pas fără dublu-seek și păstrând bara vizibilă.
    - Eliminat auto-focusul abuziv pe `[data-vod-play-btn="true"]` din [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) și adăugat blur curat al butoanelor reziduale la intrarea în player și la `hideVodOsd` / auto-hide în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx).
  - **Teste unitare TDD ([vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts)):** adăugată suita de regresie `resolveVodArrowKeyBehavior` pentru toate cele 7 scenarii (vizionare, OSD pasiv, click mouse pe OSD, intrare explicită OSD, timeline slider, ascundere OSD, overlay deschis).
- **De ce:** Utilizatorul a semnalat că săgețile Stânga/Dreapta de pe telecomandă și tastatură se plimbau prin butoanele OSD în loc să deruleze înapoi/înainte.
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-12 13:45 — **Fix critic AudioZones: eliminare completă pornire spontană (ghost playback) pe Sonos / Devialet după pauză externă, timeout sau stop mid-track** (`audioZonesProtocol.ts`, `audioZonesServer.ts`, `airplaySyncEngine.ts`, `audioZonesProtocol.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza rădăcină identificată în logurile live QNAP (`filmio.log`):** o piesă pusă în pauză extern (din aplicația Sonos / butonul fizic al boxei) nu marca `active.pausedByUser = true`; ore mai târziu, la expirarea buffer-ului de pauză Sonos S2 (`PAUSED_PLAYBACK → STOPPED`), `shouldAutoAdvanceZone()` declanșa auto-advance pe orice `STOPPED` dacă `sawPlaying === true` — pornind singură piesa următoare pe Sonos Kitchen.
  - **Protecție triplă în [audioZonesProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesProtocol.ts):**
    - `shouldAutoAdvanceZone()` cere acum OBLIGATORIU: tranziție directă `PLAYING → STOPPED` (`previousNonStoppedState === 'PLAYING'`, niciodată din `PAUSED`/`UNKNOWN`), redare activă recentă (`nowMs - lastPlayingAtMs <= 20s`, niciodată de acum ore), gardă realistă de EOF (`lastElapsedSec >= lastDurationSec - min(25, max(8, 12%))` sau `>= 20s` când durata e necunoscută) și zero preluare de sursă externă.
    - Adăugat helper pur `isExternalTrackUriTakeover()` care detectează preluarea boxei de surse externe (Spotify Connect, AirPlay, Sonos Radio, TV HDMI) prin `<TrackURI>`.
  - **Dezarmare imediată în [audioZonesServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesServer.ts) și [airplaySyncEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/airplaySyncEngine.ts):**
    - Orice `PAUSED` detectat de pe boxă (Sonos sau Devialet) setează imediat `pausedByUser = true`, `lastNonStoppedState = 'PAUSED'` și oprește timer-ul `autoAdvanceTimer` (`stopAutoAdvanceTimerIfIdle()`).
    - Orice preluare externă (`<TrackURI>` diferit sau `devialetSourceType !== 'upnp'`) șterge imediat sesiunea Filmio din `activeTrackByCoordinatorId`.
    - Orice `STOPPED` non-EOF (oprire manuală mid-track, cădere stream) dezarmează imediat `pausedByUser = true`; erorile de auto-advance nu mai falsifică `sawPlaying = true`; sesiunile AirPlay Sync (`managedByAirPlaySync: true`) nu mai sunt dublu-polate prin UPnP; `action === 'stop'` și `pause` opresc imediat timer-ul și curăță metadatele curente ale zonei.
    - Adăugat guard `!session.paused` pe `onNaturalEnd` în `airplaySyncEngine.ts`.
  - **Teste de regresie TDD ([audioZonesProtocol.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/audioZonesProtocol.test.ts)):** adăugate teste dedicate pentru pauză externă → timeout → `STOPPED`, sesiuni expirate (> 20s / ore), oprire mid-track, preluare Spotify/AirPlay/HDMI și EOF real (inclusiv FLAC mai lung decât durata estimată).
- **De ce:** Utilizatorul a raportat că boxa Sonos Kitchen a început să cânte singură muzică din senin.
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `src/server/airplaySyncEngine.ts`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-12 13:26 — **Fix TV Online OSD pe mijlocul ecranului + Fix Klubnichka OSD sus / blocaj Back & navigare pe LG Smart TV** (`TvPlayerModal.tsx`, `SmartTvLampaViewCore.tsx`, `VodNativeHlsPlayer.tsx`, `index.css`)
- **Autor:** Antigravity
- **Ce:**
  - **TV Online ([TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx), [index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)):**
    - Eliminat `height: var(--ios-pwa-app-height, 100dvh)` de pe containerul fullscreen non-iOS și `max(..., calc(var(--safe-bottom, env(...))))` de pe `[data-tv-fullscreen-osd-bar="true"]` (care declanșau CSS IACVT pe LG webOS Chromium < 108 / < 79, resetând `bottom: auto` în interiorul flexbox-ului centrat și așezând bara OSD pe mijlocul ecranului).
    - Ancorat bara OSD de jos TV Online cu `position: fixed; top: auto; bottom: 20px; left: 24px; right: 24px` (cu `calc(12px + var(--safe-bottom, 0px))` pe mobil) și garantat containerul video `h-full flex-1` + ascunderea panoului EPG inline în fullscreen.
  - **Klubnichka & Player VOD ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)):**
    - Eliminat blocajul fantomă `isKlubSuggestionsOpen` (care la `ArrowDown` intercepta și bloca toate tastele `ArrowLeft` / `ArrowRight` / `ArrowDown` / `Enter` și înghițea primul `Back` deși nu exista drawer în DOM).
    - Eliminat `max(...)` IACVT de pe `[data-vod-bottom-dock="true"]` (care împingea bara OSD de jos la `top: 0` peste butonul `← Înapoi` pe LG webOS) și fixat global `top: auto !important` + `bottom: 24px` în `html.smart-tv-mode`.
    - Reparat blocajul `Back` cu Magic Remote pe LG TV: în Klubnichka sau când un stream se încarcă/eșuează, `Back` iese imediat din player; pe VOD normal al doilea `Back` în < 3.5s iese garantat chiar dacă cursorul Magic Remote tremură (prag mișcare `>= 12px` și grație `1800ms` după ascunderea OSD).
    - Adăugat `prevKlubCard` (`◀ Anterior`) alături de `nextKlubCard` (`Următorul`) în playerul Klubnichka și butoane `← Înapoi la Klubnichka` + `Clip Următor ▶` și în bara fallback.
- **De ce:** Utilizatorul a raportat că pe TV Online bara OSD de jos apărea pe mijlocul ecranului, iar în Klubnichka bara OSD apărea sus și nu putea da Back sau schimba clipul.
- **Fișiere:** `src/components/tv/TvPlayerModal.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-12 13:18 — **`/remote`: adăugat tab dedicat „Muzică” lângă „Radio Live” (cu auto-selectare când asculți muzică, Favorite/Recente sincronizate, Top Hituri, căutare live și selecție boxe)** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Extins panoul `TV, Radio & Muzică` (`liveSubTab`) din [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) cu tab-ul dedicat **`Muzică`** (alături de `TV Live`, `Radio Live` și `Surse Audio`) și adăugat **`Muzică`** și în sidebar-ul `Live & Audio` + scurtăturile rapide.
  - Adăugat auto-sincronizare inteligentă `liveSubTab`: când dispozitivul țintă (`iPhone`, `Mac`, `LG TV` sau boxă Home LAN) redă **Muzică**, tab-ul se poziționează automat pe **`Muzică`** (și respectiv pe `Radio Live` / `TV Live` în modurile lor), fără a suprascrie click-urile manuale ulterioare.
  - Implementat în panoul `Muzică`: selector ieșire **`Redă Muzică pe`** (dispozitiv țintă sau boxe Home LAN Sonos/Devialet/Grup Sync), liste **`Favorite`** și **`Recente`** sincronizate per profil (`/api/tv-music-sync`), **`Top Hituri`** (Deezer live + curatate), căutare live online (Deezer + fallback iTunes), marcaj **`Acum`** pe piesa activă și redare directă prin `play_music_track` / `playTrackOnAudioZone`.
- **De ce:** Utilizatorul a cerut (cu screenshot din `/remote` în timp ce asculta muzică pe iPhone) ca în panoul din dreapta să apară și `Muzică` alături de `Radio Live`, mai ales când ascultă muzică.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 22:28 — **Klubnichka 18+: conținut proaspăt zilnic din toate sursele + reîmprospătare „Conținut nou” + expirare automată cache** (`klubnichkaService.ts`, `SmartTvKlubnichkaSection.tsx`, `FilmioRemoteView.tsx`, `klubnichkaService.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Rezolvat cauza rădăcină din [klubnichkaService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/klubnichkaService.ts): interogările multi-cuvânt restrictive (ex. `4k 1080p`, `vixen deeper tushy brazzers blacked`, `erotic movie full film...`) returnau 0 rezultate sau clipuri statice din 2024 pe Eporner, XVideos nu folosea feed-ul zilnic `/new/{page}` / `datef=week`, iar XNXX ignora complet parametrul `effectiveOrder`.
  - Schimbat landing-ul implicit pe **Noi Azi (4K & HD)** (`latest_hd`, sortare `latest`), care combină zilnic 3 feed-uri distincte și proaspete: Eporner `query=all&order=latest`, XVideos `/new/{page}` și XNXX `/todays-selection`, plus filtre de recență (`datef=week`/`month`, `/search/date/hd-only/...`, `/search/week/hd-only/...`) pe toate categoriile, `cache: 'no-store'` și decodare completă a entităților HTML.
  - Adăugat expirare automată cache (TTL 10 min) în [SmartTvKlubnichkaSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvKlubnichkaSection.tsx) și buton dedicat **„Conținut nou”** (`RefreshCw`) atât pe TV/Desktop, cât și în `/remote` ([FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx)) pentru a aduce instant un lot proaspăt de videoclipuri.
  - Adăugat 5 teste unitare noi în [klubnichkaService.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/klubnichkaService.test.ts).
- **De ce:** Utilizatorul a semnalat că în Klubnichka apărea mereu același conținut vechi.
- **Fișiere:** `src/services/klubnichkaService.ts`, `src/components/tv/SmartTvKlubnichkaSection.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/klubnichkaService.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 18:52 — **Player VOD: eliminat butonul „De la 00:00” din bara de sus** (`SmartTvLampaViewCore.tsx`)
- **Autor:** Antigravity
- **Ce:** Eliminat complet butonul albastru `De la 00:00` (`pendingResumePromptSec > 10`) din colțul dreapta-sus al barei `[data-vod-top-bar="true"]` din [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), păstrând curat sus în dreapta doar temperatura locală (`HeaderWeatherWidget variant="player"`) și ora locală (`clockText`).
- **De ce:** Utilizatorul a cerut explicit eliminarea butonului „De la început / De la 00:00” din partea de sus a playerului video.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 18:36 — **Player VOD: afișare temperatură locală (+ ora curentă) în colțul dreapta-sus al ecranului de redare** (`HeaderWeatherWidget.tsx`, `SmartTvLampaViewCore.tsx`)
- **Autor:** Antigravity
- **Ce:** Adăugat varianta `variant="player"` (stil Apple Liquid Glass `apple-vod-liquid-dock`) în [HeaderWeatherWidget.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/HeaderWeatherWidget.tsx) și randată în colțul dreapta-sus din `[data-vod-top-bar="true"]` al playerului video alături de ora locală (`clockText`), vizibilă odată cu HUD-ul playerului pe toate ecranele (LG TV, Desktop, iPad, iPhone).
- **De ce:** Utilizatorul a cerut (cu screenshot din playerul video) afișarea temperaturii locale sus în dreapta ecranului de redare.
- **Fișiere:** `src/components/tv/HeaderWeatherWidget.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 18:30 — **Card serial: butonul „Marchează văzut” (`✓`) bifează strict sezonul curent, nu tot serialul** (`SmartTvLampaViewCore.tsx`)
- **Autor:** Antigravity
- **Ce:** Schimbat butonul `data-vod-watched-btn="true"` de pe cardul serialelor să folosească `handleToggleSeasonWatched(activeVodItem, selectedSeason)` și să reflecte starea de vizionare strict pe `Sezonul ${selectedSeason}` (lăsând toate celelalte sezoane neatinse), plus adăugat toast de confirmare per sezon (`Sezonul X marcat văzut ✓`).
- **De ce:** Utilizatorul a semnalat că butonul „Marchează văzut” bifa toate sezoanele laolaltă în loc să marcheze doar sezonul selectat.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 18:24 — **Pagină nouă „Recomandări / What to Watch” în Sidebar (Cele mai vizionate Filme & Seriale separate, cu note IMDb / KP live, separate Străine & Rusești)** (`recommendationsEngine.ts`, `SmartTvRecommendationsSection.tsx`, `SmartTvLampaViewCore.tsx`, `smartTvLampaHelpers.ts`, `recommendationsEngine.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat secțiunea nouă **Recomandări** (`What to Watch` / `Что посмотреть`, iconiță `Compass`) direct în sidebar sub `Acasă`.
  - Creat motorul pur [recommendationsEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/recommendationsEngine.ts) și componenta dedicată [SmartTvRecommendationsSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvRecommendationsSection.tsx):
    - **Separare strictă pe origine**: tab dedicat **`Străine (Internaționale)`** (live din Cinemeta global most-watched + IMDb top rated, filtrând exclusiv titluri cu note IMDb reale) și tab dedicat **`Rusești`** (live din Kinopoisk cele mai votate/vizionate filme și seriale rusești cu note reale IMDb + Kinopoisk).
    - **Separare clară Filme & Seriale**: rafturi distincte **Top Filme** și **Top Seriale** (plus comutator `Filme & Seriale` / `Doar Filme` / `Doar Seriale`), sortare `Cele mai vizionate` / `Top Note IMDb` / `Noi & Populare (2024–2026)`, badge-uri de clasament `#1, #2, #3…`, comutator `Ascunde văzute`, cache 15 min + buton manual `Actualizează` și acțiuni rapide `Favorite` / `Dorințe` / `Văzut` direct pe card.
  - Adăugat 3 teste unitare în `tests/recommendationsEngine.test.ts`.
- **De ce:** Utilizatorul a cerut o pagină nouă în sidebar („What to Watch / Recomandări”) cu cele mai vizionate filme și seriale separate, clasate pe baza ratingurilor online cu note IMDb, separat pentru Străine și separat pentru Rusești.
- **Fișiere:** `src/utils/recommendationsEngine.ts`, `src/components/tv/SmartTvRecommendationsSection.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `tests/recommendationsEngine.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 18:16 — **Player Trailere Cinema HD (fix YouTube Eroare 153 + redare nativă 1080p MP4 via QNAP) & buton Back coborât ușor pe LG Smart TV** (`SmartTvLampaViewCore.tsx`, `SmartTvDrawersAndModals.tsx`, `smartTvLampaHelpers.ts`, `index.css`)
- **Autor:** Antigravity
- **Ce:**
  - **Trailer HD nativ + eliminat YouTube Eroare 153**:
    - `handleOpenTrailer` populează acum `streamUrl` direct prin `/api/youtube/stream?id=...` (via QNAP LAN / `stream.filmio.my` — 1080p MP4 nativ fără reclame și fără blocaje embed), deduplică după `ytId`, curăță etichetele duplicat (ex. `The Dog Stars` × 3 → `Trailer Oficial`, `Trailer 2`, `Trailer 3`) și înlocuiește vechiul fallback mort `embed?listType=search` cu căutare reală prin `/api/youtube/search`.
    - `SmartTvDrawersAndModals.tsx`: redesign curat Apple TV+ Obsidian/Glass cu auto-ascundere HUD în timpul redării native, eliminat săgeata dublă `← ← Înapoi la Film`, adăugat watchdog automat 12s spre fallback `youtube-nocookie.com` **cu `referrerPolicy="strict-origin-when-cross-origin"`** (eliminând definitiv Eroarea 153 cauzată de `<meta name="referrer" content="no-referrer" />`), plus toggle manual `Nativ HD / YouTube`.
  - **Buton Back coborât puțin pe LG Smart TV (`html.smart-tv-mode`)**: adăugat spațiere superioară discretă pe header (`+14px`), bara playerului VOD (`top: 38px`) și bara trailerului (`padding-top: 38px`) exclusiv în modul Smart TV.
- **De ce:** Utilizatorul a raportat Eroarea 153 pe trailere + aspectul slab al playerului de trailer (cu screenshot `The Dog Stars`) și a cerut coborârea ușoară a butonului Back pe LG TV.
- **Fișiere:** `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-11 18:02 — **Card film: buton „Marchează văzut” compact, doar cu iconiță** (`SmartTvLampaViewCore.tsx`)
- **Autor:** Antigravity
- **Ce:** Eliminat textul din butonul `data-vod-watched-btn="true"` din cardul filmului/serialului, transformându-l într-un buton rotund doar cu iconița `CheckCircle2` (`h-9 w-9 sm:h-11 sm:w-12`), aliniat identic cu butoanele `Favorite`, `Dorințe` și `Subtitrări`, păstrând tooltip-ul `title` și `aria-label`.
- **De ce:** Utilizatorul a cerut explicit eliminarea textului din butonul „Marchează ca văzut”.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 17:58 — **Filmio: Resetare automată text la revenirea în Căutare + Listă „Dorințe” (De văzut mai târziu) în Card Film, Postere și Sidebar** (`SmartTvLampaViewCore.tsx`, `SmartTvCatalogSections.tsx`, `smartTvLampaHelpers.ts`, `tv-sync.mjs`, `netlify.toml`, `vite.config.ts`, `tvWishlistSync.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Căutare curată la revenire**: `searchQuery` și `searchResults` se șterg automat când părăsești secțiunea `Căutare`, când apeși iconița `🔍` / `Căutare` din sidebar sau când te întorci în `Căutare` după ce ai deschis/închis un card de film (eliminând lipirea textului vechi precum `Zendayamosqu`), păstrând intactă comanda `onRemoteSearchText` din `/remote`.
  - **Dorințe („De văzut mai târziu” / Watchlist)** izolat complet pe `profileId` și separat de `Favorite`:
    - Adăugat buton dedicat `Dorințe` (`ListPlus` / `ListChecks` în Warm Gold `#E2BE74` când este activ) direct lângă iconița `Favorite` în cardul filmului/serialului (`data-vod-wishlist-btn="true"`) și pe posterele din Home/Catalog (`data-wishlist-btn="true"`).
    - Adăugat intrarea **Dorințe** în sidebar (sub `Favorite`, cu badge de numărare) și secțiunea dedicată `section === 'wishlist'` cu filtrare `Toate / Filme / Seriale`, click direct pe card pentru redare și ștergere rapidă dintr-o atingere.
    - Adăugat sincronizare multi-dispozitiv și persistență locală/cloud `/api/tv-wishlist` (Netlify Blobs `wishlist_v1_${profileId}` cu write-dedupe + tombstones `X-Removed-Vod-Ids`, Vite dev `.tv-wishlist-${profileId}.json`, `localStorage` per profil).
  - Adăugat test unitar în `tests/tvWishlistSync.test.ts`.
- **De ce:** Utilizatorul a cerut curățarea automată a textului vechi la revenirea în Căutare (screenshot `Zendayamosqu`) și adăugarea listei „Dorințe” („De văzut mai târziu”) lângă Favorite pe cardul filmului și în sidebar.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/views/smartTvLampaHelpers.ts`, `netlify/functions/tv-sync.mjs`, `netlify.toml`, `vite.config.ts`, `tests/tvWishlistSync.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 14:38 — **Filmio Remote (`/remote`): Mutat mini-playerul persistent SUS (sticky sub bara de căutare) în modul restrâns al ferestrei** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:** Mutat bara persistentă `Now Playing` (`data-remote-narrow-now-playing="true"`) din zona de jos (deasupra tab-urilor) direct **sus în `<header>` (`sticky top-0`)**, sub bara de căutare, în modul restrâns/mobil (`< lg`), eliberând zona posterelor de jos și adăugând buton direct `Post următor` pentru Radio.
- **De ce:** Utilizatorul a cerut explicit (cu screenshot) ca playerul din modul restrâns să stea sus, nu jos.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 11:32 — **Izolare strictă Home-LAN pentru Surse Audio (Sonos / Devialet ascunse și blocate automat din altă rețea / birou / 4G / Tailscale)** (`audioZonesProtocol.ts`, `audioZonesServer.ts`, `audioZonesClient.ts`, `AudioZonesDrawer.tsx`, `FilmioRemoteView.tsx`, `RemoteFullPlayerModal.tsx`, `audioZonesProtocol.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat funcția pură `isClientOnHomeAudioLan()` în [audioZonesProtocol.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesProtocol.ts) și aplicată direct pe serverul QNAP în [audioZonesServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesServer.ts): expune boxele de acasă (Sonos / Devialet Phantom) **EXCLUSIV** când cererea vine din același `/24` LAN cu QNAP (`192.168.2.x`) sau prin hairpin/Cloudflare cu IP public identic cu WAN-ul de acasă (`82.76.123.80`).
  - Pentru orice cerere din altă rețea (birou, 4G/5G, Tailscale `100.x.x.x`, altă subrețea VPN): `GET /api/audio-zones/list` și `/state` returnează instant `zones: [], remoteNetwork: true`, iar toate rutele de control (`POST /play`, `/transport`, `/volume`, `/group`, etc.) sunt blocate cu **HTTP `403`**.
  - Actualizat [audioZonesClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/audioZonesClient.ts), [AudioZonesDrawer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/hifi/AudioZonesDrawer.tsx), [FilmioRemoteView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/FilmioRemoteView.tsx) și [RemoteFullPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteFullPlayerModal.tsx) să ascundă complet boxele Sonos/Phantom, tab-ul `Surse Audio`, butonul `Boxe` și `Redă Radio pe` când utilizatorul este pe o rețea externă (`remoteNetwork: true`), rămânând doar `Acest dispozitiv` / sursele active.
  - Adăugat test unitar cu 8 scenarii reale în `tests/audioZonesProtocol.test.ts`.
- **De ce:** Utilizatorul a semnalat că pe `https://filmio.my` de la birou (altă rețea fără Sonos/Phantom) încă apăreau boxele audio de acasă venite prin QNAP bridge.
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/FilmioRemoteView.tsx`, `src/components/remote/RemoteFullPlayerModal.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 11:25 — **Curățare selector surse `/remote`: eliminate mesajele „TV nu este deschis” și butoanele offline redundante** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:** Eliminat caseta cu textul „TV-ul (LG Smart TV) nu este deschis acum...”, textul descriptiv lung din starea goală și butoanele punctate `TV · Offline` / `Laptop · Offline`; bara rapidă de comutare apare curat doar când există 2+ dispozitive active simultan.
- **De ce:** Cerință explicită a utilizatorului.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 11:20 — **Fix comutare posturi Radio / Muzică / TV Live din `/remote` (`⏮`/`⏭` în Telecomandă + Mini Player, `deliveredLive` feedback & watchdog SSE)** (`FilmioRemoteView.tsx`, `useFilmioRemoteReceiver.ts`, `SmartTvLampaViewCore.tsx`, `remoteControlClient.ts`, `remoteControlServer.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Conectat butoanele **`⏮` / `⏭`** din Telecomanda principală și din **Mini Player** (`FilmioRemoteView.tsx`) să schimbe direct posturile Radio (`handleStepRadioStation(-1/1)`), piesele Muzică (`music_transport`) și canalele TV Live (`tv_channel_step`) — anterior trimiteau `prev_episode`/`next_episode` sau `seek_by ±30s` care erau ignorate pe Radio!
  - Adăugat `onStepRadioStation` în `useFilmioRemoteReceiver.ts` + `SmartTvLampaViewCore.tsx` ca și comenzile `next_episode`/`prev_episode` să schimbe postul Radio pe dispozitivul țintă.
  - Adăugat feedback clar în `sendCmd` când `deliveredLive === false` (dacă tab-ul sursă de pe Mac/TV și-a pierdut SSE-ul, `/remote` avertizează imediat în loc să afișeze un toast fals de succes).
  - Întărit SSE în `remoteControlServer.ts` (`event: ping` + închidere curată `res.end()` la detach) și `remoteControlClient.ts` (watchdog automat de reconectare SSE + re-conectare la trezirea tab-ului / `online`).
- **De ce:** Utilizatorul a semnalat că de pe `/remote` local (cu sursa Mac selectată) nu i se schimbau posturile/piesele din player.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/services/remoteControlClient.ts`, `src/server/remoteControlServer.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 11:12 — **URGENT P0 Fix izolare strictă cross-device (ZERO pornire accidentală pe Sonos/TV de acasă) + Poză piesă & portret artist live în `/remote`** (`audioZonesClient.ts`, `remoteControlProtocol.ts`, `appleControlCenterHelpers.ts`, `SmartTvLampaViewCore.tsx`, `FilmioRemoteView.tsx`, `RemoteFullPlayerModal.tsx`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza rădăcină dovedită în `filmio.log` pe QNAP (`[AudioZones] Playing "Радио 7 на семи холмах" -> Living Room (192.168.2.17)`)**: `audioZonesClient.ts` persista în `localStorage` (`filmio_active_audio_zone_v2`) boxa Sonos Living Room selectată anterior acasă, iar `FilmioRemoteView.tsx` inițializa `radioOutputZoneId` din acea boxă salvată și pasa `overrideZoneId = undefined` din `Player Mare`, trimițând redarea Radio prin QNAP direct pe Sonos Arc (TV Living Room) de acasă chiar și când utilizatorul era în altă rețea / pe Mac Laptop!
  - **Izolare strictă 6 straturi (zero leak posibil):**
    1. `audioZonesClient.ts`: eliminată persistența în `localStorage` a boxelor hardware externe — fiecare sesiune pornește OBLIGATORIU pe `'local'` (`Acest dispozitiv`).
    2. `FilmioRemoteView.tsx`: `radioOutputZoneId` pornește mereu pe `LOCAL_AUDIO_ZONE_ID`, iar `selectRemoteTargetDevice` (alegerea `TV` sau `Laptop`) dezarmează imediat orice boxă hardware (`LOCAL_AUDIO_ZONE_ID`).
    3. `Player Mare` (`handleStepRadioStation` / `onPickRadioStation`): pasează explicit `hardwareOnlyZoneId || LOCAL_AUDIO_ZONE_ID` (niciodată `undefined`).
    4. `resolveStrictTargetDevice` (`remoteControlProtocol.ts`) + `sendCmd`: când utilizatorul a fixat un dispozitiv (ex. `Mac / Laptop`), nu cade NICIODATĂ tăcut pe alt dispozitiv (ex. `LG Smart TV` de acasă) și nu mai trimite niciodată `targetDeviceId: 'auto'`.
    5. `playingHardwareZone`: nu mai preia tăcut boxe Sonos de acasă neselectate în sesiunea curentă.
    6. Banner vizual explicit de avertizare în `Radio Live` dacă o boxă de acasă este armată manual în sesiunea curentă, cu buton rapid `Revino pe Laptop / TV`.
  - **Poză piesă + portret artist + meta completă în `/remote`**: adăugat `artistAvatarUrl` în `RemoteRadioState`, `SmartTvLampaViewCore.tsx`, `appleControlCenterHelpers.ts` (fallback automat pe poza artistului dacă lipsește coperta piesei), fallback `/api/radio-meta?rawTitle=...` în `FilmioRemoteView.tsx` (pentru orice post care trimite `Artist — Titlu` fără copertă) și afișare portret circular al artistului lângă nume atât în cardul `Now Playing`, cât și în `Player Mare` (`RemoteFullPlayerModal.tsx`).
  - Adăugate 2 teste de regresie în `tests/remoteControl.test.ts` (`resolveStrictTargetDevice` + portret artist/copertă).
- **De ce:** Utilizatorul a raportat că radioul de pe Mac Laptop (din altă rețea) a început să cânte acasă pe sistemul LG TV / Living Room Sonos, și a cerut afișarea pozei piesei / artistului + meta completă în playerul `/remote`.
- **Fișiere:** `src/services/audioZonesClient.ts`, `src/utils/remoteControlProtocol.ts`, `src/utils/appleControlCenterHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/FilmioRemoteView.tsx`, `src/components/remote/RemoteFullPlayerModal.tsx`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 11:04 — **Filmio Remote (`/remote`): Selector rapid de sursă `TV` vs `Laptop` (1-tap bar, header clar, Radio Live & `Player Mare`)** (`FilmioRemoteView.tsx`, `RemoteFullPlayerModal.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat bara rapidă de selecție sursă (`data-remote-source-switcher="true"`) direct deasupra cardului `Now Playing` din `/remote`: afișează cu 1 tap toate dispozitivele conectate sortate determinist (**TV** → **Laptop / Mac** → **iPad** → **Telefon**), cu punct verde pe cele care redau activ și indicator clar `TV · Offline` / `Laptop · Offline` dacă unul dintre ele nu e deschis încă.
  - Persistat alegerea utilizatorului în `localStorage` (`filmio_remote_preferred_device_v1`) ca `/remote` să țină minte dacă vrei să controlezi **TV-ul** sau **Laptopul** chiar și după refresh (cu fallback automat dacă sursa aleasă e offline).
  - Îmbunătățit butonul de sursă din bara de sus (`data-remote-device-picker="true"`) ca să afișeze mereu clar sursa activă (`TV` / `Laptop` pe ferestre înguste + numele complet pe desktop/iPad + badge cu numărul de dispozitive active + săgeată `ChevronDown`).
  - Extins bara `REDĂ RADIO PE` din `Radio Live` să listeze separat fiecare dispozitiv conectat (**LG Smart TV**, **Mac / Laptop**, etc.) lângă boxele **Sonos** și **Devialet**.
  - Făcut clickabil pill-ul dispozitivului de sus din `Player Mare` (`RemoteFullPlayerModal.tsx`, cu z-index `z-[70]` pe sheet-uri) + buton direct `Deschide Filmio pe Laptop` (în filă nouă) în sheet-ul `Alege sursa · TV sau Laptop`.
- **De ce:** Utilizatorul a cerut să poată alege clar și rapid sursa controlată din `/remote` (**TV** sau **Laptop**).
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/components/remote/RemoteFullPlayerModal.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 10:56 — **Fix actualizare live piese Radio pe `/remote` & tab în fundal (stop blocaj pe prima piesă)** (`useAudioPlayer.ts`, `useFilmioRemoteReceiver.ts`, `appleControlCenterHelpers.ts`, `FilmioRemoteView.tsx`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **Cauza 1 (`useAudioPlayer.ts`)**: `fetchMetadata()` oprea complet polling-ul `/api/radio-meta` când tab-ul playerului trecea în fundal (`document.visibilityState === 'hidden'`), blocând postul pe prima piesă redată imediat ce utilizatorul trecea în fereastra PWA `/remote` sau alt tab. Acum metadata continuă să se actualizeze cât timp `playerStatus === 'playing'`, rutată direct prin bridge-ul local QNAP la `20s` pe LAN (`60s` pe Cloud).
  - **Cauza 2 (`useFilmioRemoteReceiver.ts`)**: `keepAliveTimer` (65s) păstrează înregistrarea activă și pentru tab-uri în fundal care redau activ Radio/Muzică/VOD, iar `stateTriggerKey` include și `radTitle`, `radArtist`, `musTitle`.
  - **Cauza 3 (`FilmioRemoteView.tsx` + `appleControlCenterHelpers.ts`)**: corectat cheia de răspuns batch `/api/radio-meta` (`metaJson.tracks` în loc de `metaJson.results` care lăsa `radioNowPlayingMap` gol!) și adăugat un poller live dedicat pe `/remote` (`mergeLiveRadioTrackState`, `20s` LAN / `60s` Cloud) pentru postul Radio activ, care actualizează automat titlul piesei, artistul, albumul și coperta HD chiar și când tab-ul sursă e în fundal sau radio rulează direct pe Sonos/Devialet (fără a suprascrie niciodată un push mai nou venit de pe TV).
  - Adăugat test unitar dedicat pentru `mergeLiveRadioTrackState` în `tests/remoteControl.test.ts`.
- **De ce:** Utilizatorul a raportat că pe `/remote` se afișa doar prima piesă și nu se mai actualiza la schimbarea pieselor pe radio.
- **Fișiere:** `src/hooks/useAudioPlayer.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/utils/appleControlCenterHelpers.ts`, `src/views/FilmioRemoteView.tsx`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 10:48 — **Redesign complet `Player Mare` Radio (TV/Web) + `Player Mare` nou pe `/remote` la click pe poză/card** (`SmartTvDrawersAndModals.tsx`, `RemoteFullPlayerModal.tsx`, `FilmioRemoteView.tsx`, `remoteControlProtocol.ts`, `SmartTvLampaViewCore.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Refăcut integral `Player Mare` Radio (`data-tv-radio-full-player="true"` în `SmartTvDrawersAndModals.tsx`) în stil editorial Obsidian (`#06070A`) & Warm Gold (`#E2BE74`): fundal full-bleed blurat din copertă, bară superioară curată (`Înapoi`, pill discret post activ, inimioară roșie plină `♥` Favorite cu deduplicare `isSameRadioStation`, Reload, PiP), o singură copertă sculpturală (`240–340px`) cu badge logo post în colț, tipografie clară Titlu / Artist / Album, mini-egalizator fin de 5 bare, controale `⏮` · Warm Gold `▶/⏸` · `⏭`, slider interactiv de Volum + Mut și bandă inferioară rapidă de schimbare posturi (eliminând cele 3 imagini duplicate și cele 20 de bare galbene vechi).
  - Creat [RemoteFullPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteFullPlayerModal.tsx) (`data-remote-full-player="true"`, randat prin `createPortal` în `document.body` pentru contrast Obsidian impecabil indiferent de tema Light/Dark a `/remote`): player full-screen editorial pentru Radio, Muzică, TV Live și VOD cu copertă mare (`244–330px`), badge post în colț, inimioară roșie plină sincronizată pe profil (`/api/tv-radio-favorites` + `isSameRadioStation`), buton `Surse Audio`, bară de progres/seek live, transport `Prev/Play-Pause/Next/Stop`, control volum TV sau slider boxă Sonos/Devialet și listă rapidă de posturi favorite jos.
  - Conectat deschiderea `Player Mare` în `FilmioRemoteView.tsx` la click pe poza/cardul `Now Playing` (Radio, Muzică, TV Live, poster VOD — păstrând click-ul pe titlul VOD pentru `Detalii & Episoade`), pe bara persistentă îngustă (`data-remote-narrow-now-playing`) și pe dock-ul flotant desktop/iPad, plus adăugat `streamUrl` în `RemoteRadioState` (`remoteControlProtocol.ts` + `SmartTvLampaViewCore.tsx`) pentru deduplicare exactă și la Favorite din `/remote`.
- **De ce:** Utilizatorul a cerut rearanjarea completă a `Player Mare` (care arăta încărcat/dezordonat) și deschiderea unui `Player Mare` dedicat pe `/remote` la click pe poză sau pe player.
- **Fișiere:** `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/components/remote/RemoteFullPlayerModal.tsx`, `src/views/FilmioRemoteView.tsx`, `src/utils/remoteControlProtocol.ts`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 10:34 — **Radio Favorite: Deduplicare strictă (zero dubluri pe mirror/UUID diferit) & inimioară roșie plină sincronizată în toate playerele Radio** (`radioStationMatch.ts`, `useRadioStore.ts`, `SmartTvCatalogSections.tsx`, `SmartTvDrawersAndModals.tsx`, `ExpandedPlayer.tsx`, `RadioPipPlayer.tsx`, `MiniPlayer.tsx`, `StationCard.tsx`, `radioStationMatch.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Creat [radioStationMatch.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/radioStationMatch.ts) (`normalizeRadioStreamKey`, `extractRadioStationNameKeys`, `isSameRadioStation`, `dedupeRadioFavoriteStations`): recunoaște același post indiferent de `stationuuid` diferit (RadioBrowser vs Favorite implicite vs Remote), extensii `.mp3`/`.aacp`/`.m3u8`, porturi `:443`, noduri `edge76`/`edge126`, sufixe de țară (`Kiss FM Romania` ↔ `Kiss FM`) sau aliasuri între paranteze (`Европа Плюс (Europa Plus)` ↔ `Europa Plus`), păstrând strict distincte sub-canalele (`RMC Hits` vs `RMC 80` vs `RMC Italia`).
  - Integrat deduplicarea în `src/store/useRadioStore.ts` (`toggleFavorite`, `readProfileRadioFavsFromLocalStorage`, `syncRadioFavoritesWithServer`) astfel încât un post deja în Favorite să nu mai poată fi adăugat a doua oară.
  - Actualizat toate cele 6 componente de player/card Radio (`SmartTvCatalogSections.tsx`, `SmartTvDrawersAndModals.tsx`, `ExpandedPlayer.tsx`, `RadioPipPlayer.tsx`, `MiniPlayer.tsx`, `StationCard.tsx`) să folosească `isSameRadioStation(...)` și să afișeze **inimioară roșie plină (`fill-rose-500 text-rose-500`)** când postul este deja la Favorite.
  - Adăugat 4 teste unitare dedicate în `tests/radioStationMatch.test.ts`.
- **De ce:** Utilizatorul a semnalat că posturile radio deja aflate în Favorite apăreau cu inimioara goală în player și puteau fi adăugate din nou (duplicate).
- **Fișiere:** `src/utils/radioStationMatch.ts`, `src/store/useRadioStore.ts`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/components/player/ExpandedPlayer.tsx`, `src/components/player/RadioPipPlayer.tsx`, `src/components/player/MiniPlayer.tsx`, `src/components/stations/StationCard.tsx`, `tests/radioStationMatch.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 10:28 — **Filmio Remote (`/remote`): Mini-Bară Player persistentă mereu vizibilă și în fereastră îngustă / mobil deasupra barei de navigare** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat bara flotantă Liquid Glass **`Now Playing` persistentă** (`data-remote-narrow-now-playing="true"`) direct deasupra meniului de jos pe ferestre înguste (PWA Mac restrâns la maxim, iPhone, iPad Portrait) ori de câte ori utilizatorul navighează în `Continuă`, `Caută`, `TV & Radio` sau orice catalog.
  - Afișează mereu coperta/posterul (`44×44px`), titlul piesei/filmului, artistul/timpul, bară fină de progres Warm Gold jos și controale directe (`Play/Pauză`, `±15s` / `Next` / `Stop`), iar click pe titlu/copertă deschide imediat playerul complet (`Telecomandă`), cu `paddingBottom` ajustat pe `<main>` ca ultimele elemente din listă să nu fie acoperite.
- **De ce:** Utilizatorul a cerut ca playerul să rămână mereu vizibil chiar și când fereastra `/remote` este restrânsă la maxim și navighează în Radio/TV/Cataloage.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 10:22 — **Filmio Remote (`/remote`): Info piesă + Poză copertă live în player pentru Radio și Muzică (Hero Card, Mini Player, Dock & Apple Control Center)** (`remoteControlProtocol.ts`, `SmartTvLampaViewCore.tsx`, `useFilmioRemoteReceiver.ts`, `appleControlCenterHelpers.ts`, `useAppleControlCenterBridge.ts`, `FilmioRemoteView.tsx`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Extins `RemoteRadioState` și telemetria TV (`SmartTvLampaViewCore.tsx` + `useFilmioRemoteReceiver.ts`) cu `trackTitle`, `trackArtist`, `album` și `artwork` (poza reală a piesei de pe radio) + trigger SSE imediat la actualizarea coperții/duratei.
  - Adăugat `resolveRadioTrackDisplay()` în `src/utils/appleControlCenterHelpers.ts` (prioritate copertă + titlu/artist piesă reală, fallback curat `Artist — Titlu`, plus sincronizare reală durată/poziție Muzică & copertă Radio în Panoul de Control Apple + Prev/Next piesă).
  - Modernizat cardul **Now Playing**, **Mini Player-ul detașabil** și **Dock-ul flotant** din `src/views/FilmioRemoteView.tsx`: copertă pătrată mare (`112–132px`) cu glow ambiental pe card, badge discret cu logo-ul postului radio în colț când există copertă de piesă, titlu/artist/album, bară de progres live cu timp scurs/rămas pentru Muzică, plus fallback automat din boxele Hi-Fi (`Sonos`/`Devialet`) când TV-ul e în standby.
  - Adăugat teste unitare dedicate în `tests/remoteControl.test.ts` (`113/113` teste).
- **De ce:** Utilizatorul a cerut ca pe `/remote` să apară în player informațiile muzicale cu poză (copertă piesă) atât pentru Radio, cât și pentru Muzică.
- **Fișiere:** `src/utils/remoteControlProtocol.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/utils/appleControlCenterHelpers.ts`, `src/hooks/useAppleControlCenterBridge.ts`, `src/views/FilmioRemoteView.tsx`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 10:15 — **Filmio TV/Web Header: Ascundere mini-player duplicat din header pe paginile `Radio` și `Muzică`** (`SmartTvLampaViewCore.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Condiționat randarea mini-player-ului **Radio** din header (`currentStation && (section !== 'radio' || Boolean(activeVodItem))`) și a mini-player-ului **Muzică** (`!currentStation && currentMusicTrack && (section !== 'music' || Boolean(activeVodItem))`), astfel încât să nu se mai dubleze peste playerul dedicat din paginile **Radio** și **Muzică**, păstrându-le vizibile când navighezi în celelalte secțiuni (Acasă, Filme, Seriale etc.).
- **De ce:** Utilizatorul a semnalat că pe pagina de Radio (și Muzică) playerul din header se dubla inutil cu playerul deja prezent în pagină.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-11 10:11 — **Remote → TV: Deschidere automată pagină `Radio` / `Muzică` la pornirea redării din telecomandă** (`SmartTvLampaViewCore.tsx`, `useFilmioRemoteReceiver.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Actualizat `onPlayRadioStation` și `onPlayMusicTrack` din `src/views/SmartTvLampaViewCore.tsx` să închidă eventualul card/player VOD activ și să navigheze automat TV-ul direct pe pagina **`Radio`** (`setSection('radio')`), respectiv **`Muzică`** (`setSection('music')` + `filmio:open-music-song-view`), în loc să pornească sunetul doar în fundal.
  - Adăugat în `src/hooks/useFilmioRemoteReceiver.ts` închiderea automată a playerului VOD / TV Live la `play_music_track` + toast de confirmare pe TV.
- **De ce:** Utilizatorul a semnalat că la alegerea unui post de radio sau a unei piese din telecomandă, redarea pornea doar în fundal fără a duce TV-ul pe pagina de Radio / Muzică.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/hooks/useFilmioRemoteReceiver.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-11 09:56 — **Filmio Remote (`/remote`): Ascundere discretă `Cinema 18+` & `Klubnichka` în submeniul restrâns `Altele`** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Înlocuit secțiunea vizibilă `Separat` (`Cinema 18+` / `Klubnichka`) din sidebar-ul `/remote` cu un singur element discret, restrâns implicit: **`Altele`** (`isOthersMenuOpen = false`, fără badge-uri `18+`/`4K` la vedere).
  - La click pe **`Altele`** se extind `Cinema 18+` și `Klubnichka` (doar pentru profilurile autorizate), iar la schimbarea tab-ului sau a profilului submeniul se pliază automat la loc.
- **De ce:** Utilizatorul a cerut ca `Cinema 18+` și `Klubnichka` să fie ascunse discret în categoria `Altele` pe `/remote`.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-10 23:00 — **Filmio Remote (`/remote`): Mutat controlul Apple Control Center în iconiță compactă lângă Mini Player (eliminat rândul de jos din card)** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Eliminat bara/rândul întreg de jos din cardul Now Playing și mutat comutatorul Apple Control Center (`Airplay` `44×44px` cu punct verde luminos când e `ON`, auriu în `AUTO`, estompat în `OFF`) ca iconiță compactă direct lângă butonul **Mini Player** în colțul dreapta-sus al cardului (`top-4 right-4`), fără a consuma spațiu vertical suplimentar.
- **De ce:** Utilizatorul a cerut ca butonul Apple Control Center să fie o iconiță compactă lângă Mini Player, fără să ocupe un rând întreg pe card.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-10 22:55 — **Filmio Remote (`/remote`): Bară de căutare conținut direct în bara de sus (`<header>`)** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat bara de căutare persistentă în bara Liquid Glass de sus din `src/views/FilmioRemoteView.tsx`: centrată inline pe iPad & Desktop (`>= 640px`, `text-[16px]` anti-zoom Safari) și pill compact dedicat în `<header>` pe iPhone (`< 640px`), cu suport complet Obsidian Dark + Light Mode.
  - Legat direct la căutarea unificată de conținut (potriviri instant din Biblioteca proprie + Kinopoisk + Cinemeta Filme/Seriale + iEdem/Kinozal RU + FileList local), eliminând bara dublată din tab-ul `Caută & Catalog` și restaurând automat tab-ul anterior la ștergerea căutării (`X` / `Escape`).
  - Click pe orice rezultat deschide cardul complet de detalii (`RemoteVodDetailModal`) fără să întrerupă redarea de pe TV.
- **De ce:** Utilizatorul a cerut o bară de căutare conținut direct în bara de sus din `/remote`.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-10 22:48 — **Filmio Remote (`/remote`): Activare automată Panou de Control Apple & Lock Screen la prima atingere oriunde în pagină** (`appleControlCenterHelpers.ts`, `useAppleControlCenterBridge.ts`, `FilmioRemoteView.tsx`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat preferința persistentă `filmio_apple_cc_auto_v1` (`readAppleControlCenterAutoPref` / `writeAppleControlCenterAutoPref` în `src/utils/appleControlCenterHelpers.ts`, implicit `true` = Auto-activat).
  - Extins `src/hooks/useAppleControlCenterBridge.ts` să încerce automat o dată la apariția redării pe TV și să armeze un listener global pasiv (`touchend` / `click` / `keydown` în faza capture) care deblochează sincron sesiunea audio iPadOS/iOS Safari la **orice primă atingere oriunde în `/remote`**, fără să mai fie nevoie de apăsarea dedicată pe butonul din card.
  - Păstrat controlul explicit pe card cu 3 stări clare (`ON`, `AUTO`, `OFF`): oprirea manuală (`OFF`) se salvează în `localStorage` și dezactivează auto-activarea până la reactivarea explicită; întreruperile externe (Spotify/YouTube/apel) nu fură focusul în fundal.
  - Adăugat test unitar dedicat în `tests/remoteControl.test.ts`.
- **De ce:** Utilizatorul a întrebat de ce Panoul de Control Apple apărea doar după apăsarea butonului din card și a vrut activare automată (respectând restricția Apple WebKit de autoplay până la primul gest tactil).
- **Fișiere:** `src/utils/appleControlCenterHelpers.ts`, `src/hooks/useAppleControlCenterBridge.ts`, `src/views/FilmioRemoteView.tsx`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-10 22:18 — **Filmio Remote (`/remote`): Panou de Control Apple & Lock Screen (`Media Session API` opt-in ON/OFF)** (`appleControlCenterHelpers.ts`, `useAppleControlCenterBridge.ts`, `FilmioRemoteView.tsx`, `remoteControl.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Creat `src/utils/appleControlCenterHelpers.ts` + `public/audio/remote-keepalive.m4a` (AAC 44.1 kHz stereo silențios `-90 dBFS`, codat nativ Apple CoreAudio) + suport HTTP `206 Partial Content` (`Accept-Ranges: bytes` + MIME `.m4a/.mp3/.wav`) în `server/stream-server.ts`, plus `src/hooks/useAppleControlCenterBridge.ts` cu element `<audio>` montat real în DOM (preloaded, `volume=1.0`, `navigator.audioSession.type='playback'`, re-aplicare `navigator.mediaSession` după evenimentul `playing` și loop seamless înainte de EOF — eliminând blocajele WebKit pe iPadOS/iOS Safari).
  - Adăugat butonul dedicat **`Panou Control Apple & Lock Screen` (`ON` / `OFF`)** pe cardul Now Playing din `src/views/FilmioRemoteView.tsx` (activat sincron la tap, compatibil iOS/iPadOS Safari PWA, Apple Watch, macOS Now Playing și AirPods).
  - Adăugat teste unitare în `tests/remoteControl.test.ts` (`111/111` teste).
- **De ce:** Utilizatorul a cerut ca redarea controlată prin `/remote` să apară în Panoul de Control Apple / Lock Screen cu buton dedicat ON/OFF.
- **Fișiere:** `src/utils/appleControlCenterHelpers.ts`, `src/hooks/useAppleControlCenterBridge.ts`, `src/views/FilmioRemoteView.tsx`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-10 21:55 — **Filmio Remote (`/remote`): Card Now Playing & Bară Progres mărite pe Mobil/iPad + Detalii Film/Serial + Cataloage navigabile cu Căutare în Sidebar** (`RemoteVodDetailModal.tsx`, `RemoteCatalogBrowser.tsx`, `FilmioRemoteView.tsx`, `index.css`)
- **Autor:** Antigravity
- **Ce:**
  - Mărit substanțial cardul **Now Playing** pe Mobil, iPad și Desktop (poster `106×158` mobil/desktop / `122×182` iPad, titlu `24–28px`, padding generos `p-6 sm:p-7`, glow ambiental de fundal și coloană Telecomandă lărgită `432–456px`) și **bara de progres / scrubber** (`.filmio-remote-scrubber` `14–16px` grosime, thumb `26px` auriu, timpi `15–16px`), plus barele top/bottom mai confortabile.
  - Compactat cardul de glisare **Touchpad / Săgeți** (`h-44` → `h-28`, `p-3`, D-pad `h-11` cu ținte tactile `>= 44px`) pentru a echilibra vizual deck-ul telecomenzii sub cardul mare Now Playing.
  - Făcut cardul **Now Playing** (și Mini-Dock-ul de jos) **clicabil** pentru a deschide instant cardul complet de detalii al filmului/serialului activ.
  - Creat [RemoteVodDetailModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteVodDetailModal.tsx): modal bogat de detalii (`overflow-x-hidden` fără scroll orizontal, backdrop, poster, notă IMDb, an, durată, acordeon restrâns implicit **Despre titlu & Distribuție** cu preview de 1 linie și extindere la click, buton **Favorite**, selector complet de **Sezoane & Episoade** cu click direct pe cardul episodului fără buton Play redundant, marcaje **`✓ Vizionat`** și bare de progres per episod sincronizate din `episodeProgressMap` + thumbnail fix `114×64`, și CTA explicit **`Redă pe TV`** / **`Continuă Sx:Ey`**). Sincronizat și cu sheet-ul `Episoade` din `FilmioRemoteView.tsx`.
  - Creat [RemoteCatalogBrowser.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/remote/RemoteCatalogBrowser.tsx): toate categoriile din Sidebar (**Acasă**, **Filme**, **Top IMDb**, **Seriale**, **4K UHD**, **Kinozal RU**, **Emisiuni RU**) se deschid acum ca pagini reale de catalog cu **bară de căutare**, filtre de gen/rețea și grid de postere în `/remote`, fără să întrerupă TV-ul.
  - Flux **Detalii înainte de Play** în toată aplicația `/remote` (Sidebar, Căutare, Cinema 18+, Bibliotecă, Now Playing): click pe orice titlu deschide întâi cardul de detalii; redarea pe TV pornește **exclusiv** la apăsarea explicită a butonului **`Redă pe TV`** (sau a unui episod / butonului explicit `▶`).
- **De ce:** Utilizatorul a cerut cardul și status bar-ul mai mari pe mobil/iPad, deschiderea cardului filmului/serialului la click pe Now Playing, și navigare/căutare prin sidebar cu vizualizarea detaliilor înainte de a decide pornirea redării pe TV.
- **Fișiere:** `src/components/remote/RemoteVodDetailModal.tsx`, `src/components/remote/RemoteCatalogBrowser.tsx`, `src/views/FilmioRemoteView.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-10 17:34 — **Curățare placeholder-uri bare de căutare în Filmio Remote** (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:** Eliminat exemplele aglomerate (`(ex: Innocent, Kstati)...`, `(ex: Love, Spartacus...)`, `(ex: 4k, sensual...)`, `Ex: Полярный...`) din toate barele de căutare din `src/views/FilmioRemoteView.tsx`, lăsând placeholder-uri curate în stil Apple HIG (`Caută`, `Caută filme, seriale...`, `Caută pe TV...`).
- **De ce:** Utilizatorul a cerut eliminarea textului urât din bara de căutare.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-10 17:28 — **PWA Installabilitate nativă completă pentru Filmio Hi-Fi & Filmio Remote** (izolare SW `/remote`, subdomenii dedicate `hifi.filmio.my` & `remote.filmio.my`, buton nativ `Instalează`) (`sw.js`, `main.tsx`, `App.tsx`, `index.html`, `vite.config.ts`, `netlify.toml`, `_ssrfGuard.mjs`, `usePwaInstallPrompt.ts`, `FilmioRemoteView.tsx`, `HiFiRoonView.tsx`, `hifi-app-manifest.webmanifest`, `remote-app-manifest.webmanifest`)
- **Autor:** Antigravity
- **Ce:**
  - Izolat cache-ul de navigare `/remote` în `public/sw.js` (`aether-radio-v81`, separat de `/index.html` și `/hifi`), astfel încât navigarea pe `/remote` să nu mai suprascrie shell-ul offline Filmio și să treacă curat criteriile PWA.
  - Extins înregistrarea Service Worker în `src/main.tsx` pentru `/remote`, `hifi.filmio.my` și `remote.filmio.my`.
  - Adăugat manifesturi root-scoped dedicate (`public/hifi-app-manifest.webmanifest` și `public/remote-app-manifest.webmanifest`), generare statică `dist/hifi-app/index.html` & `dist/remote-app/index.html` în `vite.config.ts`, routing dedicat pe subdomenii în `netlify.toml`, `src/App.tsx`, `index.html` și `netlify/functions/_ssrfGuard.mjs` — eliminând complet coliziunea Chrome `scope: "/"` când `Filmio` (`https://filmio.my`) este deja instalat.
  - Creat hook-ul `src/hooks/usePwaInstallPrompt.ts` și adăugat buton nativ `Instalează` (1-click `beforeinstallprompt`) în barele de sus din `FilmioRemoteView.tsx` și `HiFiRoonView.tsx` (alături de iconița nativă de instalare din bara de adrese Chrome).
- **De ce:** Utilizatorul a semnalat că iconița nativă de instalare Chrome apare pentru Filmio, dar lipsește pentru Remote și Hi-Fi (cauzată de accesul pe `http://192.168.2.92:8769` fără HTTPS + coliziunea Chrome nested-scope când `filmio.my` cu `scope: "/"` este deja instalat + lipsa izolării `/remote` în `sw.js`).
- **Fișiere:** `public/hifi-app-manifest.webmanifest`, `public/remote-app-manifest.webmanifest`, `public/sw.js`, `src/hooks/usePwaInstallPrompt.ts`, `src/main.tsx`, `src/App.tsx`, `src/views/FilmioRemoteView.tsx`, `src/views/HiFiRoonView.tsx`, `index.html`, `vite.config.ts`, `netlify.toml`, `netlify/functions/_ssrfGuard.mjs`, `.agents/CHANGELOG.md`

---

### 2026-12-10 17:12 — **Filmio Remote (`/remote`): Mini Player Detașabil** (plutitor drag-and-drop + fereastră separată Always-on-Top / `/remote?mini=1`) (`FilmioRemoteView.tsx`, `index.css`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat **Mini Player Detașabil** în `src/views/FilmioRemoteView.tsx`: butonul **`Mini Player` (`PictureInPicture2`)** din bara de sus și din cardul Now Playing deschide direct **fereastră separată detașabilă în afara paginii** (Document Picture-in-Picture *Always-on-Top* pe HTTPS Chrome/Edge/Arc, fereastră Popup dedicată `/remote?mini=1` pe HTTP LAN / Safari desktop, cu fallback plutitor drag-and-drop doar pe mobil/iPad PWA unde OS-ul blochează ferestre popup).
  - Adăugat suport Light Mode pentru `[data-mini-remote-card="true"]` în `src/index.css`.
- **De ce:** Utilizatorul a cerut un mini player detașabil pentru `/remote` (pentru control rapid fără să țină ocupată toată pagina).
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-10 17:04 — **AirPlay 2 Multi-Room Sync PTP (Devialet Phantom + Sonos simultan)** nativ pe QNAP (`airplaySyncEngine.ts`, `audioZonesProtocol.ts`, `audioZonesServer.ts`, `audioZonesClient.ts`, `AudioZonesDrawer.tsx`, `FilmioRemoteView.tsx`, `audioZonesProtocol.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Instalat nativ pe QNAP (`/share/CACHEDEV6_DATA/filmio-native/bin/cliairplay-run` cu runtime glibc 2.36 izolat în `bin/lib/`, zero Docker / zero modificări OS) binarul **`cliairplay v0.5.24`** (`music-assistant/airplay-cli`) cu ceas comun **IEEE 1588 gPTP Grandmaster** (UDP 319/320 + `/dev/shm/cliairplay-ptp`), verificat live pe **`Phantom Ultimate 108 dB` (`192.168.2.96`) + `Sonos` (`192.168.2.19`)** cu același `START_UNIX_MS` la milisecundă.
  - Creat motorul dedicat `src/server/airplaySyncEngine.ts`: pornește/oprește automat `--ptp-daemon`, face fan-out PCM `44.1 kHz / 16-bit` dintr-un singur FFmpeg către toate boxele din grup (cu backpressure și guard anti-blocare), suportă `VOLUME`, `MUTE`, `PAUSE`, `PLAY`, `STOP`, `SEEK`, scoatere live din grup (`removeAirPlaySyncMember`) și auto-next în coada Hi-Fi.
  - Adăugat `computeAirPlaySyncGroupMutation()` și `buildAirPlaySyncSignalPath()` în `src/server/audioZonesProtocol.ts` + teste TDD în `tests/audioZonesProtocol.test.ts` (`109/109` teste trecute).
  - Integrat în `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/components/hifi/AudioZonesDrawer.tsx` și `src/views/FilmioRemoteView.tsx`:
    - Cardul **`Phantom Ultimate 108 dB`** are acum buton direct **`Grupează`** (și **`Separă`**) pentru grupare sincronizată **AirPlay 2 PTP** cu orice boxă **Sonos** (`Living Room`, `Living Room 2`, `Roam 2`) pentru **Muzică Hi-Fi** și **Radio Live**, fără să afecteze gruparea nativă Sonos pentru TV HDMI eARC.
    - În `/remote → Radio Live` apare chip-ul **`Grup Sync (N boxe)`** când grupul AirPlay 2 este activ, pornind instant postul radio sincronizat pe **Phantom + Sonos**.
- **De ce:** Utilizatorul a cerut o soluție reală prin rețea pentru a grupa și **Devialet Phantom Ultimate 108 dB** împreună cu boxele **Sonos**.
- **Fișiere:** `src/server/airplaySyncEngine.ts`, `src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-10 16:45 — **Devialet Phantom (`Optical` / `Bluetooth`)** + **Radio Live direct pe Phantom / Sonos** din `/remote` (inclusiv transcodare automată HLS `.m3u8` / `.aacp`) (`audioZonesProtocol.ts`, `audioZonesServer.ts`, `audioZonesClient.ts`, `AudioZonesDrawer.tsx`, `FilmioRemoteView.tsx`, `audioZonesProtocol.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat în `src/server/audioZonesProtocol.ts` câmpul `devialetSourceType`, plus helper-ele testate unitar `isHlsRadioStreamUrl()` și `formatDevialetSourceLabel()` + teste TDD în `tests/audioZonesProtocol.test.ts` (`108/108` teste trecute).
  - Extins `src/server/audioZonesServer.ts`:
    - `probeDevialetDos2()` și `hydrateZoneLiveState()` citesc intrarea activă DOS2 (`optical`, `bluetooth`, `upnp`, `airplay2` etc.) de pe Devialet Phantom (`192.168.2.96`).
    - `POST /api/audio-zones/devialet-settings` suportă acum comutarea reală a intrărilor **`optical`** și **`bluetooth`** via DOS2 IP Control (`POST /ipcontrol/v1/groups/current/sources/{sourceId}/playback/play`).
    - Stream-ul `radio-proxy` transcodează automat posturile HLS `.m3u8` (ex. `Radio ZU`) și `AAC+` (ex. `Kiss FM`, `Europa FM`) prin FFmpeg în `audio/mpeg` 256k stereo pentru compatibilitate 100% pe **Devialet Phantom** și **Sonos**, păstrând passthrough zero-CPU pentru Icecast MP3.
  - Adăugat `setDevialetSource()` în `src/services/audioZonesClient.ts` și controalele rapide Apple HIG **`Optical`**, **`Bluetooth`** și **`Night`** + eticheta intrării active pe cardul Phantom din `src/components/hifi/AudioZonesDrawer.tsx`.
  - Legat **Radio Live** din `src/views/FilmioRemoteView.tsx` direct pe **Phantom Ultimate 108 dB** / **Sonos** (sau **Smart TV**): bară **`Redă Radio pe`** cu chip-uri pentru TV și toate boxele LAN online, mini-bară live Play/Pause/Stop pentru Radio pe boxă și transfer automat de post la schimbarea boxei.
- **De ce:** Utilizatorul a cerut atât comutarea intrărilor (`Optical` / `Bluetooth`) pe cardul **Devialet Phantom**, cât și redarea **Radio Live** direct pe **Phantom / Sonos** din `/remote`.
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-10 16:30 — Fix grupare multi-room Sonos (`Roam 2` + `Living Room` TV HDMI eARC) din `/remote` și Hi-Fi (`audioZonesProtocol.ts`, `audioZonesServer.ts`, `AudioZonesDrawer.tsx`, `FilmioRemoteView.tsx`, `audioZonesProtocol.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat helper-ul pur și testat unitar `resolveSonosGroupHost()` în `src/server/audioZonesProtocol.ts` + test TDD în `tests/audioZonesProtocol.test.ts` (`107/107` teste trecute): prioritate strictă pentru coordonatorul Sonos care **redă activ (`PLAYING`)** (ex. `Living Room` Sonos Arc pe TV HDMI eARC), astfel încât selectarea unei boxe oprite (`Roam 2`) să nu mai deturneze niciodată grupul către boxa fără sunet.
  - Actualizat `src/components/hifi/AudioZonesDrawer.tsx` să folosească `resolveSonosGroupHost()` atât pentru butonul **`Grupează`** de pe fiecare boxă cât și pentru **`Grupează toate`**, să afișeze `· Grup cu Living Room` pentru membrii grupați și să raporteze erorile de grupare vizibil.
  - Îmbunătățit `src/server/audioZonesServer.ts`: propagă `transportState` (`PLAYING` → `● Redă`) de la coordonator către membrii grupați Sonos și adaugă settle-wait (`450ms` + retry `650ms`) după `SetAVTransportURI(x-rincon:...)` / `BecomeCoordinatorOfStandaloneGroup` în `POST /api/audio-zones/group` pentru ca mesh-ul Sonos S2 (inclusiv `Roam 2` pe Wi-Fi) să returneze instant topologia actualizată.
  - Actualizat `handleSelectAudioZone()` din `src/views/FilmioRemoteView.tsx`: atunci când TV-ul redă film/serial/TV Live prin Sonos (`Living Room`), atingerea directă a unei alte boxe Sonos (`Roam 2` / `Living Room 2`) o grupează automat în grupul activ (`Living Room`) ca sunetul TV să pornească instant și pe ea; pentru Devialet în timpul TV HDMI afișează mesaj onest că e activ pentru Hi-Fi / Radio.
- **De ce:** Când utilizatorul a apăsat pe `Roam 2` în `/remote` în timp ce TV-ul reda prin `Living Room` (Sonos Arc HDMI eARC), `Roam 2` devenea `activeZoneId` (STOPPED), luând rolul de `groupHost` și fără să grupeze `Roam 2` în `Living Room`, deci sunetul rămânea doar pe `Living Room`.
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/services/audioZonesClient.ts`, `src/server/audioZonesServer.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/FilmioRemoteView.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-10 16:22 — Filmio Remote (`/remote`): **Surse Audio & Scanare rețea LAN** (paritate completă cu Filmio Hi-Fi) + reparare live `The Innocent` (`S4E1` → `S1E7 @ 10:23`) (`FilmioRemoteView.tsx`, `remoteControlProtocol.ts`, `useFilmioRemoteReceiver.ts`, `SmartTvLampaViewCore.tsx`, `index.css`)
- **Autor:** Antigravity
- **Ce:**
  - Integrat complet modulul Hi-Fi **Surse Audio & Scanare rețea LAN** (`useAudioZones`, `AudioZonesListPanel`, `AudioZonesModal` din `src/components/hifi/AudioZonesDrawer.tsx`) direct în `src/views/FilmioRemoteView.tsx`:
    - Buton 1-tap **`Boxe (N)` / `Surse Audio`** în bara de sus a `/remote` (deschide sheet-ul complet **Ieșire audio** cu status `QNAP Core`, buton **`Scanează rețeaua`** pentru Sonos / Devialet / UPnP, **`Grupează toate`** / **`Grupează`** / **`Separă`**, **Devialet Night Mode**, **`+ Adaugă boxă după IP…`**, volum cu `-` / slider / `+` / Mute, **Cale semnal** live și shortcut **`Deschide Hi-Fi`**).
    - Panou complet inline **`Surse Audio`** disponibil direct și din Sidebar (`Live & Audio → Surse Audio`) și din sub-tab-ul `TV Live & Radio → Surse Audio (N)`.
  - Adăugat comanda remote `'select_audio_zone'` end-to-end (`src/utils/remoteControlProtocol.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/views/SmartTvLampaViewCore.tsx`), astfel încât selecția unei boxe din `/remote` sincronizează și ieșirea audio activă pe TV / Hi-Fi.
  - Adăugat stiluri Apple HIG Light Mode pentru panoul/modalul de zone audio în `src/index.css` sub `.filmio-remote-root[data-remote-theme="light"]`.
  - Curățat definitiv intrarea coruptă `S4E1` de pe **`The Innocent` (`tt10147644`)** live atât în Netlify Cloud cât și pe QNAP (`DELETE` + `POST` cu cheile reale `S1E1..S1E7`, restaurat la **`S1:E7 · 10:23`**).
  - Deploy curat pe QNAP (`dist/` fără `._*`) și verificat vizual cu Playwright pe `iPad 1180×820` (Dark & Light) și `iPhone 390×844` (`4` boxe LAN descoperite live: `Phantom Ultimate 108 dB`, `Living Room`, `Living Room 2`, `Roam 2`; `/api/audio-zones/list?refresh=1` `200 OK`; `0` erori consolă; `0px` overflow; `The Innocent` afișat `S1:E7 · 10:23`).
- **De ce:** Utilizatorul a cerut surse audio și scanare de rețea în `/remote` la fel ca în Filmio Hi-Fi, precum și dispariția definitivă a `S4:E1` de pe `The Innocent`.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/utils/remoteControlProtocol.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-09 20:46 — Fix blocaj redare seriale cu sezon corupt (`The Innocent` S4E1 → auto-vindecare `S1E7 @ 10:23`) + fallback stale-hash `/assets/` pe QNAP (`seriesEpisodeAvailability.ts`, `SmartTvLampaViewCore.tsx`, `useFilmioRemoteReceiver.ts`, `FilmioRemoteView.tsx`, `stream-server.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat helper-ul testat unitar `resolveValidSeriesResumeTarget()` în `src/utils/seriesEpisodeAvailability.ts` + test TDD în `tests/seriesEpisodeAvailability.test.ts` (`106/106` teste trecute): atunci când un serial are un sezon invalid salvat în progres (ex. `S4E1` pe `The Innocent` care are doar `1` sezon), auto-vindecă instant către ultimul episod real nevizionat (`S1E7 @ 623s`) și curăță cheile invalide `S4E*` din `episodeProgressMap`.
  - Reparat `useEffect`-ul de auto-clamp din `src/views/SmartTvLampaViewCore.tsx` (adăugat `isDirectStreamLoading` lipsă în dependențe + clamp imediat la sosirea `detailedMeta.videos`), oprit inventarea de sezoane false (`[1,2,3,4]`) în `seasonsMap` când Cinemeta are sezoane autoritative și oprit scrierea de timp fals (`iframeElapsed += 15`) din heartbeat cât timp nu există stream video activ.
  - Adăugat validare `vodId` + sezon autoritativ pe comanda `select_episode` (`FilmioRemoteView.tsx` → `useFilmioRemoteReceiver.ts` → `SmartTvLampaViewCore.tsx`) pentru a preveni definitiv coruperea între seriale din telecomandă.
  - Portat în `server/stream-server.ts` fallback-ul pentru hash-uri vechi `/assets/index-*.js` / `style-*.css`, kill-switch-ul `/sw.js` pentru Smart TV și `Cache-Control: no-store, no-cache, must-revalidate` pentru HTML, astfel încât LG webOS să nu mai rămână niciodată blocat pe un `index.html` din cache după un update pe QNAP.
  - Recompilat și urcat live pe QNAP atât `dist/` cât și `dist-stream/server.mjs` + `fastTorrentEngine.cjs` (fără fișiere `._*`); verificat live `HTTP 200` pe `/assets/index-OLDHASH.js` și `8.6 MB / 3s` pe `The Innocent S1E7`.
- **De ce:** `The Innocent` (`tt10147644`) rămăsese blocat pe iconița Filmio (`FilmioStartupLoader`) pe LG TV deoarece avea `season: 4` în progres (`s=4&e=1` nu există), iar auto-clamp-ul nu re-rula la terminarea `isDirectStreamLoading`.
- **Fișiere:** `src/utils/seriesEpisodeAvailability.ts`, `tests/seriesEpisodeAvailability.test.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/views/FilmioRemoteView.tsx`, `server/stream-server.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-09 18:13 — Filmio Remote (`/remote`): fix `position: sticky` (eliminat spațiul negru gol la scroll via `overflow-x-clip`) + pagină completă full-width pentru **Cinema 18+** (`6` col.) & **Klubnichka** (`4` col.) cu bară flotantă Mini-Telecomandă (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Înlocuit `overflow-x-hidden` cu `overflow-x-clip` pe `.filmio-remote-root` în `src/views/FilmioRemoteView.tsx`, reparând `position: sticky` pe Top Header, Sidebar și Remote Deck (nu mai dispar la scroll și nu mai rămâne gol negru în stânga).
  - Transformat vizualizarea pe desktop/iPad pentru **Cinema 18+** și **Klubnichka** în **pagină completă de conținut pe toată lățimea** (`max-w-[1440px]`, grilă `2→6` coloane de postere pentru Cinema 18+ și `1→4` coloane 16:9 pentru Klubnichka, sidebar sticky fără scrollbar gri, buton `← Telecomandă` sus).
  - Adăugat **Mini-Telecomandă flotantă Liquid Glass** în partea de jos pe paginile de catalog full-width (Now Playing, `-15s`, Play/Pause, `+15s`, Episoade, Subtitrări, buton `Telecomandă`).
  - Verificat live pe QNAP (`192.168.2.92:8769/remote`) cu Playwright pe `1440×900` atât sus cât și după scroll (`scrollY: 850` → `headerTop: 0`, `asideTop: 80`, `6` coloane curate, `0` overflow).
- **De ce:** `overflow-x-hidden` bloca `position: sticky` (lăsând jumătatea stângă neagră la scroll), iar Cinema 18+ / Klubnichka erau înghesuite într-o coloană îngustă lângă telecomandă în loc să fie pagini reale de conținut.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-09 18:08 — Filmio Remote (`/remote`): secțiunea privată **Klubnichka** adăugată jos în Sidebar sub `Cinema 18+` (`FilmioRemoteView.tsx`, `SmartTvLampaViewCore.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat butonul **`Klubnichka`** (`4K`, exclusiv pentru profilul admin `JEKA` / `isAdminJekaProfile`) jos în sidebar-ul `/remote` sub secțiunea **Separat**, chiar sub **`Cinema 18+`**.
  - Implementat panoul dedicat `activeTab === 'klubnichka'` în `src/views/FilmioRemoteView.tsx`: surse (`Mix 4K & HD`, `Eporner 4K`, `XVideos`, `XNXX`, `FileList XXX`), sortare (`Top Săpt.`, `Noi`, `Populare`, `Rating`, `Lungi`), toate categoriile `KLUBNICHKA_CATEGORIES`, căutare dedicată, grilă 16:9 cu durată/calitate/rating, paginare (`Încarcă mai multe clipuri`) și lansare directă pe TV (fără a salva în istoric).
  - Adăugat suport pentru `navigate_section: 'klubnichka'` în receiver-ul TV (`src/views/SmartTvLampaViewCore.tsx`, protejat strict pe profilul admin `JEKA` fără PIN blocat) pentru butonul **`Deschide pe TV`**.
  - Verificat live pe QNAP (`192.168.2.92:8769/remote`) cu Playwright pe `iPad 1180×820` și `iPhone 390×844` (`85 clipuri` încărcate, `0` erori, `0` suprapuneri, `0` overflow).
- **De ce:** Utilizatorul a cerut să aibă și **Klubnichka** jos în sidebar-ul telecomenzii, lângă **Cinema 18+**.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-09 18:02 — Filmio Remote (`/remote`): catalog complet **Cinema 18+** (filme, seriale, filtre, căutare, paginare + istoric separat) accesibil din Sidebar (`SmartTvAdult18Section.tsx`, `FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Exportat helper-ul reutilizabil de catalog Cinema 18+ (`fetchAdult18CatalogPage`, `sortAdult18CatalogItems`, `mergeAdult18CatalogItems`, `getItemEroticPct`, `resolveTmdbExternalImdbId`) din `src/components/tv/SmartTvAdult18Section.tsx` fără duplicare de cod și fără schimbări pe interfața TV.
  - Transformăt intrarea separată **`Cinema 18+`** din sidebar-ul `/remote` (`src/views/FilmioRemoteView.tsx`) într-un tab dedicat (`activeTab === 'adult_18'`, strict separat de `Continuă & Favorite` / `Recente`) care afișează **întregul conținut Cinema 18+**: căutare dedicată 18+, filtre `Toate / Filme / Seriale / Istoric 18+`, sortare (`Intens %`, `Populare`, `IMDb`, `Noi`), genuri (`Erotic`, `Thriller`, `Dramă`, `Romantic`, `Comedie`), banda orizontală **Continuă Cinema 18+**, grilă 2:3 de postere cu procent de intensitate + rating IMDb + paginare (`Încarcă mai multe`) și lansare directă pe TV (cu rezolvare TMDB → IMDb ID și marcaj `isAdult18: true`).
  - Verificat live pe QNAP (`192.168.2.92:8769/remote`) cu Playwright pe `iPad Landscape 1180×820` (Dark & Light) și `iPhone 390×844` (`119 titluri` încărcate, `0` scurgeri în biblioteca normală, `0` erori, `0` overflow).
- **De ce:** Utilizatorul a cerut ca în sidebar-ul telecomenzii să existe secțiunea **Cinema 18+** cu tot conținutul (filme & seriale), nu doar istoricul vizionat.
- **Fișiere:** `src/components/tv/SmartTvAdult18Section.tsx`, `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-09 17:47 — Filmio Remote (`/remote`): fix suprapunere butoane sezoane (`Sezonul 6` peste `1→N`) și eliminare bare gri de scrollbar din foaia Episoade și rafturile orizontale (`FilmioRemoteView.tsx`, `index.css`)
- **Autor:** Antigravity
- **Ce:**
  - Mutat butonul de sortare `1 → N / N → 1` în header-ul foii **Episoade** lângă `×` și trecut pilulele de sezoane pe `flex-wrap`, astfel încât toate sezoanele (`Sezonul 1..6`) să fie vizibile curat fără trunchiere sau suprapunere peste butoane.
  - Adăugat `scrollbar-width: none` / `::-webkit-scrollbar { display: none }` pentru `.filmio-remote-root .overflow-x-auto` în `src/index.css` (elimină bara gri groasă de scrollbar de sub pilule și rafturile orizontale pe desktop/macOS).
- **De ce:** Pe desktop/iPad cu 6 sezoane (`The Territory` / `Полярный`), butonul `Sezonul 6` se suprapunea sub butonul `1 → N`, iar sub sezoane apărea o bară gri de scrollbar orizontal.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-09 17:43 — Filmio Remote (`/remote`): izolare strictă `Cinema 18+` din istoric/Continuă/Favorite + Sidebar pliabil cu categorii (afișabil / ascuns pe desktop & slide-in drawer pe mobil) (`FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Filtrat strict toate titlurile **Cinema 18+ / Erotic / Klubnichka** (`isAdult18WatchItem`, ex. `The Idiots`, `Fuck Me`, `Secretary`, `Romance` etc.) din `continueItems`, `savedItems`, `Recente`, `Toate`, `Filme`, `Seriale` și `Favorite`.
  - Izolat titlurile 18+ în starea separată `adult18Items`, accesibilă **exclusiv** pentru profilurile cu `canProfileAccessAdult(activeProfile)` prin categoria separată **`Cinema 18+`** din sidebar (cu buton rapid `Deschide pe TV`).
  - Adăugat **Sidebar pliabil cu categorii** (buton `PanelLeft` / `PanelLeftClose` în bara flotantă de sus, stare salvată în `localStorage['filmio_remote_sidebar_v1']`): pe iPad/Desktop colapsează/extinde coloana din stânga; pe mobil se deschide ca drawer Liquid Glass. Include `Biblioteca ta`, `Categorii pe TV` (cu ID-uri exacte `uhd_4k`, `iedem_vod`, `ru_shows`, `imdb`, `adult_18`), `Live & Audio` (`TV Live`, `Radio Live`, `Boxe Hi-Fi`, `Filmio Hi-Fi`) și `Separat: Cinema 18+`.
- **De ce:** Titlurile din `Cinema 18+` apăreau amestecate în „Continuă vizionarea” / istoric pe `/remote`, iar utilizatorul a cerut izolarea lor strictă plus un sidebar de categorii care poate fi ascuns sau afișat.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-09 17:38 — Filmio Remote (`/remote`): bibliotecă „Continuă & Favorite” structurată smart (căutare live Latin↔Cyrillic, categorii cu contor `Toate / Seriale / Filme / Emisiuni / Favorite`, rafturi orizontale 2:3) + iconiță rapidă spre Filmio Hi-Fi (`/hifi`) (`FilmioRemoteView.tsx`, `App.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - Înlocuit lista verticală lungă din panoul **Continuă & Favorite** (`src/views/FilmioRemoteView.tsx`) cu:
    - Căutare instantă în biblioteca utilizatorului (`matchesSmartSearch` cu suport Latin↔Cyrillic, ex. `kstati` → `Кстати`, cu link direct spre căutarea globală dacă nu e în bibliotecă).
    - Categorii cu contor live: `Toate`, `Seriale`, `Filme`, `Emisiuni` (clasificare chirilică fără `\b` ASCII), `Favorite`.
    - Pe `Toate`: secțiune compactă **Recente** (top 4) + rafturi orizontale Apple TV+ (`Seriale`, `Filme`, `Emisiuni RU`, `Favorite`) cu postere 2:3, progres și buton `Vezi toate`.
  - Adăugat butonul rapid **Hi-Fi (`Headphones`)** în bara superioară flotantă din `/remote` (deschide instant `/hifi` via `aether:open-hifi`, cu `setIsRemoteMode(false)` în `src/App.tsx`).
  - Optimizat lățimea pilulei de profil/TV pe iPhone `390px` astfel încât numele `JEKA` să nu se mai trunchieze la o literă lângă cele 4 butoane.
- **De ce:** Solicitarea utilizatorului pentru structurare mai inteligentă a listei „Continuă”, categorii + căutare în biblioteca proprie și scurtătură spre Hi-Fi.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/App.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-09 17:30 — Filmio Remote (`/remote`): carduri cinema 16:9 pentru selecția episoadelor cu poze reale din conținut, sinopsis, bife vizionat, progres și sortare `1→N / N→1` (`FilmioRemoteView.tsx`, `SmartTvLampaViewCore.tsx`, `remoteControlProtocol.ts`, `useFilmioRemoteReceiver.ts`, `remoteControlServer.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Înlocuit grila simplă cu cifre din foaia **Episoade** (`src/views/FilmioRemoteView.tsx`) cu **carduri cinema 16:9** identice cu cele de pe TV: miniatură scenă reală (`ep.thumbnail` + `episodes.metahub.space` + Cinemeta live pentru răsfoirea oricărui sezon înainte de redare), titlu episod, an, sinopsis pe 2 linii, badge `E#`, badge auriu `Acum` pe episodul activ, bifă verde `✓` pe episoadele vizionate, bară de progres aurie și buton sortare `1 → N / N → 1`.
  - Extins `RemoteEpisodeOption` (`thumbnail`, `overview`, `released`), `RemoteVodState` (`backdrop`) și limita body în `remoteControlServer.ts` la `256 KB` pentru seriale lungi.
  - Verificat vizual live pe QNAP (`192.168.2.92:8769/remote`) cu TV-ul LG real (`The Innocent`, `E1–E8`) pe iPhone Dark și iPad Light (`10/10` imagini încărcate, `0` erori).
- **De ce:** Solicitarea utilizatorului de a avea selecția de episoade pe `/remote` cu carduri frumoase și poze reale din conținut, la fel ca pe interfața TV.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/utils/remoteControlProtocol.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/server/remoteControlServer.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-09 17:25 — Filmio Remote (`/remote`): butoane Fullscreen (`Maximize2`/`Minimize2`) și Dark/Light Mode (Apple HIG 2026 Light Appearance + Gold) în bara flotantă de sus (`FilmioRemoteView.tsx`, `index.css`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat în bara flotantă Liquid Glass de sus din `src/views/FilmioRemoteView.tsx` butonul **Dark / Light** (`Sun`/`Moon`, persistent în `localStorage['filmio_remote_theme_v1']` + sincronizare `<meta name="theme-color">`) și butonul **Fullscreen** (`Maximize2`/`Minimize2` cu suport cross-browser `requestFullscreen`/`webkitRequestFullscreen`).
  - Adăugat tema completă Apple HIG 2026 Light Mode (`#F3F3F7` canvas, carduri `#FFFFFF`, Liquid Glass alb translucid, contrast optimizat pe text și accente Filmio Gold) în `src/index.css` sub `.filmio-remote-root[data-remote-theme="light"]`.
  - Verificat live pe QNAP (`192.168.2.92:8769/remote`) cu Playwright pe `iPhone 390×844` (Dark & Light) și `iPad Landscape 1180×820` (Light) — `0` erori, `0` overflow orizontal.
- **De ce:** Solicitarea utilizatorului de a avea controlul Fullscreen și comutatorul Dark/Light direct în bara superioară a telecomenzii `/remote`.
- **Fișiere:** `src/views/FilmioRemoteView.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-09 17:19 — PWA standalone dedicat pentru `/remote` (`remote-manifest.webmanifest`, `dist/remote/index.html`, icoane proprii Obsidian + Gold) + etichetare explicită `LG Smart TV` și sortare subtitrări `RO/RU/EN` primele (`remoteControlProtocol.ts`, `VodNativeHlsPlayer.tsx`, `vite.config.ts`, `stream-server.ts`, `netlify.toml`, `index.html`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat `public/remote-manifest.webmanifest` cu `"id": "/remote"`, `"start_url": "/remote"`, `"scope": "/remote"`, `"short_name": "Filmio Remote"`, `"display": "standalone"` + 5 icoane dedicate (`public/icons/remote-favicon.svg`, `remote-180.png`, `remote-192.png`, `remote-512.png`, `remote-maskable-512.png`).
  - Generat static `dist/remote/index.html` în `vite.config.ts` + servire dedicată pe `/remote` în `server/stream-server.ts`, `netlify.toml` și swap dinamic în `index.html`, astfel încât „Adaugă pe ecranul principal” pe iPhone/iPad să deschidă direct **Filmio Remote** (nu aplicația completă Filmio `/tv`).
  - Adăugat `resolveFriendlyRemoteDeviceName()` în `src/utils/remoteControlProtocol.ts` (`LG Smart TV`, `Samsung Smart TV`, `Sony Bravia TV`, `Apple TV`, `Android TV`) fără a afecta testele existente de `platformCapabilities.ts`.
  - Sortat subtitrările din telemetria live `VodNativeHlsPlayer.tsx` cu `Română / Русский / English` primele sus și eliminat dublarea `#2 #2`.
- **De ce:** La adăugarea `/remote` în mod PWA pe iPad/iPhone, Safari citea `manifest.webmanifest` principal (`start_url: "/tv"`) și deschidea aplicația completă Filmio în loc de Telecomandă.
- **Fișiere:** `public/remote-manifest.webmanifest`, `public/icons/remote-favicon.svg`, `public/icons/remote-180.png`, `public/icons/remote-192.png`, `public/icons/remote-512.png`, `public/icons/remote-maskable-512.png`, `vite.config.ts`, `server/stream-server.ts`, `netlify.toml`, `index.html`, `src/utils/remoteControlProtocol.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-09 17:08 — Filmio Super Smart Remote (`/remote`): telecomandă live multi-profil & multi-dispozitiv (LG Smart TV / iPad / Mac) prin QNAP SSE instant (`~100ms`, 0 invocări Netlify) + fallback Cloud (`remoteControlProtocol.ts`, `remoteControlServer.ts`, `tv-remote.mjs`, `remoteControlClient.ts`, `useFilmioRemoteReceiver.ts`, `FilmioRemoteView.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - **Protocol & Testare TDD (`src/utils/remoteControlProtocol.ts`, `tests/remoteControl.test.ts` — 10 teste noi, 105/105 total PASS):**
    - Tipuri complete pentru starea live a dispozitivului (`VOD` cu sezon/episod/progres/subtitrări/audio/servere/torrente/Skip Intro, `TV Live` cu EPG, `Radio Live` cu „Cine cântă”, `Muzică`, `Idle`), sanitizare strictă ID-uri, izolare multi-profil, prioritizare automată LG/Smart TV activ, deduplicare idempotentă `cmdId` și semnătură de stare fără zgomot sub-secundă.
  - **Backend Real-Time SSE + Cloud Fallback (`src/server/remoteControlServer.ts`, `netlify/functions/tv-remote.mjs`, `server/stream-server.ts`, `vite.config.ts`, `netlify.toml`):**
    - Montat `/api/remote/events` (Server-Sent Events instant cu heartbeat 25s), `/api/remote/state`, `/api/remote/command`, `/api/remote/unregister` direct pe QNAP (`192.168.2.92:8769` + HTTPS `stream.filmio.my:8443`) și Vite dev — livrare comenzi măsurată live la **`101 ms`** cu **0 invocări Netlify**.
    - Adăugat fallback cloud `netlify/functions/tv-remote.mjs` cu `@netlify/blobs` (`filmio-remote-v1`) și deduplicare strictă a scrierilor (identic `setJSON` skip verificat prin test unitar).
  - **Receiver TV & Player Live (`src/hooks/useFilmioRemoteReceiver.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`):**
    - Conectat live `VodNativeHlsPlayer` (`aether:vod-live-snapshot` + `aether:remote-vod-cmd`: seek precis, volum/mut, Skip Intro, selecție subtitrări MKV/online, mărime font `A-/A+`, sincron `-0.5s/+0.5s`, piste audio, aspect ecran) și `SmartTvLampaViewCore` (schimbare sezon/episod, sursă/torrent, pornire VOD/TV Live/Radio/Muzică pe TV, navigare D-Pad, tastatură căutare TV, schimbare profil).
  - **Interfață Super Smart Remote `/remote` (`src/views/FilmioRemoteView.tsx`, `src/App.tsx`, `index.html`, `src/index.css`):**
    - Rută dedicată `https://filmio.my/remote` și `http://192.168.2.92:8769/remote` în stil Apple HIG 2026 Liquid Glass + Obsidian & Filmio Gold: selector profil (cu PIN), selector dispozitiv live (`LG Smart TV`, `Mac`, `iPad`), card Now Playing cu scrubber live, `Sari peste intro`, deck transport + grid rapid (`Episoade`, `Subtitrări`, `Audio`, `Sursă & Calitate`, `Aspect`, `Oprește`), `Touchpad` cu swipe / `Săgeți` D-Pad + `Tastatură TV`, tab `Continuă & Favorite`, `Caută & Catalog`, și `TV Live / Radio Live / Boxe Hi-Fi (Sonos & Devialet)`.
    - Verificat live cu Playwright headless pe `iPhone 390×844` și `iPad Landscape 1180×820` (`0` erori consolă, `0` overflow orizontal, input `16px`, ținte tactile `>= 44×44px`).
- **De ce:** Solicitarea utilizatorului pentru o telecomandă inteligentă dedicată la `filmio.my/remote` din care poate vedea instant ce rulează pe TV LG (sau alt dispozitiv) pe contul selectat și poate controla/schimba conținutul, episoadele, subtitrările, pistele audio, canalele TV și posturile Radio direct de pe telefon.
- **Fișiere:** `src/utils/remoteControlProtocol.ts`, `src/server/remoteControlServer.ts`, `netlify/functions/tv-remote.mjs`, `src/services/remoteControlClient.ts`, `src/hooks/useFilmioRemoteReceiver.ts`, `src/views/FilmioRemoteView.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/App.tsx`, `server/stream-server.ts`, `vite.config.ts`, `netlify.toml`, `index.html`, `src/index.css`, `tests/remoteControl.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-09 16:40 — Fix redare seriale rusești Kinozal (`Полярный` S1–S6): filtru strict `сезон N`, prioritizare pachete complete `[S04]`/`[S05]`/`[S03]` față de parțiale arhivate moarte, pornire motor P2P cu `fileIdx` exact + watchdog 12s (`seriesEpisodeAvailability.ts`, `filelistServer.ts`, `VodNativeHlsPlayer.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - În `src/utils/seriesEpisodeAvailability.ts` + 2 teste TDD în `tests/seriesEpisodeAvailability.test.ts`:
    - Adăugat `matchesSeriesSeasonReleaseTitle(releaseTitle, season)`: suportă explicit formatul NNMClub `(сезон 6, серии 1-16 из 16)` și pachetele multi-sezon (`[1-2 сезон]`, `[S01-S04]`) astfel încât `S1` nu mai selectează greșit Sezonul 6.
    - Adăugat `getSeriesTorrentCompletenessScore()` și `compareSeriesTorrentsForPlayback()`: în aceeași treaptă de calitate (`1080p Full HD`) cu seederi activi (`>= 5`), pachetele complete de sezon (`[S04]`, `[S05]`, `[S03]`, `1-14 из 14`) sunt prioritizate obligatoriu deasupra parțialelor vechi arhivate (`[04x01-02 из 17]`, `[03x01-04 из 16]`, `[05x01-02 из 12]`) care au seederi înghețați/falși în indexul JacRed/Rutor (`2` peer-i reali, `22 KB/s`).
  - În `src/server/filelistServer.ts`:
    - Integrat `matchesSeriesSeasonReleaseTitle` și `compareSeriesTorrentsForPlayback` în `fetchKinozalRussianTorrents()` și `/api/filelist/resolve`.
    - Eliminat scurtcircuitul din `/api/filelist/resolve` (care sărea peste `getOrStartTorrentEngine` pentru magnet-uri multi-episod fără `fileIdx` presetat, întorcând greșit `fileIdx=0` — ex. episodul 5 în loc de episodul 1 pe `S05`/`S06` — și fără failover între candidați).
    - Adăugat watchdog de pornire `12s` în `/api/filelist/stream` (`[FileList-Stream-StartupStall]`): dacă un torrent mort emite `0` bytes în `12s`, oprește `ffmpeg` și închide curat răspunsul pentru failover instant.
  - În `src/components/tv/VodNativeHlsPlayer.tsx`: redus timeout-ul primului chunk la `11.5s` și declanșat failover imediat (`onStreamError()`) pe `EOF` cu `0` bytes (fără 2 reîncercări inutile pe același torrent mort).
- **De ce:** La redarea serialului rusesc `Полярный` din Kinozal, `/api/filelist/resolve` alegea vechiul torrent parțial arhivat `Полярный [04x01-02 из 17]` (`id=-893200724`, doar 2 peer-i reali / `22 KB/s`, `0 bytes` în `18s`) peste pachetul complet `Полярный [S04]` (`73 ms TTFB`, `4.6 Mbps`), iar la `S1` alegea Sezonul 6.
- **Fișiere:** `src/utils/seriesEpisodeAvailability.ts`, `src/server/filelistServer.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `tests/seriesEpisodeAvailability.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-09 12:48 — Radio Live: afișare „Cine cântă” pe TOATE posturile + eliminare 100% reclame pre-roll la posturile rusești (`radio-meta.mjs`, `radioStreamRules.ts`, `tv-proxy.mjs`, `useAudioPlayer.ts`, `SmartTvCatalogSections.tsx`, `useRadioStore.ts`, `radioBrowserApi.ts`)
- **Autor:** Antigravity
- **Ce:**
  - **1. Metadate live „Cine cântă” pe toate posturile (`netlify/functions/radio-meta.mjs`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/hooks/useAudioPlayer.ts`)**:
    - Adăugați provideri oficiali/regionali cu cache 35–40s în `/api/radio-meta` pentru toate posturile fără ICY sau pe HLS: **România** (`myradioonline.ro/get-radio-list` 140+ posturi dintr-un singur apel: Radio ZU, Europa FM, Digi FM, ProFM, Virgin Radio, Kiss FM, Magic FM, Rock FM, One FM, Dance FM etc. + fallback oficial Virgin/DigiFM/ProFM), **Rusia** (`radiorecord.ru/api/stations/now/` toate 90+ canalele Radio Record cu copertă nativă, `101.ru/api/channel/getTrackOnAir/` Avtoradio/NRJ/Yumor FM/Relax/Like/Comedy, `top-radio.ru/playlist/` Europa Plus, Русское Радио, Дорожное, Ретро FM, Радио 7, DFM, Хит FM, Новое, Наше, Радио Ваня, Monte Carlo RU etc.) și **Italia** (`myradioonline.it/get-radio-list` + reparare ordine `Artist~Title` pe RMC).
    - Adăugat endpoint batch `POST /api/radio-meta` (până la 24 posturi într-o singură invocare, protecție anti-SSRF + cache partajat) și reactivat afișarea live a pieselor + coperților pe **toate cardurile vizibile** și în bannerul Hero din `Radio Live` și `Favorite` (`SmartTvCatalogSections.tsx`), cu 1 singur request batch la `65.000 ms` (100% conform Vector 6 Anti-Loop / consum minim Netlify).
    - Rata de rezolvare live a crescut de la `4/11` (36%) la **`19/20` (95%)** într-un singur apel batch.
  - **2. Eliminare reclame pre-roll la posturile rusești (`src/utils/radioStreamRules.ts`, `netlify/functions/tv-proxy.mjs`, `src/hooks/useAudioPlayer.ts`, `src/store/useRadioStore.ts`, `src/services/radioBrowserApi.ts`)**:
    - Creat modulul pur `src/utils/radioStreamRules.ts`: upgrade automat al stream-urilor Icecast rusești cu reclame pre-roll (`ep256/ep128.hostingradio.ru`, `streamr.ru`, `dorognoe`, `retro`, `radio7`, `rusradio`, `dfm`, `dfm-disc90`, `dfm-dfmrusdance`, `hitfm`, `maximum`, `montecarlo`, `chanson`, `radiorecord`) către fluxurile oficiale HTTPS HLS CORS-enabled (`emgsound.ru` / `hls-01-*.hostingradio.ru`) cu fallback automat pe URL-ul original.
    - Implementat pre-roll ad-skipper browser-nativ (`resolveAdFreeHlsPlaylistInBrowser`) pe Cloud (`filmio.my`) care ciclează `hlssid`/`hssuid` prin CORS + `credentials: 'include'` (~300ms) până la segmente live curate `l0_*.ts` (zero segmente ad `a\d+_*.ts`) + pre-warm 2x pentru Icecast rezidual.
    - Restaurat complet `skipAd=1` în `netlify/functions/tv-proxy.mjs` (HLS ad-segment cycler cu cookie jar `hssuid` + 2x pre-connect Icecast & direct pipe pe QNAP local), verificat live **`12/12` posturi rusești 100% fără reclame pre-roll**.
    - Adăugate 6 teste unitare TDD în `tests/radioMetaAndStreams.test.ts` (total `93/93` PASS).
- **De ce:** Pe versiunea live, în Radio Live nu se afișa cine cântă decât pe postul redat (și chiar și acolo 7/11 posturi favorite întorceau `null`), iar posturile rusești (`hostingradio.ru` / `streamr.ru`) băgau reclame audio pre-roll de 15–30s imediat la pornire după ce `skipAd=1` fusese omis la unificarea proxy-ului.
- **Fișiere:** `src/utils/radioStreamRules.ts`, `netlify/functions/radio-meta.mjs`, `netlify/functions/tv-proxy.mjs`, `src/hooks/useAudioPlayer.ts`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/store/useRadioStore.ts`, `src/services/radioBrowserApi.ts`, `tests/radioMetaAndStreams.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-07 18:48 — Fix oprire prematură la ~2 min + salt automat la episodul următor pe LG webOS (`tv-proxy.mjs`, `VodNativeHlsPlayer.tsx`, `vodSeekHelpers.ts`)
- **Autor:** Antigravity
- **Ce:**
  - În `netlify/functions/tv-proxy.mjs` (`resolveVkStreamWindowConfig` + `createBackpressuredSliceStream` + `fetchClampedSlice`): pe serverul persistent QNAP (`!IS_SERVERLESS_RUNTIME`), eliminat tăierea artificială a răspunsurilor `Range: bytes=X-` la `32 MB` — acum trimite un singur stream `206` continuu până la `totalBytes - 1` (întregul fișier MP4 de 2+ GB) folosind generare lazy de slice-uri `512 KB` într-un `Map` limitat la `16` slice-uri (~8 MB RAM max în zbor) + auto-resemnare live a URL-ului VK dacă expiră în timpul redării. Păstrează limita sigură `3.5 MB` pe Netlify serverless.
  - În `src/utils/vodSeekHelpers.ts` (`isPrematureEndedEvent`) și `src/components/tv/VodNativeHlsPlayer.tsx`: extinsă protecția anti-EOF prematur în `onEnded` și `onTimeUpdate` pentru **toate** stream-urile (nu doar FileList, ci și VK `/api/tv-proxy` / MP4 / HLS); ignoră salturile artificiale ale `video.currentTime` la `duration - 5` pe `ended` și reia automat de la ultima secundă stabilă (`lastStablePlaybackSecRef`) în loc să marcheze episodul 100% văzut sau să sară la episodul următor.
  - Adăugate teste unitare TDD în `tests/tvProxyAccelerator.test.ts` și `tests/vodSeekAndEpisodeNav.test.ts`.
- **De ce:** Pe LG webOS Starfish `<video>`, o fereastră `206` tăiată la `32 MB` (~2 min de video 1080p) era interpretată la capătul ferestrei ca sfârșit de fișier (`EOF`), sărind `currentTime` la final (`5742/5747`), marcând episodul văzut și trecând automat la episodul următor.
- **Fișiere:** `netlify/functions/tv-proxy.mjs`, `src/utils/vodSeekHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `tests/tvProxyAccelerator.test.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-07 18:28 — Fix Lag / Opriri la fiecare 30s pe VK Video (`Кстати` / Emisiuni RU) în `tv-proxy.mjs` (`netlify/functions/tv-proxy.mjs`, `tests/tvProxyAccelerator.test.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Reparat bug-ul dublu de cache în `netlify/functions/tv-proxy.mjs`: `vkMetaCache` salva metadatele doar sub URL-ul re-semnat (`healedUrl`) în loc de `originalTargetUrl` (cerut de Smart TV la fiecare `Range`), iar `refreshVkSignedTargetUrl` era chemat cu `forceRefresh = true` — declanșând pe FIECARE chunk de `3.5 MB` câte 3 round-trip-uri inutile (HEAD 400 eșuat + POST ne-cache-uit `vkvideo.ru/al_video.php` + al doilea HEAD → `1.3–1.7s` TTFB mort + rate-limit VK și pauze de 4–10s). Acum `vkMetaCache` indexează sub ambele chei (`originalTargetUrl` + `targetUrl`), reutilizează cache-ul cald `vkSignedContainerCache` înainte de `HEAD` și invalidează curat la `400/403/410`.
  - Adăugat `resolveVkStreamWindowConfig()` și `createBackpressuredSliceStream()` (sliding-window cu backpressure real + eliberare imediată `slots[idx] = null` pentru GC) + 3 teste unitare TDD în `tests/tvProxyAccelerator.test.ts`: pe serverul persistent QNAP (`!IS_SERVERLESS_RUNTIME`), fereastra continuă urcă de la `3.5 MB` (limita Netlify Lambda) la **`32 MB`** cu slice-uri paralele de **`512 KB`** (12 socket-uri keep-alive, max ~9 MB în zbor, **~20+ Mbps**), păstrând limita sigură `3.5 MB / 192 KB` pe Netlify serverless.
- **De ce:** La redarea emisiunilor VK Video 1080p pe Smart TV prin QNAP (`Кстати S1:E100`, `2.12 GB`), redarea se oprea la fiecare ~30s timp de 4–10 secunde din cauza rate-limit-ului `al_video.php`, TTFB-ului de ~1.5s pe fiecare 3.5 MB și tăierii conexiunii la fiecare 3.5 MB.
- **Fișiere:** `netlify/functions/tv-proxy.mjs`, `tests/tvProxyAccelerator.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-05 11:15 — Indicator clar „Ieșite 3 din 8” / „Ieșite 8 din 8” și blocare episoade neapărute la seriale (`seriesEpisodeAvailability.ts`, `SmartTvLampaViewCore.tsx`, `smartTvLampaHelpers.ts`, `IedemMediatekaSection.tsx`, `filelistServer.ts`)
- **Autor:** Antigravity
- **Ce:**
  - Creat modulul pur `src/utils/seriesEpisodeAvailability.ts` + 11 teste TDD în `tests/seriesEpisodeAvailability.test.ts`: parsează corect toate notațiile Kinozal/Rutor/FileList (`[01x01-03 из 08]`, `[01х01-09 из 12]` cu `х` chirilic, `[01x01 из 08]`, `[01-08 из 08]`, `(2 сезон: 1-3 серии из 8)`, `S01E03`), detectează episoade cu dată de lansare viitoare (Cinemeta/Kinopoisk) și calculează `SeasonReleaseStatus` (`releasedCount`, `totalCount`, `isPartial`, `isComplete`, `unreleasedEpisodes`) fără a inventa episoade fictive (`15` / `12`) la pachete fără range.
  - În `src/server/filelistServer.ts` și `src/services/iedemVodService.ts`: extras și transmis atât `episodesCount` (apărute) cât și `totalEpisodesCount` (total sezon) pentru serialele Kinozal; transmis `releaseTitle` și `totalEpisodesCount` la deschiderea cardurilor din `IedemMediatekaSection.tsx`.
  - În `src/components/tv/IedemMediatekaSection.tsx` și `src/views/smartTvLampaHelpers.ts`: afișat raportul real pe carduri (`3/8 EP` / `Ieșite 3 din 8` în chihlimbar când sezonul e parțial; `8/8 EP` / `8 din 8` când e complet).
  - În `src/views/SmartTvLampaViewCore.tsx`: reparat parser-ul `seasonsMap` (eliminat padding-ul fals de 15 episoade); adăugat badge-ul `Ieșite 3 din 8` / `Ieșite 8 din 8` în Hero, pe tab-urile de sezon (`3/8` / `8/8`), în header-ul de Sezoane & Episoade și în drawer-ul din player; episoadele neapărute (`ep > releasedCount` sau dată viitoare) sunt marcate clar `Nu a apărut încă`, nu pornesc player-ul la click/Play/Next-Episode și afișează un mesaj discret informativ.
- **De ce:** La serialele aflate în difuzare (ex. 3 episoade apărute din 8 planificate), UI-ul nu arăta clar câte episoade au ieșit din total și permitea apăsarea pe episodul 4 neapărut (ducând utilizatorul în eroare).
- **Fișiere:** `src/utils/seriesEpisodeAvailability.ts`, `tests/seriesEpisodeAvailability.test.ts`, `src/server/filelistServer.ts`, `src/services/iedemVodService.ts`, `src/components/tv/IedemMediatekaSection.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-05 10:59 — Fix Smart TV „Muzică” (`/tv`) OOM/GPU Restart & Reload Loop (`musicStreamEngine.ts`, `platformCapabilities.ts`, `SmartTvMusicSpotifySection.tsx`, `index.css`, `index.html`)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat `shouldPrewarmYoutubeMusicIframe()` în `src/utils/platformCapabilities.ts` (+ test unitar TDD în `tests/platformCapabilities.test.ts`) și aplicat guard-ul în `prewarmYoutubeMusicEngine()` (`src/services/musicStreamEngine.ts`): oprește injectarea automată a iframe-ului YouTube (`youtube.com/embed/?autoplay=1` + context WebGL) când `canUseResidentialDirectAudio()` este activ (QNAP local / LAN / Bridge folosește direct `<audio>`) sau pe Smart TV hardware (`LG webOS` / `Samsung Tizen` / `Android TV`). Păstrează prewarm-ul pe iPhone/iPad/Desktop în Cloud fără QNAP.
  - În `src/index.css`: adăugat `.tahoe-glass`, `.tahoe-emerald-osd`, `.apple-liquid-glass` și `.apple-liquid-glass-clear` în fast-path-ul `html.hardware-tv-gpu` / `html.no-flex-gap` (`backdrop-filter: none !important` + fundal opac curat `rgba(12, 15, 22, 0.96)`), eliminând cele 2 bare sticky 1920px cu `blur(28px)` din `Muzică` pe GPU-ul Smart TV.
  - În `src/components/tv/SmartTvMusicSpotifySection.tsx`: `loadPlaylist50()` rulează doar când `viewMode === 'playlist'` (nu mai descarcă inutil 50 de piese + fallback 10× iTunes la intrarea pe Home); efectul `suggestedTracks` depinde de string-ul `firstLikedArtist` (nu de referința array-ului `likedTracks`); cardurile Home și bara de jos folosesc `coverSmall || cover` cu `loading="lazy" decoding="async"` (reducere ~11× a memoriei VRAM pentru texturi pe TV).
  - În `index.html`: inițializare defensivă `window.AbortSignal = {}` înainte de polyfill-ul `AbortSignal.timeout` pentru WebView-uri Smart TV vechi (Chrome < 66).
- **De ce:** Pe Smart TV conectat la QNAP local, intrarea în tab-ul „Muzică” din `/tv` declanșa simultan un iframe YouTube cu context WebGL, două bare 1920px cu `backdrop-filter: blur(28px)`, un burst de imagini `1000×1000` (~80 MB VRAM) și un fetch de 50 piese, provocând OOM / reset al WebView-ului TV (reîncărcare în buclă).
- **Fișiere:** `src/utils/platformCapabilities.ts`, `src/services/musicStreamEngine.ts`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/index.css`, `index.html`, `tests/platformCapabilities.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 17:52 — Fix Sincronizare Episoade Serial & Auto-Reparare Durată Progres (`continuitySync.mjs`, `SmartTvLampaViewCore.tsx`, `VodNativeHlsPlayer.tsx`)
- **Autor:** Antigravity
- **Ce:**
  - În `src/shared/continuitySync.mjs` (`mergeTwoProgressEntries`): rezolvat bug-ul `Math.max(primary.duration, secondary.duration)` care corupea durata unui episod mai scurt cu durata maximă a unui alt episod din serial (ex. `Кстати S1:E113` 5859s corupt la 6787s → afișa 81% în loc de 93% văzut; `Dexter S1:E10` 2801s corupt la 3998s → afișa 68% în loc de 97%). Acum folosește durata proprie din `episodeProgressMap['S{s}E{e}']` și auto-repară intrările deja corupte din cloud.
  - În `src/views/SmartTvLampaViewCore.tsx`: la schimbarea sezonului/episodului (`episodeChanged`), forțează flush imediat către cloud (`immediateCloud: true`) și actualizează instant UI-ul; în `renderWatchProgressBar`, preferă durata proprie a episodului activ; aliniat `servedByLocalNode` cu helper-ul de tunel/QNAP.
  - În `src/components/tv/VodNativeHlsPlayer.tsx`: în `onEnded`, face flush imediat al episodului terminat (`100%`) către cloud înainte de a trece la `onNextEpisode()`.
  - Adăugat test unitar TDD de regresie în `tests/continuitySync.test.ts` (70/70 PASS).
- **De ce:** Utilizatorul a raportat că progresul serialelor (ex. `Кстати`) nu corespundea online și afișa 81% pe `S1:E113` în loc de progresul real.
- **Fișiere:** `src/shared/continuitySync.mjs`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `tests/continuitySync.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 16:23 — Redesign Complet „Ieșire audio” (AudioZonesDrawer) după Apple HIG 2026 / Liquid Glass
- **Autor:** Antigravity
- **Ce:** Refăcut complet `src/components/hifi/AudioZonesDrawer.tsx` respectând strict ghidul `apple-design` (`sheets.md`, `liquid-glass.md`, `lists-and-tables.md`, `buttons.md`, `dark-mode.md`, `typography.md`):
  - Sheet flotant Liquid Glass (`rounded-[32px]`, `apple-liquid-glass`, grabber pe mobil, închidere cu `Escape`, focus-visible pe tastatură).
  - Eliminat cutiile suprapuse și bordurile agresive; toate dispozitivele (`Acest dispozitiv`, `Phantom Ultimate 108 dB`, `Living Room`, `Living Room 2` + `Adaugă boxă după IP…`) sunt reunite într-un singur container Apple **Inset Grouped List** cu separatoare hairline.
  - Eliminat jargonul de sistem (`qnap-ts253be-native`), duplicarea numelui boxei în subtitlu și badge-urile microscopice `10px`; iconița circulară se aprinde în 24K Gold + bifă Apple (`Check`) doar pentru dispozitivul activ, iar controalele secundare (`Scanează rețeaua`, `Grupează`, `Night`) sunt capsule monocrome curate (`>= 34-44px`, `active:scale-95`).
  - `SignalPathCard` rafinat cu etichete și contrast Apple Dark Mode (`>= 12px`, zero mov).
- **De ce:** Fereastra anterioară nu respecta Apple Design Guidelines (cutii în cutii, accente concurente, mov, contrast slab `#8B95A5`, bordură punctată).
- **Fișiere:** `src/components/hifi/AudioZonesDrawer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 16:19 — Unificare 100% Auriu (`#D4A853`) în Filmio Hi-Fi (Eliminat Mov `#A78BFA` / `violet`)
- **Autor:** Antigravity
- **Ce:** Înlocuit toate accentele mov (`#A78BFA`, `#C4B5FD`, `violet-*`) cu paleta unitară 24K Gold (`#D4A853` / `#E8C476`) pe bara waveform de progres, ledul Signal Path Lossless Bit-Perfect, badge-ul Devialet `24/192` și iconițele FLAC din Explorer.
- **De ce:** Întreaga identitate Filmio Hi-Fi este pe auriu (`#D4A853`), iar movul moștenit din schema veche Roon făcea notă discordantă.
- **Fișiere:** `src/components/hifi/AudioZonesDrawer.tsx`, `src/components/hifi/RoonBottomBar.tsx`, `src/components/hifi/RoonNowPlayingView.tsx`, `src/components/hifi/HiFiArtistAlbumExplorer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 16:17 — Eliminat Buton Duplicat „Înapoi” (`←`) din Antetul Desktop Filmio Hi-Fi
- **Autor:** Antigravity
- **Ce:** Eliminat butonul circular redundant `(←)` de lângă bara de căutare din header-ul `src/views/HiFiRoonView.tsx` (și importul orfan `ArrowLeft`), deoarece atât `RoonNowPlayingView` cât și `HiFiArtistAlbumExplorer` afișează deja propriul buton clar `← Înapoi`.
- **De ce:** Pe Desktop apăreau două butoane de întoarcere (`←` și `← Înapoi`) unul sub altul.
- **Fișiere:** `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 16:12 — Player Complet Integrat în Fereastra Now Playing (Fără Bară Duplicată Jos)
- **Autor:** Antigravity
- **Ce:**
  - În `src/components/hifi/RoonNowPlayingView.tsx`: integrat deck-ul complet de player direct în cardul principal Now Playing (`data-hifi-nowplaying-controls="true"`): bara waveform interactivă cu seek prin click/tastatură (`elapsedSec` / `durationSec`), controalele centrale de transport (`Shuffle`, `Anterior`, buton mare `Play / Pause`, `Următor`, `Repetă`) și slider-ul de precizie pentru volum.
  - Adăugat o bară compactă de player integrată în fereastră și pe sub-tab-urile `Versuri`, `Artist & Album` și `Coadă`, astfel încât utilizatorul să aibă mereu controale directe în pagină.
  - În `src/views/HiFiRoonView.tsx`: transmis toate props-urile de transport/progres către `RoonNowPlayingView`, ascuns `RoonBottomBar` cât timp pagina dedicată `Now Playing` este deschisă (`!activeExplorerTarget && tab === 'nowplaying'`) și ajustat padding-ul inferior al `<main>` pentru o încadrare curată.
- **De ce:** Pe pagina dedicată Now Playing, controalele de player stăteau jos în bara globală în loc să fie integrate direct în fereastra de player.
- **Fișiere:** `src/components/hifi/RoonNowPlayingView.tsx`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 16:04 — Fix Timp Real, Durată și Bară Waveform pe Devialet Phantom (Stop Sărituri Înainte-Înapoi)
- **Autor:** Antigravity
- **Ce:**
  - În `src/server/audioZonesServer.ts` (`hydrateZoneLiveState` pentru `kind === 'devialet'`): adăugat interogare paralelă UPnP `GetPositionInfo` + `GetTransportInfo` pe portul Devialet (`16500` `/Control/LibRygelRenderer/RygelAVTransport`) pentru a citi timpul real (`RelTime`) și durata reală (`TrackDuration`, ex. `4:38` în loc de `4:00` / `0:00`), actualizând și contoarele `active.sawPlaying` / `lastElapsedSec` / `lastDurationSec` pentru auto-advance pe Devialet.
  - În `src/views/HiFiRoonView.tsx`: adăugat filtru anti-jitter pe sincronizarea `elapsedSec` din polling-ul hardware (nu mai sare niciodată înapoi cu 1–2s din cauza latenței de polling și nu mai resetează la `0:00` la un timeout tranzitoriu).
- **De ce:** Pe Devialet `Phantom Ultimate 108 dB`, `hydrateZoneLiveState` returna `elapsedSec: 0, durationSec: 0`, făcând bara waveform să avanseze 2–3s și apoi să sară înapoi la `0:00` la fiecare 3.5s.
- **Fișiere:** `src/server/audioZonesServer.ts`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 15:57 — Buton „Scanează Sonos / Devialet” în Sidebar Zone Audio + Scanare Completă Subnet `/24` pe QNAP
- **Autor:** Antigravity
- **Ce:**
  - Adăugat buton direct **„Scanează Sonos / Devialet”** (și iconița refresh în antetul `ZONE AUDIO`) în sidebar-ul `src/views/HiFiRoonView.tsx`, plus mesaj clar de progres/rezultat în `src/components/hifi/AudioZonesDrawer.tsx`.
  - În `src/server/audioZonesServer.ts`: la scanare explicită (`forceRefresh = true`, `/api/audio-zones/list?refresh=1`), QNAP scanează paralel tot subnet-ul local `/24` (`2..254` în loturi de 48 × 550ms, ~2.8s total) pentru Devialet DOS2 (`/ipcontrol/v1/systems/current`), astfel încât boxele Devialet abia pornite sau în spatele routerelor care filtrează SSDP multicast sunt găsite automat fără a mai căuta manual IP-ul.
  - Mărit timeout-ul `refreshAudioZones(true)` la `16s` în `src/services/audioZonesClient.ts`.
- **De ce:** Utilizatorul a cerut un buton vizibil de Scan direct în Zona de Audio ca să descopere automat boxa Devialet fără a căuta IP-ul manual.
- **Fișiere:** `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/views/HiFiRoonView.tsx`, `src/components/hifi/AudioZonesDrawer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 15:40 — Eliminare Auto-Switch către Sonos (Rămâne Strict pe Dispozitivul Ales de Utilizator)
- **Autor:** Antigravity
- **Ce:**
  - Eliminat definitiv `useEffect`-ul de auto-attach din `src/views/HiFiRoonView.tsx` (`didAutoAttachRef`) care muta automat ieșirea audio pe Sonos Living Room la fiecare încărcare/refresh al paginii `/hifi` atunci când Sonos avea o piesă în memorie.
  - Migrat cheia de salvare în `src/services/audioZonesClient.ts` (`filmio_active_audio_zone_v2`, curățând vechea cheie `v1` suprascrisă automat), astfel încât implicit pornește pe **Acest dispozitiv** (`local`) și rămâne **strict** pe ultimul dispozitiv ales explicit de utilizator.
- **De ce:** Utilizatorul a cerut explicit ca aplicația să nu mai sară singură pe Sonos by default și să rămână mereu pe dispozitivul ales de el.
- **Fișiere:** `src/views/HiFiRoonView.tsx`, `src/services/audioZonesClient.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 15:32 — Fix Coperți Lipsă pe Cardurile 25+ & Potrivire Inteligentă Metadate FLAC (VA / Deluxe / OST / 2-litere)
- **Autor:** Antigravity
- **Ce:**
  - Eliminat limita artificială `.slice(0, 24)` din `src/components/hifi/FlacLibraryPanel.tsx` care bloca încărcarea coperților pentru toate albumele de după cardul #24 (acum se rezolvă progresiv toate cele 60–80 carduri cu 6 workeri concurenți, fără refetch pe ID-urile deja rezolvate).
  - Extins `cleanReleaseAlbumTitle` și `pickVerifiedAlbumArtwork` (`src/services/musicEncyclopediaHelpers.ts`) să curețe sufixele `- Clean`, `- Deluxe Edition`, `- OST`, `- Special Edition` și să potrivească titlurile fără cratimă de tip `Nightwish Imaginaerum` sub `Various Artists` / `VA` / `Сборник`.
  - În `src/server/musicLibraryServer.ts` și `src/services/hifiCatalogService.ts`: nu mai poluează interogările cu `"Various Artists"` / `"VA"`, permite fallback pe artiști de 2 litere (`LP`, `U2`) și adaugă fallback server-side pe **iTunes Album Search** (600×600, verificat strict anti-artist-greșit) când Deezer nu returnează copertă.
- **De ce:** Utilizatorul a arătat captură cu cardurile de mai jos fără coperți (toate cele de după poziția 24, plus albume `Starboy - Clean`, `DS2 - Deluxe Edition`, `Nightwish Imaginaerum`, `LP - Lost On You`).
- **Fișiere:** `src/components/hifi/FlacLibraryPanel.tsx`, `src/services/musicEncyclopediaHelpers.ts`, `src/server/musicLibraryServer.ts`, `src/services/hifiCatalogService.ts`, `tests/musicEncyclopedia.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 15:27 — Catalog Rutor Hi-Res / FLAC + Import Magnet / .torrent (RuTracker) în Filmio Hi-Fi
- **Autor:** Antigravity
- **Ce:**
  1. **Parser & Validator pur (`src/server/musicLibraryHelpers.ts`):**
     - Adăugat `source?: 'filelist' | 'rutor' | 'magnet' | 'torrent'`, `infoHash`, `magnetUri` pe `FlacTorrentItem` și îmbunătățit `parseMusicTorrentRelease` pentru titluri cu `–`/`—` și `24-bit Hi-Res`.
     - Exportat `parseRutorMusicRowsHtml` (ID negativ `-rutorId`) și `parseMagnetUriMetadata` (suport hex 40 caractere + Base32 32 caractere + sanitizare trackere).
  2. **Backend QNAP (`src/server/musicLibraryServer.ts`, `src/server/audioZonesServer.ts`):**
     - Integrat `searchRutorMusicTorrents` (categoria 2 Muzică `rutor.info`: 24-bit Hi-Res + FLAC, zero Cloudflare) în `GET /api/music-library/torrents/search?source=all|filelist|rutor`.
     - Adăugat `POST /api/music-library/torrents/import` care acceptă orice link Magnet (ex. copiat din browser de pe RuTracker) sau fișier `.torrent` (până la 4 MB), deschide imediat lista de piese cu `dht: true` + trackere publice/RuTracker și permite atât streaming live (Bit-Perfect / Sonos 24/48 DSP / ARC 320k), cât și descărcare permanentă pe SSD-ul QNAP.
     - Extins regex-urile rutelor de stream/cover/files și `audioZonesServer.ts` la ID-uri negative (`-?\d+`) pentru redare nativă pe Sonos/Devialet.
  3. **Interfață Filmio Hi-Fi (`src/components/hifi/FlacLibraryPanel.tsx`, `src/services/musicLibraryClient.ts`):**
     - Adăugat selector sursă `Toate / FileList / Rutor Hi-Res`, badge discret de sursă pe carduri și butonul `+ Magnet / .torrent` cu sheet inline (input 16px Safari-safe + încărcare fișier `.torrent`).
  4. **Teste unitare (`tests/musicLibraryHelpers.test.ts`):** Acoperire completă pentru `parseRutorMusicRowsHtml` și `parseMagnetUriMetadata`.
- **De ce:** `rutracker.org` este blocat automat de Cloudflare Challenge, astfel utilizatorul primește atât un catalog Hi-Res/FLAC automat suplimentar (Rutor, direct pe QNAP fără Cloudflare), cât și redare/salvare instant pentru orice link Magnet sau `.torrent` luat manual din browser de pe RuTracker.
- **Fișiere:** `src/server/musicLibraryHelpers.ts`, `src/server/musicLibraryServer.ts`, `src/server/audioZonesServer.ts`, `src/services/musicLibraryClient.ts`, `src/components/hifi/FlacLibraryPanel.tsx`, `tests/musicLibraryHelpers.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 15:05 — Iconiță Filmio Hi-Fi (Roon) Auriu Identică cu Filmio + Fix Complet Instalare PWA Chrome
- **Autor:** Antigravity
- **Ce:**
  1. **Iconiță Filmio Hi-Fi Gold (identică geometric cu logo-ul Filmio, dar în 24K Gold):**
     - Generat vectori + PNG-uri crisp `public/icons/hifi-512.svg`, `public/icons/hifi-192.svg`, `public/icons/hifi-favicon.svg`, `public/icons/hifi-512.png`, `public/icons/hifi-192.png`, `public/icons/hifi-180.png` (iOS) și `public/icons/hifi-maskable-512.png` (Android/Chrome maskable).
     - Înlocuit badge-ul generic de disc din sidebar + header mobil din `src/views/HiFiRoonView.tsx` cu noua iconiță aurie `hifi-192.svg`.
  2. **Instalare PWA nativă în Chrome (`/hifi` ca aplicație separată de Filmio):**
     - Adăugat `id: "/"` explicit în `public/manifest.webmanifest` și configurat `public/hifi-manifest.webmanifest` cu `id: "/hifi"`, `start_url: "/hifi"`, `scope: "/hifi"` și noile iconițe aurii (`any` + `maskable`).
     - Generat automat `dist/hifi/index.html` la build în `vite.config.ts` (`closeBundle()`) cu manifestul `/hifi-manifest.webmanifest`, toate iconițele aurii și titlul `Filmio Hi-Fi` direct în HTML-ul inițial (pentru Chrome pre-scanner, Netlify și iOS Safari).
     - Adăugat redirect intern `status = 200` în `netlify.toml` (`/hifi`, `/hifi/`, `/hifi/*` → `/hifi/index.html`) + headere `application/manifest+json`, și servire directă `dist/hifi/index.html` în `server/stream-server.ts`.
     - Reparat `src/main.tsx` să înregistreze `/sw.js` și dacă `document.readyState === 'complete'`, iar în `public/sw.js` navigarea `/hifi` are cache separat față de `/`.
     - În `src/views/HiFiRoonView.tsx` și `index.html`: eliminat butoanele artificiale „Instalează” din interiorul paginii și eliminat `e.preventDefault()` de pe `beforeinstallprompt` + scos `window-controls-overlay` din `hifi-manifest.webmanifest`, astfel încât instalarea să apară 100% nativ în bara Chrome (`[🖥️↓ Instalează]`) cu fereastră curată `standalone` pe macOS/Android (identic cu Filmio).
- **De ce:** Utilizatorul a cerut ca aplicația Roon / Filmio Hi-Fi să folosească aceeași iconiță ca Filmio dar aurie și să apară corect instalarea PWA în Chrome ca aplicație distinctă.
- **Fișiere:** `public/icons/hifi-512.svg`, `public/icons/hifi-192.svg`, `public/icons/hifi-favicon.svg`, `public/icons/hifi-512.png`, `public/icons/hifi-192.png`, `public/icons/hifi-180.png`, `public/icons/hifi-maskable-512.png`, `public/manifest.webmanifest`, `public/hifi-manifest.webmanifest`, `index.html`, `vite.config.ts`, `netlify.toml`, `server/stream-server.ts`, `src/main.tsx`, `public/sw.js`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 14:52 — Fix Permanent Salvare, Sincronizare și Reluare Progres Vizionare (LG TV, iPad, iPhone & MacBook)
- **Autor:** Antigravity
- **Ce:**
  1. **Sincronizare fiabilă către QNAP + Cloud (`src/views/smartTvLampaHelpers.ts`):**
     - Eliminat `keepalive: true` din cererile normale de progres (Chromium 68 / LG webOS putea respinge tăcut `fetch(..., { keepalive: true })`); la închidere/background (`beforeunload`, `pagehide`, `visibilitychange:hidden`) se folosește acum `navigator.sendBeacon` cu fallback la `fetch`.
     - La orice eșec HTTP/rețea al `POST /api/tv-progress`, payload-ul este repus automat în coada de retry în loc să fie înghițit permanent; intervalul de salvare în timpul redării active redus la `25s` (zero trafic în standby).
  2. **Eliminare corupere episoade & suprascriere din React state vechi (`src/views/SmartTvLampaViewCore.tsx`):**
     - `markPlayingState` folosește acum `selectedSeasonRef` / `selectedEpisodeRef` live, verifică `vodId + season + episode` pe `lastPlaybackTimeRef`, nu mai face `Math.max` peste alt episod și actualizează atomic atât `currentTime`/`duration`, cât și `episodeProgressMap[S{s}E{e}]`.
     - Adăugat `flushPlaybackOnClose()` (cu `immediateCloud: true`) pe toate ieșirile lipsă (`popstate`/Back, `handleHeaderCatalogBack`, schimbarea episodului și deschiderea unui titlu nou) cu resetarea `lastPlaybackTimeRef`.
     - Protejat `watchProgressMapRef.current` și healer-ul de postere/metadate să nu mai suprascrie progresul live din redare cu React state vechi.
  3. **Reluare instantă pe VK / HLS & fix dublare `streamOffset` (`src/components/tv/VodNativeHlsPlayer.tsx`, `src/utils/vodSeekHelpers.ts`):**
     - La schimbarea episodului, `streamOffsetRef` rămâne `0` pe stream-urile non-FileList (HLS/VK/Kinozal), eliminând dublarea `effectiveTime` (`2 × startAtSeconds`).
     - La fallback `direct_mp4_stream` → `hls.js` (ex. VK Video pe LG TV), se curăță `video.onloadedmetadata` vechi, iar `MANIFEST_PARSED` nu mai blochează seek-ul inițial timp de `16s` (redus cooldown HLS la `4s`, aplicare imediată pe `loadedmetadata`/`playing`).
     - Adăugat `flushNow = true` pe unmount și pe toate acțiunile de seek din `VodNativeHlsPlayer.tsx`.
  4. **Test unitar (`tests/vodSeekAndEpisodeNav.test.ts`):** Verifică declanșarea imediată a seek-ului de reluare pe HLS (VK `3225s / 6336s`).
- **De ce:** Utilizatorul a raportat pierderea / nereluarea progresului de vizionare (confirmat în `filmio.log` pe `Кстати` S1E109/E110 redat pe LG TV fără salvare și cu fallback VK MP4 → HLS).
- **Fișiere:** `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/utils/vodSeekHelpers.ts`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 14:39 — Deschidere folder/album la click pe copertă în Filmio Hi-Fi (Play doar pe butonul ▶)
- **Autor:** Antigravity
- **Ce:**
  - În `src/components/hifi/RoonHomeView.tsx`, click-ul pe coperta sau titlul oricărui card din **FLAC & Hi-Res noi** deschide acum direct folderul/tracklist-ul acelui album FLAC în `FlacLibraryPanel` (cu buton `← Acasă`), iar în **Ascultate recent** și **Din Mediateca ta** deschide pagina albumului.
  - Redarea instantă pornește **exclusiv** la apăsarea butonului rotund `▶` (cu `e.stopPropagation()`).
  - Adăugat suport `initialTorrentSelection` + `onReturnToHome` în `src/components/hifi/FlacLibraryPanel.tsx` și conectat din `src/views/HiFiRoonView.tsx`.
- **De ce:** Utilizatorul nu putea alege piesele din albumul FLAC de pe Acasă deoarece click-ul pe copertă pornea imediat prima piesă în loc să intre în folderul cu piese.
- **Fișiere:** `src/components/hifi/RoonHomeView.tsx`, `src/components/hifi/FlacLibraryPanel.tsx`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 14:35 — Eliminare buton săgeată „Înapoi la Filmio” din stânga titlului „Filmio Hi-Fi”
- **Autor:** Antigravity
- **Ce:** Eliminat butonul rotund `←` (`Înapoi la Filmio`) de lângă titlul „Filmio Hi-Fi” din bara de sus (mobil/tabletă) și din sidebar-ul desktop în `src/views/HiFiRoonView.tsx` (păstrând neatins butonul real de navigare `←` din interiorul paginilor Artist/Album/Now Playing).
- **De ce:** Utilizatorul a semnalat că butonul `←` de lângă logo-ul „Filmio Hi-Fi” îl derutează.
- **Fișiere:** `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 14:30 — MiniPlayer Picture-in-Picture flotant în Filmio Hi-Fi / Roon (`/hifi`)
- **Autor:** Antigravity
- **Ce:**
  - Extins `src/components/player/MusicPipPlayer.tsx` cu temă aurie opțională (`accentTheme="gold"`), etichetă `brandLabel` + `zoneLabel` (afișează zona Sonos/Devialet activă), suport copertă FLAC locală (`/api/music-library/cover`) și fallback interactiv flotant în colț (`inAppMiniOpen`) atunci când browserul nu expune Document PiP / Video PiP (ex. iPad/iPhone PWA sau HTTP LAN fără PiP).
  - Adăugat butonul `MiniPlayer` (`PictureInPicture2`, `data-hifi-pip-btn="true"`) în `src/components/hifi/RoonBottomBar.tsx` și `src/components/hifi/RoonNowPlayingView.tsx` și montat `<MusicPipPlayer />` în `src/views/HiFiRoonView.tsx` conectat complet la Play/Pause, Next/Prev, Seek, Shuffle/Repeat, Favorite și volum Sonos/local.
- **De ce:** Utilizatorul a cerut posibilitatea de a deschide MiniPlayer flotant (Picture-in-Picture) și din playerul Filmio Hi-Fi / Roon (`/hifi`).
- **Fișiere:** `src/components/player/MusicPipPlayer.tsx`, `src/components/hifi/RoonBottomBar.tsx`, `src/components/hifi/RoonNowPlayingView.tsx`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 14:15 — Fix Control Volum Sonos în Muzică (`/tv`) și Filmio Hi-Fi (`/hifi`) pe TV, iPad, iPhone și MacBook
- **Autor:** Antigravity
- **Ce:**
  1. **Client & Server Audio Zones (`src/server/audioZonesProtocol.ts`, `src/services/audioZonesClient.ts`, `src/server/audioZonesServer.ts`):**
     - Eliminat blocajul de mute permanent: ridicarea volumului peste `0%` dezactivează automat `muted` atât optimist în client, cât și prin `SetMute(0)` / `SetGroupMute(0)` pe Sonos/Devialet (`computeZoneVolumeUpdate`), iar coborârea la `0%` nu mai blochează zona pe `muted: true`.
     - Adăugat coalescere / serializare per zonă (~70ms debounce + 1 cerere SOAP activă per zonă + flush garantat pe valoarea finală) și lock optimist de 2.5s contra suprascrierii de către polling-ul la 3.5s/4s (fără flood UPnP la drag și fără snap-back).
     - Adăugat fallback automat de la `SetGroupVolume` la `SetVolume` dacă topologia de grup Sonos se schimbă între poll-uri.
  2. **Tab Muzică (`/tv` — `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`):**
     - Eliminat filtrul `activeMusicBackendRef.current === 'zone'` din `handleChangeMusicVolume` și `handleToggleMusicMute` (anterior volumul Sonos nu răspundea deloc dacă redarea era pe pauză, pornită din `/hifi` sau după reload!).
     - Sincronizat bara de volum din Muzică direct cu `activeHardwareZone.volume` / `activeHardwareZone.muted`, adăugat butoane `-` / `+` (±5%) + procent și vizibilitate de la `lg:` (`>= 1024px`).
     - Reparare telecomandă Smart TV: `keydown`-ul global nu mai face `blur()` pe `<input type="range">` și nu mai fură `ArrowLeft` / `ArrowRight` de pe sliderele de volum; `AudioZonesModal` are acum `data-audio-zones-modal="true"`.
  3. **Filmio Hi-Fi (`/hifi` — `src/components/hifi/RoonBottomBar.tsx`, `src/components/hifi/RoonNowPlayingView.tsx`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/HiFiRoonView.tsx`):**
     - Bara de volum din `RoonBottomBar` este acum vizibilă de la `md:` (iPad Portrait/Landscape + Desktop) cu zonă tactilă `h-8` (`touch-action: none`).
     - Adăugat control inline de volum (`Mute`, `-5%`, slider `h-9`, `+5%`, `%`) direct în `RoonNowPlayingView` (pentru iPhone/iPad/Desktop) și butoane `-5%` / `+5%` + slider tactil `h-8` în `AudioZonesDrawer`.
  4. **Teste unitare (`tests/audioZonesProtocol.test.ts`):** Acoperire completă pentru `computeZoneVolumeUpdate`.
- **De ce:** Schimbarea volumului când ieșirea audio era pe Sonos eșua în Muzică (`/tv` — blocată de `activeMusicBackendRef` + telecomandă + volum nesincronizat) și sărea înapoi la `0%` sau se bloca la drag/mute în `/hifi` și `AudioZonesDrawer`.
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/services/audioZonesClient.ts`, `src/server/audioZonesServer.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/hifi/RoonBottomBar.tsx`, `src/components/hifi/RoonNowPlayingView.tsx`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/HiFiRoonView.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 14:01 — Compatibilitate LG webOS Chromium 68 (`AbortSignal.timeout` + `String.prototype.matchAll` polyfill & `/api/tv-log` pe QNAP)
- **Autor:** Antigravity
- **Ce:**
  - Adăugat polyfill ES5 pentru `AbortSignal.timeout` și `String.prototype.matchAll` în `index.html` (apelate de `audioZonesClient.ts`, `musicLibraryClient.ts`, `hifiCatalogService.ts` și `hifiLyricsService.ts`, inexistente pe LG webOS Chromium 68).
  - Adăugat ruta `/api/tv-log` direct în `server/stream-server.ts` pentru a înregistra instant în `filmio.log` orice eroare raportată de televizorul LG.
- **De ce:** Asigurarea stabilității complete pe QNAP local (`http://192.168.2.92:8769/tv`) pentru browserul vechi LG webOS Chromium 68.
- **Fișiere:** `index.html`, `server/stream-server.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 13:50 — Instalare PWA „Filmio Hi-Fi” în Chrome, MacBook, iPad & iPhone (Manifest Dedicat `/hifi-manifest.webmanifest`, Iconițe Dedicate, SW pe HTTPS & Buton `Instalează aplicația`)
- **Autor:** Antigravity
- **Ce:**
  1. **Manifest & Iconițe Dedicate Filmio Hi-Fi (`public/hifi-manifest.webmanifest`, `public/icons/hifi-180.png`, `hifi-192.png`, `hifi-512.png`, `public/_headers`):**
     - Creat identitate PWA separată cu `"id": "/hifi"`, `"start_url": "/hifi"`, `"scope": "/hifi"`, `"name": "Filmio Hi-Fi"`, `"display": "standalone"` și iconițe PNG 192/512 (`any` + `maskable`) + 180 (`apple-touch-icon`), astfel încât Chrome să permită instalarea **Filmio Hi-Fi** ca aplicație separată chiar dacă `Filmio` (`/tv`) este deja instalată.
  2. **Injectare Manifest + Service Worker pe HTTPS (`index.html`, `server/stream-server.ts`, `src/main.tsx`):**
     - Pe rutele `/hifi`, `index.html` și `server/stream-server.ts` servesc direct `hifi-manifest.webmanifest`, `hifi-180.png` și `title: Filmio Hi-Fi`, iar `src/main.tsx` păstrează Service Worker-ul activ pe tunelurile HTTPS (`*.trycloudflare.com` + `filmio.my`) pentru instalabilitate completă Chrome.
  3. **Buton 1-Click `Instalează aplicația` (`index.html`, `src/views/HiFiRoonView.tsx`):**
     - Captat timpuriu evenimentul `beforeinstallprompt` în `index.html` și afișat butonul nativ **`Instalează aplicația`** în Sidebar și header-ul mobil/tabletă.
- **De ce:** Utilizatorul a cerut să poată instala Filmio Hi-Fi ca aplicație din Chrome (nu apărea opțiunea pe HTTP LAN și din cauza manifestului partajat cu `/` + dezînregistrării SW pe tunelul HTTPS).
- **Fișiere:** `public/hifi-manifest.webmanifest`, `public/icons/hifi-180.png`, `public/icons/hifi-192.png`, `public/icons/hifi-512.png`, `public/_headers`, `index.html`, `src/main.tsx`, `server/stream-server.ts`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 10:58 — Fix Redare FLAC Blocat pe Spinner pe iPad Safari, Failover Automat Seederi Morți (`504` → Filmio Core), Parser Artiști cu Cratimă & Sortare Multi-Disc
- **Autor:** Antigravity
- **Ce:**
  1. **Transcodare FLAC automată pe Safari iPadOS/iOS/macOS și în LAN (`src/views/HiFiRoonView.tsx`):** Adăugat `browserRequiresFlacTranscode()` (WebKit/Safari nu redă `.flac` brut în `<audio>`), activând transcodarea live `?arc=320` atât în LAN cât și Remote pentru iPad/iPhone Safari, păstrând FLAC brut bit-perfect pe Chrome/Edge/Firefox și Sonos/Devialet.
  2. **Protecție anti-spinner infinit pe torente fără seederi activi (`src/server/musicLibraryServer.ts`, `src/views/HiFiRoonView.tsx`):** `waitForFirstTorrentChunk(rs, req, 8500)` verifică în maxim 8.5s primirea primului pachet P2P înainte de a trimite `200`/`206` (altfel returnează curat `504`), iar player-ul face failover automat pe Filmio Core M4A pentru exact aceeași piesă (cu Signal Path transparent) ca să pornească redarea în loc să se blocheze pe spinner.
  3. **Parser Artiști cu Cratimă & Sortare Multi-Disc (`src/server/musicLibraryHelpers.ts`, `src/server/musicLibraryServer.ts`, `tests/musicLibraryHelpers.test.ts`):** `Jean-Michel Jarre - Oxygene - Trilogy` nu mai este tăiat în `Jean` / `Michel Jarre`, iar albumele multi-CD/box-set sunt sortate natural pe foldere/discuri (`Pt. 1..6`, apoi `Pt. 7..13`, apoi `Pt. 14..20`).
- **De ce:** Utilizatorul a semnalat în captură că `Oxygene, Pt. 1` rămânea blocat pe spinner pe iPad, artistul apărea `Jean`, iar piesele de pe cele 3 discuri erau amestecate (`1, 14, 7, 15, 2, 8`).
- **Fișiere:** `src/server/musicLibraryHelpers.ts`, `src/server/musicLibraryServer.ts`, `src/views/HiFiRoonView.tsx`, `tests/musicLibraryHelpers.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 10:40 — Fix Scroll Blocat pe iPadOS/iOS în `/hifi` (`index.html` `touchmove` `preventDefault()` + `hifi-mode` CSS + GPU Blur)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat blocarea `touchmove` pe `/hifi` (`index.html`):** Handler-ul global `isIosDevice` din `index.html` (`{ passive: false }`) oprea cu `e.preventDefault()` fiecare gest vertical pe iPad/iPhone Safari din `/hifi` (deoarece bucla se oprea înainte de `document.body`/`documentElement`). Adăugat bypass imediat pentru `/hifi` / `.apple-hifi-root`, deblocând scroll-ul nativ 120Hz ProMotion cu inerție.
  2. **Deblocare `smart-tv-mode` și `overflow-x: clip` (`src/App.tsx`, `src/index.css`):** Adăugată clasa `html.hifi-mode` (și eliminată `smart-tv-mode` la intrarea în `/hifi`) cu `overflow-x: clip`, `overflow-y: visible`, `overscroll-behavior-y: auto` și `-webkit-overflow-scrolling: touch` pe iPadOS/iOS/Desktop (păstrând `ios-pwa-standalone` separat).
  3. **Optimizare GPU WebKit (`src/views/HiFiRoonView.tsx`):** Stratul ambiental `fixed` redus la `blur-[48px]` și izolat GPU (`transform-gpu`, `willChange: 'transform'`) pentru scroll fluid la 120fps pe iPad.
- **De ce:** Utilizatorul a raportat că scroll-ul sus-jos pe iPad era extrem de greu; reprodus cu Playwright iPad UA (`defaultPrevented: True` + `htmlOverflowX: 'hidden'`).
- **Fișiere:** `index.html`, `src/App.tsx`, `src/index.css`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:55 — Motor QNAP Core Auto-Advance Piesă după Piesă pe Sonos/Devialet (cu Pre-Warm 25s, Shuffle/Repeat Sync & Fix Timeout 25s pe Piese Lungi)
- **Autor:** Antigravity
- **Ce:**
  1. **Motor Server-Side Auto-Advance pe QNAP (`src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `tests/audioZonesProtocol.test.ts`):**
     - Implementat `shouldAutoAdvanceZone` și `pickNextQueueTrack` cu teste unitare (**66/66 PASS**).
     - QNAP Core monitorizează la 2.5s exclusiv zonele aflate activ în redare (zero trafic/CPU când sunt pe pauză/oprite), **pre-încălzește următoarea piesă M4A cu 25s înainte de final** pentru tranziții `< 1s` și trece automat la piesa următoare din `activeQueueByCoordinatorId` (până la 150 piese) imediat ce Sonos trece natural din `PLAYING` → `STOPPED` — **inclusiv cu iPhone/iPad blocat sau tab-ul închis**!
     - Nu declanșează auto-advance pe Pause/Stop manual din aplicație sau din aplicația oficială Sonos (`PAUSED_PLAYBACK`), nici pe Radio Live sau în fereastra de pornire de 6s.
     - Înlocuit `AbortSignal.timeout(25_000)` pe `handleZoneStreamServing` cu timeout doar pe headere (nu mai taie piese lungi de 6–10 minute în timpul redării pe Sonos!).
  2. **Sincronizare Shuffle, Repeat & Coadă Continuă (`src/services/audioZonesClient.ts`, `src/views/HiFiRoonView.tsx`):**
     - Trimis `shuffle` și `repeat` la `/api/audio-zones/play` și live la toggle (`action: 'mode'`), plus garantarea unei cozi multi-piesă (dacă dai Play pe o singură piesă, continuă automat din Mediatecă/Referință).
- **De ce:** Utilizatorul a semnalat că redarea pe Sonos se oprea după o singură piesă în loc să continue piesă după piesă.
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/views/HiFiRoonView.tsx`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:49 — Roon ARC Remote Access (Acces securizat din afara rețelei prin `https://filmio.my/hifi` + Transcodare Live `?arc=320` pe QNAP + Auto-Reconnect Tunel Cloudflare)
- **Autor:** Antigravity
- **Ce:**
  1. **Transcodare Live Roon ARC pe QNAP (`src/server/musicLibraryServer.ts`):**
     - Adăugat suport `?arc=320` (plus `&start=<sec>` pentru seek pe biblioteca locală) pe ambele rute de streaming (`/api/music-library/stream/...` și `/api/music-library/torrents/stream/...`), transcodând live FLAC → `audio/mpeg` 320 kbps (`libmp3lame`) pentru redare instantă pe 4G/5G, Safari iOS/iPadOS și CarPlay, plus fallback automat dacă browserul respinge un FLAC 24-bit/96kHz brut.
  2. **Descoperire 4G/5G Rezilientă & Protecție Anti-Sonos Acasă (`src/services/deviceContinuityService.ts`, `src/services/audioZonesClient.ts`, `src/services/musicLibraryClient.ts`):**
     - Mărit timeout-urile de descoperire tunel cloud (`/api/tv-bridge`: 5.5s, probe HTTPS: 5.0s), adăugat auto-self-heal în `refreshAudioZones` dacă URL-ul tunelului Cloudflare s-a rotit după un reboot QNAP, și ascultători reactivi `aether:local-bridge-changed` în `useAudioZones`, `RoonHomeView.tsx` și `FlacLibraryPanel.tsx`.
     - În modul Remote (`https://filmio.my/hifi`), redarea pornește implicit în siguranță pe **`Acest dispozitiv`** (nu pornește accidental boxele Sonos de acasă când apeși Play pe 4G/5G), păstrând în continuare zonele `Living Room` / `Living Room 2` vizibile și controlabile la cerere.
  3. **UI Roon ARC & Coperți Remote (`src/views/HiFiRoonView.tsx`, `src/components/hifi/RoonHomeView.tsx`, `src/components/hifi/RoonNowPlayingView.tsx`, `src/components/hifi/RoonBottomBar.tsx`):**
     - Indicator live **`QNAP ARC · Remote`** + buton **`Reconectează ARC`** + selector **`Calitate ARC: 320k / FLAC`** și `Signal Path` transparent pentru ARC (`Lossless ARC` vs `High Quality ARC · 320 kbps`).
     - Rezolvate toate coperțile relative `/api/music-library/...` prin `buildLocalLibraryAssetUrl` pentru afișare curată pe `https://filmio.my/hifi`.
- **De ce:** Utilizatorul a cerut să poată accesa aplicația Roon / QNAP Hi-Fi Core și din afara rețelei de acasă (4G/5G, birou, mașină).
- **Fișiere:** `src/server/musicLibraryServer.ts`, `src/services/deviceContinuityService.ts`, `src/services/audioZonesClient.ts`, `src/services/musicLibraryClient.ts`, `src/views/HiFiRoonView.tsx`, `src/components/hifi/RoonHomeView.tsx`, `src/components/hifi/RoonNowPlayingView.tsx`, `src/components/hifi/RoonBottomBar.tsx`, `src/components/hifi/FlacLibraryPanel.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:30 — Arhitectură Autentică Roon 2.0 + Apple HIG 2026 (Sidebar Desktop + Bară Persistentă Transport/Waveform/Signal Path + Acasă Editorial + Now Playing cu Versuri Live Sincronizate)
- **Autor:** Antigravity
- **Ce:**
  1. **Serviciu Versuri Live Sincronizate (`src/services/hifiLyricsService.ts`, `tests/musicEncyclopedia.test.ts`):**
     - Integrat `lrclib.net` cu parser LRC (`parseLrcSyncedLyrics`) și evidențiere/auto-scroll linie cu linie în sincron cu redarea (`findActiveLyricIndex`) + click pe orice vers pentru seek direct pe Sonos/local (**64/64 PASS**).
  2. **Pagina Editorială Roon „Acasă” (`src/components/hifi/RoonHomeView.tsx`):**
     - Înlocuit ecranul de start izolat cu o revistă muzicală Roon: salut personalizat (`JEKA` + statistici bibliotecă & zonă activă), banner `În redare`, raft `Ascultate recent`, portrete circulare `Artiștii tăi`, raft live `FLAC & Hi-Res noi` și grilă vizuală `Din Mediateca ta`.
  3. **Roon Full-Screen „Now Playing” (`src/components/hifi/RoonNowPlayingView.tsx`):**
     - 4 moduri dedicate în stil Roon: **`Copertă`** (album sleeve + Signal Path + bio), **`Versuri`** (versuri sincronizate live pe `elapsedSec`), **`Artist & Album`** (biografie completă, discografie, artiști similari) și **`Coadă`**.
  4. **Shell Roon Autentic + Bară Persistentă de Redare (`src/components/hifi/RoonBottomBar.tsx`, `src/views/HiFiRoonView.tsx`):**
     - Adăugat **Sidebar stânga Roon / Apple HIG 2026** pe desktop (`lg+`, 2 niveluri: `Navigare`, `Biblioteca mea` cu contoare, `Zone Audio` live cu switch 1-click), bară superioară globală cu căutare Apple Spotlight + selector profil (`JEKA`), și **Bară Persistentă Roon jos** vizibilă permanent pe orice ecran (copertă, titlu/artist, ♥, transport, **Signal Path dot interactiv** cu popover, **waveform interactiv 48 bare**, versuri, **sertar lateral Coadă**, selector zonă & slider volum). Pe iPhone (`< sm`) se adaptează automat în mini-player flotant Liquid Glass deasupra barei cu 5 tab-uri iOS 26.
- **De ce:** Utilizatorul a cerut explicit ca aplicația să arate și să funcționeze autentic precum Roon (`https://roon.app/`) combinat cu rigorile `apple-design` (Apple HIG 2026).
- **Fișiere:** `src/services/hifiLyricsService.ts`, `src/components/hifi/RoonHomeView.tsx`, `src/components/hifi/RoonNowPlayingView.tsx`, `src/components/hifi/RoonBottomBar.tsx`, `src/views/HiFiRoonView.tsx`, `tests/musicEncyclopedia.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:17 — Fix Tab „Radio” Blocat pe Spinner Infinit (`useEffect` Self-Cancellation)
- **Autor:** Antigravity
- **Ce:**
  - Eliminat `isLoadingRadio` din lista de dependențe a `useEffect`-ului care încarcă posturile radio în [HiFiRoonView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/HiFiRoonView.tsx) (când `setIsLoadingRadio(true)` declanșa re-randarea, cleanup-ul seta `cancelled = true` și bloca definitiv spinner-ul pe `Se încarcă posturile radio...`).
  - Adăugat `radioLoadedRef`, buton de reîncărcare în caz de eroare rețea și `onError` pe logo-urile posturilor radio.
- **De ce:** Utilizatorul a semnalat că tab-ul `Radio` rămânea blocat infinit pe `Se încarcă posturile radio...`.
- **Fișiere:** `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:15 — Fix Eroare Sonos `UPnP Pause failed (500 code=701)` + Reset Signal Path la Schimbarea Zonei
- **Autor:** Antigravity
- **Ce:**
  - În `audioZonesServer.ts` (`POST /api/audio-zones/transport`), eroarea Sonos UPnP `code=701` (`Transition not available`, emisă când boxa e deja `STOPPED`/`PAUSED`) pe acțiunile `pause`/`stop` este tratată acum idempotent ca `200 OK` (elimină definitiv banner-ul galben `UPnP Pause failed (500 code=701 UPnPError)`).
  - În `HiFiRoonView.tsx` (`handleSelectZone`), trimite `pause` spre vechea zonă doar dacă chiar redă, și recalculează imediat `activeSignalPath` când comuți pe `Acest dispozitiv` (nu mai rămâne afișat vechiul `Living Room (Sonos Arc)` / `FLAC 16/44` când ai trecut pe redare locală).
- **De ce:** Utilizatorul a surprins în captură eroarea `UPnP Pause failed (500 code=701 UPnPError)` și cardul Signal Path rămas pe `Living Room (Sonos Arc)` după comutarea pe `Acest dispozitiv`.
- **Fișiere:** `src/server/audioZonesServer.ts`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:11 — Fix Scroll cu Rotița Mouse-ului / Trackpad pe `/hifi` (Eliminat Blocajul `overscroll-behavior-y: none` pe `body`/`#root`)
- **Autor:** Antigravity
- **Ce:**
  - Separat regula globală `html, body, #root` în [index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css): `overscroll-behavior-y: none` rămâne exclusiv pe `html`, iar `body` și `#root` folosesc `overflow-x: clip` (fără a deveni scroll-containere verticale imbricate care înghițeau evenimentele `wheel` în Chrome/Safari pe paginile cu scroll de document precum `/hifi`).
  - Adăugat suport nativ de scroll în `html.ios-pwa-standalone .apple-hifi-root` pentru iPhone/iPad PWA Standalone.
- **De ce:** Utilizatorul a semnalat că pe pagina `/hifi` scroll-ul din rotița mouse-ului nu funcționa (mergea doar trăgând de scrollbar).
- **Fișiere:** `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:08 — Persistență Instantă la Refresh (`Cmd+R`) + Citire Metadate Live DIDL-Lite direct din Sonos
- **Autor:** Antigravity
- **Ce:**
  - În `audioZonesServer.ts` (`hydrateZoneLiveState`), `GetPositionInfo` citește acum și `TrackMetaData` (`dc:title`, `dc:creator`, `upnp:album`, `upnp:albumArtURI`) ca fallback real direct din boxa Sonos — inclusiv după un restart de server QNAP sau dacă muzica a pornit din aplicația Sonos/Spotify Connect.
  - În `HiFiRoonView.tsx`, piesa curentă și coada se salvează în `sessionStorage` (`filmio_hifi_last_session_v1`) și se reconciliază live cu QNAP Core la refresh, astfel încât `Cmd+R` / `Cmd+Shift+R` să păstreze imediat exact piesa activă (fără revenire la *Keith Don't Go*).
- **De ce:** Utilizatorul a semnalat că după refresh în timp ce *Michael Jackson* cânta pe Sonos, player-ul se reseta vizual la *Keith Don't Go*.
- **Fișiere:** `src/server/audioZonesServer.ts`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:03 — Fix Căutare Blocată pe „Daft Punk” în Tab-ul FLAC (One-Shot `initialSearchQuery`)
- **Autor:** Antigravity
- **Ce:**
  - `flacInitialQuery` din `HiFiRoonView.tsx` se consumă acum o singură dată (`onConsumeInitialQuery`) și se resetează automat la apăsarea tab-ului `FLAC` din meniu, astfel încât revenirea din `Consolă` în `FLAC` să nu mai reintroducă vechiul artist căutat (ex. `Daft Punk`) și să arate curat catalogul `Cele mai noi`.
- **De ce:** Utilizatorul a semnalat că după ce a intrat din pagina *Daft Punk* în `FLAC`, câmpul de căutare rămânea blocat pe „Daft Punk” la fiecare revenire în tab-ul `FLAC`.
- **Fișiere:** `src/views/HiFiRoonView.tsx`, `src/components/hifi/FlacLibraryPanel.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-03 00:01 — Sincronizare Multi-Dispozitiv Roon Remote (MacBook ↔ iPad ↔ iPhone) + MediaSession (Taste MacBook F7/F8/F9 & Lock Screen iPad/iPhone pe Sonos)
- **Autor:** Antigravity
- **Ce:**
  1. **Sincronizare reală a sesiunii & Cozii pe QNAP Core (`audioZonesServer.ts`, `audioZonesClient.ts`, `HiFiRoonView.tsx`):**
     - QNAP Core păstrează acum și coada activă per coordonator Sonos (`activeQueueByCoordinatorId`, max 60 piese) și o returnează în `GET /api/audio-zones/state?zoneId=...`.
     - La deschiderea `/hifi` pe iPad/iPhone/Mac în timp ce Sonos redă deja muzică, aplicația se conectează automat la zona activă (auto-attach one-shot) și hidratează live piesa curentă (copertă, artist, album, format) + întreaga coadă — Play/Pause, Next/Prev, Seek și Volum controlează direct aceeași sesiune Sonos de pe orice dispozitiv.
  2. **Taste media MacBook (`F7/F8/F9`, `Space`, `↑/↓`, `M`) & Lock Screen / Control Center iPad/iPhone pe Sonos (`HiFiRoonView.tsx`):**
     - Adăugat `navigator.mediaSession` complet (`MediaMetadata` cu coperta 1000×1000, `playbackState`, `setPositionState`, acțiuni `play/pause/nexttrack/previoustrack/seekto/stop`) ancorat printr-un `<audio>` silențios in-memory PCM WAV (0x80, 0 KB rețea) activ cât timp redă Sonos/Devialet, plus scurtături tastatură (`Space`, `MediaPlayPause`, `Shift+←/→`, `↑/↓` volum ±5%, `M` mute).
- **De ce:** Utilizatorul a întrebat de ce nu putea controla muzica de pe iPad când era pusă pe Sonos și de ce tastele media ale MacBook-ului nu funcționau (mergea doar din interfața aplicației).
- **Fișiere:** `src/server/audioZonesServer.ts`, `src/services/audioZonesClient.ts`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-02 23:52 — Fix Coperți Albe/Goale la Streaming Live FLAC (Player + Coadă + Deezer 1000×1000 pe QNAP)
- **Autor:** Antigravity
- **Ce:**
  1. **Rezolvat cauza rădăcină a coperților blocate gri (`musicLibraryServer.ts`, `FlacLibraryPanel.tsx`):**
     - În `/api/music-library/torrents/cover/:id`, fișierul imagine dintr-un torent FLAC era citit fără `select()` și fără timeout după ce se trimiteau deja headerele `HTTP 200`, blocând permanent toate `<img>`-urile din Player și `Coadă` (0 bytes). Acum apelează `select()` + buffering cu timeout strict `4.5s` și returnează `404` curat dacă peer-ii nu livrează coperta la timp.
     - Adăugat endpoint rapid pe QNAP `GET /api/music-library/album-cover?artist=...&album=...` (Deezer 1000×1000 cached 24h, validat strict prin `pickVerifiedAlbumArtwork` — rezolvă instant inclusiv titluri cu punctuație/typo precum *Metallica — Hardwired…To Self-Destruct*, *Daft Punk — Random Access Memories*, *Jean-Michel Jarre — Oxygene Trilogy*).
     - Inversat prioritatea în `FlacLibraryPanel.tsx` și `hifiCatalogService.ts`: coperta verificată CDN 1000×1000 are prioritate #1 (pornire instantă fără concurență P2P), iar coperta din torent rămâne fallback.
  2. **Backfill automat de copertă în Player + Coadă (`HiFiRoonView.tsx`):**
     - Adăugat `useEffect` protejat one-shot care completează automat coperta oficială în Player și `Coadă` dacă orice piesă redată nu are imagine sau imaginea eșuează, plus `onError` pe thumbnail-urile din `Coadă`.
- **De ce:** Utilizatorul a arătat că la redarea în streaming a albumului *Metallica — Hardwired To Self Destruct* pe Sonos `Living Room`, pătratul coperții din Player și cele 12 piese din `Coadă` rămâneau complet gri.
- **Fișiere:** `src/server/musicLibraryServer.ts`, `src/services/musicLibraryClient.ts`, `src/services/hifiCatalogService.ts`, `src/components/hifi/FlacLibraryPanel.tsx`, `src/views/HiFiRoonView.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-02 23:42 — Redesign Apple HIG 2026 pentru Tab-ul „FLAC” + Apple Search Capsule Unificată
- **Autor:** Antigravity
- **Ce:**
  1. **Galerie vizuală Apple Music cu coperți oficiale verificate (`FlacLibraryPanel.tsx`, `hifiCatalogService.ts`, `musicEncyclopediaHelpers.ts`, `tests/musicEncyclopedia.test.ts`):**
     - Înlocuit lista text de tip tracker BitTorrent cu o **galerie de albume cu coperți 1:1** (rezolvate progresiv și strict validate prin `pickVerifiedAlbumArtwork` — blochează automat coperțile altor artiști), cu **Clear Liquid Glass** (`apple-liquid-glass-clear`) doar pe controalele flotante de peste copertă (badge Lossless/24-bit cu icon Apple waveform + buton circular Play pentru streaming instant + buton discret Save/Cancel).
     - Eliminat checkbox-ul nativ HTML `[✓] Doar FLAC` (înlocuit cu **Apple Segmented Control** `Doar FLAC | Toate`), eliminat butonul alb detașat `Caută`, eliminat banner-ul gol `Niciun album în Samsung / Music`, și eliminat spam-ul de butoane albe `Redă` repetate pe fiecare rând (`buttons.md › Style` + `liquid-glass.md › Color budget` — un singur CTA prominent în pagina de detalii a albumului).
     - Adăugat pagină dedicată Apple Music **Detalii Album FLAC** cu ambient glow din copertă, listă live de piese streamabile 1-click și comutator `Grid | Listă` (cu coperți și în modul listă).
  2. **Coerență Apple Spotlight Search Capsule în `Mediatecă`, `FLAC` și `Descoperă` (`HiFiRoonView.tsx`):**
     - Unificat barele de căutare în capsule rotunjite cu spinner inline și buton `×` integrat.
- **De ce:** Utilizatorul a semnalat pe bună dreptate că tab-ul `FLAC` arăta ca o listă HTML generică (fără coperți, checkbox HTML nativ, butoane albe repetitive, culori amestecate) în loc să respecte strict `apple-design` (Apple HIG 2026).
- **Fișiere:** `src/components/hifi/FlacLibraryPanel.tsx`, `src/services/musicEncyclopediaHelpers.ts`, `src/services/hifiCatalogService.ts`, `src/views/HiFiRoonView.tsx`, `tests/musicEncyclopedia.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-02 23:28 — Tab „Mediatecă” (Sincronizat cu Profilurile & Favoritele Filmio Music) + Piese Populare Autentice per Artist
- **Autor:** Antigravity
- **Ce:**
  1. **Piese populare autentice fără dubluri `[Radio Edit]` și fără piese ale altor artiști (`musicLibraryServer.ts`, `musicEncyclopediaHelpers.ts`, `hifiCatalogService.ts`, `tests/musicEncyclopedia.test.ts`):**
     - Extins `/api/music-library/artist-extra` cu clasamentul real al pieselor populare din Deezer (`/artist/:id/top`), filtrat prin `filterAndDedupeArtistTopTracks`: exclude aparițiile guest pe albumele altor artiști (ex. *The Weeknd — Starboy* nu mai apare la *Daft Punk*) și deduplică versiunile `[Radio Edit]` / Single în favoarea versiunii integrale de pe albumul de studio (*Instant Crush, Get Lucky, Veridis Quo, One More Time, Around the World, Lose Yourself to Dance, Harder Better Faster Stronger, Something About Us, Giorgio by Moroder, Touch, Da Funk*).
     - Filtrat și grila `Albume & Discografie` din `hifiCatalogService.ts` pentru a exclude single-urile / EP-urile altor artiști (ex. *The Weeknd — Starboy [Kygo Remix]* și *Junior Kimbrough — I Gotta Try You Girl*).
     - Adăugat test unitar TDD dedicat (**62/62 PASS**).
  2. **Tab dedicat „Mediatecă” în Filmio Hi-Fi + ♥ Salvează din Player (`HiFiRoonView.tsx`):**
     - Conectat `musicProfileSyncService.ts` + selector de profil Filmio (`JEKA` / profilurile salvate) direct în noul tab **`Mediatecă`** (`Favorite`, `Recente`, `Artiști`), sincronizat bidirecțional cu Filmio Music, cu sub-tab-uri single-line și bară mobilă iOS 26 pe 5 tab-uri calibrate pentru iPhone `390×844` (zero overflow, zero wrap).
     - Adăugat butoanele **▶ Redă tot**, **Shuffle**, filtru instant `Caută`, buton **♥ Salvează / În Mediatecă** direct în player și scurtătură **Redă Mediateca mea** în panoul `Coadă`.
- **De ce:** Utilizatorul a semnalat că la *Daft Punk* apăreau dubluri *Radio Edit* și piese *The Weeknd* în loc de piesele populare reale ale trupei, și a cerut opțiunea de a-și alege și reda **Mediateca proprie** direct din Filmio Hi-Fi.
- **Fișiere:** `src/server/musicLibraryServer.ts`, `src/services/musicLibraryClient.ts`, `src/services/musicEncyclopediaHelpers.ts`, `src/services/hifiCatalogService.ts`, `src/views/HiFiRoonView.tsx`, `tests/musicEncyclopedia.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-02 23:02 — Streaming Instant FLAC Direct din Torent FileList (Fără Download Prealabil) + Anulare Instantă Descărcări
- **Autor:** Antigravity
- **Ce:**
  1. **Streaming Live FLAC din Torenți FileList (`musicLibraryServer.ts`, `audioZonesServer.ts`, `musicLibraryHelpers.ts`, `musicLibraryClient.ts`):**
     - Adăugat pool LRU de motoare P2P (`activeFlacStreamSessions`, max 3 sesiuni, cache pe SSD `torrent-cache/flac-stream`, auto-evict 12 min, niciodată `/tmp`) + endpoint-uri `GET /api/music-library/torrents/:id/files` (listare piese în `<0.4s` fără download audio), `GET /api/music-library/torrents/cover/:id` și `GET/HEAD /api/music-library/torrents/stream/:torrentId/:fileIdx.:ext` cu `Range 206` Bit-Perfect și resample live `24-bit/48kHz` pentru Sonos S2 când albumul e 96/192kHz.
     - Prioritizare exclusivă a piesei redate (`select()`/`deselect()`) pentru pornire rapidă și integrare directă în `audioZonesServer.ts` (redare directă LAN pe Sonos S2 și Devialet Phantom 108 dB).
  2. **Anulare instantă descărcări + curățare automată + fix duplicate-announce (`musicLibraryServer.ts`, `FlacLibraryPanel.tsx`):**
     - Adăugat `POST /api/music-library/downloads/cancel` + `activeDownloadControllers`: oprire imediată `rs`/`ws` și `engine.destroy()`, ștergere automată fișiere `.part`, folder temporar `.filmio-flac-tmp/<jobId>` și folder gol, plus închidere automată a sesiunii de streaming pe același `torrentId` înainte de download (`destroyFlacStreamSession`) pentru a evita blocarea de către tracker-ul privat FileList.
     - În UI, fiecare album FileList FLAC are buton principal **▶ Redă** (streaming instant), listă expandabilă de piese redabile 1-click, buton secundar opțional **Salvează** și buton roșu **✕ Anulează** pe orice descărcare activă.
     - Verificat live pe QNAP + Sonos S2: *Michael Jackson — Billie Jean* (FLAC 16/44.1 **Lossless Bit-Perfect**, `0.36 s`) și *Metallica — Hardwired* (FLAC Studio Master **24-bit / 192 kHz**, 3,07 GB → streaming live `Enhanced Lossless 24/48` pe Sonos S2 în `0.06 s`, `PLAYING 2s→6s→9s`, zero `Could not satisfy length`).
- **De ce:** Utilizatorul a cerut redare în streaming a albumelor FLAC din FileList exact ca la filme (fără a fi obligat să descarce întreg albumul înainte) și posibilitatea de a anula imediat o descărcare pornită din greșeală.
- **Fișiere:** `src/server/musicLibraryHelpers.ts`, `src/server/musicLibraryServer.ts`, `src/server/audioZonesServer.ts`, `src/services/musicLibraryClient.ts`, `src/components/hifi/FlacLibraryPanel.tsx`, `src/views/HiFiRoonView.tsx`, `tests/musicLibraryHelpers.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-02 22:53 — Curățare Texte Explicative din UI Hi-Fi + Selector Direct Folder QNAP (Scanare & Salvare FLAC)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat toate textele explicative și placeholder-ele lungi** din [FlacLibraryPanel.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/hifi/FlacLibraryPanel.tsx), [HiFiRoonView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/HiFiRoonView.tsx), [HiFiArtistAlbumExplorer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/hifi/HiFiArtistAlbumExplorer.tsx) și [AudioZonesDrawer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/hifi/AudioZonesDrawer.tsx):
     - Șters cardul gol „Biblioteca locală FLAC este pregătită / Alege orice album...”, subtitlurile descriptive („Descărcare directă pe SSD...”, „Redare directă prin QNAP Core...”, „Redare locală pe telefon, iPad...”) și exemplele lungi din barele de căutare (`placeholder="Caută"`).
  2. **Selector direct de folder QNAP cu persistență (`musicLibraryServer.ts`, `musicLibraryClient.ts`, `FlacLibraryPanel.tsx`):**
     - Adăugat endpoint-urile `/api/music-library/folders` (listare foldere strict în share-urile montate `/share/CACHEDEV*_DATA`, ex. `Samsung`, `Samsung / Music`, `Movies`) și `POST /api/music-library/config` (salvare persistentă în `.filmio-music-config.json`, creare opțională subfolder + rescanare imediată).
     - Toate descărcările FLAC din FileList și scanarea bibliotecii merg direct în folderul ales de utilizator pe QNAP.
  3. **Corectat coperta *Pink Floyd — The Dark Side of the Moon* (`HiFiRoonView.tsx`):** înlocuit URL-ul greșit din `REFERENCE_HIFI_TRACKS` cu coperta oficială autentică *The Dark Side of the Moon* (verificată vizual împreună cu toate cele 4 coperți de referință: Nils Lofgren, Daft Punk, Yosi Horikawa, Pink Floyd).
- **De ce:** Utilizatorul a cerut eliminarea textelor explicative inutile din interfață și din barele de căutare, plus posibilitatea clară de a alege direct folderul său de muzică de pe QNAP pentru salvare și indexare, și a semnalat coperta greșită pe piesa *Pink Floyd — Money*.
- **Fișiere:** `src/server/musicLibraryServer.ts`, `src/services/musicLibraryClient.ts`, `src/components/hifi/FlacLibraryPanel.tsx`, `src/views/HiFiRoonView.tsx`, `src/components/hifi/HiFiArtistAlbumExplorer.tsx`, `src/components/hifi/AudioZonesDrawer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-12-02 22:45 — Fix Bug „Da → Leonardo da Vinci” + Enciclopedie Editorială Vizuală & Pagini Complete de Artist / Album clicabile din Player (Roon × Apple Music)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminare definitivă bug potrivire artist (`src/services/musicEncyclopediaHelpers.ts`, `src/services/musicEncyclopediaService.ts`, `tests/musicEncyclopedia.test.ts`):**
     - Reparat regex-ul `cleanPrimaryArtistName` (necesită limite stricte de cuvânt `\b` pentru `feat`/`ft`/`featuring`/`with`, păstrând și `&` din nume oficiale de trupe): anterior `ft\.?` tăia „Daft Punk” în „Da” (și „Taylor Swift”, „Kraftwerk”, „Soft Cell”), iar Wikipedia potrivea „Leonardo da Vinci”.
     - Întărit `scoreArtistCandidate` (respinge strict pagini fără potrivire reală de titlu și personalități istorice non-muzicale), adăugat `pageimages` (portrete Wikipedia HD), invalidat automat cache-ul vechi `aether_music_encyclopedia_v1` → `v2` și adăugate 3 teste TDD dedicate (**61/61 PASS**).
  2. **Endpoint Portrete Artist & Artiști Similari + Motor Discografie (`src/server/musicLibraryServer.ts`, `src/services/musicLibraryClient.ts`, `src/services/hifiCatalogService.ts`):**
     - Adăugat `/api/music-library/artist-extra?name=...` pe QNAP (cache 30 min, 0 SSRF) care extrage portretul studio `1000×1000`, numărul de ascultători și top 10 artiști similari cu portrete reale din Deezer public API, combinat cu **iTunes Search/Lookup** (discografie completă, piese populare, lista integrală numerotată de piese a fiecărui album) + **Wikipedia/MusicBrainz** + piesele locale FLAC de pe SSD QNAP.
  3. **Interfață Editorială Roon × Apple Music (`src/components/hifi/HiFiArtistAlbumExplorer.tsx`, `src/views/HiFiRoonView.tsx`, `src/components/hifi/FlacLibraryPanel.tsx`):**
     - **Link-uri clicabile direct din Player, Coadă și Descoperă:** click pe **numele artistului** (cu mini-portret), **numele albumului** sau **coperta 1:1** deschide pagina editorială completă a Artistului sau Albumului cu bară persistentă Mini Now-Playing și navigare `Înapoi` pe stivă (`Artist ↔ Album ↔ Artist Similar`).
     - **Tab Enciclopedie refăcut vizual:** banner editorial cu portretul real al artistului, metadate (origine, ani, ascultători, genuri), biografie verificată expandabilă, card **Despre album** cu copertă reală + buton **Vezi lista completă de piese**, bandă **Discografie** și portrete rotunde **Artiști similari**.
     - Conectat butonul **Caută albume FLAC / FLAC Lossless** din pagina Artist/Album direct în tab-ul `FLAC` pre-filtrat pe FileList Category 11, și filtrat `AbortError` la comutarea rapidă între piese.
  4. **Verificare live QNAP + Playwright multi-ecran:** verificat `Daft Punk` (40/40 imagini încărcate, `0` erori, `0` overflow desktop `1440×900` și iPhone `390×844`, `0` referințe Leonardo da Vinci, purjare automată cache `v1`).
- **De ce:** Utilizatorul a raportat că tab-ul Enciclopedie afișa text simplu cu „Da / Leonardo da Vinci” în loc de Daft Punk, fără portrete/coperți și fără posibilitatea de a da click pe numele artistului sau albumului din player pentru a vedea discografia și piesele.
- **Fișiere:** `src/services/musicEncyclopediaHelpers.ts`, `src/services/musicEncyclopediaService.ts`, `src/services/hifiCatalogService.ts`, `src/server/musicLibraryServer.ts`, `src/services/musicLibraryClient.ts`, `src/components/hifi/HiFiArtistAlbumExplorer.tsx`, `src/components/hifi/FlacLibraryPanel.tsx`, `src/views/HiFiRoonView.tsx`, `tests/musicEncyclopedia.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-02 22:16 — Filmio Hi-Fi Faza 2 (Bibliotecă Locală FLAC pe SSD QNAP, Căutare & Descărcare 1-Click Albume FLAC FileList, Bit-Perfect + Apple HIG 2026 Liquid Glass UI)
- **Autor:** Antigravity
- **Ce:**
  1. **Motor Bibliotecă Locală FLAC & Downloader Torenți FileList Audio (`src/server/musicLibraryHelpers.ts`, `src/server/musicLibraryServer.ts`, `src/server/filelistServer.ts`, `src/server/audioZonesServer.ts`, `server/stream-server.ts`):**
     - Creat motorul de indexare locală pe SSD-ul Samsung QNAP (`/share/CACHEDEV6_DATA/Samsung/Music`) cu citire reală de metadate audio prin `ffmpeg` (`sampleRateHz`, `bitDepth`, `codec`, `bitrateKbps`, `durationSec`, `trackNumber`, extragere automată copertă album `cover.jpg` sau embedded JPEG) + index persistent `.filmio-library-index.json`.
     - Integrat căutarea nativă în categoria **FileList Music (`category=11`)** (`/api/music-library/torrents/search`) cu parsare inteligentă Artist/Album/An/Format (`24-bit Hi-Res FLAC`, `Vinyl FLAC`, `FLAC Lossless`) + sortare după calitate și seederi activi, și descărcare 1-click în fundal (`/api/music-library/torrents/download`) direct pe SSD prin `fastTorrentEngine.cjs` cu progres live (`%`, viteză MB/s, peers, auto-indexare imediată la finalizare).
     - **Redare Bit-Perfect & Conversie Inteligentă DSP (`/api/music-library/stream/:id.:ext`):** servește fișierul FLAC brut cu HTTP `Range` (`206`) pe **Devialet Phantom 108 dB** (până la **24-bit/192kHz Lossless Bit-Perfect 🟣**) și **Sonos S2** (până la **24-bit/48kHz Lossless Bit-Perfect 🟣**), iar pentru albumele Hi-Res 96/192kHz redate pe Sonos face automat resample on-the-fly la **24-bit/48kHz FLAC** cu afișare onestă **Enhanced Lossless 🔵** în Signal Path.
  2. **Design Apple HIG 2026 Liquid Glass & Dark Mode (`src/index.css`, `src/views/HiFiRoonView.tsx`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/components/hifi/FlacLibraryPanel.tsx`, `src/services/musicLibraryClient.ts`, `src/services/audioZonesClient.ts`):**
     - Aplicat disciplina Apple HIG 2026 pe 2 straturi (`liquid-glass.md`): `.apple-liquid-glass` exclusiv pe bara plutitoare de navigare (toolbar capsule pe Desktop/iPad, **Tab Bar plutitor iOS 26** jos la îndemână pe iPhone cu `safe-area-inset-bottom`, și header-ul sheet-ului cu grabber), iar stratul de conținut pe suprafețe elevate OLED/Dark Mode (`#000000` → `#141418` → `#1C1C22`), tipografie nativă SF Pro, contrast >= 7:1, suport complet `prefers-reduced-transparency`, `prefers-contrast: more` și `prefers-reduced-motion`.
     - Adăugat tab-ul dedicat **FLAC** în `/hifi` (grilă albume locale stil Apple Music + detaliu album cu piese Bit-Perfect + căutare & descărcare 1-click albume FLAC din FileList).
  3. **Fix Redare Sonos S2 & QNAP `/tmp` ENOSPC (`youtubeServer.ts`, `musicLibraryServer.ts`, `audioZonesServer.ts`, `audioZonesClient.ts`, `HiFiRoonView.tsx`):**
     - Descoperit și eliminat cauza rădăcină pe QNAP: RAM disk-ul `/tmp` (64 MB) fusese umplut 100% (`63.98 MB / 64 MB`) de directorul temporar `filmio-flac-tmp`, provocând `ENOSPC` silențios la remuxarea FFmpeg în [src/server/youtubeServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/youtubeServer.ts) și servirea containerului brut YouTube DASH (`ftypdash`), respins de Sonos S2 după 2–3s și lent pe MacBook.
     - Mutat ambele directoare temporare pe SSD-ul QNAP de 1,2 TB (`_yt_tmp` în `torrent-cache` pentru remux FFmpeg + `.filmio-flac-tmp/<jobId>` cu ștergere automată la final/eroare în [src/server/musicLibraryServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/musicLibraryServer.ts)), curățat `/tmp/filmio-flac-tmp` pe QNAP (`2%` ocupat), reparat rezolvarea `FILMIO_FFMPEG_PATH`, forțat `-f ipod -movflags +faststart` și adăugat logare diagnostică în `youtubeServer.ts` și `audioZonesServer.ts`.
     - Mărit timeout-urile SOAP Sonos (`12s` pe `SetAVTransportURI`/`Play` în [src/server/audioZonesServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/audioZonesServer.ts)) și timeout-urile client (`35s` pe `/play`, `14s` pe `/transport` în [src/services/audioZonesClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/audioZonesClient.ts)), plus pre-warming automat dedicat al piesei selectate și fereastră de grație `4.5s` în [src/views/HiFiRoonView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/HiFiRoonView.tsx).
  4. **Teste TDD & verificare live:** 5 teste noi în [tests/musicLibraryHelpers.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/musicLibraryHelpers.test.ts) (**58/58 PASS**), deploy live pe QNAP (`192.168.2.92:8769`, PID `29448`), verificare container real `ftypM4A ` (`ISO Media, Apple iTunes ALAC/AAC-LC (.M4A) Audio`, warm `27ms`) + redare reală & `seek(65s)` pe Sonos S2 (`Living Room 2 / Sonos Port`) pentru *Keith Don't Go (Live)* (`0.09s`, `PLAYING 2s→4s→6s→67s`) și *Giorgio by Moroder* (`0.25s`, `PLAYING 2s→4s→6s→67s`), verificare vizuală Playwright (`1920×1080`, `390×844`) și Audit Gatekeeper 6 faze **`🟢 VERDE`**.
- **De ce:** Utilizatorul a propus folosirea torentelor FLAC drept sursă lossless, a cerut aspect conform **Apple Design Skill (HIG 2026 / Liquid Glass)** și a raportat că redarea pe Sonos `Living Room` se oprea după 2–3s / dădea `timeout`.
- **Fișiere:** `src/server/musicLibraryHelpers.ts`, `src/server/musicLibraryServer.ts`, `src/server/filelistServer.ts`, `src/server/youtubeServer.ts`, `src/server/audioZonesServer.ts`, `server/stream-server.ts`, `src/services/musicLibraryClient.ts`, `src/services/audioZonesClient.ts`, `src/components/hifi/FlacLibraryPanel.tsx`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/HiFiRoonView.tsx`, `src/index.css`, `tests/musicLibraryHelpers.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-02 22:00 — Filmio Hi-Fi / Roon Core Faza 1 (Motor QNAP Audio Zones Sonos S2 + Devialet DOS2/UPnP, Multi-Room Grouping, Signal Path & Studio `/hifi`)
- **Autor:** Antigravity
- **Ce:**
  1. **Protocol & Motor QNAP Audio Zones (`src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `server/stream-server.ts`):**
     - Implementat descoperire locală pe LAN (SSDP + ARP fallback + `ZoneGroupTopology#GetZoneGroupState`) pentru sistemele **Sonos S2** (`Living Room`: `Sonos Arc + 2× Five + Sub`, `192.168.2.17`; `Living Room 2`: `Sonos Port`, `192.168.2.19`) cu filtrare automată a sateliților `Invisible="1"`, plus auto-descoperire pregătită pentru **Devialet Phantom I 108 dB** (DOS2 IP Control `/ipcontrol/v1/...` + UPnP MediaRenderer 24-bit/192kHz + Night Mode + adăugare manuală IP validat strict RFC1918 anti-SSRF).
     - Endpoint-uri native QNAP (`/api/audio-zones/list`, `/state`, `/play`, `/transport`, `/volume`, `/group`, `/devialet-settings`, `/manual`, `/stream/:id.:ext`) accesibile atât local pe LAN (`192.168.2.92:8769`), cât și de la distanță prin tunelul HTTPS Cloudflare, cu servire directă LAN Range-capable (M4A faststart din motorul Filmio, relay live Radio `x-rincon-mp3radio://`, și fișiere locale FLAC/WAV/MP3) + **Signal Path** audiofil onest (Bit-Perfect Lossless / Enhanced DSP / High Quality Direct).
     - Control complet **Multi-Room Sonos**: grupare/degrupare camere (`x-rincon:` / `BecomeCoordinatorOfStandaloneGroup`), buton „Grupează toate”, volum individual per cameră și master volume pe grup (`GroupRenderingControl#SetGroupVolume`).
  2. **Interfață combinată: Integrare în Filmio Music + Ecran dedicat `/hifi` (`src/services/audioZonesClient.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/HiFiRoonView.tsx`, `src/App.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `netlify.toml`):**
     - Adăugat ruta dedicată `/hifi` (Consolă Hi-Fi stil Roon cu copertă 1:1, scrubber acustic waveform, Signal Path, panou live Zone & Multi-Room, Coadă, Enciclopedie muzicală, căutare catalog & Radio Live direct pe Sonos/Devialet).
     - Integrat butonul **Hi-Fi Zone & Signal Path** în header-ul și bara de player din **Filmio Music**, cu backend `'zone'` în `SmartTvLampaViewCore.tsx` și **Zone Transfer** lin (transferă automat redarea la poziția curentă când schimbi zona activă între dispozitivul local și Sonos/Devialet).
  3. **Teste TDD & verificare live:** 5 teste unitare noi în [tests/audioZonesProtocol.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/audioZonesProtocol.test.ts) (**53/53 PASS**), deploy live pe QNAP (`192.168.2.92:8769`, PID `11082`), verificare API Sonos live atât LAN cât și prin tunel HTTPS, verificare vizuală Playwright (`1920×1080`, `1180×820`, `390×844` + modal integrat din Music) și Audit Gatekeeper 6 faze **`🟢 VERDE`**.
- **De ce:** Utilizatorul a cerut o experiență combinată tip Roon pe QNAP-ul propriu pentru sistemul său **Sonos Full System + Devialet Phantom 108 dB**, atât integrată în zona Music din Filmio, cât și ca ecran dedicat Hi-Fi (`/hifi`).
- **Fișiere:** `src/server/audioZonesProtocol.ts`, `src/server/audioZonesServer.ts`, `server/stream-server.ts`, `src/services/audioZonesClient.ts`, `src/components/hifi/AudioZonesDrawer.tsx`, `src/views/HiFiRoonView.tsx`, `src/App.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `netlify.toml`, `tests/audioZonesProtocol.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-02 18:17 — Fix Derulare (Jump-Back la Start + Flood Hold-Seek), Navigare Episoade Seriale (Grid Detalii & Sertar Player) + MSX CORS/HTTPS Lock
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat jump-back-ul la derulare („revine de unde a pornit conținutul”) + eliminat flood-ul de 12 cereri HTTP Range la ținerea apăsată a `ArrowRight`/`ArrowLeft`** în [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) și [src/utils/vodSeekHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/vodSeekHelpers.ts):
     - Adăugat `userHasSeekedRef` + `evaluateInitialResumeSeek`: orice derulare manuală (`seekToAbsoluteSeconds`, `triggerSeek`, drag pe bara de timp) blochează definitiv auto-seek-ul inițial (`onLoadedMetadata`/`onCanPlay`/`onPlaying`/`onTimeUpdate`/`startAtSeconds` effect), eliminând întoarcerea bruscă la poziția inițială de start (reprodus live pe *Кстати*: `3522s → 3126s`, acum rămâne stabil `3522s → 3526.8s`).
     - La ținerea apăsată a săgeților (`isHoldingSeekRef`) în afara buffer-ului RAM, preview-ul rulează lin în HUD pentru **toate** stream-urile (inclusiv VK MP4 / Direct HLS), trimițând un singur seek curat la eliberare (`2` cereri în loc de `12`), iar retry-ul `video.onerror` + `resolveRecoveryPositionSec` + `initialAudioTrackIndex` + `buildFileListSeekUrl` păstrează poziția exactă (fără reset la `0` sau parametri `start=` duplicați).
  2. **Navigare D-Pad deterministă pe grilele de episoade din seriale (Detalii 4 coloane + Sertar Episoade din Player 3 coloane)** în [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) și [src/utils/episodeGridNav.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/episodeGridNav.ts):
     - Handler dedicat `[data-episode-card="true"]` cu `resolveEpisodeGridNavigation` + `inferGridColumnCount`: `ArrowRight`/`ArrowLeft` merg strict liniar (`1→2→…→N`, fără salt diagonal sus-dreapta de pe ultimul rând incomplet `Ep 13 → Ep 10` și fără să sară în `Sezonul 2` / `De la ultimul` / `Director`), iar `ArrowUp`/`ArrowDown` merg strict pe coloană.
     - Reparat `ArrowLeft` în `<main>` când `<aside>` e închis pe pagina de detalii și restricționat Left/Right în sertare/modale pe același rând orizontal (`isSameHorizontalRow`).
  3. **Media Station X (`filmio.my`) CORS `OPTIONS` + ghid HTTPS Security Lock (🔒):** în [netlify/functions/msx-start.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/msx-start.mjs) adăugat răspuns `204` pe `OPTIONS` cu `Access-Control-Allow-Private-Network: true` + forțat `https://` pe `filmio.my`, iar în [src/components/tv/SmartTvMsxModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMsxModal.tsx) și [src/views/SettingsView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SettingsView.tsx) documentat pasul obligatoriu al iconiței **Lacăt (🔒 HTTPS)** din MSX Setup (necesar deoarece Netlify redirecționează `http://filmio.my` cu `301` fără CORS, blocat de webOS când lacătul e dezactivat).
  4. **Teste TDD & verificare live QNAP:** 8 teste unitare noi în [tests/vodSeekAndEpisodeNav.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSeekAndEpisodeNav.test.ts) (**48/48 PASS**) + deploy live pe QNAP (`192.168.2.92:8769`, PID `10123`) verificat cu Playwright LG webOS (`1920×1080`).
- **De ce:** Utilizatorul a raportat cele 3 probleme pe TV LG (MSX respingea `filmio.my`, derularea revenea la poziția de start, iar mișcarea printre episoadele serialelor sărea imprevizibil).
- **Fișiere:** `src/utils/vodSeekHelpers.ts`, `src/utils/episodeGridNav.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `netlify/functions/msx-start.mjs`, `src/components/tv/SmartTvMsxModal.tsx`, `src/views/SettingsView.tsx`, `tests/vodSeekAndEpisodeNav.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-12-02 17:40 — Eliminare Înghețări Periodice de 5–10s la Redare pe QNAP (Node v24 `requestTimeout=300s` pe Internal Range Server + Anti-Stall P2P + Fix `URIError`)
- **Autor:** Antigravity
- **Ce:**
  1. **Dezactivat timeout-ul implicit de 5 minute (`300s`) din Node v24 pe serverul HTTP Range intern (`ensureInternalRangeServer`, `RANGE_SERVER_VERSION = 4`)** în [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts#L3508-L3645) (`srv.requestTimeout = 0`, `srv.timeout = 0`, `srv.headersTimeout = 60_000`, `srv.keepAliveTimeout = 65_000`, plus `s.on('error')` / `res.on('error')` și actualizare `entry.lastAccessed` pe Range + `/api/filelist/hls-seg`). Până acum, pe orice fișier `.mp4` necomplet (ex. *Кстати #109*, `79 min`) sau `.mkv` cu seek, Node v24 închidea conexiunea loopback după exact 5 minute, obligând playerul la o pauză de 5–10s pentru reconectare și reluare.
  2. **Recuperare rapidă P2P pe piese blocate în [src/server/fastTorrentEngine.cjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/fastTorrentEngine.cjs):** redus `REQUEST_TIMEOUT` de la `10s` la `6s`, mărit fereastra critică `FastFileStream._critical` până la `12` piese (~`12 MB` / ~55s avans pe torrente cu piese de 1 MB) și eliberate automat rezervările blocate `> 4.5s` pe piesa curentă în `resetWedgedPieceIfNeeded` (păstrând blocurile deja primite) pentru ca ceilalți peer-i sănătoși să finalizeze piesa instant fără pauză de 10s.
  3. **Protecție `decodeURIComponent` + `timeout = 0` explicit în [server/stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts):** eliminat `URIError: URI malformed` din `tryServeStaticApp` la URL-uri malformate.
- **De ce:** La redarea *Кстати* (și a altor stream-uri MP4/seek pe QNAP), imaginea îngheța periodic câte 5–10 secunde și apoi continua singură, cauzat direct de `srv.requestTimeout = 300000` (5 min) al Node v24 pe `ensureInternalRangeServer` combinat cu `REQUEST_TIMEOUT = 10s` pe un peer P2P blocat.
- **Fișiere:** `src/server/filelistServer.ts`, `src/server/fastTorrentEngine.cjs`, `server/stream-server.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-27 23:50 — Fix Complet Redare Locală QNAP (Crash glibc DNS `wins`, MP4 non-faststart `moov`, Fallback Torrentio peste BDMV/DVD/0-seederi FileList, Anti-Flood Auth FileList & Trackere Cache Magnet)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat crash-ul fatal `SIGABRT` (`Fatal glibc error: elf_machine_rela_relative`) pe QNAP nativ (`QDMS/bin/node` glibc 2.38 vs QNAP `/lib/libnss_wins.so.2` glibc 2.21):** instalat preload-ul `c-ares` (`/share/CACHEDEV6_DATA/filmio-native/safe-dns-preload.cjs` în `start-filmio.sh`) care rutează `dns.lookup` prin `dns.resolve4/6` (fără `getaddrinfo`/`libnss_wins`), eliminând definitiv crash-ul serverului Node la orice tracker sau domeniu `NXDOMAIN`/`ENODATA`.
  2. **Suport complet `.mp4`/`.m4v`/`.mov` non-faststart (`moov` la final de fișier — ex. *Baise-moi / VXT*):** [src/server/transcodePlanner.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/transcodePlanner.ts) (`needsRangeServerForInput` + `planMediaTranscode`) și [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) (`probeTorrentVideoFile`, `prewarmVideoTailCues` 5 MB, `ensureInternalRangeServer` `video/mp4`) folosesc serverul HTTP Range intern chiar de la `start=0` (fără `-ss 0`), astfel încât FFmpeg citește instant atomul `moov` de la coadă în loc să se blocheze pe `pipe:0`.
  3. **Fallback automat Torrentio 1080p/4K peste torente FileList moarte (`0 seederi`), `Movies SD`/`Movies DVD` sau discuri brute `Movies Blu-Ray` (`00000.m2ts` BDMV — ex. *Romance 1999*, *Idioterne 1998*):** adăugate `isRawBluRayDiscTorrent`, `hasHealthyPlayableFileListTorrent` și `selectBestTorrentCandidatePool` în [src/services/vodSourceResolver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodSourceResolver.ts) și integrate în `/api/filelist/resolve` din [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts). Filmele/serialele FileList HD/4K sănătoase (`>= 3 seederi`, ex. *The Gentlemen 4K*) rămân prioritate #1 pe fast-path fără întârziere.
  4. **Anti-flood autentificare FileList.io (`takelogin HTTP 200`) + conectare instantanee peer-i Torrentio + restaurare trackere magnet din cache:** deduplicare + cooldown 60s/90s în `authenticateFileList` / `ensureFileListTrackerIpUnlocked`, `ensureFileListTrackerIpUnlocked(false)` pe `/api/filelist/stream`, conectare imediată `engine.connect(addr)` per tracker în `announceDirectHttpPeersForEngine` (+ `res.flushHeaders()` + logare `[FileList-HLS-Error]`) și păstrarea `parsed.announce` la reîncărcarea `.torrent` din cache în [src/server/fastTorrentEngine.cjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/fastTorrentEngine.cjs).
  5. **Teste TDD anti-regresie:** adăugate 2 noi suite în [tests/transcodePlanner.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/transcodePlanner.test.ts) și [tests/vodSourceResolver.test.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/tests/vodSourceResolver.test.ts) (**40/40 PASS**).
- **De ce:** Pe QNAP local (`http://192.168.2.92:8769/tv`) redarea eșua pe filme precum *Romance (1999)*, *Idioterne (1998)* și *Baise-moi / Fuck Me (2000)* din cauza celor 4 cauze-rădăcină combinate (crash glibc `libnss_wins` pe trackere moarte, selecția discurilor brute Blu-Ray/0-seederi în locul Torrentio 1080p cu 30–50 seederi, `pipe:0` pe `.mp4` cu `moov` la final și flood pe `takelogin.php`). Verificat live pe QNAP: *Romance 1999* `HTTP 200` (`TTFB 1.5s`), *Idioterne*, *Baise-moi* și *The Gentlemen 4K HEVC VA-API* (`TTFB ~1s`) pornesc curat cu zero crash-uri.
- **Fișiere:** `src/server/transcodePlanner.ts`, `src/services/vodSourceResolver.ts`, `src/server/filelistServer.ts`, `src/server/fastTorrentEngine.cjs`, `tests/transcodePlanner.test.ts`, `tests/vodSourceResolver.test.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-27 21:35 — Restaurare Tunel HTTPS QNAP pe Samsung 2TB + Suport HTTPS Nativ (`:8443`) + Fix Buton Roșu (`403`) în Player (Sursă în loc de Info Serial)
- **Autor:** Antigravity
- **Ce:**
  1. **Pornit tunelul HTTPS `cloudflared` nativ pe SSD-ul sănătos Samsung 2TB** (`/share/CACHEDEV6_DATA/filmio-native/start-tunnel.sh` + watchdog în `ensure-running.sh` / `crontab`) și adăugat suport **HTTPS nativ (`node:https` pe `:8443`)** în [server/stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts) — re-conectând instant `https://filmio.my` („pe live”) la QNAP 4K FileList/Kinozal cu Intel VA-API (fără Docker și fără blocajul NAT hairpinning al routerului Huawei).
  2. **Fix buton Roșu (`keyCode 403` / `ColorF0Red`) în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx):** când stream-ul se încarcă sau a eșuat (deci `<VodNativeHlsPlayer>` nu e încă montat), apăsarea butonului **Roșu** (sau a iconiței roșii din bara fallback) NU mai deschide greșit „Info Serial” (`isInfoSheetOpen`), ci deschide direct meniul **„Sursă & Calitate Video”** (`isFallbackSourcePickerOpen`) cu selectarea instantanee a serverelor, torentelor și buton de reîncercare QNAP.
- **De ce:** Pe `https://filmio.my` nu porneau filmele/serialele (*The Gentlemen* ș.a.) deoarece containerul Docker `filmio-tunnel` căzuse odată cu SSD-ul Hikvision, iar butonul Roșu pe ecranul de încărcare deschidea din greșeală fereastra Info Serial în loc de selectorul de sursă.
- **Fișiere:** `server/stream-server.ts`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-27 13:20 — Refactorizare Arhitecturală Completă (Toate cele 5 Module Deepening + 38 Teste TDD Native + Code Review 2 Axe)
- **Autor:** Antigravity
- **Ce:** Implementate cap-coadă toate cele 5 propuneri din raportul `improve-codebase-architecture`, verificate cu `code-review` pe 2 axe (`Standards` + `Spec`) și teste unitare native Node (`node --test tests/*.test.ts` — **38/38 PASS**):
  1. **#1 Planificator Unic FFmpeg ([src/server/transcodePlanner.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/transcodePlanner.ts)):** unificate `/api/filelist/stream` și `/api/filelist/hls.m3u8` din [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) (~400 linii duplicate eliminate) și reparate 4+ bug-uri reale de drift pe Safari HLS (`!is10BitOrAltCodec` pe Intel VA-API, detecție corectă 4K H.264 vs HEVC, `orig=1` audio original, `maxw`/Smart TV 1080p capping și `vtranscode` în `sessionKey`).
  2. **#2 Clasificator Unic Platformă ([src/utils/platformCapabilities.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/platformCapabilities.ts)):** înlocuite 4 regex-uri divergente de Smart TV și peticirea locală iPad în 10 fișiere (`mediaSessionManager.ts`, `deviceContinuityService.ts`, `VodNativeHlsPlayer.tsx`, `CrossDeviceHandoffModal.tsx`, `StationAvatar.tsx`, `radioBrowserApi.ts`, `App.tsx`, `main.tsx`, `SmartTvLampaViewCore.tsx`, `filelistServer.ts`); reparat definitiv regresia iPad Mini Landscape (`1133×744` nu mai e clasificat drept telefon).
  3. **#3 Sincronizare Izomorfă Continuitate ([src/shared/continuitySync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/shared/continuitySync.mjs)):** o singură implementare zero-dep partajată direct între Browser (`smartTvLampaHelpers.ts`, `MediatecaView.tsx`, `SmartTvLampaViewCore.tsx`), Netlify (`netlify/functions/tv-sync.mjs`, -264 linii) și Vite (`vite.config.ts`); reparat bug-ul de drift `vCleared` simetric (anti-resuscitare episoade șterse) și unificat `MediatecaView` pe cheia canonică `p1` cu flush imediat la ștergere/resetare și throttling 60s la redare.
  4. **#4 Adaptor Unic Server Vite · QNAP · Netlify ([server/nodeHttpAdapter.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/nodeHttpAdapter.ts)):** [server/stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts) și [Dockerfile.stream](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/Dockerfile.stream) rulează acum nativ pe QNAP toate cele 5 funcții canonice (`tv-proxy`, `tv-epg`, `tv-epg-archive`, `radio-meta`, `iedem-vod` → **`0 MB` trafic Netlify**), cu `Access-Control-Expose-Headers` + protecție `502` la excepții, suport complet rute MSX (`/start.json`, `/tv/start.json`, `/tv/msx/start.json`), `FILMIO_FFMPEG_PATH` în [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) (pentru rulare nativă pe QNAP fără Docker cu Intel VA-API) și **compresie `gzip` în memorie** pentru `dist/` (`4.33 MB → 1.09 MB`, pornire 4× mai rapidă pe TV LG), iar [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts) a scăzut de la **5.271 → 1.980 linii (-3.291 linii clonate eliminate)**.
  5. **#5 Politică Origine RO & Resolver/Failover Headless ([src/shared/vodOriginPolicy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/shared/vodOriginPolicy.mjs), [src/services/vodSourceResolver.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodSourceResolver.ts)):** unificate cele 3 liste românești divergente (22 ID-uri IMDb + normalizare diacritice partajate client ↔ QNAP `filelistServer.ts`) și extrasă logica pură de prioritate server + mașina de stări auto-next-torrent failover din `SmartTvLampaViewCore.tsx`.
- **De ce:** Eliminarea a >4.200 linii de cod duplicat, prevenirea bug-urilor de drift între fMP4/HLS, client/server și Vite/QNAP/Netlify, reducerea la zero a traficului Netlify pentru EPG/Radio/iEdem/Live TV pe QNAP și acoperirea zonelor critice cu 37 de teste TDD rapide (`~200ms`).
- **Fișiere:** `src/server/transcodePlanner.ts`, `src/utils/platformCapabilities.ts`, `src/shared/continuitySync.mjs`, `src/shared/continuitySync.d.mts`, `server/nodeHttpAdapter.ts`, `src/shared/vodOriginPolicy.mjs`, `src/shared/vodOriginPolicy.d.mts`, `src/services/vodSourceResolver.ts`, `tests/*.test.ts`, `src/server/filelistServer.ts`, `src/utils/mediaSessionManager.ts`, `src/services/deviceContinuityService.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/components/tv/CrossDeviceHandoffModal.tsx`, `src/components/common/StationAvatar.tsx`, `src/services/radioBrowserApi.ts`, `src/App.tsx`, `src/main.tsx`, `netlify/functions/tv-sync.mjs`, `src/views/smartTvLampaHelpers.ts`, `src/views/MediatecaView.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `server/stream-server.ts`, `Dockerfile.stream`, `vite.config.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-27 12:31 — Instalare 4 Skill-uri Selectate în `.agents/skills/` (`improve-codebase-architecture`, `code-review`, `tdd`, `frontend-design`)
- **Autor:** Antigravity
- **Ce:** Instalate curat (fără fișiere root conflictuale) 3 skill-uri din `mattpocock/skills` (`improve-codebase-architecture`, `code-review`, `tdd`) și 1 skill din `anthropics/skills` (`frontend-design`) în `.agents/skills/`, și înregistrate împreună cu `apple-design` în [.agents/AGENTS.md](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/AGENTS.md).
- **De ce:** Completarea setului de skill-uri Filmio fără dubluri (`systematic-debugging`, `verification-before-completion` și `webapp-testing` erau deja instalate), cu focus pe arhitectură curată, code review pe 2 axe, teste anti-regresie (TDD) și design frontend non-generic.
- **Fișiere:** `.agents/skills/improve-codebase-architecture/`, `.agents/skills/code-review/`, `.agents/skills/tdd/`, `.agents/skills/frontend-design/`, `.agents/AGENTS.md`, `.agents/CHANGELOG.md`

---

### 2026-11-26 22:02 — Fix Critic Înghețare 4K HEVC pe QNAP (la fiecare 20s): Decodare + Scalare + Encodare 100% Hardware GPU Intel VA-API (`0.48x` → `1.87x`)
- **Autor:** Antigravity
- **Ce:** Activat pipeline-ul complet hardware Intel GPU (`-hwaccel vaapi -hwaccel_device /dev/dri/renderD128 -hwaccel_output_format vaapi` + `-vf scale_vaapi=w='min(...,iw)':h=-2:format=nv12`, fără `hwupload` prin CPU RAM) pe `/api/filelist/stream` și `/api/filelist/hls.m3u8` în [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts#L5057-L5185), `#L5575-L5700`.
- **De ce:** Măsurat live pe QNAP TS-253Be (Celeron J3455) în timpul redării *Dexter: Resurrection 4K HEVC* (`#931746`): fără `-hwaccel vaapi`, decodarea 4K HEVC se făcea pe CPU (`285% CPU`, doar `12 fps` / `0.487x` viteză — sub realtime, provocând pauze în buclă la fiecare 20s). Cu pipeline-ul complet GPU Intel VA-API, același fișier 4K HEVC rulează la **`45 fps` (`1.87x` viteză — aproape 2× mai rapid decât redarea live, ~3.8× speedup)** fără întreruperi.
- **Fișiere:** `src/server/filelistServer.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-26 12:45 — Fix Badge „NETFLIX” Fals pe Filme Rusești/Cinema + Proxy Nativ Live TV (`/api/tv-proxy`) Direct în QNAP (`0 MB` Trafic Netlify)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat fallback-ul fals `'netflix'` din Hero Billboard** ([src/components/tv/HomeHeroBillboard.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/HomeHeroBillboard.tsx#L125-L189)): filmele de cinema și cele rusești (ex. *Батя 2: Дед*) nu mai primesc logo/etichetă falsă `N NETFLIX • FILM RECOMANDAT`; platformele (Netflix, HBO Max, Apple TV+, Disney+, Prime Video, SkyShowtime) apar strict când sunt detectate real, altfel apare un badge curat **`CINEMA • FILM RECOMANDAT`**.
  2. **Canale Live TV (`/api/tv-proxy`) rulate 100% nativ pe QNAP** ([server/stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts#L10-L12), `#L182-L270`, `#L414-L438`, [Dockerfile.stream](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/Dockerfile.stream#L9-L11)): `filmio-stream` încarcă direct `netlify/functions/tv-proxy.mjs` + `_ssrfGuard.mjs` pe Node 22 (cu `AbortController` la schimbarea canalului, header `X-Filmio-Proxy: qnap-local` și `nativeTvProxy: true` în `/health`), în loc să mai redirecționeze `/api/tv-proxy` către Netlify. Astfel `TvPlayerModal.tsx` (care deja trimite Live TV spre `stream.filmio.my/api/tv-proxy` și pe LAN spre `192.168.2.92:8769/api/tv-proxy`) rulează Live TV cu **`0 MB` trafic pe Netlify**, păstrând Netlify strict ca fallback automat dacă QNAP e offline.
- **De ce:** Eliminarea branding-ului greșit Netflix pe filme rusești/cinema și mutarea completă a traficului Live TV pe QNAP TS-253Be (zero consum pe quota Netlify).
- **Fișiere:** `src/components/tv/HomeHeroBillboard.tsx`, `server/stream-server.ts`, `Dockerfile.stream`, `.agents/CHANGELOG.md`

---

### 2026-11-26 10:07 — Optimizare Pornire Rapidă Video pe QNAP (`10-20s` → `~2-4s` cold / `<1.5s` după Detalii)
- **Autor:** Antigravity
- **Ce:**
  1. **FileList-First în `/api/filelist/resolve`** ([src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts#L4171-L4205)): eliminat blocajul de `2–4s` cauzat de așteptarea `Promise.all` pe `fetchTorrentioStreams` atunci când FileList.io VIP a găsit deja torrente (Torrentio devine strict fallback când FileList returnează 0 rezultate).
  2. **Pre-Warm Instant pe Primele `14 MB` (`prewarmVideoHead`) + Amânare Tail & Full-SSD Download** ([src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts#L2757-L2845), [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts#L3240-L3275)): la `/resolve`, 100% din banda Digi Fiber se concentrează pe piesele `0..5` (începutul filmului) fără să mai fie furată de `prewarmVideoTailCues` sau `targetFile.select()`; abia după ce primele `8 MB` sunt pe SSD (sau max `6s`) pornesc automat tail-cues + descărcarea completă a episodului/filmului în fundal pe SSD.
  3. **Zero Așteptare `probeTorrentVideoFile` pe Filme FileList Single-Audio + Eliminare `prewarmVideoTailCues` prematur din Probe** ([src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts#L2978-L2992), `#L4642-L4660`, `#L4855-L4885`, `#L5474-L5505`): eliminate cele `1.5s` (în `/resolve`) + `3.5s` (în `/stream`) / `2.0s` (în `/hls.m3u8`) pierdute pe probe sincron pentru filmele FileList cu o singură pistă audio (inclusiv `DDP5.1`/`AC3`/`EAC3`/`DTS`, nu doar `AAC`), eliminat apelul prematur `prewarmVideoTailCues()` din `probeTorrentVideoFile` care încă fura piese de la coadă la `t=0`, și limitat probe-ul multi-audio/RU la `800–900ms`.
  4. **FFmpeg Low-Latency Startup + iPad/iPhone HLS Rolling Readahead + Parallel HTTPS-Only QNAP Bridge Probe + Auto-Recovery IP Lock & Auto-Next-Torrent Failover** ([src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts#L2531-L2547), `#L4825-L4840`, `#L5466-L5810`, [src/server/fastTorrentEngine.cjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/fastTorrentEngine.cjs#L25-L29), [src/services/deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts#L844-L895), [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx#L1402-L1985), [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L16160-L16210)): adăugat `-probesize 1200000 -analyzeduration 1000000 -fflags +nobuffer` pe `/stream` și `/hls.m3u8`, adăugat `restrictTorrentSelectionToFile` + `attachRollingPieceReadahead` + poll `40ms` pe `/hls.m3u8` (Safari/iPad/iPhone), dublat pipeline-ul inițial la `24` blocuri (`stepBgVerify` `10ms`), pornit `probeLocalBridge` în paralel exclusiv pe originile HTTPS (`https://stream.filmio.my` / tunel QNAP — blocând definitiv deturnarea către un `http://localhost:8769` local de dev), reparat auto-deblocarea FileList `IP Address change detected` (`await` + re-announce imediat la tracker ca torentele să nu rămână blocate la `0 peers`), scurtat timeout-ul inițial la `14s` (fără fallback invalid fMP4 pe iOS Safari) și adăugat auto-switch automat (max 2 încercări) la următorul torent sănătos `1080p H.264` cu seederi activi când torentul #1 se blochează (păstrând prioritatea torrent-first fără a promova iEdem).
- **De ce:** Reducerea timpului de pornire a unui film nou pe QNAP de la `10–20s` la `~2–4s` cold (și `~1s` dacă ai deschis 2 secunde pagina de detalii sau filmul e deja în cache-ul SSD) și redare autonomă fără intervenție manuală când un torent are 0 peers sau se blochează.
- **Fișiere:** `src/server/filelistServer.ts`, `src/server/fastTorrentEngine.cjs`, `src/services/deviceContinuityService.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-26 00:26 — Upgrade Complet Apple HIG 2026 (Valurile 1 + 2 + 3): Header Zero-Overlap 44×44pt, Modale Opace & Touch-First, Carduri Apple TV+, Tab Bar cu Etichete, Liquid Glass Real pe Apple Silicon
- **Autor:** Antigravity
- **Ce:**
  1. **Valul 1 — Critice:**
     - Eliminată complet coliziunea de `30px`/`26px` dintre logo-ul `Filmio` și `Căutare` pe iPhone (`390px`) și iPad Mini Portret (`744px`), cu ținte tactile **`44×44px`** ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L14529-L14740), [HeaderWeatherWidget.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/HeaderWeatherWidget.tsx#L719-L725)); ascuns `Ecran Complet` redundant pe `ipad-pwa-standalone` și hamburgerul redundant pe Detalii iPhone.
     - Eliminată suprapunerea `4%` peste butonul de ștergere și tăierea badge-ului de studio pe pagina Detalii iPhone ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L17611-L18200)).
     - Fundal opac `#070a10` sub modalul „Alege profilul” + `#0e121b`/blur în Sertarul Setări (0 bleed-through), texte adaptate touch/desktop (fără „telecomandă” / „Setări Smart TV” pe iPhone/iPad) și profiluri pe 1 coloană pe mobil fără trunchiere `J...` ([CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx#L894-L1165), [SmartTvDrawersAndModals.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvDrawersAndModals.tsx#L619-L710)).
     - Corectat `getDefaultSubFontPxForCurrentDevice()` în [deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts#L1803-L1816) să detecteze hardware TV real în loc de clasa `smart-tv-mode` (astfel iPad Mini primește real `22px`, iPhone `16px`, Mac `26px`, Smart TV `32px`).
  2. **Valul 2 — Polish Apple TV+ & Ergonomie:**
     - Aerisite cardurile „Continuă vizionarea” de la 7 badge-uri suprapuse la 2 zone curate (`IMDb/KP` sus + o singură linie `S1:E5 · 48:14 | 98%` + bară subțire jos, fără `Ep. 122 din 85` și fără `✓ ep.` peste fețele actorilor).
     - Bara flotantă de jos pe iPhone & iPad Portret: 5 tab-uri Apple HIG cu **etichete clare de 1 cuvânt** (`Acasă`, `TV`, `Filme`, `Radio`, `Muzică`), eliminat al doilea hamburger duplicat.
     - Profil picker compactat vertical ca toate profilurile + butoanele de jos să încapă curat pe iPad Mini Landscape (`744px`).
  3. **Valul 3 — Liquid Glass & Accesibilitate 100%:**
     - Reactivat `backdrop-blur` real pe iPhone/iPad/Mac în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css#L486-L565) (oprit strict pe `html.hardware-tv-gpu` / `html.no-flex-gap` pentru 60fps pe TV-uri vechi), adăugate reguli oficiale `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)` și `@media (prefers-reduced-motion: reduce)`, eliminate regulile contradictorii `rounded-2xl` (`26px` vs `12px !important`) și `tracking-wider` negativ.
     - Contrast `VK` ridicat la **`5.98:1`** (`#005FD1`, `11px` în [VodCardProducerBadge.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/common/VodCardProducerBadge.tsx#L540-L568)), puncte Hero carousel cu hit target **`28×28px`** + `TOP 10` `11px` ([HomeHeroBillboard.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/HomeHeroBillboard.tsx#L304-L343)), și separatoare discrete în 4 grupe în Sidebar.
- **De ce:** Remedierea tuturor constatărilor din auditul complet Apple HIG 2026 (`apple_design_audit_filmio.md`), testat mai întâi local pe QNAP (`http://192.168.2.92:8769/tv`) cu rollback 100% reversibil la `a62af67`.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/CrossDeviceHandoffModal.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/components/tv/HomeHeroBillboard.tsx`, `src/components/tv/HeaderWeatherWidget.tsx`, `src/components/common/VodCardProducerBadge.tsx`, `src/services/deviceContinuityService.ts`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-11-25 23:18 — QNAP TS-253Be Upgrade Complet: Interfață Locală LG TV (`http://192.168.2.92:8769/tv`), SSD Cache 100 GB + Pre-Cache Episod Complet & Intel Quick Sync VA-API
- **Autor:** Antigravity
- **Ce:**
  1. **Mod 100% Local LAN Gigabit pe QNAP pentru LG TV** ([server/stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts), [Dockerfile.stream](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/Dockerfile.stream)): serverul din QNAP servește direct interfața Filmio (`dist/` la `/`, `/tv`, `/assets/*`), generează dinamic `/msx/start.json` pe adresa locală `http://192.168.2.92:8769/tv` și face proxy transparent pentru rutele de sincronizare/TV/VOD (`/api/tv-profiles`, `/api/tv-progress`, `/api/tv-saved`, `/api/tv-proxy`, `/api/vod-stream`) spre `https://filmio.my` (păstrând `501` la cereri cross-origin de la `filmio.my` către `/api/vod-stream`). Adăugat `http://192.168.2.92:8769` în [src/services/deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts).
  2. **SSD Cache 100 GB + Descărcare Completă Episod & Pre-Cache Automat „Episodul Următor”** ([server/stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts), [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts), [qnap/docker-compose.yml](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/qnap/docker-compose.yml)): ridicat `FILMIO_MAX_CACHE_GB=100` (pe SSD-ul Samsung cu 615 GB liberi) și activat `FILMIO_FULL_EPISODE_CACHE=1` (`targetFile.select()` + `scheduleNextEpisodePrewarm` care, imediat ce episodul curent e 100% pe SSD, pre-încarcă primii 64 MB + indexul de seek + probe metadata/subtitrări pentru episodul următor fără să încetinească redarea curentă).
  3. **Accelerație Hardware Intel Quick Sync (`h264_vaapi`)** ([src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts), [Dockerfile.stream](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/Dockerfile.stream), [qnap/docker-compose.yml](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/qnap/docker-compose.yml)): pasat `/dev/dri:/dev/dri` + driverul Intel Apollo Lake (`i965-va-driver-shaders` + `LIBVA_DRIVER_NAME=i965`) + auto-test real de 0.2s la pornire cu fallback automat curat la `libx264` dacă nu e prezent GPU-ul.
  4. **Fix HUD Derulare în Player** ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)): eliminată capsula goală pe jumătate `[ ⟳ [ Derulare... ]      ]` care apărea când expira timer-ul de `1.5s` al `seekHudData` sau la drag pe bara de timp — acum păstrează timestamp-ul și bara de progres completă cât durează buffer-ul, iar la buffer fără delta afișează exclusiv un spinner circular discret (`48×48px`) stil Apple TV+.
  5. **Setări Subtitrări Strict Per-Device** ([deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts), [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)): mărimea și limba subtitrărilor (`defaultSubFontPx`, `defaultSubFontSize`, `defaultSubLang`) se păstrează exclusiv local în `localStorage`-ul fiecărui dispozitiv (cu default-uri adaptate și buton Reset specific dispozitivului: `32px` Smart TV, `22px` iPad/tabletă, `16px` telefon, `26px` desktop), redare exactă 1:1 a valorii în pixeli pe mobil, și zero suprascriere din sincronizarea cloud `/api/tv-profiles`.
  6. **Ajustare fină bară de sus pe iPad / iPad Mini PWA** ([src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css#L91-L108)): ridicat header-ul din `html.ipad-pwa-standalone` de la `50px` la `30px` (`--safe-top: 26px`, `padding-top: 30px`, `height: 3rem` / `48px`) — rămâne complet sub bara de stare iPadOS (`24px`), dar fără spațiul gol excesiv sus pe iPad Mini.
- **De ce:** Utilizatorul să poată opri complet Mac-ul 24/7 și să se uite pe LG TV direct prin LAN Gigabit din QNAP (`http://192.168.2.92:8769/tv`), cu cache 100 GB pe SSD, transcodare hardware Intel, un HUD de derulare curat (fără caseta goală „Derulare...”), setări de subtitrare independente pe fiecare dispozitiv (TV, iPad, telefon, desktop) și o poziționare mai compactă a barei de sus pe iPad Mini PWA.
- **Fișiere:** `server/stream-server.ts`, `src/server/filelistServer.ts`, `src/services/deviceContinuityService.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/index.css`, `Dockerfile.stream`, `qnap/docker-compose.yml`, `.agents/CHANGELOG.md`

---

### 2026-11-25 22:50 — Server Permanent 24/7 pe QNAP TS-253Be (`filmio-stream` + `filmio-tunnel` auto-sync, $0/lună) + Auto-Stop Torrente Idle
- **Autor:** Antigravity
- **Ce:**
  1. Creat [server/stream-server.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/server/stream-server.ts) & [Dockerfile.stream](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/Dockerfile.stream) — server Node.js 22 standalone (`ffmpeg` + `esbuild` bundle + `fastTorrentEngine.cjs`), cu `requestTimeout = 0` pentru 4K, auto-unlock IP FileList la pornire, cache configurabil (`FILMIO_MAX_CACHE_GB`, default `25 GB` pe SSD Samsung din QNAP) și răspuns `501` pe rute neacoperite (fallback curat către Netlify `/api/vod-stream`).
  2. Creat pachetul dedicat **QNAP TS-253Be** în folderul `qnap/` (mod dual 24/7):
     - [qnap/docker-compose.yml](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/qnap/docker-compose.yml) (`filmio-stream` + `filmio-caddy` pe porturile `8480`/`8443` cu certificat SSL Let's Encrypt automat pe `https://stream.filmio.my` pentru conexiuni directe din exterior/4G/5G + `filmio-tunnel` autonom pentru Wi-Fi local fără NAT Hairpin pe ONT Digi și backup automat);
     - [qnap/Caddyfile](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/qnap/Caddyfile), [qnap/tunnel-watchdog.sh](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/qnap/tunnel-watchdog.sh) & [qnap/install-qnap.sh](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/qnap/install-qnap.sh).
  3. Adăugat **Idle Torrent Reaper** în [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) — oprește automat engine-urile torrent inactive după `10 min` (`FILMIO_IDLE_TORRENT_MIN`) fără redare activă, păstrând fișierele în cache pe SSD pentru reluare instantanee și ~0% CPU/RAM în repaus.
  4. Adăugat `https://stream.filmio.my` în [src/services/deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts) (probat în paralel cu `/api/tv-bridge` — folosește direct `https://stream.filmio.my` pe 4G/5G/exterior și `filmio-tunnel` de pe QNAP pe Wi-Fi acasă) și `dist-stream` / `.torrent-cache` în [.gitignore](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.gitignore).
  5. Instalat și pornit live pe QNAP TS-253Be (`192.168.2.92`, `autostart=true` pe Docker), certificat Let's Encrypt obținut automat pentru `https://stream.filmio.my` + verificat 8/8 end-to-end live pe `https://filmio.my/api/tv-bridge` fără Mac pornit.
  6. Fix bară de sus pe **iPad PWA standalone** în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css#L91-L108): ridicat `--safe-top` la `max(env(safe-area-inset-top, 0px), 44px)` și `padding-top` al `<header>` de la `8px` la `50px` (`calc(max(..., 44px) + 6px)`), ca bara de sus (`Filmio`, Căutare, Profil, Setări, Refresh) să coboare complet sub zona de blur / bară de stare iPadOS 26 și să fie 100% clară și accesibilă tactil (`52px` înălțime).
  7. **Start rapid `1080p Full HD` pe tabletă / mobil (`maxQ=1080`), păstrând `4K UHD` pe Smart TV & Desktop:** [deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts) (`isTabletOrMobileDevice()` + `buildFileListApiUrl`) trimite automat `maxQ=1080` pe iPad/iPhone/Android (când nu e selectat manual un torrent cu `strictId=1`), iar [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) alege prioritar `1080p Full HD` H.264 (remux instant, 0% transcodare pe QNAP, ~6–8x mai puțin de descărcat) cu fallback la `720p` → `4K` doar dacă nu există 1080p; pe Smart TV rămâne prioritar **4K UHD**.
- **De ce:** Rulare 24/7 la **\$0/lună** direct pe QNAP TS-253Be fără Mac pornit și remedierea regresiei din `83597a6` unde `padding-top: 8px` urca bara de sus a aplicației sub bara de stare/blur iPadOS pe iPad PWA.
- **Fișiere:** `server/stream-server.ts`, `Dockerfile.stream`, `qnap/docker-compose.yml`, `qnap/tunnel-watchdog.sh`, `qnap/Caddyfile`, `qnap/install-qnap.sh`, `src/server/filelistServer.ts`, `src/services/deviceContinuityService.ts`, `src/index.css`, `.gitignore`, `.agents/CHANGELOG.md`

---

### 2026-11-25 20:04 — Fix Derulare Smooth (Eliminat Freeze/Reload la Seek Înainte/Înapoi) + Fix Precizie Skip Intro/Recap
- **Autor:** Antigravity
- **Ce:**
  1. **Derulare fluidă fără oprirea/reîncărcarea repetată a ecranului:**
     - În [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx): eliminat bug-ul critic unde debounce-ul de server seek (`340ms`) era mai mic decât intervalul de menținere apăsat (`400ms`/`350ms`), ceea ce oprea video-ul și omora/repornea FFmpeg la fiecare pas. Acum în timpul hold-ului nu se face niciun reconnect intermediar, commit-ul se face o singură dată la eliberare (`180ms`) sau după `550ms` la tap-uri multiple.
     - Mărit bufferul RAM în spate/față pe MSE (`keepBehindTargetSec` `32s` TV / `55s` PC-iPad, `maxAheadSec` `55s` TV / `95s` PC-iPad) și lărgit marginea `isTargetInsideVideoBuffer` (`bStart .. bEnd-0.35s`) ca salturile `-15s`/`-30s`/`+15s`/`+30s` să fie instant (`0 ms`) din RAM.
     - Adăugat curățare completă `hideFrozenFrame()` + `setIsSeekBuffering(false)` pe `playing`/`canplay`/`onerror` în ramura Safari/iPad (`isIosWebKit`, `/api/filelist/hls.m3u8`), unde ecranul înghețat putea rămâne blocat până la timeout-ul de `4.5s`.
     - În [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L5445-L5462): eliminat dublarea evenimentului `ArrowLeft`/`ArrowRight` (care trăgea simultan `aether:vod-transport` și `startSmartSeekHold`).
     - În [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts): activat `-noaccurate_seek` înainte de `-ss` și pentru 4K H.265 (`isHevc`/`needsVideoTranscode`) pe `/api/filelist/stream` & `/api/filelist/hls.m3u8` (salt instant pe keyframe `< 0.5s` în loc de `3–8s`), plus `-hls_init_time 1 -hls_time 2` pe HLS pentru iPad/Safari.
  2. **Precizie Skip Intro / Skip Recap (eliminat aparițiile false „aiurea”):**
     - În [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx#L3492-L3640): `detectedSkipSegments` așteaptă acum `isIntroApiSettled` (fără flash fals înainte de răspunsul IntroDB), eliminat complet fallback-ul orb pe seriale neindexate (`0:01–0:45`, `0:45–1:45`, `0:01–1:25`), eliminat ghicitul pe pauze de dialog fără cue `[music]`/`[theme]` și scos pragul `>= 5400s` din `isLongFormRealityOrShow`. Păstrate exclusiv sursele exacte: IntroDB.app + TheIntroDB v2, subtitrări cu marker explicit și reality show-urile cunoscute (Asia Express `tt10295772`, Insula Iubirii, Survivor etc.).
     - Actualizat Vector 3b în [run_prepush_audit.py](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py#L329-L340).
- **De ce:** Utilizatorul a raportat că derularea înainte/înapoi oprea ecranul și încărca greu, iar multe butoane Skip Intro apăreau aiurea la momente incorecte.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/server/filelistServer.ts`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-25 19:51 — Instalare Skill-uri Agent în `.agents/skills/` (`systematic-debugging`, `verification-before-completion`, `web-design-guidelines`, `webapp-testing`)
- **Autor:** Antigravity
- **Ce:**
  1. Instalat skill-urile oficiale în `.agents/skills/`:
     - `systematic-debugging` + `verification-before-completion` (`obra/superpowers`)
     - `web-design-guidelines` + `references/command.md` (`vercel-labs/agent-skills` & `web-interface-guidelines`)
     - `webapp-testing` + `scripts/with_server.py` (`anthropics/skills`), împreună cu scriptul read-only [verify_filmio_viewports.py](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/skills/webapp-testing/scripts/verify_filmio_viewports.py) pentru verificarea headless Playwright pe iPhone (`390×844`), iPad Landscape (`1180×820`) și Smart TV (`1920×1080`).
  2. Legat toate cele 4 skill-uri în [AGENTS.md](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/AGENTS.md) pentru Antigravity și Paperclip.
- **De ce:** Prevenirea patch-urilor premature („repar un lucru, stric altul”), aplicarea checklist-ului strict iOS/Safari/PWA și testarea automată headless multi-ecran fără blocajul macOS `DevToolsActivePort`.
- **Fișiere:** `.agents/skills/systematic-debugging/*`, `.agents/skills/verification-before-completion/SKILL.md`, `.agents/skills/web-design-guidelines/*`, `.agents/skills/webapp-testing/*`, `.agents/AGENTS.md`, `.agents/CHANGELOG.md`

---

### 2026-11-24 16:16 — Căutare Inteligentă (Transliterare Latin ↔ Chirilic + Toleranță Typos) & Scriere Atomică `.tv-*.json`
- **Autor:** Antigravity
- **Ce:**
  1. Creat [src/utils/smartSearch.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/smartSearch.ts): normalizare diacritice (`ăâîșț` / `ё→е`), transliterare bidirecțională Chirilic ↔ Latin (`kukushkin` ↔ `Кукушкин`, `shou voli` ↔ `Шоу Воли`, `pervyi` ↔ `Первый`) și potrivire fuzzy Damerau-Levenshtein cu prag controlat (`gentleman` → `The Gentlemen`, `dexer` → `Dexter`, `protv` → `PRO TV`).
  2. Integrat căutarea inteligentă în: căutarea globală VOD + istoric local ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)), clasamentul rezultatelor VOD ([smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts)), căutarea RU iEdem/Kinozal cu transliterare automată ([iedemVodService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/iedemVodService.ts)), căutarea de canale TV Live ([TvOsdChannelList.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvOsdChannelList.tsx), [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx)) și căutarea Radio ([radioBrowserApi.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/radioBrowserApi.ts)).
  3. Adăugat `writeFileAtomicSync` (`write .tmp` + `renameSync`) pentru toate cele 8 puncte de salvare `.tv-*.json` / `.music-sync-*.json` din [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts) (+ `**/*.tmp` în `server.watch.ignored` și pre-încărcare RAM fallback `dist/` la pornire pentru LG TV Chrome 68).
- **De ce:** Pe telecomanda TV tastarea chirilică sau fără greșeli este lentă, iar scrierile directe `fs.writeFileSync` pe `.tv-*.json` puteau corupe JSON-ul dacă serverul se oprește în timpul salvării.
- **Fișiere:** `src/utils/smartSearch.ts`, `src/services/iedemVodService.ts`, `src/services/radioBrowserApi.ts`, `src/views/smartTvLampaHelpers.ts`, `src/components/tv/TvOsdChannelList.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `vite.config.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-24 15:40 — Butonul Albastru (Refresh) Activ Oriunde În Afara Redării Video + Retry Stabilitate iEdem VIP
- **Autor:** Antigravity
- **Ce:**
  1. Decuplat scurtătura de Refresh de pe butonul Albastru al telecomenzii (`406` / `186` non-`;:` / `ColorF3Blue` / `Blue` / `VK_BLUE` / `F4`) din garda restrictivă doar pentru ecranul Acasă în [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L4925-L4955). Acum funcționează oriunde în aplicație (detalii film/serial, sertare, Klubnichka, profiluri, orice tab), cu excepția redării video active (`!isPlayingVod && !currentTvChannel && !isTrailerModalOpen`), unde butonul Albastru rămâne Pistă Audio (VOD) / Grupuri & Playlisturi (TV Live). Scurtătura butonului Roșu → Klubnichka a rămas neschimbată pe ecranele de navigare.
  2. Adăugat 1 retry automat (timeout `6500ms`) în `callIedemVipApi` din [netlify/functions/vod-stream.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-stream.mjs#L1675-L1700) pentru a elimina eșecurile intermitente `[VOD-STREAM] ... -> ok=false source=none` la căderi scurte de rețea către API-ul iEdem VIP.
- **De ce:** Utilizatorul a cerut ca butonul Albastru de refresh să meargă de pe orice ecran în afara redării video, iar log-urile locale arătau că apelul iEdem VIP pica intermitent pe un singur timeout de 5s fără retry.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `netlify/functions/vod-stream.mjs`, `.agents/CHANGELOG.md`

---

### 2026-11-24 15:25 — Protecție Zero-Downtime pentru LG TV Chrome 68 în Timpul Rebuild-ului `dist/` (Eliminat `SyntaxError /@vite/client`)
- **Autor:** Antigravity
- **Ce:** Adăugat fallback în RAM (`lanLastGoodHtml`, `lanLastGoodJs`, `lanLastGoodCss`) în middleware-ul LAN din [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts#L1350-L1620) astfel încât dacă un TV LG dă refresh exact în cele ~35s cât `vite build` golește și reface `dist/`, serverul livrează ultimul bundle ES2015 valid din memorie în loc să cadă în Vite Dev (`/@vite/client` cu `?.`, care arunca `Uncaught SyntaxError: Unexpected token .` pe LG webOS Chrome 68).
- **De ce:** La refresh-ul TV-ului LG în timpul `npm run build`, absența temporară a `dist/index.html` trimitea `/@vite/client` către Chrome 68.
- **Fișiere:** `vite.config.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-24 15:23 — Restaurare Card Poster & Titlu Film/Serial pe OSD în Player pe iPad PWA (fără a afecta ecranul Home iPad)
- **Autor:** Antigravity
- **Ce:**
  1. În [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx): `detectIpadTablet()` rulează independent de `isMobilePhoneDevice()`, iar în player `isMobilePhone` devine `isMobilePhoneDevice() && !detectIpadTablet()` (cu păstrarea toggle-ului OSD la tap pe iPad). Astfel cardul de poster + titlu + `S1 · E9`, `+1 min`, `Ep. Prec.` / `Ep. Urm.` și badge-ul de rezoluție apar complet pe bara OSD de jos pe iPad (inclusiv când înălțimea landscape scade sub `768px` din cauza barei de status iPadOS), păstrând intact ecranul Home iPad.
  2. Ascuns duplicatul mic de titlu din bara de sus (destinat doar telefoanelor) pe iPad în [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx).
- **De ce:** Pe iPad în landscape PWA, `Math.min(innerWidth, innerHeight) < 768` făcea `isMobilePhoneDevice()` să returneze `true`, ascunzând cardul filmului/serialului de pe OSD-ul playerului.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-24 15:19 — Fix Critic Redare Video: Denylist în `compactWatchProgressItem` (Păstrare `iedemFid`/`iedemStreamUrl`/`year`) + Auto-Refacere în `localStorage`
- **Autor:** Antigravity
- **Ce:**
  1. Înlocuit lista allowlist din `compactWatchProgressItem` cu un **denylist strict** în [src/views/smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts), [src/views/MediatecaView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/MediatecaView.tsx), [netlify/functions/tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs) și [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts): elimină exclusiv câmpurile grele Cinemeta (`videos`, `links`, `trailers`, `trailerStreams`, `popularities`, `cast`, `director`, `writer`, `awards`, `behaviorHints`) + stringurile corupte din `genres`, păstrând intacte toate câmpurile de redare (`iedemFid`, `iedemStreamUrl`, `klubnichkaRawId`, `year`, `qualityBadge`, `episodesCount`, `flTorrentId`).
  2. Adăugat `missingItemMeta` în `applyRemoteProgress` ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)) astfel încât la primul refresh pe iPad/TV câmpurile `iedemFid`/`iedemStreamUrl`/`year` să fie restaurate automat din server chiar la același `updatedAt`.
- **De ce:** Versiunea anterioară allowlist a `compactWatchProgressItem` eliminase `iedemFid` (ex. `145767` pentru `Кукушкин`) și `iedemStreamUrl` din intrările de istoric, blocând pornirea stream-urilor iEdem VIP din `Continuă vizionarea`.
- **Fișiere:** `src/views/smartTvLampaHelpers.ts`, `src/views/MediatecaView.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `netlify/functions/tv-sync.mjs`, `vite.config.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-24 15:11 — Override Direct `padding-top: 8px !important` pe Header în iPad PWA (fără `env(safe-area-inset-top)` excesiv)
- **Autor:** Antigravity
- **Ce:** Adăugat regula explicită `html.ipad-pwa-standalone [data-lampa-root="true"]>header { padding-top: 8px !important; }` (alături de `height: 3rem !important` pe bara interioară) în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css#L91-L109).
- **De ce:** `max(env(safe-area-inset-top, 0px), 10px)` rămânea blocat la valoarea raportată de iPadOS (`24–36px`), astfel încât coborârea pragului din `max(...)` nu ridica deloc header-ul. Override-ul direct `8px` + `6px` spațiere internă ridică vizibil header-ul exact sub bara neagră de status iPadOS, fără suprapunere cu blur-ul.
- **Fișiere:** `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-11-24 15:08 — Ridicare Suplimentară Header iPad PWA (`--safe-top: 10px`, +12px mai sus)
- **Autor:** Antigravity
- **Ce:** Redus pragul `--safe-top` pentru `html.ipad-pwa-standalone` din `22px` în `10px` (cu `height: 3rem !important` pe bara header) în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css#L91-L105).
- **De ce:** Cu `apple-mobile-web-app-status-bar-style="black"`, WebView-ul pornește deja sub bara neagră de status iPadOS (`env(safe-area-inset-top)=0px`); `10px` + `6px` spațiere internă ridică header-ul cu încă `12px` și păstrează zona curată sub blur-ul de margine.
- **Fișiere:** `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-11-24 14:56 — Ridicare Suplimentară Fină Header iPad PWA Fullscreen (+8px mai sus, fără suprapunere cu blur-ul status bar)
- **Autor:** Antigravity
- **Ce:** Compactat înălțimea internă a barei header în `html.ipad-pwa-standalone` (`height: 3rem` în loc de `4rem`, `--safe-top: max(env(safe-area-inset-top, 0px), 22px)`) în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css#L91-L105).
- **De ce:** La cererea utilizatorului de a urca header-ul încă puțin mai sus pe iPad PWA, eliminând surplusul intern de 14px din `h-16` și păstrând ~6px spațiu curat exact sub bara de status/blur iPadOS (~24px).
- **Fișiere:** `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-11-24 14:52 — Eliminare Blocaje Server Local Vite (Cache Gzip `dist/assets/` + Limită Non-Blocantă 850ms pe Pull Cloud `/api/tv-progress`)
- **Autor:** Antigravity
- **Ce:**
  1. Adăugat cache în memorie (`lanDistAssetCache`, invalidat automat la schimbarea `mtimeMs`) pentru `dist/assets/*.js` și `*.css` în [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts), evitând compresia sincronă `zlib.gzipSync` de 4 MB pe event loop la fiecare refresh din LAN.
  2. Limitat așteptarea inline pe `GET /api/tv-progress?fresh=1` la `850ms` atunci când există deja progres pe disc (`Promise.race`, sincronizarea continuând în fundal), prevenind blocarea pornirii locale de 3.2s când răspunsul cloud este lent.
- **De ce:** În timpul recompilării locale + apelurilor cloud lente, serverul Vite pe portul `8769` bloca temporar răspunsul HTTP (ecran alb blocat pe local).
- **Fișiere:** `vite.config.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-24 14:45 — Ajustare Fină Înălțime Header în iPad PWA Fullscreen (Ridicat cu 18px fără Suprapunere cu Blur-ul Status Bar)
- **Autor:** Antigravity
- **Ce:** Redus `--safe-top` de la `36px` la `24px` și `--ios-portrait-header-pad` de la `6px` la `0px` în regula `html.ipad-pwa-standalone` din [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css#L91-L100) (plus `scroll-padding-top` aliniat la `24px`).
- **De ce:** În modul iPad PWA fullscreen, header-ul avea un spațiu gol excesiv de ~56px sus (42px padding + 14px centrare în `h-16`); ridicarea cu 18px îl aduce la ~38px de marginea de sus, rămânând curat sub bara de status și zona de blur iPadOS (~24–28px).
- **Fișiere:** `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-11-24 14:41 — Butonul Albastru (Refresh) & Butonul Roșu (Klubnichka) pe Telecomandă de pe Ecranul Home
- **Autor:** Antigravity
- **Ce:**
  1. **Butonul Albastru** (`keyCode 406 / 186 / ColorF3Blue / Blue / VK_BLUE / F4`) pe ecranul Home / navigare fără titlu sau player deschis apelează `handleHardRefreshTvApp` identic cu butonul Refresh din header ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)).
  2. **Butonul Roșu** (`keyCode 403 / 183 / ColorF0Red / Red / VK_RED / F1`) pe ecranul Home / navigare fără titlu sau player deschis navighează direct la **Klubnichka 18+** (`setSection('torrents')` + evenimentul `aether:open-klubnichka` ascultat în [src/components/tv/SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx), cu păstrarea verificării `!isPinLockRequired && isAdminJekaProfile(activeProfile)` și focus automat pe primul element din Klubnichka).
- **De ce:** Solicitarea utilizatorului de a avea pe ecranul Home scurtături rapide pe telecomandă: Albastru = Refresh, Roșu = Klubnichka, fără a afecta comportamentul butoanelor în playerul VOD (Roșu = Calitate/Sursă, Albastru = Pistă Audio) sau TV Live.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-24 14:18 — Fix LG TV Media Station X Live Boot, Bară Jos Player iPad PWA Fullscreen & Sincronizare Istoric/Progres Între Dispozitive
- **Autor:** Antigravity
- **Ce:**
  1. **LG TV Media Station X (Live `https://filmio.my` blocat pe loader)** ([netlify.toml](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify.toml), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [src/main.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/main.tsx)):
     - Eliminat header-ul `X-Frame-Options = "SAMEORIGIN"` din `netlify.toml` (introdus în commit-ul anterior `38d1d44`), care bloca încărcarea `https://filmio.my/tv` în frame-ul/WebView-ul aplicației Media Station X (`msx.benzac.de`) pe LG webOS, lăsând loader-ul blocat la infinit (pe serverul local nu exista acest header).
     - Eliminat operatorul ES2020 `?.` din `public/sw.js` (incompatibil cu LG webOS Chrome 68) și dezactivat înregistrarea Service Worker pe Smart TV-uri / WebView-uri încadrate MSX în `src/main.tsx` (cu dezînregistrare automată a SW-urilor vechi, fără reload).
  2. **iPad PWA Fullscreen — Bara de Jos Player VOD Tăiată/Incompletă** ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css), [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):
     - Eliminat `style={{ height: '100vh', maxHeight: '100vh' }}` de pe `[data-vod-full-player="true"]` (care pe iPadOS PWA depășea `window.innerHeight` / `visualViewport.height` și împingea bara de jos sub marginea ecranului) și adăugat sincronizare live `--ipad-pwa-app-height` + `--ipad-pwa-bottom-floor: 22px` în `index.html` și `src/index.css`.
     - Adăugat detecție dedicată `isIpadTablet` în `VodNativeHlsPlayer.tsx` cu spațiere sigură față de Home Indicator (`bottom: max(22px, calc(var(--safe-bottom) + 12px))`, `left`/`right` safe-area) și dimensiuni compacte pentru poster/titlu și butoanele din Rândul 1 & Rândul 2 astfel încât întreaga bară să se vadă complet în iPad PWA fullscreen (portret și landscape).
  3. **Sincronizare Istoric & Progres Între Dispozitive** ([src/views/smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts), [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [src/views/MediatecaView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/MediatecaView.tsx), [netlify/functions/tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs), [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts)):
     - Rezolvat cauza principală critică: `.tv-watch-progress.json` / Blob-ul `p1` crescuse la **839 KB** din cauza unui string corupt de 233 KB în `tt31495482.item.genres` plus array-uri `videos`/`links` salvate în `item`, depășind de **13× limita strictă de 64 KiB a `fetch(..., { keepalive: true })`** — browserul respingea tăcut (`TypeError`) fiecare `POST /api/tv-progress` din `saveWatchProgressMap()`!
     - Adăugat `compactWatchProgressItem` pe client + `tv-sync.mjs` + `vite.config.ts` (reduce întregul istoric `p1` de la 839 KB la ~40 KB), trimitere delta compactă per titlu modificat (`changedKey`, < 1 KB), protecție strictă `keepalive <= 56 KB`, flush imediat la `onPause` / `onSeeked`, citire fresh (`?fresh=1`) la deschidere și revenire în prim-plan (`visibilitychange`/`focus` cooldown 15s), și sincronizare bidirecțională reală cloud ↔ server local în `vite.config.ts` (inclusiv când `.tv-watch-progress.json` nu este gol).
- **De ce:** Pe LG TV live prin Media Station X site-ul rămânea blocat pe loader, pe iPad în modul PWA fullscreen bara de jos din player era tăiată, iar progresul/istoricul de vizionare nu se sincroniza între dispozitive.
- **Fișiere:** `netlify.toml`, `public/sw.js`, `src/main.tsx`, `index.html`, `src/index.css`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/views/MediatecaView.tsx`, `netlify/functions/tv-sync.mjs`, `vite.config.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-23 17:44 — Eliminat Complet Mesajele de Eroare Blocate din Player (`renderRoCloudRetryCard` & overlay `status === 'error'`) + Auto-Fallback Imediat pe Torrent Local
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat complet cardurile de eroare interzise de utilizator** din player ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)): șters `renderRoCloudRetryCard` (`„Streamul nativ direct pentru acest titlu este temporar indisponibil sau încă se încarcă...”`) și overlay-ul `status === 'error'` (`„Streamul curent a întâmpinat o întrerupere...”`), înlocuite exclusiv cu loaderul curat `<FilmioStartupLoader />`.
  2. **Auto-fallback garantat către sursa locală Kinozal / FileList** ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): dacă `resolvedDirectStream` nu are stream activ și `resolvedFileListStream` are `streamUrl` valid, playerul redă automat stream-ul local chiar și când progresul salvat vechi avea `activeServer === 'kinogram_hls'` (cazul **Шоу Воли S4:E1**).
- **De ce:** Utilizatorul a interzis categoric afișarea mesajului `„Streamul nativ direct pentru acest titlu este temporar indisponibil sau încă se încarcă...”` în aplicație; mesajul bloca inclusiv redarea `Шоу Воли S4:E1` atunci când sursa directă lipsea, dar torrentul local era disponibil.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 17:38 — Fix Critic Sortare Episoade („De la ultimul” N→1) & Eliminare Înghețare Telecomandă la Derularea Manuală prin Episoade
- **Autor:** Antigravity
- **Ce:**
  1. **Sortare reală „De la ultimul (N - 1)” vs „De la primul (1 - N)”** ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): corectat `displayedEpisodesForSeason` care fusese hardcodat să sorteze mereu crescător (`a.episode - b.episode`) ignorând complet `episodesSortDesc`! Acum respectă `episodesSortDesc` atât în pagina de Detalii cât și în sertarul de Episoade din player (iar „Episodul următor” rămâne cronologic 1→2→3). Adăugat `focus:outline-none focus:ring-4 focus:ring-white` pe ambele butoane de sortare.
  2. **Eliminat înghețarea totală a TV-ului și blocarea telecomenzii la navigarea prin lista de episoade** ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): eliminat `onFocus={() => setSelectedEpisode(ep.episode)}` de pe cardurile de episoade din pagina de Detalii (care declanșa la fiecare apăsare `Săgeată Jos` un re-render complet de 21k linii + câte un fetch nou `/api/vod-stream` + `/api/filelist/resolve` + subtitrări, confirmate 15 apeluri simultane `[VOD-STREAM] By the Way` în logul serverului pe LG webOS Chrome 68!). Acum navigarea cu săgețile folosește exclusiv focus CSS instant fără re-render sau rețea, iar episodul se selectează și pornește la OK / Play.
- **De ce:** La deschiderea **Шоу Кстати** pe TV LG, selectarea „De la ultimul” afișa tot episoadele de la 1 la N, iar coborârea manuală cu telecomanda declanșa o furtună de cereri și re-randări care îngheța complet TV-ul și bloca telecomanda.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 17:33 — Fix Redare Emisiuni Rusești (Шоу Воли Sezon 4 / 2026): Trackere HTTP Rusești (`bt.t-ru.org`), MPEG-TS Fast Startup (`-probesize 1200000`) & JacRed Fallback
- **Autor:** Antigravity
- **Ce:**
  1. **Anunțare directă pe trackerele HTTP deschise rusești** ([src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts)): adăugat `announceDirectHttpPeersForEngine` (`http://bt.t-ru.org/ann`..`bt4.t-ru.org/ann` + `http://tracker.opentrackr.org:1337/announce`, cu `User-Agent: qBittorrent/4.6.5`, timeout 3.5s și throttle `>= 30s` per engine) și corectat fallback-ul `trackers: cleanTrackers` la inițializarea magnet-urilor (`id < 0`). `bittorrent-tracker` primea `HTTP 403` pe `bt.t-ru.org`, iar fișierele `.torrent` de pe Rutor nu includeau aceste trackere — lăsând episoadele rusești (ex. `Шоу Воли [04x01]..[04x26]`) cu `0 peers / 0 bytes`.
  2. **Pornire rapidă & seek direct pe fluxurile HDTV `.ts` (MPEG-TS)** ([src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts)):
     - Adăugat `-probesize 1200000 -analyzeduration 1200000 -f mpegts` (și `-fflags +discardcorrupt+genpts` la resume `startSec > 1`), eliminând blocajul în care `ffmpeg` aștepta implicit `5 MB` (`> 1` piesă de `4 MB`) înainte să emită primul cadru MP4.
     - Adăugat seek direct pe offset aliniat la 188 bytes (`directPipeStartByte`) pentru reluarea fișierelor `.ts` ne-cachate, evitând 5–6 seek-uri aleatorii HTTP Range (20–24 MB) înainte de pornire; sărit `prewarmVideoTailCues` și probe-ul de la byte 0 la seek pe `.ts` (MPEG-TS nu are index `moov`/`Cues` la final).
  3. **Îmbunătățire agregare & prioritizare torrente rusești** ([src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts)): adăugat agregare paralelă fail-silent din `jr.maxvol.pro` (cu deduplicare după `infoHash` și păstrarea numărului maxim de seeders) și corectat selecția `hdPool` astfel încât torrentele cu `seeders >= 1` să fie prioritizate mereu înaintea celor cu `0` seeders.
- **De ce:** Emisiunea **Шоу Воли (ТНТ)** Sezon 4 (2026) nu mai pornea: pe Rutube PREMIER episoadele S3E26–50 și S4E1–42 sunt blocate cu abonament (`common_subscription`), toate mirror-urile Collaps/Kinogram returnează acum `HTTP 422` în afara CSI, iar fallback-ul local Kinozal/Rutor rămânea blocat la `0 peers / 0 bytes / End of file` și fără ieșire MP4 pe fișierele `.ts` de 4 MB/piesă. Verificat live end-to-end pe serverul local (`S4E2` 1920x1080 H.264 High + AAC stereo decodat curat în `282ms`, `S1E1`/`S3E1` Rutube Official `ok=true`).
- **Fișiere:** `src/server/filelistServer.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-23 16:08 — Fix Hard Refresh TV (`data-header-refresh-btn`) & Reguli CSS `:focus` separate de `:focus-visible` pe LG webOS Chromium 68
- **Autor:** Antigravity
- **Ce:**
  1. **Reîncărcare garantată din butonul Refresh pe Smart TV LG webOS / MSX** ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): înlocuit apelul simplu `window.location.reload()` (care nu avea feedback vizual, putea fi anulat de dublu-clic/repeat pe telecomandă și se bloca pe conexiuni deschise / cache WebAppManager) cu `handleHardRefreshTvApp`: blocare single-flight anti-anulare, feedback instant (`animate-spin`), oprire conexiuni media/socket (`pause()` + `window.stop()`), navigare forțată fără cache `window.location.replace(url?_r=<timestamp>)` (cu curățare automată a parametrului `_r` la boot via `history.replaceState` și fallback `window.location.reload()`), suport direct atât pe `onClick` cât și pe `onKeyDown` (`Enter`/`keyCode 13`), și contrast de focus întărit (`focus:!bg-white focus:!text-zinc-950 focus:ring-2 focus:ring-sky-400 shrink-0`).
  2. **Fix focus invizibil pe LG webOS Chromium 68** ([src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)): separat regulile `:focus` (Smart TV `html.hardware-tv-gpu`/`no-flex-gap`/`smart-tv-mode`) de regulile `:focus-visible` în blocuri CSS distincte (în Chromium 68 combinarea `:focus, :focus-visible` în același selector invalida și arunca întreaga regulă de focus din OSD și Muzică).
- **De ce:** Pe LG webOS TV (`WebAppManager` / Chrome 68), apăsarea butonului Refresh din header trimitea multiple `GET /tv` anulate în zbor fără reîncărcare vizibilă, iar regulile CSS combinate `:focus + :focus-visible` erau ignorate complet de Chrome 68.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:50 — Fix Schimbare Reală Format Video (`16:9` / `Zoom Cinema 21:9` / `Ecran Plin 100%`) pe LG webOS TV & iPad
- **Autor:** Antigravity
- **Ce:** Eliminat regula `html.smart-tv-mode .vod-fit-cinema-* { transform: none !important; object-fit: cover; }` din [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css) (care făcea toate cele 3 moduri să arate identic `16:9` pe LG webOS și iPad Safari deoarece niciunul nu suportă `object-view-box`, iar filmele `3840x2160` cu bare negre încorporate au deja raport 16:9). Acum `cinema` aplică `transform: scale(1.18)` real și animat lin, iar `cover` aplică `.vod-fit-cover-letterbox` (`scale(1.33)`) pentru stream-uri 16:9 cu bare negre cinemascope pe ecrane 16:9 și `object-cover` nativ când raportul diferă ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)).
- **De ce:** La apăsarea butonului Galben pe TV LG nu se vedea nicio diferență pe ecran între cele 3 formate video.
- **Fișiere:** `src/index.css`, `src/components/tv/VodNativeHlsPlayer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:44 — Fix Critic Sertar Episoade (`ArrowDown`): eliminat schimbarea automată a episodului la focus (`onFocus`)
- **Autor:** Antigravity
- **Ce:** Eliminat `onFocus={() => setSelectedEpisode(ep.episode)}` din sertarul de Episoade din interiorul playerului ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)) și schimbat focusul inițial al sertarului pe episodul curent (`[data-drawer-initial-focus="true"]`) în loc de `[data-drawer-next-ep="true"]`. Acum apăsarea `ArrowDown` deschide lista de episoade fără să întrerupă sau să schimbe episodul curent — episodul se schimbă exclusiv la apăsarea **OK / Enter** (`onClick`).
- **De ce:** La apăsarea `Săgeată Jos` pentru deschiderea listei de episoade, focusul pica pe următorul episod și declanșa vechiul `onFocus={() => setSelectedEpisode(ep.episode)}`, sărind automat la episodul următor fără acordul utilizatorului.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:39 — Derulare instant cu imagine live (0 „refresh” / 0 splash la seek) + Apple Liquid Glass Seek HUD & Toast
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat „refresh-ul” și blocarea imaginii la derulare** ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)):
     - Adăugat `isTargetInsideVideoBuffer()` înainte de reconectarea FFmpeg pe FileList/YouTube MSE: orice derulare în interiorul buffer-ului RAM (`±15s`, `±30s`, `+1 min` etc.) sare acum nativ (`v.currentTime`) în `< 16ms` cu imagine live direct pe ecran și 0 reconectare server.
     - Eliminat înghețarea prematură `captureFrozenFrame()` pe `triggerSeek`, pe seek-urile native HLS/MP4/Offline și pe `onPointerDown` al barei de progres, și activat live scrubbing (`110ms` throttle) la tragerea slider-ului sau la apăsarea săgeților astfel încât cadrul video să se actualizeze vizibil pe ecran în timp real.
     - Eliminat declanșarea ecranului complet `<FilmioStartupLoader />` la derulare (`status === 'loading'` afișează splash-ul exclusiv la pornirea inițială `!hasRenderedFirstFrameRef.current`; pentru salturile mari în afara buffer-ului pe FileList se folosește doar un discret spinner alb în capsula Seek HUD `isSeekBuffering`).
  2. **Capsulă Seek HUD & Toast în stil Apple TV+ / tvOS 26 Liquid Glass** ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)): înlocuit capsula opacă verde/neagră cu `.apple-vod-liquid-dock` translucid cu reflexie speculară, badge-uri frosted glass monocrome albe și bară de progres luminoasă albă; ridicat suplimentar subtitrările cu OSD deschis la `bottom-60 sm:bottom-64`.
- **De ce:** Solicitarea utilizatorului ca la derulare să existe un HUD Apple style și să se vadă imaginea curat fără să se oprească ecranul și să dea efect de refresh.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:34 — Ridicare poziție subtitrări deasupra barei OSD când OSD-ul este vizibil
- **Autor:** Antigravity
- **Ce:** Crescut offset-ul vertical al subtitrărilor când OSD-ul sau un meniu este deschis (`bottom-44 sm:bottom-48` → `bottom-56 sm:bottom-60` pe TV/iPad/Desktop și `bottom-16` → `bottom-24` pe telefon) în [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), lăsând un spațiu curat deasupra barei OSD fără tăierea rândului de jos.
- **De ce:** Solicitarea utilizatorului de a ridica subtitrările mai sus când OSD-ul este deschis ca să rămână 100% vizibile.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:30 — Aliniere grup taste colorate (`🔴 🟢 🟡 🔵`) & AirPlay ultimul buton (ascuns pe TV LG / Smart TV)
- **Autor:** Antigravity
- **Ce:**
  1. Reordonat butoanele din dreapta OSD în ordinea fizică exactă a telecomenzii Smart TV — **🔴 Sursă & Calitate → 🟢 Subtitrări → 🟡 Format Video / Ecran Complet → 🔵 Pistă Audio** — urmat ultimul de **AirPlay / Apple TV** ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)).
  2. Ascuns complet butonul **AirPlay / Apple TV** pe televizoarele hardware Smart TV (`isRealHardwareTv`: LG webOS / Samsung Tizen / Sony Bravia / Android TV — prin `html.hardware-tv-gpu` + UA explicit TV), păstrându-l vizibil doar pe celelalte dispozitive (iPad, iPhone, Mac, PC, Android); pe iPad/Mac `/tv` funcționează corect atât AirPlay, cât și intrarea în Fullscreen (reparând detecția fals-pozitivă `isSmartTvDevice()`).
- **De ce:** Solicitarea utilizatorului ca iconițele colorate să fie aliniate împreună, iar butonul AirPlay/Apple TV să fie ultimul și afișat doar pe celelalte device-uri, nu pe TV LG.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:26 — Fix Critic Double-Fire pe toate cele 4 taste colorate Smart TV (Roșu/Verde/Galben/Albastru)
- **Autor:** Antigravity
- **Ce:** Eliminat dubla declanșare simultană a tastelor `403/404/405/406` dintre `VodNativeHlsPlayer.tsx` și `SmartTvLampaViewCore.tsx` (care deschidea și închidea instant meniul Roșu în același tick React, dubla saltul pe Galben și amesteca Verde/Albastru):
  1. [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) devine sursa unică de adevăr pentru toate cele 4 taste colorate cu `e.stopImmediatePropagation()` și acoperire completă webOS/Tizen/Sony Android TV (`403/183/Red/ColorF0Red/F1/r` = Sursă & Calitate, `404/184/Green/ColorF1Green/F2/g` = Subtitrări, `405/185/Yellow/ColorF2Yellow/F3/y` = Format Video `16:9`/`21:9`/`PLIN`, `406/186/Blue/ColorF3Blue/F4/b` = Pistă Audio).
  2. [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) ignoră tastele colorate când rulează sub `[data-lampa-root="true"]` și păstrează maparea identică doar în modul standalone (`MediatecaView`).
- **De ce:** Apăsarea butonului Roșu pe telecomanda Smart TV nu părea să facă nimic deoarece ambii listeneri de pe `window` rulau simultan și își anulau reciproc toggle-ul `openMenu`.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:21 — Fix Buton Galben telecomandă → Schimbare Format Video (`16:9` / `21:9` / `Ecran Plin 100%`)
- **Autor:** Antigravity
- **Ce:**
  1. Eliminat vechiul handler din [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) (linia 4967, capture phase) care încă apela `onOpenInfoSheet?.()` pe tasta Galbenă (`405 / F3 / ColorF2Yellow / y`) înaintea lui `SmartTvLampaViewCore.tsx`; acum apelează direct `cycleVideoFitModeRef.current()` (`Format Original 16:9` → `Zoom Cinema 21:9` → `Ecran Plin 100%`).
  2. Legat și handler-ul Galben din [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) la `aether:vod-cycle-format`, iar pe butonul de Format/Fullscreen din OSD (`handleToggleVodFullscreen`) pe Smart TV (`isSmartTvDevice()`) și pe iPad în fullscreen nativ se schimbă direct formatul video (`cycleVideoFitMode()`).
- **De ce:** Butonul Galben al telecomenzii mai deschidea Info din cauza handler-ului duplicat din `VodNativeHlsPlayer.tsx` și nu schimba formatul video.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:17 — Auto-focus garantat pe butoanele Skip Intro / Recapitulare & Următorul Episod (1-click OK/Enter pe telecomandă)
- **Autor:** Antigravity
- **Ce:** Întărit auto-focusul pe `[data-vod-skip-intro-btn="true"]` și `[data-vod-autonext-btn="true"]` în [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) (focus imediat + retry `45ms` și `180ms` pentru Smart TV webOS/Tizen, cu gard anti-furt focus când panoul Info sau sertarul de Episoade sunt deschise).
- **De ce:** Asigură că imediat ce apare pill-ul de skip / următorul episod, focusul este deja pe el pentru activare dintr-un singur clic OK/Enter cu telecomanda.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:10 — Dezactivare Auto-Skip Intro/Recap (doar propunere manuală), Remapare Buton Galben → Fullscreen/Format & Săgeată Sus → Info (când nu ești pe OSD)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat auto-skip-ul automat pe Intro & Recapitulare** ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts)): playerul nu mai sare niciodată singur; afișează și focalizează exclusiv butonul `Sari peste Intro` / `Sari peste Recapitulare` pentru confirmare manuală (`autoSkipIntro` implicit `false`).
  2. **Butonul Galben telecomandă → Ecran Complet / Format Ecran** ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)): `VK_YELLOW` (`405 / F3 / ColorF2Yellow`) declanșează acum `aether:vod-toggle-fullscreen`; eliminat iconița separată Info (`i`) din bara OSD (posterul din stânga rămâne clicabil pentru Info pe touch) și mutat indicatorul galben (`#FFD60A`) pe iconița de Format/Fullscreen din dreapta.
  3. **Săgeată Sus (`ArrowUp`) în timpul filmului când nu ești pe OSD → Info & Descriere** ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): cu OSD-ul ascuns/nefocolizat, `ArrowUp` deschide instant panoul Info/Detalii, `ArrowDown` deschide Episoade (pe seriale), `OK/Enter` trezește OSD-ul, iar `Stânga/Dreapta` fac seek ±15s.
- **De ce:** Solicitarea utilizatorului de a nu mai sări automat la intro/recapitulare (doar propunere), de a muta Fullscreen/Format pe butonul galben și de a deschide Info din Săgeată Sus în timpul redării.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/services/deviceContinuityService.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:06 — Indicator „Văzut” transformat în bulină verde curată cu bifă albă (`✓`), fără text
- **Autor:** Antigravity
- **Ce:** Înlocuit pastilele cu text `✓ Văzut` de pe toate posterele, cardurile de episoade, sertarul de episoade, Descărcări Offline și Calendar cu bulină rotundă verde (`bg-emerald-600/95 border-emerald-300/70`) + bifă albă (`Check` stroke 3), fără text, în [VodPosterWatchedControl.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/common/VodPosterWatchedControl.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) și [SmartTvSeriesCalendarSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvSeriesCalendarSection.tsx).
- **De ce:** Solicitarea utilizatorului ca badge-ul „Văzut” să fie doar bulina verde cu semnul check alb, fără text.
- **Fișiere:** `src/components/common/VodPosterWatchedControl.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvSeriesCalendarSection.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 15:03 — Fix vizibilitate bară de progres (timeline track) în VOD OSD (`bg-white/22` → `bg-white/35`)
- **Autor:** Antigravity
- **Ce:** Înlocuit clasa nevalidă Tailwind `bg-white/22` (care lăsa canalul barei de derulare aproape negru) cu `bg-white/35 ring-1 ring-white/15` pentru porțiunea nerulată și `bg-white/55` pentru buffer în [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx).
- **De ce:** Linia neparcursă a timeline-ului era aproape invizibilă/neagră în OSD.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-23 14:39 — Finisare OSD Apple Liquid Glass: eliminare fullscreen redundant sus, unificare iconițe Apple, eliminare buton Episoade (Săgeată Jos TV) și 0 emoji la buffer
- **Autor:** Antigravity
- **Ce:**
  1. **Bară superioară curată** ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): eliminat butonul duplicat de Fullscreen din colțul dreapta-sus (`Maximize2`), stilizat butonul `Înapoi` în stil Apple Liquid Glass (`apple-vod-liquid-dock` + `ChevronLeft`) și ascuns automat în fullscreen nativ pe iPadOS (unde sistemul afișează propriul `[X]` în colțul stânga-sus, eliminând suprapunerea `[X]napoi`).
  2. **Unificare 100% Apple Liquid Glass pe toate iconițele OSD** ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)): toate cele 6 iconițe din dreapta (Sursă, Subtitrări, Descriere, Audio, AirPlay, Format/Fullscreen) au acum aceeași suprafață translucidă Apple Liquid Glass cu simboluri SF albe + punct indicator discret de 4px pentru cele 4 taste colorate ale telecomenzii; pill-ul de unmute din partea de sus transformat în Apple Liquid Glass; izolat `:focus` alb solid strict pe `html.hardware-tv-gpu`/`no-flex-gap` și `:focus-visible` (astfel încât pe iPad touch `Pauză` să rămână sticlă translucidă, nu alb opac).
  3. **Eliminat butonul `Episoade` din bara OSD + acces instant cu Săgeată Jos pe telecomandă**: eliminat `data-vod-bottom-episodes-btn` și importurile `SfEpisodesIcon`; pe seriale, apăsarea tastei `ArrowDown` pe telecomandă (atât cu OSD-ul ascuns, cât și din rândul de jos al OSD-ului) deschide imediat sertarul de Episoade (iar pe touch/iPad se poate atinge direct linia `S1 · E2 • Titlu episod`).
  4. **Zero emoji la buffer / viteză**: înlocuit `⬇` (randat ca emoji albastru `⬇️` pe iPadOS) cu iconița vectorială `<ArrowDown />` și `⚡` cu `<Sparkles />`.
- **De ce:** Solicitarea utilizatorului de curățare a barei de sus, unificare Apple style pe toate iconițele, eliminare buton Episoade (cu deschidere din `Săgeată Jos` pe telecomandă) și eliminare emoji-uri din indicatorul de buffer.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-11-23 14:23 — Eliminare butoane duplicate Wide (`21:9`) + Upgrade Apple TV+ / tvOS 26 Liquid Glass Skin pe VOD OSD
- **Autor:** Antigravity
- **Ce:**
  1. Eliminat ambele butoane duplicate de format wide (`data-vod-aspect-btn="true"` — pastila `21:9`/`16:9`/`PLIN` din bara de jos și varianta din colțul dreapta-sus mobil portret) și importul orfan `Expand` în [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), păstrând intactă ultima iconiță albastră de Format/Ecran Complet și absolut toate celelalte elemente prezente în OSD.
  2. Aplicat skin autentic **Apple TV+ / tvOS 26 / iPadOS 26 Liquid Glass** pe dock-ul OSD și popovere ([src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css), [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html)): sticlă reală translucidă (`backdrop-filter: blur(44px) saturate(210%)`) cu reflexie speculară fină pe marginea superioară pe iPad/iPhone/Mac/PC, pastile transport frosted glass cu reflexie speculară, badge-uri hairline glass (`4K UHD`, viteză torrent), scrubber Liquid Glass + curățare `hoverPreview` la `pointerType === 'touch'`, și fallback ultra-rapid smoked-glass fără blur doar pe GPU-urile reale Smart TV (`html.hardware-tv-gpu` / `html.no-flex-gap`).
- **De ce:** Solicitarea utilizatorului de a elimina butoanele redundante de wide (existând deja ultima iconiță de format) și de a oferi un skin autentic Apple Liquid Glass pe OSD fără a elimina sau muta elementele existente.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `src/index.css`, `index.html`, `.agents/CHANGELOG.md`

---

### 2026-11-23 12:19 — Iconiță & Widget „Vremea Locală” în Header Bar (Smart TV / Desktop / iPad / iPhone / Auto & Classic Web)
- **Autor:** Antigravity
- **Ce:**
  1. Creat [src/components/tv/HeaderWeatherWidget.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/HeaderWeatherWidget.tsx): buton compact în bara de sus (`<header>`) cu iconiță dinamică meteo (zi/noapte, senin, nori, ceață, burniță, ploaie, ninsoare, furtună) și temperatura curentă în timp real (`°C`), complet gratuit și fără consum Netlify Functions (auto-detectare locație prin IP `geojs.io` → fallback `ipwho.is` → fallback timezone, prognoză prin Open-Meteo cu cache `localStorage` 20 min, ES2018-safe pentru LG webOS 4/5).
  2. La clic / OK pe iconiță se deschide panoul de prognoză (Tahoe Liquid Glass): temperatură curentă, resimțită, umiditate, vânt, prognoză pe următoarele 8 ore, prognoză pe 5 zile, plus butoane `Auto (IP)`, `GPS Exact` (doar la cerere pe HTTPS) și căutare manuală oraș (Open-Meteo Geocoding) tradus RO/EN/RU.
  3. Integrat în [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) (lângă ceas/dată, cu navigare D-Pad TV + închidere din tasta Back/Esc) și în [src/components/layout/Header.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/layout/Header.tsx) (modul Classic Web).
- **De ce:** Solicitarea utilizatorului de a adăuga sus în header bar iconița pentru vremea locală.
- **Fișiere:** `src/components/tv/HeaderWeatherWidget.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/layout/Header.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-22 22:55 — Audit Complet Multi-Agent & Remediere End-to-End (Securitate/SSRF/PIN, Streaming/MKV `pipe:3`, Telecomandă TV & LG webOS, Izolare 18+, PWA/SW & Quota Netlify)
- **Autor:** Antigravity
- **Ce:**
  1. **Securitate, Anti-SSRF/XSS, PIN & Izolare 18+:**
     - Creat [netlify/functions/_ssrfGuard.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/_ssrfGuard.mjs) cu validare completă IPv4/IPv6/DNS (`dns.lookup`) + redirect hop-by-hop + sanitizare `Content-Type` (`nosniff` + `CSP: sandbox`), integrat în [netlify/functions/iedem-vod.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/iedem-vod.mjs), [netlify/functions/tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs) (inclusiv ruta Range mic VK), [netlify/functions/radio-meta.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/radio-meta.mjs) și [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts); validat `countryCode` în [netlify/functions/_epgUtils.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/_epgUtils.mjs), restricționat `/api/tv-bridge` la `*.trycloudflare.com` / `filmio.my`, adăugat `DELETE` la CORS global `OPTIONS`, și adăugat headere de securitate (`nosniff`, `SAMEORIGIN`, `HSTS`) + cache imutabil `/assets/*` în [netlify.toml](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify.toml) + fix `/msx/*.json` în [public/_headers](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/_headers).
     - Închis ambele bypass-uri de PIN pe profilul `p1` (JEKA) — `?resume=...&profile=p1` și ștergerea profilului activ fără PIN — în [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) și [src/components/tv/CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx); `isAdminJekaProfile` verifică strict `profile.id === 'p1'` în [src/services/deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts); blocat toggle-ul 18+ în modul Classic Web pentru non-`p1` ([src/views/SettingsView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SettingsView.tsx)); blocat scurgerile 18+ / Klubnichka din `Calendar Episoade Noi` ([src/components/tv/SmartTvSeriesCalendarSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvSeriesCalendarSection.tsx)), `Favorite`, `Descărcări Offline` și la schimbarea profilului; adăugat garduri `!isPinLockRequired` în [src/components/tv/SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx) și [src/components/tv/SmartTvDrawersAndModals.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvDrawersAndModals.tsx).
  2. **Streaming, Subtitrări MKV Live (`pipe:3`), Torrent Engine, Sync Cloud & Muzică:**
     - Reparat empiric pe FFmpeg 6.0 shift-ul de timp al `pipe:3` în [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) (`-copyts` înainte de `-i`, eliminat `-avoid_negative_ts make_zero` de pe `pipe:3`, `offsetSec = 0`), rescris parser-ul `probeTorrentVideoFile` per bloc `Stream #0:` (fără amestecarea titlurilor/indecșilor), reparat bucla de 4000 cue-uri, single-flight pe extracția de pe disc, retry pe `probing: true`, `sessionKey` HLS cu `subLang:subIdx` + idle reaper 90s + validare `Range` 416, `safeFetch(..., 1, 4000)`, `clientKey` din `cf-connecting-ip`, protecție descărcări `?download=1` la eviction; adăugat gard `if (destroyed) return` în [src/server/fastTorrentEngine.cjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/fastTorrentEngine.cjs), drenaj `stderr` + PNA în [src/server/youtubeServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/youtubeServer.ts), HTTP 200 fără Range + timeout în [netlify/functions/youtube.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/youtube.mjs), decodare CP1250/CP1251 + entități HTML + retry candidați în [src/services/subtitleSearchService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/subtitleSearchService.ts), și recovery buffering/startSec în [src/services/musicStreamEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/musicStreamEngine.ts).
     - În [netlify/functions/tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs): bypass cache 15s la scrieri (`forceFresh`), oprit învierea favoritelor/progresului șters, protecție împotriva fuzionării titlurilor cu IMDb/KP diferit, fuziune `episodeProgressMap` după `updatedAt`, păstrare `isAdult18`/`isAdultKlubnichka` și sanitizare `profileId`.
     - În [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) și [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx): eliminat race-ul OpenSubtitles vs MKV live subs, eliminat rewind-ul la `00:00` la schimbarea subtitrării MKV/serverului, păstrat `orig=1`/audio la seek FileList, reparat `flBufferingTimerRef`, suport cue-uri simultane, schimbare audio in-band fără reload HLS/DASH, fix `openMenuRef`/`MediaStop` în keydown capture, reset `hasAutoSkippedSegmentRef` între episoade, reparat contaminarea async multi-profil (`activeProfileIdRef`), și reparat ștergerea din Istoric pentru titlurile marcate `✓ Văzut`.
  3. **Telecomandă Smart TV, LG webOS/Tizen Legacy, iPad/iPhone PWA, Performance & Quota Netlify:**
     - Eliminat toate butoanele `<button data-fav-btn>` imbricate în cardurile poster (Acasă, Filme, Seriale, Platforme Streaming — [src/components/tv/StreamingPlatformView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/StreamingPlatformView.tsx), [src/components/tv/SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx), [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)), scoping D-Pad & Back complet pe modalele portale (`SubFinder`, `Download`, `iEdem`, `Music Fullscreen`, `Trailer`, tastaturi TV, sub-vues Muzică), scroll automat pe containerele interne din drawer-e (`Setări`, `Filtru`, `Catalog`, `Actor`), eliminat `String.prototype.matchAll` pentru LG webOS 4/5 & Tizen 4/5 ([src/components/tv/spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx)), eliminat capcana `ArrowDown` în playerul Klubnichka, fix `HomeHeroBillboard` slide-uri invizibile, fix `dvh` → `vh` pe modale/Live TV, fix `.visually-hidden` + `inset` focus ring Muzică + eliminare override duplicat `macos-tahoe-skin` 12px ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)), fix iPad PWA VOD Top Bar `--safe-top` & wrap filtre portrait + iPhone PWA Home Indicator `--safe-bottom` & popovers centrate, fix tablete Android 16:10 ([src/utils/mediaSessionManager.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/mediaSessionManager.ts)).
     - Optimizare Quota Netlify & PWA: eliminat polling-ul de fundal 12×/min `/api/radio-meta` din [src/components/tv/SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx), urcat polling-ul din [src/hooks/useAudioPlayer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useAudioPlayer.ts) la 60s, limitat burst-ul `/api/iedem-vod` la 12 în [src/components/tv/IedemMediatekaSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/IedemMediatekaSection.tsx), memoizat conexiunea IDB + Cache-First pe `/assets/*` + răspunsuri valide offline în [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), fix race/pagination/loader compact + ștergere individuală istoric 18+ cu telecomanda în [src/components/tv/SmartTvAdult18Section.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvAdult18Section.tsx) și actualizat brandingul MSX în [src/components/tv/SmartTvMsxModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMsxModal.tsx).
- **De ce:** Solicitarea utilizatorului de audit complet cap-coadă al întregii aplicații pe toate dimensiunile (sistem, securitate, design, funcționalități, comunicare, telecomandă, mobil/iPad).
- **Fișiere:** `netlify/functions/_ssrfGuard.mjs`, `netlify/functions/iedem-vod.mjs`, `netlify/functions/tv-proxy.mjs`, `netlify/functions/radio-meta.mjs`, `netlify/functions/_epgUtils.mjs`, `netlify/functions/tv-sync.mjs`, `netlify/functions/youtube.mjs`, `netlify.toml`, `public/_headers`, `public/sw.js`, `index.html`, `vite.config.ts`, `src/index.css`, `src/server/filelistServer.ts`, `src/server/fastTorrentEngine.cjs`, `src/server/youtubeServer.ts`, `src/services/deviceContinuityService.ts`, `src/services/subtitleSearchService.ts`, `src/services/musicStreamEngine.ts`, `src/services/offlineMediaService.ts`, `src/utils/mediaSessionManager.ts`, `src/hooks/useAudioPlayer.ts`, `src/views/SettingsView.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/components/tv/SmartTvAdult18Section.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/components/tv/SmartTvKlubnichkaSection.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/components/tv/SmartTvSeriesCalendarSection.tsx`, `src/components/tv/StreamingPlatformView.tsx`, `src/components/tv/HomeHeroBillboard.tsx`, `src/components/tv/CrossDeviceHandoffModal.tsx`, `src/components/tv/IedemMediatekaSection.tsx`, `src/components/tv/OnlineSubtitleFinderModal.tsx`, `src/components/tv/SmartTvMsxModal.tsx`, `src/components/tv/TvPlayerModal.tsx`, `.agents/CHANGELOG.md`

---

### 2026-11-22 21:15 — Fix Header Bar în modul iPad PWA Standalone (coborât sub bara blurată iPadOS)
- **Autor:** Antigravity
- **Ce:**
  1. Adăugat detecție dedicată `ipad-pwa-standalone` pe `<html>` în [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html) (`isIosDevice && !isIosPhone && isPwaStandalone`, acoperind atât UA `iPad` cât și `MacIntel + maxTouchPoints > 1`).
  2. Setat `--safe-top: max(env(safe-area-inset-top, 0px), 36px)` + `--ios-portrait-header-pad: 6px` (total `42px+` spațiu curat deasupra butoanelor din `<header>`, atât în landscape cât și în portrait) și `scroll-padding-top` pe `<main>` în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css).
- **De ce:** În modul PWA pe iPadOS, bara de status și zona blurată Liquid Glass/Multitasking de sus acopereau parțial `<header>` deoarece clasa `ios-pwa-standalone` era aplicată doar pe iPhone.
- **Fișiere:** `index.html`, `src/index.css`, `.agents/CHANGELOG.md`

---

### 2026-11-22 21:10 — Subtitrări MKV încorporate Live (Sincron 100%, 0ms drift) pentru FileList / Kinozal / Torrentio + Sync rapid (`Cien años de soledad S01`)
- **Autor:** Antigravity
- **Ce:**
  1. **Extragere live din MKV (`pipe:3` + long-poll instant)** în [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts): `probeTorrentVideoFile` detectează acum toate pistele de subtitrări text (`subrip`/`ass`/`webvtt`) din MKV (ex. toate cele 32 piste oficiale Netflix din *Cien años de soledad S01*, inclusiv `MKV • Română`), iar `/api/filelist/stream` și `/api/filelist/hls.m3u8` (inclusiv iPad/iPhone Safari) extrag în paralel subtitrarea prin a doua ieșire `ffmpeg` (`pipe:3`, `-avoid_negative_ts make_zero -flush_packets 1`) cu 0% trafic torrent suplimentar și o livrează instant fără buffering Cloudflare prin `/api/filelist/live-sub?since=N&wait=15`.
  2. **Prioritizare automată MKV 100% sincron** în [src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) și [src/views/smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts): dacă MKV-ul conține subtitrare în limba preferată (`RO`/`EN`/`RU`), se activează automat în locul OpenSubtitles (unde *Cien años de soledad* avea drift non-liniar de `+66s` la minutul 25 și `+100s` la final, iar episoadele `E09–E16` aveau 0 subtitrări online); dacă MKV-ul nu are limba cerută, rămâne automat fallback-ul OpenSubtitles (cu fix matching titluri traduse în [src/services/subtitleSearchService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/subtitleSearchService.ts)).
  3. **Selector `⚡ Din fișier MKV (Sincron 100%)` + controale rapide de sincronizare** (`-10s`, `-1s`, `0s`, `+1s`, `+10s`, `±0.5s`) în [src/components/tv/VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx) și remediere `useEffect` pentru a nu reseta offset-ul/pauza la primirea fiecărui cue live SSE.
- **De ce:** Subtitrările OpenSubtitles pentru *Cien años de soledad S01* (playWEB 4K/HD 16 episoade) aveau drift non-liniar masiv (`+66s` la min 25, `+100s` la min 62 pe E01; `+188s` pe E02; 0 subtitrări pe E09–E16), deși fișierele MKV de pe FileList conțineau deja subtitrările oficiale Netflix în Română sincronizate la milisecundă.
- **Fișiere:** `src/server/filelistServer.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/services/subtitleSearchService.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-22 17:41 — Pagină dedicată „Cinema 18+” (Filme & Seriale Erotice / Adulți) exclusiv pentru JEKA (`aether-radio-v80`)
- **Autor:** Antigravity
- **Ce:**
  1. Creat [src/components/tv/SmartTvAdult18Section.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvAdult18Section.tsx): pagină dedicată pentru filme și seriale erotice / cinema pentru adulți (fără anime/familie/documentare), cu **90 titluri flagship verificate** (inclusiv cinema explicit/ne-simulat 90–99%: *Baise-moi*, *Love*, *Romance*, *Nymphomaniac Vol. I & II*, *Anatomy of Hell*, *The Idiots*, *Ken Park*, *Lie with Me*, *Antichrist*, selecția Tinto Brass *Paprika* / *All Ladies Do It* / *Frivolous Lola* / *Miranda* / *Cheeky* / *The Voyeur* / *Salon Kitty* / *The Key*, *Emmanuelle* 1974 & 2024, *The Story of O*, *Pleasure*, *Hotel Desire*, *Wetlands*, *Stranger by the Lake*) + TMDB Discover live paginat (`include_adult=true` + cuvinte-cheie explicite `unsimulated sex` / `softcore` / `bdsm` / `erotic`), **bară compactă de căutare + tastatură TV pentru telecomandă** integrată direct pe pagina 18+ (caută în cele 90 de titluri flagship + TMDB `/search/movie` & `/search/tv` cu `include_adult=true`) și rezolvare automată `imdbId` (`external_ids`) la clic pentru deschiderea nativă în Filmio.
  2. Bară de filtre compactă pe un singur rând (fără spațiu pierdut, stil Tahoe Liquid Glass identic cu Top IMDb): **Toate / Filme / Seriale** + droplist-uri **An**, **Țară** (`SUA`, `Franța`, `Italia`, `Spania`, `Marea Britanie`, `Coreea de Sud`, `Polonia`, `Germania`, `Japonia`), **Gen / Temă** (`Erotic / Senzual`, `Thriller Erotic`, `Dramă 18+`, `Romantic 18+`, `Comedie 18+`), **Sortare după intensitate erotică `%`** (`Intens → Soft (%)` implicit `98% → 35%`, `Soft → Intens (%)` + buton rapid 1-click de inversare sens, `Populare`, `Rating IMDb`, `Cele mai noi`), badge `%` pe fiecare poster și `Reset`.
  3. Carduri `<article>` 100% identice ca stilizare cu restul paginilor (`aspect-[2/3]`, rating, `FILM`/`SERIAL`, bară progres, `★`, `VodPosterWatchedControl` `✓ Văzut` în interiorul containerului posterului fără wrapper duplicat `.aspect-[2/3]`, focus ring TV), corectat 4 IMDb ID-uri flagship (`Emmanuelle (2024)` `tt20247888`, `The Key (1983)` `tt0085328`, `Dark Desire (2020)` `tt12540080`, `Obsession (2023)` `tt18831118`) și eliminat 100% dublurile între lista flagship și TMDB Discover (`mergeDedupe` deduplică după `id`, `imdbId`, maparea exactă `FLAGSHIP_IMDB_TO_TMDB_ID` pe toate cele 65 de titluri — inclusiv în RO/EN/RU — plus ambele variante `name`/`nameOriginal` normalizate la ±1 an).
  4. Izolare strictă exclusiv pentru **JEKA** (`!isPinLockRequired && isAdminJekaProfile(activeProfile)`) și **istoric complet separat (`isAdult18WatchItem`)**: secțiune orizontală `Continuă vizionarea 18+` (identică cu cea de pe `Acasă`, cu bară progres, reluare episod exact, `✓ Văzut` și ștergere individuală/totală doar pentru 18+) vizibilă **exclusiv pe pagina Cinema 18+** — niciodată în `Acasă`, `Istoric` sau quick-play Home; `isAdult18WatchItem` detectează inclusiv intrările 18+ salvate anterior (`Secretary` cu gen `Erotic`), iar sincronizarea locală/cloud păstrează permanent `isAdult18: true` ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [src/views/smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts), [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts), [netlify/functions/tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs)).
  5. **Fix navigare telecomandă pe rânduri multiple de categorii (Klubnichka 18+, Cinema 18+, Torrente FL)** ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): corectat `focusTvTarget` (`isTopHeroOrPlayer` bloca scroll-ul înapoi sus când `mainEl.scrollTop >= 120`, ascunzând 4 din 5 rânduri de categorii în Klubnichka; acum resetează `scrollTop = 0` instant când orice pill de sus încape în viewport, sau face scroll precis în viewport), restrâns banda `alignedRow`/`closestRow` (`48px/52px → 24px`) ca săgețile Sus/Jos să nu mai sară peste rândurile de pill-uri (`44px` pas vertical), extins fereastra de detecție sus la `-vhLimit * 1.2`, și aliniat intrarea din Header (`ArrowDown`) și Sidebar (`ArrowRight`) către `[data-top-pill="true"]` / `[data-klub-active-cat="true"]` / `[data-klub-card="true"]`.
  6. Incrementat SW cache la `aether-radio-v80` ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), `run_prepush_audit.py`).
- **De ce:** Cerința utilizatorului pentru o pagină dedicată `18+` exclusiv pe profilul JEKA, cu filme și seriale erotice/pentru adulți (nu porno), cu filtre compacte pe ani, țări și genuri și aceeași stilizare ca restul aplicației.
- **Fișiere:** `src/components/tv/SmartTvAdult18Section.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `vite.config.ts`, `netlify/functions/tv-sync.mjs`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-22 10:38 — Adăugare Regulă Permanentă `karpathy-guidelines` (`multica-ai/andrej-karpathy-skills`) pentru Antigravity & Paperclip
- **Autor:** Antigravity
- **Ce:**
  1. Creat [.agents/rules/karpathy-guidelines.md](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/rules/karpathy-guidelines.md) (`trigger: always_on`) cu cele 4 principii oficiale din `multica-ai/andrej-karpathy-skills` (*Think Before Coding*, *Simplicity First*, *Surgical Changes*, *Goal-Driven Execution*).
  2. Referențiat și sintetizat regula în [.agents/AGENTS.md](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/AGENTS.md) pentru a fi aplicată automat și de agenții Paperclip.
- **De ce:** Impunerea modificărilor chirurgicale, simple și verificate în proiect pentru reducerea regresiilor între dispozitive.
- **Fișiere:** `.agents/rules/karpathy-guidelines.md`, `.agents/AGENTS.md`, `.agents/CHANGELOG.md`

---

### 2026-11-21 20:31 — Fix Critic Telecomandă LG webOS: Eliminat selectorul CSS Level 4 `:not([data-home-billboard="true"] *)` care bloca intrarea în pagina Torrente FL & compatibilitate ES2018 fără `Promise.any` (`aether-radio-v79`)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminat crash-ul `DOMException` din `querySelector` pe LG webOS (Chromium < 88)** ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): înlocuit toate cele 3 apeluri `[data-vod-card="true"]:not([data-home-billboard="true"] *)` cu helper-ul universal `findFirstNonBillboardVodCard(container)` (care folosește `.closest(...)`), eliminând excepția ce bloca tasta `ArrowRight` la intrarea din meniul lateral în **Torrente FL** (și alte secțiuni fără `[data-watched-poster-btn="true"]`).
  2. **Toate butoanele din meniul lateral `<aside>` mereu navigabile** ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): `sidebarItems` citește direct toate `<button>` din `<aside>` fără tăiere pe `vhLimit`, plus fallback direct pe `[data-top-pill="true"]` la intrarea în `Torrente FL`.
  3. **Compatibilitate LG webOS 4/5 (`Promise.any` → ES2018)** ([src/services/deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts)): înlocuit `Promise.any` cu helper ES2018 nativ.
  4. Incrementat SW cache la `aether-radio-v79` ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), `run_prepush_audit.py`).
- **De ce:** Pe LG webOS (Chromium < 88), selectorul complex `:not([data-home-billboard="true"] *)` arunca `SyntaxError` în `onKeyDown` la apăsarea `ArrowRight` din bara laterală către pagina **Torrente FL**, blocând complet intrarea cu telecomanda.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/services/deviceContinuityService.ts`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 15:40 — Auto-Conectare HTTPS Home Bridge pe `filmio.my` (`/api/tv-bridge`) pentru Filme/Seriale Străine (`The Westies`) & Muzică M4A Apple pe iPad/iPhone/TV (`aether-radio-v78`)
- **Autor:** Antigravity
- **Ce:**
  1. **Endpoint Cloud Auto-Bridge (`/api/tv-bridge` în [netlify/functions/tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs) + [netlify.toml](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify.toml))**: Stochează în Netlify Blobs (`home_bridge_v1`, cu write-dedupe și validare strictă anti-SSRF exclusiv `https://` public) URL-ul activ al tunelului HTTPS către serverul local de acasă (FileList.io VIP + motor M4A curat Apple).
  2. **Auto-descoperire zero-config pe `https://filmio.my` ([src/services/deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts))**: `probeLocalBridge()` citește o singură dată `/api/tv-bridge`, prioritizează origin-ul HTTPS al tunelului (evitând blocarea Mixed Content a `http://192.168.*` în Safari pe iPad/iPhone), și expune `isLocalBridgeProbePending()` + `waitForLocalBridgeProbe()` pentru eliminarea race-condition-ului la pornire.
  3. **Auto-publicare din serverul local ([vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts), [src/server/filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts))**: Înregistrează automat o singură dată pe sesiune origin-ul activ `*.trycloudflare.com` în `https://filmio.my/api/tv-bridge` și adaugă `Cache-Control: no-store` pe `/api/filelist/status`.
  4. **Eliminare eroare la pornire pe filme/seriale străine și muzică ([src/views/SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**: Rezolvarea VOD (`The Westies` etc.) și redarea audio așteaptă finalizarea handshake-ului `waitForLocalBridgeProbe` înainte de fallback, eliminând flash-ul de eroare și rutarea greșită către Netlify Lambda.
  5. Incrementat SW cache la `aether-radio-v78` ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), `run_prepush_audit.py`).
- **De ce:** Pe `https://filmio.my` deschis de pe iPad, Safari bloca sondarea `http://192.168.*` (Mixed Content), așa că aplicația nu descoperea automat serverul local FileList/M4A prin tunelul HTTPS; serialele străine (`The Westies`) primeau eroare (Collaps geo-blocat HTTP 422), iar muzica ocolea motorul curat M4A Apple.
- **Fișiere:** `netlify.toml`, `netlify/functions/tv-sync.mjs`, `src/services/deviceContinuityService.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/server/filelistServer.ts`, `vite.config.ts`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 11:48 — Check-up Complet de Sistem: Anti-SSRF Local `/api/tv-proxy`, Pornire Instant `<1ms` `/api/tv-profiles` & SW Offline PWA pe Tunel Cloudflare (`vite.config.ts`)
- **Autor:** Antigravity
- **Ce:**
  1. **Securitate Anti-SSRF pe serverul local ([vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts))**: Blocat prin `HTTP 403` orice țintă privată/loopback (`localhost`, `127.*`, `10.*`, `192.168.*`, `172.16-31.*`, `169.254.*`, `::1`, `.local`, `.internal`) în middleware-ul local `/api/tv-proxy` (expus și prin Tunelul Cloudflare), aliniind securitatea locală cu `netlify/functions/tv-proxy.mjs`.
  2. **Eliminare blocaj pornire 1–3s pe `GET /api/tv-profiles` ([vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts))**: Răspunde instant în `<1ms` din profilurile locale de pe disc și sincronizează asincron cu `filmio.my` în fundal (throttled `>= 60s`), eliminând blocarea încărcării aplicației la pornire.
  3. **Activare Service Worker real (`aether-radio-v77`) pe Tunelul HTTPS Cloudflare ([vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts))**: Pe `*.trycloudflare.com` (pentru browsere/PWA iPad/iPhone, non-SmartTV) servește `dist/sw.js` real (Network-First + suport `/offline-hls/` cu `HTTP 206 Range` și Mod Avion) în locul scriptului de dezînregistrare.
- **De ce:** Check-up-ul complet de sistem a identificat lipsa blocării SSRF pe `/api/tv-proxy` local, blocarea sincronă a `GET /api/tv-profiles` pe `filmio.my` și dezînregistrarea forțată a SW pe Tunelul HTTPS Cloudflare.
- **Fișiere:** `vite.config.ts`, `.agents/CHANGELOG.md`

---

### 2026-11-21 11:41 — Auto-Reparare Piese Offline Vechi (DASH 2×) + Cache-Buster `fmt=m4a2` + Guard 2× CoreMedia (`aether-radio-v77`)
- **Autor:** Antigravity
- **Ce:**
  1. **Auto-reparare automată a pieselor salvate offline înainte de v74 ([offlineMusicService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/offlineMusicService.ts))**: `resolveOfflineMusicObjectUrl` inspectează primii 16 KB din IndexedDB (`isLegacyDashMp4Header`); dacă piesa fusese descărcată anterior ca YouTube DASH (`ftyp dash` / `moof`, care dubla `3:27` → `6:53` pe iPad Safari), o înlocuiește automat pe loc cu fișierul curat Apple `M4A ` de pe server (zero re-descărcare manuală).
  2. **Cache-buster `&fmt=m4a2` ([musicStreamEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/musicStreamEngine.ts))**: Invalidat cache-ul HTTP Safari/Cloudflare (`max-age=600`) care mai servea vechile răspunsuri DASH pre-v74.
  3. **Guard client-side `2×` pentru Mod Avion ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**: Dacă o piesă veche DASH se redă 100% fără internet și Safari raportează `dur ≈ 2× expDur`, timerul afișează durata reală (`dur / 2`) și trece automat la următoarea piesă exact la finalul audio-ului real.
  4. Incrementat SW cache la `aether-radio-v77` ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), `run_prepush_audit.py`).
- **De ce:** Piesele deja salvate offline în IndexedDB (sau aflate în cache-ul HTTP Safari 10 min) înainte de v74 conțineau încă vechiul container DASH fragmentat și arătau `6:53` în loc de `3:27` la *Incoscienti Giovani*.
- **Fișiere:** `src/services/offlineMusicService.ts`, `src/services/musicStreamEngine.ts`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 11:16 — Redesign Pagina Descărcate în Stil Apple TV+ & Experiență Unificată în Cardurile de Filme și Seriale (`aether-radio-v76`)
- **Autor:** Antigravity
- **Ce:**
  1. **Pagină „Descărcate” în stil Apple TV+ / Tahoe ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**:
     - Header editorial minimalist Apple (`Descărcate`, rezumat spațiu ocupat), control segmentat de filtrare (`Toate`, `Filme`, `Seriale`, `Muzică` fără salt de layout) și buton Apple **`Editează` / `Gata`** (posterele rămân 100% curate, fără iconițe roșii de ștergere peste afișe decât atunci când intri în modul `Editează`).
     - Secțiuni separate curat (**Filme**, **Seriale**, **Muzică Offline**) cu exact aceleași carduri cinema `aspect-[2/3]` (`<article>` + trigger întins pe tot cardul + buton independent de redare rapidă pe hover/focus + bară de progres vizionare & badge `✓ Văzut` + pill discret `Offline` și calitate/număr episoade).
  2. **Experiență 100% Identică în Cardul de Film / Serial (Online & Offline) ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [offlineMediaService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/offlineMediaService.ts))**:
     - Eliminat sub-ecranul vechi simplist `activeSeriesGroup`; clic pe **orice** film sau serial descărcat deschide acum **exact aceeași pagină completă de detalii** (poster, backdrop, sinopsis, rating, distribuție, `Sezoane & Episoade`, `Văzut`, Audio/Subtitrări, manager Descărcări).
     - Fuzionat episoadele salvate offline direct în `seasonsMap` și salvat metadatele (`overview`, `releaseYear`, `rating`, `backdrop`) în `OfflineMediaItem` astfel încât cardul de detalii să funcționeze complet chiar și în Mod Avion (fără internet).
     - Butonul principal din card afișează **`Play Offline`** când titlul/episodul curent este salvat pe dispozitiv, iar cardurile de episoade din `Sezoane & Episoade` afișează badge-ul albastru **`Offline`** lângă `S1:E1`.
  3. Incrementat SW cache la `aether-radio-v76` ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), `run_prepush_audit.py`).
- **De ce:** Pagina veche de descărcări avea carduri greoaie cu coș roșu de gunoi peste poster și o listă rudimentară separată pentru seriale, în locul aceleiași experiențe curate Apple TV+ din paginile de Filme și Seriale.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/services/offlineMediaService.ts`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 11:10 — Descărcare Filme & Seriale Persistentă în Fundal la Schimbarea Paginii + Coadă + Bară Flotantă Live (`aether-radio-v75`)
- **Autor:** Antigravity
- **Ce:**
  1. **Manager Singleton de Descărcare în Fundal & Coadă ([offlineMediaService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/offlineMediaService.ts))**: Mutat starea descărcării video, `AbortController`-ul și coada de job-uri la nivel de modul (`useOfflineVideoDownloadState`, `enqueueOfflineVideoDownloadJob`, `cancelActiveOfflineVideoDownload`) cu `navigator.wakeLock` (previne adormirea iPad/iPhone în timpul descărcării) și protecție `beforeunload`. Descărcarea continuă 100% neîntreruptă indiferent dacă închizi modalul, schimbi cardul de film/serial, navighezi în `Acasă` / `TV` / `Muzică` sau schimbi între Smart TV și Mediateca Web, iar al doilea titlu se adaugă automat în coadă.
  2. **Izolare Streamuri de Descărcare pe Serverul FileList ([filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts))**: Adăugat parametrul `?download=1` pe `/api/filelist/stream` astfel încât redarea unui alt film sau serial de pe același dispozitiv/IP să **nu mai omoare** niciodată procesul `ffmpeg` / torrent al descărcării offline aflate în fundal.
  3. **Indicator Flotant Live pe Toate Paginile ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [MediatecaView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/MediatecaView.tsx))**: Adăugată capsulă flotantă Liquid-Glass (portalată în `document.body`, `z-[195]`, deasupra barei inferioare) care afișează progresul live (`% • MB • MB/s` + badge `+N` coadă + buton `×` Oprește) pe orice pagină, plus notificare verde `Descărcat Offline ✓` la finalizare; clic pe capsulă deschide direct `Descărcări`.
  4. Incrementat SW cache la `aether-radio-v75` ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), `run_prepush_audit.py`).
- **De ce:** La schimbarea paginii sau închiderea modalului nu exista progres vizibil global, starea era locală în componentă, iar deschiderea altui film pe FileList omora streamul anterior de pe același IP (`activeStreamCleanupByClient`).
- **Fișiere:** `src/services/offlineMediaService.ts`, `src/server/filelistServer.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/MediatecaView.tsx`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 11:02 — Fix Definitiv Muzică iOS/iPadOS: Zero Durată Dublată (2× `5:56`/`14:15`), Zero Înghețări la Mijlocul Piesei & Next Instant (`aether-radio-v74`)
- **Autor:** Antigravity
- **Ce:**
  1. **Remux Lossless în M4A Apple-Nativ + Cache RAM LRU & Download Paralel 4× ([youtubeServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/youtubeServer.ts))**:
     - YouTube `itag 140` (`audio/mp4` cu `major_brand: dash`, `mvhd > 0` + fragmente `moof` fără `mehd`) declanșa bug-ul Apple `CoreMedia`/`AVPlayer` din iOS/iPadOS Safari care **dubla exact la 2× durata piesei** (ex. `2:58` → `5:56`, `7:08` → `14:15`), lăsând liniște în a doua jumătate și blocând trecerea la piesa următoare.
     - Acum `/api/youtube/audio` descarcă piesa în 4 slice-uri paralele (~`0.35s` la rece), o remuxează lossless (`ffmpeg -c:a copy -movflags +faststart`, ~`0.07s`) într-un `M4A` standard Apple (`ftyp M4A + moov + mdat`, zero `moof`/`sidx`), o păstrează în cache RAM LRU (până la 32 piese / 140 MB) și servește orice `Range` în **`< 1 ms`** fără întreruperi de la `googlevideo.com`.
     - Adăugat suport `?prefetch=1` (pre-încărcare silențioasă în RAM) + `AbortSignal.timeout(12_000)` pe fallback-ul streaming și clasament mai strict în `rankMusicVideoMatches` (penalizează variante live/radio/remix/mix care nu corespund duratei reale).
  2. **Pre-încărcare Automată a Următoarei Piese & Failover Rapid ([musicStreamEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/musicStreamEngine.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**:
     - Adăugat `prewarmNextMusicTrack()` apelat event-driven la `1.1s` după pornirea piesei curente: pe LAN/Tunel pre-construiește M4A-ul următoarei piese în RAM (`?prefetch=1`), iar pe Cloud pre-cache-uiește candidații YouTube (`0ms` fast-path la Next).
     - Căutare paralelă (`Official Audio` + `lyrics` simultan) și watchdog failover redus de la `5.5s` la `3.2s`.
     - Schimbat `<audio>` la `preload="auto"`, adăugat watchdog local de stall (`9s` fără progres → avans automat dacă e la final, sau recuperare la poziția exactă `currentTime` + failover `YT.Player`), plus auto-avans la următoarea piesă dacă o piesă eșuează complet (max 3 skip-uri consecutive).
  3. Incrementat SW cache la `aether-radio-v74` ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), `run_prepush_audit.py`).
- **De ce:** Piesa de `2:58` apărea `5:56`, piesa de `7:08` apărea `14:15` (exact `2×` din cauza bug-ului Apple CoreMedia pe DASH `m4a` fără `mehd`), trecerea la Next dura ≥10s din cauza multiplelor probe Range pe DASH ne-prefetched, iar blocajele chunk-urilor `googlevideo.com` înghețau piesele la mijloc fără să treacă la următoarea.
- **Fișiere:** `src/server/youtubeServer.ts`, `src/services/musicStreamEngine.ts`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 10:48 — Reparare Completă Copiere / Descărcare Locală (Offline) pentru Toate Sursele Native: iEdem VIP, FileList/Kinozal, VK Direct & HLS (`aether-radio-v73`)
- **Autor:** Antigravity
- **Ce:**
  1. **Rezolvator Universal în Descărcarea Offline ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [MediatecaView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/MediatecaView.tsx))**:
     - **iEdem VIP (ex. „Вор в законе” și toate serialele/filmele iEdem)**: Cache o singură dată `fetchIedemItemDetail(iedemFid)` la pornirea descărcării, rezolvând instantaneu fiecare episod din `detail.items` (fără să eșueze cu `"Streamul HLS nu este disponibil pentru S1:E1"` când descarci alt episod sau `Tot S1`).
     - **FileList.io / Kinozal VIP (server local LAN / Tunel)**: Adăugat suport complet pentru `resolvedFileListStream` și `/api/filelist/resolve` per episod (prioritar pe titlurile străine sau când FileList este selectat, și fallback automat pe titlurile RU) — inclusiv selecție automată de release compact `720p/1080p` (evită descărcarea unui Remux 4K de 80 GB pe iPad când există variante mai mici), selecția pistei audio FileList în modal și activarea butonului `Copiază` imediat ce FileList este gata.
     - **VK Video Direct & Direct HLS**: Trimite corect `ru: '0' | '1'` și titlul rusesc vs. original către `resolveDirectVodStreamClient`, selectează exact varianta `vkQualities` potrivită calității alese (`360p/480p/720p/1080p`), și încearcă automat toate URL-urile candidate (`hlsUrl`, `proxyHlsUrl`, `fallbackHlsUrl`, `backupHlsUrls`) înainte de a afișa eroare.
     - **Pre-selecție inteligentă episod**: La deschiderea modalului de descărcare, pre-selectează episodul curent (`selectedEpisode`) dacă nu este deja descărcat, în loc să sară la `E1`.
  2. **Motor Offline Hibrid HLS + Video Direct MP4/fMP4 fără OOM ([offlineMediaService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/offlineMediaService.ts), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx))**:
     - `downloadHlsToOfflineDb` detectează automat din primul chunk al unui singur `fetch` (zero cereri duplicate, zero `res.text()` pe fișiere binare!) dacă streamul este **HLS `.m3u8`** sau **Video Direct (`video/mp4`, `fMP4` FileList `/api/filelist/stream`, VK Direct MP4, `MKV`/`WebM`)**.
     - Pentru video direct, salvează streamul progresiv în bucăți de `8 MB` în IndexedDB (`${id}::p_0..N`) cu progres live (`MB`, `MB/s`, `%`), timeout de inactivitate `40s` și curățare automată a bucăților parțiale la anulare/eroare.
     - Pentru HLS: elimină re-fetch-ul duplicat pe media playlists directe, adaugă suport pentru `#EXT-X-MAP:URI="..."` (segmente init fMP4) și inferență calitate când `RESOLUTION` lipsește.
     - `VodNativeHlsPlayer.tsx` redă nativ atât fișierele unice (`::file`) cât și cele salvate pe bucăți (`::p_0..N`) prin `getOfflineFileBlob()`, cu fallback automat pe `MediaSource` dacă un browser respinge direct `<video src="blob:...">` pe fMP4 fragmentat.
  3. **Fix Redare Offline HLS pe iOS/iPadOS ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js))**: Mutat handler-ul `/offline-hls/` **înainte** de `if (request.headers.has('range')) return;` și adăugat suport complet HTTP `206 Partial Content` (`Range`) + segmente `v_init.mp4`/`a_init.mp4` pentru `AVPlayer` pe iPad/iPhone; incrementat cache SW la `aether-radio-v73`.
- **De ce:** Copierea offline dădea eroare de HLS pentru că `handleStartOfflineDownload` ignora `iEdem VIP` (pe alte episoade decât cel deschis) și `FileList.io / Kinozal`, iar `downloadHlsToOfflineDb` presupunea exclusiv playlisturi text `.m3u8` și eșua pe streamurile directe MP4/fMP4; în plus, `sw.js` sărea peste `/offline-hls/` când iOS `AVPlayer` trimitea header `Range`.
- **Fișiere:** `src/services/offlineMediaService.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/MediatecaView.tsx`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 10:34 — Mărire & Spațiere Ergonomică Butoane Înainte / Înapoi și Play/Pause pe Toate Playerele (`aether-radio-v72`)
- **Autor:** Antigravity
- **Ce:**
  1. **Player Video VOD ([VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx))**: Mărite butoanele `Play/Pause`, `-15s`, `+15s` și `Episoade` de la `32px` (`h-8`) la `40–44px` (`h-10 sm:h-11`, iconițe `w-4 h-4`) pe mobil/iPad și mărit spațiul dintre ele de la `gap-1` (`4px`) la `gap-2.5 sm:gap-3` (`10–12px`) cu `touch-manipulation`.
  2. **Player Muzică Fullscreen / Studio ([spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx))**: Mărite `Înapoi`/`Înainte` la `48×48px` (`w-12 h-12`, iconițe `w-6 h-6`), `Play/Pause` la `56×56px` (`w-14 h-14`) și spațierea la `gap-4 sm:gap-5` (`16–20px`).
  3. **Bara Flotantă Muzică Mobil & Sub-Header Player ([SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**: Mărite `SkipBack`/`SkipForward` la `40–44px` (`36px` în sub-header) și `Play/Pause` la `44×44px` cu spațiere clară (`gap-1.5 sm:gap-2.5` + `mx-0.5 sm:mx-1` / `gap-2`), eliminând apăsările accidentale.
  4. Incrementat SW cache la `aether-radio-v72` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **De ce:** Pe touch screen (iPhone/iPad), butoanele anterioare de `32px` aflate la doar `2–6px` de `Play/Pause` erau prea mici și ușor de apăsat greșit.
- **Fișiere:** `src/components/tv/VodNativeHlsPlayer.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 10:31 — Eliminare Blur Parțial Sus pe Header în Modul Vertical iOS/iPadOS 26–27 (`aether-radio-v71`)
- **Autor:** Antigravity
- **Ce:**
  1. Detectat orice dispozitiv iOS/iPadOS (`html.ios-device`, incluzând `iPad` și `MacIntel` touch) în [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), readăugat `<meta name="apple-mobile-web-app-status-bar-style" content="black" />` și unificat culoarea `<body>` la `#080b12` identic cu `<html>`, `theme-color` și `<header>`.
  2. Adăugat `--ios-portrait-header-pad` (`18px` pe iOS/iPadOS Safari Portrait, `14px` în PWA Portrait, `0px` în Landscape/Desktop/TV) în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css) și aplicat în `paddingTop` pe `<header>` (cu `backdropFilter: 'none'`) din [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), coborând logo-ul și iconițele complet sub zona de blur progresiv Liquid Glass de sus din Safari/iPadOS 27.
  3. Incrementat SW cache la `aether-radio-v71` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **De ce:** În modul vertical (portrait) pe iPadOS/iOS 26–27 Safari/Chrome/PWA, lipsa `apple-mobile-web-app-status-bar-style="black"`, nepotrivirea `body=#000000` vs `header=#080b12` și lipsa tamponului sus pe `iPad`/Safari făceau ca blur-ul nativ de sistem din marginea superioară să acopere parțial partea de sus a barei de header.
- **Fișiere:** `index.html`, `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 01:06 — Fix Definitiv Muzică Full-Track pe LIVE (`filmio.my`) pe iPhone, iPad, Android, PC & TV — Zero Preview 30s (`aether-radio-v70`)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminare Blocaj iPhone/iPad & Fallback 30s ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [musicStreamEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/musicStreamEngine.ts))**: Eliminat blocajul `if (!isMobileLockScreenDevice())` din toate cele 6 locuri din `SmartTvLampaViewCore.tsx` și din `prewarmYoutubeMusicEngine()` care interzicea motorului full-track `YT.Player` să pornească pe iPhone, iPad și Android; pe Cloud (`!canUseResidentialDirectAudio()`, unde AWS Lambda Netlify primește `404` de la YouTube InnerTube) pornește acum **imediat sincron** motorul full-track `YT.Player` (`3–5 min` piesă completă) direct în gestul de click/tap al utilizatorului pe toate dispozitivele, păstrând fluxul rezidențial direct `audio/mp4` pe LAN/Tunnel/Bridge.
  2. **Eliminare Completă Fallback 30s `previewUrl`**: Șterse definitiv ambele asignări `el.src = track.previewUrl` (`30 secunde` Deezer/iTunes) din `onAllCandidatesFailed` și `onError`; persistat cache-ul de candidați `videoId` în `localStorage` (`aether_yt_music_candidates_v2`, 7 zile) cu fast-path sincron `0ms` + unlock sincron al gestului Safari iOS și `allow="autoplay; encrypted-media"`.
  3. **Blocare Permanentă în Audit Gatekeeper ([run_prepush_audit.py](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py), Vector 3)**: Auditul blochează (`🔴 BLOCAT`) orice fallback `el.src = ...previewUrl` sau blocaj `isMobileLockScreenDevice()` pe `YT.Player`. Incrementat SW cache la `aether-radio-v70` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js)).
- **De ce:** Pe LIVE (`https://filmio.my`), `/api/youtube/audio` returna `HTTP 404` din cauza blocării IP-urilor AWS Lambda de către YouTube; în loc să treacă imediat pe motorul full-track `YT.Player` (care rulează din IP-ul utilizatorului), `SmartTvLampaViewCore.tsx` făcea 3 retry-uri 404, bloca `YT.Player` pe iPhone/iPad prin `!isMobileLockScreenDevice()` și cădea direct în `previewUrl` de 30 secunde.
- **Fișiere:** `src/services/musicStreamEngine.ts`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-21 00:57 — Eliminare Definitivă 100% Playere Străine `<iframe>` (`vidsrc.pm` / `vidmoly embed` / `vidspark` / `multiembed`) + Fix Crash HTTP 500 `vod-stream.mjs` (`aether-radio-v69`)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminare Totală `<iframe>` VOD Externe ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts), [MediatecaView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/MediatecaView.tsx), [vodStreamClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodStreamClient.ts))**: Șterse complet ambele blocuri `<iframe key="vod_embed_primary_..." />` și `<iframe key="vod_embed_secondary_..." />` (care pe LIVE cădeau în `https://vidsrc.pm/embed/...` sau `vidmoly.net/embed-...`), eliminate toate serverele terțe (`vidsrc.pm`, `vidspark.to`, `player.vidzee.wtf`, `multiembed.mov`, `frembed.live`, `api.namy.ws/embed`) și restricționat `activeServer` exclusiv la `'filelist_torrent' | 'kinogram_hls'`. Dacă pe Cloud/LIVE stream-ul nativ direct nu e disponibil și LAN Bridge FileList nu e conectat, se afișează exclusiv ecranul intern nativ Filmio cu butoanele **Conectează FileList Local** / **Reîncearcă Redarea Nativă** (zero site-uri/playere externe).
  2. **Fix Crash HTTP 500 pe LIVE `filmio.my` ([netlify/functions/vod-stream.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-stream.mjs))**: Corectat `ReferenceError: curatedOrFallbackSeasons is not defined` la linia `3070` (înlocuit cu `fallbackSeasonsCatalog`, bug introdus în `04f750d` care făcea `/api/vod-stream` să crape cu `500` pe producție) și eliminat returnarea `embedUrl` (`vidmoly.net/embed-...` / `rumble.com/embed/...`) la linia `2747`.
  3. **Blocare Permanentă în Audit Gatekeeper ([run_prepush_audit.py](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py))**: Extins Vector 4 să blocheze (`🔴 BLOCAT`) orice apariție a unui domeniu terț de embed (`vidsrc.pm`, `vidspark.to`, `player.vidzee.wtf`, `multiembed.mov`, `frembed.live`, `vidmoly.net/embed`, `rumble.com/embed`), orice `<iframe>` non-YouTube din `SmartTvLampaViewCore.tsx` / `MediatecaView.tsx`, precum și orice excepție runtime sau `embedUrl` returnat de `vod-stream.mjs`.
  4. Incrementat SW cache la `aether-radio-v69` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **De ce:** În commit-ul `04f750d`, la blocarea iframe-urilor pentru conținut rusesc, condiția inversată `(!isCurrentVodForeign || ...)` a lăsat deschis fallback-ul `vidsrc.pm` pentru filmele/serialele străine, iar crash-ul `curatedOrFallbackSeasons is not defined` din `vod-stream.mjs` împingea instant redarea de pe LIVE (`filmio.my`) într-un player străin extern, încălcând regula strictă „doar playerul nativ Filmio și sursele proprii”.
- **Fișiere:** `netlify/functions/vod-stream.mjs`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/views/MediatecaView.tsx`, `src/services/vodStreamClient.ts`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-20 18:22 — Audit & Remediere Sistemică Mod Orizontal / Landscape (iPad Landscape + Telefon Landscape) (`aether-radio-v68`)
- **Autor:** Antigravity
- **Ce:**
  1. **Card Detalii Film/Serial în Mod Orizontal ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**: Adăugat `data-vod-detail-hero="true"` pe containerul `[data-top-hero-card="true"]` (eliminând capcana CSS `contain: layout paint; overflow: clip` care tăia modalurile și conținutul interior), mutat layout-ul pe 3 coloane de la `lg:` (`1024px`, unde zdrobea cardul `Detalii & Sinopsis` la ~100px pe iPad Landscape `1133×744`) la `xl:` (`1280px`), trecut posterul + cardul de acțiuni pe înălțime flexibilă (`h-auto`) cu `flex-wrap xl:flex-nowrap` pe rândul de butoane și `Detalii & Sinopsis` pe lățime completă dedesubt sub `1280px`.
  2. **Toate Modalurile & Sertarele în Mod Orizontal fără Tăieri/Suprapuneri ([OnlineSubtitleFinderModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/OnlineSubtitleFinderModal.tsx), [IedemMediatekaSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/IedemMediatekaSection.tsx), [spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx), [SmartTvDrawersAndModals.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvDrawersAndModals.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**: Portate în `createPortal(..., document.body)` cu safe-area și `dvh` real: `OnlineSubtitleFinderModal` (`z-[280]`, deasupra modalului Download `z-[260]`, `shrink-0` header/search/footer + `min-h-0`), modalul `IedemMediatekaSection` (`z-[240]`, `max-h-[min(92dvh,820px)]`) și `PremiumFullscreenPlayerModal` (`z-[230]`, `100dvh`, tab-uri compacte `min-h-[160px]`); adăugat `shrink-0` + `min-h-0` în sertarele Filtru/Catalog/Setări, `h-[100dvh]` în modalul Trailer, auto-închidere `isInfoSheetOpen` & `isEpisodesDrawerOpen` la schimbarea titlului/secțiunii + safe-area pe `isInfoSheetOpen`.
  3. **Bara `BottomNav`, Header, Live TV & Muzică în Landscape ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx), [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css))**: Ridicat `BottomNav` deasupra barei Home Indicator iPadOS/iOS (`bottom: max(8px, calc(var(--safe-bottom)*0.65 + 4px))`), ascuns gradientul negru de jos când chrome-ul se ascunde la scroll, mărit spațiul de scroll jos (`pb-24` + `scroll-padding-bottom: 6.5rem`), ascuns butoanele nefuncționale/redundante din header pe `isMobilePhone` (Fullscreen, 3-puncte; ceasul doar `lg+`), compactat sub-headerul player la `h-10` în landscape, păstrat filtrele Muzică vizibile pe iPad Landscape (`height > 540px`), și ajustat `[data-tv-inline-shell="true"]` (`min-height: 260px`, `calc(100dvh - 7.5rem - var(--safe-bottom))`) ca Live TV să nu mai fie acoperit de `BottomNav`.
  4. Incrementat SW cache la `aether-radio-v68` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **De ce:** Pe iPad Landscape (`1133×744`, unde `isMobilePhone === true` simultan cu `width >= 1024px`) și pe Telefon Landscape (`393–440px` înălțime), clasele rigide `lg:` / `sm:h-[312px]` / `contain: layout paint` / `max-h-[88vh]` / `min-h-[420px]` și modalurile neportate generau tăieri, suprapuneri cu `BottomNav` și deschiderea subtitrărilor în spatele modalului de descărcare.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/OnlineSubtitleFinderModal.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/components/tv/IedemMediatekaSection.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/components/tv/TvPlayerModal.tsx`, `src/index.css`, `index.html`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

---

### 2026-11-20 15:22 — Fix Critic Buclă Infinită Radio (`TvErrorBoundary` mutat la nivel de modul în `App.tsx`) + Stabilitate Radio Live pe Producție & Zero Suprapunere Muzică Landscape (`aether-radio-v67`)
- **Autor:** Antigravity
- **Ce:**
  1. **Eliminare Buclă Infinită de Unmount/Remount la Pornirea Radio ([App.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/App.tsx))**: Mutat `class TvErrorBoundary` în afara funcției `App` (la nivel de modul) și izolat subscripțiile Zustand (`currentStation`, `playerStatus`, `activeTab`) doar pentru modul clasic (`!isSmartTvMode`) + `handleExitTvMode` memoizat cu `useCallback`. Anterior, `TvErrorBoundary` era redeclarat în interiorul `App` la fiecare render, așa că la pornirea unui post Radio (`currentStation`/`playerStatus` -> `loading` -> `playing`) React demonta și remonta întregul `<SmartTvLampaView />` într-o buclă infinită (ieșind mereu din pagina Radio înapoi pe Home).
  2. **Radio Live pe Producție (`filmio.my`)**: Actualizat [useAudioPlayer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useAudioPlayer.ts) ca pe cloud (`!isDirectLocalHost()`) fluxurile `https://` să se redea **direct** pe `attempt === 0` (fără Netlify `/api/tv-proxy?skipAd=1` care corupea query-ul la `302`, stoca răspunsuri pe Edge CDN și intra în limita Lambda; păstrând ad-skipper-ul `skipAd=1` pe serverul local Node/LAN), iar stațiile `http://` să încerce mai întâi upgrade HTTPS și apoi proxy `no-store` cache-busted. Stabilizat `useEffect` pe `stationPlaybackKey` (`stationuuid::url`), preferat HLS nativ pe Apple Safari + `lowLatencyMode: false` în `hls.js` pentru radio HLS v3 (Radio ZU), corectat `MediaSession` (`onPlay` nu mai reîncarcă fluxul deja activ și buffering-ul scurt nu mai raportează `'paused'`), și adăugat recovery limitat (`MAX_SESSION_RECOVERIES = 3` după `>= 20s` de redare stabilă).
  3. **Proxy Netlify fără Cache pe Fluxuri Audio Live**: Actualizat [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs) să închidă `upstreamRes.body.cancel()` înainte de `302` și să trimită `Cache-Control: no-cache, no-store, must-revalidate` + `CDN-Cache-Control: no-store` pentru fluxuri `audio/*` live, eliminând bucla de reluare a aceluiași clip stocat de Netlify Edge.
  4. **Muzică Modul Orizontal (Landscape Mobil)**: Expus `data-mobile-phone` și `data-mobile-landscape` pe `[data-lampa-root="true"]` și compactat `BottomNav` la `h-[46px]` în landscape în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), adăugat `data-music-body="true"` în [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx), și legat regulile mobile/landscape din [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css) direct de `data-mobile-phone="true"` / `data-mobile-landscape="true"` (plus `@media`) astfel încât `[data-bottom-player-bar="true"]` (`z-44`, `bottom: 60px` landscape / `68px` portrait) să nu mai poată fi acoperit niciodată de bara `Navigare Mobilă` (`z-40`, `bottom: 6px..52px`), cu `padding-bottom: 9rem` pe lista de piese și bară superioară compactată.
  5. **Eliminare Deadlock `inFlightCatalog` / `safeFetch` în [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) (Asia Express & Torenți Locali pe LG TV)**: Adăugat timeout hard pe citirea completă a body-ului în `safeFetch`, `httpsFallbackFetch` (inclusiv `res.on('error'/'aborted'/'close')` cu guard `settled`) și `fetchTorrentioStreams`, plus gardă `12s` pe `inFlightCatalog` cu evacuare automată a intrărilor expirate sau la `fresh: true` și omiterea `fetchTorrentioStreams` pe titlurile românești (`isRomanianQuery`) pentru pornire instantanee la Asia Express / show-uri RO pe LG TV prin local.
  6. **Fix Sidebar Blurat/Acoperit de Backdrop în Landscape & Logo Filmio Clickabil în Header ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**: Păstrat `<aside>` strict la `z-[48]` pe mobil/landscape/Car Mode (în loc de `md:z-40` care îl cobora sub backdrop-ul `z-[46] bg-black/70 backdrop-blur-xs` la lățimi `>= 768px`), eliminat `backdrop-blur-xs` de pe backdrop, urcat `BottomNav` la `z-[47]` cât sidebar-ul e deschis (`h-[40px]` pe butoane în landscape), și transformat logo-ul `<SmartCinemaLogo>` din header bar într-un buton interactiv `Acasă` (`data-header-logo-btn="true"`).
  7. **Eliminare Widget Fantomă „Filmio” pe Lock Screen iOS/iPadOS când nu redă nimic ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [mediaSessionManager.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/mediaSessionManager.ts))**: Restricționat `navigator.mediaSession.setActionHandler('play', ...)` de pe Home exclusiv la Smart TV (`smart-tv-mode`, cu cleanup la unmount), evitat `claimMediaSession('music')` pentru piese hidratate din cache dar nepornite (`activeMusicBackendRef.current === 'none'`), trecut `<audio ref={musicAudioRef}>` pe `preload="none"` și curățat explicit toți cei 8 handleri MediaSession (`null`) în `releaseMediaSession()`.
  8. **Fix Blocaj Descărcare Offline Filme (`3% • 130 MB` pe iPad/iPhone) & Modal Descărcare ([offlineMediaService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/offlineMediaService.ts), [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts), [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx))**: Adăugat timeout hard per-segment (`18s–26s`, 5 reîncercări, `CONCURRENCY = 4`) + timeout idle `15s` în citirea chunk-urilor `/api/tv-proxy` din `vite.config.ts`, conexiune singleton `openOfflineDb()` + tratare `tx.onabort` și timeout `15s` în `putBlobChunk()`, parametru `&allQualities=1` în `/api/tv-proxy` ca varianta `480p` cerută de utilizator să nu mai fie ștearsă în favoarea `1080p` (`4.4 GB`), auto-remux MP4 limitat la `<= 450 MB` (zero OOM pe iPadOS), și afișare titlu real + viteză MB/s + segmente în cardul de descărcare (în loc de `vod_tt31349844`). Mutat modalul de copiere/descărcare în `createPortal(..., document.body)` (nu mai este tăiat sus/jos de containerul posterului), afișat badge-uri **`✓ Văzut`** / progres `%` pe episoadele vizionate + buton rapid **`Nevăzute (N)`**, și închidere automată `isDownloadModalOpen = false` la Înapoi / Escape / schimbarea filmului sau secțiunii.
  9. Incrementat SW cache la `aether-radio-v67` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **Fișiere:** `src/App.tsx`, `src/utils/mediaSessionManager.ts`, `src/services/offlineMediaService.ts`, `src/server/filelistServer.ts`, `src/hooks/useAudioPlayer.ts`, `vite.config.ts`, `netlify/functions/tv-proxy.mjs`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/index.css`, `index.html`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-20 12:39 — Legare Strictă MiniPlayer PiP & Bara de Jos Muzică la Folderul Activ (`Melodii îndrăgite` / Offline / Album) (`aether-radio-v66`)
- **Autor:** Antigravity
- **Ce:**
  1. Persistat `musicQueue` per profil în `localStorage` (`filmio_music_queue_${profileId}`, cu fallback pe `likedTracks` ale profilului în loc de `INITIAL_SPOTIFY_TRACKS`) și protejat `handleNextMusicTrack`, `handlePrevMusicTrack`, `handleToggleMusicPlayPause` și `applySyncedMusicState` în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) astfel încât navigarea între piese să rămână în coada reală a folderului.
  2. Legat `heroTrack`, `effectiveQueue`, butoanele `Play/Pause` din bara de jos (mobil și PC) și butonul **MiniPlayer Picture-in-Picture** din [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx) la `activeContextTracks` (folderul curent deschis: `Melodii îndrăgite`, `Descărcate Offline`, playlist, artist, album, radio sau rezultate căutare).
  3. Actualizat [MusicPipPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/player/MusicPipPlayer.tsx) să accepte `toggleMusicPip(overrideTrack)` sincron în gestul de click (fără `setTimeout`) și să afișeze contorul `Filmio Muzică · idx/total` în antet; incrementat SW cache la `aether-radio-v66` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **De ce:** `musicQueue` pornea mereu cu `INITIAL_SPOTIFY_TRACKS` și butonul PiP folosea vechiul `tracksList` în loc de lista folderului curent deschis (`Melodii îndrăgite`), astfel că la scoaterea MiniPlayer-ului sau la `Next`/`Prev` reda piese aleatorii din lista implicită.
- **Fișiere:** `src/components/player/MusicPipPlayer.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `index.html`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-20 10:03 — MiniPlayer Flotant Picture-in-Picture pentru Muzică PC & Buton `✕` Închidere Player (`aether-radio-v65`)
- **Autor:** Antigravity
- **Ce:**
  1. Creat [MusicPipPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/player/MusicPipPlayer.tsx) (`window.documentPictureInPicture` `390×228` cu copertă, titlu/artist, timeline scrubber interactiv, Like, Shuffle/Prev/Play-Pause/Next/Repeat, volum + fallback Canvas/Video PiP pentru Safari/Firefox, zero `setInterval`) și montat în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) alături de `<RadioPipPlayer />`.
  2. Adăugat pe PC butonul **MiniPlayer Picture-in-Picture (`PictureInPicture2`)** și butonul **Închide/Oprește Muzica (`✕`)** în bara de jos din secțiunea Muzică ([SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx)) cu stare `dismissedWhenIdle` pentru ascunderea imediată a barei, plus butoane PiP în mini-playerul din header PC ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)) și în modalul Studio Fullscreen ([spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx)), precum și `✕` compact pe mobil.
  3. Incrementat cache SW la `aether-radio-v65` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **De ce:** Pe PC lipseau complet atât butonul Picture-in-Picture pentru a scoate MiniPlayer-ul flotant de Muzică peste desktop (ca la Radio), cât și butonul `✕` din bara de jos pentru a opri/ascunde playerul direct din secțiunea Muzică.
- **Fișiere:** `src/components/player/MusicPipPlayer.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `index.html`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-20 09:40 — Redesign Mini-Player Muzică Mobil (Ancorat 6px Deasupra `BottomNav`, Fundal Opac, Single-Row + Progres Hairline) (`aether-radio-v64`)
- **Autor:** Antigravity
- **Ce:**
  1. Setat `--ios-pwa-fixed-offset: 0px` în [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html) și ancorat `[data-bottom-player-bar="true"]` în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css) direct la `bottom: 66px` (`60px` în landscape, `8px` când `BottomNav` este ascuns), cu fundal solid opac `#1a1d26`, border curat pe toate 4 laturile (`md:!border-x-0 md:!border-b-0`) și umbră de profunzime, eliminând spațiul gol de `62px` și transparența prin care se vedeau piesele din listă.
  2. Transformarea deck-ului mobil în [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx) într-o bară compactă pe un singur rând (`40×40` copertă, titlu cu equalizer + artist/timp inline `elapsed / duration`, butoane compacte `Heart / Prev / Play-Pause / Next` și bară de progres interactivă `2.5px` jos pe margine), plus extinderea gradientului de jos (`h-28`) pe tab-ul Muzică în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx).
  3. Prevenită ruperea pe 2 rânduri a butoanelor `Descarcă Offline` și `Redă Tot` din playlist pe mobil (`whitespace-nowrap shrink-0` în [spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx) și [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx)), plus incrementat SW cache la `aether-radio-v64` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **De ce:** În captura `09:34` (`media_1795160084578_ec14379b.png`), `--ios-pwa-fixed-offset` (`+62px`) ridica playerul de muzică în mijlocul listei lăsând un gol între el și `BottomNav`, `.tahoe-glass` transparent fără blur lăsa textul listei să se suprapună urât dedesubt, al doilea rând cu timeline făcea bara prea înaltă, iar butoanele `Descarcă Offline` și `Redă Tot` se rupeau pe două rânduri.
- **Fișiere:** `index.html`, `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-19 20:50 — Eliminare Gol 70px Sus în iOS PWA & Ascundere Bannere Doar pe Mobil pe Toate Paginile (`aether-radio-v63`)
- **Autor:** Antigravity
- **Ce:**
  1. Corectat pragul `isTopFullBleed` în [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html) (`(screenPortraitH - innerH) <= 20` în loc de `<= 68`) și fallback-ul CSS `--ios-pwa-top-floor` din [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css) (`0px` în loc de `48px`), astfel încât WebView-ul iOS poziționat deja nativ la `62px` sub status bar/Dynamic Island (`envTop = 0`) să nu mai primească un al doilea padding top de `70px`.
  2. Ascuns toate bannerele mari/promoționale **exclusiv pe mobil** (atât `< 768px` cât și landscape mobil `(max-height: 540px) and (pointer: coarse)` prin `[data-mobile-hide-banner="true"]` în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css), păstrând 100% neschimbat Desktop și Smart TV): `HomeHeroBillboard` ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [HomeHeroBillboard.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/HomeHeroBillboard.tsx)), bannerele/hub-urile platformelor ([StreamingPlatformView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/StreamingPlatformView.tsx)), billboard-ul & antetul promo `Kinozal` / `Emisiuni RU` ([IedemMediatekaSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/IedemMediatekaSection.tsx)), bannerul `YouTube Premium` & titlul/tastatura TV `4K UHD` ([SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx)) și antetul promo din Calendar ([SmartTvSeriesCalendarSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvSeriesCalendarSection.tsx)).
  3. Incrementat cache SW la `aether-radio-v63` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), `run_prepush_audit.py`).
- **De ce:** În captura reală iPhone `20:04` și telemetria `iw=440,ih=894,sw=440,sh=956,nsa=70px|0px`, `--ios-pwa-top-floor` dubla decalajul OS de sub Dynamic Island, iar bannerele hero/promo ocupau inutil jumătate din ecranul telefonului.
- **Fișiere:** `index.html`, `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/HomeHeroBillboard.tsx`, `src/components/tv/StreamingPlatformView.tsx`, `src/components/tv/IedemMediatekaSection.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/components/tv/SmartTvSeriesCalendarSection.tsx`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-19 18:48 — Recunoaștere Tunel HTTPS Local (`.lhr.life`, `.trycloudflare.com`, `.serveousercontent.com`) în `isDirectLocalHost`
- **Autor:** Antigravity
- **Ce:**
  1. Adăugat domeniile de tunel HTTPS local (`.lhr.life`, `.trycloudflare.com`, `.serveousercontent.com`) în `isDirectLocalHost()` ([deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts)), `isLocalDev` ([main.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/main.tsx)), `servedByLocalNode` ([smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts)) și `isLocalDevLog` / `ios_geom` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html)).
  2. Adăugat `.trycloudflare.com` în `isLanTvClient` și compresie gzip (`zlib.gzipSync`) pentru răspunsurile `[LAN-TV]` (`dist/index.html` și `.js`/`.css`/`.svg`/`.json`) în [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts), reducând bundle-ul JS de la ~3.7 MB la ~850 KB.
- **De ce:** Pe rețeaua Wi-Fi actuală (`192.168.10.x`), routerul are izolare între clienți (AP Client Isolation), blocând accesul direct al telefonului la `http://192.168.10.157:8769`. Astfel, accesul prin tunel HTTPS către serverul local de pe Mac tratează originea ca server local direct (pentru Muzică, Live TV, VOD și fără cache SW stale) și se încarcă rapid pe mobil.
- **Fișiere:** `src/services/deviceContinuityService.ts`, `src/main.tsx`, `src/views/smartTvLampaHelpers.ts`, `index.html`, `vite.config.ts`, `.agents/CHANGELOG.md`

### 2026-11-19 16:50 — Readucere `BottomNav` în Viewport-ul Real `894px` & Prag Top `70px` Sub Blur Dynamic Island (`aether-radio-v62`)
- **Autor:** Antigravity
- **Ce:**
  1. Legat `appH` din `syncIosPwaGeometry()` ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html)) strict la `window.innerHeight` (`894px` pe scurtătura existentă a iPhone 16 Pro Max `440×956`), calculând signed `--ios-pwa-fixed-offset = vhH - effectiveAppH` (`+62px` pentru `[data-bottom-player-bar="true"]`), plus mărit `--ios-pwa-top-floor` la `70px` (`66px` pe `>= 852`, `56px` pe `>= 812`) pentru ca bara header `Filmio` să iasă complet de sub blur-ul nativ iOS 26.
  2. Scos tagurile legacy depreciate `apple-mobile-web-app-capable` și `apple-mobile-web-app-status-bar-style` din [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), lăsând `manifest.webmanifest` (`display: standalone`) să preia full-screen-ul la re-adăugarea pe Home Screen.
  3. Actualizat `html.ios-pwa-standalone` în [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css) la `var(--ios-pwa-app-height, 100dvh)` și `[data-bottom-player-bar="true"]` cu `+ var(--ios-pwa-fixed-offset, 0px)`, adăugat gradient fin jos (`h-16 bg-gradient-to-t from-black via-[#080b12]/90 to-transparent`) și `bottom: 6px` pe `BottomNav` în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), plus bump SW `aether-radio-v62`.
- **De ce:** Telemetria reală de pe iPhone (`iw=440, ih=894, sh=956`) și capturile de la `16:44` au dovedit că scurtătura iOS tăia nativ WebView-ul la `894px` (astfel încât forțarea `956px` în `v60` împingea `BottomNav` afară la `894..948px`), iar `54px` top-floor lăsa header-ul `Filmio` în zona de blur iOS `0..70px`.
- **Fișiere:** `index.html`, `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-19 16:40 — Fix Bară OSD TV Online Fullscreen Jos pe Ecran Complet (`aether-radio-v61`)
- **Autor:** Antigravity
- **Ce:**
  1. Deblocat modul Full Screen TV pe toate lățimile de ecran în [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx): eliminat restricția `!isMobilePhone` din `effectiveTvFullMode` și pragul `< 640px` din `enterTvFullMode()`, legat înălțimea full mode la `var(--ios-pwa-app-height, 100dvh)` cu `flex flex-col`, ieșire automată din browser fullscreen în `exitTvFullMode()`, și activat `enterTvFullMode()` pe iPhone atât din butonul `[Maximize]` cât și la tap pe canalul activ.
  2. Fixat containerul video `LEFT COLUMN` (`w-full h-full flex-1 min-h-0 overflow-hidden bg-black`) și `videoContainerRef` (`h-full flex-1 min-h-0`) să umple `100%` din înălțimea ecranului pe `< 1024px` (înainte se oprea la `aspect-video` 16:9 la jumătatea ecranului, lăsând bara OSD Smart IPTV ancorată în centrul ecranului).
  3. Ancorat `[data-tv-fullscreen-osd-bar="true"]` ferm jos (`top: 'auto'`, `bottom-3 sm:bottom-5 inset-x-3 sm:inset-x-6` + `--safe-bottom`) cu layout responsiv dedicat mobil pe 2 rânduri (număr + stea + canal + rezoluție + ceas / program curent + timp rămas), compactat pilulele top-right (`← Înapoi`, Format, AirPlay), adaptat `#aether-tv-osd-overlay` (`94vw` × `82%` pe mobil) și tap-to-wake OSD pe mobil când OSD-ul e ascuns.
  4. Actualizat `<main>` în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) să folosească `isAnyFullModePlayer` (`isPlayingVod || isTvFullMode`) pentru zero padding/overflow în TV Full Mode, și incrementat cache SW la `aether-radio-v61` (`index.html`, `public/sw.js`, `run_prepush_audit.py`).
- **De ce:** Când utilizatorul intra în fullscreen pe canalul TV Live pe telefon/viewport `< 1024px`, `LEFT COLUMN` rămânea blocat la înălțimea `16:9` (fără `flex-1 h-full` decât la `lg:`), astfel că bannerul OSD `absolute bottom-5` apărea la mijlocul ecranului, iar `!isMobilePhone` împiedica intrarea corectă în Full Mode pe iPhone.
- **Fișiere:** `src/components/tv/TvPlayerModal.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `index.html`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-19 16:27 — Fix Definitiv Blur Top iOS 26 (`WKScrollPocket`) & Spațiu Negru 34px Jos PWA (`aether-radio-v60`)
- **Autor:** Antigravity
- **Ce:**
  1. Transformarea `<header>` mobil din `fixed top-0 ... will-change-transform` în `relative z-30 md:z-20 w-full shrink-0` în flux normal, eliminând suprapunerea `<main>` (`overflow-y: auto`) sub zona `y = 0..100px` astfel încât WebKit/iOS 26 să nu mai activeze blur-ul de sistem (`WKScrollPocket`) peste logo și iconițele din header; mutat fundalul filmului din `fixed` în `absolute`, ajustat `top-2` pe `<aside>` și înlăturat `pt-[calc(3..6rem+var(--safe-top))]` de pe `<main>` / `[data-music-root]` / `[data-music-top-bar]`.
  2. Fix complet pentru banda neagră goală de `34px` din partea de jos în modul PWA standalone pe iPhone ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)): fundal unificat `#080b12` în `<html>`/CSS, calcul extins `diffPortrait <= 72` + `--ios-pwa-fixed-gap`, îndepărtarea `max-height` blocante cu fallback `calc(100vh + env(safe-area-inset-bottom, 0px))`, flux compozit 1px la `load`, diagnostic dev `:8769` `ios_geom` și ancorarea `BottomNav` cu `absolute bottom: 8px` direct pe containerul complet `[data-lampa-root="true"]` (compensând și `[data-bottom-player-bar="true"]`).
  3. Actualizat `apple-mobile-web-app-status-bar-style="black-translucent"`, `scroll-padding-bottom: 5rem` pe `<main>` mobil și versiunea Service Worker `aether-radio-v60` în `index.html`, `public/sw.js` și `run_prepush_audit.py`.
- **De ce:** Rezolvarea cauzelor reale din iOS 26 PWA standalone observate în captură: containerul de scroll sub un header `fixed` declanșa `WKScrollPocket` blur sus, iar clamparea la `100vh` (`818px`) + `position: fixed` pe `BottomNav` lăsa `34px` goi jos sub capsulă.
- **Fișiere:** `index.html`, `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-19 16:05 — Banner Top IMDb Compact pe Un Singur Rând cu Droplist An & Gen (`aether-radio-v59`)
- **Autor:** Antigravity
- **Ce:**
  1. Înlocuit vechiul panou Top IMDb pe 4 blocuri verticale (~280px) cu componenta `TopImdbSmartBanner` pe **un singur rând compact** (`[data-imdb-smart-banner="true"]`, `flex-nowrap`) în [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx): badge `IMDb` + titlu responsiv pe un rând la stânga, comutator segmentat `Toate / Filme / Seriale`, droplist interactiv `An` (9 opțiuni) și droplist interactiv `Gen` (10 opțiuni), plus buton rapid de resetare `✕` când există filtre active.
  2. Integrat închiderea cu `Escape`/click-afară și navigarea completă cu telecomanda Smart TV (D-Pad în interiorul popover-ului `[data-imdb-dropdown-popover="true"]` și `Back` pentru închidere cu restaurarea focusului pe declanșator) în [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx).
  3. Actualizat versiunea de cache Service Worker la `aether-radio-v59` în `index.html`, `public/sw.js` și `run_prepush_audit.py`.
- **De ce:** Eliminarea spațiului ocupat inutil de filtrele multi-rând din secțiunea Top IMDb, conform cerinței utilizatorului ca bannerul să nu ocupe mai mult de un rând iar anii și genurile să fie organizate în droplist.
- **Fișiere:** `src/components/tv/SmartTvCatalogSections.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `index.html`, `public/sw.js`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-19 15:55 — Fix Layout Mobil PWA, Player Sub-Header, Sticky Muzică & Streaming Audio Sub-Secundă (`aether-radio-v58`)
- **Autor:** Antigravity
- **Ce:**
  1. Eliminat suprapunerea playerului minuscul peste logo-ul `Filmio` pe mobil și adăugat bară dedicată sub header (`[data-mobile-subheader-player="true"]`, `h-12`) cu copertă, titlu, artist/timp, Prev/Play/Next/Close și bară de progres când ești pe Acasă/TV/Filme/Seriale, cu compensare automată a padding-ului pentru `<main>` și `<aside>`.
  2. Eliminat complet dublul-offset de `102px` din secțiunea Muzică pe mobil/PWA (`pt-0 pb-0 m-0` pe `<main>`, mutat offset-ul pe `[data-music-root="true"]` cu `padding-top`, fundal solid `#080b12` fără `backdrop-filter` pe `[data-music-top-bar="true"]` și scos `overflow-x: clip`) astfel încât bara de căutare și chipurile să nu mai plutească peste foldere și piesele #1–#4.
  3. Header solid `#080b12` pe mobil fără blur progresiv și `<meta name="apple-mobile-web-app-status-bar-style" content="black" />` în `index.html`; coborât capsula `BottomNav` mai aproape de marginea de jos (`max(2px, env(safe-area-inset-bottom) * 0.12)`).
  4. Adăugat gard `isSelectingProfileRef` în `handleSelectProfile` pentru a preveni recursivitatea sincronă `RangeError: Maximum call stack size exceeded` la schimbarea profilului.
  5. Optimizat latența rece `/api/youtube/audio`: deduplicare requesturi simultane (`inFlightSearchMap`, `inFlightResolveMap`), skip SponsorBlock la rezolvarea audio (`skipSponsorBlock: true`), `visitorData` pe `VISIONOS` pre-încălzit în `/music-catalog`, primul chunk `128 KB` trimis în flux imediat via `cRes.body.getReader()` fără buffering `arrayBuffer()` (`256 KB` fereastră inițială în `netlify/functions/youtube.mjs`), plus aliniere cache SW `aether-radio-v58`.
- **De ce:** Rezolvarea bug-urilor raportate pe iPhone (`http://192.168.2.57:8769`) privind bara de muzică plutitoare, blur-ul PWA, bara de jos prea ridicată, mini-playerul peste logo și întârzierea de 5–7s+ la pornirea pieselor noi.
- **Fișiere:** `src/views/SmartTvLampaViewCore.tsx`, `src/index.css`, `index.html`, `public/sw.js`, `src/server/youtubeServer.ts`, `netlify/functions/youtube.mjs`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`

### 2026-11-19 15:14 — Finalizare Muzică Mobil, Lock-Screen & Suport Complet Host Local LAN + Audit Cap-Coadă (`aether-radio-v57`)
- **Autor:** Antigravity
- **Ce s-a schimbat:**
  1. **Streaming Direct `audio/mp4` (`itag=140` 128kbps AAC) Sub-Secundă pe Cloud & Local ([youtube.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/youtube.mjs), [youtubeServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/youtubeServer.ts)):**
     - Adăugat `getYouTubeVisitorData()` (cache 25 min din `/embed/...`) + profil client `VISIONOS` prioritar înainte de `IOS`/`IOS_PRODUCER`, eliminând erorile `LOGIN_REQUIRED` / `404` din AWS Lambda și local.
     - Adăugat `rankMusicVideoMatches()` + rotire multi-candidat prin `?retry=0..3`, sondare `Content-Range` cu memorarea `streamInfo.contentLength`, `'Cache-Control': 'no-store'` pe erori `404`/`500` și fereastră adaptivă în `youtube.mjs` (`640 KB` pe `Range: bytes=0-...` pentru pornire instantă la primul tap, `2.5 MB` pe `reqStart > 0` și `3.6 MB` fără `Range`).
  2. **Player Nativ `<audio>`, Download Multi-Range & Continuitate Ecran Blocat ([musicStreamEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/musicStreamEngine.ts), [offlineMusicService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/offlineMusicService.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):**
     - Exportat `buildDirectFullAudioUrl(track, retryIdx)` și `isMobileLockScreenDevice()`, astfel încât la orice apăsare pe piesă (inclusiv pe `filmio.my` în Safari/PWA iOS) redarea pornește sincron pe elementul nativ `<audio>` în gestul utilizatorului — menținând muzica activă când display-ul iPhone este blocat (`prewarmYoutubeMusicEngine()` omis pe mobil).
     - Adăugat ref-uri sincrone (`musicQueueRef`, `isMusicShuffleRef`, `handleNextMusicTrackRef`, `handlePrevMusicTrackRef`, `handleSeekMusicRef`, `handleStopAndCloseMusicRef`) + `claimMediaSession('music', ...)` apelat sincron în `handlePlayMusicTrack` (plus gardă `!currentMusicTrack` pe Home Quick-Play), astfel încât trecerea automată `onEnded` -> piesa următoare actualizează instant Lock Screen / AirPods chiar cu telefonul blocat.
     - Actualizat `offlineMusicService.ts` să folosească `buildDirectFullAudioUrl(track, 0)` și asamblare multi-`Range` `206` pentru descărcarea completă a pieselor `> 3.6 MB` și pe Cloud.
  3. **Corecție Definitivă Layout Mobil & Landscape Muzică ([src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css), [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx), [spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):**
     - Eliminat `overflow-x: hidden` și `padding-top` duplicat de pe `[data-music-root="true"]`, mutat offset-ul de header pe `<main>`, aliniat comutarea mini-player/desktop la `md:` (`768px`) + stil dedicat landscape (`844×390`), ascuns mini-playerul mobil în `viewMode === 'song'` (`data-hide-mobile-bar`), ridicat meniul lateral mobil (`z-[48]`) peste mini-player (`z-44`) și `BottomNav` (`z-40`), și adăugat revenire rapidă la Acasă Muzică la reapăsarea tabului Muzică.
     - Optimizat bara de căutare mobilă (fără tăiere text), titlurile folderelor 2×4, cardurile Home (`Ascultate recent` / `Mixurile tale de top` cu Play vizibil pe touch și redare la tap pe titlu) și rândurile `PremiumTrackRow` (tap oriunde pe rând pentru redare instantă fără redirecționări accidentale spre artist).
  4. **Suport Complet LAN RFC1918 & Service Worker ([public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx), [vodStreamClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodStreamClient.ts), [musicProfileSyncService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/musicProfileSyncService.ts), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [run_prepush_audit.py](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py)):**
     - Bypass explicit în `sw.js` pentru cererile `Range` și toate IP-urile locale (`192.168.*`, `10.*`, `172.16-31.*`), uniformizat `isDirectLocalHost()` pe TV Live / VOD / Sync și actualizat `CACHE_NAME` la `'aether-radio-v57'`.
- **De ce:** Rezolvarea completă a tuturor problemelor de UI mobil, pornire/redare în fundal și suport testare LAN pe iPhone (`http://172.20.10.2:8769`), urmată de verificarea cap-coadă a întregii aplicații.
- **Fișiere modificate:** `netlify/functions/youtube.mjs`, `src/server/youtubeServer.ts`, `src/services/musicStreamEngine.ts`, `src/services/offlineMusicService.ts`, `src/services/vodStreamClient.ts`, `src/services/musicProfileSyncService.ts`, `src/components/tv/TvPlayerModal.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/index.css`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`.

### 2026-11-18 — Sistem Complet „Văzut ✓” (Filme, Sezoane, Episoade & Carduri) + Audit/Hardening Sincronizare Cloud↔LAN (`aether-radio-v56`)
- **Autor**: Antigravity
- **Ce s-a schimbat**:
  - Implementat sistem complet și persistent **„✓ Văzut”** pentru filme, seriale întregi, sezoane și episoade individuale:
    - Componentă nouă `VodPosterWatchedControl` (`src/components/common/VodPosterWatchedControl.tsx`) afișată pe posterele din Home Shelves 0–6, platforme de streaming, catalog, căutare, favorite și istoric (badge verde `✓ Văzut`, badge albastru `✓ X ep.` sau buton rapid `✓` la hover/tap).
    - Buton vizibil `[data-vod-watched-btn="true"]` („Marchează văzut / Văzut”) în bara principală a paginii de detalii Film/Serial, buton per-sezon „Marchează sezonul văzut / Sezon văzut” și badge interactiv `[data-ep-watched-toggle="true"]` pe fiecare card de episod (atât în Drawer cât și în grid-ul din detalii).
    - Tab-uri de filtrare (`Toate` | `În curs` | `Văzute ✓`) în `Istoric vizionare` (`src/components/tv/SmartTvCatalogSections.tsx`) și filtrare `continueWatchingList` pe Home astfel încât titlurile finalizate să iasă din `Continuă vizionarea`, dar să rămână accesibile în `Istoric vizionare`.
    - Flag explicit `isWatched` în `EpisodeProgress` și `VodWatchProgressEntry` (`src/views/smartTvLampaHelpers.ts`), reguli `vCleared` + `strictlyNewer` (> 1500ms) în `mergeTwoProgressEntries`, `vite.config.ts` și `netlify/functions/tv-sync.mjs` pentru ca anularea marcajului (`isWatched: false, currentTime: 0`) să bată timestamp-urile vechi din cloud.
  - Întărit sincronizarea multi-device LAN (`:8769`) ↔ Cloud (`filmio.my` `@netlify/blobs`):
    - Adăugat tombstones `X-Removed-Vod-Ids` / `X-Server-Removed-Vod-Ids` pe `/api/tv-saved` în `netlify/functions/tv-sync.mjs`, `vite.config.ts`, `smartTvLampaHelpers.ts` și `SmartTvLampaViewCore.tsx` (inclusiv protecție împotriva re-seed-ului la ștergerea completă).
    - Adăugat pull read-only din Cloud pe `:8769` (`pullCloudJsonIfMissingOnDisk`, cache 60s) pentru profilurile secundare (non-`p1`) fără fișier local pe disk.
    - Hardening `isLocalHomeServer()` în `src/services/deviceContinuityService.ts` pentru a preveni modul LAN fals când `:8769` este offline.
  - Bumped SW cache la `'aether-radio-v56'` (`public/sw.js`, `index.html`) și adăugat **Etalon E** în `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`.
  - Instalat Git hook obligatoriu `.git/hooks/pre-push` și copie versionată `.githooks/pre-push` care blochează automat orice `git push` dacă auditul în 6 vectori nu trece cu `🟢 VERDE`.
- **De ce**: Utilizatorul a cerut opțiune vizibilă de marcare a filmelor/serialelor ca văzute și un audit cap-coadă al sincronizării conturilor și datelor între serverul local și producție, plus blocaj hard pe `git push`.
- **Fișiere**: `src/components/common/VodPosterWatchedControl.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/components/tv/StreamingPlatformView.tsx`, `src/services/deviceContinuityService.ts`, `netlify/functions/tv-sync.mjs`, `vite.config.ts`, `public/sw.js`, `index.html`, `.githooks/pre-push`, `.git/hooks/pre-push`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`.

### 2026-11-18 15:54 — Persistare Închidere (`✕`) Player Muzică la Refresh & Sync Multi-Device (`aether-radio-v55`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Persistare tombstone `closed: true` la închiderea mini-playerului Muzică ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):**
     - Actualizat `persistAndSyncMusicState` să accepte `{ forceCloud?: boolean }` și override explicit pe `playbackState`.
     - Actualizat `handleStopAndCloseMusic` (butonul `✕`) precum și auto-închiderea muzicii la pornirea Radio/Live TV/VOD/Trailer să salveze imediat în `localStorage` și să forțeze sync-ul `/api/tv-music-sync` cu `{ track: null, elapsedSec: 0, durationSec: 0, updatedAt: Date.now(), closed: true }`.
     - În `applySyncedMusicState`, dacă `pb?.closed || pb?.track === null`, playerul rămâne închis (și curăță eventuala stare locală rămasă) fără a reapărea după refresh.
  2. **Suport timestamped close-tombstone la fuziune ([musicProfileSyncService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/musicProfileSyncService.ts), [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts), [tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs)):**
     - Adăugat `normalizePb()` bazat pe `updatedAt` în `mergeMusicSyncStates`, `mergeLocalMusicSyncData` și `mergeMusicProfileData`: un tombstone `closed: true` mai nou suprascrie starea activă veche, iar o piesă pornită mai târziu suprascrie tombstone-ul vechi.
     - Permis push-ul imediat în `pushProfileMusicState` la schimbarea `closed` sau cu `{ force: true }`, plus detecție `remoteHasStaleOpenPlayback` în `pullAndMergeProfileMusicState` și semnare `closed` în `vite.config.ts` (`likedSig`).
  3. **Test Etalon Pre-Push & Cache SW ([run_prepush_audit.py](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py), [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html)):**
     - Adăugat **Etalon D** în Vectorul 3 al `run_prepush_audit.py` pentru verificarea păstrării tombstone-ului `closed: true` pe `/api/tv-music-sync` și actualizat `CACHE_NAME` la `'aether-radio-v55'`.
- **De ce:** Apăsarea `✕` pe mini-playerul de Muzică din header ștergea doar starea din memorie (`setCurrentMusicTrack(null)`), iar `mergeMusicSyncStates` ignora `playbackState: null`, astfel încât la fiecare refresh se restaura automat ultima piesă ascultată (`Your Latest Trick` — *Dire Straits*).
- **Fișiere modificate:** `src/views/SmartTvLampaViewCore.tsx`, `src/services/musicProfileSyncService.ts`, `vite.config.ts`, `netlify/functions/tv-sync.mjs`, `public/sw.js`, `index.html`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/CHANGELOG.md`.

---

### 2026-11-18 10:05 — Eliminare Loop Refresh pe Home, Eliminare Consum Inutil Netlify/Blobs, Hardening Securitate & Upgrade Audit Gatekeeper Vector 6 (`aether-radio-v54`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Eliminare completă loop de reload/refresh pe Home & dublă descărcare bundle ([src/main.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/main.tsx), [public/sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)):**
     - Eliminat listener-ul `controllerchange` cu `window.location.reload()` din `src/main.tsx` și limitat `reg.update()` pe `visibilitychange` la maxim o dată la `30 minute`.
     - Actualizat `CACHE_NAME` la `'aether-radio-v54'` în `public/sw.js` și `index.html`; oprit re-descărcarea dublă a tuturor bundle-urilor `/assets/*.js` & `.css` din `precacheShellAndBundles` la `install`.
     - Izolat apelurile `/api/tv-log` din `index.html` (cu limită max 3/sesiune) și `VodNativeHlsPlayer.tsx` exclusiv pentru serverul local LAN/dev (`localhost` / `127.0.0.1` / `:8769`), oprind solicitările `/* -> index.html` pe producția Netlify.
  2. **Oprire cascadă de re-randări `SmartTvLampaViewCore` / `SmartTvCatalogSections` / `IedemMediatekaSection` și furtuni API pe Home ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx), [IedemMediatekaSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/IedemMediatekaSection.tsx), [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts), [epgService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/epgService.ts), [App.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/App.tsx), [useCountries.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useCountries.ts)):**
     - Eliminat `seriesEpStatsMap` din propriul array de dependențe `useEffect` în `SmartTvLampaViewCore.tsx`, eliminat `uhdSeriesEpStats` din propriul `useEffect` în `SmartTvCatalogSections.tsx` (`uhdAttemptedStatsRef`) și `seriesEpCounts` din propriul `useEffect` în `IedemMediatekaSection.tsx` (`attemptedEpCountsRef`), toate cu actualizare unică `changed ? next : prev`.
     - În `SmartTvCatalogSections.tsx`, limitat polling-ul `/api/radio-meta` din secțiunile Radio/Favorite la max `12` posturi, interval `60s` (doar când tab-ul este vizibil) și bail-out `return prev` când metadatele nu s-au schimbat.
     - Adăugat cache persistent `sessionStorage` (`aether_series_ep_stats_v1`, TTL 6h) în `resolveSeriesEpisodeStats` și izolat apelul greu `/api/vod-stream` sub opțiunea explicită `allowHeavyBackendScrape` (zero scraping de catalog la încărcarea Home).
     - Eliminat auto-pornirea `/api/tv-epg?country=RO/RU` la importul modulului din `epgService.ts` (se încarcă strict când utilizatorul intră la Live TV) și dezactivat `useCountries(!isSmartTvMode)` când aplicația e în modul Smart TV / Filmio.
     - Adăugat bail-out prin comparație de egalitate (`prev`) în `applyLatestProfiles`, `syncProfileSettings`, `applyRemoteProgress`, `setSavedVodItems` și starea de muzică pentru a preveni re-randările inutile.
  3. **Eliminare loop self-heal `/api/tv-profiles`, throttling `/api/tv-progress` și reducere polling cloud (`>= 60s–300s`) ([deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts), [CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx), [useAudioPlayer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/hooks/useAudioPlayer.ts), [MediatecaView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/MediatecaView.tsx)):**
     - Deduplicat apelurile concurente în `syncSharedProfilesFromServer(force)` (`inFlightProfileSyncPromise` + cooldown `20s`), curățat conflictele locale de nume normalizat față de server, oprit emiterea `aether:profiles-updated` dacă JSON-ul nu s-a schimbat și limitat `POST` self-healing la o singură trimitere per hash (`lastSelfHealedPayloadHash`).
     - Mărit intervalele de sincronizare cloud: profiluri `25s -> 300s` (`SmartTvLampaViewCore`), modal profiluri `10s -> 60s` (`CrossDeviceHandoffModal`), progres/salvate `180s -> 300s` + folosire `GET` când datele locale nu s-au schimbat (eliminat dependența booleană pe `section`), muzică `180s -> 300s` cu cooldown `120s`, radio meta activ doar în stările `playing`/`loading` la `30s`, `MediatecaView` `4s -> 60s` LAN / `300s` cloud.
     - În `saveWatchProgressMap()`, adăugat throttling la 60s (`immediateCloud: false` în timpul redării, flush imediat la pauză/închidere/`pagehide`/`visibilitychange`) și skip complet dacă payload-ul e identic.
  4. **Serverless `@netlify/blobs` Write-Dedupe & Securitate Anti-SSRF ([tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs), [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs)):**
     - Adăugat cache cald `blobReadCache` (`15s` TTL) și deduplicare scrieri `lastBlobWrittenJson` în `writeBlobState()`: cererile `POST` fără modificări efective execută **0** operațiuni `setJSON` în `@netlify/blobs`.
     - Adăugat filtru strict `isDisallowedProxyTarget` + `fetchSafeUpstream` (verificare redirect-hop manuală) în `tv-proxy.mjs`, blocând cu HTTP `403` scheme non-HTTP(S), localhost/loopback, adrese RFC1918/link-local, cloud metadata (`169.254.169.254`, `metadata.google.internal`) și recursivitatea `/api/tv-proxy`.
  5. **Upgrade Permanent Pre-Push Audit Gatekeeper (Vector 5 + Vector 6) ([run_prepush_audit.py](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py), [SKILL.md](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/skills/audit-gatekeeper/SKILL.md), [AGENTS.md](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/AGENTS.md), [paperclip-sync.md](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/.agents/rules/paperclip-sync.md)):**
     - Întărit **Vector 5** cu teste Node pentru respingerea conturilor duplicate, blocarea SSRF/recursivității `/api/tv-proxy` și scanare extinsă de secrete pe `src/` + `netlify/functions/` + `public/` + `index.html`.
     - Adăugat **Vector 6: Anti-Loop & Protecție Consum Netlify** obligatoriu înainte de orice push (blochează `.reload()` automat, bucle `useEffect`, polling cloud `< 60s`, startup burners și testează în memorie dedupe-ul scrierilor `@netlify/blobs`).
  6. **Redare Muzică Full-Track — Eliminare Oprire la 10–15s și Preview-uri de 30s ([musicStreamEngine.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/musicStreamEngine.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [offlineMusicService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/offlineMusicService.ts), [youtube.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/youtube.mjs), [youtubeServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/youtubeServer.ts), [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx), [spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx)):**
     - Creat motorul hibrid `musicStreamEngine.ts`: pe serverul local/LAN cu bridge activ verificat (`hasLocalLoopbackBridge()` în `canUseResidentialDirectAudio()`) redă direct audio MP4/AAC prin `/api/youtube/audio?dur=...` cu chunk-uri de `512 KB`, refresh pe `403`, prioritate `itag 140` (128kbps AAC-LC) în `youtube.mjs`/`youtubeServer.ts`, `Vary: Range` și `res.on('close')` fără avortare prematură pe `req.close`; pe Cloud Netlify (`filmio.my`, unde YouTube blochează IP-urile AWS Lambda), rezolvă prin `/api/youtube/search` (`Official Audio` + `lyrics`) până la `10` candidați potriviți pe durată și redă piesa integrală (ex. `3:48`, `7:07`) direct de pe IP-ul clientului prin singleton-ul oficial `youtube.com/iframe_api` `YT.Player` `200×200` în viewport (`opacity: 0.002`, `tabIndex: -1`, fără `youtube-nocookie.com` cross-origin mismatch), cu nudge autoplay la `1.3s`, failover watchdog la `5.5s`, promovare ID funcțional (`promoteWorkingCandidate`) și protecții anti-snippet (`< 45s`).
     - Adăugat gardă anti-trunchiere în `SmartTvLampaViewCore.tsx` (`onLoadedMetadata`, `onEnded`, `onError` pe `<audio>` + protecție `applySyncedMusicState` împotriva duratelor sincronizate vechi `< 45s`): dacă durata detectată e `< 45s` pentru o piesă întreagă (`>= 75s`) sau fluxul audio se închide prematur (`10–15s`), playerul comută automat pe `startYtTrackPlayback` la poziția curentă în loc să afișeze `0:30` sau să sară la următoarea melodie.
     - Eliminat `searchDeezerFallback` (`302` spre 30s) și cache-ul CDN agresiv fără `Vary: Range` din `netlify/functions/youtube.mjs`; adăugat validare `>= 650_000 bytes` în `offlineMusicService.ts` pentru a șterge automat eventualele blob-uri vechi trunchiate (`11s`/`30s`) din IndexedDB și a nu salva niciodată `previewUrl` ca piesă offline.
     - Adăugat verificări automate pentru Muzică Full-Track în **Vector 3** al `run_prepush_audit.py` (inclusiv regula `youtube.com/iframe_api` + `200×200`).
- **De ce:** Rezolvarea definitivă a buclei de refresh pe pagina Home, eliminarea consumului inutil de funcții/Blobs pe Netlify, repararea redării incomplete (`10–15s` / `0:30` preview) a pieselor din Muzică și blocarea automată a oricăror regresii similare sau breșe de securitate înainte de orice push viitor.
- **Fișiere modificate:** `src/main.tsx`, `public/sw.js`, `index.html`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/services/deviceContinuityService.ts`, `src/services/musicStreamEngine.ts`, `src/services/offlineMusicService.ts`, `src/components/tv/CrossDeviceHandoffModal.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/components/tv/IedemMediatekaSection.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/services/epgService.ts`, `src/hooks/useCountries.ts`, `src/App.tsx`, `src/hooks/useAudioPlayer.ts`, `src/views/MediatecaView.tsx`, `src/server/youtubeServer.ts`, `netlify/functions/tv-sync.mjs`, `netlify/functions/tv-proxy.mjs`, `netlify/functions/youtube.mjs`, `.agents/skills/audit-gatekeeper/scripts/run_prepush_audit.py`, `.agents/skills/audit-gatekeeper/SKILL.md`, `.agents/AGENTS.md`, `.agents/rules/paperclip-sync.md`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 23:19 — Reparație Completă Buton „Înapoi” în Modul Orizontal pe Mobil & Optimizare Landscape (`aether-radio-v53`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Eliminare blocaj atingeri în `touchmove` și zona Dynamic Island ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)):**
     - Exemptat micro-mișcările degetului (`< 10px` global și `< 16px` pe `button, a, input, select, textarea, [role="button"]`) plus `[data-vod-timeline-slider="true"]` din `e.preventDefault()` în `touchmove` pentru ca Safari/WebKit să nu anuleze evenimentul `click` la apăsarea butonului „Înapoi” în landscape.
     - Adăugat `--ios-notch-side-floor` (44–50px) pentru toate telefoanele iPhone în `@media (orientation: landscape)` (inclusiv Safari, Chrome și WebView-uri, nu doar PWA standalone) și extins blocarea overflow-ului orizontal mobil la `((max-height: 540px) and (pointer: coarse))`.
  2. **Buton „Înapoi” VOD Fullscreen (`[data-vod-top-back-btn="true"]`) & `<header>` „Înapoi la catalog” 100% responsive în Landscape ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx)):**
     - Ridicat `[data-vod-top-bar="true"]` la `z-[150]` (deasupra overlay-urilor `z-[100]`) cu `pointer-events-none` pe bară și `pointer-events-auto` strict pe blocurile de controale, țintă tactilă `min-h-[44px] min-w-[44px] touch-manipulation`, handler dedicat `onTouchStart` + `onTouchEnd` deduplicat (`handleCloseVodPlayerBack` / `handleHeaderCatalogBack`), ieșire automată din fullscreen nativ + rotit 90°, timeout OSD mobil mărit la `4500ms` și margini `safe-area` mărite (`left: max(52px, ...)` în rotire 90° / `max(18px, var(--safe-left))` în landscape fizic) pentru a scoate butonul din zona moartă a Dynamic Island / barei de sistem.
     - Sincronizat containerul playerului VOD (`inset: 0; width: 100%; height: 100dvh`) în landscape fizic fără coordonate `vvRect` învechite și adăugat resync întârziat (`80ms`, `280ms`) pe `orientationchange` / `fullscreenchange`.
  3. **Optimizare completă interfață mobilă în mod orizontal (`844–980px` lățime) ([mediaSessionManager.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/utils/mediaSessionManager.ts), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):**
     - Extins `isMobilePhoneDevice()` până la `innerWidth <= 980` și `innerHeight <= 540` (iPhone Pro Max / Android Ultra în landscape).
     - Împiedicat deschiderea automată a `<aside>`-ului desktop în landscape (`>= 768px`), păstrat `<header>` compact (`h-11`), capsula flotantă de navigare (`h-[50px]` cu butoane `h-[44px]`) și auto-hide la scroll activat și în orizontal, plus `paddingLeft`/`paddingRight` cu `--safe-left`/`--safe-right` pe `<main>`.
  4. **Hardening „Înapoi” și Safe-Area pe Live TV, Radio, Trailer, Actor și Muzică ([TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx), [SmartTvDrawersAndModals.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvDrawersAndModals.tsx), [ActorProfileModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/ActorProfileModal.tsx), [spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx), [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx)):**
     - `isMobilePhone` reactiv pe resize/orientare în `TvPlayerModal`, intrare corectă în fullscreen pe Android landscape, ținte `min-h-[44px] min-w-[44px] touch-manipulation` și `onTouchEnd` deduplicat pe toate butoanele „Înapoi”/minimizare.
  5. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v53'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Pe mobil în modul orizontal, butonul „Înapoi” nu răspundea la atingere din cauza anulării click-ului de către listener-ul global `touchmove`, poziționării în zona dead-zone a notch/Dynamic Island, z-index-ului top-bar și coliziunii breakpoint-ului `md:` cu lățimea telefoanelor rotite landscape.
- **Fișiere modificate:** `index.html`, `src/index.css`, `public/sw.js`, `src/utils/mediaSessionManager.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/VodNativeHlsPlayer.tsx`, `src/components/tv/TvPlayerModal.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/components/tv/ActorProfileModal.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 22:58 — Bară Mobilă Plutitoare Tip Facebook (Auto-Hide Header & Bară pe Scroll) + Focus Telecomandă `ArrowRight` pe „Continuă vizionarea” (`aether-radio-v52`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Bară mobilă plutitoare stil Facebook + ascundere automată `<header>` și `<nav>` pe scroll ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [BottomNav.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/layout/BottomNav.tsx), [src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)):**
     - Înlocuit bara de jos mobilă lipită cu o capsulă flotantă tip Facebook (`rounded-full bg-[#1c1e24]/95 border border-white/[0.14] h-[54px] p-1.5`) cu butoane icon-only și pilulă activă `bg-[#32353e] rounded-full`.
     - Transformat `<header>` mobil (`< 768px`, `md:relative` neatins pe TV/Desktop) în overlay `fixed top-0 inset-x-0` cu animație `translate-y`; adăugat `handleMobileMainScroll()` cu prag anti-jitter (`18px` jos pentru ascundere, `10px` sus sau `scrollTop <= 20` pentru reapariție) care ascunde simultan `<header>` și bara de jos la scroll în jos și le readuce instant la scroll înapoi, plus coordonare pentru `[data-music-top-bar="true"]` și `[data-bottom-player-bar="true"]` din secțiunea Muzică.
  2. **Focus telecomandă Smart TV pe `Acasă`: `ArrowRight` -> primul card „Continuă vizionarea” ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L4559-L4755)):**
     - În navigarea din `<aside>` cu `ArrowRight` (și `<header>` cu `ArrowDown`), pe pagina `Acasă` se prioritizează explicit `[data-watched-poster-btn="true"]` (primul/ultimul card vizionat) în locul `[data-home-billboard="true"] [data-vod-card="true"]` (butonul `Redă` din banner care apărea primul în DOM). Cu `ArrowUp` se poate ajunge în continuare la bannerul Hero (`scrollTop = 0`).
  3. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v52'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Utilizatorul a cerut bară flotantă stil Facebook cu auto-hide pe scroll (pentru header + bară jos) pe mobil și ca pe Smart TV apăsarea Dreapta din meniul `Acasă` să sară direct pe primul card din „Continuă vizionarea”, nu pe banner.
- **Fișiere modificate:** `src/views/SmartTvLampaViewCore.tsx`, `src/components/layout/BottomNav.tsx`, `src/index.css`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 22:49 — Blocare Creare Cont / Profil Duplicat (UI, Client Sync, LAN & Cloud `@netlify/blobs`, `aether-radio-v51`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Normalizare unică de nume & deduplicare pe client ([deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts#L1074-L1140)):**
     - Adăugat `normalizeProfileUniqueName(name)` (trim + collapse whitespace + lowercase) și aplicat în `mergeSharedProfiles` (prioritizând profilurile deja înregistrate pe server astfel încât un ID nou duplicat cu același nume este respins, iar redenumirile conflictuale nu suprascriu alte conturi).
  2. **Validare live + pre-check pe server în formularul de cont ([CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx#L642-L725)):**
     - Dacă utilizatorul introduce un nume de cont care există deja (ex. `Sasha` / `sasha` / ` jeka `), câmpul se evidențiază cu roșu, afișează mesajul „Contul „...” există deja! Alege alt nume.” și dezactivează butonul de salvare/creare.
     - La apăsarea pe `Creează Contul & Intră` / `Salvează Modificările`, `handleSaveAccount` face mai întâi `syncSharedProfilesFromServer()` și reverifică lista proaspătă de pe server înainte de salvare, blocând duplicatele create aproape simultan de pe alt dispozitiv.
  3. **Validare atomică pe Cloud & LAN Server ([tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs#L85-L130), [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts#L2395-L2446)):**
     - `mergeProfileListsWithTombstones` (Netlify Blobs Cloud) și `mergeLanAndCloudProfiles` (Vite LAN `:8769`) impun unicitatea numelui normalizat per ID, respingând orice încercare POST de a crea sau redenumi un cont cu un nume deja existent.
  4. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v51'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Prevenirea creării mai multor conturi cu același nume de pe dispozitive diferite sau în formularul de cont nou/editare.
- **Fișiere modificate:** `src/services/deviceContinuityService.ts`, `src/components/tv/CrossDeviceHandoffModal.tsx`, `netlify/functions/tv-sync.mjs`, `vite.config.ts`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 22:44 — Eliminare Blocaj în Ecranul de Profile/PIN la Ieșirea dintr-un Film/Serial & Auto-Autentificare Cont Nou (`aether-radio-v50`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Eliminare stare blocată `isHandoffModalOpen === true` din closure-ul `isPinLockRequired` ([SmartTvDrawersAndModals.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvDrawersAndModals.tsx#L2208-L2218), [Header.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/layout/Header.tsx#L91-L110)):**
     - `onClose` pe `CrossDeviceHandoffModal` avea `if (!isPinLockRequired) setIsHandoffModalOpen(false)`. La selectarea unui profil cu PIN sau schimbarea contului, `onSelectProfile` și `onClose` rulau în același tick React înainte ca `isPinLockRequired` să devină `false`, lăsând `isHandoffModalOpen = true` ascuns sub playerul fullscreen (`zIndex: 9999`), astfel încât la ieșirea din serial apărea direct fereastra de Profile/PIN.
     - Curățat `onClose={() => setIsHandoffModalOpen(false)}` (`isPinLockRequired` rămâne oricum controlat prin `isOpen={Boolean(isHandoffModalOpen || isPinLockRequired)}`) și adăugat `setIsHandoffModalOpen(false)` în `handleSelectProfile` ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [Header.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/layout/Header.tsx)) + handler `popstate`.
  2. **Auto-autentificare imediată după crearea unui cont nou cu PIN ([CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx#L710-L735)):**
     - Când utilizatorul creează un cont nou (ex. „Sasha” + PIN), acesta este acum memorat pe dispozitiv (`rememberProfileOnDevice`), marcat deblocat în `sessionStorage`, activat imediat cu `onSelectProfile(newProf.id)` și modalul se închide curat fără să mai ceară încă o dată PIN-ul nou-creat.
  3. **Protecție anti-revenire la `'p1'` (`JEKA`) în `applyLatestProfiles` ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L1099-L1142)) & `forgetProfileOnDevice` izolat ([deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts#L1471-L1486)):**
     - Un profil activ care nu a fost șters explicit (`!loadDeletedProfileIds().has(...)`) nu mai poate fi înlocuit cu `'p1'` în timpul redării sau la re-sincronizare, iar `forgetProfileOnDevice(delId)` șterge `SESSION_PROFILE_PICKED_KEY` doar dacă aparține exact lui `delId` (nu altui profil activ).
  4. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v50'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** La ieșirea din redarea serialelor pe telefon și PC, `isHandoffModalOpen` rămas blocat + căderea profilului pe `JEKA` (`p1` cu PIN `1155`) afișa ecranul de PIN/Profile în locul paginii serialului.
- **Fișiere modificate:** `src/components/tv/CrossDeviceHandoffModal.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/components/layout/Header.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/services/deviceContinuityService.ts`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 22:37 — Sincronizare Persistentă & Bidirectională Multi-Device a Conturilor/Profilurilor (`@netlify/blobs` + Cloud ↔ LAN `aether-radio-v49`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Persistență Cloud Durabilă prin `@netlify/blobs` cu consistență puternică ([tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs), [package.json](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/package.json)):**
     - Instalat `@netlify/blobs` (`getStore({ name: 'filmio-tv-sync-v1', consistency: 'strong' })`) cu fallback transparent în memorie pentru rulările locale fără runtime Blobs.
     - Persistat în Cloud Blobs starea completă a profilurilor + harta tombstone de ștergeri (`profiles_state_v1`), favoritele VOD (`saved_v1_${profileId}`), favoritele Radio (`radio_v1_${profileId}`), favoritele Canale TV (`tvch_v1_${profileId}`), biblioteca Muzică (`music_v1_${profileId}`) și progresul VOD (`progress_v1_${profileId}`), cu header `X-Server-Deleted-Ids` & `X-Persistent-Store`.
     - Eliminat bug-ul distructiv `replaceMode` din `POST /api/tv-profiles` (care ștergea toate celelalte profiluri non-`p1` de pe server când un singur cont era șters), folosind acum exclusiv ID-urile șterse explicit (`deletedMap`).
  2. **Sincronizare Bidirecțională Cloud ↔ LAN pe Serverul Local ([vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts#L2392-L2560)):**
     - `GET /api/tv-profiles` pe LAN (`:8769`) trage și fuzionează acum conturile noi din `https://filmio.my/api/tv-profiles` în memorie (păstrând `.tv-profiles.json` 100% READ-ONLY pe `GET`) și reîmpinge în fundal către Cloud eventualele profiluri create exclusiv pe LAN.
     - `POST /api/tv-profiles` pe LAN nu mai șterge conturile altor utilizatori pe `replaceMode` și propagă ștergerile exclusiv prin `deletedMap`.
  3. **Client Self-Healing fără Ștergere Falsă & Polling Live ([deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts), [CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L1117-L1175)):**
     - Înlocuit logica distructivă `reconcileAuthoritativeProfiles` din `syncSharedProfilesFromServer()` cu `mergeSharedProfiles` + tombstone explicit (`X-Server-Deleted-Ids`) și **auto-healing `POST`**: dacă browserul are un profil valid absent pe server/peer, îl retrimite automat în loc să îl șteargă din `localStorage`!
     - Sincronizare paralelă între origin (`/api/tv-profiles`) și Cloud / LAN Bridge (`getFileListServerBase()`) atât la salvare, cât și la citire.
     - Adăugat polling la `25s` (throttle `15s`) în `SmartTvLampaViewCore`, polling la `10s` cât timp modalul `"Cine vizionează?"` este deschis și buton manual `"Sincronizează conturi"` în [CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx).
  4. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v49'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** `tv-sync.mjs` salva conturile doar în RAM-ul volatil al unei singure instanțe Lambda (`globalThis.__aetherCloudSyncStore`) fără bază de date persistentă, `vite.config.ts` nu trăgea profilurile noi din Cloud pe LAN, iar clientul ștergea local profilurile absente dintr-o altă instanță Lambda în loc să le sincronizeze bidirecțional.
- **Fișiere modificate:** `package.json`, `package-lock.json`, `netlify/functions/tv-sync.mjs`, `vite.config.ts`, `src/services/deviceContinuityService.ts`, `src/components/tv/CrossDeviceHandoffModal.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 22:28 — Blocare Definitivă Scroll / Panorame Stânga-Dreapta pe Mobil Across All Views (`aether-radio-v48`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Eliminare overflow orizontal în Playerul Muzică Fullscreen & Sub-pagini ([spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx), [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx)):**
     - Izolat fundalul ambiental `blur-3xl` din `PremiumFullscreenPlayerModal` într-un container `fixed inset-0 overflow-hidden -z-10` fără `scale-125` neclipat, care extindea lățimea dialogului peste `100vw` (+~98px pe iPhone).
     - Adăugat `w-full max-w-[100vw] overflow-x-hidden overscroll-x-none touch-pan-y` pe `PremiumFullscreenPlayerModal` și `w-full max-w-full min-w-0 overflow-x-hidden` pe `SongStudioCore`, `ArtistProfileView`, `AlbumDetailView`, `SongRadioView`, `SongStudioDetailView`, `[data-music-root="true"]` și panourile `lyrics`/`bio`/`queue`.
     - Reparat switcher-ul cu 4 tab-uri din `SongStudioCore` (`role="tablist"`): înlocuit `w-fit` cu `w-full max-w-full sm:w-fit flex-1 whitespace-nowrap px-2 sm:px-3.5 text-[11px] sm:text-xs` astfel încât `Studio`, `Versuri Live`, `Istoric & Bio`, `Coadă` încap pe un singur rând fără wrapping și fără împingerea butonului „Studio” în afara ecranului.
     - Adăugat `touch-none` pe `[role="slider"]` (timeline scrubber) și clamp (`clamp(0px, ..., calc(100% - 14px))`) pe thumb, plus `max-w-full` pe butoanele `track.artist` / `track.album` din `flex-wrap`.
  2. **Blocare axă X pe `<main>`, sidebar și toate modalele/drawerele verticale ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [SmartTvDrawersAndModals.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvDrawersAndModals.tsx), [ActorProfileModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/ActorProfileModal.tsx), [CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx), [TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx), [IedemMediatekaSection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/IedemMediatekaSection.tsx), [SmartTvMsxModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMsxModal.tsx), [OnlineSubtitleFinderModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/OnlineSubtitleFinderModal.tsx)):**
     - Adăugat `overflow-x-hidden overscroll-x-none w-full max-w-full` pe `<main>` (împreună cu reset automat `onScroll` pentru `scrollLeft !== 0`) ca rândurile `-mx-3` să nu mai transforme `<main>` în container 2D, și izolat imaginea `scale-110 blur-3xl` din Radio Fullscreen.
  3. **Gardă globală CSS & Touch iOS Standalone ([src/index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css), [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html)):**
     - Ancorat `html.ios-pwa-standalone` (`position: fixed; top: 0; left: 0; right: 0; overflow: hidden; overscroll-behavior-x: none`) păstrând `--ios-pwa-app-height` fără `100dvh`; adăugat `@media (max-width: 767px)` cu `overflow-x: clip` (cu fallback `hidden`), `touch-action: pan-y pinch-zoom` pe `<main>` / `[role="dialog"]` / `[data-music-root="true"]` și `touch-action: pan-x pan-y` pe `.overflow-x-auto`.
     - Actualizat listener-ul `touchstart`/`touchmove` din `index.html` să blocheze gesturile predominant orizontale în afara caruselelor `.overflow-x-auto` și să reseteze `window.scrollX` la `0`.
  4. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v48'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** În CSS Overflow Level 3, setarea `overflow-y: auto` cu `overflow-x: visible` obligă browserul să calculeze `overflow-x: auto`; combinat cu elemente `scale-125 blur-3xl`, switcher-ul `w-fit` și caruselele `-mx-3`, întreaga interfață pe iPhone/mobil aluneca stânga-dreapta sub deget.
- **Fișiere modificate:** `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/tv/SmartTvDrawersAndModals.tsx`, `src/components/tv/ActorProfileModal.tsx`, `src/components/tv/CrossDeviceHandoffModal.tsx`, `src/components/tv/TvPlayerModal.tsx`, `src/components/tv/IedemMediatekaSection.tsx`, `src/components/tv/SmartTvMsxModal.tsx`, `src/components/tv/OnlineSubtitleFinderModal.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/index.css`, `index.html`, `public/sw.js`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 22:17 — Eliminare Definitivă Oprire / Stalling la Redarea `Asia Express` (`tt10295772`) pe FileList 1080p LAN & Vidmoly Cloud (`VodNativeHlsPlayer.tsx`, `filelistServer.ts`, `vite.config.ts`, `tv-proxy.mjs`, `vodStreamClient.ts`, `SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Fix critic cold-start FileList `ensureInternalRangeServer()` + Readahead Secvențial `48 MB` ([filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts#L2499-L2702)):**
     - Reparat `ensureInternalRangeServer()` unde lipsea `return` pe promise (`inFlightRangeServerPromise`), motiv pentru care prima redare `start > 1` după pornirea serverului trimitea `ffmpeg` pe `http://127.0.0.1:undefined/raw` cu `0` bytes.
     - Adăugat `restrictTorrentSelectionToFile()` (`deselect()` pe celelalte episoade din pachetele `411.96 GB`), `attachRollingPieceReadahead()` (`48 MB` ferestre critice rulante pe măsură ce avansează `bytesRead`), `RANGE_SERVER_VERSION = 3` și pornire instantanee fără blocaj de probe pe MKV-urile single-audio `H.264 + AAC2.0` (`isSimpleSingleAudioH264`).
  2. **Accelerator `14x` Range + Pre-Warm Next-2-Segments pe `vmget.online` / Vidmoly ([vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts), [tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs), [vodStreamClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodStreamClient.ts)):**
     - Adăugat cache dedicat + descărcare paralelă multi-socket + pre-încălzire automată în fundal pentru `seg-(N+1)` și `seg-(N+2)` pe `vmget.online` / `vmpx.online` / `vmnow.online` / `vmeas.cloud` / `vidmoly`, reducând livrarea segmentelor următoare de la `13.13s` la `0.007–0.012s`.
  3. **Eliminare spirală `networkError:aborted:` în [VodNativeHlsPlayer.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/VodNativeHlsPlayer.tsx):**
     - Protejat `BUFFER_STALLED_ERROR` / `BUFFER_NUDGE_ON_STALL`, Stall Watchdog (`18s/26s`, cooldown `16s`) și `AUDIO_TRACKS_UPDATED` (pe fluxuri cu un singur nivel) ca `hls.startLoad()` să nu mai avorteze segmente `.ts` aflate în descărcare activă; mărit cooldown-ul seek inițial HLS la `16000ms`, buffer-ul HLS la `45s/75s`, iar timeout-ul MSE FileList la `32000ms` (primul chunk) / `24000ms`–`45000ms` și `flStallStrikeRef < 2`.
  4. **Prioritizare `filelist_torrent` 1080p pe LAN pentru emisiuni RO ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx#L6455-L6470)):**
     - Când există progres salvat pe `filelist_torrent` sau Cloud RO este doar `720p`/`SD`, `syncPreferredVodServer` păstrează/selectează `filelist_torrent` `1080p` pe LAN, cu fallback automat pe `kinogram_hls` (Vidmoly accelerat) pe Cloud/LTE.
  5. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v47'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** `ensureInternalRangeServer()` returna `undefined` pe cold-start, pachetul torrent `411.96 GB` avea nevoie de readahead secvențial continuu și `deselect` pe celelalte episoade, Vidmoly migrase pe `*.vmget.online` (`13.13s`/segment fără accelerator), iar `VodNativeHlsPlayer` avorta segmentele aflate la `>6.5s` / `BUFFER_STALLED_ERROR`.
- **Fișiere modificate:** `src/server/filelistServer.ts`, `src/components/tv/VodNativeHlsPlayer.tsx`, `vite.config.ts`, `netlify/functions/tv-proxy.mjs`, `src/services/vodStreamClient.ts`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 20:50 — Eliminare Spațiu Gol Sub Bara Mobilă pe iPhone în Modul Home Screen Standalone PWA (`index.html`, `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/layout/BottomNav.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `public/manifest.webmanifest`, `public/sw.js`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Calcul runtime exact pentru viewport-ul `WKWebView` în iOS Standalone ([index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html), [manifest.webmanifest](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/manifest.webmanifest)):**
     - Adăugat `syncIosPwaGeometry()` (apelată la boot, `DOMContentLoaded`, `load`, `pageshow`, `resize`, `orientationchange`) cu gardă pentru tastatura virtuală (`INPUT`/`TEXTAREA`/`SELECT`), sondă pentru `env(safe-area-inset-top/bottom)` și `100vh`, calculând `--ios-pwa-app-height`, `--ios-pwa-top-floor`, `--ios-pwa-nav-pb`, `--ios-pwa-bottom-floor` și `--ios-pwa-side-floor` indiferent dacă `.webclip`-ul instalat are `black-translucent` sau `black` și compensând bug-ul WebKit `-34px` pe `100dvh`/`innerHeight`.
     - Actualizat `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />` și culorile de fundal/temă `#080b12` în `index.html` și `manifest.webmanifest`.
  2. **Separare CSS `html.ios-pwa-standalone` fără `100dvh` ([index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)):**
     - Decuplat `html.ios-pwa-standalone` și `body` / `#root` / `[data-lampa-root="true"]` de regula `height: 100dvh` (păstrată intactă pe `html.smart-tv-mode`), ancorându-le exact la `--ios-pwa-app-height` și fundalul `#080b12`, și calibrat `--safe-bottom` pentru portret/landscape.
  3. **Bara de navigare mobilă compactă lipită de marginea inferioară ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [BottomNav.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/layout/BottomNav.tsx), [spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx)):**
     - Adăugat `data-lampa-root="true"` pe containerul principal, redus înălțimea benzii interioare a `<nav aria-label="Navigare Mobilă">` la `h-11`, unificat fundalul la `bg-[#080b12]/95` și legat `paddingBottom` la `var(--ios-pwa-nav-pb, max(2px, calc(env(safe-area-inset-bottom, 0px) * 0.22)))` (similar în `BottomNav.tsx` și `spotifyMusicPremiumViews.tsx`).
  4. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v46'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** În modul standalone Home Screen pe iPhone cu `viewport-fit=cover`, `height: 100dvh` pe `html`/`body` tăia `34px` de jos, iar `paddingBottom: clamp(..., 1.15rem)` pe `<nav>` cu fundal `#000000` mai adăuga ~18–24px de spațiu negru gol sub etichetele tab-urilor.
- **Fișiere modificate:** `index.html`, `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/layout/BottomNav.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `public/manifest.webmanifest`, `public/sw.js`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 19:45 — Eliminare Întreruperi, Stalling & Buffering pe PRO TV (`6997`/`19452`/`7055`) și Canalele TV Online Live (`vite.config.ts`, `netlify/functions/tv-proxy.mjs`, `TvPlayerModal.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Accelerator Multi-Socket 18x pentru segmente `.ts` iEdem + Transcodare Ultrafast HEVC -> H.264/AAC pe `Pro TV RO 6997` ([vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts)):**
     - Extins acceleratorul paralel HTTP/1.1 Range (`isVkThrottledBinary` + `18` conexiuni paralele, felii `256 KB`) de la VK Video la toate segmentele TV Live/Mediateka iEdem (`rossteleccom.net`, `iedem.com`, `jmeekos.com`, `/iptv/.../*.ts`), ridicând viteza de descărcare de la `~0.6–1.1 Mbps` la `8–15+ Mbps`.
     - Adăugat cache dedicat + remux `ffmpeg` ultrafast (`-copyts -c:v libx264 -preset ultrafast -crf 22 -bsf:v dump_extra -c:a copy`) pentru `Pro TV RO` (`6997`, orig. HEVC `0x24`), cu pre-încălzire în fundal la încărcarea `index.m3u8` ca segmentele să fie livrate nativ H.264/AAC cu continuitate exactă de timestamps PTS.
  2. **Accelerator Parallel Range 16x în Cloud ([netlify/functions/tv-proxy.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-proxy.mjs)):**
     - Extins `isVkThrottledBinary` și pentru segmentele iEdem, crescut pool-ul `maxSockets` la `64`, timeout la `26s` și fereastra paralelă la `16` conexiuni pe segmentele `.ts`.
  3. **Buffer HLS Live extins, Watchdog Auto-Heal & LAN Bridge în Playerul TV ([TvPlayerModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/TvPlayerModal.tsx)):**
     - Crescut bufferul `Hls.js` la `liveSyncDurationCount: 3`, `maxBufferLength: 45s` (`90s` max, `60 MB`), `fragLoadingTimeOut: 28s` cu 6 reîncercări și recuperare automată pe `BUFFER_STALLED_ERROR` / `MEDIA_ERROR` (`swapAudioCodec`).
     - Adăugat `stallWatchdogInterval` (la 3.5s) care repornește descărcarea sau sare automat peste golurile din buffer / trece la următorul backup (`6997` <-> `19452` <-> `7055` <-> `2456`), blocând totodată căderea pe `directUrl` neproxifiat (`0.6 Mbps`) sau deturnarea prematură către `<video>` nativ pe Smart TV.
     - Adăugat suport LAN Bridge în `buildProxyStreamUrl` cu fallback automat pe proxy-ul Cloud în caz de eroare.
  4. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v45'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Nodurile `.ts` iEdem limitau conexiunile TCP unice la `0.6–1.1 Mbps`, iar timeout-ul `fragLoadingTimeOut: 12s` + bufferul minuscul (`12s` / `18 MB`, `liveSyncDurationCount: 1.2`) făceau ca `Pro TV RO` / `Pro TV Chisinau HD MD` și alte canale HD să se oprească la fiecare 10–15 secunde.
- **Fișiere modificate:** `vite.config.ts`, `netlify/functions/tv-proxy.mjs`, `src/components/tv/TvPlayerModal.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 19:22 — Reparare Definitivă Redare Sezon/Episod `Шоу Воли` (`tt27636698` / `kp=5354824`) pe LG Smart TV, LAN & Cloud (`vod-stream.mjs`, `vodStreamClient.ts`, `smartTvLampaHelpers.ts`, `filelistServer.ts`, `SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Proxy Kinogram HLS & eliminare `.mpd` DASH blocat de `503` ([vod-stream.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-stream.mjs), [vodStreamClient.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/vodStreamClient.ts)):**
     - Eliminat URL-urile `.mpd` de pe `interkh.com` (care întorceau `HTTP 503` din browser fără `Referer: https://api.kinogram.best/`) și returnat întotdeauna `hlsUrl: proxyHlsUrl || hlsUrl` (`/api/tv-proxy?url=...`) pe episoadele Direct Cloud HLS (`S3:E27..50`, `S4:E1..43`).
  2. **Prioritizare nativă `Direct Cloud HLS` & detecție `tt27636698` ([smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts)):**
     - Adăugat `tt27636698` / `kp_5354824` / `Volya's Show` în `isRussianVodItem` și `isRussianTvShowItem`, iar `isVkDirectSourcePath` recunoaște acum și `Direct Cloud HLS`, astfel încât episoadele 2025–2026 să ruleze direct în `<VodNativeHlsPlayer>` fără a cădea pe torrente inactive.
  3. **Blocare torrente vechi / greșite în LAN ([filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts)):**
     - Adăugat `torrentExplicitlyMismatchesEpisode` în `selectBestVideoFileIndex` și `/api/filelist/resolve`: respinge ID-urile de torrent vechi salvate (ex: `-917075368`) sau torentele de alt sezon/episod atât în modul non-strict cât și strict, și verifică întotdeauna fișierul exact al episodului cerut.
  4. **Dezlegare `flTorrentId` & protecție titlu rusesc vs Cinemeta ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):**
     - Curățat `flTorrentId` și `Stream #...` de pe seriale la deschidere/salvare în `watchProgressMap`, resetat `userManuallySelectedServerRef` la schimbarea episodului, curățat cardul `tt27636698` -> `Шоу Воли (ТНТ)` (`kpId: '5354824'`), blocat suprascrierea titlului și listei de episoade din Cinemeta pe seriale rusești, și reparat afișarea titlului în OSD-ul playerului nativ.
  5. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v44'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Cardul salvat în „Continuă vizionarea” (`tt27636698`) reținea un `flTorrentId: -917075368` blocat pe `S1:E1` / timeout, `isVkDirectSourcePath` nu recunoștea `Direct Cloud HLS`, `vod-stream.mjs` expunea DASH/HLS neproxifiat de pe `interkh.com` (`503`), iar Cinemeta suprascria titlul în `"Volya's Show"`.
- **Fișiere modificate:** `netlify/functions/vod-stream.mjs`, `src/services/vodStreamClient.ts`, `src/views/smartTvLampaHelpers.ts`, `src/server/filelistServer.ts`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 18:57 — Eliminare Tăiere Contur Alb (Focus Ring) la Navigarea pe Carduri pe LG webOS Smart TV (`index.css`, `SmartTvLampaViewCore.tsx`, `StreamingPlatformView.tsx`, `ActorProfileModal.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Eliminare tăiere GPU pe LG webOS (`backface-visibility`) & rezervare spațiu intern pe carduri ([index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)):**
     - Înlăturat `-webkit-backface-visibility: hidden` / `backface-visibility: hidden` de pe `button[data-vod-card="true"]`, `button[data-watched-poster-btn="true"]`, `button[data-klub-card="true"]` și imaginile acestora în `html.smart-tv-mode`, și dezactivat `transition` în modul TV pe card și copilul lui `> div` pentru ca scalarea `1.03` și conturul `ring-4` să se randeze atomic într-un singur cadru fără tăiere pe GPU tile.
     - Adăugat `padding-top: 10px`, `position: relative`, `overflow: visible !important` pe butoanele de card poster (`:not(.flex):not(.inline-flex)`) + `z-index: 20` la `:focus`, astfel încât întreaga margine superioară a conturului alb să încapă integral în interiorul `<button>`-ului.
  2. **Spațiere benzi orizontale & `<main>` la navigarea cu telecomanda ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [StreamingPlatformView.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/StreamingPlatformView.tsx), [ActorProfileModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/ActorProfileModal.tsx)):**
     - Extins padding-ul benziilor `overflow-x-auto` (`Continuă vizionarea`, `StreamingPlatformView`, `ActorProfileModal`) cu `pt-2 px-3 -mx-3` / `py-2.5 px-2 -mx-2`, mărit `pt-3.5` pe `<main>` și pragul de scroll D-pad (`mainRect.top + 52` / `-68`).
  3. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v43'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Pe LG webOS TV, la mutarea focusului între carduri, combinația dintre layer-ul `backface-visibility: hidden` cu `padding-top: 0` și containerele `overflow-x-auto` tăia partea superioară a conturului alb (`ring-4` + `scale-[1.03]`).
- **Fișiere modificate:** `src/index.css`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/StreamingPlatformView.tsx`, `src/components/tv/ActorProfileModal.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 18:35 — Eliminare Carduri / Postere Rupte în „Continuă vizionarea” & Cataloage VOD: Fallback TMDB `ru-RU` + Protecție SVG Poster Nativ (`smartTvLampaHelpers.ts`, `iedemVodService.ts`, `SmartTvLampaViewCore.tsx`, `SmartTvCatalogSections.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Rezoluție poster TMDB `ru-RU` & filtrare `no-poster.png` ([iedemVodService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/iedemVodService.ts)):**
     - Actualizat `resolveIedemKinopoiskMeta` (și interfața `IedemVerifiedMeta` cu `tmdbChecked`) pentru a respinge placeholder-ele `no-poster.png` de pe Kinopoisk și a căuta automat posterul real pe TMDB (`ru-RU`, inclusiv pentru francize rusești separate prin punct ex. `Мосгаз. Дело №12. Южный порт` -> `https://image.tmdb.org/t/p/w500/...`).
  2. **Helper unitar sigur pentru postere VOD ([smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts)):**
     - Adăugate `isValidVodPosterHttpUrl`, `buildFallbackVodPosterDataUri` (poster nativ SVG Navy / Tahoe-Glass cu titlul centrat fără suprapuneri pe badge-uri), `resolveSafeVodPosterUrl` și `handleVodPosterImgError`.
     - Eliminată generarea de URL-uri `metahub.space/poster/medium/<id>/img` pentru ID-uri care nu sunt IMDb (`tt...`, ex. `kinozal_*`, `kp_*`, `iedem_*`).
  3. **Auto-îmbogățire postere lipsă în Istoric & înlocuire globală în UI ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx)):**
     - Extins efectul de îmbogățire pentru „Continuă vizionarea” (`needsPoster`) să rezolve posterele lipsă / `no-poster` pentru `kinozal_*` și itemii fără `tt...`, salvând posterul actualizat în profil.
     - Înlocuite toate fallback-urile nesigure `metahub.space` (inclusiv `poster/medium/fallback/img`) și adăugat `onError={(e) => handleVodPosterImgError(e, item)}` pe toate rafturile Home, Istoric, Favorite, Top IMDb, UHD și Sidebar.
  4. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v42'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Pentru că cardurile din „Continuă vizionarea” fără poster salvat (ex. `Мосгаз. Дело №12. Южный порт`, `kinozal_979807412`) cădeau pe `metahub.space/poster/medium/kinozal_.../img` (404) sau primeau `no-poster.png` de pe Kinopoisk, afișând iconița de imagine ruptă și text `alt` suprapus peste badge-uri.
- **Fișiere modificate:** `src/views/smartTvLampaHelpers.ts`, `src/services/iedemVodService.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 18:21 — Eliminare Completă Alloha (`miyagi`) & Iframe-uri Terțe pentru Conținut Rusesc; Redare 100% Nativă (`VodNativeHlsPlayer`) + Torrente Kinozal/Rutor (`vod-stream.mjs`, `vite.config.ts`, `filelistServer.ts`, `SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Eliminare totală `api.alloha.tv` / `miyagi-as.stravers.live` & fallback direct `.m3u8`/DASH ([vod-stream.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-stream.mjs), [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts)):**
     - Ștearsă complet funcția `resolveFromAllohaEmbed` și orice return de `Alloha VIP` / `embedUrl` din `resolveSecondaryProviders`.
     - Promovat mirror-ul `https://api.kinogram.best` pe locul `#1` în `KINOGRAM_MIRROR_HOSTS` (și ca default referer în [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts)).
     - Mapate episoadele aplatizate Kinogram (`kp/5354824` `1..182`) pe sezoanele reale (`38 / 51 / 50 / 43`), astfel încât episoadele noi 2025–2026 (`S3:E44`, `S4:E1..43`) să întoarcă `ok: true` cu stream nativ direct `.m3u8` HLS + `.mpd` DASH 1080p (`sourcePath: 'Direct Cloud HLS (1080p / HD)'`, `embedUrl: undefined`).
  2. **Blocare absolută `<iframe>` terțe + păstrare titlu rusesc + fix torente LAN ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts)):**
     - Curățat titlul otrăvit `"Volya's Show"` în `sanitizedVodItem` / `detailedMeta` și oprit `kpData` să suprascrie numele itemilor rusești (`isRuKpForTitle`) cu `nameOriginal`/`nameEn` în engleză.
     - Trimis parametrul `kp` la `/api/filelist/resolve`, iar în [filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts) rezolvat automat titlul chirilic din `kp` (ex: `kp=5354824` -> `'Шоу Воли'`) pentru ca torentele `[04x01]..[04x26] HDTV 1080р` să fie găsite indiferent de titlul din istoric.
     - Blocate toate `<iframe>`-urile terțe pentru orice conținut rusesc (`!isCurrentVodForeign`) și oprit `syncPreferredVodServer` din a selecta `vidsrc_pm` pe conținut RU; dacă lipsește stream-ul nativ/torrent, afișează doar ecranul intern `renderRoCloudRetryCard`.
  3. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v41'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** La cererea utilizatorului, pentru a elimina definitiv playerul extern plin de pop-up-uri (`miyagi` / Alloha) și orice `<iframe>` de pe conținutul rusesc, asigurând redare nativă exclusiv prin playerul intern (`VodNativeHlsPlayer`) cu Rutube 1080p, Torrente Kinozal/Rutor 1080p și HLS/DASH direct.
- **Fișiere modificate:** `netlify/functions/vod-stream.mjs`, `vite.config.ts`, `src/server/filelistServer.ts`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 17:52 — Reparare Selecție Exactă Sezon/Episod pentru Show-urile Rusești (`Шоу Воли` & Emisiuni RU) pe Cloud (Rutube + Alloha VIP) și LAN Torrent (`vod-stream.mjs`, `vite.config.ts`, `filelistServer.ts`, `SmartTvLampaViewCore.tsx`, `smartTvLampaHelpers.ts`, `iedemVodService.ts`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Rezoluție multi-sezon Rutube + Alloha VIP fără fallback silențios la `S1:E1` ([vod-stream.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/vod-stream.mjs), [vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts)):**
     - Extins `fetchRutubeTvSeasonVideos` să pagineze până la 12 pagini (recuperând toate cele 114 episoade gratuite ТНТ `tv=280536` + episoadele PREMIER `tv=1813128`) și structurat `Шоу Воли` (`kp=5354824`) pe cele 4 sezoane reale (`38 / 51 / 50 / 41` episoade), normalizând și titlurile PREMIER etichetate greșit cu `"1 сезон, N выпуск"`.
     - Eliminat fallback-ul silențios `|| seasonsOut[0]` / `|| targetSeason.episodes[0]` spre `S1:E1` atât în `resolveRutubeCuratedShow`, cât și în `VK_CURATED_SHOWS`, adăugând helper-ul exact `findExactSeasonAndEpisode`.
     - Actualizat `resolveFromAllohaEmbed` pentru serialele stocate aplatizat în sezonul `"1"` pe Alloha (ex: `kp=5354824`) astfel încât să calculeze indexul global cumulat (`globalEp`) pe baza catalogului de sezoane, păstrând totodată intacte sezoanele curate (`rutubeFallbackRes.seasons`) împotriva suprascrierii de către `iedemRes.seasons` în `resolveSecondaryProviders`.
     - Returnat HTTP `200` (și inclus `season`, `episode`, `title`, `embedUrl`) atât în handler-ul Netlify, cât și în middleware-ul `/api/vod-stream` din Vite (cu suport `season || s` și `episode || e`) atunci când `result.ok || result.embedUrl`.
  2. **Player TV / Frontend ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [smartTvLampaHelpers.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/smartTvLampaHelpers.ts), [iedemVodService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/iedemVodService.ts)):**
     - Adăugat `шоу\s+воли` în `isRussianTvShowItem` și actualizat `Шоу Воли (ТНТ)` la `seasonsCount: 4`, ascunzând episoadele fantomă KP S1 39..80 prin `isSyntheticVkShow`.
     - Deblocat loader-ul infinit `<FilmioStartupLoader />` când `resolvedDirectStream?.embedUrl` este disponibil, adăugate atribute `key` per sezon/episod pe `<iframe>`-urile VOD și blocată căutarea duplicată FileList în engleză (`if (isForeignVod && isLocalHomeServer())`) pe itemii rusești îmbogățiți din Kinopoisk.
  3. **Motor LAN Kinozal/Rutor ([filelistServer.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/server/filelistServer.ts)):**
     - Recunoaștere calitate cu litera chirilică `р` (`1080р`, `2160р`, `720р` -> `'1080p Full HD'` etc.), căutare Rutor cat. 6 sortată după dată (`/0/`) + `[04x26]` / `[04х26]`, delimitare între episoade individuale și pachete de sezon în `handleFileListRequest`, și returnare `-1` / `{ ok: false }` în `selectBestVideoFileIndex` când episodul cerut depășește numărul de fișiere din pachet.
  4. **Service Worker Cache:** Actualizat `CACHE_NAME` la `'aether-radio-v40'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** La selecția oricărui alt sezon/episod din `Шоу Воли` sau alte emisiuni rusești, aplicația cădea silențios pe sezonul 1 episodul 1 din cauza paginării limitate Rutube, fallback-urilor pe primul element, indexării aplatizate din Alloha VIP, poluării catalogului de sezoane iEdem, blocajului loader-ului peste iframe și selecției eronate de pachete torrent `S01`.
- **Fișiere modificate:** `netlify/functions/vod-stream.mjs`, `vite.config.ts`, `src/server/filelistServer.ts`, `src/views/SmartTvLampaViewCore.tsx`, `src/views/smartTvLampaHelpers.ts`, `src/services/iedemVodService.ts`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 16:21 — Rafinare Mini-Player Muzică din Header: Eliminare Linie de Jos & Bară Centrată cu Timp Parcurs / Rămas (`SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  - Eliminată linia subțire lipită pe marginea inferioară a capsulei din header ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)), care se tăia peste bordura rotunjită.
  - Adăugată între titlu/artist și controalele `⏮ ⏯ ⏭ ✕` o bară interactivă de progres centrată vertical (`#60a5fa`, `handleSeekMusic` la click, `tabIndex={-1}` pentru a nu bloca navigarea D-pad pe telecomandă) încadrată de **timpul parcurs** (stânga, `M:SS`) și **timpul rămas** (dreapta, `-M:SS`), plus fallback compact pe ferestre inguste `sm`.
  - Aliniate ambele capsule mini-player (Muzică & Radio) la fundalul Navy dark-glass `bg-[#0e121b]/90 hover:bg-[#141926]/95` și `text-[#94a3b8]`.
  - Actualizat `CACHE_NAME` la `'aether-radio-v39'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** La cererea utilizatorului, pentru afișarea clară a progresului audio (timp parcurs + timp rămas) fără bara tăiată de jos.
- **Fișiere modificate:** `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 16:17 — Aliniere Completă Suprafețe, Carduri, Bare & Texte din Muzică pe Paleta Navy / Tahoe-Glass din Sidebar & Header (`SmartTvMusicSpotifySection.tsx`, `spotifyMusicPremiumViews.tsx`, `SmartTvLampaViewCore.tsx`, `SmartTvCatalogSections.tsx`, `index.css`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Eliminare completă fundaluri și texte gri-cărbune / nuanțe reziduale Spotify ([SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx), [spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx)):**
     - Înlocuite toate suprafețele gri (`#121212`, `#181818`, `#1f1f1f`, `#232329`, `#242424`, `#242428`, `#282828`, `#2a2a2a`, `#09090b`, `#101014`, `#1e1e22`) și textele calde `#a7a7a7` / `#b3b3b3` / `zinc-*` cu paleta unitară **Navy / Tahoe-Glass** identică cu Sidebar-ul (`tahoe-glass`, `#080b12`, `#0e121b`, `#141926`, `#161f30`, `#94a3b8` / `slate-*`).
     - Eliminat și restul de palete lime/mov/roz/portocaliu (`#bef264`/`#3f6212`, `#a78bfa`/`#4c1d95`, `from-purple-600/35`, `from-indigo-700/35`, `from-rose-600/35`, `from-amber-600/35`) din cardurile de artiști, posturi și gradientele de playlist, uniformizându-le pe nuanțe Navy / Albastru Safir (`#172554`, `#1e3a8a`, `#2563eb`, `#3b82f6`, `#60a5fa`).
  2. **Container rădăcină, căutare Radio & temă Ambient ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx), [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx), [index.css](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/index.css)):**
     - Schimbat fundalul rădăcină al aplicației din `#181818` în `#080b12`, bara de căutare Radio în `#0e121b` și extins suportul `[data-tv-theme="ambient"]` pe noile clase `#080b12` / `#0e121b` / `#141926`.
  3. **Cache Service Worker:** Actualizat `CACHE_NAME` la `'aether-radio-v38'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Pentru ca întreaga secțiune Muzică (bara de sus, filtrele, hero bannerul, tabelele de piese, cardurile și playerul de jos) să aibă exact aceeași cromatică Navy / Tahoe-Glass ca Sidebar-ul și Header-ul Filmio.
- **Fișiere modificate:** `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/index.css`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 16:07 — Sincronizare Autoritară a Conturilor pe Toate Dispozitivele & Curățare Automată Profile Fantomă (`deviceContinuityService.ts`, `CrossDeviceHandoffModal.tsx`, `SmartTvLampaViewCore.tsx`, `vite.config.ts`, `tv-sync.mjs`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  1. **Listă autoritară de server & curățare automată a fantomelor (`Cont 7`) ([deviceContinuityService.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/services/deviceContinuityService.ts)):**
     - Adăugate `sortCanonicalSharedProfiles` și `reconcileAuthoritativeProfiles` pentru a alinia determinist cele 6 conturi oficiale (`JEKA`, `Emma`, `Family`, `Guest`, `Test`, `Kids`) pe toate dispozitivele (Sony TV, Mac, iPhone, iPad) atât pe LAN cât și pe Cloud.
     - Rescris `syncSharedProfilesFromServer()` să trateze răspunsul `/api/tv-profiles` ca sursă 100% autoritară: elimină imediat orice cont local fantomă (precum `Cont 7`), îi șterge cheile orfane din `localStorage`/`sessionStorage`, oprește complet re-trimiterea prin `POST` a profilelor locale fantomă către server și resetează profilul activ pe `p1` dacă dispozitivul era blocat pe un cont șters.
     - Adăugată protecție anti-race (`inFlightProfileSavePromise` + `profileSaveEpoch`) și header `X-Replace-Profiles` la `saveSharedProfiles`.
  2. **Prevenire creare accidentală `Cont 7` & re-sync instant ([CrossDeviceHandoffModal.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/CrossDeviceHandoffModal.tsx), [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)):**
     - Blocat salvarea unui profil nou cu nume gol (fără generare automată `Cont 7` la dublu-OK din telecomandă).
     - Re-sincronizare automată din server la deschiderea modalului de conturi și la revenirea în aplicație (`focus` / `visibilitychange`, throttle `60s`).
  3. **Suport server `X-Replace-Profiles` ([vite.config.ts](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/vite.config.ts), [tv-sync.mjs](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/netlify/functions/tv-sync.mjs)):**
     - Suport explicit pentru înlocuirea listei de profiluri la ștergerile explicite (`allowShrink: true`) atât pe serverul LAN cât și pe Cloud.
  4. **Cache Service Worker:** Actualizat `CACHE_NAME` la `'aether-radio-v37'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Pentru ca fiecare dispozitiv conectat (Sony TV, telefon, tabletă, laptop) să afișeze exact aceleași conturi oficiale și să curețe automat orice cont fantomă rămas în memoria TV-ului.
- **Fișiere modificate:** `src/services/deviceContinuityService.ts`, `src/components/tv/CrossDeviceHandoffModal.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `vite.config.ts`, `netlify/functions/tv-sync.mjs`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 15:55 — Unificare Paletă Vizuală Muzică, Studio & Radio pe Tema Navy / Albastru Safir a Site-ului (`spotifyMusicPremiumViews.tsx`, `SmartTvMusicSpotifySection.tsx`, `SmartTvCatalogSections.tsx`, `SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  - Eliminate toate accentele verde Spotify (`#1ed760`, `#1db954`, `emerald-*`, `#18221e`, `#064e3b`, `#047857`, `#0d1f18`) din [spotifyMusicPremiumViews.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/spotifyMusicPremiumViews.tsx), [SmartTvMusicSpotifySection.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvMusicSpotifySection.tsx) și [SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx) (`Studio Piesă`, `Radio Piesă`, `Biografie & Bibliografie`, `Melodii îndrăgite`, carduri albume/artiști, badge `OfflineDownloadedBadgeIcon` și card `Muzică Descărcată Offline`), înlocuindu-le integral cu paleta **Navy / Albastru Safir** a site-ului (`#0b0f19`, `#0f1d3a`, `#111622`, `#172554`, `#1e3a8a`, `#2563eb`, `#3b82f6`, `#60a5fa`, `#93c5fd`) și contrast curat `text-white` pe butoane `#2563eb`.
  - Aliniat și egalizatorul Radio din [SmartTvCatalogSections.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/components/tv/SmartTvCatalogSections.tsx) la gradientul `#93c5fd -> #3b82f6 -> #1e3a8a`.
  - Actualizat `CACHE_NAME` la `'aether-radio-v36'` în [sw.js](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/public/sw.js) și [index.html](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/index.html).
- **De ce:** Pentru coerență vizuală 100% cu tema Navy a platformei Filmio, fără verde implicit Spotify.
- **Fișiere modificate:** `src/components/tv/spotifyMusicPremiumViews.tsx`, `src/components/tv/SmartTvMusicSpotifySection.tsx`, `src/components/tv/SmartTvCatalogSections.tsx`, `src/views/SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`, `.agents/CHANGELOG.md`.

---

### 2026-11-17 15:47 — Redesign Mini-Player Audio & Radio din Header în Stil Dark-Glass Apple Music (`SmartTvLampaViewCore.tsx`, `public/sw.js`, `index.html`)
- **Autor:** Antigravity
- **Ce s-a făcut:**
  - Înlocuită capsula albastră împărțită cu linii verticale și copertă rotativă din header ([SmartTvLampaViewCore.tsx](file:///Users/eugeniucazmal/Downloads/dev_office/radio%201/src/views/SmartTvLampaViewCore.tsx)) cu o capsulă uniformă dark liquid-glass (`h-9 sm:h-[38px]`, `bg-white/[0.06] border-white/[0.12] backdrop-blur-2xl`), copertă pătrată cu colțuri rotunjite (`rounded-[7px]`), titlu + artist pe 2 rânduri curate, controale circulare discrete `⏮ ⏯ ⏭ ✕` fără linii verticale și bară subțire de progres (`2px`) la baza capsulei pentru muzică.
  - Aliniat și mini-playerul Radio din header la același stil uniform dark-glass.
... [truncated for diff preview]