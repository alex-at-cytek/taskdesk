import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const repo = 'alex-at-cytek/taskdesk';
export function approvedHead(pr, reviews) {
  const latest = new Map();
  for (const r of reviews) {
    if (['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state))
      latest.set(r.user.id, r);
  }
  const decisions = [...latest.values()];
  return !decisions.some(r => r.state === 'CHANGES_REQUESTED') && decisions.some(r =>
    r.state === 'APPROVED' && r.commit_id === pr.head.sha && r.user.id !== pr.user.id &&
    ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(r.author_association));
}

export function verifyReview(sha) {
  assert.match(sha, /^[0-9a-f]{40}$/);
  const api = path => JSON.parse(execFileSync('gh', ['api', '--hostname', 'github.com', '--paginate', '--slurp',
    'repos/' + repo + '/' + path], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] })).flat();
  const prs = api('commits/' + sha + '/pulls');
  const pr = prs.find(p => p.merged_at && p.merge_commit_sha === sha && p.base.ref === 'main' &&
    p.base.repo.full_name === repo);
  assert.ok(pr && approvedHead(pr, api('pulls/' + pr.number + '/reviews')));
}

if (import.meta.main) {
  try { verifyReview(process.argv[2]); }
  catch { console.error('Cannot confirm a merged, approved pull request for the supplied main revision.'); process.exitCode = 1; }
}
