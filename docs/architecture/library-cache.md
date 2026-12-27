# Library cache: one copy of the library, served from memory

Warden answers every question about the owner's library from one copy: what the services said about
each title, stored in Warden's database by the scheduled refreshes. Features never read Radarr,
Sonarr, Plex, Jellyfin or the other fact reporters live. They read
[`LibraryCache`](ref:path:server/modules/media/libraryCache.ts), a singleton in the media module
(registered in [`media.registrations.ts`](ref:path:server/modules/media/media.registrations.ts)): the
in-memory copy of the library as last refreshed, loaded from the database. It adds nothing to what the
database holds except the library version: a rising number naming each load, stamped when the load
starts.

## Why one copy

Two copies of the library disagree. Before this design, features read Radarr and Sonarr live through
a 60-second cache while the identity job's stored grouping lagged an hour behind, so the Media page,
counts and runs each answered a slightly different question. With one copy, written only by the
refreshes and read only through this cache, every feature answers from the same data and says how
current it is. The cache keeps reads fast without database indexing, so the scheduled mass writes stay
simple.

## What the copy is

The refreshes write these tables (schema in
[`schema.ts`](ref:path:server/database/schema.ts)):

| Table | Holds | Written by |
|---|---|---|
| `media_item` + `media_item_payload` | each Radarr/Sonarr copy, its title group, and the provider's own record of it | the catalog refresh; marked removed by the provider settings service when its server changes |
| `media_identity` | each title, its ids in other services, and its Plex/Jellyfin links | the catalog refresh |
| `media_enrichment` | each fact about a title, per provider that reported it | the enrichment job; deleted by the provider settings service when its server changes |
| `provider_lists` | each instance's setup lists: Radarr and Sonarr tags, quality profiles, root folders and language profiles; Jellyfin collections | the catalog refresh; deleted by the provider settings service when its server changes |
| `provider_refresh` | when each kind of each provider's data last refreshed, and whether the latest attempt failed | both refreshes; deleted by the provider settings service when its server changes |

The refreshes and their rules (believing a successful answer, keeping data on failure) are described
in the provider roles and identity doc.

One run of either refresh attempts a failed read up to three times, waiting 1 minute and then 2
([`SystemTaskRunner`](ref:path:server/modules/system/systemTaskRunner.ts)). Each failure is recorded
as it happens, before the wait, so a destructive run that depends on that provider is skipped
meanwhile. A later attempt reads only what failed and may pass by itself (`mayPass`: no answer,
unreachable, cut off, 408, 429 or a 5xx); a refused key or an answer that can't be read waits for the
owner. When a catalog recovers, the media servers' links are read again too, so its new titles are
linked in the same run
([`RefreshAttempts`](ref:path:server/modules/providers/refreshAttempts.ts)). A run that still could
not refresh a provider fails and names it.

## What a load holds

A load reads, for active providers only:

