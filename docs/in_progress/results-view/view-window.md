# Results view, step 1: what the owner is about to see, and a full-length grid

Spec log for step 1 of [#281](https://github.com/nokternol/warden/issues/281) (diagnosis and change list in the issue). Append-only: every draft, review, proof and response stays, in order.

## Draft 1

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

### Problem statement
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). The grid is only as long as the titles loaded so far, so the scrollbar shrinks and jumps as pages arrive.

This step gives each results list one owner of "what the owner is about to see", makes the grid the whole result's length from the first answer with loading placeholders, and has that owner, not a trigger, decide when the next page is needed. Fixed when:
- a list that has answered once is the whole result's height, and shows a loading placeholder for every title not yet loaded;
- the pages holding the titles the owner stops on always load, however fast they got there;
- a hidden tab's list draws nothing and asks for nothing.

Posters keep their own watcher in this step (step 3 moves them onto the owner). Pages still load in order (step 2 loads them by number).

### Decisions
1. **View window** (`ViewWindow`, new plain object, `src/lib/viewWindow.ts`): the positions in one results list the owner is about to see. Owns its state; knows nothing of React, pages or titles. Pattern: `src/lib/addressBar.ts` (plain object, `subscribe` plus a snapshot read, bound by a hook).
   - Told: `onScreen(first, last)` — the positions of the rows on screen changed; `hide()` and `show()` — its list left or came back to the screen; `reset()` — the request changed (filters or sort), so positions mean different titles. Time passing reaches it as its own timer.
   - Rule: a position is **wanted** once it has stayed on screen for the dwell time; it stops being wanted the moment it leaves. A position that passes faster than the dwell is never wanted. Hidden, nothing is wanted and no timer runs.
   - Reads: `wanted()` gives the wanted positions as one range (`{ first, last } | null`); positions on screen are contiguous, so the wanted ones are too.
   - Configured with `dwellMs`. Default 75ms, the poster dwell the design already uses.
   - Its timer events and the grid's events are applied by it alone, in the order they arrive; it decides the next state each time.
2. **On screen** means the rows the grid shows in its scroll area, plus one row either side. The grid works the positions out from the virtualizer's own visible range and column count, never from the overscan rows it draws ahead, and never from where the list sits in the page, so space above the grid cannot change it.
3. **`useViewWindow`** (new, `src/hooks/useViewWindow.ts`): one `ViewWindow` per list for the list's life, read through React's store binding. Tells it `hide`/`show` from the tab being shown, and `reset` when the request changes. Holds no state. Pattern: `src/hooks/useAddressBar.ts`.
4. **The grid is the result's length.** `VirtualMediaGrid` takes `total` (the count from the first answer) and lays out `ceil(total / columns)` rows. A position with no loaded title draws a placeholder card marked as loading (`aria-busy="true"` on the card, the existing `MediaCard.Skeleton` look). It reports the positions on screen to the view window whenever the virtualizer's visible range or the column count changes. It holds no loading state. The separate "fetching more" skeleton row goes: placeholders show what is still loading.
5. **Hidden lists draw nothing.** When its tab is not shown, the grid lays out no rows and reports nothing; the view window is hidden. This closes #282: a hidden grid no longer measures its rows as 0px and keeps adding more.
6. **The view window decides when the next page is needed.** While the last wanted position is past the titles loaded and more exist, the list asks for the next page; when a page arrives it asks again if the wanted range is still not covered. `usePaginatedMedia` gains `want(last)`: fetch the next page if `last` is past the loaded titles, none is on its way, and more exist. `BrowseResults` calls it with the window's last wanted position whenever that or the loaded count changes. The next-page trigger and its watcher are deleted. Loading in order stays until step 2.
7. **Before the first answer** the grid keeps today's flat skeleton grid (no total known yet).
8. **Names.** "View window" is a new glossary term: *the positions in one results list the owner is about to see; a position is wanted once it has stayed on screen for the dwell time.* It holds against the code: it is a window over the list's positions, and it is about what the owner views. Not "viewport" (that is the browser's) and not "range" (says where, not what).

