import { type AwilixContainer, asClass, type NameAndRegistrationPair } from 'awilix';
import { AdditionsJobFactory } from './additionsJobFactory';
import { AdditionsReader } from './additionsReader';
import { AdditionsStore } from './additionsStore';

/**
 * What the additions module contributes to the app container. The app builder
 * (`server/container.ts`) extends its `Cradle` from this slice.
 */
export interface AdditionsCradle {
  additionsStore: AdditionsStore;
  additionsJobFactory: AdditionsJobFactory;
  additionsReader: AdditionsReader;
}

/** Register the module's dependencies on the app container. */
export function registerAdditionsDependencies(container: AwilixContainer<AdditionsCradle>): void {
  const registrations: NameAndRegistrationPair<AdditionsCradle> = {
    additionsStore: asClass(AdditionsStore).singleton(),
    additionsJobFactory: asClass(AdditionsJobFactory).singleton(),
    additionsReader: asClass(AdditionsReader).singleton(),
  };
  container.register(registrations);
}
