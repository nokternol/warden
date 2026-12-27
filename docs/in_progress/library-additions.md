# Library additions: titles that match what viewers watch

**Status:** IN PROGRESS. S1 is being built ahead of the MVP's acceptance, by the owner's decision.
Until the MVP is accepted, `contract/scope.ts` hides its page, routes and job.

## Outcome

The owner opens one list of titles they do not hold, strongest match first. Each title says which of
the library's themes it matches, and each theme opens to the titles and views behind it. The owner
decides whether to add anything.

> **Disenchanted** (2022). Matches *wish*, *musical*, *princess* and *magic*.
> *Musical*: 64 of your 98 musical films watched, by 8 viewers.
> *Encanto*: Ann 10 times, Ben twice.

Warden measures the library's themes and compares found titles with them. An outside service, the
**title finder**, supplies the titles. Warden adds nothing to any service. Viewers shape the weights;
the list is for the owner and is never split by viewer.

## Words

| Word | Meaning |
|---|---|
| Theme | A TMDB keyword that the library's titles share, such as *dinosaur*. Radarr passes it on |
| Weight | How much a title was watched: how many viewers, and how often each |
| Theme score | A theme's average weight against the library's average. Above 1 is watched more than usual |
| Title finder | A service that takes a theme and returns titles |
| Addition | A found title that the library does not hold |
| Match | How strongly an addition's themes overlap the library's |

## Flow

```
 on a schedule                                             when the page opens
 library copy ─> theme scores ─> search each ─> found      library copy ─> theme scores ─┐
                 (pure code)     raised theme   titles     found titles ─────────────────┴─> match, order,
                                 (finder)       + themes   (no outside request)              remove held, reasons
                                                (stored)
```

## The graph

`viewer ──views──> title ──has──> theme <──has── found title`

It is worked out in memory from the library copy. Each step can be walked in both directions, so a
result always leads back to the views behind it, whether those are many by one viewer or a few by
several.

## What was proved against the owner's services

- Radarr's stored record already holds `keywords`: 2,682 of 2,805 films have at least one.
- TMDB owns the keywords. On 36 sampled films, 527 of Radarr's 530 keywords were TMDB's own.
- Wikidata's *main subject* covered 60 of 100 well-known films and 21 of 60 less-known ones. It is too
  thin to define themes.
