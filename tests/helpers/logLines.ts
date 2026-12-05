import logger from '@server/kernel/logger';
import { vi } from 'vitest';

/**
 * Every finished line each of the logger's transports would write while `write` runs, as the
 * transport's own format leaves it. Nothing reaches a file or the console. Restore with
 * `vi.restoreAllMocks()`.
 */
export async function linesWritten(write: () => unknown): Promise<string[]> {
  const lines: string[] = [];
  for (const transport of logger.transports) {
    const writer = transport as unknown as {
      log(info: Record<symbol, string>, next: () => void): void;
    };
    vi.spyOn(writer, 'log').mockImplementation((info, next) => {
      lines.push(info[Symbol.for('message')]);
      next();
    });
  }
  await write();
  return lines;
}
