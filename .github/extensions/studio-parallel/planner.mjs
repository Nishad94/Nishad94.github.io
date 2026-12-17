import { availableParallelism } from 'node:os';

const areas = [
  ['scene', /\b(camera|touch|pinch|skyline|3d|rendering|shader|world\.js)\b/i, 'fogsplit/world.js'],
  ['transit', /\b(subway|metro|commutes?|carriage|riders?|q train)\b/i, 'fogsplit/subway.js, fogsplit/subway.css, fogsplit/carriage.js, tests/fogsplit-subway.test.mjs'],
  ['economy', /\b(ledger|fares?|stocks?|bids?|economy)\b/i, 'fogsplit/economy.js, tests/fogsplit-economy.test.mjs'],
  ['rooms', /\b(multiplayer|party chat|room sync|pings?)\b/i, 'fogsplit/multiplayer.js, tests/fogsplit-party.test.mjs'],
  ['studio', /\b(studio|catalog|agent hub|node factory|sentinel admin)\b/i, 'studio/app.js, studio/index.html, studio/styles.css'],
  ['history', /\b(timeline|snapshots?|history feed|release history)\b/i, 'studio/history.js, studio/history.css, studio/timeline.js, scripts/studio-history.mjs, tests/studio-plan-stream.test.mjs'],
  ['worker', /\b(cloudflare|durable object|sev1-ai-worker)\b/i, 'worker/sev1-ai-worker.js, tests/sev1-ai-worker.test.mjs'],
  ['docs', /\b(readme|documentation|docs)\b/i, 'README.md']
];

export function planPrompt(prompt, cpus = availableParallelism()) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('A prompt is required.');
  const ordered = /\b(after|before|depends? on|first|then|sequentially|one at a time|do not parallelize)\b/i.test(prompt);
  const lanes = areas.filter(([, matches]) => matches.test(prompt)).map(([name, , files]) => ({ name, files }));
  const concurrency = Math.min(lanes.length, ordered ? 1 : Math.max(1, cpus));
  return { lanes, concurrency, ordered, release: 'Coordinator only; staging is local, production requires explicit approval.' };
}

export async function runLanes(ctx) {
  ctx.phase('Split');
  const { prompt } = ctx.args;
  const { lanes, concurrency, ordered } = planPrompt(prompt);
  if (ordered || concurrency < 2) return { status: 'coordinator-only', lanes };
  ctx.phase('Work');
  const results = [];
  for (let i = 0; i < lanes.length; i += concurrency) {
    const wave = lanes.slice(i, i + concurrency);
    const output = await ctx.parallel(wave.map(lane => () => ctx.agent(
      `User request: ${JSON.stringify(prompt)}\nHandle only the ${lane.name} portion. ` +
      `Exclusive edit scope: ${lane.files}. Do not touch shared files, deploy, spend money, spawn more agents, stage or commit. ` +
      'Respect request boundaries including read-only or plan-only. If dependent on another unit, report the dependency instead of guessing. ' +
      'Use at most 12 tool calls. Report changes, focused checks and any handoff needed.',
      { label: `studio:${lane.name}` }
    )));
    output.forEach((report, j) => results.push({ lane: wave[j].name, report }));
  }
  ctx.phase('Handoff');
  return { status: results.some(r => !r.report) ? 'incomplete' : 'review-required', results };
}
