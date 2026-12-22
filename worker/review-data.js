import { linkedIssues, ownerHeld, ProvenanceHold } from './review-gate.js';
import { REPO, TICK } from './review-runtime.js';

export const PREFIX = '🤖 Review dispatcher';
export const marker = id => `<!-- review-dispatch:v1 ${id} -->`;
const owner = 'Nishad94';
const reviewer = 'copilot-pull-request-reviewer';
const trusted = login => login === owner || login === reviewer || login === `${reviewer}[bot]`;
const generated = text => text?.startsWith(PREFIX) || text?.includes('<!-- review-dispatch:');
export const attestation = c => c.author?.login === owner && /^Visual verification passed [0-9a-f]{40}$/.test(c.body.trim());
const valid = n => Number.isSafeInteger(n) && n > 0 && n !== 94;

export async function enqueue(ctx, pr, key = 'scan', refresh = false) {
  if (!valid(pr)) return;
  await ctx.sql(`INSERT INTO dispatch_jobs(id,pr,created,due) VALUES (?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET state=CASE WHEN state='leased' THEN state ELSE 'queued' END,
      dirty=(state='leased'),due=excluded.due,created=excluded.created
    WHERE ? AND state IN ('queued','done','leased') AND (? OR due<?)`,
  `${pr}:${key}`, pr, ctx.now, ctx.now, Number(key === 'scan'), Number(refresh), ctx.now - 12 * TICK);
}

export async function observe(ctx, pr, sha) {
  return ctx.one(`INSERT INTO dispatch_heads(pr,sha,observed) VALUES(?,?,?)
    ON CONFLICT(pr) DO UPDATE SET sha=excluded.sha,
      observed=CASE WHEN sha=excluded.sha THEN observed ELSE excluded.observed END
    RETURNING *`, pr, sha, ctx.now);
}

export async function intake(ctx, event, payload) {
  if (payload?.repository?.full_name !== REPO) return false;
  const { action, pull_request: pr, issue, comment, review } = payload;
  if (['check_run','check_suite','workflow_run'].includes(event) && action === 'completed') {
    const pulls = payload[event]?.pull_requests || [];
    for (const p of pulls.slice(0, 5)) {
      if (valid(p.number) && p.head?.repo?.id === payload.repository.id) await enqueue(ctx, p.number, 'scan', true);
    }
    return pulls.length > 0;
  }
  if (event === 'issue_comment') {
    // This event omits the head repository. The read-only scan verifies it before any action.
    if (!issue?.pull_request || !valid(issue.number) || ownerHeld(issue) || !['created','edited'].includes(action) ||
        !trusted(comment?.user?.login) || generated(comment.body)) return false;
    await enqueue(ctx, issue.number, 'scan', true);
    return true;
  }
  if (!valid(pr?.number) || pr.draft !== false || pr.head?.repo?.full_name !== REPO ||
      pr.base?.repo?.full_name !== REPO || ownerHeld(pr) ||
      (pr.state === 'closed' && !pr.merged && !Number.isFinite(Date.parse(pr.merged_at)))) return false;
  if (event === 'pull_request' && ['opened','synchronize','ready_for_review','closed','reopened','unlabeled'].includes(action)) {
    await observe(ctx, pr.number, pr.head.sha);
    await enqueue(ctx, pr.number, 'scan', true);
  } else if (event === 'pull_request_review_thread' && action === 'unresolved') {
    await enqueue(ctx, pr.number, 'scan', true);
  } else if (event === 'pull_request_review_comment' && ['created','edited'].includes(action) &&
      trusted(comment?.user?.login) && !generated(comment.body) && Number.isSafeInteger(comment.id)) {
    await enqueue(ctx, pr.number, action === 'edited' || comment.in_reply_to_id ? 'scan' : `inline:${comment.id}`, true);
  } else if (event === 'pull_request_review' && ['submitted','edited'].includes(action) && trusted(review?.user?.login) &&
      !generated(review.body)) {
    await enqueue(ctx, pr.number, 'scan', true);
  } else return false;
  return true;
}

