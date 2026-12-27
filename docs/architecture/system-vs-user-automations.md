# System vs User Automations

## The distinction

Warden has two flavours of automation, both stored in the `automations` table and scheduled
by the same underlying infrastructure, distinguished by a `kind` column.

| | System | User |
|---|---|---|
| `kind` | `'system'` | `'user'` |
| Created by | Application startup (health check upsert) | User via UI |
| Editable | No — schedule and task are fixed by the application | Yes — fully configurable |
| Deletable via API | No | Yes |
| Visible in UI | System panel (settings/system) | Automations page |
| Schedule source | Hardcoded default, upserted at startup | User-defined, stored in DB |
| Purpose | Infrastructure that makes user automations possible | The reason the application exists |

## Why same table

System and user automations share the same mechanisms: they are scheduled by
`AutomationScheduler`, executed by `AutomationExecutor`, and their runs recorded in
`automation_runs`. A `kind` column is the minimal change to preserve this while enabling
correct visibility and access control.

An automation is on the schedule exactly while it is active, and
[`AutomationService`](ref:path:server/modules/automations/automationService.ts) is the one place
that moves it: saving, enabling, disabling and deleting change the schedule after the stored row
changes, `start()` closes runs a previous stop left underway and then schedules every active
automation, and `stop()` stops every timer. Deleting a provider deletes its automations in the
database, outside the service; the service hears `provider:changed` and takes every scheduled
automation that is no longer stored off the schedule. The procedures and `server/index.ts` only call the
service. A refused change to a system automation (disable or delete) is refused before anything
changes, so its schedule keeps running.

Separate tables would duplicate the run-recording pattern and create parallel service
infrastructure for what is fundamentally the same operation with different ownership.

## System automations

System automations are invariants — they must always exist for Warden to function. The
startup health check ([`server/modules/system/systemHealthCheck.ts`](ref:path:server/modules/system/systemHealthCheck.ts)) upserts them on every boot.
If a container restarts and a system job is missing, it is restored automatically.

Current system automations (added in Phase 2):
- **Catalog refresh** (task id `system:identity-resolution`) — the only reader of the providers'
  library data: stores each Radarr/Sonarr copy, groups copies into titles, links titles to Plex and
  Jellyfin items, and stores each instance's setup lists
- **Enrichment** — stores each fact reporter's declared facts per provider
- **Library additions** (task id `system:additions`, daily at 04:30) — asks each title finder for the
  titles carrying the library's raised themes and stores them apart from the library. Not scheduled
  until the MVP is accepted: its entry is in the scope declaration's `systemJobs`

Together they write the library copy every feature reads. Each records, per provider and kind, when
it last refreshed and whether it failed, and both send `media:changed` when they finish, success or
failure. A system job is
identified by its `taskId`; its `name` is the display name the owner reads, and the startup check
corrects a row whose name differs.

## Enforcement

`kind TEXT NOT NULL DEFAULT 'user'` is carried on both the `automations` and `automation_runs`
tables (`server/database/schema.ts:153,204`).

