export type ParsedInput =
  | { kind: 'npm'; npmName: string; canonical: string }
  | { kind: 'github'; owner: string; repo: string; canonical: string };

export type ParseResult = { ok: true; value: ParsedInput } | { ok: false; reason: string };

const MAX_INPUT = 300;
const NPM_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;
const GH_OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const GH_REPO = /^[A-Za-z0-9._-]{1,100}$/;

function github(owner: string, repoRaw: string): ParseResult {
  let repo = repoRaw;
  while (repo.toLowerCase().endsWith('.git')) repo = repo.slice(0, -4);
  if (!GH_OWNER.test(owner)) return { ok: false, reason: 'Invalid GitHub owner' };
  if (!GH_REPO.test(repo) || repo === '.' || repo === '..') return { ok: false, reason: 'Invalid GitHub repo name' };
  return { ok: true, value: { kind: 'github', owner, repo, canonical: `github.com/${owner}/${repo}` } };
}

function npm(name: string): ParseResult {
  if (name.length > 214 || !NPM_NAME.test(name)) return { ok: false, reason: 'Invalid npm package name' };
  return { ok: true, value: { kind: 'npm', npmName: name, canonical: name } };
}

/** Normalizes user input to an npm package or GitHub repo. Never throws. */
export function parseInput(raw: unknown): ParseResult {
  try {
    if (typeof raw !== 'string') return { ok: false, reason: 'Input must be a string' };
    let s = raw.trim();
    if (!s) return { ok: false, reason: 'Input is empty' };
    if (s.length > MAX_INPUT) return { ok: false, reason: 'Input is too long' };
    if (/[\s\u0000-\u001f]/.test(s)) return { ok: false, reason: 'Input must not contain whitespace' };

    // git@github.com:owner/repo(.git)
    let m = /^git@github\.com:([^/]+)\/([^/?#]+)$/i.exec(s);
    if (m) return github(m[1]!, m[2]!);

    // github:owner/repo
    m = /^github:([^/]+)\/([^/?#]+)$/i.exec(s);
    if (m) return github(m[1]!, m[2]!);

    // strip scheme and query/hash for URL-like forms
    const urlLike = s.replace(/^(?:git\+)?(?:https?|git|ssh):\/\//i, '');
    const hadScheme = urlLike !== s;
    const noQuery = urlLike.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const hostPath = noQuery.replace(/^(?:[^@/]+@)?/, (x) => (hadScheme ? '' : x));
    const lower = hostPath.toLowerCase();

    if (/^(?:www\.)?github\.com\//.test(lower)) {
      const parts = hostPath.replace(/^(?:www\.)?github\.com\//i, '').split('/');
      if (parts.length < 2 || !parts[0] || !parts[1]) return { ok: false, reason: 'GitHub URL must include owner and repo' };
      return github(parts[0], parts[1]);
    }

    if (/^(?:www\.)?npmjs\.(?:com|org)\/package\//.test(lower)) {
      const rest = hostPath.replace(/^(?:www\.)?npmjs\.(?:com|org)\/package\//i, '').split('/');
      const name = rest[0]?.startsWith('@') ? `${rest[0]}/${rest[1] ?? ''}` : rest[0] ?? '';
      return npm(decodeURIComponent(name).toLowerCase());
    }

    if (hadScheme) return { ok: false, reason: 'Only github.com and npmjs.com URLs are supported' };

    // bare "owner/repo" (not a valid npm name unless scoped) => GitHub shorthand
    if (!s.startsWith('@') && s.split('/').length === 2) {
      const [o, r] = s.split('/') as [string, string];
      return github(o, r);
    }
    return npm(s.toLowerCase());
  } catch {
    return { ok: false, reason: 'Could not parse input' };
  }
}