- **Copies.** Every copy with a payload and not marked removed, each as a
  [`LibraryCopy`](ref:path:server/modules/media/libraryCache.ts): its `media_item` id, title group,
  instance, the provider's record, the title's media-server links, the normalised item the query
  engine reads, and the title and year its title group holds (the name a run item records, which
  the provider's record may have changed since). The item carries its title group (`_sourceIds.identity`), its Plex/Jellyfin ids and
  its facts, so evaluation reads nothing else. Each copy also carries `answeredBy`: the types of the
  active services that hold a stored fact about its title. A fact is unknown for a title when no service
  that supplies it is in that set, and a fact no service reports is never read as "no". Every copy of a
  title holds the same set.
- **Facts, one value each.** Facts are stored per provider. The load resolves them with
  [`resolveFacts`](ref:path:server/modules/media/enrichmentMerge.ts): where more than one active
  provider reported a fact about a title, the kind ranked first in `REPORTED_FACT_PRECEDENCE` wins and,
  between two of one kind, the first connected; a fact one provider reported is kept as reported.
- **Providers, refresh records and stored lists**, for the "As of" line, dependency checks and choice
  lists.

## Who reads it

Everything that shows or uses library data:

- **Browse** ([`media.procedures.ts`](ref:path:server/modules/media/media.procedures.ts)) lists the titles
  the query engine's `select` answers over the copies, one row per title.
- **Filter choices**: genres, networks, release groups and collection names from the stored records;
  studio, file details and labels from the stored facts; tags and profiles from the stored lists.
- **Query counts** ([`mediaQueries.procedures.ts`](ref:path:server/modules/mediaQueries/mediaQueries.procedures.ts))
  count the titles `select` answers.
- **Task parameter choices** ([`providers.procedures.ts`](ref:path:server/modules/providers/providers.procedures.ts))
  read stored lists through the type-only
  [`ProviderListsReader`](ref:path:server/modules/providers/providerListsReader.ts), which the cache
  implements and the container injects, so `providers` never imports `media`. One read returns an
  instance's lists together with its `lists` refresh record, so the choices and their time come from
  the same copy.
- **Runs, matches and the automation's check**
  ([`automationExecutor.ts`](ref:path:server/modules/automations/automationExecutor.ts)) plan on the
  copy as it stands, from one `select` and `leftOut` over every active instance's copies, and address titles by their
  linked ids. A run records the `media_item` ids it
  targeted, and the copy's freshness.

`contentOf(contentType)` hands each reader one content type's `copies` and the `records` saying how
current they are; the query engine judges those copies directly, so the cache hands out no other
view of them.

## Saying how current it is

[`recordsFor`](ref:path:server/modules/media/libraryCache.ts) picks the refresh records a view of a
content type answers from: the `catalog` and `lists` records of each active instance owning it, and
the `links` and `facts` records of every active media server and fact reporter (`reportsFacts`). A kind that never refreshed
appears with neither time, as not refreshed yet. Browse, query counts, an automation's matches and
its check (readiness) carry these records.

[`reporterReliability`](ref:path:server/modules/media/libraryCache.ts) is the one answer to whether a
reported fact's reporters can be relied on: for a rule and content type it gives, per active reporter
(`suppliersOf`), the refresh it cannot be relied on for — its own `facts`, or the `links` of every
active media server its answers are matched through — or none. A destructive run's gate and filter
readiness's `data-incomplete` both read it.
[`freshnessOf`](ref:path:contract/schemas.ts) turns them into one "As of" time, the stalest
successful refresh, so a view never claims fresher data than it has, plus the providers that failed or
never refreshed. The client shows that as one line,
[`AsOfLine`](ref:path:src/components/AsOfLine/index.tsx), on the Media page, the builder's counts, the
query list, an automation's matches and its Run Now confirmation, the System page and run history.

## When it reloads

There is no time-based expiry: the copy changes only when a refresh writes it, or when the provider settings service forgets what it read from a provider whose server changed. The cache clears on
`media:changed`, which the catalog refresh and the enrichment job send whenever they finish (success
or failure), and before each wait for a failed provider, and a media reset sends after deleting the copy. It also clears on `provider:changed`,
since a provider joining, changing or leaving changes which copies are active. A change of server clears it too, in the same save and before the saved key is given to the logger, so no read pairs the new address with what was read from the old one. The next read loads
again. A load in flight when the cache clears is not kept for later reads: `read` stores the promise of the
load it starts, and a clear drops it, so the next read starts a new load. A reader already awaiting
the older load still receives the older copy; its library version, lower than the newer load's, is
how a client tells the two apart. A failed load is not kept either.

User runs do not clear it. A run acts on the services, not on the copy, and the copy changes only
when a refresh reads the services again.

## Measured on the built read path

On a generated library of 10,000 movies across two Radarr instances (12,000 copies) and 3,000 series,
with payloads sized like real Radarr and Sonarr records (about 59 MB of JSON) and facts for every
title from three providers, a cold load took about 0.9 s and a warm browse page about 220 ms for
movies and 105 ms for series, on both an in-memory and a file database.