const query = `query DispatchReview($number:Int!) {
  repository(owner:"Nishad94",name:"Nishad94.github.io") {
    pullRequest(number:$number) {
      number title body state isDraft author { login } createdAt mergedAt mergeCommit { oid }
      baseRefName baseRef { target { oid } } headRefName headRefOid headRepository { id nameWithOwner }
      additions deletions mergeable mergeStateStatus reviewDecision reviewRequests(first:1){ totalCount }
      latestOpinionatedReviews(first:100){ nodes { id state updatedAt } pageInfo { hasNextPage } }
      labels(first:100){ nodes { name } pageInfo { hasNextPage } }
      closingIssuesReferences(first:20) {
        nodes { number title body repository { nameWithOwner } labels(first:100){ nodes { name } pageInfo { hasNextPage } } }
        pageInfo { hasNextPage }
      }
      comments(first:100){ nodes { fullDatabaseId author { login } body isMinimized createdAt updatedAt } pageInfo { hasNextPage } }
      reviews(first:100){
        nodes { fullDatabaseId author { login } body isCopilotCodeReview isMinimized state submittedAt updatedAt commit { oid } comments(first:1){totalCount} }
        pageInfo { hasNextPage }
      }
      reviewThreads(first:100){
        nodes {
          id isResolved isOutdated diffSide
          comments(first:30){
            nodes { fullDatabaseId author { login } body isMinimized createdAt updatedAt path line
              pullRequestReview { isCopilotCodeReview state } }
            pageInfo { hasNextPage }
          }
        }
        pageInfo { hasNextPage }
      }
    }
  }
}`;

function nodes(page) {
  if (page?.pageInfo?.hasNextPage !== false || !Array.isArray(page.nodes)) throw new Error('Incomplete review data');
  return page.nodes;
}

