import type { MetadataProvider } from '@server/database/schema';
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