- Overseerr 1.35.0 answers `GET /api/v1/search/keyword` (name to id), `GET /api/v1/discover/movies`
  with `keywords` (id to titles) and `GET /api/v1/movie/{tmdbId}` (a title's keywords). Seerr's
  published code has the same routes, for films and series.
- Scoring 8,198 keywords took 13 ms. With four requests at a time, 100 searches took 6 s and reading
  400 titles took 13 s, with no failures.
- 313 themes were raised under the weight below. All 100 looked up had an exact keyword id.
- Five searches gave 8 of the 30 top titles that 100 searches gave, so every raised theme is searched.
- Only 77 of 540 found titles came from two or more searches. Comparing a title's own keywords is what
  ranks it: *The Tree of Life*, found by *dinosaur*, fell to 334th of 400.
- On hidden later watches, an earlier form of the score, which counted viewers but not repeat views,
  beat chance and "most votes" in all four periods. TMDB's popularity as it stands today beat it in
  three, though it already reflects what happened after each date.

## Invariants

| Id | Must always hold |
|---|---|
| I1 | Every addition matches at least two raised themes and shows them. |
| I2 | Every count shown equals a recount of the titles and views it opens to. |
| I3 | A title the library holds, in any state, is never shown as an addition. |
| I4 | Found titles are never stored as library titles, so no condition, automation or run can reach them. |
| I5 | The same stored data gives the same scores, matches and order. |
| I6 | A finder is sent themes, title ids it returned itself, and limits: no viewer, view or held title. |
| I7 | A failed run keeps the last answer and says it failed. An empty answer is an answer. |
| I8 | Everything here can be deleted and rebuilt from the services. |
| I9 | Opening the page sends no request to any service. |

## Contracts

| Id | Contract |
|---|---|
| C1 | `keywords: string[]` is a catalog fact of a movie, read from Radarr's record by its schema and normaliser. |
| C2 | `viewerPlays: { viewerId, viewer, plays }[]` is a reported fact. Tautulli reports it from completed views, keyed by `user_id`, and derives `playCount` from the same rows. |
| C3 | `scoreThemes(titles)` is pure. It takes `{ id, title, keywords, viewerPlays }[]` and gives, per theme, `{ held, watched, viewers, score, search, titles }`. |
| C4 | `rankAdditions(found, themes, heldIds)` is pure. It gives additions with their match and the themes behind it, in order. |
| C5 | `TitleFinder` has three calls: `findTheme(name)` gives an id or null; `findTitles({ contentType, themeId })` gives titles; `themesOf({ contentType, tmdbId })` gives keyword names. Each throws when the service fails. |
| C6 | A provider type declares `titleFinder` in its `capabilities`. Nothing names Seerr outside its connection. |
| C7 | `GET /api/additions?contentType=` answers `{ additions, records }`. `GET /api/additions/theme?contentType=&theme=` answers one theme's titles and views. |
| C8 | Two tables, apart from the library's: theme ids by finder, and found titles with their keywords and when they were read. A run replaces its finder's found titles in one transaction. |

## Rules for scoring

1. **Titles counted** have a file and a media server link, while a play reporter's latest refresh
   succeeded. Others are left out, not counted as unwatched.
2. **Weight of a title** is the sum, over its viewers, of `1 + log2(plays)`. More viewers and more views
   both raise it, and repeat views count for less each time: four views by one viewer equal one view by
   each of three.
3. **Total only.** Where a service gives a play count and no viewers, it counts as one unnamed viewer.
4. **Theme score** is `((theme's weight + 5m) / (held + 5)) / m`, where `m` is the average weight of a
   counted title. The 5 pulls a theme with few titles towards 1.
5. **A raised theme** has at least 5 titles held, 3 watched, and a score above 1. Only these are searched.
6. **Match** is the sum of `ln(score)` over an addition's keywords the library holds on 5 or more
   titles, divided by the square root of all its keywords. Themes watched less than usual count against
   it, and a long keyword list does not win by length.
7. **Shown:** additions with two or more raised themes and a match above 0.
8. **Order:** match, then TMDB id.

No list of ignored keywords: a label watched no more than usual never becomes a raised theme.

## Limits for each run

| Limit | Value | When it is passed |
|---|---|---|
| Requests at once | 4 | The rest wait |
| Themes searched | 400 | The highest scores go first |
| Titles for each search | First page, 200 votes or more | |
| Titles read for keywords | 1,000 not read before | Those found by the highest scores go first; the next run reads more |
| Age of a stored title | 5 months | Read again, since TMDB allows 6 months |

A theme's id is looked up once. A title's keywords are read once until they are too old.

## Decisions

| Id | Decision | Why |
|---|---|---|
| D1 | Seerr is the first title finder. | The type is already offered and needs no new key. It passes the search to TMDB. |
| D2 | A finder is a declared role. | Another finder is then a new connection and nothing else (belief 9). |
| D3 | Searching is a system job, daily by default. The page reads what it stored. | Cost stays off the page, and Warden says how old the answer is (beliefs 4 and 6). |
| D4 | Scores, matches and reasons are worked out from the current copy when read. | Scoring costs milliseconds, and nothing shown can disagree with the library. |
| D5 | One list for the owner. | Viewers are evidence, not an audience. |
| D6 | The owner sees viewers by name, on the evidence only. | The walk back must end at who watched what, as Tautulli already shows them. |
| D7 | Keywords also become a filter. | A fact is a block every scenario can use (belief 1). |
| D8 | TMDB's keywords define themes. | They are the only broad source found that is already stored and can be searched. |
| D9 | No AI and no graph database. | Scores must be repeatable and explainable, and TMDB's terms restrict AI use. |

## Blast radius and recovery

| Touches | Risk | Recovery |
|---|---|---|
| Radarr schema and normaliser gain `keywords` | A record without them | Optional field; the title has no themes |
| Tautulli reads who watched | A changed play count | `playCount` keeps its tests unchanged |
| Library cache holds keywords and views | Memory | Measured in `S1`; browse answers leave both out |
| Two new tables | None to existing data | Drop and rebuild |
| New system job calls Seerr | Load on Seerr | The limits above |
| New page, routes and job | Exposure | Entries in `contract/scope.ts` hide all three |

Existing rules, queries, automations and runs are not changed by any slice except `S2`, which adds one
rule.

## Slices

```
S1 ──┬── S2 keyword filter
     ├── S3 likes and dislikes
     ├── S4 series
     └── S5 demand and second opinions
```

S1 blocks everything. The rest are independent.

### S1 · Film additions with reasons

- **Depends on:** nothing. **Carries:** I1 to I9, C1 to C8, D1 to D6, D8, D9.
- **Tracer bullet:** one film found through Seerr reaches the page with two themes, and each opens to
  the films and viewers behind it.
- **Domain rules:** *Rules for scoring* and *Limits for each run*.
- **Edge cases:** no play reporter; no finder; no raised theme; a theme with no exact id; an empty
  answer; Seerr failing before and after a success; a title added since the run; a title held without a
  file; two copies of one title; a viewer renamed in Tautulli; a finder pointed at another server.
- **Tests:** [below](#tests-for-s1).
- **Evidence:** the tests; a run on a copy of a real library where every count is recounted by a
  separate query; cache memory before and after; the page at 400px.
- **Cleanup:** glossary words, an architecture doc with the TMDB credit, and this doc cut down to the
  slices left.

### S2 · Keywords as a filter

- **Depends on:** S1. **Carries:** D7.
- **Tracer bullet:** a saved query on "Keyword is any of" selects the right films for an automation.
- **Domain rules:** the rule reads C1 and matches like the genres rule.
- **Edge cases:** thousands of options, so the control needs search; a film with no keywords; a saved
  keyword no film carries any more.
- **Test plan:** S2-T1 any chosen keyword matches; S2-T2 a film with none does not match and is not
  protected by an exclusion; S2-T3 the option list is searchable at 400px; S2-T4 a missing keyword still
  shows in the saved query.
- **Evidence:** a preview count equal to a separate count of the stored records.
- **Cleanup:** the rule list in the docs.

### S3 · Likes and dislikes

- **Depends on:** S1.
- **First, prove:** which ratings one Plex token can read, and whether an administrator can read each
  Jellyfin user's `IsFavorite`, `Likes` and `Rating`. Drop what cannot be read.
- **Tracer bullet:** a Jellyfin favourite raises its themes, and the reason says so.
- **Domain rules:** a like outweighs a watch; a low rating lowers a theme; no watch means nothing;
  an abandoned view means nothing unless testing shows it helps.
- **Edge cases:** liked but never watched; watched and disliked; a rating cleared; services disagreeing.
- **Test plan:** S3-T1 a like outweighs a watch; S3-T2 a dislike lowers a theme; S3-T3 an unwatched title
  is not a dislike; S3-T4 a cleared rating stops counting; S3-T5 a reason citing likes recounts.
- **Evidence:** proof output for each service's ratings.
- **Cleanup:** record any service that cannot supply them.

### S4 · Series

- **Depends on:** S1.
- **Tracer bullet:** a watched series' themes find series not held.
- **Domain rules:** Sonarr reports no keywords, so the finder supplies them per series, stored as a
  reported fact. A series counts once however many episodes were watched. Film and series ids are
  separate namespaces.
- **Edge cases:** a series with no TMDB id; a film and a series sharing a TMDB number; first read of a
  large library.
- **Test plan:** S4-T1 100 episodes count as one title watched; S4-T2 a film with the same TMDB number
  does not hide a series; S4-T3 a series with no TMDB id is left out, not failed; S4-T4 a second run
  reads keywords only for series that have none.
- **Evidence:** the same recount as S1, for series.
- **Cleanup:** S2's filter covers series.

### S5 · Demand and second opinions

- **Depends on:** S1.
- **Tracer bullet:** an addition also in Radarr's own recommendations says so.
- **Domain rules:** a second opinion adds a reason to a title already found and never adds a title.
  Seerr requests and watchlists are shown as demand, by count.
- **Edge cases:** a source down; a title already requested; the same source counted twice.
- **Test plan:** S5-T1 a second opinion never adds a title; S5-T2 with the source down the list is
  unchanged except that reason; S5-T3 a requested title says it is requested.
- **Evidence:** each reason traced to its service's answer.
- **Cleanup:** decide on Simkl and Trakt from how often second opinions agree.

## Tests for S1

Build in this order. Each row is one test, given to an engineer as written. The *Proves* text is the
test's name; the id stays here.

### What proves each rule

| Rule | Tests |
|---|---|
| I1 | S1-B2, S1-B8 |
| I2 | S1-A10, S1-E4 |
| I3 | S1-B6, S1-E3 |
| I4 | S1-D10 |
| I5 | S1-A9, S1-B7 |
| I6 | S1-C2, S1-D3 |
| I7 | S1-D7, S1-D8, S1-F4 |
| I8 | S1-D1 from an empty database |
| I9 | S1-E2 |
| Scoring rules 1 to 5 | S1-A1 to S1-A8 |
| Scoring rules 6 to 8 | S1-B1 to S1-B8 |
| Limits | S1-D3 to S1-D6 |

Group A comes first, then B. C and D need only the contracts. E needs A, B and D. F needs E.

### Test language

`tests/helpers/tasteLibrary.ts`, built on the existing factories:

```ts
films(6, 'musical', { ann: 1 })            // 6 counted films, one keyword, one view each by Ann
films(6, ['musical', 'troll'], { ann: 4, ben: 1 })
films(14, 'war')                           // counted, never watched
found('Enchanted', ['musical', 'princess']) // a title the finder returned
themesOf([...films(6, 'musical', { ann: 1 }), ...films(14, 'war')]) // scoreThemes, keyed by theme
fakeFinder({ themes: { musical: 1 }, titles: { 1: [found('Enchanted', ['musical', 'princess'])] } })
```

`fakeFinder` records its calls and the most it had open at once, and can be told to fail on a call.
Assertions read as the domain does: `expect(order(additions)).toEqual(['Enchanted', 'Eragon'])`.
`REST` below means `films(14, 'war')`. Views are written `ann×4`.

### A. Scores: `scoreThemes`, pure

| Id | Proves | Given | Then |
|---|---|---|---|
| S1-A1 | scores a theme by its average weight against the library's | 6 *musical* ann×1, REST | *musical* 2.273, *war* 0.263 (3 places) |
| S1-A2 | more views by one viewer raise a theme | 6 *a* ann×8, 6 *b* ann×1, REST | *a* above *b* |
| S1-A3 | more viewers raise a theme | 6 *a* ann×1 ben×1 cat×1, 6 *b* ann×1, REST | *a* above *b* |
| S1-A4 | four views by one viewer weigh the same as one by each of three | 6 *a* ann×4, 6 *b* ann×1 ben×1 cat×1, REST | equal |
| S1-A5 | one title replayed often does not carry its theme | *a*: 1 film ann×64, 2 ann×1, 3 unwatched; *b*: 5 films ann×1 ben×1, 1 unwatched; REST | *b* above *a* |
| S1-A6 | searches only a theme with 5 held, 3 watched and a score above 1 | *four*: 4 films ann×9; *two*: 2 films ann×9, 4 unwatched; *ok*: 6 films ann×1; *below*: 3 films ann×1, 9 unwatched; REST | only *ok* has `search` |
| S1-A7 | a play count without viewers counts as one viewer | 6 *a* with play count 4 only, 6 *b* ann×4, REST | equal |
| S1-A8 | leaves out titles without a file or a media server link | S1-A1 plus 10 *musical* without a file and 10 without a link | the same scores as S1-A1 |
| S1-A9 | gives the same scores in any order | S1-A5 shuffled | equal to S1-A5 |
| S1-A10 | walks a theme back to its titles and views | 1 *a* ann×10 ben×2, 5 *a* unwatched, REST | *a* has 6 held, 1 watched, 2 viewers, and that title with ann 10 and ben 2 |

### B. Order: `rankAdditions`, pure

Library: 6 *a*, 6 *b*, 6 *c*, each ann×1, and `films(20, 'war')`.

| Id | Proves | Given found | Then |
|---|---|---|---|
| S1-B1 | more overlapping themes rank higher | X *a b*, Y *a b c* | Y, X |
| S1-B2 | a title matching one raised theme is not shown | X *a* | none |
| S1-B3 | a theme watched less than usual lowers the match | X *a b*, Y *a b c war* | X only; Y falls below 0 |
| S1-B4 | unrelated keywords lower the match | X *a b*, Y *a b* and 20 not in the library | X, Y |
| S1-B5 | a title whose match is not above 0 is not shown | X *a b war* | none |
| S1-B6 | a held title is not shown, whether or not it has a file | X *a b* held with a file, Y *a b* held without | none |
| S1-B7 | equal matches keep one order | X *a b* id 20, Y *a b* id 10, both orders | Y, X |
| S1-B8 | names the themes behind a match, strongest first | X *b a war*; library 6 *a* ann×8, 6 *b* ann×4, 20 *c* ann×1, `films(9, 'war')` | *a*, *b*, without *war* |

### C. Services: connections, faked HTTP

| Id | Proves | Given | Then |
|---|---|---|---|
| S1-C1 | finds a theme only by its exact name, whatever its case | search for *heist* answers *bank heist*, *Heist* | the id of *Heist*; null when only *bank heist* is answered |
| S1-C2 | asks for well-voted titles with the theme, and sends nothing else | `findTitles` for one id | query is exactly `keywords`, `voteCountGte=200`, `sortBy`, `page=1` |
| S1-C3 | reads a title's keywords | `movie/1` with two keywords | both names |
| S1-C4 | fails when Seerr fails | 500 on each call | each throws |
| S1-C5 | reports each viewer's completed views of a title | rows: user 7 twice, user 8 once, user 8 abandoned | 7 with 2, 8 with 1, play count 3 |
| S1-C6 | keeps one viewer through a rename | user 7 under two names | one viewer with the later name |
| S1-C7 | carries a film's keywords from Radarr | a record with, and one without | the list; absent |

### D. Job: real in-memory database, `fakeFinder`

| Id | Proves | Given | Then |
|---|---|---|---|
| S1-D1 | stores what each raised theme finds | *a*, *b* raised, *war* not | titles of *a* and *b* stored once each; *war* never searched |
| S1-D2 | skips a theme the finder has no exact match for | no id for *b* | titles of *a* stored; the run succeeds |
| S1-D3 | looks up themes and reads titles only once | two runs, one new title in the second | the second makes no theme look-up and one title read |
| S1-D4 | reads a title again when it is too old | stored 5 months ago | read again |
| S1-D5 | keeps within its limits | 401 raised themes, 1,001 new titles | 400 searches from the highest score, 1,000 reads, never over 4 at once |
| S1-D6 | reads the rest on the next run | S1-D5 again | the remaining title is read |
| S1-D7 | keeps the last answer when any call fails, and records it | a good run, then a failure on the last call | stored titles unchanged; the refresh record has the failure |
| S1-D8 | takes an empty answer | a good run, then nothing found | none stored; recorded as refreshed |
| S1-D9 | stores nothing from a finder pointed elsewhere mid-run | server changes during the run | nothing stored |
| S1-D10 | changes nothing the library or automations read | a query and automation before and after | same library, preview count and matches |

### E. Routes and scope

| Id | Proves | Given | Then |
|---|---|---|---|
| S1-E1 | answers additions in order with themes and how current they are | stored run | order as `rankAdditions`; records include the finder |
| S1-E2 | asks no service when read (I9) | any outside request fails the test | answers |
| S1-E3 | drops a title once the library holds it | the title joins the library copy | gone, with no new run |
| S1-E4 | every count equals a recount (I2) | a mixed library of 40 films, 4 viewers | for every theme shown, counts equal those of its evidence answer |
| S1-E5 | leaves viewers and keywords out of the media page's answer | browse a film with both | neither is present |
| S1-E6 | page, routes and job are not offered while deferred | the scope entries present | 404, 404, not scheduled |

### F. Page: stories first

| Id | Proves | Given | Then |
|---|---|---|---|
| S1-F1 | shows each title with its themes and a link to it in Seerr | two additions | both, in order |
| S1-F2 | opens a theme to its titles and who watched them | open *musical* | titles with viewer names and counts |
| S1-F3 | says what is missing | no play service; no finder; no run yet; a run with no match | a different message for each |
| S1-F4 | keeps the last list and says a run failed | a failed record with additions | both shown |
| S1-F5 | credits TMDB | any state | the credit is on the page |

## Not in this plan

- Adding titles from Warden.
- A page for viewers.
- Predicting whether anyone will enjoy a title.
