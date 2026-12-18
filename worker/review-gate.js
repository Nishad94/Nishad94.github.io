const repo = 'Nishad94/Nishad94.github.io';

// PR text is untrusted. Bind it to the inspection snapshot, never execute it.
const query = `query StudioReview($number: Int!) {
  repository(owner: "Nishad94", name: "Nishad94.github.io") {
    pullRequest(number: $number) {
      number title body state isDraft headRefName headRefOid headRepository { nameWithOwner }
      baseRefName baseRef { target { oid } } mergeable mergeStateStatus
      labels(first: 100) { nodes { name } pageInfo { hasNextPage } }
      closingIssuesReferences(first: 20) {
        nodes {
          number title repository { nameWithOwner }
          labels(first: 100) { nodes { name } pageInfo { hasNextPage } }
        }
        pageInfo { hasNextPage }
      }
      reviewDecision reviewRequests(first: 1) { totalCount }
      latestOpinionatedReviews(first: 100) { nodes { state } pageInfo { hasNextPage } }
      reviews(first: 100) {
        nodes { id updatedAt state isCopilotCodeReview isMinimized submittedAt commit { oid } }
        pageInfo { hasNextPage }
      }
      comments(first: 100) { nodes { id updatedAt } pageInfo { hasNextPage } }
      reviewThreads(first: 100) {
        nodes {
          id isResolved isOutdated
          comments(first: 100) {
            nodes { id updatedAt author { __typename login } }
            pageInfo { hasNextPage }
          }
        }
        pageInfo { hasNextPage }
      }
      commits(last: 1) { nodes { commit { oid statusCheckRollup {
        state contexts(first: 100) {
          nodes { ... on CheckRun {
            name status conclusion checkSuite { app { slug } workflowRun { databaseId } }
          } }
          pageInfo { hasNextPage }
        }
      } } } }
    }
  }
}`;

export function ownerHeld(pr) {
  if (String(pr.number) === '94') return true;
  const fields = [pr.title, pr.body, pr.head?.ref, pr.base?.ref,
    ...(pr.labels ?? []).map(label => label.name)];
  return fields.some(field => {
    if (!field) return false;
    const text = field.toLowerCase().replace(/[-_:/\s]+/g, ' ');
    return /\buber feature\b/.test(text) ||
      (/\bchronicle\b/.test(text) && /\bharness\b/.test(text)) ||
      /\bowner (?:hold|held|only|approval|review required|sign ?off)\b/.test(text) ||
      /\b(?:hold (?:for )?owner|held for owner|(?:needs?|requires?|awaiting) owner review|do not merge)\b/.test(text) ||
      /^(?:status )?(?:owner review|hold|on hold)$/.test(text);
  });
}

function trustedAuthor(author) {
  const login = author?.login?.toLowerCase();
  return login === 'nishad94' || login === 'copilot-pull-request-reviewer[bot]' ||
    (login === 'copilot-pull-request-reviewer' && author.__typename === 'Bot');
}

function complete(connection) {
  if (!Array.isArray(connection?.nodes) || connection.pageInfo?.hasNextPage !== false) {
    throw new Error('Incomplete GitHub data; inspect all pages before proceeding.');
  }
  return connection.nodes;
}

function issueNumber(repository, number) {
  if (repository?.toLowerCase() !== repo.toLowerCase() || !Number.isSafeInteger(number) ||
      number < 1 || number === 94) {
    throw new Error('Unknown or protected issue reference.');
  }
  return number;
}

function issueMetadata(number, issue, labels) {
  if (issue?.number !== number || issue.pull_request || typeof issue.title !== 'string' ||
      !issue.title.trim() || !Array.isArray(labels) ||
      labels.some(label => typeof label?.name !== 'string' || !label.name.trim())) {
    throw new Error('Incomplete or mismatched linked issue.');
  }
  return { number, title: issue.title, labels: labels.map(({ name }) => ({ name })) };
}

