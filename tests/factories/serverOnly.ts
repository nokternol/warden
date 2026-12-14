import { type AppConfig, configObjectSchema, configSchema } from '@server/kernel/config';
import { factoryOf } from './factoryOf';
import './seed';

/** Settings that keep a test away from real data, logs and auth, whatever the fake stream gives. */
const SAFE_ENV = {
  DB_PATH: ':memory:',
  NODE_ENV: 'test',
  LOG_LEVEL: 'error',
  DB_LOGGING: 'false',
  BYPASS_AUTH: 'false',
} as const;

const envInput = factoryOf(configObjectSchema, () => SAFE_ENV, { as: 'input' });

/** The environment variables the app reads at start, as the process would hold them: only set
 *  entries, each a string. */
export function appEnv(given?: Parameters<typeof envInput>[0]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(envInput(given))
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)])
  );
}

/** The app's parsed config, built from a safe environment, with the given fields over it. */
export function appConfig(given?: Partial<AppConfig>): AppConfig {
  return { ...configSchema.parse(appEnv()), ...given };
}
