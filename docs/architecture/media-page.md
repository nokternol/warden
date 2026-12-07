# The Media page

The Media page shows the library through the owner's choice of tab, filters and sort. The address bar
holds that choice; the server holds what can be chosen. The page holds neither.

## The address bar holds the choice

The Media URL is the only holder of the tab, and of each content type's filters and sort.
[`readMediaUrl`](ref:path:src/lib/mediaUrl.ts) reads it and
[`mediaUrlFor`](ref:path:src/lib/mediaUrl.ts) writes it; nothing else reads or writes its parameters.
A link, Back, a bookmark and the page's own controls all reach the page the same way, so a link
followed while the page is open shows what it names.

The Media view, [`useMediaView`](ref:path:src/hooks/useMediaView.ts), reads the URL and the served
rules on every render and keeps no copy of either. It gives each content type's filters
(`filtersOf`) and sort (`sortOf`) as the contract's `Filter` and sort values, and each control change
(`changeFilter`, `changeSort`, `clearFilters`) is one write of the whole URL. A filter whose rule
covers both content types changes on both. A router can report a write late, so each write is built
on the newest URL the view has asked for: it keeps the one write it has asked for and not yet seen
land, and drops it once the router reports it. That is a queue of one write, not a copy of the choice;
a change made before an earlier write lands keeps that write. Until the served rules have loaded the view is not
`ready`: the URL's filters cannot be read yet, so the page browses nothing and shows its results as
loading.

The view also gives the tab (`tab`, `showTab`), so a tab named in a link shows, also when the URL
changes while the page is open.

## Typed inputs hold a draft

What the owner types into the title box is a draft, held by the filter bar
([`MediaFilterBar`](ref:path:src/components/MediaFilterBar/index.tsx)), one per rule key and shared by
the desktop and mobile inputs. It is written to the URL once typing pauses, so the URL, the results and
Save never see a half-typed title, and are always the same list. The draft is forgotten once the view
shows what it wrote. Short-lived UI state (a menu open, the selected card, card density) stays in the
component that shows it.

## The server holds what can be chosen

The rules procedure serves every offered rule whatever is connected, each naming the content types it
is supplied for (`suppliedFor`). The filter bar
([`MediaFilterBar`](ref:path:src/components/MediaFilterBar/index.tsx)) shows a control only for a
rule supplied for the tab on screen. Which services supply a rule stays on the server.

## The contract owns the sort vocabulary

What titles can be ordered by, with each label the owner reads, the directions, `Sort` and the default
are declared once, in [`contract/media.ts`](ref:path:contract/media.ts). The URL reader keeps only a
sort the contract knows, so an unknown one shows titles in the default order; the toolbar draws its
choices from it; the server's [`sortMedia`](ref:path:server/modules/media/media.sort.ts) orders by it.

## Page structure

The page file composes and holds no primitives:

- the tabs and the [`MediaFilterBar`](ref:path:src/components/MediaFilterBar/index.tsx);
- [`ResultsToolbar`](ref:path:src/components/ResultsToolbar/index.tsx): the sort picker, direction
  toggle, result count and card size;
- one [`BrowseResults`](ref:path:src/components/BrowseResults/index.tsx) per content type: that content
  type's As-of line, readiness notice, grid, paging (through
  [`useSentinel`](ref:path:src/hooks/useSentinel.ts)), load error and empty states. It owns no data;
  the page gives it the results and how to draw a card;
- Save, which saves the filters of the tab on screen, the same list the results were browsed with.

Each component has a Ladle story.

## Parameter names

A filter's parameter is its rule's key. It is prefixed with the content type (`movieTagIds`) only when
rules of both content types use the key. A range rule writes `Min` and `Max`; an instance-scoped rule
names its instance in a `ProviderId` sibling. Because the offered rules do not depend on what is
connected, the names are stable. A test pins every offered rule's parameter name
([`mediaUrlParameters.ts`](ref:path:tests/fixtures/mediaUrlParameters.ts)), so a rule added later
cannot rename an existing parameter without failing the build.

Reading drops, where the parameter enters, one that names no offered rule for its content type and a
value its rule cannot take: each value is parsed with a schema for its rule's data type (a number or
range bound is non-empty numeric text, a yes/no is `true` or `false`, ids hold at least one positive
whole number, an instance is a positive whole number). A saved query opens in Media only when every filter has an offered rule
for its content type ([`canOpenInMedia`](ref:path:src/lib/mediaUrl.ts)), the same test reading uses.
