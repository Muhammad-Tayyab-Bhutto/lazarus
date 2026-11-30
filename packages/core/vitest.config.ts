import { defineConfig } from 'vitest/config';
// Property tests and sandboxed child-process tests can be slow on a loaded laptop or CI runner.
export default defineConfig({ test: { include: ['src/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000 } });