### Key files
| File | Role |
|---|---|
| `src/lib/viewWindow.ts` | new: `ViewWindow`. Follow `src/lib/addressBar.ts` |
| `src/lib/__tests__/viewWindow.test.ts` | new: its unit tests, fake timers. Follow `src/lib/__tests__/addressBar.test.ts` |
| `src/hooks/useViewWindow.ts` | new: binding. Follow `src/hooks/useAddressBar.ts` |
| `src/components/VirtualMediaGrid/index.tsx` | modified: `total`, placeholders, reports on-screen positions, draws nothing hidden; skeleton row deleted |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx` | modified: a partly loaded long list; a hidden list |
| `src/components/BrowseResults/index.tsx` | modified: owns the list's view window via `useViewWindow`, passes `total` and `shown`, calls `want`; trigger deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: `want(last)` |
| `src/hooks/useSentinel.ts` | deleted |
| `GLOSSARY.md` | View window |
| `docs/architecture/media-page.md` | line 79: paging prose rewritten |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result with 48 loaded scrolls to the 2,000th position's row.
2. A position with no loaded title shows a placeholder card marked as loading; it turns into the title when its page arrives.
3. Positions the owner stops on become wanted after the dwell time; positions scrolled past faster never do.
4. A position stops being wanted as soon as it leaves the screen.
5. When the wanted positions run past the loaded titles, pages load until they are covered, even if the owner stopped there during a fast scroll.
6. A hidden tab's list draws no rows, wants nothing, and loads no pages; shown again, it reports its rows and loads what is wanted.
7. A change of filters or sort clears what is wanted; the new result's rows become wanted after the dwell as usual.

### Expected end state
- `ViewWindow` and `useViewWindow` exist; `useSentinel` and the grid's "fetching more" row do not.
- `VirtualMediaGrid` props: `items`, `total`, `shown`, `onScreen`, `renderItem`, `isLoading`, `density`, `className`; `isFetchingMore` is removed; `skeletonCount` stays for the first-answer skeleton.
- Tests expected to change: `VirtualMediaGrid.test.tsx` "renders a skeleton row when isFetchingMore is true" and "does not render skeleton row when isFetchingMore is false" (replaced by placeholder behaviours); `usePaginatedMedia.test.tsx` gains `want` cases; `fetchMore` stays until step 2.
- Media page and BrowseResults tests keep passing; a stale `fetchMore`-by-sentinel assumption is rewritten.

### Tests to keep
None yet.

### Docs and conventions
- GLOSSARY: View window.
- `media-page.md`: results load as the view window wants them; no trigger.
- Convention, written into `media-page.md`: only the view window decides what the owner is about to see; a grid, list or image never watches its own visibility.

### Out of scope
- Loading pages by number, cancelling page requests, dropping far pages (step 2).
- Posters following the view window, real image cancellation (step 3).
- Matches and run items lists (step 4).

### Open questions
None.

## Round 1 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major | each results list has one owner of "what the owner is about to see" | yes | yes | Decision 2 gets the virtualizer wrong: its visible range is worked out as if the grid starts at the top of the scroll container. No `scrollMargin` is set, and the filter bar, toolbar, padding, As-of line, readiness notice and status line sit above the grid inside `<main>`. "On screen" is shifted down by that height; once it exceeds a row (mini rows ~210px), the top rows the owner sees fall outside "range ±1 row" and are never wanted, while rows below the screen are. The issue's "not a cause: missing scroll offset" held only because overscan covered the gap; this plan drops overscan. | `virtual-core/dist/esm/index.js:521-534`, `:876-905`; `VirtualMediaGrid/index.tsx:185-192`; `AppLayout/index.tsx:39-41`; `pages/media/index.page.tsx:133-163` | Measure the grid's offset inside the scroll element, pass it as `scrollMargin`, convert to grid rows from that. Add a behaviour: with content above the grid, the top row the owner sees counts as on screen. |
| H2 | major | the pages holding the titles the owner stops on always load, however fast | yes | yes | The dwell rule can be built as a debounce ("wanted once the range has not changed for 75ms") and pass behaviours 3–5, but the issue rejected that. Intended: a position is wanted once it has been on screen for every moment of the last dwell time — the overlap of the on-screen ranges over that time. No behaviour checks slow continuous scrolling loads while moving. | issue #281 decision and rejections; spec Behaviours 3–5 | State the rule precisely; timer fires when the oldest report in the window expires. Add a behaviour for slow continuous scrolling. |
| H3 | major | the pages holding the titles the owner stops on always load | yes | yes | Paging can stall forever: `want(last)` refuses while anything is on its way, and BrowseResults re-calls only on last-wanted or loaded-count change. A page-1 revalidation (Retry/`refresh`), an error retry or an empty page leaves the count unchanged, so nothing calls again; placeholders stay "loading" for good. | `usePaginatedMedia.ts:103,106`; `BrowseResults/index.tsx:118`; Decision 6 | Have `want` record the wanted position and re-check whenever a request settles. Add a behaviour: owner stops while a refresh is on its way; the page loads once it answers. |
| H4 | major | a list that has answered once is the whole result's height | yes | no | A full-length grid hides load errors: `LoadError` and Retry render after the grid, so in a 2,000-title list a failed page shows "loading" placeholders at the owner's position and the error thousands of pixels below. | `BrowseResults/index.tsx:114-118`; `usePaginatedMedia.ts:110` | Decide where a page failure shows: at the placeholders, or pinned to the screen. Placeholders must not say "loading" for a failed page. |
| H5 | major | the pages holding the titles the owner stops on always load | yes | no | Tab switching changes: both tabs share `<main>`'s scroll and nothing resets it. Today the other tab's short list pulls the position back; with full-length lists, switching while deep in Movies opens Series at the same depth, and in-order loading then queues every Series page before it. | `AppLayout/index.tsx:39`; `grep -rn "scrollTo\|scrollTop" src` → none; `useMediaView.ts:91`; Decision 6 | Decide what a tab switch shows: each tab's own last position, or the top. Record or remove the interim cost of in-order loading for jumps. |
| H6 | major | each results list has one owner of "what the owner is about to see" | yes | no | `useViewWindow` resets "when the request changes", but BrowseResults never sees the request: `MediaSlice` has no request identity. The builder would guess (key prop, `isLoading` edge, `total` change), each behaving differently on refresh. | `BrowseResults/index.tsx:18-33,41-60`; `pages/media/index.page.tsx:163-172` | Name the signal, e.g. `requestKey` on `MediaSlice` from `usePaginatedMedia` (`:39`); a refresh of the same request does not reset. |
| H7 | major | each results list has one owner of "what the owner is about to see" | yes | yes | Planned tests would pass without testing: jsdom's `getBoundingClientRect` returns 0, so measured rows are 0px, the range covers every row, everything is "on screen", `getTotalSize()` is 0. A page test with a large total would fetch every page. The setup comment about `innerHeight` is misleading: the resize observer mock gives 800px. | `VirtualMediaGrid/index.tsx:191`; `tests/setup/vitest.ts:8-27,31`; `virtual-core index.js:627-645,876-905` | Specify test design: ViewWindow in unit tests with fake timers; grid tests stub row height so an 800px scroll area shows a known number of rows, assert `onScreen` excludes overscan and drawn height is rows × height; page tests keep totals equal to loaded unless testing paging. |
| H8 | major | each results list has one owner of "what the owner is about to see" | yes | no | Name: "view" already means the **Media view** (tab, filters, sort; `view.showTab`) in the glossary and on the page, so `ViewWindow` beside `view` reads as part of it. "Window" also suggests the on-screen range, not the dwelled `wanted()` range. | `GLOSSARY.md:69`; `useMediaView.ts`; `index.page.tsx:287-329` | Keep the definition; pick a name without "view" that says "about to be seen", e.g. Sight window (`SightWindow`, `useSightWindow`), with a glossary line distinguishing it from Media view and the browser viewport. |
| H9 | minor | a hidden tab's list draws nothing and asks for nothing | yes | no | "Asks for nothing / loads no pages" is wrong: the hidden tab's first page must load for the tab count. | `index.page.tsx:278-279,315-326` | Say "loads no page beyond the first". |
| H10 | minor | a list that has answered once is the whole result's height | yes | no | If the total exceeds what pages deliver (data changed, empty page stops `getKey`), positions past the delivered titles stay "loading" forever. | `usePaginatedMedia.ts:47,104` | Define what shows when no more pages can come: shrink to loaded, or stop marking loading. |

Fractures noticed
- `src/components/MediaPoster/index.tsx:20` has its own `DWELL_MS = 75`; the window default duplicates it until step 3.
- `src/components/VirtualMediaGrid/index.tsx:9` caps `SKELETON_KEYS` at 96; per-position placeholders need per-position keys.
- `src/lib/api/usePages.ts` does the paging job under another name (in #281, step 4).

## Round 1 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | major | "Next pages sometimes never load" / "the grid is only as long as the titles loaded so far" | Decision 6's sequential `want(last)` is throwaway (step 2 replaces it) and unsafe: with a full-height grid, dragging to the 2,000th position fetches every page before it and keeps them all, against "loads lazily and in stages only what the owner is about to see" and the issue's "never load the whole library's data". | The window drives page loading; the grid is full-length. | Fold by-number page requests into this step, or stop `want` asking for pages before the first wanted position; or don't ship the full-length grid until step 2. |
| O2 | minor | "next-page trigger from its own visibility watcher" | `want(last)` keeps the in-flight guard refs and a re-ask loop, which exist only for the trigger race and step 2 deletes. | Needed pages load with no duplicates or losses. | Idempotent `setSize(max(size, ceil((last+1)/PAGE_SIZE)))`; delete the guard refs and the re-call on loaded count. |
| O3 | nit | "each decide on their own which titles the owner is about to see" | `hide()`/`show()` and `reset()` add three events beside `onScreen`. | Hidden wants nothing; a changed request clears wanted. | Hidden is `onScreen(null)`, which the grid sends when it draws nothing; keep `reset()`. |

Fractures noticed
- `src/components/VirtualMediaGrid/index.tsx:95`, `:150`: `getColumnCount` and `getEstimatedRowHeight` repeat the density branching.
- `src/lib/api/usePages.ts`: same job as `usePaginatedMedia` (in the issue's roots).

## Round 1 · Proof

- **H1** holds: in the Ladle repro of the Media page (2026-12-07, `.tdd/diagnosis-281.md`) the grid started 170px below the scroll area's top and the drawn range was shifted by 170px; only 5 rows of overscan (~1,900px) covered it.
- **H7** holds, worse than stated: a vitest harness rendering `VirtualMediaGrid` with 2,000 items throws "Maximum update depth exceeded" — 0px rows make the virtualizer keep adding rows (the #282 mechanism). Any grid test with a long list must stub row height.
- **O1** holds by the target: in-order loading with a full-height grid loads every page before a jump; "never load the whole library's data" (owner, #281 decision) rules it out. No harness needed.
- **H3** rests on code reading (`want` refuses while a request is on its way; nothing re-calls when it settles); moot if paging is by number with one owner re-checking on settle.
- **H2** rests on owner intent (#281: "Slow scrolling loads; fast scrolling asks for nothing").
- **H4**, **H5** rest on owner intent: owner questions.
- **H6**, **H8**, **H9**, **H10**, **O2**, **O3**: drafting choices; no proof needed.

## Round 1 · Owner answers

- **H4** (where a failed page shows in a full-length list), owner 2026-12-07: "throw and handle in an error boundary." A page that fails is thrown from the list's render and caught by an error boundary around the results list (existing `src/components/ErrorBoundary/ErrorBoundary.tsx`, `fallback(error, reset)`), which shows the load error with Retry in the list's place; Retry resets the boundary and asks for the page again.
- **H5** (what a tab switch shows): asked, awaiting answer.
- **H5** (what a tab switch shows), owner 2026-12-07: "where you are would have to share a filters cache key. Where you are is in relation to the results, so a filter change or another total count change causes the where to be wrong." Read as: each tab keeps its own place in its own result; a change of that tab's filters, sort or total makes the place invalid, and the tab opens at the top.

## Scope change

Loading pages by number (issue #281 change list, step 2) moves into this spec. Proof O1: with a full-height list, in-order loading fetches and keeps every page before a jump, which the owner's constraint "never load the whole library's data" and the target's "loads lazily and in stages only what the owner is about to see" rule out. Step 2 of the issue therefore merges into step 1; issue steps 3 (posters) and 4 (matches, run items) are unchanged. The problem statement is rewritten to the merged scope.

## Draft 2

### Responses to round 1
| Finding | Response |
|---|---|
| H1 | Handled: Decision 3 measures the grid's offset in the scroll area and passes it as the virtualizer's scroll margin; Behaviour 3. Proof H1. |
| H2 | Handled: Decision 1 states the overlap rule and the timer; Behaviour 5 covers slow continuous scrolling. Owner intent (#281). |
| H3 | Handled by design: the paged result alone holds page requests and re-checks what is wanted whenever a request settles (Decision 5). Proof H3. |
| H4 | Handled: a failed page is thrown to an error boundary around the list (Decision 7). Owner answer. |
| H5 | Handled: each tab keeps its place for its own result (Decision 2); in-order loading is gone (Scope change). Owner answer. |
| H6 | Handled: the result's identity is the request key plus total, carried by the paged result (Decision 5). |
| H7 | Handled: test design in Decision 10. Proof H7. |
| H8 | Handled: renamed Sight window (`SightWindow`, `useSightWindow`), glossary entry distinguishes it (Decision 9). |
| H9 | Handled: Behaviour 9 says the hidden tab loads its first page only. |
| H10 | Handled: the length is the newest answer's total; positions a finished request left empty are not marked loading (Decision 5). |
| O1 | Handled: pages by number in this spec (Scope change). Proof O1. |
| O2 | Superseded: `usePaginatedMedia` and its guard refs are deleted (Decision 5). |
| O3 | Handled: nothing on screen is `onScreen(null)`; `hide`/`show` dropped (Decision 1). |

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 4: the server answers from a copy held in memory, so asking for any page is cheap.

### Problem statement
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see. Owns that state; knows nothing of React, pages or titles. Pattern: `src/lib/addressBar.ts` (plain object, `subscribe` plus snapshot read, bound by a hook).
   - Told `onScreen(range | null)`: the positions of the rows on screen, `{ first, last }`, or `null` when nothing of the list is on screen (hidden tab, empty list). Told `reset()`: the result changed, positions mean different titles. Time passing reaches it only as its own timer.
   - Rule: the **wanted** range is the overlap of every on-screen range reported during the last `dwellMs` (with the range in force at the start of that window). A position passes into it once it has been on screen for the whole dwell; it leaves the moment it leaves the screen. A position scrolled past faster is never wanted; slow continuous scrolling wants positions while still moving. Its one timer is set to when the oldest report in the window expires. `null` empties wanted and stops the timer.
   - Reads `wanted(): { first, last } | null`, `subscribe(listener)`.
   - Configured with `dwellMs`, default 75 (the dwell the posters already use).
   - It alone applies its inputs and timer, in arrival order, and decides the next state each time.
2. **Each tab keeps its place in its own result.** The sight window also keeps `place`: the first position on screen, recorded with the result's identity. When its list is shown again and the identity is the same, the grid scrolls back to that position; if the request (filters, sort) or total changed, `reset()` has cleared it and the list opens at the top. Shown at the top also when first shown.
3. **On screen** means the rows the virtualizer shows in the scroll area, plus one row either side, from its own visible range (not the overscan rows it draws ahead) and the column count. The grid measures its own offset inside the scroll area and passes it as the virtualizer's `scrollMargin`, so the space above the grid (filter bar, toolbar, As-of line, notices, status line) cannot shift it.
4. **`useSightWindow`** (new, `src/hooks/useSightWindow.ts`): one `SightWindow` per list for the list's life, read through React's store binding; calls `reset()` when the paged result's identity changes. Holds no state. Pattern: `src/hooks/useAddressBar.ts`.
5. **Paged result** (`PagedResult`, new plain object, `src/lib/pagedResult.ts`): one browse result of known length, held in pages, with gaps. Owns its pages and its requests. Pattern: `src/lib/addressBar.ts`.
   - Made with the request's fetch function (`(page, signal) => Promise<page answer>`), page size 48, and `keepPages` (default 2: pages within 2 of the wanted range are kept).
   - Told `want(range | null)` from the sight window. Asks, by number and all at once, for every page holding a wanted position that it neither holds nor is asking for. Cancels (aborts the request's signal) any request whose page no longer holds a wanted position. Drops held pages further than `keepPages` from the wanted range. Each time a request settles it re-checks the last wanted range, so nothing waits on another signal.
   - Reads: `total` (the newest answer's total; `null` before the first answer), `titleAt(position)` (the title, or nothing), `isLoadingAt(position)` (a request for its page is on its way, or will be made for a wanted position), `error`, and the first answer's `yearRange`, `records`, `findings`. A position past the titles a finished answer delivered is neither loading nor filled, so placeholders never say "loading" for nothing.
   - Identity: request key (encoded filters and sort, as `usePaginatedMedia` builds it today) plus total. A refresh of the same request with the same total keeps the identity.
   - `refresh()` drops held pages and asks again for the wanted ones; `retry()` clears the error and asks again.
   - The first page is always asked for when the result is made, so a hidden tab still shows its count.
6. **`usePagedResult`** (new, `src/hooks/usePagedResult.ts`): one `PagedResult` per request key, read through React's store binding; a new request key makes a new result and cancels the old one's requests. Replaces `usePaginatedMedia`; `useMovies`/`useSeries` call it with `api.media.browse.movie`/`.series`, passing `{ signal }` as the procedure's second argument (the API client forwards it). `null` request browses nothing.
7. **A failed page throws.** The list throws the paged result's error during render; an error boundary around the results list (existing `src/components/ErrorBoundary/ErrorBoundary.tsx`, with a `fallback`) shows `LoadError` ("Couldn't load movies", Retry) in the list's place. Retry calls `retry()` and resets the boundary.
8. **The grid is the result's length.** `VirtualMediaGrid` takes `total` and `titleAt`/`isLoadingAt` (or a `positionAt` reader) and lays out `ceil(total / columns)` rows; a position with no title draws a placeholder card, `aria-busy="true"` while loading (the `MediaCard.Skeleton` look). It reports on-screen positions to the sight window when the visible range, column count or scroll margin changes. When its tab is hidden it lays out no rows and reports `null`. It holds no loading state. Placeholder keys are per position (`SKELETON_KEYS`' cap of 96 does not apply). The "fetching more" skeleton row, `isFetchingMore` and the next-page trigger are deleted. Before the first answer it keeps today's flat skeleton grid.
9. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see: on screen for the whole dwell time; not the browser's viewport, and not the Media view (the page's tab, filters and sort). **Paged result** — one browse result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps nearby pages. Both own their state.
10. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch (records pages asked and signals aborted). Grid tests stub row height (a fixed `getBoundingClientRect` height) so the 800px scroll area of `tests/setup/vitest.ts` shows a known number of rows, and assert drawn height, placeholders and reported positions excluding overscan; jsdom's 0px rows otherwise make the virtualizer add rows without end (proof H7). Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `src/lib/sightWindow.ts` | new: `SightWindow`. Follow `src/lib/addressBar.ts` |
| `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts` | new: `PagedResult`. Follow `src/lib/addressBar.ts` |
| `src/lib/__tests__/pagedResult.test.ts` | new |
| `src/hooks/useSightWindow.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/usePagedResult.ts` | new; replaces `src/hooks/usePaginatedMedia.ts` |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified: use `usePagedResult` |
| `src/components/VirtualMediaGrid/index.tsx` | modified: full length, placeholders, scroll margin, reports positions, hidden draws nothing, restores place |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx` | modified: a partly loaded long list, a failed page, a hidden list |
| `src/components/BrowseResults/index.tsx` | modified: binds sight window to paged result, error boundary, `MediaSlice` from the paged result; trigger deleted |
| `src/pages/media/index.page.tsx` | modified: passes the paged results |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md` | Sight window, Paged result |
| `docs/architecture/media-page.md`, `docs/architecture/api-contract.md` | paging prose rewritten |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
3. With content above the grid, the top row the owner sees counts as on screen.
4. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
5. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while still moving.
6. A request whose titles the owner moved past before it answered is cancelled.
7. Pages far from the screen are dropped; coming back asks for them again.
8. A failed page shows "Couldn't load …" with Retry in the list's place; Retry asks again.
9. A hidden tab's list draws no rows and loads nothing beyond its first page; its tab count still shows.
10. Switching back to a tab returns to where the owner was in it; if that tab's filters, sort or total changed meanwhile, it opens at the top.
11. A change of filters or sort cancels the old result's requests and opens the new result at the top.
12. Kept: count, year range, refresh records and findings from the first answer; no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way.

### Expected end state
- `SightWindow`, `PagedResult`, `useSightWindow`, `usePagedResult` exist; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row and `isFetchingMore` do not.
- `MediaSlice` is read from the paged result; `fetchMore`/`hasMore`/`isFetchingMore` are gone.
- Tests expected to change: `VirtualMediaGrid.test.tsx` "renders a skeleton row when isFetchingMore is true" and "does not render skeleton row when isFetchingMore is false" (removed; placeholder behaviours replace them); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (its kept behaviours move to `pagedResult`/`usePagedResult` tests, `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx` updated to the new reads.

### Tests to keep
- A grid test with a long list and stubbed row height (guards against the 0px expansion, proof H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result.
- `media-page.md`: results load as the sight window wants them, through the paged result; written convention: only the sight window decides what the owner is about to see; a grid, list or image never watches its own visibility.
- `api-contract.md:119`: the paged result is the one client place that pages a browse.

### Out of scope
- Posters following the sight window and real image cancellation (issue step 3).
- Matches and run items lists (issue step 4).
- `src/components/MediaGrid` (exported, used only by its test): separate check.

### Open questions
None.

## Round 2 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | "the scrollbar shrinks and jumps" / "whole result's height" | yes | yes | Row heights stay estimate-then-measure, so the full-length grid only roughly matches the result's height and keeps changing as rows are drawn and pages arrive (6 cols: estimate 320, placeholder ~336, card ~342+; ~7,000px over 334 rows appears only as rows are measured). A drag to the end lands short; each arriving page resizes rows; rows above trigger scroll corrections. | `VirtualMediaGrid/index.tsx:187,191`; `MediaCard/index.tsx:65-79,105-115`; `MediaCard.module.css` `.title` 2-line clamp <768px; `virtual-core index.js:627-645` | Fixed row height per column width and density (2:3 poster + fixed content block); placeholder and card reserve the same lines; no per-row measurement. Behaviour: a page arriving changes neither total height nor scroll position; a drag to the end shows the last row. |
| H2 | major | "caches what it has loaded"; "nothing before them is loaded" | yes | yes | Under the overlap rule a Page Down or jump leaves `wanted` empty for the dwell; the drop rule ("further than `keepPages` from the wanted range") then drops every held page, including those on screen. `want(null)` (hidden tab, unmount) likewise drops page 1. Departs from "shows placeholders until data arrives … caches what it has loaded". | Draft 2 Decisions 1, 5 | Measure keep distance from the on-screen range (or last non-empty wanted), never from empty `wanted`; never drop a page holding an on-screen position; state what `want(null)` does. Behaviour: a Page Down within loaded titles shows them with no placeholder flash and no request. |
| H3 | major | "a request … moved past … is cancelled" | yes | yes | A cancelled request rejects with an abort error; built naively it sets `error`, Decision 7 throws, and "Couldn't load movies" replaces the list whenever the owner scrolls past a loading page. Silent in unit tests unless checked. | `src/lib/api/client.ts:46-52` | A request settled by its own cancellation changes nothing; unit case: cancel → no error. |
| H4 | blocker | "a failed page shows its load error with Retry" | yes | no | `AsyncBoundary` is declared "the one loading / error / empty / ready pattern"; `ErrorBoundary` is used only in `_app` for crashes. Decision 7 adds a second way to show a load failure — Belief 8. It also drops on-screen titles, which AsyncBoundary rules out ("a failed refresh of data already on screen keeps that data under the failure message"). | `AsyncBoundary/index.tsx:57-63`; `_app.page.tsx:9`; `grep -rn "<ErrorBoundary" src` → only `_app` | Make the owner's boundary the one pattern (it takes over AsyncBoundary's job, keeping its data rule), or put this evidence to the owner before building; record an interim second pattern in the fracture ledger. |
| H5 | major | one owner of what is about to be seen / of its pages | yes | yes | Lifecycle unspecified: asking for page 1 "when the result is made" invites a network effect in a render initializer; StrictMode double-invokes, giving a duplicate unaborted request or a dead result. Leaving the page neither aborts pages nor stops the window's timer. | `next.config.js:13`; `useAddressBar.ts:15-31,35-47` | Pure construction; requests and timers start in an effect; `close()` aborts all and stops the timer; StrictMode remount works. Behaviour: unmounting cancels in-flight requests. |
| H6 | major | one owner of its pages; Belief 6 | yes | yes | Pages are fetched minutes apart; each answers from the cache as it is then. Total from the newest answer but records/findings/yearRange from the first, old pages beside new: after a scheduled refresh, titles duplicate or vanish at page boundaries and the As-of line describes another copy. A total change resets mid-scroll — unspecified. Identity has no named read. | `server/modules/media/media.procedures.ts:154-167`; `contract/media.ts:136-149`; `usePaginatedMedia.ts:117-120` | Spot an answer from a different copy (records' `refreshedAt` or total differ); drop held pages, ask again, take records/findings/year range from the newest. Name the identity read; state what the shown list does on a total change, asking the owner if needed. |
| H7 | major | one owner … | yes | yes | Read shape left to guesswork: new `MediaSlice` fields, how `BrowseResults` reaches `want` (result in `MediaPage`, window in `BrowseResults`), and the grid's reader ("`titleAt`/`isLoadingAt` (or a `positionAt` reader)"). A mutable snapshot makes `useSyncExternalStore` miss changes: silent. | `addressBar.ts:144-152`; `BrowseResults/index.tsx:17-31,115` | Name an immutable snapshot per change; one reader shape; list MediaSlice fields; say how `want` reaches the result. |
| H8 | major | naming: Sight window | yes | no | `place` gives SightWindow a second job (restoring scroll), undwelled, needs result identity though it "knows nothing of pages"; "first position on screen" is ambiguous with the margin; glossary omits it. | Decisions 1, 2, 9 | Give the place its own holder (hook or grid), or add it to the definition; cleared only by `reset()`; first position of the first fully visible row. |
| H9 | major | naming: Paged result | yes | no | `refresh()` uses Warden's word for re-reading services (Refresh record, Catalog refresh) to mean re-fetch from Warden; its only caller is Retry, which `retry()` serves. | `GLOSSARY.md:32,59`; `BrowseResults/index.tsx:111` | Drop `refresh()`. |
| H10 | minor | naming: `keepPages` | yes | no | Reads as a count; means a distance, unit unclear. | Decision 5 | Rename (e.g. `keepNear`), define as pages either side of the on-screen pages. |
| H11 | minor | content above the grid | yes | no | Nothing names what re-measures the scroll margin; content above changes height without resizing the grid (status line, banners, wrapping filter bar), silently shifting "on screen". | `index.page.tsx:133-160,354-365` | Re-measure the offset on every range report, or observe the scroll content's size. |
| H12 | minor | Behaviours 10-11 | yes | no | "Opens at the top" ambiguous (page top or first row); nothing scrolls `<main>`. | `AppLayout/index.tsx:39-41`; no `scrollTo` in `src` | Say which top; the grid scrolls there when first shown or after `reset()`; test it. |
| H13 | major (target question) | "caches what it has loaded" | yes | no | SWR keeps every loaded page per request for the session (earlier filters or returning to Media show at once). One `PagedResult` per mounted hook drops that. Reading (a): cache only pages near the screen of the current result. Reading (b): also keep recent results across filter changes and visits (store outside the component, memory bound). | `usePaginatedMedia.ts:57-71`; Decision 6 | Ask the owner. |

Fractures noticed
- `src/lib/api/usePages.ts:12`: paging under another name (issue step 4).
- `src/components/MediaPoster/index.tsx:20`: own `DWELL_MS = 75`.
- `src/components/AsyncBoundary/index.tsx:62` vs `src/components/ErrorBoundary/ErrorBoundary.tsx:18`: two failure-display mechanisms.
- `src/components/VirtualMediaGrid/index.tsx:16,50`: density branching repeated.
- `src/components/BrowseResults/index.tsx:57-58`: "Owns no data" becomes false once it holds a sight window; `docs/architecture/media-page.md:79` repeats it.
- `docs/in_progress/mvp/plan.md:544`: names `usePaginatedMedia`; triage under the deletion rule.

## Round 2 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | nothing owns "what the owner is about to see" | `place` in `SightWindow` gives it a second job (scroll restoration). | Behaviour 10. | Keep `place` in the grid: record `{ first, identity }` on hide, compare on show. |
| O2 | minor | results grow one page at a time | `refresh()` has no consumer; Retry uses `retry()`. | Retry. | Drop `refresh()`. |
| O3 | minor | results grow one page at a time | `keepPages` configurable with one value. | Behaviour 7. | Module constant. |
| O4 | nit | nothing owns … | `dwellMs` option duplicates the posters' 75. | One dwell. | Shared exported constant. |
| O5 | nit | results grow one page at a time | Two hooks with one store shape, wired in `BrowseResults`. | One window, one paged result per list. | Not worth cutting; keep the wiring one small effect. |

Nothing rises above minor. No target blockers or questions.

## Round 2 · Proof

- **H1** holds: in the Ladle repro (2026-12-07) the estimate was 320px and rows measured 380px at 6 columns; rows drawn for the first time on the way up shifted the scroll position by +60px each. With a full-length grid the gap spans the whole result.
- **H2** holds by Draft 2's own rules (overlap empties `wanted` on any jump; drop rule measures from `wanted`). No harness needed.
- **H3** holds: `bind` forwards extra arguments to the oRPC client (`src/lib/api/client.ts:46-52`), whose options take `signal?: AbortSignal` (`node_modules/@orpc/client/dist/shared/client.i2uoJbEp.d.ts`); an aborted fetch rejects.
- **H4** holds: `AsyncBoundary` documents itself as "The one loading / error / empty / ready pattern" (`src/components/AsyncBoundary/index.tsx:62`); `<ErrorBoundary` appears only in `_app`. Rests on owner intent: owner question.
- **H5** holds: `reactStrictMode: true` (`next.config.js:13`).
- **H6** holds: each browse page reads `libraryCache.contentOf` at request time and returns that copy's `records` (`server/modules/media/media.procedures.ts:154-167`).
- **H7**, **H8**, **H9**, **H10**, **H11**, **H12**, **O1–O5**: drafting choices.
- **H13** rests on owner intent: owner question.
- Round count: in-scope blockers and majors rose (round 1: 9; round 2: 11), but round 2 reviews the merged scope (Scope change); all but H4 are new findings on the added paging, none repeat.

## Round 2 · Owner answers

- **H4**, owner 2026-12-07: option 2 — use the existing loading/error pattern (`AsyncBoundary`'s rule): the failure shows above the list with Retry and titles already on screen stay. No throw to `ErrorBoundary`. Supersedes Round 1 owner answer H4. Drafter's addition within it: a failed page's placeholders stop saying "loading" and say they could not load, so the owner deep in the list sees the failure where they are; Retry is the same action.
- **H13**, owner 2026-12-07: option 1 — cache only the current result's pages near the owner's position; nothing survives a filter change or leaving the page; coming back fetches again.
- **H6**, owner 2026-12-07: option 2 — when an answer comes from a newer copy, the shown list stays at its position and reloads the pages there from the new copy; titles may shift; the As-of line shows the newer copy. Returning to a tab whose total changed still opens at the top (Round 1 owner answer H5).

## Draft 3

### Responses to round 2
| Finding | Response |
|---|---|
| H1 | Handled: fixed row height per column width and density; placeholder and card reserve the same space; no per-row measurement (Decision 9); Behaviour 2. Proof H1. |
| H2 | Handled: keep distance measured from the on-screen pages, never from an empty wanted range; a page holding an on-screen position is never dropped; `onScreen(null)` drops nothing (Decision 5); Behaviour 8. Proof H2. |
| H3 | Handled: a request settled by its own cancellation changes nothing (Decision 5); Behaviour 7 includes no failure. Proof H3. |
| H4 | Handled: existing pattern, owner answer Round 2 H4 (Decision 8); Behaviour 10. |
| H5 | Handled: pure construction, `start()`/`close()` in an effect, restartable (Decisions 1, 5, 6); Behaviour 13. Proof H5. |
| H6 | Handled: an answer from a newer copy drops held pages, reloads at the same position, takes records/findings/year range from the newest (Decision 5); owner answer Round 2 H6; Behaviour 11. Proof H6. |
| H7 | Handled: immutable snapshot named, one reader, `MediaSlice` fields listed, wiring stated (Decisions 5–7). |
| H8 | Handled: `place` moved to the grid with its definition (Decision 3). |
| H9 | Handled: `refresh()` dropped; `retry()` only. |
| H10 | Handled: `KEEP_NEAR_PAGES` constant, defined as pages either side of the on-screen pages. |
| H11 | Handled: the grid re-measures its offset on every range report (Decision 4). |
| H12 | Handled: "the top" is the list's first row; the grid scrolls there (Decision 3); Behaviours 12, 14. |
| H13 | Handled: owner answer Round 2 H13, current result only (Decision 6). |
| O1 | Handled with H8. |
| O2 | Handled with H9. |
| O3 | Handled: module constant. |
| O4 | Handled: `DWELL_MS` exported from `sightWindow.ts`; posters adopt it in issue step 3. |
| O5 | Kept: the wiring is one effect in `BrowseResults` (Decision 7). |

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 6: "Everything Warden shows or uses says how current it is."

Belief 4: the server answers from a copy held in memory, so asking for any page is cheap.

### Problem statement
(Unchanged from Draft 2.)
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see. Owns that state only; knows nothing of React, pages, titles or scrolling. Pattern: `src/lib/addressBar.ts`.
   - Told `onScreen(range | null)`: positions of the rows on screen (`{ first, last }`), or `null` when none of the list is on screen. Told `reset()`: positions now mean different titles. Time reaches it only as its own timer.
   - Rule: **wanted** is the overlap of every on-screen range reported during the last `DWELL_MS` (including the range in force at that window's start). A position joins once on screen for the whole dwell and leaves the moment it leaves the screen; scrolled past faster, it is never wanted; slow continuous scrolling wants positions while moving. One timer, set for when the oldest report in the window expires. `null` or `reset()` empties wanted and stops the timer.
   - Reads: `snapshot(): { onScreen, wanted }` (a new object per change), `subscribe(listener)`.
   - `close()` stops its timer; it can be told again after `close()` (StrictMode remount).
   - `DWELL_MS = 75`, exported (posters adopt it in issue step 3).
2. **On screen** means the rows the virtualizer shows in the scroll area plus one row either side, from its visible range (not the overscan rows it draws ahead) and the column count.
3. **Place** (held by the grid, not the sight window): the first position of the first fully visible row, recorded with the result's request key and total when the list is hidden. Shown again with the same request key and total, the grid scrolls back to it; otherwise, and when first shown or after the request changes, it scrolls to the list's first row.
4. **Scroll margin.** The grid measures its own offset inside the scroll area on every range report and passes it as the virtualizer's `scrollMargin`, so content above the grid changing height cannot shift "on screen".
5. **Paged result** (`PagedResult`, new plain object, `src/lib/pagedResult.ts`): one browse result of known length, held in pages with gaps. Owns its pages and its requests. Pattern: `src/lib/addressBar.ts`.
   - Made (pure, no requests) with a fetch `(page, signal) => Promise<answer>` and the request key. `PAGE_SIZE = 48`; `KEEP_NEAR_PAGES = 2`: held pages within 2 pages either side of the pages holding on-screen positions are kept.
   - `start()` asks for page 1 (so a hidden tab shows its count). `close()` aborts every request; `start()` after `close()` works again (StrictMode remount).
   - Told `see({ onScreen, wanted })` from the sight window. Asks, by number and at once, for each page holding a wanted position that it neither holds nor is asking for. Aborts a request whose page holds no wanted and no on-screen position. Drops held pages beyond `KEEP_NEAR_PAGES` from the on-screen pages; never drops a page holding an on-screen position; `onScreen: null` drops nothing. Re-checks the last `see` whenever a request settles.
   - A request settled by its own abort changes nothing. A failed request sets `error` and leaves held pages.
   - **Newer copy.** An answer whose total or newest `refreshedAt` among its records differs from the held pages' is from a newer copy: drop every held page, keep the position, ask again for the pages holding wanted positions, and take total, records, findings and year range from it. The request key is unchanged, so the sight window is not reset.
   - Reads: `snapshot(): PagedSnapshot` (new object per change): `total` (`null` before the first answer), `at(position): { title } | { loading: true } | { failed: true } | null` (`null`: past what any answer can fill), `error`, `records`, `findings`, `yearRange`, `requestKey`. `subscribe(listener)`. `retry()` clears the error and asks again for the wanted pages.
6. **`usePagedResult`** (new, `src/hooks/usePagedResult.ts`): one `PagedResult` per request key, made in `useState`, `start()` in an effect and `close()` in its cleanup; a new request key makes a new result and closes the old one. Current result only: nothing survives a request change or leaving the page (owner, Round 2 H13). Read through React's store binding. Returns the snapshot plus `see` and `retry`. Replaces `usePaginatedMedia`; `useMovies`/`useSeries` call it with `api.media.browse.movie`/`.series`, passing `{ signal }` as the procedure's second argument. `null` request browses nothing.
7. **`MediaSlice`** becomes: `total`, `at`, `isLoading` (no answer yet), `error`, `records`, `findings`, `yearRange`, `requestKey`, `see`, `retry`. `BrowseResults` owns one `SightWindow` via **`useSightWindow`** (new, `src/hooks/useSightWindow.ts`; resets on `requestKey` change; `close()` on unmount; pattern `src/hooks/useAddressBar.ts`) and one effect passing each sight snapshot to `results.see`. `BrowseResults` no longer "owns no data": its doc comment and `media-page.md` say it binds the sight window to the paged result.
8. **A failed page** shows through the existing loading/error pattern (owner, Round 2 H4): `LoadError` ("Couldn't load movies", Retry) above the grid, titles already shown stay; the failed page's positions draw a placeholder that says it could not load, not loading. Retry calls `retry()`. No `ErrorBoundary`.
9. **The grid is the result's length.** `VirtualMediaGrid` takes `total`, `at`, `shown`, `onScreen` and lays out `ceil(total / columns)` rows of a fixed height for the column width and density: a 2:3 poster plus a fixed content block reserving the title lines and year slot. Card and placeholder both fill that block; no per-row measurement. A loading position draws a placeholder card with `aria-busy="true"` (the `MediaCard.Skeleton` look); a failed one draws the could-not-load placeholder; `null` draws nothing. Keys per position. Hidden (`shown` false): no rows, reports `null`, records its place. Holds no loading state. The "fetching more" row, `isFetchingMore`, `SKELETON_KEYS` cap and the next-page trigger go. Before the first answer it keeps today's flat skeleton grid.
10. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see: on screen for the whole dwell time; not the browser's viewport, not the Media view (tab, filters, sort). **Paged result** — one browse result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps pages near the screen, follows a newer copy. Both own their state.
11. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch recording pages asked and signals aborted. Grid tests run with the fixed row height in an 800px scroll area (`tests/setup/vitest.ts` gives every observed element 1200×800); with fixed heights the virtualizer does not measure, so jsdom's 0px rows (proof Round 1 H7) cannot expand the range. Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `src/lib/sightWindow.ts`, `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/addressBar.ts`, `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts`, `src/lib/__tests__/pagedResult.test.ts` | new. Same pattern |
| `src/hooks/useSightWindow.ts`, `src/hooks/usePagedResult.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified: `usePagedResult` |
| `src/components/VirtualMediaGrid/index.tsx` | modified: full length, fixed rows, placeholders, scroll margin, reports positions, place, hidden draws nothing |
| `src/components/MediaCard/index.tsx`, `MediaCard.module.css` | modified: card and skeleton fill one fixed content block; could-not-load placeholder |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: partly loaded long list, failed page, hidden list |
| `src/components/BrowseResults/index.tsx` | modified: sight window, wiring, new `MediaSlice`; trigger deleted |
| `src/pages/media/index.page.tsx`, `src/pages/media/Media.stories.tsx` | modified: new `MediaSlice` |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md`; `docs/architecture/media-page.md`, `docs/architecture/api-contract.md:119`; `docs/in_progress/mvp/plan.md:544` | terms; paging prose rewritten; plan mention triaged |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. A page arriving changes neither the list's height nor the scroll position; a drag to the end shows the last row.
3. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
4. With content above the grid, including content that changes height, the top row the owner sees counts as on screen.
5. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
6. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while moving.
7. A request whose titles the owner moved past before it answered is cancelled, and shows no failure.
8. A Page Down within loaded titles shows them with no placeholder and no request; pages far from the screen are dropped and asked for again on return.
9. A hidden tab's list draws no rows and loads nothing beyond its first page; its tab count shows.
10. A failed page shows "Couldn't load …" with Retry above the list, its positions say they could not load, and titles already shown stay; Retry asks again.
11. When an answer comes from a newer copy, the list stays at its position, reloads the pages there from the new copy, and the As-of line shows the newer copy.
12. Switching back to a tab returns to where the owner was; if its filters, sort or total changed, it opens at its first row.
13. Leaving the page cancels the lists' requests and timers.
14. A change of filters or sort cancels the old result's requests and opens the new result at its first row.
15. Kept: count, year range, refresh records and findings; no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way; the empty states.

### Expected end state
- `SightWindow`, `PagedResult`, `useSightWindow`, `usePagedResult` exist; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row, `isFetchingMore`, `fetchMore`, `hasMore`, `items` and `refresh` on `MediaSlice` do not.
- Tests expected to change: `VirtualMediaGrid.test.tsx` skeleton-row cases (removed); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (kept behaviours move to `pagedResult`/`usePagedResult` tests; `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx`, `media.page.test.tsx`, BrowseResults tests updated to the new `MediaSlice`.

### Tests to keep
- A grid test with a long list at fixed row height (guards against the 0px expansion, proof Round 1 H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result.
- `media-page.md`: results load as the sight window wants them, through the paged result; convention: only the sight window decides what the owner is about to see; a grid, list or image never watches its own visibility.
- `api-contract.md:119`: the paged result is the one client place that pages a browse.

### Out of scope
- Posters following the sight window and real image cancellation (issue step 3).
- Matches and run items lists (issue step 4).
- `src/components/MediaGrid` (exported, used only by its test): separate check.
- Making a thrown error the one failure pattern across pages (owner declined for now, Round 2 H4).

### Open questions
None.

## Round 3 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | the titles the owner stops on always load; hidden tab loads its first page | yes | yes | `start()` asks for page 1, but the abort rule cancels a request whose page holds no wanted and no on-screen position — page 1 whenever hidden or before a total. On a filter change, BrowseResults' effect (child) runs before MediaPage's `start()` (parent): the new result is told the old snapshot (asks deep pages by old positions), then the reset snapshot aborts page 1; aborts change nothing and only settled requests re-check, so the list loads forever. | view-window.md:363-365,369; BrowseResults (child) vs index.page.tsx:278-279; React runs child effects first | Exempt page 1 / pre-first-answer requests from abort; never tell a new result a snapshot from before its reset (create window and result together per request key, or ignore `see` until a reset snapshot). Behaviour: a filter change deep in the list loads the new first page. |
| H2 | major | the titles the owner stops on always load | yes | yes | A failed page is re-asked in a tight loop: it is neither held nor being asked for, and the re-check on settle asks again; a failing server is hammered and the failed placeholder never settles. | view-window.md:364-365,367 | Mark failed pages; don't ask again until `retry()` (say whether scrolling away clears it). Unit: asked exactly once until Retry. |
| H3 | major | failed page shows error with Retry | yes | yes | Retry does nothing when page 1 fails: with no total the grid reports no positions, nothing is wanted. `isLoading` stays true, so skeletons sit under the error; AsyncBoundary shows only the error when there is no data. | view-window.md:367,369,373; AsyncBoundary/index.tsx:76-77 | `retry()` asks page 1 when no answer yet; pre-answer failure shows LoadError without skeletons. Behaviour: page 1 fails, Retry loads it. |
| H4 | major | whole result's height; arriving page changes nothing | yes | yes | A changed row height never reaches the virtualizer: measurements memoise on count/padding/margin/key/enabled/lanes; estimates are read only for uncached indexes. Resize, density or sidebar changes keep old heights (overlap/gaps, wrong total). A hidden panel reports width 0; on show, first layout and place restore use width-0 heights. jsdom always reports 1200×800. | virtual-core index.js:408-416,497-498,807-811; VirtualMediaGrid/index.tsx:105-115; BrowseResults/index.tsx:81 | Call `measure()` when the fixed height changes; ignore width 0; restore place only once real width is known. Story/test: density change deep in the list keeps rows aligned. |
| H5 | major | whole result's height | yes | no | The fixed row height's source is unnamed: title lines follow a viewport media query (2 lines <768px), columns follow container width, text is rem. A JS formula reserving one line where CSS shows two spills cards into the next row, or ignores root font size. Silent in jsdom. | MediaCard.module.css:42-52; MediaCard/index.tsx:65-79,105-115; VirtualMediaGrid/index.tsx:16-48 | Name the source (CSS block height decided by container width, read by JS; or one probe card per width/density); say how many title lines are reserved at each width. |
| H6 | major | one owner of the pages; Belief 6 | yes | yes | "Differs", not "newer": requests sent before the switch answer from the old copy, each "differs" again, dropping everything and restoring the old total/records repeatedly. An abort after the response resolved still resolves. It also drops the page that brought the new copy. | view-window.md:365-366; client.ts:46-52 | On a newer copy, abort all in flight and ignore any answer whose signal was aborted, even if resolved; keep the bringing page. Unit: an old-copy answer after the switch changes nothing. |
| H7 | major | owner answers R1 H5 / R2 H6 | yes | no | Behaviour 12 can't be built: a hidden list asks for nothing, so it can't learn its total changed; the grid restores against the stale total, the next answer reveals the newer copy, and Decision 5 keeps the position. | view-window.md:359,366,402,364 | On show, ask page 1 again; restore the place only if its answer has the same request key and total; else open at the first row. Test: total changes while hidden. |
| H8 | major | issue decision "One paged result, reusable by Media, matches and run items" | yes | no | PagedResult is Media-only (records/findings/yearRange, copy marker from records, `PAGE_SIZE = 48`, `items`/`totalCount`/`page`); matches and run items use `data`/`total`, offset/limit, page size 100, no records. Step 4 must reshape it or add a second mechanism (Belief 8). | contract/automations.ts:91-96,174; usePages.ts:5,12-20; contract/media.ts:139-146 | Generic: caller's fetch returns `{ items, total }` plus an answer extra and a copy marker; page size from the caller; Media reads records/findings/year range from the newest answer's extra. |
| H9 | major | naming | yes | no | `see` names the wrong actor: the result does not see; it follows the owner's sight (keep, ask, cancel). Other names checked and hold (SightWindow, PagedResult, PagedSnapshot, `at`, `place`, KEEP_NEAR_PAGES; DWELL_MS duplicates MediaPoster's, known). No glossary collisions. | view-window.md:364,368-369 | Rename, e.g. `follow(sight)`. |
| H10 | minor | content above the grid (Behaviour 4) | yes | no | The virtualizer reports only when first/last visible row or scrolling changes; content above changing height without a scroll sends no report, so the margin stays stale. Item `start` includes `scrollMargin`: rows must draw at `start - scrollMargin`. jsdom offset is 0. | virtual-core index.js:283-301,491-494,797; VirtualMediaGrid/index.tsx:210,230 | Observe the scroll content's size (or the grid's offset) to re-measure; draw rows at `start - scrollMargin`. |
| H11 | minor | Belief 6 | yes | no | A failed refresh changes `failedAt`, not `refreshedAt` or total, so it isn't a "newer copy"; records/findings only replaced on a newer copy keep showing it as not failed. Findings change per request too. | contract/schemas.ts:230-236; media.procedures.ts:140-146,164-166; libraryCache.ts:181-182 | Always take records and findings from the newest answer; use the copy marker only to drop pages. |
| H12 | minor | naming: Sight window | yes | no | Glossary definition omits that the window also carries what is on screen now, which the result needs. | view-window.md:353,372 | Add "and the positions on screen now". |
| H13 | nit | Target | yes | no | The Belief 4 line is a paraphrase; every page request selects and sorts the whole library. | view-window.md:338; media.procedures.ts:154-167 | Quote or drop. |

Fractures noticed
- `src/components/MediaPoster/index.tsx:9-15`: `POSTER_SIZES` repeats the column breakpoints by viewport; the grid uses container width.
- `src/components/MediaCard/MediaCard.module.css:47-52`: title clamp by viewport media query; columns by container.
- `cypress/e2e/media-poster-abort.cy.ts:23-27,51-71`: relies on the 320px estimate and overscan; not run in CI (issue step 3 rewrites it).
- `server/modules/media/media.procedures.ts:154-167`: every page request selects and sorts the whole library; refetching dropped pages multiplies it (out of scope).
- `src/components/BrowseResults/index.tsx:111`: `LoadError` used directly beside AsyncBoundary's "the one pattern".

## Round 3 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | results grow one page at a time | Media fields (records, findings, yearRange, refreshedAt copy rule) baked into the reusable PagedResult; step 4's reuse would force a split (Belief 9). | One paged result for all listings. | Generic PagedResult; caller supplies the answer extra and a copy marker; Media derives records/findings/year range. |
| O2 | minor | nothing owns "what the owner is about to see" | Two hooks joined by an effect, `see`/`retry` re-exported through `MediaSlice`; every list repeats the plumbing. | One window and one result per list. | `usePagedResult` subscribes to the window itself (or one hook composes both). |
| O3 | nit | results grow one page at a time | Three skeleton paths (loading, failed, pre-answer flat grid). | Behaviours 5, 10. | Use a fixed placeholder count before the first answer. |
| O4 | nit | nothing owns … | The report-log overlap rule is more machinery than "continuously on screen for the dwell". | Behaviour 6. | Track one continuous overlap with a `since` per edge and one timer. |

Nothing rises above minor.

## Round 3 · Proof

- **H1** holds: React runs a child's effects before its parent's; `BrowseResults` is a child of the component holding `useMovies`/`useSeries` (`src/pages/media/index.page.tsx:278-279`, `:163`). With Draft 3's rules the sequence described follows; no harness needed once window and result are created together (Draft 4).
- **H2** holds by Draft 3's own asking rule.
- **H3** holds: with no total the grid draws its flat skeleton and reports no positions (Draft 3 Decisions 9, 5); `AsyncBoundary/index.tsx:76-77` shows only the error with no data.
- **H4** holds: `virtual-core/dist/esm/index.js:408-416` memoises measurements on count, paddingStart, scrollMargin, getItemKey, enabled, lanes; `measure()` at `:807-811` clears them.
- **H6** holds: Draft 3 compares by "differs"; fetch resolves if the response arrived before abort.
- **H8** holds: matches/run items answer `{ data, total }` with `limit`/`offset` and page size 100 (`src/lib/api/usePages.ts:5,12-20`).
- **H5**, **H7**, **H9–H13**, **O1–O4**: drafting choices.
- Count of in-scope blockers and majors: 11 → 9.

## Draft 4

### Responses to round 3
| Finding | Response |
|---|---|
| H1 | Handled: one `BrowsedList` per request key creates its sight window and paged result together, so a result is never told an older window's state; page 1 is never aborted before the first answer (Decisions 1, 5, 6); Behaviour 14. Proof H1. |
| H2 | Handled: a failed page is not asked again until `retry()`; scrolling away and back does not clear it (Decision 5). Proof H2. |
| H3 | Handled: before the first answer `retry()` asks for page 1, and a failure shows LoadError alone (Decisions 5, 8); Behaviour 10. Proof H3. |
| H4 | Handled: `measure()` on row-height change; width 0 ignored; place restored once the real width is known (Decision 9); Behaviour 16. Proof H4. |
| H5 | Handled: row height from one shared table per density, in px, reserving 2 title lines and the year at every width; the title clamp becomes 2 lines everywhere (Decision 9). |
| H6 | Handled: newer answers only, aborted answers ignored even if resolved, bringing page kept (Decision 5); Behaviour 11. Proof H6. |
| H7 | Handled: on show, page 1 is asked again and the place restored only on the same key and total (Decision 3); Behaviour 12. |
| H8 | Handled: `PagedResult` generic; Media supplies fetch, page size, copy marker and answer extras (Decisions 5, 6). Proof H8. |
| H9 | Handled: the result follows the window internally (`follow`), wired by `BrowsedList`; no public `see`. |
| H10 | Handled: margin re-measured when the scroll content resizes as well as on range reports; rows drawn at `start - scrollMargin` (Decision 4). |
| H11 | Handled: answer extras (records, findings) always from the newest answer; copy marker only decides dropping (Decision 5). |
| H12 | Handled: glossary definition includes "and the positions on screen now" (Decision 10). |
| H13 | Handled: Belief 4 line dropped. |
| O1 | Handled with H8. |
| O2 | Handled with H1/H9: one hook, `useBrowsedList`. |
| O3 | Kept: the pre-answer flat skeleton stays (no total exists to size a list); nit. |
| O4 | Handled: Decision 1 allows any implementation equal to the rule; tests pin the rule. |

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 6: "Everything Warden shows or uses says how current it is."

### Problem statement
(Unchanged from Draft 2.)
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see, and the positions on screen now. Owns that state only; knows nothing of React, pages, titles or scrolling. Pattern: `src/lib/addressBar.ts`.
   - Told `onScreen(range | null)`: positions of the rows on screen (`{ first, last }`), or `null` when none of the list is on screen. Time reaches it only as its own timer.
   - Rule: a position is **wanted** once it has been on screen continuously for `DWELL_MS`, and stops the moment it leaves. Scrolled past faster, it is never wanted; slow continuous scrolling wants positions while moving. Any implementation equal to this rule (a log of reports, or one continuous overlap with a start time per edge) is fine; one timer. `null` empties wanted and stops the timer.
   - Reads: `snapshot(): { onScreen, wanted }` (new object per change), `subscribe(listener)`. `close()` stops its timer; it can be told again after (StrictMode remount).
   - `DWELL_MS = 75`, exported (posters adopt it in issue step 3).
   - One per result: a new request makes a new window (so no `reset()`).
2. **On screen** means the rows the virtualizer shows in the scroll area plus one row either side, from its visible range (not overscan) and the column count.
3. **Place** (held by the grid): the first position of the first fully visible row, recorded with the result's request key and total when the list is hidden. On show, the list asks for page 1 again; the grid restores the place only if that answer has the same request key and total, else scrolls to the list's first row. First shown, or a new request: the list's first row.
4. **Scroll margin.** The grid measures its own offset inside the scroll area on every range report and whenever the scroll area's content resizes (a ResizeObserver on it), and passes it as `scrollMargin`. Rows are drawn at `start - scrollMargin` (the virtualizer's `start` includes the margin).
5. **Paged result** (`PagedResult<Item, Extra>`, new plain object, `src/lib/pagedResult.ts`): one result of known length, held in pages with gaps. Owns its pages and requests. Knows nothing of media. Pattern: `src/lib/addressBar.ts`.
   - Made (pure, no requests) with `fetch(page, signal) => Promise<{ items, total, extra, copy }>`, `pageSize`, and `KEEP_NEAR_PAGES = 2` (held pages within 2 pages either side of the pages holding on-screen positions are kept). `copy` is a comparable marker of which copy answered (higher is newer).
   - `start()` asks for page 1. Page 1 is never aborted before the first answer. `close()` aborts every request; `start()` after `close()` works again.
   - `follow({ onScreen, wanted })`: asks, by number and at once, for each page holding a wanted position that it does not hold, is not asking for, and has not failed. Aborts a request whose page holds no wanted and no on-screen position (except page 1 before the first answer). Drops held pages beyond `KEEP_NEAR_PAGES` from the on-screen pages; never drops a page holding an on-screen position; `onScreen: null` drops nothing. Re-checks the last sight whenever a request settles.
   - An answer whose signal was aborted is ignored, even if it resolved. A failed request marks its page failed and sets `error`; a failed page is not asked for again until `retry()`, even if scrolled away from and back to.
   - An answer with a higher `copy` than the held pages: abort every other request, drop every held page except the one that answered, keep the position, ask for the pages holding wanted positions. An answer with a lower `copy` is ignored.
   - `total` is the newest-copy answer's total. `extra` is always taken from the newest answer received (so a failed refresh or a findings change shows without a new copy).
   - Reads: `snapshot(): PagedSnapshot` (new object per change): `total` (`null` before the first answer), `at(position): { item } | { loading: true } | { failed: true } | null` (`null`: past what any answer can fill), `error`, `extra`. `subscribe(listener)`. `retry()`: clears `error` and failed marks; asks for page 1 if no answer yet, else the pages holding wanted positions.
6. **`useBrowsedList`** (new, `src/hooks/useBrowsedList.ts`): one browsed list per request key — a `SightWindow` and a `PagedResult` made together in `useState`; one effect calls `start()`, subscribes the result to the window (`follow` on every window change), and on cleanup unsubscribes and calls both `close()`. A new request key makes a new pair and closes the old. Current result only: nothing survives a request change or leaving the page (owner, Round 2 H13). Returns `{ snapshot, onScreen, retry, requestKey }`, read through React's store binding. Pattern: `src/hooks/useAddressBar.ts`. `null` request browses nothing.
   - `useMovies`/`useSeries` call it with a fetch over `api.media.browse.movie`/`.series` (page size 48, `{ signal }` as the procedure's second argument), mapping each answer to `{ items, total: totalCount, extra: { records, findings, yearRange }, copy: newest refreshedAt among records }`. They replace `usePaginatedMedia`.
7. **`MediaSlice`** becomes: `total`, `at`, `isLoading` (no answer yet, no error), `error`, `records`, `findings`, `yearRange`, `requestKey`, `onScreen`, `retry`. `BrowseResults` passes `onScreen` to the grid; it holds no window of its own. Its doc comment and `media-page.md:79` stay "owns no data".
8. **A failed page** shows through the existing loading/error pattern (owner, Round 2 H4): `LoadError` ("Couldn't load movies", Retry) above the grid; titles already shown stay; the failed page's positions draw a could-not-load placeholder. Before the first answer, a failure shows `LoadError` alone, without skeletons. Retry calls `retry()`.
9. **The grid is the result's length, with fixed rows.** `VirtualMediaGrid` takes `total`, `at`, `shown`, `onScreen` and lays out `ceil(total / columns)` rows. Row height = poster height (2:3 of the column width) + a fixed content block from one shared table per density, in px (`src/components/MediaCard/contentBlock.ts`), reserving 2 title lines and the year at every width; the card's title clamps to 2 lines at every width (the viewport media query goes), and card and placeholder both fill the block. No per-row measurement. When the row height changes (width, density) the grid calls the virtualizer's `measure()`. A reported width of 0 is ignored; the place is restored only once a real width is known. A loading position draws a placeholder card with `aria-busy="true"` (the `MediaCard.Skeleton` look); a failed one the could-not-load placeholder; `null` nothing. Keys per position. Hidden (`shown` false): no rows, reports `null`, records its place. Holds no loading state. The "fetching more" row, `isFetchingMore`, the `SKELETON_KEYS` cap and the next-page trigger go. Before the first answer it keeps today's flat skeleton grid.
10. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see (on screen for the whole dwell time) and the positions on screen now; not the browser's viewport, not the Media view (tab, filters, sort). **Paged result** — one result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps pages near the screen, follows a newer copy. **Browsed list** — one request's sight window and paged result, made and closed together. All own their state.
11. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch recording pages asked and signals aborted. Grid tests run with fixed row heights in the 800px scroll area of `tests/setup/vitest.ts`; with no per-row measurement jsdom's 0px rows (proof Round 1 H7) cannot expand the range. A story changes density at a deep position. Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `src/lib/sightWindow.ts`, `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/addressBar.ts`, `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts`, `src/lib/__tests__/pagedResult.test.ts` | new. Same pattern |
| `src/hooks/useBrowsedList.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified: `useBrowsedList` with media fetch |
| `src/components/MediaCard/contentBlock.ts` | new: content-block height per density |
| `src/components/MediaCard/index.tsx`, `MediaCard.module.css` | modified: card and skeleton fill the block; 2-line title everywhere; could-not-load placeholder |
| `src/components/VirtualMediaGrid/index.tsx` | modified: full length, fixed rows, `measure()`, placeholders, scroll margin, reports positions, place, hidden draws nothing |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: partly loaded long list, failed page, hidden list, density change deep in the list |
| `src/components/BrowseResults/index.tsx` | modified: new `MediaSlice`; trigger deleted |
| `src/pages/media/index.page.tsx`, `src/pages/media/Media.stories.tsx` | modified: new `MediaSlice` |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md`; `docs/architecture/media-page.md`, `docs/architecture/api-contract.md:119`; `docs/in_progress/mvp/plan.md:544` | terms; paging prose rewritten; plan mention triaged |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. A page arriving changes neither the list's height nor the scroll position; a drag to the end shows the last row.
3. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
4. With content above the grid, including content that changes height, the top row the owner sees counts as on screen.
5. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
6. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while moving.
7. A request whose titles the owner moved past before it answered is cancelled, and shows no failure.
8. A Page Down within loaded titles shows them with no placeholder and no request; pages far from the screen are dropped and asked for again on return.
9. A hidden tab's list draws no rows and loads nothing beyond its first page; its tab count shows.
10. A failed page shows "Couldn't load …" with Retry above the list, its positions say they could not load, titles already shown stay, and it is not asked for again until Retry; a failed first page shows the error alone, and Retry loads it.
11. When an answer comes from a newer copy, the list stays at its position, reloads the pages there from the new copy, and the As-of line shows the newer copy; answers from the older copy arriving later change nothing.
12. Switching back to a tab returns to where the owner was; if its filters, sort or total changed, including while it was hidden, it opens at its first row.
13. Leaving the page cancels the lists' requests and timers.
14. A change of filters or sort, at any depth, cancels the old result's requests, loads the new result's first page and opens it at its first row.
15. Kept: count, year range, refresh records and findings (always the newest answer's); no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way; the empty states.
16. Changing density or window width at a deep position keeps rows aligned and the list's height correct.

### Expected end state
- `SightWindow`, `PagedResult`, `useBrowsedList` exist; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row, `isFetchingMore`, `fetchMore`, `hasMore`, `items` and `refresh` on `MediaSlice` do not.
- Tests expected to change: `VirtualMediaGrid.test.tsx` skeleton-row cases (removed); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (kept behaviours move to `pagedResult`/`useMovies`/`useSeries` tests; `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx`, `media.page.test.tsx`, BrowseResults and MediaCard tests updated.

### Tests to keep
- A grid test with a long list at fixed row height (guards the 0px expansion, proof Round 1 H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result, Browsed list.
- `media-page.md`: results load as the sight window wants them, through the browsed list; convention: only the sight window decides what the owner is about to see; a grid, list or image never watches its own visibility.
- `api-contract.md:119`: the paged result is the one client place that pages a result.

### Out of scope
- Posters following the sight window and real image cancellation (issue step 3).
- Moving matches and run items onto `useBrowsedList` (issue step 4; `PagedResult` is built generic for it).
- `src/components/MediaGrid` (exported, used only by its test): separate check.
- A thrown error as the one failure pattern across pages (owner declined for now, Round 2 H4).
- The server selecting and sorting the whole library per page request.

### Open questions
None.

## Round 4 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | one owner of its pages; Belief 6; titles stopped on always load | yes | yes | The copy marker (newest `refreshedAt` among records) is not ordered by copy and doesn't change with every copy. It goes lower: a media reset deletes every refresh record; removing the newest-refreshed provider removes its records; later answers then have a lower marker and are ignored for good. It stays equal: a refresh failing partway still rewrites the copy and only `failedAt` changes; two writes in one second. Null comparison unstated. | `mediaReset.ts:13`; `libraryCache.ts:150-165,169-176`; `automationExecutor.ts:273`; `contract/schemas.ts:234` | Have the server name the copy: `LibraryCache` stamps each load (rising), the browse answer carries it. Unit tests: after a reset or provider removal the list follows. |
| H2 | major | owner answers R1 H5 / R2 H6; Behaviour 12 | yes | yes | Place restore can't be built: (a) page 1 re-asked on show is aborted when the place is deep (only pre-first-answer page 1 is spared); (b) nothing tells the grid a fresh page-1 answer arrived; (c) until restore the grid reports the depth `<main>` kept from the other tab and those positions get asked for. | view-window.md:526,530-531,535; `AppLayout/index.tsx:39`; `BrowseResults/index.tsx:81` | Name the show event and its read (e.g. `recheck()`; page 1 never aborted; a page-1 answer counter); restore only after it; grid reports `null` until the place is settled. |
| H3 | major | Behaviour 12 | yes | yes | Recording the place at hide reads shared `<main>`, which the newly shown grid may already have moved (sibling effects run Movies before Series). | `index.page.tsx:163,204`; `AppLayout/index.tsx:39` | Keep the place current on every on-screen report while shown; never read scroll at hide. Story: switch both ways deep in each list. |
| H4 | major | titles stopped on always load | yes | yes | The virtualizer notifies only on first/last visible row or scrolling change; a column change (width, sidebar, density) changes positions without a report, so new-column titles are never wanted. `measure()` notifies before the range is recomputed. | `virtual-core index.js:283-301,550,807-811` | Report `onScreen` from an effect after render whenever visible rows, column count or total change. Behaviour 16: titles newly on screen load. |
| H5 | major | naming | yes | no | `extra` is a placeholder: it is the facts about the whole result arriving with every page, replaced by each newer answer. | view-window.md:529,534-535,537 | Rename (e.g. `about`, `resultFacts`). |
| H6 | major | naming; Belief 8 | yes | no | `copy` already means a service's copy of a title and "the library copy"; here it is a version marker. | `GLOSSARY.md:31,55,58`; `media.procedures.ts:154` | Rename to a version word, matching the server field. |
| H7 | major | naming | yes | no | `Browsed list` owns lifetime, not data ("All own their state" is wrong); "browse" is the Media procedure, but matches and run items are its next users. | `GLOSSARY.md:69`; view-window.md:536,541,592 | Name without "browse" (e.g. Sighted list / `useSightedList`); owns no data, only the pair's lifetime. |
| H8 | minor | failed page; count kept | yes | no | Every failed page sets `error`; toolbar and tab hide the count on any error though the total is known. | `ResultsToolbar/index.tsx:299-301`; `index.page.tsx:157,319,325` | Once a total is known the count stays; `failed`/`loading` follow the pre-first-answer state. |
| H9 | minor | Behaviour 4 | yes | no | A ResizeObserver on the scroll area measures `<main>`'s box, not its content; `<main>` has no content wrapper. | `AppLayout/index.tsx:39-42`; `index.page.tsx:354-365` | Observe an element whose size follows the content above the grid; say which. |
| H10 | minor | Behaviour 2 | yes | no | "poster + content block" omits the card's `gap-2`, the row's `paddingBottom: 1rem` and the rem column gap; rows run ~24px over and overlap; px table beside rem breaks under a non-default root font size. | `MediaCard.module.css:2`; `VirtualMediaGrid/index.tsx:120,234` | Full formula in one unit; set the row element's height explicitly, overflow hidden. |
| H11 | minor | Belief 8; Behaviour 15 | yes | no | Filter encoding moves into two fetches; the planned `api-contract.md:119` rewrite drops the encoding rule. | `api-contract.md:115-120` | One shared media fetch builder; keep the doc's encoding rule, pointed at it. |
| H12 | minor | Behaviour 12 | yes | no | The sticky TopBar is inside `<main>`; "first fully visible row" and a start-aligned restore count the strip under it. | `index.page.tsx:307-309`; `AppLayout/index.tsx:39-41` | `scrollPaddingStart` = top bar height; count fully visible from below it. |
| H13 | nit | naming / Decision 5 | yes | no | "newest answer received" vs "lower ignored"; `KEEP_NEAR_PAGES` listed as constructor input; failed marks survive a newer version; `snapshot()` vs the pattern's `view`. | view-window.md:529,533-535; `addressBar.ts:15` | "Newest answer not ignored"; module constant; clear failed marks on a newer version. |
| H14 | minor | issue decision: one paged result | no | no | Matches and run-items answers carry no version marker; step 4 needs the server field too. | `usePages.ts:5,12-20`; `contract/automations.ts:91-96` | Note in Out of scope. |

Fractures noticed
- `server/modules/media/libraryCache.ts:169-200`: the copy has no identity; freshness and "which copy" inferred from refresh records.
- `src/components/ResultsToolbar/index.tsx:299-301`, `src/pages/media/index.page.tsx:319,325`: "failed" hides a known count.
- `src/components/AppLayout/index.tsx:39-42`: no content element in the scroll container; sticky bar shares the scroll flow.
- `src/pages/system/index.page.tsx:27-28`: a second browse caller (pageSize 1, SWR) reading total and records.
- `src/components/BrowseResults/index.tsx:111`: `LoadError` used directly.

## Round 4 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | results grow one page at a time | Copy-following has four rules (ordering, ignore lower, drop all but answering, `extra` separate from `total`). | Two copies never mix; As-of follows the newest. | Any differing marker resets; take total and facts from the answer that caused it; ignore answers from other copies. |
| O2 | minor | nothing owns … | Place logic (hide record, page-1 re-ask, compare) is heavier than needed; key check redundant. | Returning tab lands where the owner was, never stale. | Keep one saved `scrollTop`, clamped to the new height; a new key already opens at row 1. |
| O3 | minor | nothing owns … | Fixed rows add a card change (2-line clamp everywhere) and a module. | Exact height, no jumps. | Compute row height in the grid from the card's largest allowance, keep card CSS, `overflow: hidden`. |
| O4 | nit | results grow one page at a time | Three glossary terms, one for a hook's pairing. | Names. | Glossary for Sight window and Paged result only; describe the pairing in the hook's doc comment. |
| O5 | nit | results grow one page at a time | `at()`'s `null` state has no consumer. | Last-row padding. | Grid checks `position < total`; `at()` has three states. |

Nothing above minor. No target questions.

## Round 4 · Proof

- **H1** holds: `resetMediaData` deletes every `providerRefresh` row (`server/modules/media/mediaReset.ts:13`); records come from active providers only (`libraryCache.ts:150-165`). The library is loaded as one whole for both content types (`libraryCache.ts:176-217`, one `loading` promise), so one load stamp names the copy both tabs answer from.
- **H2** holds by Draft 4's own rules (page-1 exemption only before the first answer; no answer signal in the snapshot).
- **H3** holds: sibling effects run in tree order; Movies' `BrowseResults` precedes Series' (`src/pages/media/index.page.tsx:163,204`).
- **H4** holds: `virtual-core/dist/esm/index.js:283-301` notifies on row-index deps only.
- **H5–H14**, **O1–O5**: drafting choices.
- Count of in-scope blockers and majors: 9 → 7.

## Draft 5

### Responses to round 4
| Finding | Response |
|---|---|
| H1 | Handled: `LibraryCache` stamps each load with its load time (`loadedAt`, ms); the browse answer carries it as `version`; added to Key files (Decision 5, 6); Behaviour 11. Proof H1. |
| H2 | Handled: on show, the list calls `recheck()`: page 1 asked again, never aborted, and the snapshot's `checked` count rises when it answers; the grid reports `null` until it has restored or moved to the first row (Decision 3). Proof H2. |
| H3 | Handled: the place is the sight window's latest on-screen first position, kept current while shown; nothing is read at hide (Decision 3). Proof H3. |
| H4 | Handled: the grid reports `onScreen` from an effect after render when visible rows, column count or total change (Decision 2); Behaviour 16. Proof H4. |
| H5 | Handled: `extra` renamed `summary` — what every answer says about the whole result. |
| H6 | Handled: `copy` renamed `version`, matching the server field. |
| H7 | Handled: `useSightedList`, owns no data, only the pair's lifetime; described in its doc comment, no glossary entry (O4). |
| H8 | Handled: once a total is known the count stays; failure display per Decision 8. |
| H9 | Handled: `AppLayout` wraps `<main>`'s children in one content element, provided beside the scroll element; the grid observes it (Decision 4). |
| H10 | Handled: full row formula in px, row element height set explicitly, overflow hidden (Decision 9). |
| H11 | Handled: one shared media fetch builder, `src/hooks/mediaBrowse.ts`; `api-contract.md` keeps its encoding rule, pointed at it (Decision 6). |
| H12 | Handled: `scrollPaddingStart` = the sticky top bar's height (Decision 3). |
| H13 | Handled: "newest answer not ignored"; `KEEP_NEAR_PAGES` module constant; failed marks cleared on a newer version; reads named `view`, as the pattern. |
| H14 | Recorded in Out of scope. |
| O1 | Partly: with a rising server `version`, "higher is newer, lower ignored" is one comparison; `summary` comes from the newest answer not ignored, total from the newest version. Kept: equality alone would let a late older answer reset to the old version. |
| O2 | Not taken: a clamped scroll position after a total change contradicts the owner's rule (Round 1 owner answer H5: "another total count change causes the where to be wrong"). Draft 5 makes it lighter (H2, H3). |
| O3 | Not taken: the block must hold the card's real content at every width for exact heights (Round 3 H5); the card change is reviewed through the UI step (story, then `impeccable`). |
| O4 | Handled: glossary entries for Sight window and Paged result only. |
| O5 | Handled: `at()` has three states; the grid checks `position < total`. |

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 6: "Everything Warden shows or uses says how current it is."

### Problem statement
(Unchanged from Draft 2.)
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see, and the positions on screen now. Owns that state only; knows nothing of React, pages, titles or scrolling. Pattern: `src/lib/addressBar.ts`.
   - Told `onScreen(range | null)`: positions of the rows on screen (`{ first, last }`), or `null` when none of the list is on screen. Time reaches it only as its own timer.
   - Rule: a position is **wanted** once it has been on screen continuously for `DWELL_MS`, and stops the moment it leaves. Scrolled past faster, never wanted; slow continuous scrolling wants positions while moving. Any implementation equal to this rule is fine; one timer. `null` empties wanted and stops the timer, and keeps the last non-null on-screen range as `lastSeen`.
   - Reads: `view(): { onScreen, wanted, lastSeen }` (new object per change), `subscribe(listener)`. `close()` stops its timer; it can be told again after (StrictMode remount).
   - `DWELL_MS = 75`, exported (posters adopt it in issue step 3). One per result.
2. **On screen** means the rows the virtualizer shows in the scroll area, below the sticky top bar, plus one row either side, from its visible range (not overscan) and the column count. The grid reports it from an effect after render whenever the visible rows, the column count or the total change (the virtualizer does not notify on column changes).
3. **Place.** The place is the sight window's `lastSeen.first` — the first position on screen when the list was last shown, kept current by every report. When the list is shown again, it calls `recheck()` on its paged result and reports `null` until settled. When the recheck answers (the view's `checked` count rises): same request key and same version → the grid scrolls the place's row to the top (below the top bar); otherwise it scrolls to the list's first row. First shown, or a new request: the list's first row. The virtualizer's `scrollPaddingStart` is the sticky top bar's height.
4. **Scroll margin.** `AppLayout` wraps `<main>`'s children in one content element and provides it beside the scroll element. The grid measures its own offset inside the scroll area on every report and whenever that content element resizes (a ResizeObserver on it), and passes it as `scrollMargin`. Rows are drawn at `start - scrollMargin`.
5. **Paged result** (`PagedResult<Item, Summary>`, new plain object, `src/lib/pagedResult.ts`): one result of known length, held in pages with gaps. Owns its pages and requests; knows nothing of media. Pattern: `src/lib/addressBar.ts`.
   - Made (pure, no requests) with `fetch(page, signal) => Promise<{ items, total, summary, version }>` and `pageSize`. `version` is a number naming which version of the data answered; higher is newer. `KEEP_NEAR_PAGES = 2` (module constant): held pages within 2 pages either side of the pages holding on-screen positions are kept.
   - `start()` asks for page 1. `close()` aborts every request; `start()` after `close()` works again.
   - `follow({ onScreen, wanted })`: asks, by number and at once, for each page holding a wanted position that it does not hold, is not asking for, and has not failed. Aborts a request whose page holds no wanted and no on-screen position, except a page-1 request from `start()` or `recheck()`. Drops held pages beyond `KEEP_NEAR_PAGES` from the on-screen pages; never drops a page holding an on-screen position; `onScreen: null` drops nothing. Re-checks the last `follow` whenever a request settles.
   - `recheck()`: asks for page 1 again (never aborted); when it answers, the view's `checked` count rises.
   - An answer whose signal was aborted is ignored, even if it resolved. An answer with a lower `version` than the held pages is ignored. A failed request marks its page failed and sets `error`; a failed page is not asked for again until `retry()`, even if scrolled away from and back to.
   - An answer with a higher `version`: abort every other request, drop every held page except the one that answered, clear failed marks, keep the position, ask for the pages holding wanted positions.
   - `total` is the newest version's total. `summary` comes from the newest answer not ignored.
   - Reads: `view(): PagedView` (new object per change): `total` (`null` before the first answer), `version`, `checked`, `at(position): { item } | { loading: true } | { failed: true }`, `error`, `summary`. `subscribe(listener)`. `retry()`: clears `error` and failed marks; asks for page 1 if no answer yet, else the pages holding wanted positions.
6. **`useSightedList`** (new, `src/hooks/useSightedList.ts`): one sight window and one paged result per request key, made together in `useState`; one effect calls `start()`, subscribes the result to the window (`follow` on every window change), and on cleanup unsubscribes and calls both `close()`. A new request key makes a new pair and closes the old. Owns no data, only the pair's lifetime. Current result only: nothing survives a request change or leaving the page (owner, Round 2 H13). Returns `{ view, onScreen, recheck, retry, requestKey }` through React's store binding. Pattern: `src/hooks/useAddressBar.ts`. `null` request browses nothing.
   - `mediaBrowse(procedure, request)` (new, `src/hooks/mediaBrowse.ts`): the one media fetch builder — filters as the JSON `filters` parameter, sort, page size 48, `{ signal }` as the procedure's second argument — mapping each answer to `{ items, total: totalCount, summary: { records, findings, yearRange }, version }`. `useMovies`/`useSeries` call `useSightedList(mediaBrowse(api.media.browse.movie | .series, request))`. They replace `usePaginatedMedia`.
   - Server: `LibraryCache` stamps each load with its load time (`loadedAt`, ms since epoch); `contentOf` returns it; the browse answer (`contract/media.ts` browse page) carries it as `version`. One load serves both content types.
7. **`MediaSlice`** becomes: `total`, `at`, `isLoading` (no answer yet, no error), `error`, `records`, `findings`, `yearRange`, `requestKey`, `version`, `checked`, `onScreen`, `recheck`, `retry`. `BrowseResults` passes these to the grid and holds no window of its own; its doc comment and `media-page.md:79` stay "owns no data". Once a total is known, the toolbar and tab show the count whatever `error` holds.
8. **A failed page** shows through the existing loading/error pattern (owner, Round 2 H4): `LoadError` ("Couldn't load movies", Retry) above the grid; titles already shown stay; the failed page's positions draw a could-not-load placeholder. Before the first answer, a failure shows `LoadError` alone, without skeletons. Retry calls `retry()`.
9. **The grid is the result's length, with fixed rows.** `VirtualMediaGrid` takes the slice's `total`, `at`, `shown`, `onScreen`, `recheck`, `checked`, `version`, `requestKey`, and lays out `ceil(total / columns)` rows. Row height, in px: poster (column width × 3/2) + the card's poster-to-content gap + the content block + the row's bottom padding, from one shared table per density (`src/components/MediaCard/contentBlock.ts`, all px; the grid's column gap uses the same table). The content block reserves 2 title lines and the year at every width; the card's title clamps to 2 lines at every width (the viewport media query goes); card and placeholder both fill it. The row element's height is set to the formula, overflow hidden. No per-row measurement. When the row height changes the grid calls `measure()`. A reported width of 0 is ignored; the place is restored only once a real width is known. Positions at or past `total` in the last row draw nothing. A loading position draws a placeholder card with `aria-busy="true"` (the `MediaCard.Skeleton` look); a failed one the could-not-load placeholder. Keys per position. Hidden (`shown` false): no rows, reports `null`. Holds no loading state. The "fetching more" row, `isFetchingMore`, the `SKELETON_KEYS` cap and the next-page trigger go. Before the first answer it keeps today's flat skeleton grid.
10. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see (on screen for the whole dwell time) and the positions on screen now; not the browser's viewport, not the Media view (tab, filters, sort). **Paged result** — one result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps pages near the screen, follows a newer version of the data. Both own their state.
11. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch recording pages asked and signals aborted. Grid tests run with fixed row heights in the 800px scroll area of `tests/setup/vitest.ts`; with no per-row measurement jsdom's 0px rows (proof Round 1 H7) cannot expand the range. Stories: density change deep in the list; switching tabs both ways deep in each list. Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `src/lib/sightWindow.ts`, `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/addressBar.ts`, `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts`, `src/lib/__tests__/pagedResult.test.ts` | new. Same pattern |
| `src/hooks/useSightedList.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/mediaBrowse.ts` | new: the one media fetch builder |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified |
| `server/modules/media/libraryCache.ts`, `server/modules/media/media.procedures.ts`, `contract/media.ts` | modified: load stamp, `version` on the browse answer |
| `src/components/AppLayout/index.tsx` | modified: content element inside `<main>`, provided beside the scroll element |
| `src/components/MediaCard/contentBlock.ts` | new: row and block sizes per density, px |
| `src/components/MediaCard/index.tsx`, `MediaCard.module.css` | modified: card and skeleton fill the block; 2-line title everywhere; could-not-load placeholder |
| `src/components/VirtualMediaGrid/index.tsx` | modified |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: partly loaded long list, failed page, hidden list, density change deep, tab switch deep |
| `src/components/BrowseResults/index.tsx`, `src/components/ResultsToolbar/index.tsx` | modified: new `MediaSlice`; count stays once known; trigger deleted |
| `src/pages/media/index.page.tsx`, `src/pages/media/Media.stories.tsx` | modified |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md`; `docs/architecture/media-page.md`, `docs/architecture/api-contract.md:115-120`; `docs/in_progress/mvp/plan.md:544` | terms; paging prose rewritten; encoding rule pointed at `mediaBrowse`; plan mention triaged |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. A page arriving changes neither the list's height nor the scroll position; a drag to the end shows the last row.
3. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
4. With content above the grid, including content that changes height, the top row the owner sees counts as on screen.
5. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
6. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while moving.
7. A request whose titles the owner moved past before it answered is cancelled, and shows no failure.
8. A Page Down within loaded titles shows them with no placeholder and no request; pages far from the screen are dropped and asked for again on return.
9. A hidden tab's list draws no rows and loads nothing beyond its first page; its tab count shows.
10. A failed page shows "Couldn't load …" with Retry above the list, its positions say they could not load, titles already shown and the count stay, and it is not asked for again until Retry; a failed first page shows the error alone, and Retry loads it.
11. When an answer comes from a newer version of the data — including after a media reset or a provider's removal — the list stays at its position, reloads the pages there from it, and the As-of line shows it; answers from an older version arriving later change nothing.
12. Switching back to a tab returns to where the owner was, with that row at the top below the top bar; if its filters, sort or data version changed, including while it was hidden, it opens at its first row.
13. Leaving the page cancels the lists' requests and timers.
14. A change of filters or sort, at any depth, cancels the old result's requests, loads the new result's first page and opens it at its first row.
15. Kept: count, year range, refresh records and findings (the newest answer's); no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way; the empty states.
16. Changing density or window width at a deep position keeps rows aligned and the height correct, and the titles newly on screen load.

### Expected end state
- `SightWindow`, `PagedResult`, `useSightedList`, `mediaBrowse` exist; the browse answer carries `version`; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row, `isFetchingMore`, `fetchMore`, `hasMore`, `items` and `refresh` on `MediaSlice` do not.
- Tests expected to change: `VirtualMediaGrid.test.tsx` skeleton-row cases (removed); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (kept behaviours move to `pagedResult`/`mediaBrowse`/`useMovies`/`useSeries` tests; `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx`, `media.page.test.tsx`, BrowseResults, ResultsToolbar, MediaCard and browse procedure tests updated.

### Tests to keep
- A grid test with a long list at fixed row height (guards the 0px expansion, proof Round 1 H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result.
- `media-page.md`: results load as the sight window wants them, through the paged result; convention: only the sight window decides what the owner is about to see; a grid, list or image never watches its own visibility.
- `api-contract.md:115-120`: `mediaBrowse` is the one client place that encodes a browse; the paged result is the one client place that pages a result.

### Out of scope
- Posters following the sight window and real image cancellation (issue step 3).
- Moving matches and run items onto `useSightedList` (issue step 4); their answers need a `version` field then.
- `src/components/MediaGrid` (exported, used only by its test): separate check.
- A thrown error as the one failure pattern across pages (owner declined for now, Round 2 H4).
- The server selecting and sorting the whole library per page request; the System page's own browse call.

### Open questions
None.

## Round 5 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major | one owner of its pages; titles stopped on always load | yes | yes | The load stamp's moment is unstated. Stamped at load end, an older load that `clear()` dropped but readers still await can finish after a newer one and get the higher version; newer answers are then ignored, and an ignored page is neither held, asked nor failed, so the settle re-check asks again in a loop. A clock stepping back does the same. | `libraryCache.ts:184-199`; view-window.md:704,706,712 | Stamp at load start, rising (`max(Date.now(), last + 1)`); an ignored answer settles its page until the version changes. Unit: slow old load finishing late does not win; a lower-version answer causes one request. |
| H2 | major | titles stopped on always load | yes | yes | If the recheck's page 1 fails, `checked` never rises, the grid reports `null` for good, nothing loads; `retry()` with an answer held asks only for wanted pages (none). | view-window.md:699,705,709 | Settle the place on a failed recheck too, or make `retry()` redo a failed recheck. |
| H3 | major | Behaviour 12 | yes | no | Place = `lastSeen.first`, which includes the ±1 row margin and rows under the top bar, so each return moves the list up a row. | view-window.md:698-699 | Place = first position of the first fully visible row below the top bar. |
| H4 | major | Behaviour 12 | yes | no | `useSightedList` does not return `lastSeen`; `MediaSlice` and grid props carry no place. | view-window.md:710,713,715 | Return and pass the place; say which `view` is which. |
| H5 | major | owner answers R1 H5, R2 H6 | yes | no | Draft 5 changed the keep-place rule from "same key and total" to "same version" without asking; `version` changes on every library clear (refresh writes, automation runs, reset), so a tab opens at the top after any refresh even with an unchanged total. | view-window.md:129,303,526 vs 699,750; `automationExecutor.ts:274`; `libraryCache.ts:179-180` | Return to the owner's rule, or ask. |
| H6 | major | one owner of its pages | yes | no | `useSightedList`'s key and `mediaBrowse`'s return shape are unstated; `mediaBrowse(...)` is a new value every render. | view-window.md:710-711; `index.page.tsx:276-279`; `usePaginatedMedia.ts:36-37` | `mediaBrowse` returns `{ key, pageSize, fetch } | null`, key built as today; `useSightedList` keys on it. |
| H7 | blocker (naming: wrong shape) | Behaviour 12 | yes | no | `checked` reads as a flag but is a count, and a second channel the grid watches. | view-window.md:705,709,713,715 | `recheck()` returns a promise resolving with page 1's key and total (also fixes H2), or name it a count. |
| H8 | minor | Behaviours 2, 16 | yes | no | Row overflow hidden clips hover scale, press feedback, selection ring and shadow. | `MediaCard.module.css:15,29`; `index.page.tsx:179` | Clip only the reserved block's overflow; check in the story. |
| H9 | minor | Behaviours 4, 12 | yes | no | The grid has no way to read the top bar's height, which changes with width. | `AppLayout/index.tsx:39-41`; `index.page.tsx:307-351` | AppLayout provides the top bar element; observe its height. |
| H10 | minor | naming; Belief 8 | yes | no | `loadedAt` on the server, `version` in the client; the contract's `version` already means the build tag. | `contract/system.ts:12`; `system.procedures.ts:9` | One name end to end, e.g. `loadedAt`. |
| H11 | minor | naming | yes | no | `contentBlock.ts` holds the whole row's sizes. | Key files | Name for what it owns, e.g. `cardRow.ts`. |
| H12 | minor | docs duty | yes | no | `libraryCache.ts` behaviour changes; `docs/architecture/library-cache.md` and GLOSSARY's LibraryCache ("holds nothing the database does not") not in Docs. | `library-cache.md:6-8`; `GLOSSARY.md:31` | Add both. |
| H13 | minor | titles stopped on always load | no | no | Abandoned poster downloads share the host's connections with page requests until step 3. | `next.config.js:17-22`; `MediaPoster/index.tsx` | Note in Out of scope. |
| H14 | nit | naming | yes | no | `mediaBrowse` in `src/hooks/` is not a hook. Other names hold. | grep | Move to `src/lib/`. |

Fractures noticed
- `src/components/MediaPoster/index.tsx:46,151,178`: `hasError` never resets on `src` change; a reused card stays on fallback text.
- `src/components/MediaPoster/index.tsx:8-16`: `POSTER_SIZES` by viewport vs the grid by container.
- `contract/system.ts:12`: `version` already used for the build tag.
- `src/components/AppLayout/index.tsx:39-41`: no element exposed for the top bar's height.
- `src/components/ResultsToolbar/index.tsx:299-301`: failure hides a known count (plan covers it).

## Round 5 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | major | nothing owns … (place restore) | Returning to a tab needs `recheck()` with a page-1 exemption, a `checked` counter, a `null` gate and a key+version comparison across five places; Behaviours 11 and 12 answer the same event two ways (Belief 8). The problem statement's "Fixed when" does not carry place restore. | Owner answer R1 H5. | The grid stores `{first, key, total, version}` on every report and compares on show with no recheck; a change while hidden is caught by the ordinary newer-version path at the next answer. |
| O2 | minor | results grow one page at a time | `total` and `summary` from two "newest" rules. | Total and As-of agree. | Take both from the newest non-ignored answer. |
| O3 | minor | nothing owns … | `MediaSlice` carries ~13 fields; four exist only for restore. | Place restore. | After O1, `total`, `at`, `shown`, `onScreen`, `requestKey`. |
| O4 | nit | results grow one page at a time | A third placeholder for failed pages. | Failure seen where the owner is. | Loading placeholder without `aria-busy` or shimmer. |
| O4b | nit | nothing owns … | `lastSeen` in `SightWindow` only for restore. | Place restore. | Dissolves with O1. |

## Round 5 · Proof

- **H1** holds: `clear()` drops `loading` while earlier readers keep the old promise (`libraryCache.ts:184-199`); a load-end stamp lets the older load win.
- **H5** holds: Draft 5 Decision 3 compares version; owner answers (Round 1 H5, Round 2 H6) name request and total; `version` changes on every clear (`libraryCache.ts:179-180`).
- **H2**, **H3**, **H4**, **H6**, **H7**: hold by Draft 5's own text.
- Count of in-scope blockers and majors: 7 → 8, at round 5. Returning to a tab has drawn findings in every round (R1 H5; R2 H8, O1; R3 H7; R4 H2, H3, O2; R5 H2–H5, H7, O1); the core (sight window, paged result, full-length grid, version following) has drawn only refinements since round 3.

## Scope change (after round 5)

Owner, 2026-12-07: "changing tab can reset to the top". Returning a tab to where the owner was moves out of this spec. Every review round found new faults in it, and it waits on two undecided questions: which data changes make a kept place wrong (a changed total, or any refresh), and how a hidden tab learns of a change. Not tracked as an issue yet.

In this spec, switching to a tab opens it at its first row. Owner answers Round 1 H5 and Round 2 H6 still hold: a filter, sort or total change opens a list at its first row. Rounds restart at 1. The core (sight window, paged result, full-length grid, version following) carries over with round 5's other fixes applied.

## Draft 1 (after scope change)

### Responses to round 5 (carried into this draft)
| Finding | Response |
|---|---|
| H1 | Handled: `LibraryCache` stamps a load when it starts, rising (`max(Date.now(), last + 1)`); an answer from an older load is ignored and its page asked once more, which reaches the newer load (Decisions 5, 6). Proof Round 5 H1. |
| H2, H3, H4, H5, H7, O1, O3, O4b | Moved out with place restore (Scope change). |
| H6 | Handled: `mediaBrowse` returns `{ key, pageSize, fetch } \| null`; `useSightedList` keys its pair on `key` (Decision 6). |
| H8 | Handled: the row has a fixed height but does not clip; only the card's content block clips its own overflow (Decision 9). |
| H9 | Moved out: the top bar's height mattered only for place restore; the one-row margin covers rows under it. |
| H10 | Handled: "library version" end to end — `LibraryCache.version`, contract field `libraryVersion`; `PagedResult`'s generic field is `version`. |
| H11 | Handled: `cardRow.ts`. |
| H12 | Handled: `docs/architecture/library-cache.md` and GLOSSARY's LibraryCache entry in Docs. |
| H13 | Recorded in Out of scope. |
| H14 | Handled: `src/lib/mediaBrowse.ts`. |
| O2 | Handled: total, summary and version all come from the newest answer not ignored. |
| O4 | Handled: a failed position draws the placeholder card without `aria-busy` or shimmer, with "Couldn't load". |

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 6: "Everything Warden shows or uses says how current it is."

### Problem statement
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window). Switching tabs opens the tab at its first row (Scope change).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see, and the positions on screen now. Owns that state only; knows nothing of React, pages, titles or scrolling. Pattern: `src/lib/addressBar.ts`.
   - Told `onScreen(range | null)`: positions of the rows on screen (`{ first, last }`), or `null` when none of the list is on screen. Time reaches it only as its own timer.
   - Rule: a position is **wanted** once it has been on screen continuously for `DWELL_MS`, and stops the moment it leaves. Scrolled past faster, never wanted; slow continuous scrolling wants positions while moving. Any implementation equal to this rule is fine; one timer. `null` empties wanted and stops the timer.
   - Reads: `view(): { onScreen, wanted }` (new object per change), `subscribe(listener)`. `close()` stops its timer; it can be told again after (StrictMode remount).
   - `DWELL_MS = 75`, exported (posters adopt it in issue step 3). One per result.
2. **On screen** means the rows the virtualizer shows in the scroll area plus one row either side, from its visible range (not overscan) and the column count. The grid reports it from an effect after render whenever the visible rows, the column count or the total change (the virtualizer does not notify on column changes).
3. **Showing a tab.** A hidden list draws no rows and reports `null`. When shown, the grid scrolls the shared scroll area so its first row is at the top, then reports. A new request also opens at the first row.
4. **Scroll margin.** `AppLayout` wraps `<main>`'s children in one content element and provides it beside the scroll element. The grid measures its own offset inside the scroll area on every report and whenever that content element resizes (a ResizeObserver on it), and passes it as `scrollMargin`. Rows are drawn at `start - scrollMargin`.
5. **Paged result** (`PagedResult<Item, Summary>`, new plain object, `src/lib/pagedResult.ts`): one result of known length, held in pages with gaps. Owns its pages and requests; knows nothing of media. Pattern: `src/lib/addressBar.ts`.
   - Made (pure, no requests) with `fetch(page, signal) => Promise<{ items, total, summary, version }>` and `pageSize`. `version` is a number naming which version of the data answered; higher is newer. `KEEP_NEAR_PAGES = 2` (module constant): held pages within 2 pages either side of the pages holding on-screen positions are kept.
   - `start()` asks for page 1; that request is never aborted. `close()` aborts every request; `start()` after `close()` works again.
   - `follow({ onScreen, wanted })`: asks, by number and at once, for each page holding a wanted position that it does not hold, is not asking for, and has not failed. Aborts a request whose page holds no wanted and no on-screen position, except page 1 from `start()`. Drops held pages beyond `KEEP_NEAR_PAGES` from the on-screen pages; never drops a page holding an on-screen position; `onScreen: null` drops nothing. Re-checks the last `follow` whenever a request settles.
   - An answer whose signal was aborted is ignored, even if it resolved. An answer with a lower `version` than the held pages is ignored; its page is then asked for again by the re-check, and that request reaches the newer data. A failed request marks its page failed and sets `error`; a failed page is not asked for again until `retry()`, even if scrolled away from and back to.
   - An answer with a higher `version`: abort every other request, drop every held page except the one that answered, clear failed marks, keep the position, ask for the pages holding wanted positions.
   - `total`, `summary` and `version` come from the newest answer not ignored.
   - Reads: `view(): PagedView` (new object per change): `total` (`null` before the first answer), `at(position): { item } | { loading: true } | { failed: true }`, `error`, `summary`. `subscribe(listener)`. `retry()`: clears `error` and failed marks; asks for page 1 if no answer yet, else the pages holding wanted positions.
6. **`useSightedList(source | null)`** (new, `src/hooks/useSightedList.ts`): one sight window and one paged result per `source.key`, made together in `useState`; one effect calls `start()`, subscribes the result to the window (`follow` on every window change), and on cleanup unsubscribes and calls both `close()`. A new key makes a new pair and closes the old. Owns no data, only the pair's lifetime. Current result only: nothing survives a request change or leaving the page (owner, Round 2 H13). Returns `{ view, onScreen, retry, key }` through React's store binding. Pattern: `src/hooks/useAddressBar.ts`. `null` browses nothing.
   - `mediaBrowse(procedure, request)` (new, `src/lib/mediaBrowse.ts`): the one media fetch builder. Returns `{ key, pageSize: 48, fetch } | null` (`null` for a `null` request); `key` is built as today (`usePaginatedMedia.ts:36-37`: encoded filters and sort, plus the procedure); `fetch` sends filters as the JSON `filters` parameter, sort, page and size, with `{ signal }` as the procedure's second argument, and maps each answer to `{ items, total: totalCount, summary: { records, findings, yearRange }, version: libraryVersion }`. `useMovies`/`useSeries` call `useSightedList(useMemo(() => mediaBrowse(api.media.browse.movie | .series, request), [request]))`. They replace `usePaginatedMedia`.
   - Server: `LibraryCache` stamps each load when it starts with `version = max(Date.now(), last + 1)`; `contentOf` returns it with the content; the browse answer (`contract/media.ts` browse page) carries it as `libraryVersion`. One load serves both content types.
7. **`MediaSlice`** becomes: `total`, `at`, `isLoading` (no answer yet, no error), `error`, `records`, `findings`, `yearRange`, `key`, `onScreen`, `retry`. `BrowseResults` passes `total`, `at`, `shown`, `onScreen`, `key` to the grid and holds no window of its own; its doc comment and `media-page.md:79` stay "owns no data". Once a total is known, the toolbar and tab show the count whatever `error` holds.
8. **A failed page** shows through the existing loading/error pattern (owner, Round 2 H4): `LoadError` ("Couldn't load movies", Retry) above the grid; titles already shown stay; the failed page's positions draw the placeholder card without `aria-busy` or shimmer, reading "Couldn't load". Before the first answer, a failure shows `LoadError` alone, without skeletons. Retry calls `retry()`.
9. **The grid is the result's length, with fixed rows.** `VirtualMediaGrid` takes `total`, `at`, `shown`, `onScreen`, `key`, and lays out `ceil(total / columns)` rows. Row height, in px: poster (column width × 3/2) + the card's poster-to-content gap + the content block + the row's bottom padding, from one shared table per density (`src/components/MediaCard/cardRow.ts`, all px; the grid's column gap uses the same table). The content block reserves 2 title lines and the year at every width; the card's title clamps to 2 lines at every width (the viewport media query goes); card and placeholder both fill it, and the block clips its own overflow. The row element's height is set to the formula and does not clip, so hover scale, selection ring and shadow stay visible. No per-row measurement. When the row height changes the grid calls `measure()`. A reported width of 0 is ignored. Positions at or past `total` in the last row draw nothing. A loading position draws a placeholder card with `aria-busy="true"` (the `MediaCard.Skeleton` look). Keys per position. Hidden (`shown` false): no rows, reports `null`. Holds no loading state. The "fetching more" row, `isFetchingMore`, the `SKELETON_KEYS` cap and the next-page trigger go. Before the first answer it keeps today's flat skeleton grid.
10. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see (on screen for the whole dwell time) and the positions on screen now; not the browser's viewport, not the Media view (tab, filters, sort). **Paged result** — one result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps pages near the screen, follows a newer version of the data. Both own their state. **Library version** (added to the LibraryCache entry) — a rising number naming one load of the library copy; every browse answer carries it.
11. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch recording pages asked and signals aborted. `LibraryCache`: a slow older load finishing after a newer one keeps the lower version. Grid tests run with fixed row heights in the 800px scroll area of `tests/setup/vitest.ts`; with no per-row measurement jsdom's 0px rows (proof Round 1 H7) cannot expand the range. Stories: density change deep in the list (with hover and selection); switching tabs deep in each list. Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `src/lib/sightWindow.ts`, `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/addressBar.ts`, `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts`, `src/lib/__tests__/pagedResult.test.ts` | new. Same pattern |
| `src/lib/mediaBrowse.ts` | new: the one media fetch builder |
| `src/hooks/useSightedList.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified |
| `server/modules/media/libraryCache.ts`, `server/modules/media/media.procedures.ts`, `contract/media.ts` | modified: library version stamped at load start, `libraryVersion` on the browse answer |
| `src/components/AppLayout/index.tsx` | modified: content element inside `<main>`, provided beside the scroll element |
| `src/components/MediaCard/cardRow.ts` | new: row sizes per density, px |
| `src/components/MediaCard/index.tsx`, `MediaCard.module.css` | modified: card and skeleton fill the block; 2-line title everywhere; failed placeholder |
| `src/components/VirtualMediaGrid/index.tsx` | modified |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: partly loaded long list, failed page, hidden list, density change deep, tab switch deep |
| `src/components/BrowseResults/index.tsx`, `src/components/ResultsToolbar/index.tsx` | modified: new `MediaSlice`; count stays once known; trigger deleted |
| `src/pages/media/index.page.tsx`, `src/pages/media/Media.stories.tsx` | modified |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md`; `docs/architecture/media-page.md`, `docs/architecture/api-contract.md:115-120`, `docs/architecture/library-cache.md`; `docs/in_progress/mvp/plan.md:544` | terms; paging prose rewritten; encoding rule pointed at `mediaBrowse`; library version; plan mention triaged |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. A page arriving changes neither the list's height nor the scroll position; a drag to the end shows the last row.
3. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
4. With content above the grid, including content that changes height, the top row the owner sees counts as on screen.
5. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
6. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while moving.
7. A request whose titles the owner moved past before it answered is cancelled, and shows no failure.
8. A Page Down within loaded titles shows them with no placeholder and no request; pages far from the screen are dropped and asked for again on return.
9. A hidden tab's list draws no rows and loads nothing beyond its first page; its tab count shows.
10. A failed page shows "Couldn't load …" with Retry above the list, its positions say they could not load, titles already shown and the count stay, and it is not asked for again until Retry; a failed first page shows the error alone, and Retry loads it.
11. When an answer comes from a newer version of the library — including after a media reset or a provider's removal — the list stays at its position, reloads the pages there from it, and the As-of line shows it; answers from an older version arriving later change nothing.
12. Switching to a tab opens it at its first row.
13. Leaving the page cancels the lists' requests and timers.
14. A change of filters or sort, at any depth, cancels the old result's requests, loads the new result's first page and opens it at its first row.
15. Kept: count, year range, refresh records and findings (the newest answer's); no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way; the empty states.
16. Changing density or window width at a deep position keeps rows aligned and the height correct, and the titles newly on screen load.

### Expected end state
- `SightWindow`, `PagedResult`, `useSightedList`, `mediaBrowse` exist; the browse answer carries `libraryVersion`; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row, `isFetchingMore`, `fetchMore`, `hasMore`, `items` and `refresh` on `MediaSlice` do not.
- Tests expected to change: `VirtualMediaGrid.test.tsx` skeleton-row cases (removed); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (kept behaviours move to `pagedResult`/`mediaBrowse`/`useMovies`/`useSeries` tests; `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx`, `media.page.test.tsx`, BrowseResults, ResultsToolbar, MediaCard, LibraryCache and browse procedure tests updated.

### Tests to keep
- A grid test with a long list at fixed row height (guards the 0px expansion, proof Round 1 H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result; Library version in the LibraryCache entry, whose "holds nothing the database does not" becomes exact (it adds only the load's version).
- `media-page.md`: results load as the sight window wants them, through the paged result; convention: only the sight window decides what the owner is about to see; a grid, list or image never watches its own visibility.
- `api-contract.md:115-120`: `mediaBrowse` is the one client place that encodes a browse; the paged result is the one client place that pages a result.
- `library-cache.md`: each load carries a rising library version, stamped when it starts.

### Out of scope
- Returning a tab to where the owner was (Scope change).
- Posters following the sight window and real image cancellation (issue step 3). Until then, page requests can wait behind abandoned poster downloads on the browser's connections to the same host.
- Moving matches and run items onto `useSightedList` (issue step 4); their answers need a version then.
- `src/components/MediaGrid` (exported, used only by its test): separate check.
- A thrown error as the one failure pattern across pages (owner declined for now, Round 2 H4).
- The server selecting and sorting the whole library per page request; the System page's own browse call.

### Open questions
None.

## Round 1 (after scope change) · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | switching tabs opens at the first row; Behaviours 12, 14, 15 | yes | yes | "Scroll so the first row is at the top" puts the first row under the sticky TopBar and scrolls the filter bar, toolbar, As-of, notice and "Updating results…" off screen on every tab switch and every filter or sort change, even from the top. | `AppLayout/index.tsx:39-41`; `TopBar.module.css` `.isSticky`; `index.page.tsx:133-163`; `BrowseResults/index.tsx:84-92` | Open at the page top: scroll `<main>` to 0 on show and on a new request, or only when the list's first row is above the screen. Story: switch deep and from the top. |
| H2 | major | Behaviour 14 | yes | yes | `key` is reserved by React (18.3.1): the grid never sees it as a prop; used as React's key, the remount resets the measured width for a render. | `VirtualMediaGrid/index.tsx:105` | Use `requestKey`; say what the grid does when it changes. |
| H3 | major | one owner of its pages | yes | yes | The key can't hold "the procedure" as today's string; `useMemo(…, [request])` recomputes every render since `browseOf` builds a new object each render: a new pair every render. | `index.page.tsx:276-279`; `usePaginatedMedia.ts:36-37` | String key by value (`movie|<filters>|<sort>`); memo on it. Test: equal request keeps the pair. |
| H4 | major | Decision 7 | yes | no | No place named that builds `MediaSlice` from the sighted list (`isLoading`, `null` source). | `index.page.tsx:142-157,318-325` | `useMovies`/`useSeries` return the MediaSlice; give the mapping. |
| H5 | major (naming) | one paged result reusable | yes | no | `summary` reads as derived from the items; it is what each answer says about the data and request it came from (year range is library-wide, records describe the copy, findings judge the filters). | `media.procedures.ts:154-156` | Rename (e.g. `about`); define it. |
| H6 | minor | Behaviours 10, 11 | yes | no | A newer version clears failed marks but not `error`. | view-window.md:878,880 | Clear `error` too. |
| H7 | minor | titles stopped on always load | yes | no | Page 1 asked by `retry()` before any answer can be aborted, leaving skeletons with no request. | view-window.md:875-876,880 | Exempt page 1 whenever no answer is held. |
| H8 | minor | one owner of its pages | yes | no | Re-asking after a lower-version answer is unbounded (server restart after a clock step back). | `libraryCache.ts:174-199` | Ask an ignored page again at most once per held version. |
| H9 | minor | Behaviour 11 | yes | no | Position keys on loaded cards reuse a MediaPoster across titles; its `hasError` never resets. | `index.page.tsx:175`; `MediaPoster/index.tsx:46,151` | Loaded positions keep the title's key; position keys only for placeholders. |
| H10 | minor | Behaviours 2, 4 | yes | no | Client tests run in happy-dom, whose `getBoundingClientRect` is zero: a Behaviour 4 unit test proves nothing. | `vitest.config.ts:37` | Prove Behaviour 4 with a story plus playwright; correct "jsdom". |
| H11 | minor (naming) | Belief 8 | yes | no | `onScreen` is a command, a view field and `follow`'s argument. | view-window.md:866,868,876,884 | Command `report(range)`, field `onScreen`. |
| H12 | minor | #282 | yes | no | The hidden list's virtualizer stays subscribed to the shared scroll and re-renders as the shown tab scrolls. | `virtual-core index.js:283-301` | `enabled: shown`; skip margin measuring when hidden. |
| H13 | minor | Behaviour 11 | no | no | Findings come from a second cache read, possibly a newer load. | `media.procedures.ts:141,153` | Note in Out of scope. |
| H14 | nit (naming) | naming | yes | no | Names hold; `cardRow.ts` mixes grid sizes into MediaCard; `mediaBrowse` returns a page source. | grep | Optional renames. |

Fractures noticed
- `src/components/MediaPoster/index.tsx:20`: a second `DWELL_MS` until step 3.
- `src/components/MediaPoster/index.tsx:46,151`: `hasError` never resets on `src` change.
- `src/pages/media/index.page.tsx:276-277`: `browseOf` builds a new request each render.
- `server/modules/automations/automationExecutor.ts:274`: every system run emits `media:changed`; each refresh is a new library version.
- `server/modules/media/media.procedures.ts:141` vs `:153`: two cache reads.
- `cypress/e2e/media-poster-abort.cy.ts:23-27`: relies on the 320px estimate; not run in CI.
- `src/hooks/useMovies.ts:7`, `usePaginatedMedia.ts:33`: `undefined` request means browse everything; `BrowseRequest` needs a new home.

## Round 1 (after scope change) · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | nothing owns … | `key` passed as a prop is unreadable and a second channel for "new request starts clean". | Behaviour 14. | `key={slice.key}` on the grid; check `measure()` and the shared scroll. |
| O2 | nit | failed pages | A third placeholder variant. | Failure seen where the owner is. | Plain placeholder or blank; keep unless it grows. |
| O3 | nit | content above the grid | AppLayout wrapper, context and ResizeObserver. | Behaviour 4. | Measure on every report and render. |

Nothing above minor. No target questions.

## Round 1 (after scope change) · Proof

- **H1** holds: the filter bar, toolbar and status lines render inside `<main>` above `BrowseResults`' grid (`index.page.tsx:133-163`; `BrowseResults/index.tsx:84-92`).
- **H2** holds: React does not pass `key` as a prop (React 18.3.1).
- **H3** holds: `browseOf` returns a new object each render (`src/pages/media/index.page.tsx:276-277`); today's key is the string `${encodedFilters}|${sort ?? ''}` (`usePaginatedMedia.ts:36-37`).
- **H10** holds: `vitest.config.ts:37` → `environment: 'happy-dom'`.
- **H4–H9, H11–H14, O1–O3**: drafting choices.
- Count of in-scope blockers and majors: 5 (first round of this scope).

## Draft 2 (after scope change)

### Responses to round 1 (after scope change)
| Finding | Response |
|---|---|
| H1 | Handled: when shown or on a new request, and the list's first row is above the screen, scroll to the page top; at the top nothing moves (Decision 3); Behaviours 12, 14. Proof H1. |
| H2 | Handled: `requestKey` everywhere; the grid scrolls per Decision 3 when it changes. Proof H2. |
| H3 | Handled: string `requestKey` by value; source memoised on it (Decision 6). Proof H3. |
| H4 | Handled: `useMovies`/`useSeries` return the MediaSlice; mapping in Decision 7. |
| H5 | Handled: `summary` renamed `about`, defined in Decision 5. |
| H6 | Handled: a newer version clears `error` too. |
| H7 | Handled: page 1 never aborted while no answer is held. |
| H8 | Handled: re-asked at most once per held version. |
| H9 | Handled: loaded cards keep the title's key; placeholders key by position. |
| H10 | Handled: Behaviours 2 and 4 proven by playwright on stories; "happy-dom". Proof H10. |
| H11 | Handled: command `report(range)`, field `onScreen`. |
| H12 | Handled: hidden list disables its virtualizer and measures nothing; Behaviour 17. |
| H13 | Recorded in Out of scope. |
| H14 | Partly: `mediaBrowseSource`; `cardRow.ts` stays with MediaCard, since card and placeholder fill the block it defines. |
| O1 | Handled with H2 by a `requestKey` prop, not React's key: a remount resets the measured width for a render (H2). |
| O2 | Kept: small, owner-facing; nit. |
| O3 | Kept: content above the grid can change height without the grid rendering (proof Round 4 H9). |

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 6: "Everything Warden shows or uses says how current it is."

### Problem statement
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window). Switching tabs opens the tab at its first row (Scope change).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see, and the positions on screen now. Owns that state only; knows nothing of React, pages, titles or scrolling. Pattern: `src/lib/addressBar.ts`.
   - Told `report(range | null)`: positions of the rows on screen (`{ first, last }`), or `null` when none of the list is on screen. Time reaches it only as its own timer.
   - Rule: a position is **wanted** once it has been on screen continuously for `DWELL_MS`, and stops the moment it leaves. Scrolled past faster, never wanted; slow continuous scrolling wants positions while moving. Any implementation equal to this rule is fine; one timer. `null` empties wanted and stops the timer.
   - Reads: `view(): { onScreen, wanted }` (new object per change), `subscribe(listener)`. `close()` stops its timer; it can be told again after (StrictMode remount).
   - `DWELL_MS = 75`, exported (posters adopt it in issue step 3). One per result.
2. **On screen** means the rows the virtualizer shows in the scroll area plus one row either side, from its visible range (not overscan) and the column count. The grid reports it from an effect after render whenever the visible rows, the column count or the total change (the virtualizer does not notify on column changes).
3. **Opening at the top.** A hidden list draws no rows, reports `null`, disables its virtualizer (`enabled: shown`) and measures nothing. When the list is shown, or its `requestKey` changes, and its first row is above the screen, the grid scrolls the shared scroll area to 0 (the page top: top bar, filters and toolbar in view), then reports. Already at the top, nothing moves; first mount needs nothing.
4. **Scroll margin.** `AppLayout` wraps `<main>`'s children in one content element and provides it beside the scroll element. The grid measures its own offset inside the scroll area on every report and whenever that content element resizes (a ResizeObserver on it), and passes it as `scrollMargin`. Rows are drawn at `start - scrollMargin`.
5. **Paged result** (`PagedResult<Item, About>`, new plain object, `src/lib/pagedResult.ts`): one result of known length, held in pages with gaps. Owns its pages and requests; knows nothing of media. Pattern: `src/lib/addressBar.ts`.
   - Made (pure, no requests) with `fetch(page, signal) => Promise<{ items, total, about, version }>` and `pageSize`. `version` is a number naming which version of the data answered; higher is newer. `KEEP_NEAR_PAGES = 2` (module constant): held pages within 2 pages either side of the pages holding on-screen positions are kept.
   - `start()` asks for page 1. Page 1 is never aborted while no answer is held (from `start()` or `retry()`). `close()` aborts every request; `start()` after `close()` works again.
   - `follow({ onScreen, wanted })`: asks, by number and at once, for each page holding a wanted position that it does not hold, is not asking for, and has not failed. Aborts a request whose page holds no wanted and no on-screen position, except page 1 while no answer is held. Drops held pages beyond `KEEP_NEAR_PAGES` from the on-screen pages; never drops a page holding an on-screen position; `onScreen: null` drops nothing. Re-checks the last `follow` whenever a request settles.
   - An answer whose signal was aborted is ignored, even if it resolved. An answer with a lower `version` than the held pages is ignored; its page is asked for again by the re-check at most once per held version (that request reaches the newer data), then left alone until the version changes. A failed request marks its page failed and sets `error`; a failed page is not asked for again until `retry()`, even if scrolled away from and back to.
   - An answer with a higher `version`: abort every other request, drop every held page except the one that answered, clear failed marks and `error`, keep the position, ask for the pages holding wanted positions.
   - `total`, `about` and `version` come from the newest answer not ignored. `about` is what each answer says about the data and request it came from, kept whole from the newest answer (for Media: refresh records, findings, year range).
   - Reads: `view(): PagedView` (new object per change): `total` (`null` before the first answer), `at(position): { item } | { loading: true } | { failed: true }`, `error`, `about`. `subscribe(listener)`. `retry()`: clears `error` and failed marks; asks for page 1 if no answer yet, else the pages holding wanted positions.
6. **`useSightedList(source | null)`** (new, `src/hooks/useSightedList.ts`): one sight window and one paged result per `source.requestKey` (a string, compared by value), made together in `useState`; one effect calls `start()`, subscribes the result to the window (`follow` on every window change), and on cleanup unsubscribes and calls both `close()`. A new `requestKey` makes a new pair and closes the old. Owns no data, only the pair's lifetime. Current result only: nothing survives a request change or leaving the page (owner, Round 2 H13). Returns `{ view, report, retry, requestKey }` through React's store binding. Pattern: `src/hooks/useAddressBar.ts`. `null` browses nothing.
   - `mediaBrowseSource(contentType, request)` (new, `src/lib/mediaBrowseSource.ts`): the one media fetch builder, and the new home of `BrowseRequest`. Returns `{ requestKey, pageSize: 48, fetch } | null` (`null` for a `null` request); `requestKey` is the string `<contentType>|<JSON filters>|<sort>`; `fetch` sends filters as the JSON `filters` parameter, sort, page and size, with `{ signal }` as the procedure's second argument, and maps each answer to `{ items, total: totalCount, about: { records, findings, yearRange }, version: libraryVersion }`. `useMovies`/`useSeries` build the source with `useMemo` keyed on its `requestKey` string (not on the request object, which the page builds anew each render), call `useSightedList`, and return the `MediaSlice` (Decision 7). They replace `usePaginatedMedia`.
   - Server: `LibraryCache` stamps each load when it starts with `version = max(Date.now(), last + 1)`; `contentOf` returns it with the content; the browse answer (`contract/media.ts` browse page) carries it as `libraryVersion`. One load serves both content types.
7. **`MediaSlice`**, returned by `useMovies`/`useSeries`: `total`, `at` and `error` from the view; `records`, `findings`, `yearRange` from `view.about` (empty before the first answer); `isLoading` = no answer yet and no error (true for a `null` source, as today); `requestKey`, `report`, `retry`. `BrowseResults` passes `total`, `at`, `shown`, `report`, `requestKey` to the grid and holds no window of its own; its doc comment and `media-page.md:79` stay "owns no data". Once a total is known, the toolbar and tab show the count whatever `error` holds.
8. **A failed page** shows through the existing loading/error pattern (owner, Round 2 H4): `LoadError` ("Couldn't load movies", Retry) above the grid; titles already shown stay; the failed page's positions draw the placeholder card without `aria-busy` or shimmer, reading "Couldn't load". Before the first answer, a failure shows `LoadError` alone, without skeletons. Retry calls `retry()`.
9. **The grid is the result's length, with fixed rows.** `VirtualMediaGrid` takes `total`, `at`, `shown`, `report`, `requestKey`, and lays out `ceil(total / columns)` rows. Row height, in px: poster (column width × 3/2) + the card's poster-to-content gap + the content block + the row's bottom padding, from one shared table per density (`src/components/MediaCard/cardRow.ts`, all px; the grid's column gap uses the same table). The content block reserves 2 title lines and the year at every width; the card's title clamps to 2 lines at every width (the viewport media query goes); card and placeholder both fill it, and the block clips its own overflow. The row element's height is set to the formula and does not clip, so hover scale, selection ring and shadow stay visible. No per-row measurement. When the row height changes the grid calls `measure()`. A reported width of 0 is ignored. Positions at or past `total` in the last row draw nothing. A loading position draws a placeholder card with `aria-busy="true"` (the `MediaCard.Skeleton` look). A loaded position keys its card by the title's own key (`renderItem`, as today); a placeholder keys by position. Hidden: Decision 3. Holds no loading state. The "fetching more" row, `isFetchingMore`, the `SKELETON_KEYS` cap and the next-page trigger go. Before the first answer it keeps today's flat skeleton grid.
10. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see (on screen for the whole dwell time) and the positions on screen now; not the browser's viewport, not the Media view (tab, filters, sort). **Paged result** — one result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps pages near the screen, follows a newer version of the data. Both own their state. **Library version** (added to the LibraryCache entry) — a rising number naming one load of the library copy; every browse answer carries it.
11. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch recording pages asked and signals aborted. `LibraryCache`: a slow older load finishing after a newer one keeps the lower version. Grid tests run (happy-dom) with fixed row heights in the 800px scroll area of `tests/setup/vitest.ts`; with no per-row measurement the test DOM's 0px rows (proof Round 1 H7) cannot expand the range. happy-dom measures every element as 0, so Behaviour 4 and the drag to the end (Behaviour 2) are proven with stories driven by playwright, not unit tests. Stories: density change deep in the list (with hover and selection); switching tabs deep in each list and from the top; content above the grid changing height deep in the list. Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `src/lib/sightWindow.ts`, `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/addressBar.ts`, `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts`, `src/lib/__tests__/pagedResult.test.ts` | new. Same pattern |
| `src/lib/mediaBrowseSource.ts` | new: the one media fetch builder; `BrowseRequest` moves here |
| `src/hooks/useSightedList.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified |
| `server/modules/media/libraryCache.ts`, `server/modules/media/media.procedures.ts`, `contract/media.ts` | modified: library version stamped at load start, `libraryVersion` on the browse answer |
| `src/components/AppLayout/index.tsx` | modified: content element inside `<main>`, provided beside the scroll element |
| `src/components/MediaCard/cardRow.ts` | new: row sizes per density, px |
| `src/components/MediaCard/index.tsx`, `MediaCard.module.css` | modified: card and skeleton fill the block; 2-line title everywhere; failed placeholder |
| `src/components/VirtualMediaGrid/index.tsx` | modified |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: partly loaded long list, failed page, hidden list, density change deep, tab switch deep |
| `src/components/BrowseResults/index.tsx`, `src/components/ResultsToolbar/index.tsx` | modified: new `MediaSlice`; count stays once known; trigger deleted |
| `src/pages/media/index.page.tsx`, `src/pages/media/Media.stories.tsx` | modified |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md`; `docs/architecture/media-page.md`, `docs/architecture/api-contract.md:115-120`, `docs/architecture/library-cache.md`; `docs/in_progress/mvp/plan.md:544` | terms; paging prose rewritten; encoding rule pointed at `mediaBrowseSource`; library version; plan mention triaged |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. A page arriving changes neither the list's height nor the scroll position; a drag to the end shows the last row.
3. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
4. With content above the grid, including content that changes height, the top row the owner sees counts as on screen.
5. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
6. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while moving.
7. A request whose titles the owner moved past before it answered is cancelled, and shows no failure.
8. A Page Down within loaded titles shows them with no placeholder and no request; pages far from the screen are dropped and asked for again on return.
9. A hidden tab's list draws no rows and loads nothing beyond its first page; its tab count shows.
10. A failed page shows "Couldn't load …" with Retry above the list, its positions say they could not load, titles already shown and the count stay, and it is not asked for again until Retry; a failed first page shows the error alone, and Retry loads it.
11. When an answer comes from a newer version of the library — including after a media reset or a provider's removal — the list stays at its position, reloads the pages there from it, and the As-of line shows it; answers from an older version arriving later change nothing.
12. Switching to a tab opens it at its first row with the filters and toolbar in view; switching at the top moves nothing.
13. Leaving the page cancels the lists' requests and timers.
17. A hidden tab's list does no layout or render work while the shown tab scrolls.
14. A change of filters or sort, at any depth, cancels the old result's requests, loads the new result's first page and opens it at its first row; typing in the filter bar at the top never scrolls it away.
15. Kept: count, year range, refresh records and findings (the newest answer's); no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way; the empty states.
16. Changing density or window width at a deep position keeps rows aligned and the height correct, and the titles newly on screen load.

### Expected end state
- `SightWindow`, `PagedResult`, `useSightedList`, `mediaBrowseSource` exist; the browse answer carries `libraryVersion`; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row, `isFetchingMore`, `fetchMore`, `hasMore`, `items` and `refresh` on `MediaSlice` do not.
- Tests expected to change: `VirtualMediaGrid.test.tsx` skeleton-row cases (removed); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (kept behaviours move to `pagedResult`/`mediaBrowseSource`/`useMovies`/`useSeries` tests; `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx`, `media.page.test.tsx`, BrowseResults, ResultsToolbar, MediaCard, LibraryCache and browse procedure tests updated.

### Tests to keep
- A grid test with a long list at fixed row height (guards the 0px expansion, proof Round 1 H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result; Library version in the LibraryCache entry, whose "holds nothing the database does not" becomes exact (it adds only the load's version).
- `media-page.md`: results load as the sight window wants them, through the paged result; convention: only the sight window decides what the owner is about to see; a grid, list or image never watches its own visibility.
- `api-contract.md:115-120`: `mediaBrowseSource` is the one client place that encodes a browse; the paged result is the one client place that pages a result.
- `library-cache.md`: each load carries a rising library version, stamped when it starts.

### Out of scope
- Returning a tab to where the owner was (Scope change).
- Posters following the sight window and real image cancellation (issue step 3). Until then, page requests can wait behind abandoned poster downloads on the browser's connections to the same host.
- Moving matches and run items onto `useSightedList` (issue step 4); their answers need a version then.
- `src/components/MediaGrid` (exported, used only by its test): separate check.
- A thrown error as the one failure pattern across pages (owner declined for now, Round 2 H4).
- The server selecting and sorting the whole library per page request; the System page's own browse call; findings read from a second cache read, possibly a newer load than the version they arrive with (`media.procedures.ts:141,153`).

### Open questions
None.


## Round 2 (after scope change) · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major (naming) | Belief 8 | yes | no | "Source" is reserved for the provider that owns a content type; `mediaBrowseSource` and `useSightedList(source)` add a meaning; the value is a fetch recipe. | `GLOSSARY.md:120`; `BrowseResults/index.tsx:44-47`; `useMediaSources.ts:9` | Rename without "source" (e.g. a pager). |
| H2 | minor | Decision 3 | yes | no | The virtualizer scrolls `<main>` to `initialOffset` (0) whenever it attaches (first answer, every show once `enabled` toggles), before Decision 3 runs: two owners of the scroll; today a hidden tab's first answer yanks the shown tab to the top. | `virtual-core index.js:253,324-361,374-379` | `initialOffset: () => scrollElement.scrollTop`, Decision 3 owns the scroll. Test: hidden list's first answer moves nothing. |
| H3 | minor | titles stopped on always load | yes | no | A higher version aborts in-flight wanted requests that would bring the new version too; re-asked after every refresh. | Decision 5; `automationExecutor.ts:274`; `libraryCache.ts:179` | Drop held pages, keep requests in flight; lower answers are already ignored and re-asked. |
| H4 | minor | Decision 9 | yes | no | Row table in px, card text in rem: at a larger browser font size the title and year are clipped. | `MediaCard.module.css:43,55`; `tailwind.config.js` | Table in rem multiples from the root font size; story at 20px. |
| H5 | minor (naming) | Belief 8 | yes | no | `follow` is the sight-tracking method and the glossary's "follows a newer version". | Decisions 5, 10 | Reword the glossary entry. |
| H6 | minor | docs duty | yes | no | Planned conventions state as fact what `usePages` and `MediaPoster` still contradict; no ledger entries; `domain-event-bus.md:85-86` claims an in-flight load is never kept. | `usePages.ts:12-30`; `MediaPoster/index.tsx:20,106-114`; `domain-event-bus.md:85-86` | Name the departures; Open ledger entries; add `domain-event-bus.md`. |
| H7 | nit | Decision 5 | yes | no | "Lower than the held pages" has nothing to compare once pages are dropped. | Decision 5 | Compare with the result's `version`. |
| H8 | nit (naming) | Belief 8 | yes | no | `report` echoes the glossary's fact reporters; other names hold. | grep | Optional. |
| H9 | nit | whole result's height | no | no | Past ~17.9M px (Firefox) the last rows can't be reached (~100k titles at 2 columns). | Decision 9 | Note in Out of scope. |

Fractures noticed
- `src/components/VirtualMediaGrid/index.tsx:185-192`: the hidden tab's grid scrolls the shared `<main>` to 0 on its first answer.
- `src/lib/api/usePages.ts:12`: a second pager, not in the ledger.
- `src/components/MediaPoster/index.tsx:20`: a second `DWELL_MS` and watcher, not in the ledger.
- `docs/architecture/domain-event-bus.md:85-86`: in-flight load claim.
- `tests/mocks/handlers/media.ts:40-54`: browse mock needs `libraryVersion`.
- `cypress/e2e/media-poster-abort.cy.ts`: depends on the 320px estimate; not in CI.

## Round 2 (after scope change) · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | version following | Ordered versions bring stamping, a lower-version rule, a re-ask bound and a slow-load test. | Behaviour 11. | Opaque version compared for equality; reviewer could not confirm the late-answer race. |
| O2 | minor | Decision 3 | "Only when the first row is above the screen" duplicates what scrolling to 0 does at the top. | Open at the top. | Scroll to 0 unconditionally. |
| O3 | minor | Decision 4 | AppLayout wrapper, context and observer. | Behaviour 4. | Compute the offset on every report and render. |
| O4 | nit | Decision 1 | `DWELL_MS` exported only for step 3. | Step 3. | Module-private until then. |
| O5 | nit | Decision 8 | A third placeholder variant. | Failure seen deep in the list. | Plain placeholder. |
| O6 | nit | Decision 6 | Three layers between `PagedResult` and the page. | Lifetime owner, one fetch builder. | None clearly better. |

Nothing above minor. No target questions.

## Round 2 (after scope change) · Proof

- **H1** holds: `GLOSSARY.md:120` reserves "source" for the provider that owns media. `grep -ic pager GLOSSARY.md` → 0.
- **H2** holds: `virtual-core/dist/esm/index.js:253` → `initialOffset: 0`; `:358` calls `_scrollToOffset(this.getScrollOffset())` on attach.
- **O1** fails: with H3, requests sent before a newer version stay in flight; under equality an older-version answer arriving after the reset would differ and reset back to the older version. Ordering is what ignores it.
- **H3–H9, O2–O6**: drafting choices.
- Count of in-scope blockers and majors: 5 → 1.

## Draft 3 (after scope change)

### Responses to round 2 (after scope change)
| Finding | Response |
|---|---|
| H1 | Handled: `mediaBrowsePager`; `useSightedList(pager)`. Proof H1. |
| H2 | Handled: `initialOffset` reads the current scroll, so Decision 3 alone owns it; a hidden list's first answer moves nothing. Proof H2. |
| H3 | Handled: a higher version keeps requests in flight. |
| H4 | Handled: row table in rem, turned into px from the root font size; story at 20px. |
| H5 | Handled: glossary says "moves to a newer version". |
| H6 | Handled: departures named; two Open ledger entries; `domain-event-bus.md` in Docs and Key files. |
| H7 | Handled: compare with the result's `version`. |
| H8 | Kept: `report` reads plainly at a different layer; nit. |
| H9 | Recorded in Out of scope. |
| O1 | Not taken: proof O1 (equality would reset back on a late older answer). |
| O2 | Kept: an unconditional scroll would snap a part-scrolled filter bar to the top on every keystroke's new request. |
| O3 | Kept: proof Round 4 H9. |
| O4 | Handled: `DWELL_MS` module-private. |
| O5 | Kept; nit. |
| O6 | No change. |

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 6: "Everything Warden shows or uses says how current it is."

### Problem statement
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window). Switching tabs opens the tab at its first row (Scope change).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see, and the positions on screen now. Owns that state only; knows nothing of React, pages, titles or scrolling. Pattern: `src/lib/addressBar.ts`.
   - Told `report(range | null)`: positions of the rows on screen (`{ first, last }`), or `null` when none of the list is on screen. Time reaches it only as its own timer.
   - Rule: a position is **wanted** once it has been on screen continuously for `DWELL_MS`, and stops the moment it leaves. Scrolled past faster, never wanted; slow continuous scrolling wants positions while moving. Any implementation equal to this rule is fine; one timer. `null` empties wanted and stops the timer.
   - Reads: `view(): { onScreen, wanted }` (new object per change), `subscribe(listener)`. `close()` stops its timer; it can be told again after (StrictMode remount).
   - `DWELL_MS = 75`, module-private (posters adopt it in issue step 3). One per result.
2. **On screen** means the rows the virtualizer shows in the scroll area plus one row either side, from its visible range (not overscan) and the column count. The grid reports it from an effect after render whenever the visible rows, the column count or the total change (the virtualizer does not notify on column changes).
3. **Opening at the top.** A hidden list draws no rows, reports `null`, disables its virtualizer (`enabled: shown`) and measures nothing. When the list is shown, or its `requestKey` changes, and its first row is above the screen, the grid scrolls the shared scroll area to 0 (the page top: top bar, filters and toolbar in view), then reports. Already at the top, nothing moves; first mount needs nothing. Decision 3 is the only owner of the shared scroll: the virtualizer gets `initialOffset: () => scrollElement.scrollTop`, so attaching (first answer, being shown) never scrolls; a hidden list's first answer moves nothing.
4. **Scroll margin.** `AppLayout` wraps `<main>`'s children in one content element and provides it beside the scroll element. The grid measures its own offset inside the scroll area on every report and whenever that content element resizes (a ResizeObserver on it), and passes it as `scrollMargin`. Rows are drawn at `start - scrollMargin`.
5. **Paged result** (`PagedResult<Item, About>`, new plain object, `src/lib/pagedResult.ts`): one result of known length, held in pages with gaps. Owns its pages and requests; knows nothing of media. Pattern: `src/lib/addressBar.ts`.
   - Made (pure, no requests) with `fetch(page, signal) => Promise<{ items, total, about, version }>` and `pageSize`. `version` is a number naming which version of the data answered; higher is newer. `KEEP_NEAR_PAGES = 2` (module constant): held pages within 2 pages either side of the pages holding on-screen positions are kept.
   - `start()` asks for page 1. Page 1 is never aborted while no answer is held (from `start()` or `retry()`). `close()` aborts every request; `start()` after `close()` works again.
   - `follow({ onScreen, wanted })`: asks, by number and at once, for each page holding a wanted position that it does not hold, is not asking for, and has not failed. Aborts a request whose page holds no wanted and no on-screen position, except page 1 while no answer is held. Drops held pages beyond `KEEP_NEAR_PAGES` from the on-screen pages; never drops a page holding an on-screen position; `onScreen: null` drops nothing. Re-checks the last `follow` whenever a request settles.
   - An answer whose signal was aborted is ignored, even if it resolved. An answer with a lower `version` than the result's `version` is ignored; its page is asked for again by the re-check at most once per held version (that request reaches the newer data), then left alone until the version changes. A failed request marks its page failed and sets `error`; a failed page is not asked for again until `retry()`, even if scrolled away from and back to.
   - An answer with a higher `version`: drop every held page except the one that answered, clear failed marks and `error`, keep the position, ask for the pages holding wanted positions not already being asked for. Requests in flight stay: an answer from the older version is ignored and re-asked by the rule above.
   - `total`, `about` and `version` come from the newest answer not ignored. `about` is what each answer says about the data and request it came from, kept whole from the newest answer (for Media: refresh records, findings, year range).
   - Reads: `view(): PagedView` (new object per change): `total` (`null` before the first answer), `at(position): { item } | { loading: true } | { failed: true }`, `error`, `about`. `subscribe(listener)`. `retry()`: clears `error` and failed marks; asks for page 1 if no answer yet, else the pages holding wanted positions.
6. **`useSightedList(pager | null)`** (new, `src/hooks/useSightedList.ts`): one sight window and one paged result per `pager.requestKey` (a string, compared by value), made together in `useState`; one effect calls `start()`, subscribes the result to the window (`follow` on every window change), and on cleanup unsubscribes and calls both `close()`. A new `requestKey` makes a new pair and closes the old. Owns no data, only the pair's lifetime. Current result only: nothing survives a request change or leaving the page (owner, Round 2 H13). Returns `{ view, report, retry, requestKey }` through React's store binding. Pattern: `src/hooks/useAddressBar.ts`. `null` browses nothing.
   - `mediaBrowsePager(contentType, request)` (new, `src/lib/mediaBrowsePager.ts`): the one media fetch builder, and the new home of `BrowseRequest`. Returns `{ requestKey, pageSize: 48, fetch } | null` (`null` for a `null` request); `requestKey` is the string `<contentType>|<JSON filters>|<sort>`; `fetch` sends filters as the JSON `filters` parameter, sort, page and size, with `{ signal }` as the procedure's second argument, and maps each answer to `{ items, total: totalCount, about: { records, findings, yearRange }, version: libraryVersion }`. `useMovies`/`useSeries` build the pager with `useMemo` keyed on its `requestKey` string (not on the request object, which the page builds anew each render), call `useSightedList`, and return the `MediaSlice` (Decision 7). They replace `usePaginatedMedia`.
   - Server: `LibraryCache` stamps each load when it starts with `version = max(Date.now(), last + 1)`; `contentOf` returns it with the content; the browse answer (`contract/media.ts` browse page) carries it as `libraryVersion`. One load serves both content types.
7. **`MediaSlice`**, returned by `useMovies`/`useSeries`: `total`, `at` and `error` from the view; `records`, `findings`, `yearRange` from `view.about` (empty before the first answer); `isLoading` = no answer yet and no error (true for a `null` pager, as today); `requestKey`, `report`, `retry`. `BrowseResults` passes `total`, `at`, `shown`, `report`, `requestKey` to the grid and holds no window of its own; its doc comment and `media-page.md:79` stay "owns no data". Once a total is known, the toolbar and tab show the count whatever `error` holds.
8. **A failed page** shows through the existing loading/error pattern (owner, Round 2 H4): `LoadError` ("Couldn't load movies", Retry) above the grid; titles already shown stay; the failed page's positions draw the placeholder card without `aria-busy` or shimmer, reading "Couldn't load". Before the first answer, a failure shows `LoadError` alone, without skeletons. Retry calls `retry()`.
9. **The grid is the result's length, with fixed rows.** `VirtualMediaGrid` takes `total`, `at`, `shown`, `report`, `requestKey`, and lays out `ceil(total / columns)` rows. Row height, in px: poster (column width × 3/2) + the card's poster-to-content gap + the content block + the row's bottom padding, from one shared table per density (`src/components/MediaCard/cardRow.ts`, in rem, turned into px from the root font size read when the grid measures; the grid's column gap uses the same table), so the block holds the card's rem text at any browser font size. The content block reserves 2 title lines and the year at every width; the card's title clamps to 2 lines at every width (the viewport media query goes); card and placeholder both fill it, and the block clips its own overflow. The row element's height is set to the formula and does not clip, so hover scale, selection ring and shadow stay visible. No per-row measurement. When the row height changes the grid calls `measure()`. A reported width of 0 is ignored. Positions at or past `total` in the last row draw nothing. A loading position draws a placeholder card with `aria-busy="true"` (the `MediaCard.Skeleton` look). A loaded position keys its card by the title's own key (`renderItem`, as today); a placeholder keys by position. Hidden: Decision 3. Holds no loading state. The "fetching more" row, `isFetchingMore`, the `SKELETON_KEYS` cap and the next-page trigger go. Before the first answer it keeps today's flat skeleton grid.
10. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see (on screen for the whole dwell time) and the positions on screen now; not the browser's viewport, not the Media view (tab, filters, sort). **Paged result** — one result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps pages near the screen, moves to a newer version of the data. Both own their state. **Library version** (added to the LibraryCache entry) — a rising number naming one load of the library copy; every browse answer carries it.
11. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch recording pages asked and signals aborted. `LibraryCache`: a slow older load finishing after a newer one keeps the lower version. Grid tests run (happy-dom) with fixed row heights in the 800px scroll area of `tests/setup/vitest.ts`; with no per-row measurement the test DOM's 0px rows (proof Round 1 H7) cannot expand the range. happy-dom measures every element as 0, so Behaviour 4 and the drag to the end (Behaviour 2) are proven with stories driven by playwright, not unit tests. Stories: density change deep in the list (with hover and selection); switching tabs deep in each list and from the top; content above the grid changing height deep in the list; a 20px root font size. Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `tests/mocks/handlers/media.ts` | modified: browse answers carry `libraryVersion` |
| `docs/architecture/fracture-ledger.md`, `docs/architecture/domain-event-bus.md` | modified: Open entries; in-flight load sentence |
| `src/lib/sightWindow.ts`, `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/addressBar.ts`, `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts`, `src/lib/__tests__/pagedResult.test.ts` | new. Same pattern |
| `src/lib/mediaBrowsePager.ts` | new: the one media fetch builder; `BrowseRequest` moves here |
| `src/hooks/useSightedList.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified |
| `server/modules/media/libraryCache.ts`, `server/modules/media/media.procedures.ts`, `contract/media.ts` | modified: library version stamped at load start, `libraryVersion` on the browse answer |
| `src/components/AppLayout/index.tsx` | modified: content element inside `<main>`, provided beside the scroll element |
| `src/components/MediaCard/cardRow.ts` | new: row sizes per density, px |
| `src/components/MediaCard/index.tsx`, `MediaCard.module.css` | modified: card and skeleton fill the block; 2-line title everywhere; failed placeholder |
| `src/components/VirtualMediaGrid/index.tsx` | modified |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: partly loaded long list, failed page, hidden list, density change deep, tab switch deep |
| `src/components/BrowseResults/index.tsx`, `src/components/ResultsToolbar/index.tsx` | modified: new `MediaSlice`; count stays once known; trigger deleted |
| `src/pages/media/index.page.tsx`, `src/pages/media/Media.stories.tsx` | modified |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md`; `docs/architecture/media-page.md`, `docs/architecture/api-contract.md:115-120`, `docs/architecture/library-cache.md`; `docs/in_progress/mvp/plan.md:544` | terms; paging prose rewritten; encoding rule pointed at `mediaBrowsePager`; library version; plan mention triaged |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. A page arriving changes neither the list's height nor the scroll position; a drag to the end shows the last row.
3. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
4. With content above the grid, including content that changes height, the top row the owner sees counts as on screen.
5. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
6. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while moving.
7. A request whose titles the owner moved past before it answered is cancelled, and shows no failure.
8. A Page Down within loaded titles shows them with no placeholder and no request; pages far from the screen are dropped and asked for again on return.
9. A hidden tab's list draws no rows and loads nothing beyond its first page; its tab count shows.
10. A failed page shows "Couldn't load …" with Retry above the list, its positions say they could not load, titles already shown and the count stay, and it is not asked for again until Retry; a failed first page shows the error alone, and Retry loads it.
11. When an answer comes from a newer version of the library — including after a media reset or a provider's removal — the list stays at its position, reloads the pages there from it, and the As-of line shows it; answers from an older version arriving later change nothing.
12. Switching to a tab opens it at its first row with the filters and toolbar in view; switching at the top moves nothing.
13. Leaving the page cancels the lists' requests and timers.
17. A hidden tab's list does no layout or render work while the shown tab scrolls.
14. A change of filters or sort, at any depth, cancels the old result's requests, loads the new result's first page and opens it at its first row; typing in the filter bar at the top never scrolls it away.
15. Kept: count, year range, refresh records and findings (the newest answer's); no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way; the empty states.
16. Changing density or window width at a deep position keeps rows aligned and the height correct, and the titles newly on screen load.

### Expected end state
- `SightWindow`, `PagedResult`, `useSightedList`, `mediaBrowsePager` exist; the browse answer carries `libraryVersion`; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row, `isFetchingMore`, `fetchMore`, `hasMore`, `items` and `refresh` on `MediaSlice` do not.
- Tests expected to change: `VirtualMediaGrid.test.tsx` skeleton-row cases (removed); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (kept behaviours move to `pagedResult`/`mediaBrowsePager`/`useMovies`/`useSeries` tests; `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx`, `media.page.test.tsx`, BrowseResults, ResultsToolbar, MediaCard, LibraryCache and browse procedure tests updated.

### Tests to keep
- A grid test with a long list at fixed row height (guards the 0px expansion, proof Round 1 H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result; Library version in the LibraryCache entry, whose "holds nothing the database does not" becomes exact (it adds only the load's version).
- `media-page.md`: results load as the sight window wants them, through the paged result; convention: only the sight window decides what the owner is about to see, and no grid, list or image watches its own visibility; posters still do (a departure until issue step 3, recorded in the fracture ledger).
- `fracture-ledger.md`: two Open entries with `ref:` links to both sides: `usePages` vs `PagedResult` (two pagers), `MediaPoster`'s watcher and `DWELL_MS` vs `SightWindow` (two owners of sight).
- `domain-event-bus.md:85-86`: readers awaiting a load that started before an invalidation still receive it; the library version is what lets the client ignore it.
- `api-contract.md:115-120`: `mediaBrowsePager` is the one client place that encodes a browse; the paged result is the client's way of paging a result, with matches and run items still on `usePages` (a departure until issue step 4, recorded in the fracture ledger).
- `library-cache.md`: each load carries a rising library version, stamped when it starts.

### Out of scope
- Returning a tab to where the owner was (Scope change).
- Results so large the full-height list passes the browser's maximum element height (about 17.9M px in Firefox, roughly 100,000 titles at 2 columns).
- Posters following the sight window and real image cancellation (issue step 3). Until then, page requests can wait behind abandoned poster downloads on the browser's connections to the same host.
- Moving matches and run items onto `useSightedList` (issue step 4); their answers need a version then.
- `src/components/MediaGrid` (exported, used only by its test): separate check.
- A thrown error as the one failure pattern across pages (owner declined for now, Round 2 H4).
- The server selecting and sorting the whole library per page request; the System page's own browse call; findings read from a second cache read, possibly a newer load than the version they arrive with (`media.procedures.ts:141,153`).

### Open questions
None.



## Round 3 (after scope change) · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major | one owner of its pages | yes | yes | `useMemo` keyed on the `requestKey` string fails Biome's `useExhaustiveDependencies` (recommended); the hook refuses `biome-ignore`. The memo isn't needed: `useSightedList` compares `requestKey` by value. | `biome.json`; scratch file through `npx biome lint` → "does not specify all of its dependencies: request" | Drop the memo; `useSightedList` keeps the pair until `requestKey` changes. |
| H2 | major (naming) | Belief 8 | yes | no | "Pager" means the fetch recipe and, in the ledger entry, the thing that pages; no glossary entry. | view-window.md:1230 vs 1288 | One meaning: name the recipe for what it is, in the glossary. |
| H3 | major (naming) | Belief 8 | yes | no | `PagedResult` (whole result, client) is near the server's `PaginatedResult<T>` (one page). | `server/modules/media/media.pagination.ts:1-6` | Rename the server type (e.g. `ResultPage`), or the client name. |
| H4 | minor | Decision 9 | yes | no | Card sizes don't vary by density; the gap follows the column count; Key files says px, Decision 9 rem. | `VirtualMediaGrid/index.tsx:120` | One rem table of card sizes; gap by column count as today. |
| H5 | minor | whole result's height | yes | yes | `repeat(n, 1fr)` lets a long unbroken title widen its column and its poster, overlapping the next row. | `VirtualMediaGrid/index.tsx:119`; `MediaCard.module.css:1-3` | `minmax(0, 1fr)`; story with a long one-word title at mini density. |
| H6 | minor | nothing before is loaded | yes | no | Reported positions run past `total`; a page that doesn't exist is asked for. | view-window.md:1214,1224,1234 | Clamp `last` to `total - 1`. Test: total 48, 5 columns → only page 1. |
| H7 | minor | Behaviour 12 | yes | no | The first row can sit under the sticky TopBar, hiding the toolbar, without counting as above the screen; a hidden list's `requestKey` change is unstated. | `AppLayout/index.tsx:39-41`; `TopBar.module.css:5-6` | On show: scroll to 0 when not at 0. On a `requestKey` change while shown: scroll when the first row's top is above the bar's bottom. Hidden never scrolls. |
| H8 | minor | Behaviour 9 | yes | no | A hidden list before its first answer draws the flat skeleton grid. | `VirtualMediaGrid/index.tsx:126-135` | Hidden draws nothing in either phase. |
| H9 | minor | Behaviour 6 | yes | no | After the scroll to 0 the report carries the old deep range until the scroll event; a long render makes those positions wanted. | `virtual-core index.js:347-355,378` | Report after the virtualizer's offset matches the scroll. |
| H10 | nit | docs | yes | no | `library-cache.md:102-103` has the same in-flight-load sentence. | | Correct both. |
| H11 | nit | Behaviour 4 | yes | no | Unclear whether the content element includes the TopBar. | `AppLayout/index.tsx:40-41` | Wrap `{topBar}{children}`. |
| H12 | nit (naming) | Belief 8 | yes | no | Names hold; `fetch` shadows the global. | | `fetchPage`. |

Fractures noticed
- `server/modules/media/media.pagination.ts:1`: one page named like a whole result.
- `src/components/MediaPoster/index.tsx:8-16`: `POSTER_SIZES` restates the column breakpoints.
- `src/components/BrowseResults/index.tsx:115`: empty states read `results.items.length`.
- `src/components/VirtualMediaGrid/index.tsx:120`: gap rule inline.
- `docs/architecture/library-cache.md:102`: in-flight-load claim.

## Round 3 (after scope change) · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | major | version following | The library-version protocol crosses server, contract and client, and the problem statement doesn't carry it. | No mixed data across loads. | Newest answer by arrival; drop pages when refresh records change; or its own slice. |
| O2 | minor | Decision 3 | Three parts to one rule; several stories. | Behaviours 12, 14. | One parametrised story. |
| O3 | minor | fixed rows | rem-to-px conversion and a 20px story. | Behaviour 16. | CSS `calc()` and a probe row, or defer the font case. |
| O4 | nit | failed page | Third placeholder. | | Not raised again. |
| O5 | nit | Behaviour 17 | Covered by Behaviour 9 and `enabled: shown`. | | Fold into Behaviour 9. |

No target blocker.

## Round 3 (after scope change) · Proof

- **H1** holds: reviewer's `npx biome lint` on a scratch file → `useExhaustiveDependencies` error; `CLAUDE.md` "A commit … refuses `biome-ignore`".
- **H3** holds: `server/modules/media/media.pagination.ts:1` → `export interface PaginatedResult<T>`; only that file names it.
- **H8** holds: `VirtualMediaGrid/index.tsx:126-135` draws skeletons before the first answer regardless of visibility.
- **O1** fails: the owner chose "stay at position and reload from the newer copy" (owner answer, Round 2 H6); refresh records cannot mark the copy (proof Round 4 H1: a reset deletes them, removed providers drop them).
- **H2, H4–H7, H9–H12, O2–O5**: drafting choices.
- Count of in-scope blockers and majors: 1 → 3 (all new naming or lint findings; none returned from an earlier round).

## Draft 4 (after scope change)

### Responses to round 3 (after scope change)
| Finding | Response |
|---|---|
| H1 | Handled: no memo; `useSightedList` keeps the pair until `requestKey` changes (Decision 6). Proof H1. |
| H2 | Handled: **Page fetcher** (`PageFetcher`, `mediaPageFetcher`), in the glossary; ledger entry says "two ways of paging a result". |
| H3 | Handled: server type renamed `ResultPage<T>`, in the glossary. Proof H3. |
| H4 | Handled: one rem table of card sizes; gap by column count. |
| H5 | Handled: `minmax(0, 1fr)` columns; story. |
| H6 | Handled: `last` clamped to `total - 1`; unit test. |
| H7 | Handled: show scrolls to 0 when not at 0; a shown list's request change scrolls when the first row is above the bar's bottom; hidden never scrolls (Decision 3). |
| H8 | Handled: hidden draws nothing in either phase. Proof H8. |
| H9 | Handled: report after the virtualizer's offset matches the scroll. |
| H10 | Handled: `library-cache.md:102-103` in Docs. |
| H11 | Handled: content element wraps top bar and children. |
| H12 | Handled: `fetchPage`. |
| O1 | Not taken: proof O1 (owner answer Round 2 H6; proof Round 4 H1). |
| O2 | Kept: the stories test different cases of one rule; nit-level cost. |
| O3 | Kept: the 20px case is the reason for rem (Round 2 H4); a probe row would reintroduce measurement. |
| O4 | Not raised again. |
| O5 | Handled: Behaviour 17 folded into Behaviour 9. |

### Target
`docs/north-star/purpose.md`, Constraints (approved 2026-12-07):
> The client stays fast at any scale: it shows placeholders until data arrives, loads lazily and in stages only what the owner is about to see, caches what it has loaded, cancels what the owner has moved past, and always shows what is still loading.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 6: "Everything Warden shows or uses says how current it is."

### Problem statement
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window). Switching tabs opens the tab at its first row (Scope change).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see, and the positions on screen now. Owns that state only; knows nothing of React, pages, titles or scrolling. Pattern: `src/lib/addressBar.ts`.
   - Told `report(range | null)`: positions of the rows on screen (`{ first, last }`), or `null` when none of the list is on screen. Time reaches it only as its own timer.
   - Rule: a position is **wanted** once it has been on screen continuously for `DWELL_MS`, and stops the moment it leaves. Scrolled past faster, never wanted; slow continuous scrolling wants positions while moving. Any implementation equal to this rule is fine; one timer. `null` empties wanted and stops the timer.
   - Reads: `view(): { onScreen, wanted }` (new object per change), `subscribe(listener)`. `close()` stops its timer; it can be told again after (StrictMode remount).
   - `DWELL_MS = 75`, module-private (posters adopt it in issue step 3). One per result.
2. **On screen** means the rows the virtualizer shows in the scroll area plus one row either side, from its visible range (not overscan) and the column count. The grid reports it from an effect after render whenever the visible rows, the column count or the total change (the virtualizer does not notify on column changes).
3. **Opening at the top.** A hidden list draws nothing (no rows, no skeletons, before or after its first answer), reports `null`, disables its virtualizer (`enabled: shown`), measures nothing and never scrolls. When the list is shown and the shared scroll area is not at 0, the grid scrolls it to 0 (the page top: top bar, filters and toolbar in view). When its `requestKey` changes while shown and its first row's top is above the bottom of the sticky top bar, it scrolls to 0 too; a filter bar the owner is typing in at the top never moves. After scrolling, the grid reports only once the virtualizer's offset matches the scroll (after its scroll event), so a stale deep range is never reported. The grid is the only owner of the shared scroll: the virtualizer gets `initialOffset: () => scrollElement.scrollTop`, so attaching (first answer, being shown) never scrolls; a hidden list's first answer moves nothing.
4. **Scroll margin.** `AppLayout` wraps `<main>`'s top bar and children in one content element and provides it beside the scroll element. The grid measures its own offset inside the scroll area on every report and whenever that content element resizes (a ResizeObserver on it), and passes it as `scrollMargin`. Rows are drawn at `start - scrollMargin`.
5. **Paged result** (`PagedResult<Item, About>`, new plain object, `src/lib/pagedResult.ts`): one result of known length, held in pages with gaps. Owns its pages and requests; knows nothing of media. Pattern: `src/lib/addressBar.ts`.
   - Made (pure, no requests) from a `PageFetcher`: `fetchPage(page, signal) => Promise<{ items, total, about, version }>` and `pageSize`. `version` is a number naming which version of the data answered; higher is newer. `KEEP_NEAR_PAGES = 2` (module constant): held pages within 2 pages either side of the pages holding on-screen positions are kept.
   - `start()` asks for page 1. Page 1 is never aborted while no answer is held (from `start()` or `retry()`). `close()` aborts every request; `start()` after `close()` works again.
   - `follow({ onScreen, wanted })`: asks, by number and at once, for each page holding a wanted position that it does not hold, is not asking for, and has not failed. Aborts a request whose page holds no wanted and no on-screen position, except page 1 while no answer is held. Drops held pages beyond `KEEP_NEAR_PAGES` from the on-screen pages; never drops a page holding an on-screen position; `onScreen: null` drops nothing. Re-checks the last `follow` whenever a request settles.
   - An answer whose signal was aborted is ignored, even if it resolved. An answer with a lower `version` than the result's `version` is ignored; its page is asked for again by the re-check at most once per held version (that request reaches the newer data), then left alone until the version changes. A failed request marks its page failed and sets `error`; a failed page is not asked for again until `retry()`, even if scrolled away from and back to.
   - An answer with a higher `version`: drop every held page except the one that answered, clear failed marks and `error`, keep the position, ask for the pages holding wanted positions not already being asked for. Requests in flight stay: an answer from the older version is ignored and re-asked by the rule above.
   - `total`, `about` and `version` come from the newest answer not ignored. `about` is what each answer says about the data and request it came from, kept whole from the newest answer (for Media: refresh records, findings, year range).
   - Reads: `view(): PagedView` (new object per change): `total` (`null` before the first answer), `at(position): { item } | { loading: true } | { failed: true }`, `error`, `about`. `subscribe(listener)`. `retry()`: clears `error` and failed marks; asks for page 1 if no answer yet, else the pages holding wanted positions.
6. **`useSightedList(fetcher | null)`** (new, `src/hooks/useSightedList.ts`): one sight window and one paged result per `fetcher.requestKey` (a string, compared by value), made together; it keeps the pair, and the fetcher it was made from, until `requestKey` changes, so a fresh fetcher with an equal key each render changes nothing. One effect, keyed on `requestKey`, calls `start()`, subscribes the result to the window (`follow` on every window change), and on cleanup unsubscribes and calls both `close()`. Owns no data, only the pair's lifetime. Current result only: nothing survives a request change or leaving the page (owner, Round 2 H13). Returns `{ view, report, retry, requestKey }` through React's store binding. Pattern: `src/hooks/useAddressBar.ts`. `null` browses nothing.
   - **Page fetcher** (`PageFetcher`: `{ requestKey, pageSize, fetchPage }`): how to fetch any page of one result; owns no data. `mediaPageFetcher(contentType, request)` (new, `src/lib/mediaPageFetcher.ts`, also the new home of `BrowseRequest`) is the one media page fetcher builder. Returns a `PageFetcher` with `pageSize: 48`, or `null` for a `null` request; `requestKey` is the string `<contentType>|<JSON filters>|<sort>`; `fetchPage(page, signal)` sends filters as the JSON `filters` parameter, sort, page and size, with `{ signal }` as the procedure's second argument, and maps each answer to `{ items, total: totalCount, about: { records, findings, yearRange }, version: libraryVersion }`. `useMovies`/`useSeries` call `useSightedList(mediaPageFetcher(contentType, request))` each render (no memo) and return the `MediaSlice` (Decision 7). They replace `usePaginatedMedia`.
   - Server: `LibraryCache` stamps each load when it starts with `version = max(Date.now(), last + 1)`; `contentOf` returns it with the content; the browse answer (`contract/media.ts` browse page) carries it as `libraryVersion`. One load serves both content types.
7. **`MediaSlice`**, returned by `useMovies`/`useSeries`: `total`, `at` and `error` from the view; `records`, `findings`, `yearRange` from `view.about` (empty before the first answer); `isLoading` = no answer yet and no error (true for a `null` fetcher, as today); `requestKey`, `report`, `retry`. `BrowseResults` passes `total`, `at`, `shown`, `report`, `requestKey` to the grid and holds no window of its own; its doc comment and `media-page.md:79` stay "owns no data". Once a total is known, the toolbar and tab show the count whatever `error` holds. The empty states test `total === 0` (today `items.length`, `BrowseResults/index.tsx:115`).
8. **A failed page** shows through the existing loading/error pattern (owner, Round 2 H4): `LoadError` ("Couldn't load movies", Retry) above the grid; titles already shown stay; the failed page's positions draw the placeholder card without `aria-busy` or shimmer, reading "Couldn't load". Before the first answer, a failure shows `LoadError` alone, without skeletons. Retry calls `retry()`.
9. **The grid is the result's length, with fixed rows.** `VirtualMediaGrid` takes `total`, `at`, `shown`, `report`, `requestKey`, and lays out `ceil(total / columns)` rows. Columns are `repeat(n, minmax(0, 1fr))`, so a long unbroken title never widens its column. Row height, in px: poster (column width × 3/2) + the card's poster-to-content gap + the content block + the row's bottom padding, from one table of card sizes (`src/components/MediaCard/cardRow.ts`, in rem, the same at every density, turned into px from the root font size read when the grid measures), so the block holds the card's rem text at any browser font size. The column gap stays a rule of the column count, as today. The content block reserves 2 title lines and the year at every width; the card's title clamps to 2 lines at every width (the viewport media query goes); card and placeholder both fill it, and the block clips its own overflow. The row element's height is set to the formula and does not clip, so hover scale, selection ring and shadow stay visible. No per-row measurement. When the row height changes the grid calls `measure()`. A reported width of 0 is ignored. Positions at or past `total` in the last row draw nothing, and the reported range's `last` is clamped to `total - 1`. A loading position draws a placeholder card with `aria-busy="true"` (the `MediaCard.Skeleton` look). A loaded position keys its card by the title's own key (`renderItem`, as today); a placeholder keys by position. Hidden: Decision 3. Holds no loading state. The "fetching more" row, `isFetchingMore`, the `SKELETON_KEYS` cap and the next-page trigger go. Before the first answer it keeps today's flat skeleton grid.
10. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see (on screen for the whole dwell time) and the positions on screen now; not the browser's viewport, not the Media view (tab, filters, sort). **Paged result** — one result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps pages near the screen, moves to a newer version of the data. Both own their state. **Page fetcher** — how to fetch any page of one result (its request key, page size and page fetch); owns no data. **Result page** (`ResultPage<T>`, server) — one page of a result: its items, the total, the page number and size. **Library version** (added to the LibraryCache entry) — a rising number naming one load of the library copy; every browse answer carries it.
11. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch recording pages asked and signals aborted. `LibraryCache`: a slow older load finishing after a newer one keeps the lower version. Grid tests run (happy-dom) with fixed row heights in the 800px scroll area of `tests/setup/vitest.ts`; with no per-row measurement the test DOM's 0px rows (proof Round 1 H7) cannot expand the range. happy-dom measures every element as 0, so Behaviour 4 and the drag to the end (Behaviour 2) are proven with stories driven by playwright, not unit tests. Unit tests also cover: total 48 at 5 columns asks only for page 1; an equal request on re-render keeps the pair. Stories: density change deep in the list (with hover and selection); a long one-word title at mini density; switching tabs deep in each list and from the top; content above the grid changing height deep in the list; a 20px root font size. Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `tests/mocks/handlers/media.ts` | modified: browse answers carry `libraryVersion` |
| `docs/architecture/fracture-ledger.md`, `docs/architecture/domain-event-bus.md` | modified: Open entries; in-flight load sentence |
| `src/lib/sightWindow.ts`, `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/addressBar.ts`, `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts`, `src/lib/__tests__/pagedResult.test.ts` | new. Same pattern |
| `src/lib/mediaPageFetcher.ts` | new: the one media page fetcher builder; `BrowseRequest` moves here |
| `src/hooks/useSightedList.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified |
| `server/modules/media/libraryCache.ts`, `server/modules/media/media.procedures.ts`, `contract/media.ts` | modified: library version stamped at load start, `libraryVersion` on the browse answer |
| `src/components/AppLayout/index.tsx` | modified: content element inside `<main>`, provided beside the scroll element |
| `src/components/MediaCard/cardRow.ts` | new: card sizes, rem |
| `server/modules/media/media.pagination.ts` | modified: `PaginatedResult<T>` renamed `ResultPage<T>` (one page of a result) |
| `src/components/MediaCard/index.tsx`, `MediaCard.module.css` | modified: card and skeleton fill the block; 2-line title everywhere; failed placeholder |
| `src/components/VirtualMediaGrid/index.tsx` | modified |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: partly loaded long list, failed page, hidden list, density change deep, tab switch deep |
| `src/components/BrowseResults/index.tsx`, `src/components/ResultsToolbar/index.tsx` | modified: new `MediaSlice`; count stays once known; trigger deleted |
| `src/pages/media/index.page.tsx`, `src/pages/media/Media.stories.tsx` | modified |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md`; `docs/architecture/media-page.md`, `docs/architecture/api-contract.md:115-120`, `docs/architecture/library-cache.md`; `docs/in_progress/mvp/plan.md:544` | terms; paging prose rewritten; encoding rule pointed at `mediaPageFetcher`; library version; plan mention triaged |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. A page arriving changes neither the list's height nor the scroll position; a drag to the end shows the last row.
3. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
4. With content above the grid, including content that changes height, the top row the owner sees counts as on screen.
5. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
6. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while moving.
7. A request whose titles the owner moved past before it answered is cancelled, and shows no failure.
8. A Page Down within loaded titles shows them with no placeholder and no request; pages far from the screen are dropped and asked for again on return.
9. A hidden tab's list draws nothing, does no layout or render work while the shown tab scrolls, and loads nothing beyond its first page; its tab count shows.
10. A failed page shows "Couldn't load …" with Retry above the list, its positions say they could not load, titles already shown and the count stay, and it is not asked for again until Retry; a failed first page shows the error alone, and Retry loads it.
11. When an answer comes from a newer version of the library — including after a media reset or a provider's removal — the list stays at its position, reloads the pages there from it, and the As-of line shows it; answers from an older version arriving later change nothing.
12. Switching to a tab opens it at the page top with the filters and toolbar in view; switching at the top moves nothing.
13. Leaving the page cancels the lists' requests and timers.
14. A change of filters or sort, at any depth, cancels the old result's requests, loads the new result's first page and opens it at its first row; typing in the filter bar at the top never scrolls it away.
15. Kept: count, year range, refresh records and findings (the newest answer's); no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way; the empty states.
16. Changing density or window width at a deep position keeps rows aligned and the height correct, and the titles newly on screen load.

### Expected end state
- `SightWindow`, `PagedResult`, `useSightedList`, `mediaPageFetcher` exist; the browse answer carries `libraryVersion`; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row, `isFetchingMore`, `fetchMore`, `hasMore`, `items` and `refresh` on `MediaSlice` do not.
- Tests expected to change: `VirtualMediaGrid.test.tsx` skeleton-row cases (removed); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (kept behaviours move to `pagedResult`/`mediaPageFetcher`/`useMovies`/`useSeries` tests; `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx`, `media.page.test.tsx`, BrowseResults, ResultsToolbar, MediaCard, LibraryCache and browse procedure tests updated.

### Tests to keep
- A grid test with a long list at fixed row height (guards the 0px expansion, proof Round 1 H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result; Library version in the LibraryCache entry, whose "holds nothing the database does not" becomes exact (it adds only the load's version).
- `media-page.md`: results load as the sight window wants them, through the paged result; convention: only the sight window decides what the owner is about to see, and no grid, list or image watches its own visibility; posters still do (a departure until issue step 3, recorded in the fracture ledger).
- `fracture-ledger.md`: two Open entries with `ref:` links to both sides: `usePages` vs `PagedResult` (two ways of paging a result), `MediaPoster`'s watcher and `DWELL_MS` vs `SightWindow` (two owners of sight).
- `domain-event-bus.md:85-86`: readers awaiting a load that started before an invalidation still receive it; the library version is what lets the client ignore it.
- `api-contract.md:115-120`: `mediaPageFetcher` is the one client place that encodes a browse; the paged result is the client's way of paging a result, with matches and run items still on `usePages` (a departure until issue step 4, recorded in the fracture ledger).
- `library-cache.md`: each load carries a rising library version, stamped when it starts; its in-flight-load sentence (`:102-103`) corrected as in `domain-event-bus.md`.

### Out of scope
- Returning a tab to where the owner was (Scope change).
- Results so large the full-height list passes the browser's maximum element height (about 17.9M px in Firefox, roughly 100,000 titles at 2 columns).
- Posters following the sight window and real image cancellation (issue step 3). Until then, page requests can wait behind abandoned poster downloads on the browser's connections to the same host.
- Moving matches and run items onto `useSightedList` (issue step 4); their answers need a version then.
- `src/components/MediaGrid` (exported, used only by its test): separate check.
- A thrown error as the one failure pattern across pages (owner declined for now, Round 2 H4).
- The server selecting and sorting the whole library per page request; the System page's own browse call; findings read from a second cache read, possibly a newer load than the version they arrive with (`media.procedures.ts:141,153`).

### Open questions
None.




## Closure check (Draft 4, after scope change)

| ID | Severity | Question | Finding | Evidence | What the spec should do |
|---|---|---|---|---|---|
| C1 | major | 3 | Dropping loaded pages (Behaviour 8, `KEEP_NEAR_PAGES`, nothing kept across a request change) reads against "caches what it has loaded"; the owner chose it (Round 2 H13) but that reading was never written into the north star. | `docs/north-star/purpose.md` Constraints; `usePaginatedMedia.ts:57-71`; view-window.md:303 | Owner writes the reading into the Constraints line before the build. |
| C2 | minor | 2 | Scope change line "a filter, sort or total change opens at its first row" vs Behaviour 11 (a shown list stays put on a newer load). | view-window.md:825 vs :303 | Say the total change meant returning to a tab; a shown list stays put. |
| C3 | minor | 1 | Decision 3 needs the top bar's bottom; nothing provides it. | `AppLayout/index.tsx:39-41` | AppLayout provides the top bar element too. |
| C4 | minor | 2 | A failed first page: the grid still draws its flat skeletons under the error. | Decisions 7, 9; `BrowseResults/index.tsx:100-111` | BrowseResults doesn't render the grid while `total === null` and `error` is set. |
| C5 | minor | 1 | An aborted request that rejects could mark its page failed for good. | Decision 5 | Aborted requests are ignored whether they resolve or reject; never failed. |
| C6 | minor | 1 | Every browse fixture needs `libraryVersion` (response validation). | `src/lib/api/client.ts:66`; `grep -rln totalCount src cypress tests` | Say every browse fixture gains it. |
| C7 | minor | 2 | Page fetcher and Result page missing from the Docs glossary line. | Decision 10 vs Docs | Add them. |
| C8 | nit | 2 | Flat skeleton keys after `SKELETON_KEYS` goes. | `VirtualMediaGrid/index.tsx:9,130-131` | Key by position. |
| C9 | nit | 1 | `media-query-engine.md` cites `contentOf`. | `media-query-engine.md:12,68` | Add to docs triage. |
| C10 | nit | 1 | A server restart with the clock set back leaves an open page stuck on lower versions. | Decisions 5, 6 | Accept in Out of scope. |

No round-3 blocker or major left open.

## Draft 5 (after scope change)

### Responses to the closure check
| Finding | Response |
|---|---|
| C1 | Handled: the owner replaced the Constraints line with a statement of product value (approved 2026-12-07); keeping only pages near the screen, and nothing across a request change, follows from "no more work or memory than what the owner is looking at needs". Target updated. |
| C2 | Handled: Out of scope says a shown list stays put on a newer version; "total change" applied to returning to a tab. |
| C3 | Handled: AppLayout provides the top bar element (Decision 4). |
| C4 | Handled: the grid is not rendered while `total` is `null` and `error` is set (Decision 8). |
| C5 | Handled: aborted requests are ignored whether they resolve or reject (Decision 5). |
| C6 | Handled: every browse-answer fixture in Key files. |
| C7 | Handled: Docs glossary line. |
| C8 | Handled: flat skeletons keyed by position. |
| C9 | Handled: `media-query-engine.md` in Docs. |
| C10 | Accepted in Out of scope. |

### Target
`docs/north-star/purpose.md`, Constraints (owner-approved 2026-12-07, replacing the line approved earlier that day):
> Warden stays fast and light at any library size. Libraries run to thousands of titles, each with artwork, and Warden runs in a small container beside the owner's other services, so neither the owner's browser nor the server carries more work or memory than what the owner is looking at needs. The owner always sees what is still on its way.

Belief 8: "One meaning per idea. Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works."

Belief 6: "Everything Warden shows or uses says how current it is."

### Problem statement
On the Media page, three parts each decide on their own which titles the owner is about to see: the results grid from the scroll position, the next-page trigger from its own visibility watcher, and each poster from its own watcher and timer. Their signals arrive batched and late, so during fast scrolling they disagree. Next pages sometimes never load. The hidden tab's grid acts as if it were on screen, and with a large library it crashes the page (#282). Pages can only be asked for in order, so the grid is only as long as the titles loaded so far: the scrollbar shrinks and jumps as pages arrive, and reaching a point far down means loading everything before it.

This change gives each results list one owner of "what the owner is about to see", and one owner of its pages that asks for exactly the pages holding those titles, by number, cancels what the owner moved past and drops what is far away. The grid is the whole result's length from the first answer, with loading placeholders. Fixed when:
- a list that has answered once is the whole result's height, with a loading placeholder for every title not yet loaded;
- the titles the owner stops on always load, however fast they got there, and nothing before them is loaded to reach them;
- a request for titles the owner moved past before it answered is cancelled;
- a hidden tab's list draws nothing and loads nothing beyond its first page.

Posters keep their own watcher here (issue step 3 moves them onto the sight window). Switching tabs opens the tab at its first row (Scope change).

### Decisions
1. **Sight window** (`SightWindow`, new plain object, `src/lib/sightWindow.ts`): the positions in one result the owner is about to see, and the positions on screen now. Owns that state only; knows nothing of React, pages, titles or scrolling. Pattern: `src/lib/addressBar.ts`.
   - Told `report(range | null)`: positions of the rows on screen (`{ first, last }`), or `null` when none of the list is on screen. Time reaches it only as its own timer.
   - Rule: a position is **wanted** once it has been on screen continuously for `DWELL_MS`, and stops the moment it leaves. Scrolled past faster, never wanted; slow continuous scrolling wants positions while moving. Any implementation equal to this rule is fine; one timer. `null` empties wanted and stops the timer.
   - Reads: `view(): { onScreen, wanted }` (new object per change), `subscribe(listener)`. `close()` stops its timer; it can be told again after (StrictMode remount).
   - `DWELL_MS = 75`, module-private (posters adopt it in issue step 3). One per result.
2. **On screen** means the rows the virtualizer shows in the scroll area plus one row either side, from its visible range (not overscan) and the column count. The grid reports it from an effect after render whenever the visible rows, the column count or the total change (the virtualizer does not notify on column changes).
3. **Opening at the top.** A hidden list draws nothing (no rows, no skeletons, before or after its first answer), reports `null`, disables its virtualizer (`enabled: shown`), measures nothing and never scrolls. When the list is shown and the shared scroll area is not at 0, the grid scrolls it to 0 (the page top: top bar, filters and toolbar in view). When its `requestKey` changes while shown and its first row's top is above the bottom of the sticky top bar, it scrolls to 0 too; a filter bar the owner is typing in at the top never moves. After scrolling, the grid reports only once the virtualizer's offset matches the scroll (after its scroll event), so a stale deep range is never reported. The grid is the only owner of the shared scroll: the virtualizer gets `initialOffset: () => scrollElement.scrollTop`, so attaching (first answer, being shown) never scrolls; a hidden list's first answer moves nothing.
4. **Scroll margin.** `AppLayout` wraps `<main>`'s top bar and children in one content element and provides it, and the top bar element (for Decision 3), beside the scroll element. The grid measures its own offset inside the scroll area on every report and whenever that content element resizes (a ResizeObserver on it), and passes it as `scrollMargin`. Rows are drawn at `start - scrollMargin`.
5. **Paged result** (`PagedResult<Item, About>`, new plain object, `src/lib/pagedResult.ts`): one result of known length, held in pages with gaps. Owns its pages and requests; knows nothing of media. Pattern: `src/lib/addressBar.ts`.
   - Made (pure, no requests) from a `PageFetcher`: `fetchPage(page, signal) => Promise<{ items, total, about, version }>` and `pageSize`. `version` is a number naming which version of the data answered; higher is newer. `KEEP_NEAR_PAGES = 2` (module constant): held pages within 2 pages either side of the pages holding on-screen positions are kept.
   - `start()` asks for page 1. Page 1 is never aborted while no answer is held (from `start()` or `retry()`). `close()` aborts every request; `start()` after `close()` works again.
   - `follow({ onScreen, wanted })`: asks, by number and at once, for each page holding a wanted position that it does not hold, is not asking for, and has not failed. Aborts a request whose page holds no wanted and no on-screen position, except page 1 while no answer is held. Drops held pages beyond `KEEP_NEAR_PAGES` from the on-screen pages; never drops a page holding an on-screen position; `onScreen: null` drops nothing. Re-checks the last `follow` whenever a request settles.
   - An answer whose signal was aborted is ignored, even if it resolved. An answer with a lower `version` than the result's `version` is ignored; its page is asked for again by the re-check at most once per held version (that request reaches the newer data), then left alone until the version changes. A request whose signal was aborted is ignored whether it resolves or rejects, and never marks its page failed. Any other failed request marks its page failed and sets `error`; a failed page is not asked for again until `retry()`, even if scrolled away from and back to.
   - An answer with a higher `version`: drop every held page except the one that answered, clear failed marks and `error`, keep the position, ask for the pages holding wanted positions not already being asked for. Requests in flight stay: an answer from the older version is ignored and re-asked by the rule above.
   - `total`, `about` and `version` come from the newest answer not ignored. `about` is what each answer says about the data and request it came from, kept whole from the newest answer (for Media: refresh records, findings, year range).
   - Reads: `view(): PagedView` (new object per change): `total` (`null` before the first answer), `at(position): { item } | { loading: true } | { failed: true }`, `error`, `about`. `subscribe(listener)`. `retry()`: clears `error` and failed marks; asks for page 1 if no answer yet, else the pages holding wanted positions.
6. **`useSightedList(fetcher | null)`** (new, `src/hooks/useSightedList.ts`): one sight window and one paged result per `fetcher.requestKey` (a string, compared by value), made together; it keeps the pair, and the fetcher it was made from, until `requestKey` changes, so a fresh fetcher with an equal key each render changes nothing. One effect, keyed on `requestKey`, calls `start()`, subscribes the result to the window (`follow` on every window change), and on cleanup unsubscribes and calls both `close()`. Owns no data, only the pair's lifetime. Current result only: nothing survives a request change or leaving the page (owner, Round 2 H13). Returns `{ view, report, retry, requestKey }` through React's store binding. Pattern: `src/hooks/useAddressBar.ts`. `null` browses nothing.
   - **Page fetcher** (`PageFetcher`: `{ requestKey, pageSize, fetchPage }`): how to fetch any page of one result; owns no data. `mediaPageFetcher(contentType, request)` (new, `src/lib/mediaPageFetcher.ts`, also the new home of `BrowseRequest`) is the one media page fetcher builder. Returns a `PageFetcher` with `pageSize: 48`, or `null` for a `null` request; `requestKey` is the string `<contentType>|<JSON filters>|<sort>`; `fetchPage(page, signal)` sends filters as the JSON `filters` parameter, sort, page and size, with `{ signal }` as the procedure's second argument, and maps each answer to `{ items, total: totalCount, about: { records, findings, yearRange }, version: libraryVersion }`. `useMovies`/`useSeries` call `useSightedList(mediaPageFetcher(contentType, request))` each render (no memo) and return the `MediaSlice` (Decision 7). They replace `usePaginatedMedia`.
   - Server: `LibraryCache` stamps each load when it starts with `version = max(Date.now(), last + 1)`; `contentOf` returns it with the content; the browse answer (`contract/media.ts` browse page) carries it as `libraryVersion`. One load serves both content types.
7. **`MediaSlice`**, returned by `useMovies`/`useSeries`: `total`, `at` and `error` from the view; `records`, `findings`, `yearRange` from `view.about` (empty before the first answer); `isLoading` = no answer yet and no error (true for a `null` fetcher, as today); `requestKey`, `report`, `retry`. `BrowseResults` passes `total`, `at`, `shown`, `report`, `requestKey` to the grid and holds no window of its own; its doc comment and `media-page.md:79` stay "owns no data". Once a total is known, the toolbar and tab show the count whatever `error` holds. The empty states test `total === 0` (today `items.length`, `BrowseResults/index.tsx:115`).
8. **A failed page** shows through the existing loading/error pattern (owner, Round 2 H4): `LoadError` ("Couldn't load movies", Retry) above the grid; titles already shown stay; the failed page's positions draw the placeholder card without `aria-busy` or shimmer, reading "Couldn't load". Before the first answer, a failure shows `LoadError` alone: `BrowseResults` does not render the grid while `total` is `null` and `error` is set. Retry calls `retry()`.
9. **The grid is the result's length, with fixed rows.** `VirtualMediaGrid` takes `total`, `at`, `shown`, `report`, `requestKey`, and lays out `ceil(total / columns)` rows. Columns are `repeat(n, minmax(0, 1fr))`, so a long unbroken title never widens its column. Row height, in px: poster (column width × 3/2) + the card's poster-to-content gap + the content block + the row's bottom padding, from one table of card sizes (`src/components/MediaCard/cardRow.ts`, in rem, the same at every density, turned into px from the root font size read when the grid measures), so the block holds the card's rem text at any browser font size. The column gap stays a rule of the column count, as today. The content block reserves 2 title lines and the year at every width; the card's title clamps to 2 lines at every width (the viewport media query goes); card and placeholder both fill it, and the block clips its own overflow. The row element's height is set to the formula and does not clip, so hover scale, selection ring and shadow stay visible. No per-row measurement. When the row height changes the grid calls `measure()`. A reported width of 0 is ignored. Positions at or past `total` in the last row draw nothing, and the reported range's `last` is clamped to `total - 1`. A loading position draws a placeholder card with `aria-busy="true"` (the `MediaCard.Skeleton` look). A loaded position keys its card by the title's own key (`renderItem`, as today); a placeholder keys by position. Hidden: Decision 3. Holds no loading state. The "fetching more" row, `isFetchingMore`, the `SKELETON_KEYS` cap and the next-page trigger go. Before the first answer it keeps today's flat skeleton grid, keyed by position.
10. **Names.** Glossary: **Sight window** — the positions in one result the owner is about to see (on screen for the whole dwell time) and the positions on screen now; not the browser's viewport, not the Media view (tab, filters, sort). **Paged result** — one result of known length held in pages with gaps: asks only for pages holding wanted positions, cancels the rest, keeps pages near the screen, moves to a newer version of the data. Both own their state. **Page fetcher** — how to fetch any page of one result (its request key, page size and page fetch); owns no data. **Result page** (`ResultPage<T>`, server) — one page of a result: its items, the total, the page number and size. **Library version** (added to the LibraryCache entry) — a rising number naming one load of the library copy; every browse answer carries it.
11. **Test design.** `SightWindow` and `PagedResult`: unit tests with fake timers and a fake fetch recording pages asked and signals aborted. `LibraryCache`: a slow older load finishing after a newer one keeps the lower version. Grid tests run (happy-dom) with fixed row heights in the 800px scroll area of `tests/setup/vitest.ts`; with no per-row measurement the test DOM's 0px rows (proof Round 1 H7) cannot expand the range. happy-dom measures every element as 0, so Behaviour 4 and the drag to the end (Behaviour 2) are proven with stories driven by playwright, not unit tests. Unit tests also cover: total 48 at 5 columns asks only for page 1; an equal request on re-render keeps the pair. Stories: density change deep in the list (with hover and selection); a long one-word title at mini density; switching tabs deep in each list and from the top; content above the grid changing height deep in the list; a 20px root font size. Page-level tests keep totals equal to the titles served unless they test paging.

### Key files
| File | Role |
|---|---|
| `tests/mocks/handlers/media.ts` and every browse-answer fixture (`grep -rln totalCount src cypress tests`) | modified: browse answers carry `libraryVersion`, which response validation (`src/lib/api/client.ts:66`) requires |
| `docs/architecture/fracture-ledger.md`, `docs/architecture/domain-event-bus.md` | modified: Open entries; in-flight load sentence |
| `src/lib/sightWindow.ts`, `src/lib/__tests__/sightWindow.test.ts` | new. Follow `src/lib/addressBar.ts`, `src/lib/__tests__/addressBar.test.ts` |
| `src/lib/pagedResult.ts`, `src/lib/__tests__/pagedResult.test.ts` | new. Same pattern |
| `src/lib/mediaPageFetcher.ts` | new: the one media page fetcher builder; `BrowseRequest` moves here |
| `src/hooks/useSightedList.ts` | new. Follow `src/hooks/useAddressBar.ts` |
| `src/hooks/useMovies.ts`, `src/hooks/useSeries.ts` | modified |
| `server/modules/media/libraryCache.ts`, `server/modules/media/media.procedures.ts`, `contract/media.ts` | modified: library version stamped at load start, `libraryVersion` on the browse answer |
| `src/components/AppLayout/index.tsx` | modified: content element inside `<main>`, provided beside the scroll element |
| `src/components/MediaCard/cardRow.ts` | new: card sizes, rem |
| `server/modules/media/media.pagination.ts` | modified: `PaginatedResult<T>` renamed `ResultPage<T>` (one page of a result) |
| `src/components/MediaCard/index.tsx`, `MediaCard.module.css` | modified: card and skeleton fill the block; 2-line title everywhere; failed placeholder |
| `src/components/VirtualMediaGrid/index.tsx` | modified |
| `src/components/VirtualMediaGrid/VirtualMediaGrid.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: partly loaded long list, failed page, hidden list, density change deep, tab switch deep |
| `src/components/BrowseResults/index.tsx`, `src/components/ResultsToolbar/index.tsx` | modified: new `MediaSlice`; count stays once known; trigger deleted |
| `src/pages/media/index.page.tsx`, `src/pages/media/Media.stories.tsx` | modified |
| `src/hooks/useSentinel.ts`, `src/hooks/usePaginatedMedia.ts` | deleted |
| `GLOSSARY.md`; `docs/architecture/media-page.md`, `docs/architecture/api-contract.md:115-120`, `docs/architecture/library-cache.md`; `docs/in_progress/mvp/plan.md:544` | terms; paging prose rewritten; encoding rule pointed at `mediaPageFetcher`; library version; plan mention triaged |

### Behaviours
1. A list that has answered is the whole result's height: a 2,000-title result scrolls to its last row with one page loaded.
2. A page arriving changes neither the list's height nor the scroll position; a drag to the end shows the last row.
3. Jumping to any point asks only for the pages holding the titles there, not the pages before them.
4. With content above the grid, including content that changes height, the top row the owner sees counts as on screen.
5. A title not yet loaded shows a placeholder marked as loading; it becomes the title when its page answers.
6. Titles the owner stops on load after the dwell time; titles scrolled past faster ask for nothing; slow continuous scrolling loads titles while moving.
7. A request whose titles the owner moved past before it answered is cancelled, and shows no failure.
8. A Page Down within loaded titles shows them with no placeholder and no request; pages far from the screen are dropped and asked for again on return.
9. A hidden tab's list draws nothing, does no layout or render work while the shown tab scrolls, and loads nothing beyond its first page; its tab count shows.
10. A failed page shows "Couldn't load …" with Retry above the list, its positions say they could not load, titles already shown and the count stay, and it is not asked for again until Retry; a failed first page shows the error alone, and Retry loads it.
11. When an answer comes from a newer version of the library — including after a media reset or a provider's removal — the list stays at its position, reloads the pages there from it, and the As-of line shows it; answers from an older version arriving later change nothing.
12. Switching to a tab opens it at the page top with the filters and toolbar in view; switching at the top moves nothing.
13. Leaving the page cancels the lists' requests and timers.
14. A change of filters or sort, at any depth, cancels the old result's requests, loads the new result's first page and opens it at its first row; typing in the filter bar at the top never scrolls it away.
15. Kept: count, year range, refresh records and findings (the newest answer's); no request browses nothing; filters sent as the JSON `filters` parameter; "Updating results…" while a change is on its way; the empty states.
16. Changing density or window width at a deep position keeps rows aligned and the height correct, and the titles newly on screen load.

### Expected end state
- `SightWindow`, `PagedResult`, `useSightedList`, `mediaPageFetcher` exist; the browse answer carries `libraryVersion`; `useSentinel`, `usePaginatedMedia`, the grid's "fetching more" row, `isFetchingMore`, `fetchMore`, `hasMore`, `items` and `refresh` on `MediaSlice` do not.
- Tests expected to change: `VirtualMediaGrid.test.tsx` skeleton-row cases (removed); `src/hooks/__tests__/usePaginatedMedia.test.tsx` (kept behaviours move to `pagedResult`/`mediaPageFetcher`/`useMovies`/`useSeries` tests; `fetchMore`/`hasMore` cases removed); `useMovies.test.tsx`, `useSeries.test.tsx`, `media.page.test.tsx`, BrowseResults, ResultsToolbar, MediaCard, LibraryCache and browse procedure tests updated.

### Tests to keep
- A grid test with a long list at fixed row height (guards the 0px expansion, proof Round 1 H7).

### Docs and conventions
- GLOSSARY: Sight window, Paged result, Page fetcher, Result page; Library version in the LibraryCache entry, whose "holds nothing the database does not" becomes exact (it adds only the load's version).
- `media-page.md`: results load as the sight window wants them, through the paged result; convention: only the sight window decides what the owner is about to see, and no grid, list or image watches its own visibility; posters still do (a departure until issue step 3, recorded in the fracture ledger).
- `fracture-ledger.md`: two Open entries with `ref:` links to both sides: `usePages` vs `PagedResult` (two ways of paging a result), `MediaPoster`'s watcher and `DWELL_MS` vs `SightWindow` (two owners of sight).
- `domain-event-bus.md:85-86`: readers awaiting a load that started before an invalidation still receive it; the library version is what lets the client ignore it.
- `api-contract.md:115-120`: `mediaPageFetcher` is the one client place that encodes a browse; the paged result is the client's way of paging a result, with matches and run items still on `usePages` (a departure until issue step 4, recorded in the fracture ledger).
- `media-query-engine.md:12,68`: `contentOf` also returns the library version.
- `library-cache.md`: each load carries a rising library version, stamped when it starts; its in-flight-load sentence (`:102-103`) corrected as in `domain-event-bus.md`.

### Out of scope
- Returning a tab to where the owner was (Scope change). A shown list whose total changes with a newer library version stays at its position (Behaviour 11, owner answer Round 2 H6); the scope change's "total change opens at the first row" applied to returning to a tab, which now always opens at the top.
- A server restarted with its clock set back answers with a lower library version than an open page holds; that page shows loading until reloaded.
- Results so large the full-height list passes the browser's maximum element height (about 17.9M px in Firefox, roughly 100,000 titles at 2 columns).
- Posters following the sight window and real image cancellation (issue step 3). Until then, page requests can wait behind abandoned poster downloads on the browser's connections to the same host.
- Moving matches and run items onto `useSightedList` (issue step 4); their answers need a version then.
- `src/components/MediaGrid` (exported, used only by its test): separate check.
- A thrown error as the one failure pattern across pages (owner declined for now, Round 2 H4).
- The server selecting and sorting the whole library per page request; the System page's own browse call; findings read from a second cache read, possibly a newer load than the version they arrive with (`media.procedures.ts:141,153`).

### Open questions
None.





## Outcome

Converged after the closure check. The spec is `## Draft 5 (after scope change)`.

- Before the scope change: five rounds, unconverged; returning a tab to its place kept drawing findings and moved out (owner, 2026-12-07).
- After it: three rounds (in-scope blockers and majors 5 → 1 → 3; the round-3 rise was new naming and lint findings, all fixed), then a closure check whose one major was a north-star wording question, settled by the owner.
- North star: the Constraints line about the client was replaced, in the owner's approved wording, with a statement of product value.
- Nits left standing: a third placeholder variant for failed pages; `report` echoes the glossary's fact reporters; two stories for one opening-at-the-top rule.

## Owner decisions after the Outcome (2026-12-07)

- Returning a tab to where the owner was is dropped, not deferred: no follow-up. Out of scope's first line reads as dropped.
- Posters following the sight window, and checking in a real browser whether removing an image stops its download, are the next change, with their own spec, straight after this one.
