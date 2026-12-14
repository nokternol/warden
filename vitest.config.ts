import path from 'node:path';
import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    // Under `--changed`, a change to one of these runs every test: this config (Vitest's own
    // `**/vitest.config.*/**` default matches no file), the setup files and the mocks they load
    // for every test, which no test imports, and the factories every test builds its data from.
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      '**/vitest.config.*',
      '**/tests/setup/**',
      '**/tests/mocks/**',
      '**/tests/factories/**',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'tests/',
        '**/*.stories.tsx',
        '**/*.test.{ts,tsx}',
        'cypress/',
        '.next/',
        'dist/',
        'server/index.ts',
      ],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'client',
          environment: 'happy-dom',
          setupFiles: ['./tests/setup/vitest.ts'],
          include: ['src/**/__tests__/**/*.{test,spec}.{ts,tsx}'],
        },
      },
      {
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          setupFiles: ['./tests/setup/vitest.server.ts'],
          include: ['server/__tests__/**/*.{test,spec}.ts'],
          // Type tests (*.test-d.ts) are checked by the compiler, so a test that something
          // must not compile fails and passes in the test runner like any other.
          typecheck: {
            enabled: true,
            include: ['server/__tests__/**/*.test-d.ts'],
            tsconfig: './server/tsconfig.json',
          },
        },
      },
    ],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@server': path.resolve(__dirname, './server'),
      '@app': path.resolve(__dirname, './src'),
      '@tests': path.resolve(__dirname, './tests'),
      '@contract': path.resolve(__dirname, './contract'),
      'next/image': path.resolve(__dirname, './tests/mocks/next/image.tsx'),
      'next/link': path.resolve(__dirname, './tests/mocks/next/link.tsx'),
      'next/router': path.resolve(__dirname, './tests/mocks/next/router.tsx'),
    },
  },
});
