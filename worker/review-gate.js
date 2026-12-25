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
          number title body repository { nameWithOwner }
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

function complete(connection, Failure = Error) {
  if (!Array.isArray(connection?.nodes) || connection.pageInfo?.hasNextPage !== false) {
    throw new Failure('Incomplete GitHub data; inspect all pages before proceeding.');
  }
  return connection.nodes;
}

export class ProvenanceHold extends Error {}

function issueNumber(repository, number) {
  if (repository?.toLowerCase() !== repo.toLowerCase() || !Number.isSafeInteger(number) ||
      number < 1 || number > 2147483647 || number === 94) {
    throw new ProvenanceHold('Unknown or protected issue reference.');
  }
  return number;
}

function issueMetadata(number, issue, labels) {
  if (issue?.number !== number || issue.pull_request || typeof issue.title !== 'string' ||
      !issue.title.trim() || typeof issue.body !== 'string' || !Array.isArray(labels) ||
      labels.some(label => typeof label?.name !== 'string' || !label.name.trim())) {
    throw new ProvenanceHold('Incomplete or mismatched linked issue.');
  }
  return { number, title: issue.title, body: issue.body, labels: labels.map(({ name }) => ({ name })) };
}

function relatedIssueNumbers(body, closing) {
  const refs = new Set();
  function add(repository, id) {
    const number = issueNumber(repository ?? repo, Number(id));
    if (!closing.has(number)) refs.add(number);
    if (refs.size > 20) throw new ProvenanceHold('Too many related issues; inspect provenance manually.');
    return `#${number}`;
  }

  // Ignore generated markers and code examples. An issue URL is explicit even
  // without a keyword; normalize it so a following list item is still checked.
  const text = body.replace(/<!--[\s\S]*?-->|```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/\bhttps?:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/issues\/(\d+)\b(?:[?#][^\s,;)>]*)?/gi,
      (_, repository, id) => add(repository, id))
    .replace(/\[[^[\]\n]*\]\((#\d+)\)/g, '$1');

  // Only consume a contiguous list after a relationship phrase. Never sweep
  // arbitrary #numbers, PR mentions or review links for issue ownership.
  const keyword = /\b(?:relate[sd]\s+to|refs?|references?|part\s+of|see(?:\s+also)?|addresses|implements|tracks|requested\s+in|related(?=\s+(?:issues?|epics?)\b))\b(?:\s*:\s*|\s+|(?=#))/gi;
  const item = /(?:issues?\b|epics?\b)?(?:\s*:\s*|\s+)?(?:\(\s*)?(?:([\w.-]+\/[\w.-]+))?#(\d+)\b(?:\s*\))?/iy;
  const separator = /(?:\s*[,;]\s*(?:(?:and\b|&)\s*)?|\s*(?:and\b|&)\s*|[ \t]+)/iy;
  for (const phrase of text.matchAll(keyword)) {
    item.lastIndex = phrase.index + phrase[0].length;
    let match;
    while ((match = item.exec(text))) {
      add(match[1], match[2]);
      separator.lastIndex = item.lastIndex;
      if (!separator.test(text)) break;
      item.lastIndex = separator.lastIndex;
    }
  }
  return refs;
}

export async function linkedIssues(pr, api) {
  if (typeof pr.body !== 'string') throw new Error('Missing PR body for issue inspection.');
  const issues = new Map();
  for (const issue of complete(pr.closingIssuesReferences, ProvenanceHold)) {
    const number = issueNumber(issue?.repository?.nameWithOwner, issue?.number);
    issues.set(number, issueMetadata(number, issue, complete(issue.labels, ProvenanceHold)));
  }

  const refs = [...relatedIssueNumbers(pr.body, issues)];
  if (refs.length > 1) {
    // Only validated positive GraphQL Ints enter the query. Refresh even the last
    // linked issue in one request on every pre-write authorization check.
    const fields = refs.map(n => `i${n}:issue(number:${n}) {
      number title body labels(first:100) { nodes { name } pageInfo { hasNextPage } }
    }`).join('\n');
    let result;
    try {
      result = await api('graphql', { query: `query DispatchIssues {
        repository(owner:"Nishad94",name:"Nishad94.github.io") { ${fields} }
      }` });
    } catch (error) {
      // The Worker runtime rejects any GraphQL error but keeps its details.
      if (!Array.isArray(error?.errors)) throw error;
      result = { errors: error.errors, data: error.data };
    }
    if (result?.errors?.length) {
      // A missing issue, or a PR number, is deterministic until the PR body is
      // corrected. Hold for reinspection; every other error still retries.
      const aliases = new Set(refs.map(n => `i${n}`));
      if (result.errors.every(e => e?.type === 'NOT_FOUND' && e.path?.length === 2 &&
          e.path[0] === 'repository' && aliases.has(e.path[1]))) {
        throw new ProvenanceHold('A linked reference is missing or is not an issue.');
      }
      throw new Error('Incomplete linked issue response.');
    }
    if (!result?.data?.repository) throw new Error('Incomplete linked issue response.');
    for (const number of refs) {
      const issue = result.data.repository[`i${number}`];
      issues.set(number, issueMetadata(number, issue, complete(issue?.labels, ProvenanceHold)));
    }
  } else if (refs.length) {
    const [number] = refs;
    const issue = await api(`issues/${number}`);
    if (issue && Object.hasOwn(issue, 'repository_url') &&
        issue.repository_url?.toLowerCase() !== `https://api.github.com/repos/${repo}`.toLowerCase()) {
      throw new ProvenanceHold('Unexpected linked issue repository.');
    }
    // REST returns null for an empty description; an omitted body is incomplete.
    const related = issue?.body === null ? { ...issue, body: '' } : issue;
    issues.set(number, issueMetadata(number, related, related?.labels));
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