- `DELETE /api/automations/:id` and `PATCH /api/automations/:id/status` both reject `kind = 'system'`
  (`automationService.ts`'s `assertMutable` check).
- `DELETE /api/automations/:id` answers 409 while the automation's run is underway, asking the executor's
  in-flight guard as a second Run Now does ([`automations.procedures.ts`](ref:path:server/modules/automations/automations.procedures.ts)):
  the run's task would carry on acting for an automation the owner has already removed. `DELETE /api/providers/:id` answers
  409 the same way while any automation acting in the provider is running, since the provider's deletion
  deletes its automations.
- `GET /api/automations` is filterable by `kind` (`automationService.list({ kind })`).

## UI placement

- **Automations page** ([`src/components/AutomationRow/index.tsx`](ref:path:src/components/AutomationRow/index.tsx)) — user automations,
  fully configurable, run history, Run Now + Disable/Enable + Delete (hard delete, behind an inline
  confirm step).
- **System → Tasks** — system automations. They run on their schedule; Run Now is the one operator
  action permitted on a system task (schedule, last run, next run, run history, plus on-demand
  execution). Their schedule is fixed in code today, which departs from north-star belief 6 ("the
  owner can see and set how fresh Warden is"); the fracture ledger's Open entry "Refresh
  schedules — fixed in code" tracks it.
  Makes system health observable and operable without console access.

The verb model today is Run Now / Disable / Enable / Delete, and an automation's status is `active` or `disabled` (`AutomationStatusSchema` in [`contract/schemas.ts`](ref:path:contract/schemas.ts)). A disabled automation is unscheduled but can still be run with Run Now. Delete is permanent — there is no archive
or restore path. A deleted automation's runs, and their run items, are kept: a run's `automationId` empties
rather than the run being deleted, and each run is listed under the automation's name it stored when it
was recorded (north-star belief 7).

## Run Now feedback

`POST /:id/run` returns 202 once the job is *triggered*, not once it finishes — system jobs and
cross-provider tasks can take real time, so the row can't wait on the response to know the outcome.
Feedback is split into two independent pieces, neither of which involves the domain event bus:

- **Trigger confirmation.** [`AutomationRow`](ref:path:src/components/AutomationRow/index.tsx) tracks
  its own `idle | loading | pass | fail` status per row, reusing the same status-icon vocabulary
  [`ConnectionTestIcon`](ref:path:src/components/ConnectionTestIcon/index.tsx) already established for
  provider connection tests. The Run Now icon swaps to a spinner while the POST is in flight, then a
  check for ~2s once it succeeds, before reverting to idle. This confirms the click was
  *received*, not that the underlying job has *finished* — a distinction the row is careful not to
  blur (title text reads "Run triggered", never "Run complete"). Row actions are always visible, and a
  failed trigger stays as an inline alert at the row. Run Now of a user automation whose task is destructive,
  or whose task the provider no longer offers, opens a confirmation at once: it names the task as
  destructive (or says a task no longer offered may be destructive) and lists the reasons the row's
  check already holds that the run will be skipped, with that check's "As of" line. It reads nothing
  again, carries no count, and can be confirmed before the check answers. A non-destructive Run Now
  starts at once, and the run records why it skipped, if it did. Nothing is signed off. Under the
  row, the automation's check (`automations.readiness`) lists what stops it, how many titles it would
  act on now, and a large share flagged for review; the titles themselves open in one step.
- **Last outcome.** The row shows the last run's outcome and reason, and links to
  that automation's Runs address, [`runsUrlFor`](ref:label:runsUrlFor()). An automation's `lastRun` is read from its run record, never stored:
  [`AutomationRunService.lastRunsOf`](ref:path:server/modules/automations/automationRunService.ts)
  answers, in one query for any number of automations, each one's latest run that executed (succeeded
  or failed), timed when that run started, the time the Runs page shows. A skipped run, or one still
  running, is not a last run, so the row reads the newest run from the run history to show a
  skipped-as-invalid attempt. A run cut off by a restart becomes the last run once startup closes it
  as failed. Nothing prunes runs; if pruning arrives, an automation's last run goes with its record.
- **Eventual list revalidation.** [`useAutomations.run()`](ref:path:src/hooks/useAutomations.ts) fires
  four staggered SWR revalidations (1.5s/4s/9s/18s) after a successful trigger, so `lastRun` catches
  up once the async job actually completes without the user reloading. This is a fixed polling
  schedule, not a push — a job that finishes after the last poll window shows a stale `lastRun` until
  the row's next natural revalidation (e.g. a subsequent visit to the page).

What this does *not* provide: a live "still running" state for the job's actual duration, or any
signal that distinguishes "slow" from "hung." Neither trigger confirmation nor polling involves the
domain event bus — a push-based run-status stream remains unbuilt.

## What the row lists under the automation

Under the row's name, the check lists what the automation would act on and, when it leaves titles out
for an unknown fact, the sentence saying how many and which facts are missing. The run's own record
shows the same sentence as it was when the run started.
