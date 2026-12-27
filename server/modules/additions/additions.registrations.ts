import { type AwilixContainer, asClass, type NameAndRegistrationPair } from 'awilix';
import { AdditionsJobFactory } from './additionsJobFactory';
import { AdditionsStore } from './additionsStore';

/**
 * What the additions module contributes to the app container. The app builder
 * (`server/container.ts`) extends its `Cradle` from this slice.
 */
export interface AdditionsCradle {
  additionsStore: AdditionsStore;
  additionsJobFactory: AdditionsJobFactory;
}

/** Register the module's dependencies on the app container. */
export function registerAdditionsDependencies<TCradle extends AdditionsCradle>(
  container: AwilixContainer<TCradle>
): void {
  const registrations: NameAndRegistrationPair<AdditionsCradle> = {
    additionsStore: asClass(AdditionsStore).singleton(),
    additionsJobFactory: asClass(AdditionsJobFactory).singleton(),
  };
  // TCradle extends AdditionsCradle, so the slice's keys and resolver types are a subset of the app pair type.
  container.register(registrations as NameAndRegistrationPair<TCradle>);
}
