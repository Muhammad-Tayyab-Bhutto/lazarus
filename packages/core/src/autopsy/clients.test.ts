import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { summarizeNpm, repoFromUrl, parseOsv, ciFromRuns, majorsBehind } from './clients';

describe('summarizeNpm', () => {
  const doc = {
    name: 'left-pad',
    'dist-tags': { latest: '1.3.0' },
    time: { modified: '2020-01-01T00:00:00Z', '1.3.0': '2018-04-09T01:10:45.796Z' },
    repository: { type: 'git', url: 'git+https://github.com/stevemao/left-pad.git' },
    versions: { '1.3.0': { deprecated: 'use padStart', dependencies: { a: '^1.0.0' } } },
  };
  it('extracts the fields the Coroner needs', () => {
    expect(summarizeNpm(doc)).toMatchObject({
      latestVersion: '1.3.0',
      lastPublish: '2018-04-09T01:10:45.796Z',
      deprecated: true,
      dependencies: { a: '^1.0.0' },
      repository: { owner: 'stevemao', name: 'left-pad' },
    });
  });
  it('never throws on garbage', () => {
    fc.assert(fc.property(fc.anything(), (x) => { summarizeNpm(x); return true; }));
  });
});

describe('repoFromUrl', () => {
  it.each([
    ['git+https://github.com/o/r.git', { owner: 'o', name: 'r' }],
    ['git://github.com/o/r.git', { owner: 'o', name: 'r' }],
    ['github:o/r', { owner: 'o', name: 'r' }],
    ['https://gitlab.com/o/r', undefined],
  ])('%s', (u, exp) => expect(repoFromUrl(u)).toEqual(exp));
});

describe('parseOsv', () => {
  it('maps advisories', () => {
    const out = parseOsv({
      vulns: [{ id: 'GHSA-1', aliases: ['CVE-2020-1'], summary: 's', database_specific: { severity: 'HIGH' }, affected: [{ ranges: [{ events: [{ introduced: '0' }, { fixed: '2.0.0' }] }] }] }, { id: 'GHSA-2' }],
    });
    expect(out).toEqual([
      { id: 'CVE-2020-1', severity: 'HIGH', summary: 's', fixedIn: '2.0.0' },
      { id: 'GHSA-2', severity: 'UNKNOWN', summary: '' },
    ]);
  });
  it('handles empty response', () => expect(parseOsv({})).toEqual([]));
});

describe('ci and majors', () => {
  it('ciFromRuns', () => {
    expect(ciFromRuns([])).toBe('none');
    expect(ciFromRuns(['success', 'skipped'])).toBe('passing');
    expect(ciFromRuns(['success', 'failure'])).toBe('failing');
  });
  it('majorsBehind is never negative', () => {
    fc.assert(fc.property(fc.string(), fc.string(), (a, b) => majorsBehind(a, b) >= 0));
    expect(majorsBehind('^1.2.3', '4.0.0')).toBe(3);
    expect(majorsBehind('*', '4.0.0')).toBe(0);
  });
});
