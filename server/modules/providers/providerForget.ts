import {
  foundTheme,
  foundTitle,
  type MetadataProvider,
  type MetadataProviderType,
  mediaEnrichment,
  mediaIdentity,
  mediaItems,
  metadataProviders,
  providerLists,
  providerRefresh,
} from '@server/database/schema';
import type { DrizzleDb } from '@server/kernel/db';
import { and, eq, inArray } from 'drizzle-orm';
import { ADDRESS_COLUMN_BY_TYPE, isMediaServerType } from './providerCatalogue';
import type { AddressColumn } from './roles';
import { ENABLED_TASKS_KEY } from './taskEnablement';

/** The saved connection a call is made with: the address, the key and the settings. */
type SavedConnection = Pick<MetadataProvider, 'url' | 'apiKey' | 'settings'>;

/**
 * The settings a call is made with, without the enabled tasks and without the unset ones: an empty
 * setting reads the same as an absent one.
 */
function callSettings(settings: Record<string, unknown> | null): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(settings ?? {}).filter(
      ([key, value]) =>
        key !== ENABLED_TASKS_KEY && value !== undefined && value !== null && value !== ''
    )
  );
}

/**
 * Whether a call made with `next` may reach another server than one made with `saved`, or the same
 * server as another user: any of the address, the key and the settings differs, except which tasks
 * are enabled. An empty setting is an unset one.
 */
export function isAnotherServer(saved: SavedConnection, next: SavedConnection): boolean {
  if (saved.url !== next.url) return true;
  if ((saved.apiKey ?? '') !== (next.apiKey ?? '')) return true;
  const before = callSettings(saved.settings);
  const after = callSettings(next.settings);
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].some((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

/**
 * The statements, for the caller's batch, after which Warden holds nothing it read from the provider:
 * its copies are marked removed, as when a service stops listing them, so run history keeps them;
 * its facts, setup lists and refresh records are deleted.
 */
export function forgetProvider(db: DrizzleDb, providerId: number) {
  return [
    db.update(mediaItems).set({ deleted: true }).where(eq(mediaItems.providerId, providerId)),
    db.delete(mediaEnrichment).where(eq(mediaEnrichment.providerId, providerId)),
    db.delete(providerLists).where(eq(providerLists.providerId, providerId)),
    db.delete(providerRefresh).where(eq(providerRefresh.providerId, providerId)),
    db.delete(foundTheme).where(eq(foundTheme.providerId, providerId)),
    db.delete(foundTitle).where(eq(foundTitle.providerId, providerId)),
  ];
}

/** The links column each address column is, cleared on its own. */
const CLEARED_LINK: Record<AddressColumn, Partial<typeof mediaIdentity.$inferInsert>> = {
  plexRatingKey: { plexRatingKey: null },
  jellyfinItemId: { jellyfinItemId: null },
};

/**
 * The statements, for the caller's batch, after which no title links into a media server of `type`
 * and no provider of that type holds a `links` record. A link belongs to the active server of its
 * type, so this covers all of them; other types' links and records stay. Empty for a type that is
 * not a media server.
 */
export function forgetLinks(db: DrizzleDb, type: MetadataProviderType) {
  const column = isMediaServerType(type) ? ADDRESS_COLUMN_BY_TYPE[type] : undefined;
  if (column === undefined) return [];
  const providersOfType = db
    .select({ id: metadataProviders.id })
    .from(metadataProviders)
    .where(eq(metadataProviders.type, type));
  return [
    db.update(mediaIdentity).set(CLEARED_LINK[column]),
    db
      .delete(providerRefresh)
      .where(
        and(eq(providerRefresh.kind, 'links'), inArray(providerRefresh.providerId, providersOfType))
      ),
  ];
}
