import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');
const ENTRY = path.join(ROOT, 'tests/factories/anyProgram.ts');
const ANSWERS = path.join(ROOT, 'server/modules/providers/connections/answers') + path.sep;
const SERVER = path.join(ROOT, 'server') + path.sep;

const ALIASES: Record<string, string> = {
  '@server/': 'server/',
  '@contract/': 'contract/',
  '@tests/': 'tests/',
  '@app/': 'src/',
  '@/': 'src/',
};

/** The file a project import names, or undefined for a package. */
function resolve(from: string, specifier: string): string | undefined {
  const aliased = Object.entries(ALIASES).find(([prefix]) => specifier.startsWith(prefix));
  const base = aliased
    ? path.join(ROOT, aliased[1], specifier.slice(aliased[0].length))
    : specifier.startsWith('.')
      ? path.resolve(path.dirname(from), specifier)
      : undefined;
  if (base === undefined) return undefined;
  const candidates = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext);
  return candidates.find(existsSync);
}

/** Every project file the entry reaches through its imports, `import type` included. */
function reachableFrom(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, 'utf-8');
    for (const match of source.matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const next = resolve(file, match[1]);
      if (next) queue.push(next);
    }
  }
  return seen;
}

describe('the anyProgram factories entry', () => {
  it('reaches no server module beyond the answer schemas', () => {
    const reached = [...reachableFrom(ENTRY)];

    expect(reached.length).toBeGreaterThan(1);
    const serverReached = reached.filter((file) => file.startsWith(SERVER));
    expect(serverReached.length).toBeGreaterThan(0);
    expect(serverReached.filter((file) => !file.startsWith(ANSWERS))).toEqual([]);
  });
});
