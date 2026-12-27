# Media provider catalog

A ground-truth catalog of every external system this app can talk to, one entry per
`MetadataProviderType` ([`server/database/schema.ts`](ref:path:server/database/schema.ts)). For each:
what it is, which role(s) it plays in the shipped role model
([`docs/architecture/provider-roles-and-identity.md`](ref:path:docs/architecture/provider-roles-and-identity.md),
[`actuator-task-ownership.md`](ref:path:docs/architecture/actuator-task-ownership.md)), what its connection
class actually implements today, and whether that capability is wired into the media-item pipeline
(the facts it reports and the rules that read them) or just sits unused. This is a survey of what
exists, not a design.

Every provider authenticates via the single `apiKey` column on `metadata_provider`
([`server/database/schema.ts`](ref:path:server/database/schema.ts)) — a per-instance credential string,
never printed here. There is no OAuth flow anywhere in `providers/connections/`; "auth" below just names
what that string represents for the given system (API key, access token) and, for TVMaze, that there is
none.

## Failed calls and the owner's keys

A connection makes every call through one client,
[`ProviderClient`](ref:path:server/modules/providers/connections/providerClient.ts), which the base
[`baseProviderConnection.ts`](ref:path:server/modules/providers/connections/baseProviderConnection.ts)
builds at the stored address. A call is awaited, or read with `.json<T>()`; connections read nothing
else. Either way the client reads the answer once, so an answer that isn't the provider's API fails
the same way whether the caller reads it or not. A caller can pass `notFoundIsAnswer`: a 404 is then
the provider saying the thing isn't there, the call succeeds, `json` reads it as null, and nothing is
recorded. The deletes in Plex, Jellyfin, Radarr and Sonarr use it, so deleting something already gone
counts as done (a run plans against the library copy). Three jobs stay apart:

1. **Making the call.** The client builds the request, sends it and reads the answer through the HTTP
   library, whose timeout (`CALL_TIMEOUT_MS`) applies as it is. So do its retries, with one limit: a
   429, 503 or 413 that asks Warden to wait more than 30 seconds before the next try is not retried,
   and the call fails at once with that answer. Radarr's `getMovies` and Sonarr's `getSeries` pass
   `wholeLibrary`, which gives the answer 2 minutes to start (`LIBRARY_TIMEOUT_MS`): each service
   builds its whole library before it answers, and offers no paging. The library's timeout
   ends when the answer starts, so reading the answer has its own `CALL_TIMEOUT_MS`, restarted with
   every piece of the answer that arrives: a long answer that keeps arriving is never a failure.
   The one reader of an answer's pieces (`piecesOf`) owns that limit; on silence it aborts the request.
   A call that ends in an error answer, including each failed attempt the library retries and a 404
   taken as the answer, cancels that answer's body without reading it (nothing of it is kept or
   logged), which closes its connection. The library's error hook does this; recognition doesn't use
   it, because it misses timeouts.
2. **Recognising what happened.** A failure at any step goes to `recognise`
   ([`providerCallFailure.ts`](ref:path:server/modules/providers/connections/providerCallFailure.ts))
   with the step it happened at: sending (building the request and waiting for the answer to start)
   or reading. Only the network's own error is `unreachable` (sending) or `answerCutOff` (reading): the
   HTTP library's `TypeError` with its fixed message for that step (`fetch failed`, `terminated`),
   whose cause carries a network code. An error with a Node code of its own (`ERR_*`, such as
   `ERR_INVALID_URL`), or any other error, at any step, is `unexpected`. A saved address or key a call could not use never reaches here: it is refused when
   entered ([`providerInput.ts`](ref:path:server/modules/providers/providerInput.ts)), so a request
   that can't be built can only be a Warden fault.
