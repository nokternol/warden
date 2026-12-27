import { RuleKeys } from '@contract/schemas';
import { type Library, type LibraryCopy, reporterReliability } from '../media/libraryCache';
import { getRule } from '../media/ruleRegistry';
import { titleIdColumnOf } from '../providers/providerCatalogue';
import type { TasteTitle } from './themeScores';

/** The watched rule, read for the films' reported play history. */
const WATCHED_RULE = getRule(RuleKeys.watched, 'movie');

/** The media server columns a title can be linked to, the only ones a play reporter can match by. */
type LinkColumn = 'plexRatingKey' | 'jellyfinItemId';

function isLinkColumn(column: string | undefined): column is LinkColumn {
  return column === 'plexRatingKey' || column === 'jellyfinItemId';
}

/**
 * The films the library holds, one per title, as theme scoring reads them. A title counts as linked
 * only when a reporter whose play history can be relied on matches it through a media server link,
 * so a title only another media server holds is not judged unwatched. Undefined when no such
 * reporter exists: then no play history can be relied on.
 */
export function tasteTitlesOf(library: Library): TasteTitle[] | undefined {
  if (!WATCHED_RULE) return undefined;
  const relied = new Set(
    reporterReliability(library, WATCHED_RULE, 'movie')
      .filter((reporter) => reporter.unrefreshed === null)
      .map((reporter) => reporter.providerId)
  );
  if (relied.size === 0) return undefined;
  const linkColumns = library.providers
    .filter((provider) => relied.has(provider.id))
    .map((provider) => titleIdColumnOf(provider.type))
    .filter(isLinkColumn);

  const titles = new Map<
    number,
    { title: string; item: LibraryCopy<'movie'>['item']; copies: LibraryCopy<'movie'>[] }
  >();
  for (const copy of library.copies.movie) {
    const title = titles.get(copy.mediaIdentityId) ?? {
      title: copy.record.title,
      item: copy.item,
      copies: [],
    };
    title.copies.push(copy);
    titles.set(copy.mediaIdentityId, title);
  }
  return [...titles].map(([id, { title, item, copies }]) => ({
    id,
    title,
    keywords: copies.flatMap((copy) => copy.record.keywords ?? []),
    hasFile: copies.some((copy) => copy.record.hasFile === true),
    linked: copies.some((copy) => linkColumns.some((column) => copy.links[column] !== null)),
    viewerPlays: item.viewerPlays,
    playCount: item.playCount,
  }));
}

/** The TMDB ids of every film the library holds, with or without a file. */
export function heldTmdbIds(library: Library): Set<number> {
  return new Set(library.copies.movie.map((copy) => copy.record.tmdbId));
}
