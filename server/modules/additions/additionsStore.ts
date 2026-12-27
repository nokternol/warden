import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { foundTheme, foundTitle } from '../../database/schema';
import type { DrizzleDb } from '../../kernel/db';
import type { FoundTitle } from './rankAdditions';

/** How many found titles one insert writes: a batch's statements stay well inside SQLite's limit. */
const INSERT_CHUNK = 500;

/** The keywords of a found title, as JSON text in the database: one codec both ways. */
const KeywordsCodec = z.codec(z.string(), z.array(z.string()), {
  decode: (text) => JSON.parse(text),
  encode: (keywords) => JSON.stringify(keywords),
});

/** A found title with the time its keywords were read, in seconds. */
export interface StoredFoundTitle extends FoundTitle {
  readAt: number;
  /** The poster's full address, when the finder gave one. */
  poster?: string;
}

/** What one finder answered for one content type: its theme ids and the titles it found. */
export interface FoundAnswers {
  themeIds: Map<string, number | null>;
  titles: StoredFoundTitle[];
}

/**
 * The themes a title finder was asked for and the titles it found, kept apart from the library.
 * Part of what can be rebuilt from the services: found titles are never library titles.
 */
export class AdditionsStore {
  constructor(private readonly deps: { db: DrizzleDb }) {}

  /** What the finder answered before, for one content type. */
  async read(providerId: number, contentType: 'movie'): Promise<FoundAnswers> {
    const { db } = this.deps;
    const themes = await db.select().from(foundTheme).where(eq(foundTheme.providerId, providerId));
    const titles = await db
      .select()
      .from(foundTitle)
      .where(and(eq(foundTitle.providerId, providerId), eq(foundTitle.contentType, contentType)));
    return {
      themeIds: new Map(themes.map((theme) => [theme.name, theme.themeId])),
      titles: titles.map((title) => ({
        tmdbId: title.tmdbId,
        title: title.title,
        year: title.year ?? undefined,
        poster: title.poster ?? undefined,
        keywords: KeywordsCodec.decode(title.keywords),
        readAt: title.readAt,
      })),
    };
  }

  /**
   * Replaces the finder's titles of the content type with `answers` and upserts its theme ids, in
   * one batch. Nothing is written when `isSameServer` is false by the time the batch is made.
   * Returns whether it wrote.
   */
  async replace(
    providerId: number,
    contentType: 'movie',
    answers: FoundAnswers,
    isSameServer: () => boolean
  ): Promise<boolean> {
    const { db } = this.deps;
    const themeUpserts = [...answers.themeIds].map(([name, themeId]) =>
      db
        .insert(foundTheme)
        .values({ providerId, name, themeId })
        .onConflictDoUpdate({
          target: [foundTheme.providerId, foundTheme.name],
          set: { themeId },
        })
    );
    const removeTitles = db
      .delete(foundTitle)
      .where(and(eq(foundTitle.providerId, providerId), eq(foundTitle.contentType, contentType)));
    const rows = answers.titles.map((title) => ({
      providerId,
      contentType,
      tmdbId: title.tmdbId,
      title: title.title,
      year: title.year,
      poster: title.poster,
      keywords: KeywordsCodec.encode([...title.keywords]),
      readAt: title.readAt,
    }));
    const inserts = [];
    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      inserts.push(db.insert(foundTitle).values(rows.slice(i, i + INSERT_CHUNK)));
    }
    if (!isSameServer()) return false;
    await db.batch([removeTitles, ...themeUpserts, ...inserts]);
    return true;
  }
}
