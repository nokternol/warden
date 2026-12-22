# The address bar: how a page changes its own URL

A page that keeps the owner's choice in its URL holds no copy of that choice. The router's address is
the only truth. The page reads it, and asks for every change through the address bar,
[`AddressBar`](ref:label:AddressBar): a plain object bound to the router by
[`useAddressBar`](ref:path:src/hooks/useAddressBar.ts), one for the page's life. It knows nothing of
what the parameters mean.

## One URL module per page

Each page that keeps state in its address has one URL module, its only reader and writer, and
nothing else names its parameters or turns them to or from text:

- the Media page: the Media URL, [`mediaUrl.ts`](ref:path:src/lib/mediaUrl.ts);
- the Runs page: the Runs URL, [`runsUrl.ts`](ref:path:src/lib/runsUrl.ts).

The page binds its URL module to the address bar: it reads the module's value from the address
shown or asked for, and each change it asks for is a rewrite that writes the module's value over the
newest address asked for. Text the module cannot read is dropped where it enters.

## A page writes its own address only through the address bar

The address bar's send is the only write of a page's own address in `src/`: a shallow
`router.replace`, so a change never adds a history entry and Back leaves the page. Moving to another
page (`router.push`, a link) is navigation, not such a write. A link, Back, a bookmark and the page's
own controls all reach the page the same way, so a link followed while the page is open shows what it
names.

## How it orders changes

The address bar is a pending-promise cache. It holds only what the owner asked for and the router has
not yet confirmed:

- one address on its way to the router, whose promise answers whether it landed;
- the next address, built from every change asked for while that one is on its way, sent when it
  answers;
- what the owner is typing, one change per key, asked for once typing pauses.

Each change is applied to the newest address asked for, so a change made before an earlier one lands
keeps it, and sends never overlap. A change that touches a key still being typed drops that typing.
Typing under the same key builds on what was typed before.

A navigation that is not one of its sends (Back, a link) overtakes what is unconfirmed: a send the
router answers as not landed, or that failed, takes the next address and the typing with it, and so
does a new address arriving while nothing is on its way. The next change is then built on the address
that navigation showed. A navigation to another page ends the typing, so a pause ending while the next
page loads does not send the owner back.

## Shown and asked

The page reads two addresses ([`AddressBarView`](ref:label:AddressBarView)):

- **shown:** the address the router shows. What the page loads and acts on reads it.
- **asked:** the newest address asked for, what is typed over the newest address sent. A
  control that reads it shows a choice at once, while it is on its way.

`changing` says a change is typed, waiting or on its way, so what is shown is not yet current.

Its two users:

- **The Media view** ([`useMediaView`](ref:path:src/hooks/useMediaView.ts)): results, Save and the
  filter count read the filters as shown ([`filtersOf`](ref:label:filtersOf())), and the tab and sort
  are read as shown too; the filter controls read the filters as asked (`askedFiltersOf`), and the results say "Updating results…" while `changing`. How the
  Media page uses it is in [`media-page.md`](ref:path:docs/architecture/media-page.md).
- **The Runs page** ([`index.page.tsx`](ref:path:src/pages/runs/index.page.tsx)): the runs list and
  the empty-state wording read the chosen automation as shown; the Automation box reads it as asked
  ([`readRunsUrl`](ref:label:readRunsUrl())). Each choice asks for
  [`runsUrlOver`](ref:label:runsUrlOver()) over the newest address, keeping every other parameter.