export async function linkedIssues(pr, api) {
  if (typeof pr.body !== 'string') throw new Error('Missing PR body for issue inspection.');
  const issues = new Map();
  for (const issue of complete(pr.closingIssuesReferences)) {
    const number = issueNumber(issue?.repository?.nameWithOwner, issue?.number);
    issues.set(number, issueMetadata(number, issue, complete(issue.labels)));
  }

  // Closing references omit non-closing links. Only ever fetch a validated local issue number.
  const refs = new Set();
  const related = /\brelates\s+to\b(?:\s*:)?\s*((?:(?:[\w.-]+\/[\w.-]+)?#\d+\b(?:\s*(?:,|and\b)\s*)?)+)/gi;
  for (const [, list] of pr.body.matchAll(related)) {
    for (const [, repository, id] of list.matchAll(/(?:([\w.-]+\/[\w.-]+))?#(\d+)/g)) {
      refs.add(issueNumber(repository ?? repo, Number(id)));
    }
  }
  for (const [, repository, id] of pr.body.matchAll(/\bhttps?:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)\b/gi)) {
    refs.add(issueNumber(repository, Number(id)));
  }
  // Bound API fan-out on untrusted bodies without silently dropping any reference.
  for (const number of issues.keys()) refs.delete(number);
  if (refs.size > 20) throw new Error('Too many related issues; inspect provenance manually.');
  for (const number of refs) {
    const issue = await api(`issues/${number}`);
    if (issue?.repository_url && issue.repository_url.toLowerCase() !== `https://api.github.com/repos/${repo}`.toLowerCase()) {
      throw new Error('Unexpected linked issue repository.');
    }
    issues.set(number, issueMetadata(number, issue, issue?.labels));
  }
  return [...issues.values()];
}

export async function checkReview(number, head, reviewed, api) {
  if (!Number.isSafeInteger(number) || number < 1 || !/^[a-f0-9]{40}$/.test(head)) {
    throw new Error('Usage: node scripts/studio-pr-review.mjs <PR number> <tested head SHA> [reviewed snapshot]');
  }
  const result = await api('graphql', { query, variables: { number } });
  const pr = result.data?.repository?.pullRequest;
  if (result.errors?.length || pr?.number !== number || pr.state !== 'OPEN' ||
      pr.headRepository?.nameWithOwner !== repo || pr.baseRefName !== 'master' ||
      typeof pr.title !== 'string' || !pr.title.trim() ||
      pr.headRefOid !== head || !pr.baseRef?.target?.oid) {
    throw new Error('Expected an open same-repository PR against master at the tested head.');
  }

  const base = pr.baseRef.target.oid;
  const labels = complete(pr.labels);
  const linked = await linkedIssues(pr, api);
  const reviews = complete(pr.reviews);
  const comments = complete(pr.comments);
  const threads = complete(pr.reviewThreads);
  for (const thread of threads) complete(thread.comments);
  const opinions = complete(pr.latestOpinionatedReviews);
  const unresolved = threads.filter(t => t.isResolved !== true);
  const openThreads = unresolved.map(t => t.id);
  // A new top-level comment, an edit or a reply can invalidate triage without a push.
  const payload = JSON.stringify({
    number, head, base, title: pr.title, body: pr.body,
    labels, linked, reviews, comments, threads, opinions
  });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const snapshot = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const blockers = [];
  if (ownerHeld({
    number, title: pr.title, body: pr.body, labels,
    head: { ref: pr.headRefName }, base: { ref: pr.baseRefName }
  }) || linked.some(ownerHeld)) {
    blockers.push('owner-only review');
  }
  if (pr.isDraft !== false) blockers.push('draft');
  if (pr.reviewRequests?.totalCount !== 0 || reviews.some(r => r.state === 'PENDING')) blockers.push('review pending');
  if (!reviews.some(r => r.isCopilotCodeReview === true && r.isMinimized === false && r.submittedAt &&
      r.commit?.oid === head && ['COMMENTED', 'APPROVED'].includes(r.state))) {
    blockers.push('no completed Copilot review of this head');
  }
  if (opinions.some(r => r.state === 'CHANGES_REQUESTED') ||
      ![null, 'APPROVED'].includes(pr.reviewDecision)) blockers.push('review decision outstanding');
  const trusted = unresolved.filter(t => trustedAuthor(t.comments.nodes[0]?.author));
  if (trusted.length) blockers.push('unresolved feedback');
  if (trusted.length !== unresolved.length) blockers.push('untrusted-thread');
  if (pr.mergeable !== 'MERGEABLE' || pr.mergeStateStatus !== 'CLEAN') blockers.push('merge not clean');

  const commit = pr.commits.nodes[0].commit;
  const rollup = commit.statusCheckRollup;
  const builds = rollup ? complete(rollup.contexts).filter(c =>
    c.name === 'build' && c.checkSuite?.app?.slug === 'github-actions') : [];
  const runId = builds[0]?.checkSuite.workflowRun?.databaseId;
  if (commit.oid !== head || rollup?.state !== 'SUCCESS' || builds.length !== 1 ||
      builds[0].status !== 'COMPLETED' || builds[0].conclusion !== 'SUCCESS' || !Number.isSafeInteger(runId)) {
    blockers.push('checks incomplete or failed');
  } else if (!blockers.length) {
    const run = await api(`actions/runs/${runId}`);
    if (run.path !== '.github/workflows/pages.yml' || run.event !== 'pull_request' ||
        run.conclusion !== 'success' || run.head_sha !== head ||
        !run.pull_requests?.some(p => p.number === number && p.head?.sha === head)) {
      blockers.push('no verified Pages build for this PR head');
    }
  }
  if (reviewed !== snapshot) blockers.push('inspect feedback for this snapshot');
  return { number, head, base, snapshot, openThreads, blockers, ready: blockers.length === 0 };
}
