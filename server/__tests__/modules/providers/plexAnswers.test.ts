import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  PlexSectionItemsAnswerSchema,
  PlexSectionsAnswerSchema,
} from '@server/modules/providers/connections/answers/plex';
import { describe, expect, it } from 'vitest';

const RECORDINGS = path.join(__dirname, '../../../../tests/fixtures/plex');
const recordings = readdirSync(RECORDINGS).filter((name) => name.endsWith('.json'));

/** The answer schema for each recording, by the call it was recorded from. */
function schemaFor(name: string) {
  return name === 'library-sections.json' ? PlexSectionsAnswerSchema : PlexSectionItemsAnswerSchema;
}

describe('Plex answer schemas accept every recorded Plex answer', () => {
  it('has recordings to check', () => {
    expect(recordings.length).toBeGreaterThan(0);
  });

  it.each(recordings)('%s', (name) => {
    const recording: unknown = JSON.parse(readFileSync(path.join(RECORDINGS, name), 'utf-8'));
    const result = schemaFor(name).safeParse(recording);
    expect(result.error).toBeUndefined();
  });
});
