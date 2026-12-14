import { describe, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type * as tables from '../../database/schema';
import type * as schemas from '../../database/tableSchemas';

describe('table schemas give the type of the row the table reads back', () => {
  it('users', () => {
    expectTypeOf<z.output<typeof schemas.usersRowSchema>>().toEqualTypeOf<
      typeof tables.users.$inferSelect
    >();
  });

  it('sessions', () => {
    expectTypeOf<z.output<typeof schemas.sessionsRowSchema>>().toEqualTypeOf<
      typeof tables.sessions.$inferSelect
    >();
  });

  it('metadataProviders', () => {
    expectTypeOf<z.output<typeof schemas.metadataProvidersRowSchema>>().toEqualTypeOf<
      typeof tables.metadataProviders.$inferSelect
    >();
  });

  it('appSettings', () => {
    expectTypeOf<z.output<typeof schemas.appSettingsRowSchema>>().toEqualTypeOf<
      typeof tables.appSettings.$inferSelect
    >();
  });

  it('mediaQueries', () => {
    expectTypeOf<z.output<typeof schemas.mediaQueriesRowSchema>>().toEqualTypeOf<
      typeof tables.mediaQueries.$inferSelect
    >();
  });

  it('mediaQueryFilterValues', () => {
    expectTypeOf<z.output<typeof schemas.mediaQueryFilterValuesRowSchema>>().toEqualTypeOf<
      typeof tables.mediaQueryFilterValues.$inferSelect
    >();
  });

  it('automations', () => {
    expectTypeOf<z.output<typeof schemas.automationsRowSchema>>().toEqualTypeOf<
      typeof tables.automations.$inferSelect
    >();
  });

  it('automationQueries', () => {
    expectTypeOf<z.output<typeof schemas.automationQueriesRowSchema>>().toEqualTypeOf<
      typeof tables.automationQueries.$inferSelect
    >();
  });

  it('automationRuns', () => {
    expectTypeOf<z.output<typeof schemas.automationRunsRowSchema>>().toEqualTypeOf<
      typeof tables.automationRuns.$inferSelect
    >();
  });

  it('mediaIdentity', () => {
    expectTypeOf<z.output<typeof schemas.mediaIdentityRowSchema>>().toEqualTypeOf<
      typeof tables.mediaIdentity.$inferSelect
    >();
  });

  it('mediaItems', () => {
    expectTypeOf<z.output<typeof schemas.mediaItemsRowSchema>>().toEqualTypeOf<
      typeof tables.mediaItems.$inferSelect
    >();
  });

  it('automationRunItems', () => {
    expectTypeOf<z.output<typeof schemas.automationRunItemsRowSchema>>().toEqualTypeOf<
      typeof tables.automationRunItems.$inferSelect
    >();
  });

  it('enrichmentField', () => {
    expectTypeOf<z.output<typeof schemas.enrichmentFieldRowSchema>>().toEqualTypeOf<
      typeof tables.enrichmentField.$inferSelect
    >();
  });

  it('mediaEnrichment', () => {
    expectTypeOf<z.output<typeof schemas.mediaEnrichmentRowSchema>>().toEqualTypeOf<
      typeof tables.mediaEnrichment.$inferSelect
    >();
  });

  it('mediaItemPayload', () => {
    expectTypeOf<z.output<typeof schemas.mediaItemPayloadRowSchema>>().toEqualTypeOf<
      typeof tables.mediaItemPayload.$inferSelect
    >();
  });

  it('providerRefresh', () => {
    expectTypeOf<z.output<typeof schemas.providerRefreshRowSchema>>().toEqualTypeOf<
      typeof tables.providerRefresh.$inferSelect
    >();
  });

  it('providerLists', () => {
    expectTypeOf<z.output<typeof schemas.providerListsRowSchema>>().toEqualTypeOf<
      typeof tables.providerLists.$inferSelect
    >();
  });
});
