import type { ProviderType } from './schemas';

/** A task of one provider type; task ids are unique only within a type. */
export interface DeferredTask {
  providerType: ProviderType;
  taskId: string;
}

/**
 * The scope declaration: what Warden does not expose. Deferred features stay
 * in the codebase, compiled and tested; every path to them is blocked by
 * consulting this one declaration, so un-deferring a feature is removing its
 * entry here.
 */
export interface Scope {
  deferred: {
    /** Provider types that cannot be configured and are left out of the type catalogue. */
    providerTypes: readonly ProviderType[];
    /**
     * Rule keys that are not served. A test keeps this list equal to the rules with no
     * control or no supplier of an offered type, so it is the complete inventory of
     * deferred rules: un-deferring a provider type shows which of these it brings back,
     * and removing an entry serves that rule once it has a live supplier.
     */
    rules: readonly string[];
    /** Provider tasks that are not offered for enablement or automation. */
    tasks: readonly DeferredTask[];
    /**
     * Contract route paths whose procedures answer 404. An entry covers every HTTP method at
     * that path, so one entry defers a whole resource.
     */
    procedures: readonly string[];
    /** Page URLs that answer 404 and are left out of the navigation. */
    pages: readonly string[];
    /** Sections inside an offered page that do not render, each named by its guard's id. */
    sections: readonly string[];
    /** System jobs that are not scheduled, by task id. */
    systemJobs: readonly string[];
  };
}

export const scope: Scope = {
  deferred: {
    providerTypes: [
      // Not in the stack the offered types are verified against.
      'TMDB',
      // No consumer until per-source ratings have an identity-keyed store;
      // see docs/intent/media-ratings-provider.md.
      'OMDB',
      // The owner does not configure it: it is keyless, and used only as the catalog refresh's
      // title lookup.
      'TVMAZE',
    ],
    rules: [
      // A multi-value rule with no option reader to choose values from, so it has no control.
      'certification',
      // Reported only by the metadata provider, TMDB, whose type is deferred.
      'productionStatus',
    ],
    tasks: [],
    procedures: [
      // No UI and no consumer yet: the input to the post-MVP precedence work.
      '/api/app-settings',
      // Shown once the MVP is accepted: its list, page and job are offered together.
      '/api/additions',
      '/api/additions/theme',
    ],
    pages: [
      // Automations plus first-run guidance is the landing page.
      '/dashboard',
      // Shown once the MVP is accepted: its list, page and job are offered together.
      '/additions',
    ],
    sections: [
      // No MVP job reads per-title ratings; the browse-library view and a
      // normalized rating are post-MVP.
      'mediaRatingsPanel',
    ],
    systemJobs: [
      // Shown once the MVP is accepted: its list, page and job are offered together.
      'system:additions',
    ],
  },
};

/** Whether `type` can be configured: `declared` does not defer it. */
export function isOfferedProviderType(declared: Scope, type: ProviderType): boolean {
  return !declared.deferred.providerTypes.includes(type);
}

/** Whether the rule with `ruleKey` may be served: `declared` does not defer it. */
export function isOfferedRule(declared: Scope, ruleKey: string): boolean {
  return !declared.deferred.rules.includes(ruleKey);
}

/** Whether a provider type's task is offered for enablement and automation. */
export function isOfferedTask(
  declared: Scope,
  providerType: ProviderType,
  taskId: string
): boolean {
  return !declared.deferred.tasks.some(
    (task) => task.providerType === providerType && task.taskId === taskId
  );
}

/** Whether the system job with `taskId` is scheduled: `declared` does not defer it. */
export function isOfferedSystemJob(declared: Scope, taskId: string): boolean {
  return !declared.deferred.systemJobs.includes(taskId);
}

/** Whether the procedure at contract route `path` answers: `declared` does not defer it. */
export function isOfferedProcedure(declared: Scope, path: string | undefined): boolean {
  return !declared.deferred.procedures.some((deferred) => deferred === path);
}

/** Whether the page at `url` answers: `declared` does not defer it. */
export function isOfferedPage(declared: Scope, url: string): boolean {
  return !declared.deferred.pages.includes(url);
}

/** Whether the section with `id` renders: `declared` does not defer it. */
export function isOfferedSection(declared: Scope, id: string): boolean {
  return !declared.deferred.sections.includes(id);
}
