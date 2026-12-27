# Scope declaration and the provider-type catalogue

Warden keeps deferred features in the codebase, compiled and tested, but exposes none of them. One
declaration decides what is deferred, and every surface that could expose a deferred thing consults it.
Un-deferring something means removing one entry from that declaration.

## The declaration

[`contract/scope.ts`](ref:path:contract/scope.ts) exports `scope: Scope`. It lives in the contract
because both sides of the API depend on the contract, so either side can consult it. It lists seven
kinds of deferred things:

- **`providerTypes`** — provider types that cannot be configured: `TMDB`, `OMDB`, `TVMAZE`.
  The request manager is offered as `SEERR`, the one request-manager type, which serves an Overseerr
  server as well as a Seerr server.
- **`rules`** — rule keys that are never served: `certification` (a multi-value rule with no option
  reader, so it has no control) and `productionStatus` (reported only by TMDB, whose type is deferred).
- **`tasks`** — provider tasks not offered for enablement or automation, each named by provider type
  and task id, because task ids are unique only within a type. None are deferred today.
- **`procedures`** — contract route paths that answer 404: `/api/app-settings`, `/api/additions`, `/api/additions/theme`. An entry is a path
  rather than a procedure name, so it covers every HTTP method there and one entry defers a whole resource.
- **`pages`** — page URLs that answer 404 and leave the navigation: `/dashboard`, `/additions`.
- **`sections`** — parts of an offered page that do not render, each named by the id its guard asks
  about: `mediaRatingsPanel`.
- **`systemJobs`** — system jobs that are not scheduled, by task id: `system:additions`. Its list,
  page and job are offered together. `ensureSystemJobs` creates only offered jobs and removes the row
  of a deferred one, so it is neither listed nor scheduled.

The questions are asked through one function per kind beside the declaration: `isOfferedProviderType`,
`isOfferedRule`, `isOfferedTask`, `isOfferedProcedure`, `isOfferedPage` and `isOfferedSection`. Each
takes the declaration as its first argument, so it can be handed a different one under test.

## Who consults it

The kernel container registers the declaration as `scope`
([`server/kernel/container.ts`](ref:path:server/kernel/container.ts)). Procedures and services read it
from their cradle, and tests hand them a different one. The imported value appears on the server only as
the default of an injectable `scope` parameter. The client has no cradle, so it imports the declaration:

- **Provider types.** [`providers.procedures.ts`](ref:path:server/modules/providers/providers.procedures.ts)
  serves only offered types from `GET /api/providers/types`. Provider create and the connection test
  (`GET /api/providers/test`) both answer 400 for a deferred type, before anything is stored or any
  connection is attempted. A row of a deferred type stored earlier still lists, but nothing in the API
  creates one.
