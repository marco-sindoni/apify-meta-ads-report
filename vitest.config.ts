import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        projects: [
            {
                test: {
                    name: 'node',
                    include: ['test/**/*.test.ts'],
                    exclude: ['test/render/browser/**', 'test/scripts/browser/**'],
                    environment: 'node',
                    globalSetup: ['test/render/global-setup.ts'],
                },
            },
            {
                test: {
                    name: 'browser',
                    include: ['test/render/browser/**/*.test.ts', 'test/scripts/browser/**/*.test.ts'],
                    environment: 'node',
                    globalSetup: ['test/render/global-setup.ts'],
                    testTimeout: 30_000,
                    hookTimeout: 60_000,
                    fileParallelism: false,
                },
            },
        ],
    },
});
