import { describe, expect, it } from 'vitest';
import { appConfig, appEnv } from '../../../tests/factories/serverOnly';

describe('config factories', () => {
  it('the config factory never points at a real database', () => {
    for (let build = 0; build < 5; build++) {
      expect(appEnv().DB_PATH).toBe(':memory:');
      expect(appConfig().DB_PATH).toBe(':memory:');
    }
  });

  it('the environment factory holds no "undefined" value', () => {
    for (let build = 0; build < 5; build++) {
      for (const value of Object.values(appEnv())) {
        expect(value).toBeTypeOf('string');
        expect(value).not.toBe('undefined');
      }
    }
  });
});
