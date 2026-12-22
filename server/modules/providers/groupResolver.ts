import type { ContentType } from '@contract/schemas';
import { mediaIdentity } from '@server/database/schema';
import type { DrizzleDb } from '@server/kernel/db';
import { and, eq } from 'drizzle-orm';

export interface GroupIds {
  tmdbId?: number;
  tvdbId?: number;
  imdbId?: string;
  tvMazeId?: number;
  title?: string;
  year?: number;
}

/** The id that identifies a title of each content type. */
export const PRIMARY_ID = { movie: 'tmdbId', series: 'tvdbId' } as const satisfies Record<
  ContentType,
  'tmdbId' | 'tvdbId'
>;

/** An id a provider reports as 0 or below means it has none (Sonarr's `tvdbId: 0`). */
function positive(id: number | undefined): number | undefined {
  return id !== undefined && id > 0 ? id : undefined;
}

/**
 * Find-or-create the logical group (`media_identity` row) an item's ids belong to.
 * Never merges two existing groups — a find always resolves to exactly one group,
 * and identifiers are only ever filled onto it (never overwritten), per the design's
 * "grouping: find-or-create, never merge" decision. A TMDB or TVDB id that is not positive is
 * treated as missing, so unrelated titles a provider reports with id 0 never share a group.
 */
export async function resolveGroup(
  db: DrizzleDb,
  contentType: ContentType,
  reported: GroupIds
): Promise<number> {
  const ids = { ...reported, tmdbId: positive(reported.tmdbId), tvdbId: positive(reported.tvdbId) };
  const primaryKey = PRIMARY_ID[contentType];
  const primaryId = ids[primaryKey];

  if (primaryId !== undefined) {
    const [existing] = await db
      .select()
      .from(mediaIdentity)
      .where(
        and(eq(mediaIdentity.contentType, contentType), eq(mediaIdentity[primaryKey], primaryId))
      );
    if (existing) {
      await fillMissingIdentifiers(db, existing, ids);
      return existing.id;
    }
    return insertGroup(db, contentType, ids);
  }

  if (ids.imdbId !== undefined) {
    const [existing] = await db
      .select()
      .from(mediaIdentity)
      .where(and(eq(mediaIdentity.contentType, contentType), eq(mediaIdentity.imdbId, ids.imdbId)));
    if (existing) {
      await fillMissingIdentifiers(db, existing, ids);
      return existing.id;
    }
  }

  if (ids.title !== undefined && ids.year !== undefined) {
    const [existing] = await db
      .select()
      .from(mediaIdentity)
      .where(
        and(
          eq(mediaIdentity.contentType, contentType),
          eq(mediaIdentity.title, ids.title),
          eq(mediaIdentity.year, ids.year)
        )
      );
    if (existing) {
      await fillMissingIdentifiers(db, existing, ids);
      return existing.id;
    }
  }

  return insertGroup(db, contentType, ids);
}

async function insertGroup(
  db: DrizzleDb,
  contentType: ContentType,
  ids: GroupIds
): Promise<number> {
  const [row] = await db
    .insert(mediaIdentity)
    .values({
      contentType,
      tmdbId: ids.tmdbId ?? null,
      tvdbId: ids.tvdbId ?? null,
      imdbId: ids.imdbId ?? null,
      tvMazeId: ids.tvMazeId ?? null,
      title: ids.title ?? null,
      year: ids.year ?? null,
    })
    .returning({ id: mediaIdentity.id });
  return row.id;
}

/** Merges `ids` onto `existing` only where the group's own column is NULL — never overwrites. */
async function fillMissingIdentifiers(
  db: DrizzleDb,
  existing: typeof mediaIdentity.$inferSelect,
  ids: GroupIds
): Promise<void> {
  const fills: Partial<typeof mediaIdentity.$inferInsert> = {};
  if (existing.tmdbId === null && ids.tmdbId !== undefined) fills.tmdbId = ids.tmdbId;
  if (existing.tvdbId === null && ids.tvdbId !== undefined) fills.tvdbId = ids.tvdbId;
  if (existing.imdbId === null && ids.imdbId !== undefined) fills.imdbId = ids.imdbId;
  if (existing.tvMazeId === null && ids.tvMazeId !== undefined) fills.tvMazeId = ids.tvMazeId;
  if (existing.title === null && ids.title !== undefined) fills.title = ids.title;
  if (existing.year === null && ids.year !== undefined) fills.year = ids.year;
  if (Object.keys(fills).length === 0) return;

  await db.update(mediaIdentity).set(fills).where(eq(mediaIdentity.id, existing.id));
}
