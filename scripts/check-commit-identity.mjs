// Fails pull requests whose new commits expose a personal or corporate identity.
//
// Git for Windows auto-detects the OS account's full name and a machine address
// when no user.name/user.email is configured, so every commit can leak the
// owner's identity. Commits authored or committed before IDENTITY_CUTOVER are
// already public and are grandfathered; newer ones must use a GitHub noreply
// address and a name that passes the privacy guard.
//
// CLI: BASE_SHA=<sha> HEAD_SHA=<sha> node scripts/check-commit-identity.mjs
// Without BASE_SHA the check is skipped (push and manual runs).
// Output never echoes names or emails; it lists only the short SHA and field.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scanText } from './privacy-guard.mjs';

export const IDENTITY_CUTOVER = '2026-12-18T17:38:00Z';

const NOREPLY = /^(?:\d+\+)?[a-z0-9-]+@users\.noreply\.github\.com$/i;
const GITHUB_WEB_FLOW = 'noreply@github.com';

export function isSafeIdentity(name, email) {
  const safeEmail = NOREPLY.test(email) || email.toLowerCase() === GITHUB_WEB_FLOW;
  return safeEmail && scanText(`${name} ${email}`, 'identity').length === 0;
}

// commits: [{ sha, authorName, authorEmail, authorDate, committerName, committerEmail, committerDate }]
export function findIdentityViolations(commits, cutover = IDENTITY_CUTOVER) {
  const since = Date.parse(cutover);
  const violations = [];
  for (const commit of commits) {
    if (Date.parse(commit.authorDate) >= since && !isSafeIdentity(commit.authorName, commit.authorEmail)) {
      violations.push({ sha: commit.sha.slice(0, 9), field: 'author' });
    }
    if (Date.parse(commit.committerDate) >= since && !isSafeIdentity(commit.committerName, commit.committerEmail)) {
      violations.push({ sha: commit.sha.slice(0, 9), field: 'committer' });
    }
  }
  return violations;
}

export function readCommits(base, head, cwd = process.cwd()) {
  const output = execFileSync('git', ['log', '--format=%H%x1f%an%x1f%ae%x1f%aI%x1f%cn%x1f%ce%x1f%cI', `${base}..${head}`], {
    cwd,
    encoding: 'utf8'
  });
  return output.split('\n').filter(Boolean).map(line => {
    const [sha, authorName, authorEmail, authorDate, committerName, committerEmail, committerDate] = line.split('\x1f');
    return { sha, authorName, authorEmail, authorDate, committerName, committerEmail, committerDate };
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { BASE_SHA: base, HEAD_SHA: head } = process.env;
  if (!base || !head) {
    console.log('Commit identity check skipped (no pull request range).');
  } else {
    const commits = readCommits(base, head);
    const violations = findIdentityViolations(commits);
    if (violations.length) {
      for (const { sha, field } of violations) console.error(`${sha}: ${field} identity is not a GitHub noreply identity`);
      console.error('Set the noreply identity, then re-author:');
      console.error('  git config user.name Nishad94 && git config user.email 3217807+Nishad94@users.noreply.github.com');
      console.error(`  git rebase -r --exec "git commit --amend --no-edit --reset-author" ${base.slice(0, 9)}  # then push with --force-with-lease`);
      process.exit(1);
    }
    console.log(`Commit identity check passed for ${commits.length} commit(s).`);
  }
}
