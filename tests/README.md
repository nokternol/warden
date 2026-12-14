# Tests

Shared test infrastructure for Vitest, Cypress, and Ladle.

## Purpose

Provide centralized testing utilities:

- Mock API handlers (MSW)
- Test helpers (render, createApiClient, etc.)
- Test data factories
- Test setup and configuration

## Structure

```
tests/
  helpers/        # Test utility functions (API, component, etc.)
  mocks/          # MSW handlers and server setup
  setup/          # Vitest configuration
  fixtures/       # Test data and fixtures (if needed)
  factories/      # Test-data factories over the schemas (anyProgram, serverOnly)
```

## Test Helpers

```typescript
// API testing
import { createApiClient, expectSuccessResponse } from '@tests/helpers/api';

const client = createApiClient(app);
const response = await client.get('/api/health');
expectSuccessResponse(response);

// Component testing
import { render, screen, setupUser } from '@tests/helpers/component';

const user = setupUser();
render(<Button onClick={onClick}>Click</Button>);
await user.click(screen.getByRole('button'));
```

## Building Test Data

Every test, fixture, story and mock handler builds its data through a test-data factory: one factory over each schema, built with `factoryOf(schema, defaults)`. A factory returns the full shape, so the caller gives only the fields its outcome depends on:

```typescript
import { radarrMovie } from '@tests/factories/anyProgram';
import { usersRow } from '@tests/factories/serverOnly';

const movie = radarrMovie({ title: 'Alien', hasFile: false });
const owner = usersRow({ plexUsername: 'owner' });
```

- **Two entries.** `@tests/factories/anyProgram` builds contract data and service answers; handlers, stories and client tests import only this. `@tests/factories/serverOnly` builds table rows, config and domain records; only server tests import it. A factory is named for its shape (`radarrMovie`, `managedMovie`); a table's is `<table>Row`.
- **Given fields only.** Write a field only when the test's outcome depends on it. A field an assertion reads is a given field. Never write out a whole shape to make a value of it. An optional field a factory does not default is absent, unless the test gives it.
- **Ids.** Fields that identify a record come from `nextId()` (1,000,001 upward, one sequence per test file, never restarted), so two rows differ without the test saying so, and a default id never meets a small id a test gives by hand. Never give two rows the same small id unless the test means it.
- **Seeding.** `seed.ts` seeds the fake-data stream when it loads and the setup files reseed before each test, so data is the same on every run, including data built when a file loads. Ladle reseeds and restarts ids on every render.
- **Input and output factories.** A factory returns the schema's decoded output. `factoryOf(schema, defaults, { as: 'input' })` returns the input form for data the code under test parses itself, such as environment variables: `appEnv()` builds those, and `appConfig()` builds the parsed `AppConfig`. Both keep `DB_PATH` at `:memory:`.
- **Seeding the database.** A test that needs rows stored inserts what it depends on (`db.insert(table).values({...})`) or builds a row with its `<table>Row` factory; the database assigns the rest.
- **Not built by a factory.** An assertion's expected value, a recorded answer from a real service (`tests/fixtures/plex/`), a copy of fixed app data, and the hand-written rule lists tracked in #296.

## MSW Mocking

MSW automatically mocks HTTP requests in client tests:

```typescript
// tests/mocks/handlers/automations.ts — Warden's own API, declared from the contract
import { contract } from '@contract/index';
import { mockProcedure } from '../contract';

export const automationsHandlers = [
  mockProcedure(contract.automations.list, () => MOCK_AUTOMATIONS),
];
```

See [mocks/README.md](mocks/README.md) for details.

## Further Reading

- [helpers/README.md](helpers/README.md) - Test helpers
- [mocks/README.md](mocks/README.md) - MSW setup
- [../TESTING.md](../TESTING.md) - Testing architecture
- [../TESTING_PATTERNS.md](../TESTING_PATTERNS.md) - Testing guide
