# Filter readiness

One mechanism answers "can this filter list be trusted to select the titles it describes?" for every
screen and for the automation executor. It raises every finding, words it once, and states what each
consumer does with it. Consumers keep no rules of their own.

## Why it exists

Every screen that shows a filter list, and the executor before it runs one, needs the same answer.
Saved-query health, the Media page's "no data" warning, the executor's pre-run check and the query
list's reasons all read it from here, so a query cannot show healthy on one screen while another warns
about it, and an automation is never skipped for a reason no screen shows. Two safety rules hold
here:

- A Plex, Jellyfin or Tautulli automation is not refused because a filter names a source instance: the
  engine matches such a filter on the pooled catalog by each title's own source instance.
- A query an automation uses cannot be deleted, so an exclude can never drop out from under a
  destructive task and widen what it acts on. The database refuses that delete: the
  `automation_queries.queryId` foreign key restricts it
  ([`server/database/schema.ts`](ref:path:server/database/schema.ts)), and the query row shows why.

## Inputs read once, judged in memory

[`FilterReadiness.readInputs()`](ref:path:server/modules/media/filterReadiness.ts) reads, once per
request:

- every provider instance, active or not, through a narrow slice of `ProviderSettingsService`, only
  to name the type of an instance a filter value refers to, which an inactive one has and the loaded
  copy does not carry;
- the library copy's active providers and refresh records
  ([`LibraryCache`](ref:path:server/modules/media/libraryCache.ts)), as every feature reads them.
  Whether a provider is active is always the copy's answer.
  Readiness does not judge refresh records itself: whether a fact's reporters can be relied on is
  `reporterReliability`'s answer over the copy, the one a destructive run's gate reads too.

`findingsFor(inputs, filterList)` is pure. The query list judges every saved query against one read of
the inputs. The Media page judges its URL filters, which have no query id. The executor judges each
query an automation targets, inside the provider turn, so a long wait cannot leave it judging stale
inputs. A filter list is judged the same whichever automation uses it: under north-star belief 3 a
value naming any active source instance is a valid condition for every actuator, since it selects
titles that each actuator then acts on in its own service.

## The findings

Each finding is plain data: a stable id built from its kind, query, rule and provider instances, the
kind, the query and rule when it has them, the provider ids, a message and what clears it. The wording
is one pure function shared by server and client,
[`describeFinding`](ref:path:contract/readiness.ts). Provider types are named by the server's catalogue
labels, and an instance by its own type, so a deleted instance reads "Provider instance N".

