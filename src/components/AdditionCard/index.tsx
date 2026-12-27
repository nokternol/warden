import MediaCard from '@app/components/MediaCard';
import { CARD_ROW } from '@app/components/MediaCard/cardRow';
import type { Addition } from '@contract/additions';

/** How many themes a card names before it counts the rest. */
const THEMES_NAMED = 2;

/**
 * The height of the card's text in rem: a title and year as every card has, then two lines of
 * `text-xs` reason (1rem each) with its 0.25rem margin.
 */
export const ADDITION_CONTENT_BLOCK_REM = CARD_ROW.contentBlockRem + 2.25;

/** Why the film is listed, in one line: its strongest themes, then how many more it matches. */
export function reasonOf(themes: Addition['themes']): string {
  const named = themes.slice(0, THEMES_NAMED).map((theme) => theme.name);
  const more = themes.length - named.length;
  // Joined by no-break spaces, so the count never wraps apart from its words.
  if (more > 0) return `Matches ${named.join(', ')} and\u00a0${more}\u00a0more`;
  return `Matches ${named.join(' and ')}`;
}

/** One film the library does not hold, as a card that opens to its reasons. */
export default function AdditionCard({
  addition,
  onOpen,
}: {
  addition: Addition;
  onOpen: () => void;
}) {
  const { title, year, poster, themes } = addition;
  const reason = reasonOf(themes);
  return (
    <MediaCard
      id={`addition-${addition.tmdbId}`}
      data-testid={`addition-card-${addition.tmdbId}`}
      aria-label={`${title}${year === undefined ? '' : `, ${year}`}. ${reason}`}
      onClick={onOpen}
    >
      <MediaCard.Poster src={poster} alt={title} />
      <MediaCard.Content>
        <MediaCard.Title>{title}</MediaCard.Title>
        <MediaCard.Year>{year}</MediaCard.Year>
        <span className="mt-1 line-clamp-2 text-xs text-text-secondary">{reason}</span>
      </MediaCard.Content>
    </MediaCard>
  );
}
