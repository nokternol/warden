import { PrimaryMediaServerSchema } from '@contract/appSettings';
import {
  AutomationKindSchema,
  AutomationRunStatusSchema,
  AutomationStatusSchema,
  ContentTypeSchema,
  ItemOutcomeSchema,
  ProviderTypeSchema,
  QueryRoleSchema,
  RefreshKindSchema,
} from '@contract/schemas';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import * as tables from './schema';
import { UserType } from './schema';

/**
 * One select schema per table: the shape of a row read back. Custom datetime columns are
 * refined to dates, and each closed-set column takes its set from the one schema that defines it.
 * The app does not parse rows with these; test-data factories build rows from them.
 */
export const usersRowSchema = createSelectSchema(tables.users, {
  userType: z.enum(UserType),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const sessionsRowSchema = createSelectSchema(tables.sessions);

export const metadataProvidersRowSchema = createSelectSchema(tables.metadataProviders, {
  type: ProviderTypeSchema,
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const appSettingsRowSchema = createSelectSchema(tables.appSettings, {
  primaryMediaServer: PrimaryMediaServerSchema,
});

export const mediaQueriesRowSchema = createSelectSchema(tables.mediaQueries, {
  contentType: ContentTypeSchema,
  createdAt: z.date(),
});

export const mediaQueryFilterValuesRowSchema = createSelectSchema(tables.mediaQueryFilterValues);

export const automationsRowSchema = createSelectSchema(tables.automations, {
  status: AutomationStatusSchema,
  kind: AutomationKindSchema,
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const automationQueriesRowSchema = createSelectSchema(tables.automationQueries, {
  role: QueryRoleSchema,
});

export const automationRunsRowSchema = createSelectSchema(tables.automationRuns, {
  status: AutomationRunStatusSchema,
  kind: AutomationKindSchema,
  ranAt: z.date(),
  createdAt: z.date(),
});

export const mediaIdentityRowSchema = createSelectSchema(tables.mediaIdentity, {
  contentType: ContentTypeSchema,
});

export const mediaItemsRowSchema = createSelectSchema(tables.mediaItems);

export const automationRunItemsRowSchema = createSelectSchema(tables.automationRunItems, {
  outcome: ItemOutcomeSchema,
});

export const enrichmentFieldRowSchema = createSelectSchema(tables.enrichmentField);

export const mediaEnrichmentRowSchema = createSelectSchema(tables.mediaEnrichment);

export const mediaItemPayloadRowSchema = createSelectSchema(tables.mediaItemPayload);

export const providerRefreshRowSchema = createSelectSchema(tables.providerRefresh, {
  kind: RefreshKindSchema,
});

export const providerListsRowSchema = createSelectSchema(tables.providerLists);
