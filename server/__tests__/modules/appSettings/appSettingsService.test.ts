import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { AppSettingsService } from '@server/modules/appSettings/appSettingsService';
import { appConfig } from '@tests/factories/serverOnly';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const testConfig = appConfig();

describe('AppSettingsService', () => {
  let service: AppSettingsService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    service = new AppSettingsService({ db: getDb() });
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('returns default primaryMediaServer PLEX and null region when no row exists', async () => {
    const settings = await service.get();
    expect(settings).toEqual({ region: null, primaryMediaServer: 'PLEX' });
  });

  it('persists an update and reflects it on the next get', async () => {
    await service.update({ region: 'US', primaryMediaServer: 'JELLYFIN' });
    const settings = await service.get();
    expect(settings).toEqual({ region: 'US', primaryMediaServer: 'JELLYFIN' });
  });
});