| Kind | Raised when |
|---|---|
| `no-library` | No active source owns the content type, with or without filters. It replaces `no-provider` for a rule that source would supply, so the cause is said once. |
| `no-provider` | No active, offered supplier of what the rule reads ([`offeredSuppliersOf`](ref:path:server/modules/media/ruleRegistry.ts), the same answer the rules procedure's `suppliedFor` gives): the content type's source for a catalog fact, the fact's reporters for a reported fact. A catalog-fact rule depends on the source alone, so it never raises this: `no-library` says the source is missing. A rule only a deferred provider type reports always raises it, and saving such a query is refused. |
| `unknown-rule` | A stored filter names a rule that is no longer registered. The engine's own throw stays as a backstop. |
| `inactive-instance` | A filter value names an instance that is not an active source of the content type: inactive, deleted, or active but of the wrong type (a Sonarr tag on a movie query). This applies to every actuator. |
| `data-incomplete` | A reported-fact filter none of whose active reporters can be relied on: each one's latest `facts` refresh failed or never ran, or, for a reporter matched through a media server's links, that server's `links` refresh did. Read from `reporterReliability`, the one answer a destructive run's gate also reads, so the two cannot disagree; one failed reporter beside a good one raises nothing. Names the reporters. Informational (below). |

Findings are deduplicated by id, so two filters naming the same missing instance say it once.

There is no finding for a fact that no title holds. Warden believes a supplier's successful refresh,
so an empty answer is the truth (north-star belief 6), and nothing is raised for it.

## One answer per consumer

Two pure functions turn findings into what each consumer does. Informational findings
(`INFORMATIONAL_KINDS` in [`contract/readiness.ts`](ref:path:contract/readiness.ts), today only
`data-incomplete`) say how complete the data is, not that a filter cannot work: both functions ignore
them, so they never stop a schedule or Run Now and leave the query list and the Media page clear.
Screens show them only through the copy's "As of" line, which names the provider. Nothing is signed
off or stored: every other finding needs a fix, and it stops a run until it is fixed.

- [`filterAnswer`](ref:path:server/modules/media/filterReadiness.ts) `(findings)`: the query list shows `clear` or `broken`,
  and the Media page `clear` or `warns`.
- [`needsFix`](ref:path:server/modules/media/filterReadiness.ts) `(findings)`: the findings that stop an automation, on either
  trigger. The automation's check (`automations.readiness`) answers them beside the automation's own
  problems, as one answer: a run will not act while either is non-empty.

| Consumer | What it does |
|---|---|
| Query list ([`QueryRow`](ref:path:src/components/QueryRow/index.tsx)) | A **Broken** badge, then each finding's message and what clears it. |
| Media page ([`ReadinessNotice`](ref:path:src/components/ReadinessNotice/index.tsx)) | A warning-styled notice beside the results, leaving out informational findings. The copy's "As of" line, above it, names providers that failed or never refreshed. |
| Scheduled run ([`AutomationExecutor`](ref:path:server/modules/automations/automationExecutor.ts)) | Acts only when no finding needs a fix and the automation has no problem of its own. A skipped schedule keeps ticking to re-check, and records its skip once while the reason is unchanged. |
| Run Now | Decides the same way, on the copy as it stands when it runs, and always records its outcome, a skip included. It never reads the check again before starting. |
| Automation row ([`AutomationRow`](ref:path:src/components/AutomationRow/index.tsx)) | Under the row, [`ReadinessBlocks`](ref:path:src/components/AutomationRow/ReadinessBlocks.tsx) lists the automation's problems and its needs-fix findings, each finding with what clears it. The check answers the findings even when counting the targets fails, so a failed count cannot hide them. Run Now of a destructive task opens [`RunConfirmation`](ref:path:src/components/AutomationRow/RunConfirmation.tsx) at once: it lists the reasons the row's check already holds that the run will be skipped, with that check's "As of" line, and can be confirmed before the check answers. A non-destructive Run Now starts at once. |

The executor adds one problem of its own: the automation's provider is not active.

## Nothing is signed off

Findings are derived on every check and every run; none is stored. Warden does not hold back a run
for the owner to approve a finding (north-star belief 6: no manual steps to work around staleness,
and belief 7: reviewing is never required). A finding either needs a fix, and stops the run until it
is fixed, or is informational, and stops nothing.

## Accepted limits

The answer is one place, not a complete one. These are known and not checked:

- **An unreachable source shows through its refresh record**, not as a finding: the "As of" line names
  it, and a destructive run depending on it skips.
- **Some reasons a run stops belong to the automation, not its filters**: the automation's own provider
  being inactive, a provider a destructive run depends on that failed or was never
  read, or a fact it filters on that no refreshed provider supplies, and a task that may not run there
  (not offered, not declared by the instance or not enabled on it). They are not findings. The first
  three are also listed among
  the readiness check's problems, so Run Now says the run will be skipped; a task that may not run
  shows as a failed count and as the run's outcome.
- **Findings are refetched with the screen**, not pushed when a refresh completes.

## What the automation row shows

The automation's check counts the titles a run would act on, and beside the count it says how many titles
it leaves out for an unknown fact and which facts they lack, in the sentence `describeLeftOut` words
([`readiness.ts`](ref:path:contract/readiness.ts)). An empty answer from a service is a known fact; a
service that has not answered about a title leaves its facts unknown for that title. When every title
is left out the row says so and opens no list.
