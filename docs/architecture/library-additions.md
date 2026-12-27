# Library additions

One list for the owner: films the library does not hold whose themes match what its viewers watch,
strongest match first, each with its reasons. Warden measures and lists; the owner decides whether to
add anything, in the service that found the film. The list covers films only.

The page, its routes and its job are deferred in [`contract/scope.ts`](ref:path:contract/scope.ts), so
none is offered yet.

## Themes

A theme is a TMDB keyword that the library's films share. Radarr passes each film's keywords on in its
record, and a title finder searches by the same keywords, so one word means one thing on both sides.

[`scoreThemes`](ref:label:scoreThemes()) scores each theme from the films that have a file and a media
server link:

- **A film's weight** is the sum, over its viewers, of `1 + log2(plays)`. More viewers and more plays
  both raise it, and repeats count for less each time. A play count with no viewers counts as one
  unnamed viewer.
- **A theme's score** is `((its films' weight + 5m) / (films held + 5)) / m`, where `m` is the average
  weight of a counted film. Above 1 is watched more than the library as a whole.
- **A raised theme** has at least 5 films held, 3 watched and a score above 1. Only these are searched.

[`tasteTitlesOf`](ref:label:tasteTitlesOf()) reads those films from the library copy. It answers nothing
when no play reporter's history can be relied on, so films are never judged unwatched by mistake.

## Searching, once a day

[`AdditionsJob`](ref:label:AdditionsJob) runs as the system task `system:additions`. For each
**title finder** (a connection that declares the `titleFinder` role; Seerr is the only one) it:

1. looks up the id of each raised theme, the strongest first;
2. searches for films by each id;
3. reads the keywords of each film found;
4. replaces that finder's stored films in one transaction ([`AdditionsStore`](ref:label:AdditionsStore)).

A finder is sent themes, ids it returned itself, and limits; never a viewer, a play or a held film.
[`RUN_LIMITS`](ref:path:server/modules/additions/additionsJob.ts) bounds a run: 4 requests at once, 400
themes, 1,000 films not read before. Films over the limit are read by later runs. A stored theme id is
reused; a theme with no match is looked up again. A film's keywords are read again after 5 months,
because TMDB lets its data be kept for 6. A film TMDB has since removed has no keywords, and does not
fail the run. Any other failure keeps the last stored films and is recorded on the finder's refresh
record; a retry repeats nothing that already answered.

Found films are stored apart from the library, so no query, automation or run can reach them.

## Answering the page

[`AdditionsReader`](ref:label:AdditionsReader) works the list out from the library copy and the stored
films, and asks no service. [`rankAdditions`](ref:label:rankAdditions()) leaves out every film the
library holds, with or without a file. A film's match is the sum of `ln(score)` over its keywords the
library holds on 5 or more films, divided by the square root of all its keywords: themes watched less
than usual count against it, and a long keyword list does not win by length. A film is listed with two
or more raised themes and a match above 0. Equal matches are ordered by TMDB id.

The ranking is worked out once for each load of the library copy and shared by every page of the list.
An empty answer says what it waits for: play history, a title finder, or a first run.

A theme's evidence is its films, most watched first, and who watched each. A viewer is named as on their
latest view in Tautulli, whichever film it was of.

## The page

The [Additions page](ref:path:src/pages/additions/index.page.tsx) loads through the same grid, sight
window and paged result as the [Media page](ref:path:docs/architecture/media-page.md), given its own
[page fetcher](ref:path:src/lib/additionsPageFetcher.ts) and the height of its cards' text. An
[`AdditionCard`](ref:path:src/components/AdditionCard/index.tsx) names a film's two strongest themes and
counts the rest. The [`AdditionPanel`](ref:path:src/components/AdditionPanel/index.tsx) shows every
theme with how many of its films are watched, the evidence of one at a time, and the link to the film
in the service that found it.

The number of viewers is left out wherever some plays have no named viewer, since a bare total may be
one person's plays or several people's.

## TMDB

TMDB requires its credit wherever its data is shown, so the page carries it in every state:
"This product uses the TMDB API but is not endorsed or certified by TMDB."
