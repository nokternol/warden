import {
  foundTheme,
  foundTitle,
  mediaIdentity,
  providerLists,
  providerRefresh,
} from '../../database/schema';
import type { DrizzleDb } from '../../kernel/db';

/**
 * Deletes the library copy so it can be rebuilt from the providers: every title (cascading to its
 * copies, their payloads and its facts), every refresh record, every provider's stored lists and
 * what the title finders found, in one batch. Copies marked removed do not come back. Runs keep
 * their targeted titles, which their item links hold themselves. Provider configuration is
 * untouched.
 */
export async function resetMediaData(db: DrizzleDb): Promise<{ deletedIdentities: number }> {
  const [deleted] = await db.batch([
    db.delete(mediaIdentity).returning({ id: mediaIdentity.id }),
    db.delete(providerRefresh),
    db.delete(providerLists),
    db.delete(foundTheme),
    db.delete(foundTitle),
  ]);
  return { deletedIdentities: deleted.length };
}