- **Rules.** [`media.rules.procedures.ts`](ref:path:server/modules/media/media.rules.procedures.ts)
  serves every rule the declaration does not defer, whatever providers are connected, so the rules a
  client reads (and the Media page's parameter names built from them) do not change when a provider is
  added. Each names its `suppliedFor`: the content types for which it has a *live supplier*, one of its
  suppliers (`suppliersOf`, derived from what the rule reads, narrowed to offered types by `offeredSuppliersOf`, which filter readiness's no-provider finding asks too) that is active, as the library cache holds
  them, and of an offered type. A deferred type is never a supplier.
- **Tasks.** `GET /api/providers/tasks` leaves out deferred tasks. That projection is the only source
  the provider card's task toggles and the automation builder read. A deferred task is also refused on
  write: a provider update whose `settings.enabledTasks` names one answers 400, and
  [`AutomationService.create`](ref:path:server/modules/automations/automationService.ts) rejects one
  even if it was enabled before it was deferred; a saved automation whose task is deferred later is
  refused at each run, recorded as an error run with the reason. Both ask task availability
  ([`taskEnablement.ts`](ref:path:server/modules/providers/taskEnablement.ts)) with the cradle's `scope`.
- **Procedures.** The root middleware of the contract implementer
  ([`server/kernel/api.ts`](ref:path:server/kernel/api.ts)) refuses a deferred procedure with a
  `NOT_FOUND` error, so its handler never runs. `createApiRouter` passes it the cradle's `scope` through
  `serveApi`. The check comes before default-deny, so a signed-out caller gets 404 rather than a 401
  that would reveal the route, and `BYPASS_AUTH` reveals nothing either.
- **Pages.** [`guardPage`](ref:path:src/lib/utils/guardPage.ts) is the first thing every signed-in page's
  `getServerSideProps` asks. A deferred page answers 404 before any auth outcome, at request time on the
  server, whether the request is a page load or Next's client-side data fetch. Deferring a page needs no
  change to the page.
- **Navigation.** [`resolveNavItems`](ref:path:src/lib/navigation.tsx) leaves out deferred pages, and it
  is the only way to read the navigation: the sidebar and the mobile navigation bar both use it.
- **Sections.** [The media page](ref:path:src/pages/media/index.page.tsx) renders the ratings panel only
  while `mediaRatingsPanel` is offered. While it is deferred, cards get no click handler, so
  [`MediaCard`](ref:path:src/components/MediaCard/index.tsx) renders them non-interactive.

The `rules` list decides: a listed rule is not served, and removing its entry serves it. [`ruleScope.test.ts`](ref:path:server/__tests__/modules/media/ruleScope.test.ts) keeps
the list complete, equal to exactly the set of rules with no control or no offered supplier
(`suppliersOf`), so it is a checked inventory too: un-deferring TMDB fails that test until
`productionStatus` is removed from the list.

Procedures, pages and sections are plain strings too.
[`scope.test.ts`](ref:path:src/__tests__/contract/scope.test.ts) fails when an entry names no route path
in the contract, no page file, or no guard in the client, so a stale entry fails the test run.

Tests of deferred code that go through the HTTP layer inject a declaration that offers their procedures
([`scope.ts`](ref:path:tests/helpers/scope.ts)). The Media page reads the declaration when its module loads, so the tests that
open the ratings panel mock `@contract/scope` to offer its section.

The probe itself, `probeConnection` ([`connectionProbe.ts`](ref:path:server/modules/providers/connectionProbe.ts)),
tests any type through the connection the factory builds for it. Its TVMAZE case is tested against the probe directly
([`connectionProbe.test.ts`](ref:path:server/__tests__/modules/providers/connectionProbe.test.ts)), so
the deferred code stays covered while no route reaches it.

## The provider-type catalogue

Each connection class declares its type's catalogue entry once, as `catalogueEntry`: its `label`, the
`apiPath` appended to the host the user enters, the `defaultUrl` of a hosted service, and its
capabilities. The entry is
`as const satisfies ProviderTypeEntry`, so each keeps its own shape: `ProviderFactory.tvMazeLookup`
reads TVmaze's `defaultUrl` as a guaranteed string.
[`providerCatalogue.ts`](ref:path:server/modules/providers/providerCatalogue.ts) reads the entries from
the class map ([`providerClasses.ts`](ref:path:server/modules/providers/providerClasses.ts)), whose
order is the display order; the factory indexes the same map by every `MetadataProviderType`, so a type
without a class fails to compile. `GET /api/providers/types` sends each entry's descriptor fields, never
its capabilities. The connection probe reads `apiPath` from the catalogue.

A stored provider URL is the service address built from the parts the owner enters (scheme, machine,
port, URL base) with the type's `apiPath` appended. The server builds it, once, in `addressOf` in
[`providerInput.ts`](ref:path:server/modules/providers/providerInput.ts), and reads a saved URL back
into parts with `partsOf`; the API carries parts both ways, so the forms never join or split an address.

`GET /api/providers/types` projects the catalogue through the contract's `ProviderTypeDescriptorSchema`
([`contract/providers.ts`](ref:path:contract/providers.ts)), filtered to offered types. The client holds
no copy. [`useProviderTypes`](ref:path:src/hooks/useProviderTypes.ts) fetches the projection, and
`descriptorFor` looks a type up in it:

- [`AddProviderForm`](ref:path:src/components/AddProviderForm/index.tsx) offers exactly the served
  types by label, starts on the first, and sends the address as parts; the port starts as the chosen
  type's `defaultPort`, and a type with a `defaultUrl` shows no address fields. It asks for an API key
  where the type's `apiKeyRequired` says so. While the types load, or when none are served, it says so and disables Save.
- [`ProviderCard`](ref:path:src/components/ProviderCard/index.tsx) shows its type's label and
  edits the address as parts, filled from the provider's `address`. It claims nothing about what a type makes
  filterable: the rules served say that. A row of a deferred type gets no descriptor: it shows its raw
  type.
- The Providers page ([`src/pages/settings/index.page.tsx`](ref:path:src/pages/settings/index.page.tsx))
  groups configured providers in the served order. The media page
  ([`src/pages/media/index.page.tsx`](ref:path:src/pages/media/index.page.tsx)) names a source's owner
  by its served label.

## What this does not cover

- **Deferred client code stays compiled.** The pages' JavaScript still exists in the build. What is
  enforced is that no URL renders them and no procedure answers them.
- **Deferred tasks have no stale-entry check.** None are deferred today, and the check would need the
  provider catalogue on the server.
- **An automation saved before its task was deferred still runs.** The executor checks enablement,
  not the declaration.
- **Per-type form fields stay on the client.** The Jellyfin user-id field, and the type icons, are
  still keyed by type name in the components.
