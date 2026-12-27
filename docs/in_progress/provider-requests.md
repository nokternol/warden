# Provider requests at any library size, with no false success

**Status:** approved. Each slice is one PR, built test-first, and the PRs are stacked in the order below. How often Warden tries again is an engineering choice, so the north star does not state it. Delete this file when S6 ships.

## Outcome

Warden's calls to Radarr, Sonarr, Plex, Jellyfin, Seerr, Tautulli and TVmaze work at any library size. A service that fails never hangs Warden, loses data, or is recorded as success.

North star: belief 6 (only an error or no answer is a failure, and then Warden keeps what it had), belief 7 (no destructive run on a failed service; Warden can say what it did), and the constraint that Warden stays light at any library size.

## Invariants

| Id | Must always hold | Proved by |
|---|---|---|
| I1 | Every wait on a service has a limit | S1, S2, S6 |
| I2 | A failed read keeps the data Warden held | S2, S6 |
| I3 | A title is "done" only after the service accepted the request that names it | S4 |
| I4 | A refresh sends one Plex library read at a time | S3 |
| I5 | A failure is recorded as soon as it happens, so a destructive run that depends on that service is skipped while the refresh waits to try again | S6 |
| I6 | Only reads by system tasks are tried again by S6; a user's automation is never run again | S6 |

## Decisions

| Id | Decision | Why |
|---|---|---|
| D1 | A service's requested wait is honoured up to 30 seconds; a longer one fails the call at once | Trying sooner than asked is refused again; waiting longer holds the job |
| D2 | Only Radarr's `getMovies` and Sonarr's `getSeries` get 2 minutes for the answer to start | Both send the whole library unpaged; every other call keeps 10 seconds |
| D3 | Plex libraries are read in turn, with no shared rate limiter | The unbounded burst has one cause |
| D4 | Jellyfin collection changes go 100 ids at a time | About 3,500 characters, well inside its web server's default 8,192 |
| D5 | System tasks try each failed service 3 times in all, waiting 1 minute then 2 minutes | Owner's decision: 3 attempts with exponential backoff. The lengths cover a service restarting |
| D6 | Only failures that may pass are tried again: no answer in time, unreachable, cut off, 408, 429 and 5xx | A refused key or an unreadable answer needs the owner |

## Order

```mermaid
flowchart LR
  S1[S1 limit requested waits] --> S2[S2 whole-library reads]
  S1 --> S6[S6 three attempts for system tasks]
  S2 --> S6
  S5[S5 TVmaze down] --> S6
  S3[S3 Plex in turn]
  S4[S4 Jellyfin batches]
```

## Pull requests

Each PR is based on the one before it, so each shows only its own slice. Merge from the top of this table down.

| PR | Slice | Branch | Needs |
|---|---|---|---|
| 1 | S1, with this plan and the scripted service its tests share | `requests-1-limit-waits` | `main` |
| 2 | S3 | `requests-2-plex-in-turn` | the scripted service |
| 3 | S4 | `requests-3-jellyfin-batches` | the scripted service |
| 4 | S5 | `requests-4-tvmaze-outage` | the scripted service |
| 5 | S2 | `requests-5-library-timeout` | S1 |
| 6 | S6 | `requests-6-three-attempts` | S1, S2, S5 |

## Test plan

Every test drives a connection or the refresh job as its caller does, and checks what the service received and what the caller got. `tests/helpers/scriptedService.ts` holds the shared test language:

| Name | Meaning |
|---|---|
| `scriptedService(address, answer)` | Stands in for a service; keeps the `requests` it received and `mostAtOnce()` |
| `ScriptedAnswer` | One answer: `status`, `body`, `headers`, `startsAfterMs` |
| `outcomeAfter(ms, call)` | What became of a call once that time passed on the test clock |
| `Outcome<T>` | `answered(value)`, `failed(message)` or `waiting` |

| Slice | Test file (`server/__tests__/modules/providers/`) | Fails if |
|---|---|---|
| S1 | `providerRequestedWait.test.ts` | a long wait is honoured, or a short one is cut |
| S2 | `wholeLibraryRead.test.ts` | the long limit is missing, endless, or given to every read |
| S3 | `plexLibrariesInTurn.test.ts` | libraries are read together, or a failure gives a partial list |
| S4 | `jellyfinCollectionBatches.test.ts` | an address is too long, a title is lost, or a failed batch marks other titles |
| S5 | `tvmazeOutage.test.ts`, `tvmazeAnswers.test.ts` | an outage is taken for "no match", repeats lookups, or fails the refresh |
| S6 | `refreshAttempts.test.ts`, and `server/__tests__/integration/systemTask.attempts.integration.test.ts` | a healthy service is read again, a failed one is not, or a failure is recorded late |

## S1 · Limit the wait a service can ask for
- **Depends on:** nothing. **Keeps:** I1. **Uses:** D1.
- **Code:** `server/modules/providers/connections/providerClient.ts`
- **Tracer bullet:** a 429 asking for 1 hour fails the call at once with `ErrorAnswer`, after one request.
- **Edge cases:** 1 second, exactly 30 seconds, 31 seconds; a date; a date in the past; no header; 413 and 503; the `RateLimit-Reset` family the HTTP library also reads.
- **Domain rule:** the failure is logged once and holds nothing from the request.
- **Evidence:** with today's code, a 429 with `Retry-After: 3600` was still waiting after 14 seconds, having sent 1 request.
- **Tests:** a real local HTTP server and fake timers in `baseProviderConnection.test.ts`; the existing retry and body-release tests stay green.
- **Clean-up:** update "Making the call" in `docs/architecture/media-providers.md`, which says the library's retries apply as they are.

