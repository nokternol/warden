# Library additions: what is left to build

**Status:** IN PROGRESS. Films with reasons are built, and hidden by `contract/scope.ts` until the MVP is
accepted. What is built is described in
[`library-additions.md`](ref:path:docs/architecture/library-additions.md). This plan holds the slices
left.

## What every slice keeps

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

## Slices

```
S2 keyword filter
S3 likes and dislikes
S4 series
S5 demand and second opinions
```

The slices are independent and can be built in any order. S1, films with reasons, is built.

### S2 · Keywords as a filter

- **Carries:** D7.
- **Tracer bullet:** a saved query on "Keyword is any of" selects the right films for an automation.
- **Domain rules:** the rule reads the films' stored keywords and matches like the genres rule.
- **Edge cases:** thousands of options, so the control needs search; a film with no keywords; a saved
  keyword no film carries any more.
- **Test plan:** S2-T1 any chosen keyword matches; S2-T2 a film with none does not match and is not
  protected by an exclusion; S2-T3 the option list is searchable at 400px; S2-T4 a missing keyword still
  shows in the saved query.
- **Evidence:** a preview count equal to a separate count of the stored records.
- **Cleanup:** the rule list in the docs.

### S3 · Likes and dislikes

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

- **Tracer bullet:** an addition also in Radarr's own recommendations says so.
- **Domain rules:** a second opinion adds a reason to a title already found and never adds a title.
  Seerr requests and watchlists are shown as demand, by count.
- **Edge cases:** a source down; a title already requested; the same source counted twice.
- **Test plan:** S5-T1 a second opinion never adds a title; S5-T2 with the source down the list is
  unchanged except that reason; S5-T3 a requested title says it is requested.
- **Evidence:** each reason traced to its service's answer.
- **Cleanup:** decide on Simkl and Trakt from how often second opinions agree.

## Not in this plan

- Adding titles from Warden.
- A page for viewers.
- Predicting whether anyone will enjoy a title.