3. **Recording it.** Recognition answers with one kind of `ProviderCallFailure`. The kind owns the
   owner's message, under the provider's own name, and its logged details. The connection writes one
   log line per failed call, after retries: the provider, the method, the path without its query
   (left out when the address can't be parsed), the message and the kind's details.

| Kind (`kind` in the log) | What happened | Message | Logged details |
|---|---|---|---|
| `keyRefused` | 401 or 403 | `<name> refused this API key` | `status` |
| `errorAnswer` | any other error answer | `<name> answered with an error (<status>)` | `status` |
| `noAnswerInTime` | the provider sends nothing for `CALL_TIMEOUT_MS`, before its answer starts or between pieces of it | `<name> took too long to answer` | none |
| `unreachable` | nothing answered at the address (the network's error, with its code) | `Couldn't reach <name> at this address` | `cause`: the network's code, such as `ECONNREFUSED` |
| `answerCutOff` | the answer started, then the connection dropped | `<name> stopped answering partway through. Try again.` | `cause`: the network's code |
| `unreadableAnswer` | an answer that isn't JSON (empty is fine) | `<name> answered with something that isn't its API` | `contentType` that came back |
| `unexpected` | anything not above, such as a request Warden could not build | `Something unexpected went wrong calling <name>.` | `errorName`: the error's class name |

A provider's address and API key are checked when the owner enters them
([`providerInput.ts`](ref:path:server/modules/providers/providerInput.ts)): `ProviderSettingsService`
on create and update, `probeConnection` on test (a saved provider's stored key and address included).
The owner enters the parts of a service address, not the address: the scheme (`http` or `https`), the
machine, a port and a URL base. `addressOf` checks each part and returns the address Warden stores
and calls: `scheme://machine[:port][/urlBase]` plus the type's API path. It trims the machine and the
URL base, writes the URL base with one leading slash and none trailing (`radarr`, `/radarr/` and
` /radarr ` are all `/radarr`; empty is none), and puts an IPv6 machine in brackets. It refuses, with
a message that says what to fix, an empty machine, a machine that holds a scheme, port, path or login
(a bare IPv6 address is still a machine), and a port that is not a whole number from 1 to 65535. A
hosted type (a catalogue entry with `defaultUrl`: TMDB, OMDB, TVmaze) takes no parts and is at its
fixed address. The same text is checked, saved, tested and called, and a saved provider's test is
kept only when it tests that stored address. `partsOf` reads a saved address back into parts (the
text without the API path, as scheme, machine, port and URL base), which every provider the API
returns carries as `address` beside its `url`; a hosted type, or a saved address `addressOf` could not
have built, has `address: null` and keeps its `url`. The stored `url` column is unchanged. The
add-provider form and the provider card enter the parts in four fields (scheme, machine, port, URL
base: [`ServiceAddressFields`](ref:path:src/components/ServiceAddressFields/index.tsx)) and send them
as `address`, leaving out an empty port and an empty URL base; they never join or split an address.
The port starts as the type's `defaultPort` and can be cleared, and a port sent as empty text is no
port. The card fills its edit fields from the provider's `address`; when that is `null` for a
self-hosted type, it shows the saved `url` as read-only text above empty fields, and saving needs
parts. A hosted type shows no address fields and sends no address. The card tests a saved provider by
its `id` and its `address` parts. A refusal from `addressOf` shows in the form in the words the server
sent.
A key a request header can't carry
(checked as the HTTP library builds a header, for every service whether it sends its key in a header
or the address) is refused with a message that says what to fix, and nothing is saved or called.
Addresses and keys saved before this check are not re-checked; testing one reports the refusal.

No kind holds anything from the request (no address, settings or response), because Radarr, Sonarr,
Tautulli, TMDB and OMDB take their key in the address, and the library's own building errors repeat
the address, any password in it, or the key. Refresh records, run errors and the
connection test all show the failure's message.

As a second guard, the logger writes every saved API key as `***` in every line, whatever the call site
logged ([`logger.ts`](ref:path:server/kernel/logger.ts), `keepOutOfLogs`). The provider settings tell
it the saved keys at server start and whenever a key is saved
([`providerSettingsService.ts`](ref:path:server/modules/providers/providerSettingsService.ts),
`keepSavedKeysOutOfLogs`).

## Radarr

**What it is:** movie library manager/downloader — the movie catalog owner.

**Role:** `MediaSource` (movie) + `MediaActuator`. `RadarrProvider` declares `source: 'movie'` in its
`catalogueEntry` and implements `MovieSource`
([`server/modules/providers/roles.ts`](ref:path:server/modules/providers/roles.ts)), so `SOURCE_OWNER`
names Radarr the sole owner of the movie catalog; any number of active instances may run at once.

**Auth:** API key (`?apikey=` query param).

**What the app can pull today** ([`connections/radarrProvider.ts`](ref:path:server/modules/providers/connections/radarrProvider.ts)):
`getMovies()`, `getProfiles()`, `getRootFolders()`, `getTags()`. Every actuator
task is real (calls Radarr's API): `unmonitorMovies()`, `triggerMoviesSearch()`, `deleteMovies()`,
`deleteMoviesKeepFiles()`, `changeQualityProfile()`, `applyTag()` (add/remove), `refreshMovies()`,
`rescanMovies()`, `renameMovies()`, `refreshCollections()` (the last is instance-wide — Radarr's
`RefreshCollections` command has no per-movie scope, so its task ignores the selected ids and fires
once). None are modelled-only. Rescan sends one `RescanMovie` command per movie, because Radarr reads one `movieId` from it; without that field Radarr scans the whole library.

**Wired into the media-item pipeline?** Yes — as `MediaSource`. Radarr's own fields (`genres`,
`imdbRating`, `tags`, `qualityProfileId`, `certification`, `movieFileCount`, `releaseGroups`,
`inCinemasDate`, `physicalReleaseDate`, `digitalReleaseDate`, `collectionName`, `isAvailable`,
`radarrStatus`, etc.) are normalized directly onto `NormalizedMovie` by
[`normalizeMedia.ts`](ref:path:server/modules/media/normalizeMedia.ts) and gated straight into
`ruleRegistry.ts` — no enrichment step needed for source-owned data. A record's ratings are read
through [`contract/ratings.ts`](ref:path:contract/ratings.ts) (`ratingsOf`), the one reader shared with
the Media page's ratings panel: `imdbRating` is its IMDb entry, and an unrated entry (value 0 with no
votes) leaves it undefined. Sonarr's `communityRating` is read the same way.

## Sonarr

**What it is:** TV series library manager/downloader — the series catalog owner.

**Role:** `MediaSource` (series) + `MediaActuator`, symmetric to Radarr: it declares
`source: 'series'` and implements `SeriesSource`.

**Auth:** API key (`?apikey=` query param).

**What the app can pull today** ([`connections/sonarrProvider.ts`](ref:path:server/modules/providers/connections/sonarrProvider.ts)):
`getSeries()`, `getProfiles()`, `getLanguageProfiles()`, `getRootFolders()`, `getTags()`. Every actuator task is real (calls Sonarr's API): `unmonitorSeries()`,
`triggerSeriesSearch()`, `deleteSeries()`, `deleteSeriesKeepFiles()`, `changeQualityProfile()`,
`applyTag()` (add/remove), `refreshSeries()`, `rescanSeries()`, `renameSeries()`. None are
modelled-only. Rescan sends one `RescanSeries` command per series, because Sonarr reads one `seriesId` from it; without that field Sonarr scans the whole library. `moveSeries` and `changeLanguageProfile` are deliberately not built as tasks, because each needs a
parameter (target root folder; target language profile id) that is not declared yet,
the same reason Radarr's `moveMovie` is not built.

**Wired into the media-item pipeline?** Yes — as `MediaSource`. Sonarr's fields (`genres`, `network`,
`seriesType`, `communityRating`, `episodePercentage`, `lastAiredAt`, `hasFile` (derived from
`statistics.episodeFileCount > 0`), `path`, `images`, `nextAiring`, `seasonCount`, `episodeFileCount`,
`episodeCount`/`totalEpisodeCount`, `languageProfileId`, etc.) normalize onto `NormalizedSeries`
([`normalizeMedia.ts`](ref:path:server/modules/media/normalizeMedia.ts)) and are gated directly into
`ruleRegistry.ts`. `_sourceIds.imdb`/`_sourceIds.tvmaze` are also populated (identity fields, not
enrichment data), closing the asymmetry with `NormalizedMovie._sourceIds.imdb`. Language profiles are a
Sonarr-only concept with no Radarr equivalent — `getLanguageProfiles()` backs the `languageProfileIds`
filter rule, whose options the rules answer reads from each instance's stored list, independent of
the not-yet-built `changeLanguageProfile` task.

## The paged read

[`readPaged`](ref:path:server/modules/providers/connections/pagedRead.ts) is how a provider reads one whole list from a service: Plex section items, Jellyfin items, Seerr requests and issues, and Tautulli history and delete lookups. Radarr and Sonarr answer their lists in one request and do not use it.

- The provider supplies a page size, a fetch of one [service page](ref:label:ServicePage) (its items and the total the service reports) and the key of an item.
- It reads until it holds the total. Each request after the first starts one item early, so the first item answered must be the last one already held (overlap by one item). A different one means the list shifted while it was read.
- A shifted list is read again from the start, up to three tries, then the read fails with no partial list.
- It fails at once when a page holds no valid total or an item has no key.

## Tautulli

Tautulli names only the titles it holds a completed play of. Its silence about a title is not an answer
of zero plays: a title it does not name is unknown to it, so a 0 from here cannot hide the plays Plex
counts, since Tautulli outranks Plex for play count.

**What it is:** Plex watch-history/statistics tracker.

**Role:** fact reporter (`providerKind: 'watchHistory'`) + `MediaActuator`. It declares
`addressedBy: 'plexRatingKey'`: it addresses titles, and its answers are matched, by the Plex column
without being the media server for it.

**Auth:** API key (`?apikey=` query param, plus a `cmd=` command dispatch through a single `api/v2`
endpoint).

**What the app can pull today** ([`connections/tautulliProvider.ts`](ref:path:server/modules/providers/connections/tautulliProvider.ts)):
`getHistory()` (every stored row, through the [paged read](ref:label:readPaged()), 1000 at a time, keyed by `row_id`). Tautulli is asked for stored history only (`include_activity=0`), so a stream still playing is never in the answer. History rows leave the provider with `rating_key`/`grandparent_rating_key`
as text: Tautulli sends them as numbers, and every other Plex key in Warden is text, so a numeric
key would never match a Plex item.

**Actuator task:** `deleteWatchHistory` only. It looks each Plex key up as `rating_key` and
`grandparent_rating_key` with `grouping: 0`, because by default Tautulli merges the sessions of
one viewing (paused, resumed later) into one row that carries a single id; deleting those rows
would leave the other sessions behind. The lookups read through the paged read as well; every row
they return is stored, so each has a `row_id`.

**Wired into the media-item pipeline?** Yes. It declares `facts: { reports: ['playCount',
'lastWatchedAt', 'viewerPlays'] }`, and its `readReportedFacts` translates the history into play
count and last watched by rating key. `viewerPlays` is each viewer's completed views, keyed by
Tautulli's user id so a rename keeps one viewer; it is read by theme scoring in
[`themeScores.ts`](ref:path:server/modules/additions/themeScores.ts). As a watch-history tracker
it ranks before a media server for play count and last watched (`REPORTED_FACT_PRECEDENCE`), which are
read by the `watched` and `lastWatchedDaysAgo` rules.

**What counts as a view.** History is read grouped (Tautulli's default), so one row is one viewing
however many sessions it took. Only rows with `watched_status === 1` count — the viewing passed
Tautulli's watched threshold (its setting, default 85%; Plex's own default is 90%), the level at
which Plex would mark it watched. Partial plays (`0`, `0.25`, `0.5`, `0.75`) and rows with no id are
ignored. `lastWatchedAt` is the `stopped` time (Unix seconds) of the latest counted viewing; Tautulli
also sends `date`/`started` (when it began), which are not used. An episode's views count toward
its show (`grandparent_rating_key`), which is what a series is matched by.

## Plex

**What it is:** media server — the thing users actually watch on.

**Role:** fact reporter (a media server) + `MediaActuator`. Explicitly *not* `MediaSource` today —
"media servers cannot own" is a documented limitation in `provider-roles-and-identity.md`; Plex only
reports facts about Radarr/Sonarr-owned titles, matched by `plexRatingKey`. It declares `mediaServer: 'plexRatingKey'` and
implements `PlexLinks`, the item list the catalog refresh links titles from. Its links belong to the active
Plex: they clear when that Plex is pointed at another server or another Plex becomes the active one, and
they are not used until the next refresh reads them again.

**Auth:** access token (`X-Plex-Token` header). Separate token validation against `plex.tv` lives in
`PlexService`, not this connection class.

**What the app can pull today** ([`connections/plexProvider.ts`](ref:path:server/modules/providers/connections/plexProvider.ts)):
`getLibraries()` (one answer: it lists sections, not titles), `getLibraryContents(libraryKey)` (a section's items, oldest first, through the [paged read](ref:label:readPaged())), `getAllItems()` (every library's items, reading one library at a time). Actuator
tasks (`deleteFromLibrary`, `refreshMetadata`, `markPlayed`, `markUnplayed`) each call Plex's API.

**Wired into the media-item pipeline?** Yes. Its `facts` declaration lists play count, last watched,
`addedToMediaServerAt` (its library-added time), studio, runtime, the primary file's details
(`fileSizeBytes`, `fileContainer`, `videoCodec`, `audioCodec`, `fileResolution`), release date and
labels; `readReportedFacts` translates `getAllItems()` into them by rating key. A watch-history tracker
outranks it for play count and last watched; between Plex and Jellyfin the first connected wins per
title. Also stamped onto `media_identity` groups by the catalog refresh (`runForPlex`) for
`plexRatingKey` matching, by the rule in the "Links" bullet of
[provider roles and identity](provider-roles-and-identity.md) — never inserts a group of its own.

## Jellyfin

**What it is:** alternative media server (Plex analog).

**Role:** fact reporter (a media server) + `MediaActuator`. Explicitly *not* `MediaSource`, same "media
servers cannot own" limitation as Plex — Jellyfin only reports facts about Radarr/Sonarr-owned titles,
matched by `jellyfinItemId` (stamped by the catalog refresh's `runForJellyfin` pass, by the rule in the
"Links" bullet of [provider roles and identity](provider-roles-and-identity.md)). It declares
`mediaServer: 'jellyfinItemId'` and implements `JellyfinLinks`. Its links belong to the active Jellyfin and
clear when that Jellyfin is pointed at another server or user, or another Jellyfin becomes the active one.

**Auth:** access token (`X-Emby-Authorization` header) plus a configured `userId` setting (today's model —
one Jellyfin user per configured instance, not full multi-user).

**What the app can pull today** ([`connections/jellyfinProvider.ts`](ref:path:server/modules/providers/connections/jellyfinProvider.ts)):
`getAllItems()` (user-scoped `Users/{userId}/Items`,
so the response carries per-user `UserData` — `IsFavorite`/`PlayCount`/`LastPlayedDate`/`Played`),
and `getCollections()` (the `BoxSet` items the same user can see, by id and name).
Actuator tasks (`deleteItem`, `refreshMetadata`, `markPlayed`, `markUnplayed`, `addToCollection`,
`removeFromCollection`) are all real, bound to Jellyfin's API.

**Wired into the media-item pipeline?** Yes. Its `facts` declaration lists the same facts as Plex plus
`isFavorite`; `readReportedFacts` translates `getAllItems()` by item id: play count (one play for an item
marked played with no count), last watched, `addedToMediaServerAt` (`DateCreated`), studio, runtime
(`RunTimeTicks` ÷ 10,000 ÷ 60,000), the primary file's details from `MediaSources`/`MediaStreams` with a
resolution tier from the video height, release date (`PremiereDate`), labels (`Tags`) and favourite
(`UserData.IsFavorite`). A watch-history tracker outranks it for play count and last watched; between
Plex and Jellyfin the first connected wins per title. `genres`/`certification` are catalog facts of the
source and are not reported by Jellyfin.

## Seerr

Seerr answers for every title it was asked about: its issue list gives "has issue" or "no issue", and a
title with a request also has that request's status. A title with neither, asked about, is "no issue",
so an automation that uses request or issue conditions is not left with almost the whole library unknown.
A failed read of either list answers nothing.

**What it is:** media request/discovery front-end that sits in front of Radarr/Sonarr. Seerr is
Overseerr's API-compatible successor, so one provider type (`SEERR`) and one connection class serve a
Seerr server and an Overseerr server alike; there is no separate Overseerr type.

**Role:** fact reporter (`providerKind: 'requestManager'`) and title finder (`titleFinder: true`). No
`MediaActuator` implementation — `SeerrProvider` does not implement `MediaActuator` or declare `tasks()`.

**Auth:** API key (`X-Api-Key` header).

**What the app can pull today** ([`connections/seerrProvider.ts`](ref:path:server/modules/providers/connections/seerrProvider.ts)):
`getRequests()` and `getIssues()` (each read through the [paged read](ref:label:readPaged()) in Seerr's own order, keyed by `id`).

As the title finder it makes three calls: `findTheme` (`api/v1/search/keyword`, matched on the exact
name), `findTitles` (`api/v1/discover/movies` or `discover/tv` with the theme's id, at least 200 votes,
most-voted first, first page) and `themesOf` (`api/v1/movie/<id>` or `tv/<id>`, its keyword names). The
theme search is TMDB's own keyword search, passed on by Seerr. No viewer or library data is sent: the
finder receives only a theme name, a theme id or a title's TMDB id.

**Wired into the media-item pipeline?** Yes. It declares `facts: { reports: ['requestStatus',
'hasIssue'], matchedBy: 'tmdbId' }`; `readReportedFacts` reads `getRequests()` and `getIssues()` into
request status and whether any issue exists, keyed by TMDB id. The newest request by `createdAt` sets a title's status, whatever order Seerr answers in. Read by the `requestStatus` and
`hasIssue` rules.

The request status is in Warden's words, translated from Seerr's number as the answer is read: 1
`pending`, 2 `approved`, 3 `declined`, 4 `failed`, 5 `completed` (`RequestStatuses` in
[`contract/schemas.ts`](ref:path:contract/schemas.ts)). A number outside those five fails the whole
read and names the number, since a status read as another could change which titles an automation
removes. Overseerr v1.34.0 and older never send 5, so finished requests stay `approved` there.
[`ProviderFactory`](ref:path:server/modules/providers/providerFactory.ts) builds it for the `SEERR` type, and
the connection probe checks `/api/v1/status`. The tests mock both an Overseerr server and a Seerr server; behaviour against a live Seerr
server is not yet verified.

## TMDB (The Movie Database)

**What it is:** general-purpose movie/TV metadata and ratings service.

**Role:** fact reporter (`providerKind: 'metadata'`). No `MediaActuator` — read-only metadata source.

**Auth:** API key (`api_key` query param).

**What the app can pull today** ([`connections/tmdbProvider.ts`](ref:path:server/modules/providers/connections/tmdbProvider.ts)):
`getStatus(tmdbId)`, `getMovieDetailsEnriched`/`getTvDetailsEnriched` (certification, keywords,
collection, spoken languages, origin country), and `getMovieWatchProviders`/`getTvWatchProviders`
(streaming-service flags for a region).

**Wired into the media-item pipeline?** Partially. It declares `facts: { reports: ['productionStatus'],
matchedBy: 'tmdbId' }`; `readReportedFacts` calls `getStatus(tmdbId)` once for each TMDB id it is asked
about. `getStatus` answers a failed call as no status, so an outage would read as titles without one;
that must change before the type is offered. The `productionStatus` rule reads it and is deferred with the type. The larger enriched-details
and watch-providers surface is implemented but has no consumer, and nothing reads TMDB's
`vote_average` as a rating. `TmdbService`'s trending-backdrops feature
([`server/modules/providers/tmdbService.ts`](ref:path:server/modules/providers/tmdbService.ts),
unrelated background-image fetching) calls TMDB on its own.

## OMDB (Open Movie Database)

**What it is:** IMDB-backed ratings/metadata lookup service (also aggregates Rotten Tomatoes and
Metacritic scores).

**Role:** inert. `OmdbProvider` implements none of `MediaSource`, `FactReporter` or `MediaActuator`.
It is the connection `ProviderFactory` builds for the type, and it carries only what the base
connection gives every provider.

**Auth:** API key (`apikey` query param).

**What the app can pull today** ([`connections/omdbProvider.ts`](ref:path:server/modules/providers/connections/omdbProvider.ts)):
nothing. The type is deferred and has no consumer. Per-source ratings would need an identity-keyed
store before OMDb has anything to feed, since a title search is ambiguous.

**Wired into the media-item pipeline?** No. It declares no facts.

## TVMaze

**What it is:** free, keyless public TV-show metadata/ratings API.

**Role:** inert toward the media pipeline today — `TvMazeProvider` implements none of `MediaSource`/
`FactReporter`/`MediaActuator`.

**Auth:** none. `ProviderFactory.tvMazeLookup()`
([`server/modules/providers/providerFactory.ts`](ref:path:server/modules/providers/providerFactory.ts))
constructs it, typed as the `TitleLookup` role, against its own catalogue entry's `defaultUrl`, the
public `https://api.tvmaze.com` base, with `apiKey: null` — no `metadata_provider` row is required to
use it. Its connection test resolves without a call.

**What the app can pull today** ([`connections/tvmazeProvider.ts`](ref:path:server/modules/providers/connections/tvmazeProvider.ts)):
`lookupByTvdbId(tvdbId)`, which resolves a TVmaze show id from a TheTVDB id, or no
match when TVmaze answers 404. Any other failure stops the lookups for the rest of that catalog refresh,
which goes on without them.

**Wired into the media-item pipeline?** No. It declares no facts; the `network` rule reads Sonarr's
catalog record. TVmaze's show endpoint returns per-show `network` data, but `network` is a catalog fact,
so reporting it would first need an owner decision on source-versus-reporter precedence.

## Summary table

**Offered** means the type can be configured: it is served by `GET /api/providers/types` and accepted by
provider create and the connection test. The other types are declared deferred in
[`contract/scope.ts`](ref:path:contract/scope.ts); their code stays compiled and tested, and no API path
reaches them.

| Provider | Role(s) | Wired into media-item pipeline? | Offered? |
|---|---|---|---|
| Radarr | MediaSource (movie), MediaActuator | Yes — source fields direct to `ruleRegistry` | Yes |
| Sonarr | MediaSource (series), MediaActuator | Yes — source fields direct to `ruleRegistry` | Yes |
| Tautulli | Fact reporter (watch history), MediaActuator | Yes — play count, last watched | Yes |
| Plex | Fact reporter (media server), MediaActuator | Yes — its facts + identity stamping | Yes |
| Jellyfin | Fact reporter (media server), MediaActuator | Yes — its facts + identity stamping | Yes |
| Seerr | Fact reporter (request manager) | Yes — request status, has issue | Yes (the request manager) |
| TMDB | Fact reporter (metadata) | Partially — only production status; the enriched-details and watch-providers surface has no consumer | No |
| OMDB | inert | No — no consumer | No |
| TVMaze | inert | No — `network` data is real and buildable | No |

## Adding a fact a provider already exposes

This catalog is where to check which providers actually expose data today (and via which connection
method) before assuming a new fact is easy to add. A reported fact is a key in `ReportedFacts`, an entry
in the connection's `facts.reports`, its translation in that connection's `readReportedFacts`, a rule
that reads it and a seeded `enrichment_field` row. TMDB's enriched-details surface is implemented in its
connection class with no consumer, so reporting more of it is plausible future work, not a rebuild from
nothing.
