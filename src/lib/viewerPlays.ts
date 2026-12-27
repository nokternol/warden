/** How many times a film was watched, in words for the common small counts. */
export function timesOf(plays: number): string {
  if (plays === 1) return 'once';
  if (plays === 2) return 'twice';
  return `${plays} times`;
}

/**
 * Who watched a film and how often, joined in the order given. A film with no named viewer still
 * reads as watched, with its count; plays beyond the named viewers' are counted as others'.
 */
export function viewerPlaysOf(
  viewers: readonly { viewer: string; plays: number }[],
  playCount: number
): string {
  if (viewers.length === 0) return `Watched ${timesOf(playCount)}`;
  const unnamed = playCount - viewers.reduce((plays, v) => plays + v.plays, 0);
  const named = viewers.map((v) => `${v.viewer} ${timesOf(v.plays)}`);
  return [...named, ...(unnamed > 0 ? [`others ${timesOf(unnamed)}`] : [])].join(', ');
}
