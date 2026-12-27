/** How many times a film was watched, in words for the common small counts. */
export function timesOf(plays: number): string {
  if (plays === 1) return 'once';
  if (plays === 2) return 'twice';
  return `${plays} times`;
}

/**
 * Who watched a film and how often, joined in the order given. A film with no named viewer still
 * reads as watched, with its count.
 */
export function viewerPlaysOf(
  viewers: readonly { viewer: string; plays: number }[],
  playCount: number
): string {
  if (viewers.length === 0) return `Watched ${timesOf(playCount)}`;
  return viewers.map((v) => `${v.viewer} ${timesOf(v.plays)}`).join(', ');
}