## S2 · Let a whole-library read take longer to start
- **Depends on:** S1 (same options). **Keeps:** I1, I2. **Uses:** D2.
- **Code:** `providerClient.ts`, `radarrProvider.ts`, `sonarrProvider.ts`
- **Tracer bullet:** a Radarr list that starts after 12 seconds is read in full.
- **Edge cases:** no start within 2 minutes fails; a stall partway still fails after 10 seconds; the connection test still fails after 10 seconds.
- **Domain rule:** a timed-out read keeps every title and marks none deleted.
- **Evidence:** a 12-second start fails today at 10,007 ms. Radarr's `MovieController.AllMovie` builds the full list before it answers and offers no paging.
- **Tests:** both services through a local server with fake timers; catalog refresh test for a timed-out source.
- **Clean-up:** name the two limits apart; document both in `media-providers.md`.

## S3 · Read Plex libraries in turn
- **Depends on:** nothing. **Keeps:** I4. **Uses:** D3.
- **Code:** `plexProvider.ts` (`getAllItems`)
- **Tracer bullet:** 20 libraries never have more than 1 request in flight.
- **Edge cases:** no libraries; an empty library; one failing library fails the whole read, with no partial list.
- **Domain rule:** a partial list would clear links to titles Plex still holds.
- **Evidence:** 20 libraries make 20 requests at once today.
- **Tests:** peak requests counted by a local server; item order unchanged.
- **Clean-up:** none expected.

## S4 · Change Jellyfin collections in batches
- **Depends on:** nothing. **Keeps:** I3. **Uses:** D4.
- **Code:** `jellyfinProvider.ts`, `taskReport.ts`
- **Tracer bullet:** adding 300 titles sends 3 requests, each address under 8,192 characters.
- **Edge cases:** 0, 1, 100, 101 and 300 titles; the middle batch fails; removing as well as adding.
- **Domain rule:** a failed batch marks only its own titles, and the other batches are still sent.
- **Evidence:** 300 ids make a 10,522-character address today. Jellyfin reads `ids` only from the address, and its web server (Kestrel) limits the request line to 8,192 by default.
- **Tests:** a local server that answers 414 above the limit; the report checked title by title.
- **Clean-up:** remove the "large Jellyfin collection change" entry from #273.

## S5 · Stop TVmaze lookups when it is down
- **Depends on:** nothing. **Keeps:** I1.
- **Code:** `tvmazeProvider.ts`, `catalogRefreshJob.ts` (`runForSeries`)
- **Tracer bullet:** with TVmaze unreachable, a refresh of 50 unmatched series makes 1 lookup and stores all 50.
- **Edge cases:** 404 means no match and lookups go on; a failure partway keeps earlier matches; the next run tries again.
- **Domain rule:** TVmaze is not a service the owner connects, so its failure is logged and does not fail the refresh.
- **Evidence:** read in code, not reproduced: every failure is answered as "no match". Reproduce it as the first failing test.
- **Tests:** lookup and refresh job tests with an injected delay.
- **Clean-up:** remove the catch-all in `lookupByTvdbId`.

## S6 · Three attempts for system tasks
- **Depends on:** S1, S2, S5. **Keeps:** I1, I2, I5, I6. **Uses:** D5, D6.
- **Code:** `systemTaskRunner.ts`, `catalogRefreshJob.ts`, `enrichmentJob.ts`, `automationExecutor.ts`
- **Tracer bullet:** Seerr is down, then answers on the second attempt: enrichment succeeds, and the other services are read once.
- **Flow:**
  1. Read every service. Record each success or failure at once.
  2. Reload the library copy, so healthy services' data is used during the wait.
  3. Wait 1 minute, then re-read only the failed services that may recover.
  4. Wait 2 minutes, then do the same once more.
  5. If any still fail, fail the run and name them.
- **Edge cases:**
  - recovers on attempt 2, on attempt 3, or never
  - a refused key is not tried again
  - one part of a service's setup lists fails
  - a film or series manager recovers: read the media servers' links again, so its new titles are linked in this run
  - the service is edited or deleted during the wait: store nothing from it
  - Warden stops during the wait: the failure is already recorded, and the next schedule reads again
- **Domain rule:** a destructive run during the wait is skipped if it depends on the failed service.
- **Evidence:** today a failed service is not read again until the next schedule: 1 hour for the catalog, 6 hours for facts.
- **Tests:** injected delay asserting 1 then 2 minutes; request counts per service; one integration test from failure, to skipped destructive run, to recovery, to allowed run.
- **Clean-up:** describe the attempts in `docs/architecture/library-cache.md`; delete this plan.

## Blast radius and recovery

- S1 reaches every service call. S2 to S5 reach one or two services. S6 reaches both system tasks.
- A refresh with a service down lasts at least 3 minutes longer. Run Now on that refresh does nothing while it waits, as for any run already underway.
- No stored shape changes. Revert the slice's PR to undo it; revert S6 before S1, S2 or S5.

## Ready for production when

1. Every slice's tests pass in CI, with no real waiting in tests.
2. `mutate-survivors` on each finished slice leaves no unexplained survivor.
3. On the deployed container, restart one service as a refresh starts: the refresh recovers by itself, and the log shows one line per failed call.

## Not included

- Reading only what changed in Plex: #300, which needs checks on a real server first.
- Checking every answer against its schema: #298.
- Following a Radarr or Sonarr command to its end: #273. "Done" means the service accepted the command.
- TMDB hides its failures too. It is deferred; fix that before offering it.
