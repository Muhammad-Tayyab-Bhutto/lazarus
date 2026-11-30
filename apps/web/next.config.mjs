/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ['@lazarus/core'],
  // recorded runs are read at request time from fixtures/ (synced from ../../runs by scripts/sync-fixtures.mjs)
  outputFileTracingIncludes: { '/**': ['./fixtures/**/*'] },
};
