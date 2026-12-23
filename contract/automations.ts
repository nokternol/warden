import { z } from 'zod';
import { base } from './base';
import { ReadinessFindingSchema } from './readiness';
import {
  AutomationKindSchema,
  AutomationRunSchema,
  AutomationSchema,
  AutomationStatusSchema,
  ContentTypeSchema,
  emptyToUndefined,
  IdSchema,
  LeftOutSchema,
  QueryIntSchema,
  QueryRoleSchema,
  RefreshRecordSchema,
  RunItemSchema,
} from './schemas';

/** One query an automation draws from, included in or excluded from its media set. */
const AutomationQueryInputSchema = z.object({
  queryId: z.number().int().positive(),
  role: QueryRoleSchema,
  sortOrder: z.number().int().optional(),
});

export type AutomationQueryInput = z.input<typeof AutomationQueryInputSchema>;

/**
 * A new automation's draft. `queryId` is the single-query shorthand: it becomes
 * one included query when `queries` is absent. A draft without an included query
 * is refused: nothing would pick the titles a run acts on.
 */
const CreateAutomationInputSchema = z
  .object({
    name: z.string().min(1).max(200),
    providerId: z.number().int().positive(),
    taskId: z.string().min(1),
    taskParameter: z.string().min(1).optional(),
    schedule: z.string().min(1),
    queries: z.array(AutomationQueryInputSchema).min(1).optional(),
    queryId: z.number().int().positive().optional(),
  })
  .transform((val) => ({
    name: val.name,
    providerId: val.providerId,
    taskId: val.taskId,
    taskParameter: val.taskParameter,
    schedule: val.schedule,
    queries:
      val.queries ??
      (val.queryId ? [{ queryId: val.queryId, role: 'include' as const, sortOrder: 0 }] : []),
  }))
  .refine((draft) => draft.queries.some((q) => q.role === 'include'), {
    message: 'An automation needs an included query to pick the titles it acts on.',
    path: ['queries'],
  });

export type CreateAutomationInput = z.input<typeof CreateAutomationInputSchema>;

/**
 * Why a run of the automation will not act, ahead of it, and what it would act on. A run on
 * either trigger is skipped while `needsFix` or `problems` holds anything. A `largeShare` flag
 * never stops a run: it is for the owner to review.
 */
export const AutomationReadinessSchema = z.object({
  /** Filter findings that stop the automation until fixed, each saying what clears it. */
  needsFix: z.array(ReadinessFindingSchema),
  /** Reasons that belong to the automation rather than its filters, such as its provider. */
  problems: z.array(z.string()),
  /** How many items a run would hand the task now; null when the count failed. */
  count: z.number().int().nonnegative().nullable(),
  /** Why the count failed, when it did; the automation's row shows it in place of the count. */
  countError: z.string().optional(),
  /** The titles the run would leave out for an unknown fact; absent when it leaves none out. */
  leftOut: LeftOutSchema.optional(),
  /** Set when a destructive run would act on a large share of the `of` titles its provider can act on. */
  largeShare: z.object({ of: z.number().int().positive() }).optional(),
  contentType: ContentTypeSchema,
  /** The refresh records of the copy the count comes from. */
  records: z.array(RefreshRecordSchema),
});

export type AutomationReadiness = z.infer<typeof AutomationReadinessSchema>;

/** One title an automation's run would target now, named as its run item will record it. */
export const AutomationMatchSchema = z.object({
  mediaItemId: z.number(),
  title: z.string().nullable(),
  year: z.number().nullable(),
});

/**
 * What an automation would act on now: a page of its matches, how many there are in all, and how
 * current the copy they come from is.
 */
export const AutomationMatchesSchema = z.object({
  data: z.array(AutomationMatchSchema),
  total: z.number(),
  /** The refresh records of the copy the matches come from. */
  records: z.array(RefreshRecordSchema),
});

export type AutomationMatch = z.infer<typeof AutomationMatchSchema>;
export type AutomationMatches = z.infer<typeof AutomationMatchesSchema>;

/** The largest page a listing answers. */
const MAX_PAGE_SIZE = 100;

/** A window onto a listing: `limit` is capped at `MAX_PAGE_SIZE`; unset fields take the first page. */
const pageInput = {
  limit: emptyToUndefined(QueryIntSchema.transform((v) => Math.min(v, MAX_PAGE_SIZE))),
  offset: emptyToUndefined(QueryIntSchema),
};

export const automations = {
  list: base
    .route({ method: 'GET', path: '/api/automations' })
    .input(z.object({ kind: emptyToUndefined(AutomationKindSchema) }))
    .output(z.array(AutomationSchema)),

  create: base
    .route({ method: 'POST', path: '/api/automations' })
    .input(CreateAutomationInputSchema)
    .output(AutomationSchema),

  updateStatus: base
    .route({ method: 'PATCH', path: '/api/automations/{id}/status' })
    .input(z.object({ id: IdSchema, status: AutomationStatusSchema }))
    .output(AutomationSchema),

  delete: base
    .route({ method: 'DELETE', path: '/api/automations/{id}' })
    .input(z.object({ id: IdSchema }))
    .output(z.null()),

  /** Starts a Run Now in the background; answers 202 once the automation is known to exist. */
  run: base
    .route({ method: 'POST', path: '/api/automations/{id}/run', successStatus: 202 })
    .input(z.object({ id: IdSchema }))
    .output(z.null()),

  /** The automation's check: why a run will not act, if it won't, and how many items it would act on. */
  readiness: base
    .route({ method: 'GET', path: '/api/automations/{id}/readiness' })
    .input(z.object({ id: IdSchema }))
    .output(AutomationReadinessSchema),

  /** What the automation would act on now, by title; `limit` is capped at 100. */
  matches: base
    .route({ method: 'GET', path: '/api/automations/{id}/matches' })
    .input(
      z.object({
        id: IdSchema,
        ...pageInput,
      })
    )
    .output(AutomationMatchesSchema),

  /** Run history, newest first; `limit` is capped at 100. */
  runs: base
    .route({ method: 'GET', path: '/api/automations/runs' })
    .input(
      z.object({
        automationId: emptyToUndefined(QueryIntSchema),
        ...pageInput,
      })
    )
    .output(z.object({ data: z.array(AutomationRunSchema), total: z.number() })),

  /** The items one run targeted, by title; `limit` is capped at 100. */
  runItems: base
    .route({ method: 'GET', path: '/api/automations/runs/{runId}/items' })
    .input(
      z.object({
        runId: IdSchema,
        ...pageInput,
      })
    )
    .output(z.object({ data: z.array(RunItemSchema), total: z.number() })),
};
