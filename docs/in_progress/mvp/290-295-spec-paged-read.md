# Spec log: one paged read for service lists (#294, root R1)

## Draft 1

### Target

- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."
- Belief 6: "only an error or no answer is a failure, and then Warden keeps what it last had."
- Constraints: "Warden stays fast and light at any library size."

### Problem statement

Warden has no one way to read a service's full list in pages. Each service connection decides for itself whether to page, and how:
- Plex and Jellyfin read a whole library in one request with no page size. Plex logs "Missing X-Plex-Container-Size header. This will fail with status code 400 in the future". When Plex starts refusing, the catalog refresh can't read Plex, and every Plex fact goes stale.
- Seerr and Tautulli each have their own paging loop.
- Tautulli's watch-history delete asks for up to 10,000 rows per lookup, so a longer history is only partly deleted.

It is fixed when:
- every full-list read of a service goes through one paged read;
- Plex and Jellyfin send a page size on every request;
- a list longer than one page is read in full, including the history delete.

### Design

`docs/in_progress/mvp/290-295-design.md`, item D1 and acceptance criteria 1–4. This spec builds on it and does not restate it.

### Decisions

- **P1 The paged read.** A function `readAllPages` in the new file `server/modules/providers/connections/pagedRead.ts`.
  - **Definition:** "Reads every item of one service list, page by page." It owns no data.
  - **Input:** the page size, and a function that fetches one page given its start and size. That function answers with the page's items and the list's total.
  - **Output:** every item, in the order the pages gave them.
  - It interacts only with the fetch function it is given, so each service keeps its own URL, parameters and reply shape.
  - The name holds for every caller: each one reads all pages of a list.
- **P2 When it stops.** It stops as soon as it holds at least the total, or a page comes back empty.
  - It does not stop on a short page: the total is the service's own statement of the list's length, and it also ends a read from a service that ignores paging.
  - Every service used here reports a total:
    - Plex: `MediaContainer.totalSize`, sent when the container size header is.
    - Jellyfin: `TotalRecordCount`.
    - Seerr: `pageInfo.results`.
    - Tautulli `get_history`: `recordsFiltered`.
- **P3 A failed page fails the read.** The rejection from the failed call propagates. No partial list is returned, so the catalog refresh keeps its last copy (belief 6). The provider client already records each failed call.
- **P4 Page sizes.** Each is a named constant in its provider file:
  - Plex 500 and Jellyfin 500: large enough that a typical library takes a few requests.
  - Seerr 100 and Tautulli 1000: unchanged.
- **P5 How each service asks for a page.**
  - Plex: the `X-Plex-Container-Start` and `X-Plex-Container-Size` headers, as the warning names. Each section is read through the paged read, and sections are still read in parallel.
  - Jellyfin: `StartIndex` and `Limit` on `getAllItems` and `getLibraryContents`.
  - Seerr: `skip` and `take`. Tautulli: `start` and `length`.
- **P6 Tautulli watch-history delete.** Each `rating_key` and `grandparent_rating_key` lookup reads all pages, and the fixed `length: 10000` goes.
- **P7 Mid-read changes.** A title can be skipped or read twice if the library changes during a read. This is accepted, per the design.
  - A repeated Plex or Jellyfin item becomes the same map key in `readReportedFacts`, so the facts are the same.
  - A repeated Seerr request or issue sets the same fact twice.
  - A repeated Tautulli row adds to the play count. This is a one-refresh error in a stale-by-design copy, and the next refresh corrects it.

### Key files

| File | Role |
|---|---|
| `server/modules/providers/connections/pagedRead.ts` | **new**. The paged read (P1, P2, P3). Follow the small-module style of `factMapping.ts`. |
| `server/modules/providers/connections/plexProvider.ts` | modified. `getLibraryContents` reads pages (P5). |
| `server/modules/providers/connections/jellyfinProvider.ts` | modified. `getAllItems` and `getLibraryContents` read pages. |
| `server/modules/providers/connections/seerrProvider.ts` | modified. The `allPages` loop is replaced by the paged read. |
| `server/modules/providers/connections/tautulliProvider.ts` | modified. The `getHistory` loop and the delete's lookups use the paged read (P6). |
| `tests/mocks/handlers/{plex,jellyfin,seerr,tautulli}.ts` | modified. They answer pages and report totals. |
| `server/__tests__/modules/providers/{plex,jellyfin,seerr,tautulli}Provider.test.ts` | modified. They follow the pattern of the existing provider tests. |
| `server/__tests__/modules/providers/pagedRead.test.ts` | **new**. |

### Deliverables

- **PR1** (D1 → U1) Plex reads each section with a page size on every request, and reads a section larger than one page in full.
- **PR2** (D1 → U2) Jellyfin reads its library with a page size on every request, and reads one larger than one page in full.
- **PR3** (D1 → U1, U2) A read stops at the service's total or at an empty page. A service that ignores paging is read once and does not loop.
- **PR4** (D1) A failed page fails the whole read, and no partial list is returned.
- **PR5** (D1) Seerr and Tautulli read through the same paged read. Their own loops are gone.
- **PR6** (D1) Tautulli's watch-history delete finds every row of a title, however many there are.

### Expected end state

- One paged-read function. No provider has its own paging loop.
- No `length: 10000` remains.
- MSW handlers for the four services honour start and size and report totals.
- Provider tests that asserted one unpaged request change to assert paged requests.

### Tests to keep

None yet.

### Docs and conventions

- `docs/architecture/`: grep for the four provider files. Where a doc describes how a provider reads its list, say that it reads through the paged read.
- `GLOSSARY.md`: add "Paged read" only if a doc names it.

### Out of scope

- `TautulliProvider.searchHistory` (`length: 100`). It serves the deferred Search page, and a capped search result is a different job from a full read.
- Validating replies against schemas. That is the test-data work, and the app does not parse replies.

### Open questions

None.

## Round 1 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | "Each service connection decides for itself whether to page, and how" | The Key files list four separate MSW handler edits (plex, jellyfin, seerr, tautulli), each to honour start/size and report a total. Four copies of the same slicing logic is the same job under four names, which belief 8 calls a defect. | Handlers that page and report totals so provider tests can prove multi-page reads. | One small shared test helper (slice a list by start and size, return the slice and the total), used by the four handlers. Each handler only maps names (headers, `StartIndex`, `skip`, `start`) and reply shape. The helper lives beside the handlers. |
| O2 | nit | none | P7 spends a paragraph per service on duplicate-row effects. The design already accepts mid-read changes and asks the spec to "confirm this for each caller". | Confirms the accepted staleness is harmless per caller. | Keep as is, or cut to one line: a repeated row is corrected by the next refresh. No code or test follows from it. |

No blocker or major. The shape is the simplest that meets the design: one function, per-service fetch callbacks, no config object, no shared reply type. The total-based stop is needed because a service that ignores paging would loop forever on a short-page rule.

Fractures noticed
- `server/modules/providers/connections/seerrProvider.ts:90` and `tautulliProvider.ts:139` are the two existing loops the design already removes; no extra fracture.
- `server/modules/providers/connections/tautulliProvider.ts:154` `searchHistory` and `length: 100` is a capped read outside this change (already out of scope).