function reviewText(review) {
  const body = review.body.trim();
  if (!review.isCopilotCodeReview || !/^(?:## Pull request overview|<!-- ccr-overview-)/i.test(body)) return body;
  // Remove the generated file inventory and duplicate links to inline findings,
  // not independent prose before or after them.
  const lines = body.split(/\r?\n/).map(line => line.trim());
  const inventory = lines.some(line => /^\|?\s*File\s*\|\s*(?:Description|Changes?)\s*\|?$/i.test(line));
  const residual = lines.filter(line => {
    if (!line || /^(?:<!-- ccr-overview-[^>]+-->|## Pull request overview|### (?:🟢 )?Approval recommended|### (?:🟡 )?Changes recommended|\*\*No open issues\*\*(?: 🎉)?|<\/?details(?: open)?>|<sub>Review effort: [^<]+<\/sub>)$/i.test(line)) return false;
    if (/^<summary>(?:<strong>)?(?:\d+ (?:open issues?|resolved since last review)|(?:Changed|Reviewed) files)(?:<\/strong>)?<\/summary>$/i.test(line)) return false;
    if (/^- (?:<picture>.*<\/picture> )?\[[^\]]+\]\(https:\/\/github\.com\/Nishad94\/Nishad94\.github\.io\/pull\/\d+#discussion_r\d+\)(?: · New)?$/.test(line)) return false;
    if (inventory && (/^\|[^|]*\|[^|]*\|$/.test(line) || /^#{2,4} (?:Changes|Files) reviewed$/i.test(line))) return false;
    return !/^(?:No (?:active review issues|comments|issues|findings)(?: (?:were |are )?(?:reported|found|remain))?|No active review issues block [^.!?;]+|Copilot reviewed \d+(?: out of \d+)? (?:changed )?files?(?: in this pull request)? and generated (?:no|\d+) comments?)[.!]?$/i.test(line);
  });
  return residual.join('\n');
}

export function needsTriage(review) {
  return !!(review.submittedAt && !review.isMinimized && review.body?.trim() &&
    ['COMMENTED','APPROVED','CHANGES_REQUESTED'].includes(review.state) && reviewText(review));
}

export const findingKey = job => job.generation ? `${job.id}:r${job.generation}` : job.id;

export async function readPR(ctx, number) {
  if (!valid(number)) return null;
  const result = await ctx.api('graphql', { query, variables: { number } });
  const p = result.data.repository.pullRequest;
  if (p?.number === number && p.state === 'CLOSED') return { closed: true };
  if (!p || p.number !== number || p.headRepository?.nameWithOwner !== REPO ||
      !p.headRefName || p.headRefName === 'master' || !/^[a-f0-9]{40}$/.test(p.headRefOid)) return null;
  if (p.isDraft !== false || ownerHeld({ ...p, labels: nodes(p.labels),
    head: { ref: p.headRefName }, base: { ref: p.baseRefName } })) return { held: true };
  if (!['OPEN','MERGED'].includes(p.state)) return null;
  let linked;
  try {
    linked = await linkedIssues(p, ctx.api);
  } catch (error) {
    if (error instanceof ProvenanceHold || error.status === 404) return { held: true };
    throw error;
  }
  if (linked.some(i => ownerHeld(i))) return { held: true };
  const comments = nodes(p.comments);
  const reviews = nodes(p.reviews);
  const opinions = nodes(p.latestOpinionatedReviews);
  const threads = nodes(p.reviewThreads).map(t => ({ ...t, comments: nodes(t.comments) }));
  const findings = new Map();
  function add(kind, root, thread, copilot) {
    if (!root || root.isMinimized !== false || !root.body?.trim() || generated(root.body) ||
        (kind === 'talk' && (/@copilot\b/i.test(root.body) || attestation(root))) ||
        !(root.author?.login === owner || (root.author?.login === reviewer && copilot === true))) return;
    if (!/^\d+$/.test(root.fullDatabaseId)) throw new Error('Missing finding identifier');
    const id = `${number}:${kind}:${root.fullDatabaseId}`;
    findings.set(id, { id, kind, root, thread, revision: root.updatedAt || '', body: root.body, path: root.path,
      line: !thread?.isOutdated && thread?.diffSide === 'RIGHT' ? root.line : null });
  }
  for (const t of threads) {
    const root = t.comments[0];
    if (t.isResolved === false && !['PENDING','DISMISSED'].includes(root?.pullRequestReview?.state)) {
      add('inline', root, t, root?.pullRequestReview?.isCopilotCodeReview);
    }
  }
  for (const c of comments) add('talk', c);
  for (const r of reviews) {
    if (needsTriage(r)) add('review', { ...r, body: reviewText(r),
      overview: r.isCopilotCodeReview && /^(?:## Pull request overview|<!-- ccr-overview-)/i.test(r.body.trim()) }, null, r.isCopilotCodeReview);
  }
  const jobs = await ctx.sql('SELECT id,generation FROM dispatch_jobs WHERE pr=? AND generation>0', number);
  const clarifications = new Map();
  for (const job of jobs) if (findings.has(job.id)) findings.get(job.id).id = findingKey(job);
  for (const [id, f] of findings) {
    const list = f.thread?.comments || comments;
    const questions = new Set();
    const replies = list.filter((c, i) => {
      if (c.author?.login !== owner || c.isMinimized) return false;
      if (generated(c.body)) {
        // Keep earlier answers bound to their origin even after an edit advances its generation.
        const key = c.body.match(/<!-- review-dispatch:v1 ask:([\w:]+) -->/)?.[1];
        if (key?.replace(/:r\d+$/, '') === id) questions.add(key);
        return false;
      }
      return f.thread ? i > 0 : questions.size && c.body.split(/[^a-z0-9:]+/i).some(key => questions.has(key));
    });
    if (replies.length) {
      f.revision = JSON.stringify([f.revision, ...replies.map(c => [c.fullDatabaseId, c.updatedAt])]);
      f.answer = replies.map(c => c.body).join('\n');
      f.answerId = replies.at(-1).fullDatabaseId;
      if (!f.thread) for (const c of replies) clarifications.set(`${number}:talk:${c.fullDatabaseId}`, id);
    }
  }
  for (const id of clarifications.keys()) findings.delete(id);
  return { ...p, linked, comments, reviews, opinions, threads, findings, clarifications };
}

export async function scan(ctx, p) {
  const items = [...p.findings].map(([id, f]) => [id, f.revision]);
  if (items.length) {
    await ctx.sql(`INSERT INTO dispatch_jobs(id,pr,created,due,revision)
      SELECT json_extract(value,'$[0]'),?,?,?,json_extract(value,'$[1]') FROM json_each(?) WHERE true
      ON CONFLICT(id) DO UPDATE SET state='queued',stage='new',progress='{}',created=excluded.created,
        due=excluded.due,revision=excluded.revision,generation=generation+1,attempts=0
      WHERE state='done' AND (revision<>excluded.revision OR stage IN ('resolved','gone'))`,
    p.number, ctx.now, ctx.now, JSON.stringify(items));
  }
  await ctx.sql(`UPDATE dispatch_jobs SET due=? WHERE pr=? AND state='queued' AND stage IN ('ask','ci','agent','fix')`,
    ctx.now, p.number);
}
