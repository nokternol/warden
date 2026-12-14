# The Media page

The Media page shows the library through the owner's choice of tab, filters and sort. The address bar
holds that choice; the server holds what can be chosen. The page holds neither.

## The address bar holds the choice

The Media URL is the only holder of the tab, and of each content type's filters and sort.
[`readMediaUrl`](ref:path:src/lib/mediaUrl.ts) reads it and
[`mediaUrlFor`](ref:path:src/lib/mediaUrl.ts) and [`mediaUrlOver`](ref:label:mediaUrlOver()) write it; nothing else reads or writes its
parameters.
A link, Back, a bookmark and the page's own controls all reach the page the same way, so a link
followed while the page is open shows what it names.

The Media view, [`useMediaView`](ref:path:src/hooks/useMediaView.ts), reads the URL and the served
rules on every render and keeps no copy of either. It gives each content type's filters
(`filtersOf`) and sort (`sortOf`) as the contract's `Filter` and sort values. Each control change
(`changeFilter`, `typeFilter`, `changeSort`, `clearFilters`) is a change to the address bar. A filter
change is written into the address as text ([`withFilterParams`](ref:label:withFilterParams())), and
the filter is what reading the address back makes of it: the view never builds a filter itself. A filter
whose rule covers both content types changes on both. Until the served rules have loaded the view is
not `ready`: the URL's filters cannot be read yet, so the page browses nothing and shows its results as
loading.

The view also gives the tab (`tab`, `showTab`), so a tab named in a link shows, also when the URL
changes while the page is open.

## The address bar orders every change

The page talks to the URL through the address bar, [`AddressBar`](ref:label:AddressBar), a plain
object bound to the router by [`useAddressBar`](ref:path:src/hooks/useAddressBar.ts). It is a
pending-promise cache. The router's address is the only truth; the address bar holds only what the
owner asked for and the router has not yet confirmed:

- one address on its way to the router, whose promise answers whether it landed;
- the next address, built from every change asked for while that one is on its way, sent when it
  answers;
- what the owner is typing, one change per key, asked for once typing pauses.

Each change is applied to the newest address asked for, so a change made before an earlier one lands
keeps it, and sends never overlap. A change that touches a key still being typed drops it, so Clear
all removes a title still waiting for the pause. A send the router answers was overtaken by another
navigation (Back, a link), or failed, takes the next address and the typing with it; so does a new
address arriving while nothing is on its way. The next change is then built on the address that
navigation showed. Typing under the same key builds on what was typed before, so typing To keeps a
From still waiting; the Media view keys typing by rule and content type, since rules of each content
type reuse keys. A navigation to another page ends the typing, so a pause ending while the next page
loads does not send the owner back.

Results, Save and the filter count read the address as shown
([`filtersOf`](ref:path:src/hooks/useMediaView.ts)); typed inputs show the newest address asked for
(`askedFiltersOf` on the same view), so the URL, the results and Save never see a half-typed title, and
what is typed stays in its box while the URL catches up. While a change is typed, waiting or on its way the
results say "Updating results…", dim, and hold back their empty states, so results for the previous
search never read as the answer to the new one. Short-lived UI state (a menu open, the
selected card, card density) stays in the component that shows it.

## The server holds what can be chosen

The rules procedure serves every offered rule whatever is connected, each naming the content types it
is supplied for (`suppliedFor`). The filter bar
([`MediaFilterBar`](ref:path:src/components/MediaFilterBar/index.tsx)) shows a control only for a
rule supplied for the tab on screen. Which services supply a rule stays on the server.

Each rule carries what its control needs, so the bar renders any rule from its descriptor alone and
names no rule by key. A pickable rule carries its `options`, read from the library copy when the rules
are asked for ([`describeRule`](ref:label:describeRule())); each id option names the instance that minted
it. A rule whose library holds no values is still offered, and its control says there are none as of
the last refresh. A range rule that reads one number per title carries its `heldRange`, that number's
span over the library, which every range control shows as its placeholders (Min and Max when there is
none) and which never limits what can be entered. Rules with no section render first, with the same
data-type control as every other rule; a free-text one looks like a search box. Each layout has one
range control: [`NumberRangeFilter`](ref:path:src/components/filters/NumberRangeFilter/index.tsx) on
desktop and [`MobileRangeInputs`](ref:path:src/components/filters/MobileRangeInputs/index.tsx) in the
mobile sheet. Every chip comes from one path, and removing one, like clearing its control, returns a
picked rule to the filter picker; typing never does. A control lists its options and then every chosen
value they no longer list, marked unlisted, so a chosen value never vanishes while its filter still
applies; its chip names it the same way. Matching chosen values to options lives once, in
[`choiceList.ts`](ref:path:src/lib/choiceList.ts). An id control groups its options by the instance
each names, only when they name more than one.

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
  type's As-of line, readiness notice, load error, grid and empty states. It owns no data; the page
  gives it the results and how to draw a card;
