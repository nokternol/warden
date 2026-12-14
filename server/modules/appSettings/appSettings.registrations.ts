import { type AwilixContainer, asClass, type NameAndRegistrationPair } from 'awilix';
import { AppSettingsService } from './appSettingsService';

export interface AppSettingsCradle {
  appSettingsService: AppSettingsService;
}

export function registerAppSettingsDependencies<TCradle extends AppSettingsCradle>(
  container: AwilixContainer<TCradle>
): void {
  const registrations: NameAndRegistrationPair<AppSettingsCradle> = {
    appSettingsService: asClass(AppSettingsService).singleton(),
  };
  container.register(registrations as NameAndRegistrationPair<TCradle>);
}
