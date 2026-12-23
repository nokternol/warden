import {
  type MetadataProvider,
  mediaEnrichment,
  mediaItems,
  providerLists,
  providerRefresh,
} from '@server/database/schema';
import type { DrizzleDb } from '@server/kernel/db';
import { eq } from 'drizzle-orm';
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
  ];
}