- Save, which saves the filters of the tab on screen, the same list the results were browsed with.

Each component has a Ladle story.

## How results load

Each content type's results are one sighted list
([`useSightedList`](ref:path:src/hooks/useSightedList.ts)): a
[`SightWindow`](ref:path:src/lib/sightWindow.ts) and a
[`PagedResult`](ref:path:src/lib/pagedResult.ts), made together for one request and closed
together when the filters or sort change or the page goes.

- The [`VirtualMediaGrid`](ref:path:src/components/VirtualMediaGrid/index.tsx) is the whole result's
  length from the first answer. Every row has one fixed height
  ([`cardRow.ts`](ref:path:src/components/MediaCard/cardRow.ts)), and each position not loaded yet
  draws a placeholder marked as loading. A page arriving changes neither the height nor the scroll.
- The grid reports the rows on screen, plus one either side, to the sight window, measured from where
  it starts in the scrolled content: [`AppLayout`](ref:path:src/components/AppLayout/index.tsx)
  gives it the scroll area (the scrolling element and the content inside it), and the grid places
  itself again whenever that content changes height. A position is
  wanted once it has stayed on screen for the dwell time (75ms), so titles scrolled past faster ask
  for nothing.
- The paged result asks for the pages holding wanted positions, by number, cancels requests the owner
  moved past, and lets go of pages more than two pages from the screen. A failed page shows "Couldn't
  load" in its positions and the load error with Retry above the grid; the count stays.
- An answer from a newer library version replaces the held pages and keeps the position; answers
  from an older one are ignored. An answer whose total differs from the one held counts as newer
  too: titles matched by days since a date change while the library copy stays the same.
- A hidden tab's grid draws nothing and reports nothing, so its list loads only its first page. The
  grid is the only owner of the shared scroll: switching to a tab, or a new request while the list's
  first row is above the owner's view (under the pinned top bar), opens at the page top.

Convention: only the sight window decides what the owner is about to see; no grid, list or image
watches its own visibility. Posters still do (`MediaPoster`'s own watcher and dwell timer): a
departure until the poster change lands, recorded in the fracture ledger.

## Parameter names

A filter's parameter is its rule's key. It is prefixed with the content type (`movieTagIds`) only when
rules of both content types use the key. A range rule writes `Min` and `Max`; a tags or profiles rule
writes its minted ids as `<providerId>:<id>` pairs in its one parameter (`movieTagIds=2:5,1:3`). Because the offered rules do not depend on what is
connected, the names are stable. A test pins every offered rule's parameter name
([`mediaUrlParameters.ts`](ref:path:tests/fixtures/mediaUrlParameters.ts)), so a rule added later
cannot rename an existing parameter without failing the build.

Reading drops, where the parameter enters, one that names no offered rule for its content type and a
value its rule cannot take. The app both writes and reads the address, so each data type has one
two-way codec (`URL_TEXT` in [`mediaUrl.ts`](ref:path:src/lib/mediaUrl.ts)), keyed so a data type
without one fails to compile: a number or range bound is non-empty numeric text, a yes/no is `true` or
`false`, and minted ids are comma-separated `<providerId>:<id>` pairs of positive whole numbers (at
least one, none repeated). Reading decodes each parameter with its rule's codec, then parses the filter through the
contract's `FilterSchema`, the same check browsing and saving use, which fills in its data type.
Writing encodes with the same codecs. Writing drops the same parameters,
so the address always holds what the page shows. Until the rules have loaded nothing can be read, so
the view's changes write through [`mediaUrlOver`](ref:label:mediaUrlOver()), which keeps every
parameter but the tab and sorts as written: a tab or sort change made then keeps the filters. A saved query opens in Media only when every filter has an offered rule
for its content type ([`canOpenInMedia`](ref:path:src/lib/mediaUrl.ts)), the same test reading uses.
