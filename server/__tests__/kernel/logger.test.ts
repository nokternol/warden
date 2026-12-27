import { linesWritten } from '@tests/helpers/logLines';
import { afterEach, describe, expect, it, vi } from 'vitest';
import logger, { formatLogLine, getChildLogger, keepOutOfLogs } from '../../kernel/logger';

describe('formatLogLine', () => {
  it('formats a basic message with timestamp and level', () => {
    const result = formatLogLine({
      timestamp: '2024-01-01 12:00:00',
      level: 'info',
      message: 'hello world',
    });
    expect(result).toBe('2024-01-01 12:00:00 info: hello world');
  });

  it('includes label tag when label is present', () => {
    const result = formatLogLine({
      timestamp: '2024-01-01 12:00:00',
      level: 'info',
      message: 'request',
      label: 'API',
    });
    expect(result).toBe('2024-01-01 12:00:00 info:[API] request');
  });

  it('includes requestId tag when present', () => {
    const result = formatLogLine({
      timestamp: '2024-01-01 12:00:00',
      level: 'warn',
      message: 'slow query',
      requestId: 'req-abc',
    });
    expect(result).toBe('2024-01-01 12:00:00 warn:[req-abc] slow query');
  });

  it('includes both label and requestId tags', () => {
    const result = formatLogLine({
      timestamp: '2024-01-01 12:00:00',
      level: 'error',
      message: 'boom',
      label: 'DB',
      requestId: 'req-123',
    });
    expect(result).toBe('2024-01-01 12:00:00 error:[DB][req-123] boom');
  });

  it('appends JSON-serialised meta for extra fields', () => {
    const result = formatLogLine({
      timestamp: '2024-01-01 12:00:00',
      level: 'info',
      message: 'started',
      port: 3000,
      env: 'production',
    });
    expect(result).toBe('2024-01-01 12:00:00 info: started {"port":3000,"env":"production"}');
  });

  it('omits meta section when no extra fields are present', () => {
    const result = formatLogLine({
      timestamp: '2024-01-01 12:00:00',
      level: 'debug',
      message: 'tick',
    });
    expect(result).not.toContain('{');
  });
});

describe('logger', () => {
  it('exports a default logger instance', () => {
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe('function');
    expect(typeof logger.error).toBe('function');
    expect(typeof logger.warn).toBe('function');
    expect(typeof logger.debug).toBe('function');
  });

  it('logs without throwing', () => {
    expect(() => logger.info('test message')).not.toThrow();
    expect(() => logger.error('test error')).not.toThrow();
    expect(() => logger.warn('test warning')).not.toThrow();
  });
});

describe('getChildLogger', () => {
  it('returns a logger instance', () => {
    const child = getChildLogger('TestModule');
    expect(child).toBeDefined();
    expect(typeof child.info).toBe('function');
    expect(typeof child.error).toBe('function');
    expect(typeof child.warn).toBe('function');
    expect(typeof child.debug).toBe('function');
  });

  it('logs with label metadata without throwing', () => {
    const child = getChildLogger('TestModule');
    expect(() => child.info('child log message')).not.toThrow();
    expect(() => child.info('with context', { requestId: 'test-123' })).not.toThrow();
  });

  it('creates distinct child loggers for different labels', () => {
    const api = getChildLogger('API');
    const db = getChildLogger('Database');
    expect(api).not.toBe(db);
  });
});

describe('log files', () => {
  it('rotates human-readable and JSON logs under the warden- prefix', () => {
    const files = logger.transports
      .map((transport) => (transport as { filename?: string }).filename)
      .filter((filename): filename is string => Boolean(filename));

    expect(files.map((file) => file.split('/').pop())).toEqual([
      'warden-%DATE%.log',
      'warden-%DATE%.json.log',
    ]);
  });
});

describe('the process output', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  /** The lines the logger's console transport writes when the app starts in `env`. */
  async function consoleLines(env: string, write: (log: typeof logger) => void) {
    vi.stubEnv('NODE_ENV', env);
    vi.resetModules();
    const fresh = await import('../../kernel/logger.js');
    fresh.keepOutOfLogs(['s3cret-key']);
    const lines: string[] = [];
    const log = fresh.getChildLogger('Radarr');
    for (const transport of log.transports) {
      const isConsole = (transport as { name?: string }).name === 'console';
      transport.log = (info: Record<symbol, unknown>, next: () => void) => {
        if (isConsole) lines.push(String(info[Symbol.for('message')]));
        next();
      };
    }
    write(log);
    await vi.waitFor(() => expect(lines.length).toBeGreaterThan(0));
    return lines;
  }

  it('in production holds every entry as one line of JSON, dated with its time zone', async () => {
    const [line, ...rest] = await consoleLines('production', (log) =>
      log.error('Refresh failed s3cret-key', { stack: 'Error: x\n    at y' })
    );

    expect(rest).toEqual([]);
    expect(line).not.toContain('\n');
    expect(JSON.parse(line)).toEqual({
      level: 'error',
      message: 'Refresh failed ***',
      label: 'Radarr',
      service: 'warden',
      stack: 'Error: x\n    at y',
      timestamp: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
    });
  });

  it('in development reads as text', async () => {
    const [line] = await consoleLines('development', (log) => log.info('started'));

    expect(line).toMatch(/started/);
    expect(line).not.toMatch(/^\{/);
  });
});

describe('a failure given as detail', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is written with its message and stack by every transport', async () => {
    const lines = await linesWritten(() =>
      getChildLogger('Test').error('Run failed', {
        automationId: 3,
        err: new Error('Could not refresh Radarr'),
      })
    );

    expect(lines).toHaveLength(logger.transports.length);
    for (const line of lines) {
      expect(line).toContain('"message":"Could not refresh Radarr"');
      expect(line).toContain('logger.test.ts');
    }
  });
});

describe('values kept out of logs', () => {
  afterEach(() => {
    keepOutOfLogs([]);
    vi.restoreAllMocks();
  });

  it('every transport writes a value kept out of logs as ***, wherever the line holds it', async () => {
    keepOutOfLogs(['s3cret-key']);
    const lines = await linesWritten(() => {
      const log = getChildLogger('Test');
      log.error('GET http://h/movie?apikey=s3cret-key failed', {
        provider: { name: 'Radarr', apiKey: 's3cret-key' },
      });
      log.error(new Error('Request failed: GET http://h/movie?apikey=s3cret-key'));
    });

    expect(lines).toHaveLength(logger.transports.length * 2);
    for (const line of lines) {
      expect(line).not.toContain('s3cret-key');
      expect(line).toContain('***');
    }
  });
});