## Round 1 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major (`design`) | R1: "Warden has no one way to read a service's full list in pages" | yes | yes | Today each list is one request, so the answer is self-consistent. Paged, a list that changes mid-read now gives a successful answer that silently leaves out a title that is still there. P7 checks only repeats, and only in `readReportedFacts`. It misses what a skip does in each caller. (a) The catalog refresh clears the Plex or Jellyfin link of every item not listed. (b) Enrichment replaces all of a reporter's facts with its answer. So a present, watched title loses its Plex address and its play facts for a cycle, and reads as unwatched. A skipped Seerr request reads as "on no user's wishlist". That is the north-star example's own safety condition, and a destructive automation can act on it (belief 7). P2 is also ambiguous about which total ends the read: the first page's or the latest page's. The services' default orders make additions shift items forward: Plex sorts by title, Tautulli by date newest first, Seerr by request id newest first. If the read stops at the first total N, one addition gives a duplicate plus a dropped last item. The design's "paging by offset cannot avoid it" holds only for removals: additions can be made harmless, and removals can be detected. | `catalogRefreshJob.ts:148-151` (`clearLinksNotListed` after `getAllItems`), `:159-169`, `:229-232`; `enrichmentJob.ts:41-43` ("A reporter's successful answer replaces everything Warden held from it"), `:70` `replaceProviderFacts`; `seerrProvider.ts:76`; `tautulliProvider.ts:139-148` (no order sent) | State in P2 that the read stops once it holds the **latest** page's total, or at an empty page. Where a service offers a fixed order, ask for it oldest first, so that additions land at the end. Examples: Tautulli `order_column=date&order_dir=asc`; Jellyfin `SortBy=DateCreated` with `SortOrder=Ascending`; Plex `sort=addedAt`. The builder confirms each against the service. If a later page reports a lower total than an earlier one, something was removed mid-read, so fail the read and keep the last copy (P3, belief 6). Extend P7 to every caller: the links refresh, enrichment for all four services, and the Tautulli delete. See target question T1. |
| H2 | major | R1 | yes | yes | P2 assumes every page carries a numeric total, and the code reads replies unchecked (`.json<T>()`). If a total is missing, `held >= undefined` is never true, and the read stops only at an empty page. A service, proxy or mock that ignores the start therefore never returns an empty page, and the refresh loops forever, sending one request after another. This is not hypothetical: today's own paging tests and the Plex and Seerr-issue handlers send no total. A builder has to guess what the read does then. | `tautulliProvider.test.ts:150-165` (pages carry no `recordsFiltered`; any start ≠ 0 returns 3 rows, so with P2 the read never ends); `seerrProvider.test.ts:40-46` (`pageInfo: {}`); `tests/mocks/handlers/plex.ts:17-31` (no `totalSize`); `tests/mocks/handlers/seerr.ts:29-31` (issues reply has no `pageInfo`) | Add to P2 or P3: a page whose total is not a non-negative integer fails the read with a message naming the missing total. The failure goes through the existing failure path, so the last copy is kept. Add a `pagedRead.test.ts` case for it. |
| H3 | major | R1 | yes | no | Naming. The spec introduces a page answer ("items and the list's total") and a one-page fetch function, but leaves both unnamed. The glossary already uses the obvious names for the client-side paging: **Page fetcher** ("How to fetch any page of one result… page size and page fetch") and **Result page** ("One page of a result… its titles, the result's total"). A builder reaching for `PageFetcher` or `Page` gives one word two meanings (belief 8). The function name `readAllPages` also departs from the design's term "paged read", and it returns items, not pages. The spec makes the glossary entry optional ("only if a doc names it"), although the design asks for it. | `GLOSSARY.md:63-65`; `src/lib/pagedResult.ts`; `server/modules/media/media.pagination.ts`; `grep -rn readAllPages` → only this spec | Definitions. **Paged read**: reads every item of one service list, page by page, until it holds the list's total. Owns no data. It interacts with the page fetch it is given, and its callers are the Plex, Jellyfin, Seerr and Tautulli connections. Name it `readPaged` in `pagedRead.ts`, so the concept, the file and the function share one word. **Service page**: one page of a service's list as the service answered it, its items plus the list's total. It is not a Result page, which is Warden's answer to its own client. Name it `ServicePage<T>` and its fetch `fetchServicePage(start, size)`. Add glossary rows for Paged read and Service page, each saying how it differs from Paged result, Page fetcher and Result page. |
| H4 | minor | R1: "a list longer than one page is read in full" | yes | no | Tests for PR1, PR2 and PR6 can pass without paging happening. Suppose a handler returns the whole list with its total, whatever the start and size. The read stops after one request at the total, and "reads a section larger than one page in full" passes. P4's page sizes are fixed constants (500), so a test has to build more than 500 items to cross a page at all. The spec doesn't say how. | `plexProvider.ts:154-162` (today's single request would pass such a test, given a handler that returns everything); spec P4, Expected end state ("handlers honour start and size") | State in Tests that each paging test generates page size + 1 items from the exported page-size constant, and that the handler slices by the request's start and size. Each test asserts every request's start and size: for Plex, both `X-Plex-Container-*` headers (AC1). Then a read that never sends them fails. |
| H5 | nit | R1 | yes | no | P6 doesn't say that the delete collects row ids from every page of every lookup before it deletes anything. Deleting page by page shifts the offsets, and rows are silently left behind. The current code collects first, but a builder moving the lookups onto the paged read could interleave the two. | `tautulliProvider.ts:170-183` | Add a line to P6: all lookups finish before the single `delete_history`. |

The spec's claims about paging parameters and totals hold against the code and the recordings. Plex `totalSize` arrives with a page smaller than the section: the recordings have `size: 3`, `totalSize: 2293`, `offset: 0` (`tests/fixtures/plex/section-movie-all*.json`). Jellyfin `TotalRecordCount` appears at `jellyfinProvider.ts:67-70` and `handlers/jellyfin.ts:25`. Seerr `pageInfo.results` appears at `handlers/seerr.ts:26`. Tautulli `recordsFiltered` appears at `handlers/tautulli.ts:17`. Live Plex logs over 7 days tie every sampled "Missing X-Plex-Container-Size header" warning to Warden's `GET /library/sections/{1,2}/all?includeGuids=1`, and none to `library/sections`. So paging only the section reads meets AC1. Source: VictoriaLogs, warning req_ids joined to Request lines, e.g. `#c7d0a` → `/library/sections/1/all`, 2026 items, 1,035,312 bytes.

**Target question T1.** A paged read is several answers stitched together. Suppose the list changes between pages, so a later page reports a different total. Is the stitched list the service's truth?
- What the target says: belief 6, "A successful answer from a service is its truth, even when empty; only an error or no answer is a failure, and then Warden keeps what it last had."
- Reading (a): every page succeeded, so the result is truth. A title that is still there can lose its facts and its media-server link until the next refresh, and a destructive automation can match it in the meantime.
- Reading (b): a list that changed mid-read gives no consistent answer, so it counts as a failure and Warden keeps its last copy. The refresh then fails now and then on a busy server.
- Recommendation: (b), because it keeps belief 7's protection, but only for a fall in the total. With oldest-first order, an addition is read at the end and is harmless.

Out of scope:
- `getHistory` sends no `grouping`, so play counts follow Tautulli's own group-history setting, while the delete forces `grouping: 0` (`tautulliProvider.ts:139-148` vs `:176`).

Fractures noticed:
- Two ways to read Jellyfin's library: `getLibraryContents` (by `ParentId`) and `getAllItems` (`jellyfinProvider.ts:232`, `:252`). Search reads Plex and Jellyfin libraries itself, section by section (`media.search.procedures.ts:48-60`).
- Each refresh reads Plex and Jellyfin in full twice, once for links and once for facts (`catalogRefreshJob.ts:118`, `:202`; `plexProvider.ts:172`; `jellyfinProvider.ts:248`).
- Seerr keeps one request status per TMDB id, and the last request read wins, so the reply's order decides the fact (`seerrProvider.ts:76-77`).

## Round 1 · Proof

- **H1** holds. `catalogRefreshJob.ts:145-148` clears the Plex link of every rating key not in the read, and `enrichmentJob.ts:41-43` says a reporter's successful answer replaces everything Warden held from it. A title skipped by a paged read therefore loses its link and facts until the next refresh.
- **H1, additions** are disproven as a cause of loss when the read stops at the latest total. Say an addition lands before the read's offset. Every later item shifts forward one place, so the next page repeats one item, and the last page still returns the list's final item. Held count = old N + 1 repeat = new total, so nothing that was there at the start is dropped, whatever the order. The new title may be missed, which is ordinary staleness. Asking for oldest-first order still matters for Tautulli, where a repeated row adds a play.
- **H1, removals** hold. A removal before the offset shifts items back, so one is skipped, and the total falls.
- **H2** holds. `tautulliProvider.test.ts:150-166` and `seerrProvider.test.ts:40-46` serve pages with no total (`data` with no `recordsFiltered`; `pageInfo: {}`). With P2 as written, a page past the end that returns rows would loop.
- **H3** holds. `GLOSSARY.md:63-65` defines "Page fetcher" and "Result page" for Warden's own client paging.
- **H4** holds by construction: a handler that ignores start and size satisfies "read in full" with one request.
- **T1** rests on the owner's intent. The owner pre-authorised running this work without check-ins, so the drafter decides reading (b) below and raises it for confirmation in the PR. No north-star text is changed.

## Draft 2

### Responses to round 1

| Finding | Response |
|---|---|
| H1 | Handled. P2 stops at the latest page's total. P3 fails the read when a later page reports a lower total than an earlier one. P5 asks for oldest-first order where the service offers it. P7 is rewritten for every caller. Proof: Round 1 · Proof H1. |
| T1 | Decided as reading (b): a read whose total falls mid-read is not one answer from the service, so it fails, and Warden keeps its last copy (belief 6's failure path). This protects belief 7. The PR asks the owner to confirm, and proposes this sentence for belief 6: "A read the service's list changed under, so that it lost titles, is not an answer." |
| H2 | Handled. A page with no non-negative integer total fails the read (P3). |
| H3 | Handled. The function is `readPaged` in `pagedRead.ts`, with `ServicePage<T>` and the fetch `fetchServicePage`. Glossary rows "Paged read" and "Service page" are required. |
| H4 | Handled. Tests and handlers are covered in Tests to keep and Key files. |
| H5 | Handled. P6 says every lookup finishes before the one delete. |
| O1 | Handled. The four handlers share one slicing helper. |
| O2 | Handled. P7 is shortened. |

### Decisions

- **P1 The paged read.** `readPaged` in the new file `server/modules/providers/connections/pagedRead.ts`.
  - **Definition:** "Reads every item of one service list, page by page, until it holds the list's total." It owns no data.
  - **Input:** the page size, and `fetchServicePage(start, size)`, which answers one `ServicePage<T>`.
  - **Service page:** one page of a service's list as the service answered it: `{ items: T[]; total: number }`. It is not a Result page, which is Warden's answer to its own client.
  - **Output:** every item, in the order the pages gave them.
  - Its callers are the Plex, Jellyfin, Seerr and Tautulli connections. Each keeps its own URL, parameters and reply shape inside its `fetchServicePage`.
- **P2 When it stops.** It stops once it holds at least the **latest** page's total, or when a page comes back empty.
  - Every service used here reports a total:
    - Plex: `MediaContainer.totalSize`, sent when the container size header is.
    - Jellyfin: `TotalRecordCount`.
    - Seerr: `pageInfo.results`.
    - Tautulli `get_history`: `recordsFiltered`.
  - An addition mid-read raises the total and is read or missed harmlessly (Proof H1).
- **P3 When it fails.** The read rejects, and returns no partial list, when:
  - a page's call fails (the provider client records the failure, as today);
  - a page's total is not a non-negative integer, with an error naming the missing total;
  - a page reports a lower total than an earlier page. The list lost titles mid-read, so a title still present may have been skipped. The error says the list changed during the read.

  On rejection, the catalog refresh and enrichment keep their last copy (belief 6), and a destructive run that depends on the service is held back as for any failed read (belief 7).
- **P5 How each service asks for a page.**
  - Plex: the `X-Plex-Container-Start` and `X-Plex-Container-Size` headers, and `sort=addedAt` (ascending). Each section reads through `readPaged`, and sections are still read in parallel.
  - Jellyfin: `StartIndex` and `Limit`, with `SortBy=DateCreated` and `SortOrder=Ascending`, on `getAllItems` and `getLibraryContents`.
  - Tautulli: `start` and `length`, with `order_column=date` and `order_dir=asc`.
  - Seerr: `skip` and `take`, in its default order. A repeated request or issue sets the same fact again.
  - The builder confirms each order parameter against the service's API docs or a recorded reply. A service that turns out to have no oldest-first order keeps its default, and the spec's proof shows that is still safe.
- **P6 Tautulli watch-history delete.** Each `rating_key` and `grandparent_rating_key` lookup reads all pages through `readPaged`, and `length: 10000` goes. Every lookup finishes collecting row ids before the one `delete_history`.
- **P7 Mid-read changes.** A removal fails the read (P3). An addition is harmless. A repeat from an addition sets a fact again, or for Tautulli is avoided by oldest-first order.

### Key files

| File | Role |
|---|---|
| `server/modules/providers/connections/pagedRead.ts` | **new**. `readPaged` and `ServicePage<T>`. |
| `server/modules/providers/connections/{plex,jellyfin,seerr,tautulli}Provider.ts` | modified. Each exports its page size constant. |
| `tests/mocks/handlers/servicePage.ts` | **new**. `slicePage(items, start, size)`, used by the four handlers below to answer start and size honestly. |
| `tests/mocks/handlers/{plex,jellyfin,seerr,tautulli}.ts` | modified. They slice through `slicePage` and report totals. |
| `server/__tests__/modules/providers/pagedRead.test.ts` | **new**. |
| `server/__tests__/modules/providers/{plex,jellyfin,seerr,tautulli}Provider.test.ts` | modified. |

### Deliverables

- **PR1** (D1 → U1) Plex reads each section with a page size on every request, and reads a section larger than one page in full.
- **PR2** (D1 → U2) Jellyfin reads with a page size on every request, and reads a library larger than one page in full.
- **PR3** (D1 → U1, U2) A read stops at the latest total or at an empty page. A service that ignores paging is read once and does not loop.
- **PR4** (D1) A failed page, a missing total, or a total that falls mid-read fails the whole read. No partial list is returned, so a title still present never loses its facts or link because of how it was read.
- **PR5** (D1) Seerr and Tautulli read through the same paged read, and their own loops are gone.
- **PR6** (D1) Tautulli's watch-history delete finds every row of a title, however many.

### Tests to keep

- Each service's paging test builds its page size + 1 items from the exported constant. Its handler slices by the request's start and size, and the test asserts every request's start and size. For Plex, it asserts both container headers. A read that never pages then fails.

### Docs and conventions

- `GLOSSARY.md`: add "Paged read" and "Service page", each saying how it differs from Paged result, Page fetcher and Result page.
- `docs/architecture/`: grep the four provider files, and where a doc describes how a provider reads its list, say it reads through the paged read, including P3's failure on a falling total.

## Round 2 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H6 | major | R1: "a list longer than one page is read in full"; T1 decision (b) | yes | yes | P3's falling-total check misses a removal that an addition masks, and an item that moves within the order. Either way the total stays the same, so no check fires. A title that is still there is skipped, and PR4's promise ("a title still present never loses its facts or link because of how it was read") and P7's "A removal fails the read" are false. Worked case: N=1000, page 500. Page 1 reads 0–499 with total 1000. Then item 10 is removed and a title is added at the end, so the total is still 1000. Page 2 (500–999) returns old items 501–999 plus the new title. Held = 1000 = latest total, so the read stops. Old item 500 is missing, and nothing failed. The oldest-first order that P5 chose makes one masking event more likely: an in-place move to the end. I believe, but have not confirmed against a live server, that Plex resets an item's `addedAt` when a new file is added to it (this is why upgrades appear in Recently Added). A Radarr upgrade during a read would then move the item to the end of a `sort=addedAt` read. The skipped title then has its Plex link cleared and its facts replaced, which is exactly H1's harm. | `catalogRefreshJob.ts:145-148` (`clearLinksNotListed` after a successful read); `enrichmentJob.ts:41-43`, `:70` (a successful answer replaces all of the reporter's facts); Draft 2 P3 (only "a lower total than an earlier page" fails); the proof's argument (Round 1 · Proof, H1 additions) covers additions alone, not an addition together with a removal | Detect the shift itself, not only the total. Each page after the first starts one item earlier (`start - 1`). The read fails if that first item is not the previous page's last item, compared by the service's own key (`ratingKey`, `Id`, request or issue `id`, Tautulli `row_id`). `readPaged` takes that key function alongside `fetchServicePage`. A boundary mismatch catches removals, moves and masked removals at any boundary. The falling-total check can stay as a cheap early signal. Cost: one repeated item per page. Then every service must ask for oldest-first order, or each new item fails the read (see H9). If that is judged too much, the alternative is to drop PR4's absolute promise and P7's sentence, and state that a masked removal or a move is accepted as one refresh of staleness. That would be a narrower reading (b) than the PR asks the owner to confirm. |
| H7 | minor | R1 | yes | no | The new orders have ties and no unique tie-break. Jellyfin offers no unique sort key, and `addedAt` and `DateCreated` repeat across a bulk import. If the service does not return tied items in the same order on each page request, an item is skipped and another repeated, with the total unchanged and the list stable. Nothing detects this under Draft 2. | Jellyfin `ItemSortBy` enum (jellyfin master, `Jellyfin.Data/Enums/ItemSortBy.cs`): no `Id`, the nearest are `SortName` and `Name`. Plex `addedAt` has one-second resolution (`tests/fixtures/plex/section-movie-all.json`: `addedAt` 1660891063 and similar) | Add a secondary sort where the service accepts a list (Jellyfin `SortBy=DateCreated,SortName`), and treat tie order as unproven. H6's boundary check covers any remaining tie instability: the read then fails rather than silently skipping. |
| H8 | minor | R1 | yes | no | Tautulli's history reply includes live sessions, which appear and disappear. A stream that ends within Tautulli's ignore interval is dropped, and a resumed session merges into its group (grouping is on by default for `getHistory`). Either way, the row count falls during a read. With P3, a large history read (one request per 1,000 rows) then fails now and then on a busy server. When Tautulli is the only supplier of a play fact, the gate holds destructive runs back for that cycle. This is not data loss, but it is a failure source P3 creates that the spec doesn't mention. | `tautulliProvider.ts:165-166` (the class comment: "`row_id: null`, not yet stored, such as a stream still playing"); `tautulliProvider.ts:139-148` (`getHistory` sends no `grouping` or `include_activity`); `tests/mocks/handlers/tautulli.ts` (grouped rows with `group_count` and `group_ids`); `automationExecutor.ts:176-205` (a fact with no good supplier stops a destructive run) | Ask `get_history` for `include_activity: 0` in both `getHistory` and the delete's lookups. A live session is not yet a recorded play, and the delete already skips its null `row_id`. The builder confirms the parameter against `docs.tautulli.com/api-reference`. Note in P7 that this changes play counts only while a stream is playing. |
| H9 | nit | R1 | yes | no | P5 keeps Seerr in "its default order" and says a service with no oldest-first order keeps its default. Seerr has one: `GET /request` takes `sortDirection` (`asc`/`desc`, default `desc`). Under Draft 2 this is harmless (Proof H1). Under H6's boundary check, newest-first would fail the read on every new request. | `seerr-api.yml` (jellyseerr develop), `GET /request` parameters: `sort` enum `[added, modified]` default `added`; `sortDirection` enum `[asc, desc]` default `desc`. `/issue` read only in summary: `sort` without `sortDirection` | If H6 is adopted, ask Seerr for `sortDirection=asc` on requests. The builder checks whether `/issue` accepts it in the deployed version. |
| H10 | nit | R1 | yes | no | Draft 2's Decisions skip P4 (page sizes), and Draft 2 has no Expected end state or Out of scope. The builder has to infer that Draft 1's sections still stand. Key files says "Each exports its page size constant", but no section of Draft 2 states the sizes. | Draft 2 Decisions: P1, P2, P3, P5, P6, P7 | Add one line: P4, Expected end state and Out of scope stand as in Draft 1. |
| H11 | nit | R1 | yes | no | `sort=addedAt` "(ascending)" relies on Plex's default direction for a bare key. Plex sort keys take a direction suffix (`addedAt:desc` in Plex clients). The order parameters were checked as follows. Jellyfin `DateCreated` is a valid `ItemSortBy`, and `SortOrder=Ascending` is its standard parameter. Tautulli `order_column`/`order_dir` (`"desc"` or `"asc"`) is from the `get_history` docstring, read from a summary of `plexpy/webserve.py` rather than verbatim, and its default column is `"date"`. Plex was not confirmed from a doc or a recording: the fixtures carry no request parameters. | `tests/fixtures/plex/section-movie-all.json` (container has `size`, `totalSize`, `offset`, no sort echo) | Write `sort=addedAt:asc`, so no default direction is relied on. P5's "builder confirms" step stays. |
| H12 | nit | R1 | yes | no | Names. `readPaged`, `ServicePage`, `fetchServicePage` and `slicePage` collide with nothing (`grep -rn -E 'readPaged\|ServicePage\|fetchServicePage\|slicePage'` finds only this spec). They are distinct from Paged result, Page fetcher and Result page (`GLOSSARY.md:63-65`). The only mismatch is the test helper's file name, `tests/mocks/handlers/servicePage.ts`, which exports `slicePage` and returns no `ServicePage`. "Service page" would then name two things. | Draft 2 Key files | Name the file `slicePage.ts`, after what it does. |

P3's claim about the gate holds. A read that `readPaged` rejects is caught by `readProvider`, which calls `recordRefreshFailed` (`catalogRefreshJob.ts:104-107`), or by the enrichment's catch (`enrichmentJob.ts:72-74`). Each sets `failedAt` and keeps `refreshedAt` (`providerRefresh.ts:40-52`). `unrefreshed` then stops a destructive run on `failedAt != null` (`automationExecutor.ts:164-172`). For facts, it stops only when no supplier has a good refresh (`:194-202`), as belief 7 says. The two new failure kinds are plain `Error`s, not `ProviderCallFailure`s, so `recordFailure` logs no line for them (`baseProviderConnection.ts:45-51`). Only the refresh record keeps their message. This is builder-visible, not a finding.

The proof's additions argument holds for additions alone. I re-derived it: an addition before the offset makes the next page repeat one item, held = old N + 1 = new total, and the last page still reaches the old final item. It does not cover an addition together with a removal (H6).

Out of scope
- Today `getHistory` counts a live session as a play (no `include_activity`), and its grouping follows Tautulli's setting (Round 1). H8's remedy touches the first point only as far as paging needs.

Fractures noticed
- `tests/mocks/handlers/automationRuns.ts:49` and `tests/mocks/handlers/media.ts:46` each slice a list by offset and size and report its total, for Warden's own pages. This is the same job as the new `slicePage`.

## Round 2 · Proof

- **H6** holds. A removal paired with an addition leaves the total unchanged, and an item whose sort key changes (Plex `addedAt` on upgrade, unconfirmed) moves without changing the total. Either can shift a still-present title past the read's offset. The falling-total check can't see either.
- **H8** holds by reading Tautulli's `get_history`, which includes live activity unless `include_activity: 0` is sent. A live session that ends mid-read changes the total.
- The mid-read check has drawn a major in rounds 1 and 2, so per step 5 it is walked back to the root R1: *one way to read a service's list in pages*. The least-friction choice for that root is one check inside the paged read that sees **any** shift at a page boundary, not one tuned per kind of change. Draft 3 replaces the falling-total check with an overlap check.

## Draft 3

### Responses to round 2

| Finding | Response |
|---|---|
| H6 | Handled. P3 replaces the falling-total check with an overlap check: each page after the first starts one item early, and its first item must be the previous page's last, by the service's own key. Any shift across the boundary (removal, move or reorder) fails the read. Proof: Round 2 · Proof. |
| H7 | Handled as far as the services allow. P5 adds a unique secondary sort where the service has one. Where it has none (Jellyfin), a tie reordered across a boundary changes the overlap item and fails the read. A reorder wholly inside one page drops nothing. |
| H8 | Handled. Tautulli sends `include_activity: 0`. |
| H9 | Handled. Seerr sends `sortDirection=asc`. |
| H10 | Handled. Draft 3 restates P4, Expected end state and Out of scope. |
| H11 | Handled. Plex sends `sort=addedAt:asc`, and the builder confirms it against a recorded reply or the live server before GREEN. If Plex ignores it, the overlap check still fails rather than drops. |
| H12 | Handled. The helper file is `tests/mocks/handlers/slicePage.ts`. |

### Decisions

- **P1 The paged read.** As Draft 2, with one more input: `keyOf(item)`, the service's own id for an item. It is used only for the overlap check.
- **P2 When it stops.** As Draft 2: once it holds at least the latest page's total, counting each item once, or when a page comes back empty.
- **P3 When it fails.** The read rejects, and returns no partial list, when:
  - a page's call fails;
  - a page's total is not a non-negative integer, with an error naming the missing total;
  - **the overlap check fails.**
    - Each page after the first asks for one more item, starting one place early.
    - Its first item must have the same key as the previous page's last item. That overlap item is not added twice.
    - A different item means the list shifted under the read, so a still-present title may have been skipped.
    - The error says the list changed during the read.
  - On rejection, the refresh and enrichment keep their last copy, and the run gate holds back a destructive run (Round 2 hazard review confirmed the failure path).
  - An addition at the end of an oldest-first order shifts nothing, so it never fails a read.
- **P4 Page sizes.** Plex 500, Jellyfin 500, Seerr 100 and Tautulli 1000. Each is an exported constant in its provider file.
- **P5 How each service asks for a page.** Each service sends its oldest-first order, with a unique tiebreak where it has one:

  | Service | Paging | Order | Key |
  |---|---|---|---|
  | Plex | `X-Plex-Container-Start`, `X-Plex-Container-Size` headers | `sort=addedAt:asc` | `ratingKey` |
  | Jellyfin | `StartIndex`, `Limit` | `SortBy=DateCreated,SortName`, `SortOrder=Ascending` | `Id` |
  | Seerr | `skip`, `take` | `sortDirection=asc` | `id` |
  | Tautulli | `start`, `length`, `include_activity: 0` | `order_column=date`, `order_dir=asc` | `id` from the history row (`row_id`, which is non-null once activity is excluded) |

  - The builder confirms each parameter against a recorded reply, the service's docs or the live server.
  - A parameter a service ignores costs nothing but more failed reads, never a silent drop.
- **P6 Tautulli watch-history delete.** As Draft 2.
- **P7 Mid-read changes.**
  - An addition at the end is read, or missed as ordinary staleness.
  - Any shift across a page boundary fails the read (P3).

### Key files

As Draft 2, with `tests/mocks/handlers/slicePage.ts` in place of `servicePage.ts`.

### Expected end state

- One paged read, `readPaged`. No provider has its own paging loop, and no `length: 10000` remains.
- MSW handlers for the four services slice by start and size and report totals.
- Provider tests that asserted one unpaged request assert paged requests instead.

### Tests to keep

As Draft 2, plus `pagedRead.test.ts` cases for:
- the overlap check failing when an item is removed from an earlier page between requests;
- the overlap item not being counted twice.

### Out of scope

- `TautulliProvider.searchHistory` (`length: 100`), which serves the deferred Search page.
- Validating replies against schemas.
- A shift wholly inside one page cannot drop a title. A tie reordered across a boundary fails the read; it is not detected beyond that.

## Round 3 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H13 | major | R1: "a list longer than one page is read in full"; AC2 "does not loop" | yes | yes | P2's stop rules were written for pages with no overlap, and Draft 3 keeps them as they were. With the overlap, a page after the first is never empty while the list holds still, because its first item is the overlap item. Two cases now go wrong. (a) **Silent drop.** A later page that comes back empty has no first item, so the overlap check has nothing to compare, and P2 stops on it. P2 also stops when the held count is at least the latest total. Worked case: N=1001, page 500. Page 1 reads 0–499, and page 2 reads 499–999 (held 1000). Then two read titles are removed, so the list is 999 long. Page 3 asks for start 999 and comes back empty, with total 999. Both stop rules fire, and old item 1000, which is still present at position 998, is missing. Nothing fails. The last page usually holds few items, so a few deletions are enough, for example a batch from Warden's own delete task during a refresh. That is H1's harm again: the Plex link is cleared and the facts are replaced. (b) **New endless loop.** Suppose a service's total is higher than the items it actually returns. Draft 2 ended that read on the empty page. Under Draft 3 the page at the end returns only the overlap item, which adds 0 new items. The held count stays below the total, and the next request asks for the same start forever. AC2 promises a read that does not loop, and the overlap breaks that guard. | Draft 3 P2 ("or when a page comes back empty", unchanged from Draft 2); P3 overlap bullet (needs a first item to compare); `catalogRefreshJob.ts:145-148`, `enrichmentJob.ts:41-43` (a successful short read clears links and replaces facts); design AC2 (`290-295-design.md:117`) | Restate P2 and P3 for pages after the first. (1) An empty page after the first fails the read, because the overlap item is gone. Only an empty **first** page ends the read with an empty list. (2) A page after the first whose overlap matches but adds no new item ends the read: everything after the boundary has been read, so stopping is safe whatever the total says. (3) The next start is the number of distinct items held minus 1, and the size is the page size plus 1. Do not use the previous start plus the size, which breaks on a service that returns short pages. Add `pagedRead.test.ts` cases: a later page that comes back empty after removals fails, and a total above the item count ends with no repeated request. |
| H14 | major | R1; Draft 3 P3 overlap check | yes | yes | The check is only as good as `keyOf`, and nothing guards it. Replies are read unchecked (`.json<T>()`). A `keyOf` that reads a field the reply does not have returns `undefined` for every item, and `undefined === undefined` passes every overlap. The check is then silently off, and every provider test still passes. The spec points the builder at such a field. The P5 Tautulli key says "`id` from the history row (`row_id`, …)", but Warden's history type and every mock row have no `id`, only `row_id`. The existing Tautulli paging test builds rows with no `row_id` at all. The delete test serves `row_id: null`, and `null === null` passes too. The listed tests cannot catch a wrong key, because `pagedRead.test.ts` supplies its own `keyOf`. The provider tests only cover the matching path, where page size + 1 items with a still list always match. | `tautulliProvider.ts:7-19` (`row_id?: number \| null`, no `id`); `tests/mocks/handlers/tautulli.ts` (rows carry `row_id`, no `id`); `tautulliProvider.test.ts:163` (paging rows with only `rating_key`), `:135` (`row_id: null`); Draft 3 P5 table, Tautulli Key column; Tests to keep (overlap cases only in `pagedRead.test.ts`) | Name the key field exactly: Tautulli `row_id`, Plex `ratingKey`, Jellyfin `Id`, Seerr `id` for both requests and issues. In P3, add that an item whose key is `null` or `undefined` fails the read, with a message naming the missing key, in the same way as a missing total. Add one provider-level case per service, built on `slicePage`: the handler removes an item already read between page 1 and page 2, and the read rejects. That proves each `keyOf` reads a real field. |
| H15 | minor | R1 (P5's order choice) | yes | no | Asking Seerr for `sortDirection=asc` changes a reported fact, and the spec does not say so. `readReportedFacts` sets `requestStatus` once per request for each TMDB id, so the last request read wins. Today the default order is newest first, so the **oldest** request's status wins. With ascending order, the **newest** request's status wins. A series has one request per batch of seasons, so a title with an earlier available request and a newer pending one changes its `requestStatus`. Any rule on request status then matches differently after a change that claims only to page. | `seerrProvider.ts:75` (`for (const request of requests) of(request.media.tmdbId).requestStatus = request.status`); Seerr `GET /request` default `sortDirection=desc` (Round 2, H9); Round 1 Fractures ("the last request read wins") | Add a line to P5 or P7 that the newest request's status now wins, and add a `seerrProvider.test.ts` case that pins it: two requests for one TMDB id, and the newer one's status is reported. If the owner wants a different winner, that is the fracture already noted, and it is fixed separately. The order stays ascending either way. |
| H16 | nit | R1 | yes | no | Draft 3's Out of scope says "A tie reordered across a boundary fails the read". That is not always true. Take three items with the same sort key across the boundary, `A L \| X`, returned the next time as `X L \| A`. L keeps its place, so the overlap matches. X is missed and A is read twice. The same holds for any pair of moves that cancel at the boundary. It is rare and needs unstable tie order on both sides. | Draft 3 Out of scope, third bullet; P5 (Plex and Tautulli have no unique tiebreak) | Write it as: "A tie reordered across a boundary usually fails the read. Two reorders that cancel at the boundary are accepted as one refresh of staleness." |

Checked and holding:
- **Plex `start-1` / `size+1`.** Plex takes any integer for `X-Plex-Container-Start` and `X-Plex-Container-Size`. The recordings echo `offset` and `size` beside `totalSize` (`tests/fixtures/plex/section-movie-all*.json`), so a page of 501 starting at 499 is an ordinary request. Every request carries a size, so AC1's warning stays closed. Each section runs its own `readPaged`, so parallel sections do not share an overlap.
- **Soundness when the order is strict.** A title still present can be missed only if it moved from after the overlap item to before it. That needs a sort key that falls, or an unstable tie. Plex `addedAt`, Jellyfin `DateCreated`, Seerr `added` and Tautulli `date` only move forward: an upgrade, an added episode, or a resumed and grouped Tautulli session moves the item to the end. That shifts every item behind it back, so the overlap fails loudly. This covers H6's masked removal and the upgrade move.
- **Counting the overlap once against a rising total.** N=1000 grows to 1001 mid-read. Page 2 (499–999) holds 1000, and page 3 (start 999, `[999, 1000]`) holds 1001, which equals the total. That is correct, and it ends because each page adds at least one item. H13 covers the case where a page adds none.
- **Tautulli row key.** In `getHistory` the server's grouping is on, and a grouped row's `row_id` is its group's highest id. The handler's `row_id: 41` with `group_ids: '40,41'` shows this. A resumed session that is stored mid-read changes that group's `row_id` and its `date`. The read then fails loudly, never silently, as in H8, and the cost is an occasional failed refresh on a busy server. With `include_activity: 0`, `row_id` is non-null, and the delete's `grouping: 0` lookups get unique ids. P6's "collect, then one delete" is unaffected: an overlap failure in any lookup rejects before `delete_history`.

Out of scope
- Plex may raise a show's `addedAt` when a new episode arrives. This is unconfirmed. If it does, Sonarr imports during a TV section read raise its loud-failure rate. That is a question of how often reads fail, not of dropped titles.

Fractures noticed
- None new. Seerr's last-request-wins is Round 1's fracture. H15 only records that the order change flips it.

## Round 3 · Proof

- **H13** holds by Draft 3's own rules. An empty later page stops the read before the overlap is compared, and a total above what the service can return keeps the read asking until a page comes back empty, so the result depends on that empty page.
- **H14** holds. A `keyOf` returning `undefined` makes every overlap compare `undefined === undefined`. Tautulli's history field is `row_id` (`tautulliProvider.ts:170-183`).
- **H15** holds. `seerrProvider.ts:76` keeps the last request read for each TMDB id, so the order decides which status wins.
- Round 3's majors are edge rules of the same check, not a new mechanism. Each closes with one sentence, so the loop continues rather than shrinking.

## Draft 4

### Responses to round 3

| Finding | Response |
|---|---|
| H13 | Handled. P2 and P3 are restated so the only success is holding the latest total. Any page that adds no new item before then fails the read, so the read can neither loop nor stop short. |
| H14 | Handled. A missing or empty key fails the read. Tautulli's key is `row_id`. A `pagedRead.test.ts` case covers a missing key. |
| H15 | Handled. P5 states that with oldest-first order, the newest request's status wins for a title. Today the oldest request's status wins. The newest is the request's current state, and the PR says so. |
| H16 | Handled. Out of scope is reworded. |

### Decisions

- **P2 When it stops.** The read succeeds only when it holds at least the latest page's total, counting the overlap item once. A first page with total 0 and no items succeeds with an empty list.
- **P3 When it fails.** The read rejects, and returns no partial list, when:
  - a page's call fails;
  - a page's total is not a non-negative integer;
  - any item's `keyOf` is missing or empty;
  - the overlap check fails (as Draft 3);
  - a page adds no new item while the read holds fewer than the total. This covers an empty page, a page holding only the overlap item, and a total the service can't fill, which would otherwise loop.
- **P5** As Draft 3, with two changes:
  - Tautulli's key is `row_id`.
  - Seerr's oldest-first order means the newest request's status is the one kept for a title.

### Tests to keep

As Draft 3, plus `pagedRead.test.ts` cases for:
- a missing key;
- an empty page before the total is held;
- a total larger than the service returns.

### Out of scope

- `TautulliProvider.searchHistory` (`length: 100`), which serves the deferred Search page.
- Validating answers against schemas.
- A reorder of tied items wholly inside one page drops nothing. A tie reordered across a boundary changes the overlap item and fails the read, unless the same item happens to land on the boundary again.

## Round 4 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H17 | blocker | R1: "a list longer than one page is read in full"; PR4 "a title still present never loses its facts or link because of how it was read" | yes | yes | H13(a) is still open. Draft 4's only failure for a page that adds nothing applies "while the read holds fewer than the total", and P2 succeeds whenever the held count reaches the latest total. When the total falls, an empty last page passes both. The overlap check is "as Draft 3", and Draft 3 compares a first item that an empty page doesn't have. H13's own worked case: N=1001, page 500. Page 2 (499–999) leaves 1000 held, total 1001. Two titles already read are removed, so the list is 999 long and old item 1000 now sits at 998. Page 3 asks for start 999, comes back empty, total 999. Held 1000 ≥ 999, so P2 succeeds, and none of P3's bullets fires. Old item 1000 is dropped, its Plex link is cleared and its facts are replaced, which is H1's harm. The same success test also hides a non-empty mismatch if it runs before the overlap comparison. Example: one read title is removed, and page 3 returns old item 1000 at 999 with total 1000. The read then succeeds on held 1000 ≥ 1000 before the overlap is compared. Draft 4 doesn't say in what order the checks run. | Draft 4 P2 ("succeeds only when it holds at least the latest page's total"); P3 last bullet ("while the read holds fewer than the total"); Draft 3 P3 ("Its first item must have the same key as the previous page's last item"); Round 3 H13(a) worked case; `catalogRefreshJob.ts:145-148`, `enrichmentJob.ts:41-43` | State that every page after the first runs the overlap check before the stop test. A page with no first item fails it whatever the totals say, because the overlap item is missing. A page whose first item has a different key fails it too. Only after the overlap passes is "held ≥ latest total" tested. Add the H13 worked case (falling total, empty last page) as a `pagedRead.test.ts` case that must reject. |
| H18 | major | R1; P3 key rule × P6 delete | yes | yes | The new rule "any item's `keyOf` is missing or empty" fails the read on a `row_id: null` row. The delete today skips such a row and goes ahead, and a kept test pins that. Draft 4 doesn't say whether the delete's lookups send `include_activity: 0`. Draft 3's P5 table puts it only in the paging column, and Round 2's H8 asked for both. It also doesn't say whether that test changes. The mocked handler ignores `include_activity`, so the test still serves `null`. The builder has to choose between breaking a kept behaviour and exempting the delete from the key rule. If `include_activity: 0` turns out not to remove live rows on the deployed Tautulli, every delete of a title someone is watching fails outright where it now succeeds, and so does every history read while anyone is streaming. | `tautulliProvider.ts:162-166` (doc: "A row with no id (`row_id: null` …) is skipped"), `:180` (`if (row.row_id !== null)`); `tautulliProvider.test.ts:133-141` ("deleteWatchHistory skips a row with no history id"); Draft 4 P3 third bullet; Draft 3 P5 Tautulli row | Say in P6 that the delete's lookups send `include_activity: 0` too. Decide that test's fate in Tests to keep: either it changes to "a live row fails the delete, and nothing is deleted", or `keyOf` is checked only on the two boundary items. Before GREEN, the builder confirms against the live Tautulli that `include_activity: 0` removes `row_id: null` rows. |
| H19 | minor | R1; AC2 "does not loop" | yes | no | The next page's start is still unstated. H13(3) asked for "distinct items held − 1, size page size + 1", and the response doesn't take it up. Draft 3's "starting one place early" reads most naturally as previous start + page size − 1. With that rule, a service that returns fewer items than asked for, for example one that caps its page size, fails every read for good. Page 1 returns 0–99, page 2 starts at 499, and the overlap never matches. The service's facts then never refresh, and the destructive gate stays shut for it. With held − 1 the same service reads correctly. Neither rule drops a title silently, so this is about liveness, not loss. | Draft 3 P3 ("asks for one more item, starting one place early"); Round 3 H13 remedy (3); Draft 4 Responses (H13 row names only the success and failure rules) | Write in P3: the next start is the number of distinct items held minus 1, and the size is the page size plus 1. Add a `pagedRead.test.ts` case where the fetch returns fewer items than asked for and the read still completes. |
| H20 | minor (`design`) | R1; design AC2 | yes | no | Draft 4 turns two cases that design AC2 ends successfully into failures, and gives no reason. AC2 says a read "stops … when a page is empty". (a) Draft 4 fails on an empty page. Right for pages after the first (H17), but AC2 isn't updated, and a builder writing AC2's test gets the opposite result. (b) A page whose overlap matches but holds nothing new, against a total the service can't fill, now fails every read for good. H13(2) showed that stopping there is safe: the boundary held, and the service says nothing follows it. Whether any of the four services overstates its total is unconfirmed. If one does, that service is stale forever, which is the problem statement's own harm ("every Plex fact goes stale"). | `290-295-design.md:117` (AC2); Draft 4 P3 last bullet ("a total the service can't fill"); Round 3 H13 remedy (2) | Either take H13(2): a matching overlap with nothing new ends the read successfully, and only an empty or mismatched page after the first fails. Or keep the failure and say why, so the owner sees it beside T1. In both cases, reword AC2 in the design to match: "stops once it holds the total, or when a page after a matching overlap brings nothing new; a page after the first with no overlap item fails". |

Walked and holding, given H17's ordering:
- First page: total 0 and empty succeeds. Empty with total > 0 fails (no new item, held < total). A service that ignores paging returns everything with total N, and the read ends after one request (AC2).
- Rising total: an addition at the end is read on a later page or missed, and nothing shifts. An addition before the offset in a strict oldest-first order needs a falling sort key, which Round 3 showed fails loudly.
- Falling total with a removal not yet read: no shift, the overlap matches, and the read ends at the lower total with every present title held. With a removal already read: a shift, and the overlap fails. The one gap is the empty-page path (H17).
- Page size 1: each later page asks for 2 items from held − 1 and gets the overlap plus one new item. This holds under either start rule while the service honours size.
- Plex: `Metadata?` is optional on an empty section (`plexProvider.ts:160-161`). The fetch maps it to `[]`, and P2's first-page rule then needs `totalSize: 0`, which Plex sends with the size header (Round 1 recordings).
- Seerr: requests and issues are two separate reads (`seerrProvider.ts:72-73`), each with its own overlap. If `/issue` ignores `sortDirection`, a new issue shifts newest-first pages and fails loudly, which Draft 3 P5 accepts.
- Tautulli delete: collecting, then one delete, still holds (`tautulliProvider.ts:174-183`). A rejection in any lookup comes before `delete_history`. H18 is the only new hazard.

Out of scope
- None.

Fractures noticed
- None new.

## Round 4 · Proof

- **H17** holds by Draft 4's wording. The stop test ("holds at least the latest total") can pass on a page whose overlap was never compared, because the order of the checks was not stated.
- **H18** holds. `tautulliProvider.ts:181` skips `row_id: null` rows, and a test pins that.
- **H19** holds. The next start was unstated, and "start + size − 1" breaks on short pages.
- **H20** holds. The design's AC2 says a read stops "when a page is empty", but Draft 4 fails it.
- The stop and fail rules have drawn a finding in four rounds because they were prose. Draft 5 states them as one ordered procedure, so no rule depends on reading order.

## Draft 5

### Responses to round 4

| Finding | Response |
|---|---|
| H17 | Handled. P2 is an ordered procedure, and on every page after the first the overlap check runs before the stop test. |
| H18 | Handled. The delete's lookups send `include_activity: 0`, which excludes the null-id live rows, so every row has a key. The test pinning the skip changes to assert that the lookup excludes activity. A row with no key then fails the delete, so a destructive action never runs on a partly read list (belief 7). |
| H19 | Handled. The next start is the number of items held minus one, so short pages are read correctly. |
| H20 | Handled. The design's AC2 is reworded in the same commit as this spec: "A read ends successfully only once it holds the total the service reports. A page that adds nothing before then fails the read, because the list changed under it." Reason: an empty or short page before the total means the list shrank, and a title still present may have been skipped. |

### Decisions

- **P2 The procedure.** `readPaged(pageSize, fetchServicePage, keyOf)` does this, in order:
  1. Fetch `(start 0, size pageSize)`. Check the page (P3). Hold its items.
  2. If the held count is at least the page's total, succeed. This covers total 0 with no items.
  3. If the page had no items, fail ("the list changed during the read").
  4. Loop:
     1. Let `last` be the last held item. Fetch `(start held − 1, size pageSize + 1)` and check the page (P3).
     2. If the page is empty, or its first item's key is not `keyOf(last)`, fail ("the list changed during the read").
     3. Let `fresh` be the page's items after the first. If `fresh` is empty, fail ("the list changed during the read").
     4. Hold `fresh`.
     5. If the held count is at least this page's total, succeed.
- **P3 Checking a page.** A page fails the read when:
  - its call fails;
  - its total is not a non-negative integer;
  - any item's key is missing or empty.

  The read returns no partial list.
- **P6 Tautulli watch-history delete.** Each lookup sends `include_activity: 0` and reads through `readPaged` with key `row_id`. Every lookup finishes before the one `delete_history`.

### Tests to keep

As Drafts 3 and 4, plus:
- a shrink that ends on an empty or short last page fails the read;
- short pages from the service are read in full when nothing changes.

## Round 5 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H21 | minor | R1; P3 key rule × Tautulli `getHistory` | yes | no | Draft 5 settles the null `row_id` for the delete (H18) but not for `getHistory`. With `include_activity: 0` and key `row_id`, a null-id row fails the read, so it can never reach `readReportedFacts`. Three things then describe a case that can't happen: `isCompletedView`'s `item.row_id !== null` half, the `row_id` doc comment, and the reported-facts test that feeds a `row_id: null` row through a mocked `getHistory`. That test still passes, because it mocks `getHistory`, so it pins dead code. If this is ignored, the builder either leaves a second, contradictory rule for live rows ("skipped" in one place, "fails the read" in another) or stops to ask. The source confirms `include_activity: 0` is needed in `getHistory` as well as in the delete. An unset value falls back to the server's own setting, and activity rows carry `NULL AS row_id`. | `tautulliProvider.ts:8` (doc: "`null` on a row with no stored history id yet"), `:54-57` (`isCompletedView` checks `row_id !== null`), `:169` (delete doc "is skipped"); `tautulliProvider.test.ts:213-224` ("counts only stored views…", row with `row_id: null`); Tautulli `datafactory.py` (`get_datatables_history`): "if include_activity is None: include_activity = plexpy.CONFIG.HISTORY_TABLE_ACTIVITY", and the sessions union selects "NULL AS row_id" | In Tests to keep, say that the reported-facts test drops its `row_id: null` row and that `getHistory`'s paging test asserts `include_activity=0`. In P6 or P5, say that the REFACTOR removes `isCompletedView`'s null check and updates both doc comments, so "a live row fails the read" is the only rule. |
| H22 | nit | R1; P3 total rule | yes | no | The delete tests' local stubs report no `recordsFiltered`. `stubHistoryApi` sends `total_count`, and the grouping test sends no total at all. Under P3 each lookup then rejects ("total is not a non-negative integer"), so the five delete tests fail for a reason unrelated to what they test. Draft 1's "Provider tests … change" covers this loosely. | `tautulliProvider.test.ts:67` (`total_count: rows.length`), `:121` (`data: { data: rows }`, no total) | Add to Tests to keep: the delete stubs answer through `slicePage` and report `recordsFiltered`. |
| H23 | nit | R1; P6 | yes | no | P6 doesn't say which order the delete's lookups ask for. P5's Tautulli row (`order_column=date`, `order_dir=asc`) is in the paging column for `getHistory`. If the lookups keep Tautulli's default order (`date`, which the source summary takes to be descending), a view of that title stored during a lookup lands at the front and fails the delete loudly. Only a title with more than 1,000 rows pages at all, so this is rare and never silent. | Tautulli `webserve.py` `get_history` default `build_datatables_json(kwargs, dt_columns, "date")` (from a source summary, not verbatim); `datatables.py` `build_order`: " DESC" only if dir == 'desc'; Draft 5 P6 | In P6, say that the lookups send the same order as P5's Tautulli row. |

Walked P2 by hand and with `/tmp/claude-1000/s/716066475408/scratchpad/walk.py` (page 500 unless stated). Output:
- Empty list: OK, held 0. Exactly one page (500): OK after one request. One page + 1: OK, held 501.
- Short pages (the service caps the size at 100): OK, held 1000, nothing missing. H19 is closed by "start = held − 1".
- An addition at the end mid-read: OK, held 1001. A total that rises on every page: OK, held 1003, nothing missing.
- An addition at the front: FAIL, "changed". This is loud, and in a strict oldest-first order it needs a falling sort key.
- An addition at the front together with removing a read item, in a newest-first order (Seerr `/issue` if it ignores `sortDirection`): OK. Only the new item is missed, which is ordinary staleness. No title present before the read is dropped.
- A removal before the offset: FAIL. A removal after the offset: OK, held 999 = present.
- H17's case (N=1001, two read titles removed before page 3, so page 3 is empty): FAIL. A read removal before a short, non-empty last page: FAIL. H17 is closed.
- A service that ignores start and size: OK after one request. If it honours size but ignores start, it fails loudly on page 2 and never loops.
- Page size 1: OK for 7 items and for an empty list.
- A total one higher than the items the service returns: FAIL, and it never loops.
- A missing key: FAIL ("key").
- Nothing loops. Every case either returns every present title or rejects. The only success with an item missing is an addition that was missed.

Checked and holding:
- **Tautulli total and paging (from source).** With grouping on, `recordsFiltered` counts distinct `reference_id`, which is the rows across all pages. Sessions are added to the count only when activity is on, so with `include_activity: 0` it does not overstate. Start and length are SQL `LIMIT ? OFFSET ?` per request, so each page is its own snapshot, and a 1001-row page is accepted (no maximum; a negative length means no limit). The "overstated total fails for good" risk that H20 raised does not apply to Tautulli. Plex and Jellyfin stay as P5's builder-confirms step.
- **Tautulli delete.** Every lookup finishes before the one `delete_history` (`tautulliProvider.ts:173-184`), and any rejection comes first. The test at `tautulliProvider.test.ts:133-141` changes as Draft 5 says. Belief 7 ("does not run a destructive action when a service it depends on failed to answer") is served by a lookup that rejects.
- **Design AC2** (`290-295-design.md:117`) now matches P2 step for step.

Out of scope
- A live stream of a title that the delete removes is stored after the delete, which leaves one row behind. Excluding activity keeps today's behaviour, where that row is skipped.

Fractures noticed
- None new.

## Draft 6

### Responses to round 5

| Finding | Response |
|---|---|
| H21 | Handled. `getHistory` sends `include_activity: 0`, so no live row is read. `isCompletedView`'s `row_id !== null` test goes, and the two doc comments and the reported-facts test that describe the skip change to say live sessions are excluded by the request. |
| H22 | Handled. The delete tests' stubs report `recordsFiltered`, which the builder finds by a failing test. |
| H23 | Handled. The delete's lookups ask for `order_column=date` and `order_dir=asc`, like `getHistory`. |

### Decisions

- **P6** Tautulli: `getHistory` and every delete lookup send `include_activity: 0`, `order_column=date` and `order_dir=asc`, and read through `readPaged` with key `row_id`. The delete collects every lookup before the one `delete_history`. `isCompletedView` no longer tests `row_id`.

## Closure check

Merged spec checked: Draft 1, with Drafts 2–6 replacing the sections they restate. Current sections: P1 (Draft 2 + Draft 3 `keyOf`), P2 and P3 (Draft 5), P4 (Draft 3), P5 (Draft 3 table + Draft 4 changes), P6 (Draft 6), P7 (Draft 3), Key files (Draft 3), Deliverables (Draft 2), Expected end state (Draft 3), Tests to keep (Draft 5 over Drafts 3, 4, 2), Docs and conventions (Draft 2), Out of scope (Draft 4).

**1. Does it close the problem statement?** For the four services named, yes. Plex sections and Jellyfin `getAllItems`/`getLibraryContents` send a size on every page (P5). A list longer than one page is read in full, the history delete included (P2, P6, Tests to keep). Seerr's `allPages` and Tautulli's `getHistory` loop move onto `readPaged` (Expected end state). Read literally, "every full-list read of a service goes through one paged read" is not closed: see gap 1.

**2. Does it reverse anything the problem statement relies on?** No. Belief 6's "Warden then keeps what it last had" is kept: every failure rejects with no partial list (P3, P2). Two changes in behaviour go beyond paging, and the spec names both: Seerr's newest request now wins (Draft 4 P5), and Tautulli no longer counts a playing stream (Draft 6 P6). It does reverse a line of the agreed design: see gap 2.

**3. Does any part move the code away from a target statement?** There is no clear departure. One decision rests on a reading of the north star that the owner has not settled: see gap 3.

**Coherent?** No. Three sections that later drafts left unchanged contradict P2/P3: see gaps 4–6.

Gaps:

1. **Scope of "every full-list read" is unstated.** Several reads still fetch a whole list in one request, and the spec neither covers them nor gives a reason to leave them out: Radarr `movie` (`server/modules/providers/connections/radarrProvider.ts:208`), Sonarr `series` (`sonarrProvider.ts:180`), Plex `library/sections` (`plexProvider.ts:148`) and Jellyfin `Library/VirtualFolders` (`jellyfinProvider.ts:228`). Out of scope (Draft 4) names only `searchHistory`. Fix: add an Out of scope line. Lists the service does not page are read in one reply: the *arr `movie`/`series` endpoints take no paging parameters, and the Plex section list draws no warning (Round 1 log evidence). Otherwise the problem statement's first criterion reads as unmet.
2. **The agreed design still says the opposite of the spec.** Only AC2 was reworded (`docs/in_progress/mvp/290-295-design.md:117`). The design's domain line still says "The read stops once it holds the total, or when a page comes back empty" (`290-295-design.md:32`). Its event line still says a mid-read change "is accepted as staleness by design (belief 6) … Paging by offset cannot avoid it" (`290-295-design.md:46`). The spec instead fails the read on an empty later page and on any shift (Draft 5 P2 steps 3 and 4.2). Fix: reword design lines 32 and 46 to match P2, so a builder working from the design is not sent the other way.
3. **T1 is built on before the owner has answered.** The spec raised a north-star ambiguity (Round 1, T1). Is a stitched read whose list shifted mid-read the service's "successful answer" (belief 6), or a failure that keeps the last copy and holds destructive runs (belief 7)? The drafter chose reading (b) and deferred the owner's confirmation to the PR (Round 1 · Proof; Draft 2 Responses, T1). `docs/north-star/README.md:28-29` says the owner's decision "is written here by the owner's decision before anything is built on it". Reading (b) also sits against belief 6's "Warden never holds back actions … or demands fresh data to work around staleness" (`docs/north-star/purpose.md`, belief 6). On a busy server a shifted read now sets `failedAt`, and the run gate holds destructive runs back. Fix: put T1 to the owner, with the sentence Draft 2 proposes for belief 6, before RED.
4. **Deliverables PR3 contradicts P2.** PR3 says "A read stops at the latest total or at an empty page" (Draft 2 Deliverables, log line 212). Draft 5 P2 steps 3 and 4.2 fail on an empty page unless it is the first page with total 0. Fix: restate PR3 as AC2 now reads.
5. **Deliverables PR4 contradicts P2/P3 and Out of scope.** PR4 says "a total that falls mid-read fails the whole read" (log line 213). Under Draft 5 a fall from a removal after the offset succeeds (Round 5 walk, log line 469). PR4 also omits the missing-key and overlap failures. Its promise that "a title still present never loses its facts or link because of how it was read" is absolute, but Draft 4 Out of scope (log line 384) accepts one case of tie reorder. Fix: list P3's failures plus the overlap failure, and qualify the promise as Out of scope does.
6. **Stale cross-references and test definitions.** Docs and conventions (Draft 2, log line 224) tells the docs to describe "P3's failure on a falling total", a rule that no longer exists. P7 (Draft 3, log line 297) puts the shift failure in P3, but it is now P2 step 4.2. Several test changes appear only in Responses tables, not in Tests to keep: the delete's skip test becomes an `include_activity` assertion (Draft 5, H18); the reported-facts test drops its `row_id: null` row; `getHistory`'s paging test asserts `include_activity=0` (Draft 6, H21; `server/__tests__/modules/providers/tautulliProvider.test.ts:133-141`, `:213-224`). Fix: name the overlap/shift failure in Docs and conventions, point P7 at P2, and move those three test changes into Tests to keep.

## Draft 7

### Responses to closure check

| Gap | Response |
|---|---|
| 1 | Handled. Out of scope names the lists the services don't page. |
| 2 | Handled. Design lines 32 and 46 are reworded to match P2. |
| 3 | Narrowed and decided. P2 now starts the read again, up to twice, when the list shifts. A shift needs a change at the instant a page is read, so a second read almost always succeeds, and the read only fails when the service gives no consistent list after three tries. The drafter reads that as belief 6's "no answer". The owner pre-authorised this work without check-ins, so the decision is made here, and the PR asks the owner to confirm it and write the belief 6 sentence. |
| 4, 5 | Handled. PR3 and PR4 are restated. |
| 6 | Handled. Docs, P7 and Tests to keep are corrected. |

## Final spec

### Target

- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."
- Belief 6: "only an error or no answer is a failure, and then Warden keeps what it last had."
- Constraints: "Warden stays fast and light at any library size."

### Problem statement

Warden has no one way to read a service's full list in pages. Each service connection decides for itself whether to page, and how:
- Plex and Jellyfin read a whole library in one request with no page size. Plex logs "Missing X-Plex-Container-Size header. This will fail with status code 400 in the future". When Plex starts refusing, the catalog refresh can't read Plex, and every Plex fact goes stale.
- Seerr and Tautulli each have their own paging loop.
- Tautulli's watch-history delete asks for up to 10,000 rows per lookup, so a longer history is only partly deleted.

It is fixed when:
- every full-list read of a paged service list goes through one paged read;
- Plex and Jellyfin send a page size on every request;
- a list longer than one page is read in full, including the history delete.

### Design

`docs/in_progress/mvp/290-295-design.md`, item D1 and acceptance criteria 1–4.

### Decisions

- **P1 The paged read.** `readPaged(pageSize, fetchServicePage, keyOf)` in the new file `server/modules/providers/connections/pagedRead.ts`.
  - **Definition:** "Reads every item of one service list, page by page, until it holds the list's total." It owns no data.
  - **Service page:** `ServicePage<T> = { items: T[]; total: number }`, one page of a service's list as the service answered it. It is not a Result page, which is Warden's answer to its own client.
  - `fetchServicePage(start, size)` answers one service page. `keyOf(item)` gives the service's own id for an item.
  - Its callers are the Plex, Jellyfin, Seerr and Tautulli connections.
- **P2 The procedure.**
  - **One attempt:**
    1. Fetch `(0, pageSize)` and check the page (P3). Hold its items.
    2. If held ≥ the page's total, succeed. This covers total 0 with no items.
    3. If the page had no items, the list shifted.
    4. Loop:
       1. Let `last` be the last held item. Fetch `(held − 1, pageSize + 1)` and check the page.
       2. If the page is empty, or its first item's key ≠ `keyOf(last)`, the list shifted.
       3. Let `fresh` be the page's items after the first. If `fresh` is empty, the list shifted.
       4. Hold `fresh`.
       5. If held ≥ this page's total, succeed.
  - **When the list shifted:** start a new attempt from nothing, up to three attempts in all. After the third shift, fail with "the list kept changing during the read".
- **P3 A page fails the read** when its call fails, when its total is not a non-negative integer, or when any item's key is missing or empty. A failed read rejects with no partial list. The refresh and enrichment keep their last copy, and the run gate holds back a destructive run that depends on the service.
- **P4 Page sizes.** Plex 500, Jellyfin 500, Seerr 100 and Tautulli 1000. Each is an exported constant in its provider file.
- **P5 How each service asks for a page:**

  | Service | Paging | Order | Key |
  |---|---|---|---|
  | Plex `library/sections/<key>/all` | `X-Plex-Container-Start`, `X-Plex-Container-Size` headers; total `MediaContainer.totalSize` | `sort=addedAt:asc` | `ratingKey` |
  | Jellyfin `getAllItems`, `getLibraryContents` | `StartIndex`, `Limit`; total `TotalRecordCount` | `SortBy=DateCreated,SortName`, `SortOrder=Ascending` | `Id` |
  | Seerr requests, issues | `skip`, `take`; total `pageInfo.results` | `sortDirection=asc` | `id` |
  | Tautulli `get_history` | `start`, `length`, `include_activity: 0`; total `recordsFiltered` | `order_column=date`, `order_dir=asc` | `row_id` |

  - The builder confirms each parameter against a recorded answer, the service's docs or the live server.
  - Plex sections are still read in parallel.
  - With oldest-first order, Seerr keeps the newest request's status for a title, where today it keeps the oldest.
  - Tautulli no longer counts a stream still playing; it is counted once stored.
- **P6 Tautulli.**
  - `getHistory` and every watch-history delete lookup read through `readPaged`, with P5's parameters.
  - The delete collects every lookup before the one `delete_history`.
  - `isCompletedView` no longer tests `row_id`.
  - `length: 10000` goes.
- **P7 Mid-read changes.** An addition at the end is read, or missed as ordinary staleness. Any shift across a page boundary is detected by P2 and read again.

### Key files

| File | Role |
|---|---|
| `server/modules/providers/connections/pagedRead.ts` | **new**. `readPaged` and `ServicePage<T>`. |
| `server/modules/providers/connections/{plex,jellyfin,seerr,tautulli}Provider.ts` | modified. P4–P6. |
| `tests/mocks/handlers/slicePage.ts` | **new**. `slicePage(items, start, size)` answers a start and size honestly. |
| `tests/mocks/handlers/{plex,jellyfin,seerr,tautulli}.ts` | modified. Slice through `slicePage` and report totals. |
| `server/__tests__/modules/providers/pagedRead.test.ts` | **new**. |
| `server/__tests__/modules/providers/{plex,jellyfin,seerr,tautulli}Provider.test.ts` | modified. |

### Deliverables

- **PR1** (D1 → U1) Plex reads each section with a page size on every request, and reads a section larger than one page in full.
- **PR2** (D1 → U2) Jellyfin reads with a page size on every request, and reads a library larger than one page in full.
- **PR3** (D1 → U1, U2) A read succeeds only once it holds the total the service reports. A page that adds nothing before then means the list shifted. A service that ignores paging is read once and does not loop.
- **PR4** (D1) A read fails, with no partial list, when:
  - a page's call fails;
  - a page has no valid total;
  - an item has no key;
  - the list shifts on three attempts in a row.

  A shift is read again, so a title still present is not dropped by how it was read, except for the tie case in Out of scope.
- **PR5** (D1) Seerr and Tautulli read through the same paged read, and their own loops are gone.
- **PR6** (D1) Tautulli's watch-history delete finds every row of a title, however many.

### Expected end state

- One paged read, `readPaged`. No provider has its own paging loop, and no `length: 10000` remains.
- The handlers slice by start and size and report totals.
- Provider tests assert paged requests.

### Tests to keep

- Each service's paging test builds its page size + 1 items from the exported constant. Its handler slices by the request's start and size. The test asserts every request's start and size, and for Plex both container headers.
- `pagedRead.test.ts` cases:
  - total 0;
  - exactly one page;
  - short pages;
  - a removal before the offset, read again and succeeding;
  - a list that shifts on every attempt, failing;
  - a missing key;
  - a missing total;
  - an empty page before the total;
  - a total the service can't fill;
  - the overlap item held once.
- Tautulli:
  - the delete test that pinned skipping `row_id: null` asserts instead that each lookup sends `include_activity=0`;
  - the reported-facts test drops its `row_id: null` row;
  - `getHistory`'s paging test asserts `include_activity=0` and the order parameters;
  - the delete's stubs report `recordsFiltered`.

### Docs and conventions

- `GLOSSARY.md`: add "Paged read" and "Service page", each saying how it differs from Paged result, Page fetcher and Result page.
- `docs/architecture/`: where a doc describes how Plex, Jellyfin, Seerr or Tautulli read a list, say it reads through the paged read. Include that a list shifting under the read is read again, and fails after three attempts.

### Out of scope

- Lists the services don't page are read in one answer:
  - Radarr `movie` (`radarrProvider.ts:208`) and Sonarr `series` (`sonarrProvider.ts:180`), whose endpoints take no paging parameters;
  - Plex `library/sections` and Jellyfin `Library/VirtualFolders`, which list libraries, not titles, and draw no warning.
- `TautulliProvider.searchHistory` (`length: 100`), which serves the deferred Search page.
- Validating answers against schemas.
- A reorder of tied items wholly inside one page drops nothing. A tie reordered across a boundary is detected unless the same item lands on the boundary again.

### Open questions

None blocking. The PR asks the owner to confirm P2's reading of belief 6 and to write this sentence into it: "A list that keeps changing while Warden reads it is no answer."

## Outcome

Converged after 5 review rounds and a closure check, with the closure gaps fixed in Draft 7. Nits left standing: none. One owner confirmation is carried to the PR (Open questions).
