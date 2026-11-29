// Usage: pnpm --filter @lazarus/core probe <npm-package>
import { fetchNpm, fetchWeeklyDownloads, fetchOsv, fetchGhRepo, fetchGhLastCommit, fetchGhCi, fetchDependencies } from '../src/autopsy/clients';

const t = <T>(p: Promise<T>) => p.catch((e: Error & { code?: string }) => `ERROR ${e.code}: ${e.message}`);
const name = process.argv[2] ?? 'left-pad';
const npm = await fetchNpm(name);
console.log('npm', npm);
console.log('downloads', await t(fetchWeeklyDownloads(name)));
console.log('osv', await t(fetchOsv(name, npm.latestVersion)));
console.log('deps', await t(fetchDependencies(npm.dependencies)));
if (npm.repository) {
  const { owner, name: repo } = npm.repository;
  const r = await t(fetchGhRepo(owner, repo));
  console.log('gh repo', r);
  console.log('gh commit', await t(fetchGhLastCommit(owner, repo)));
  if (typeof r !== 'string') console.log('gh ci', await t(fetchGhCi(owner, repo, r.defaultBranch)));
}
