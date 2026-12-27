import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';

const logDir = process.env.LOG_DIR || './config/logs';
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

export function formatLogLine({
  timestamp,
  level,
  message,
  label,
  requestId,
  ...meta
}: {
  timestamp: string;
  level: string;
  message: string;
  label?: string;
  requestId?: string;
  [key: string]: unknown;
}): string {
  const labelTag = label ? `[${label}]` : '';
  const ridTag = requestId ? `[${requestId}]` : '';
  const metaStr = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
  return `${timestamp} ${level}:${labelTag}${ridTag} ${message}${metaStr}`;
}

const printfFmt = winston.format.printf((info) =>
  formatLogLine(info as Parameters<typeof formatLogLine>[0])
);

/** The finished line a transport writes, as winston's formats leave it. */
const LINE = Symbol.for('message');

/** Values no log line may hold, such as the owner's saved API keys. */
let keptOut: string[] = [];

/**
 * Sets the values every log line writes as `***`, replacing those set before. The provider settings
 * own the saved API keys and set them here; they are the only caller.
 */
export function keepOutOfLogs(values: Iterable<string>): void {
  keptOut = [...values].filter((value) => value !== '');
}

/**
 * The last step of every transport's format: it works on the finished line, so a kept-out value is
 * removed wherever the call site put it (message, meta, an error's message or stack) and no
 * caller's object is touched.
 */
const withoutKeptOutValues = winston.format((info) => {
  const line = (info as Record<symbol, unknown>)[LINE];
  if (typeof line === 'string') {
    (info as Record<symbol, unknown>)[LINE] = keptOut.reduce(
      (written, value) => written.split(value).join('***'),
      line
    );
  }
  return info;
});

/** Writes an error given as detail, such as `{ err }`, as its message and stack: JSON shows neither. */
const withFailureReasons = winston.format((info) => {
  for (const [key, value] of Object.entries(info)) {
    if (value instanceof Error) info[key] = { message: value.message, stack: value.stack };
  }
  return info;
});

// Human-readable format for console and text log files
const humanFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  withFailureReasons(),
  winston.format.colorize(),
  printfFmt,
  withoutKeptOutValues()
);

// Uncolorized human format for text log files
const fileFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  withFailureReasons(),
  printfFmt,
  withoutKeptOutValues()
);

// Machine-readable JSON format for parsing and monitoring tools: one line an entry, dated in UTC
const jsonFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  withFailureReasons(),
  winston.format.json(),
  withoutKeptOutValues()
);

const logger = winston.createLogger({
  level: LOG_LEVEL,
  defaultMeta: { service: 'warden' },
  transports: [
    // Human-readable daily rotating log
    new DailyRotateFile({
      filename: `${logDir}/warden-%DATE%.log`,
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxFiles: '14d',
      format: fileFormat,
    }),
    // Machine-readable JSON log (for parsing/monitoring)
    new DailyRotateFile({
      filename: `${logDir}/warden-%DATE%.json.log`,
      datePattern: 'YYYY-MM-DD',
      maxSize: '20m',
      maxFiles: '14d',
      format: jsonFormat,
    }),
  ],
});

// Every entry also goes to standard output, whatever its level: in production as JSON, which is what
// `docker logs` and a log collector read; elsewhere as text for the person at the terminal.
logger.add(
  new winston.transports.Console({
    format: process.env.NODE_ENV === 'production' ? jsonFormat : humanFormat,
  })
);

/**
 * Create a child logger with a fixed label for a specific module.
 *
 * Usage:
 *   const log = getChildLogger('API');
 *   log.info('Request received', { requestId: '...' });
 *
 * The label appears in every log entry from this logger,
 * making it easy to filter logs by subsystem.
 */
export function getChildLogger(label: string): winston.Logger {
  return logger.child({ label });
}

export default logger;
