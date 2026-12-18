const repo = 'Nishad94/Nishad94.github.io';

// Free text is only used to detect holds. Never execute or return it.
const query = `query StudioReview($number: Int!) {
  repository(owner: "Nishad94", name: "Nishad94.github.io") {
    pullRequest(number: $number) {
      number title body state isDraft headRefName headRefOid headRepository { nameWithOwner }
      baseRefName baseRef { target { oid } } mergeable mergeStateStatus
      labels(first: 100) { nodes { name } pageInfo { hasNextPage } }
      closingIssuesReferences(first: 10) {
        nodes { number labels(first: 100) { nodes { name } pageInfo { hasNextPage } } }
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

export async function checkReview(number, head, reviewed, api) {
  if (!Number.isSafeInteger(number) || number < 1 || !/^[a-f0-9]{40}$/.test(head)) {
    throw new Error('Usage: node scripts/studio-pr-review.mjs <PR number> <tested head SHA> [reviewed snapshot]');
  }
  const result = await api('graphql', { query, variables: { number } });
  const pr = result.data?.repository?.pullRequest;
  if (result.errors?.length || pr?.number !== number || pr.state !== 'OPEN' ||
      pr.headRepository?.nameWithOwner !== repo || pr.baseRefName !== 'master' ||
      pr.headRefOid !== head || !pr.baseRef?.target?.oid) {
    throw new Error('Expected an open same-repository PR against master at the tested head.');
  }

  const base = pr.baseRef.target.oid;
  const labels = complete(pr.labels);
  const linked = complete(pr.closingIssuesReferences);
  const issueLabels = linked.flatMap(issue => complete(issue.labels));
  const reviews = complete(pr.reviews);
  const comments = complete(pr.comments);
  const threads = complete(pr.reviewThreads);
  for (const thread of threads) complete(thread.comments);
  const opinions = complete(pr.latestOpinionatedReviews);
  const unresolved = threads.filter(t => t.isResolved !== true);
  const openThreads = unresolved.map(t => t.id);
  // A new top-level comment, an edit or a reply can invalidate triage without a push.
  const payload = JSON.stringify({ number, head, base, labels, linked, reviews, comments, threads, opinions });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  const snapshot = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const blockers = [];
  if (ownerHeld({
    number, title: pr.title, body: pr.body, labels: [...labels, ...issueLabels],
    head: { ref: pr.headRefName }, base: { ref: pr.baseRefName }
  })) {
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
