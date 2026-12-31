import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS } from '../sev1/scenario.js';
import { sev1Funnel, sev1Milestones } from '../sev1/milestones.js';
import { GATES } from '../sev2/curriculum.js';
import { sev2Funnel, sev2Milestones, sev2Mode, sev2WingFeature } from '../sev2/milestones.js';
import { createSfStory, advanceSfStory, SF_INTRO, SF_QUESTS } from '../fogsplit/sf-story.js';
import {
  FOGSPLIT_FEATURES, FOGSPLIT_FUNNEL, FOGSPLIT_INTERIORS, FOGSPLIT_MODES, fogdexRewardFeature, fogsplitMode, isGameplayInput, isResumedSfStory, sfStoryMilestones
} from '../fogsplit/milestones.js';
import { nightShiftCrewFeatures, nightShiftMilestones } from '../night-shift/milestones.js';
import { createGameBridge, createRun, furthestStep } from '../assets/game-bridge.js';
import { GAMES, GAME_END_REASONS, isMilestone, isMode } from '../assets/insights-catalog.js';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { versionTrackerModules } from '../scripts/build-site.mjs';

const kebab = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

test('SEV1 funnel follows every mission objective step in order', () => {
  const funnel = sev1Funnel(MISSIONS);
  assert.deepEqual(funnel, [
    'drive-in',
    'm1-see-the-pending', 'm1-read-the-journal', 'm1-ask-the-processor', 'm1-retry-same-key', 'm1-complete',
    'm2-read-the-gate-link', 'm2-check-the-cloud', 'm2-read-the-manifest', 'm2-do-the-math', 'm2-complete',
    'm3-unplug', 'm3-boot-trial', 'm3-money-trial', 'm3-complete'
  ]);
  assert.ok(funnel.every(id => kebab.test(id)));
});

test('SEV1 milestones derive from notebook unlocks and cleared missions only', () => {
  assert.deepEqual(sev1Milestones(MISSIONS, {}), []);
  const reached = sev1Milestones(MISSIONS, {
    started: true,
    notebook: new Set(['m1_pending_screens', 'm1_processor_has_c9', 'm1_conflict_409']),
    completedMissions: new Set(['m1_chai_100'])
  });
  assert.deepEqual(reached, ['drive-in', 'm1-see-the-pending', 'm1-ask-the-processor', 'm1-complete']);
});

test('SEV2 funnel follows the four gates in campaign order and maps every requirement', () => {
  const funnel = sev2Funnel(GATES);
  assert.deepEqual(funnel, [
    'citadel-entered', 'ide-opened', 'first-code-run',
    'rate-limiter-solved', 'atrium-deck-cleared', 'gate-1-open',
    'acid-lab-passed', 'ledger-solved', 'gate-2-open',
    'exchange-lab-passed', 'order-book-solved', 'gate-3-open',
    'dr-lab-passed', 'fraud-ring-solved', 'gate-4-open',
    'dossier-opened'
  ]);
  assert.ok(funnel.every(id => kebab.test(id)));
});

test('SEV2 milestones read progress sets, flag bonus work and never need code', () => {
  const reached = sev2Milestones(GATES, {
    entered: true, ideOpened: true, codeRuns: 2,
    solvedCoding: new Set(['py_rate_limiter', 'py_lru_ttl_cache']),
    clearedDecks: new Set(['deck_atrium']),
    passedLabs: new Set(), unlockedGates: new Set(['gate_1_perimeter'])
  });
  assert.deepEqual(reached, ['citadel-entered', 'ide-opened', 'first-code-run', 'rate-limiter-solved', 'atrium-deck-cleared', 'gate-1-open', 'bonus-challenge-solved']);
  assert.deepEqual(sev2Milestones(GATES, {}), []);
  assert.equal(sev2Mode('wing_2_pit'), 'nyc');
  assert.equal(sev2Mode('unknown'), 'pune');
  assert.equal(sev2WingFeature('wing_1_vault'), 'wing-sf');
  assert.equal(sev2WingFeature('wing_0_atrium'), null);
});

test('FOGSPLIT story milestones follow quest progress and the Fogdex badge', () => {
  assert.deepEqual(SF_QUESTS[SF_INTRO].steps.map(step => step.id), ['lark', 'tide-board', 'lark']);
  let state = createSfStory();
  assert.equal(isResumedSfStory(state), false);
  assert.deepEqual(sfStoryMilestones(state), []);
  state = advanceSfStory(state, { type: 'greet', id: 'lark' }).state;
  assert.deepEqual(sfStoryMilestones(state), ['lark-met']);
  assert.equal(isResumedSfStory(createSfStory(JSON.parse(JSON.stringify(state)))), true);
  state = advanceSfStory(state, { type: 'inspect', id: 'tide-board' }).state;
  state = advanceSfStory(state, { type: 'report', id: 'lark', answer: 1 }).state;
  assert.deepEqual(sfStoryMilestones(state), ['lark-met', 'tide-board-read', 'missing-fog-complete']);

  const done = Object.fromEntries(Object.entries(SF_QUESTS).map(([id, quest]) => [id, quest.steps.length]));
  const finished = { ...state, progress: done, fogdex: { ...state.fogdex, companions: ['mist-mantle'], badge: true } };
  assert.deepEqual(sfStoryMilestones(finished), [
    'lark-met', 'tide-board-read', 'missing-fog-complete', 'first-companion', 'ferry-badge', 'side-quest-complete', 'sf-chapter-complete'
  ]);
  assert.deepEqual(sfStoryMilestones({ ...finished, fogdex: { ...finished.fogdex, badge: false } }).includes('sf-chapter-complete'), false);

  // Fogdex records persist without any story progress, and restoring them resumes the play.
  const fresh = createSfStory();
  for (const record of [{ golf: 7 }, { cycling: 41_250 }, { surveyDay: 3, surveyCount: 1 }]) {
    const restored = createSfStory(JSON.parse(JSON.stringify({ ...fresh, fogdex: { ...fresh.fogdex, ...record } })));
    assert.equal(isResumedSfStory(restored), true, JSON.stringify(record));
  }
});

test('FOGSPLIT counts gameplay input, not links, the Insights control or prompt, or focus keys', () => {
  const inside = selector => ({ closest: query => query.split(',').some(part => part.trim() === selector) ? {} : null });
  const canvas = { closest: () => null };
  assert.equal(isGameplayInput({ type: 'pointerdown', target: canvas }), true);
  assert.equal(isGameplayInput({ type: 'keydown', key: 'w', target: canvas }), true);
  assert.equal(isGameplayInput({ type: 'wheel', target: null }), true);
  for (const selector of ['a[href]', '[data-insights-control]', '[data-insights-prompt]']) {
    assert.equal(isGameplayInput({ type: 'pointerdown', target: inside(selector) }), false, selector);
  }
  for (const key of ['Tab', 'Shift', 'Control', 'Alt', 'Meta']) assert.equal(isGameplayInput({ type: 'keydown', key, target: canvas }), false, key);
});

test('FOGSPLIT reward mapping keeps only allowlisted feature ids', () => {
  assert.equal(fogdexRewardFeature({ id: 'golf:6f1c2a', source: 'golf', amount: 6 }), 'golf-finished');
  assert.equal(fogdexRewardFeature({ id: 'cycling:x', source: 'cycling' }), 'cycling-finished');
  assert.equal(fogdexRewardFeature({ id: 'fogdex:companion:mist-mantle', source: 'fogdex' }), null);
  assert.equal(fogdexRewardFeature(undefined), null);
});

test('Night Shift milestones follow the case and crew seats map to features', () => {
  const totals = { exhibitsTotal: 3, handoversTotal: 2 };
  assert.deepEqual(nightShiftMilestones({}, totals), []);
  assert.deepEqual(nightShiftMilestones({ shiftStarted: true, investigating: true, exhibits: 1 }, totals),
    ['shift-started', 'investigation-begun', 'first-exhibit']);
  assert.deepEqual(nightShiftMilestones({ shiftStarted: true, investigating: true, exhibits: 3, handovers: 2, reportOpen: true, solved: true },
    totals).slice(-4), ['all-exhibits', 'all-handovers', 'report-opened', 'case-solved']);
  assert.deepEqual(nightShiftCrewFeatures({ a: 0, b: 0 }), []);
  assert.deepEqual(nightShiftCrewFeatures({ a: 1, b: 2, c: 0 }), ['crew-local-human', 'crew-unstaffed']);
});

test('catalog funnels mirror each game mapper in order and every emitted id is allowlisted', async () => {
  assert.deepEqual(GAMES.sev1.funnel, sev1Funnel(MISSIONS));
  assert.deepEqual(GAMES.sev2.funnel, sev2Funnel(GATES));
  assert.deepEqual(GAMES.fogsplit.funnel, FOGSPLIT_FUNNEL);
  assert.deepEqual([...GAMES.fogsplit.features].sort(), [...FOGSPLIT_FEATURES].sort());
  const all = { shiftStarted: true, investigating: true, exhibits: 1, handovers: 1, reportOpen: true, solved: true, followUp: true };
  assert.deepEqual(GAMES['night-shift'].funnel, nightShiftMilestones(all, { exhibitsTotal: 1, handoversTotal: 1 }));
  for (const mode of FOGSPLIT_MODES) assert.ok(isMode('fogsplit', fogsplitMode(mode)), mode);
  for (const wing of ['wing_0_atrium', 'wing_1_vault', 'wing_2_pit', 'wing_3_spire', 'wing_4_penthouse']) {
    assert.ok(isMode('sev2', sev2Mode(wing)), wing);
    const feature = sev2WingFeature(wing);
    if (feature) assert.ok(isMilestone('sev2', feature), feature);
  }

  const dynamic = {
    fogsplit: [...FOGSPLIT_MODES.map(mode => `city-${mode}`), ...FOGSPLIT_INTERIORS.map(id => `interior-${id}`),
      'golf-finished', 'cycling-finished', 'cycling-started'],
    sev2: ['bonus-challenge-solved', 'bonus-deck-cleared'],
    'night-shift': nightShiftCrewFeatures({ a: 1, b: 2 })
  };
  for (const [game, ids] of Object.entries(dynamic)) for (const id of ids) assert.ok(isMilestone(game, id), `${game}:${id}`);

  const sources = [
    ['sev1', ['sev1/app.js'], /sev1Feature\('([a-z0-9-]+)'\)/g, 15],
    ['sev2', ['sev2/app.js'], /sev2Feature\('([a-z0-9-]+)'\)/g, 10],
    ['night-shift', ['night-shift/game.js'], /feature\("([a-z0-9-]+)"\)/g, 6],
    ['fogsplit', ['fogsplit/app.js', 'fogsplit/sf-story-ui.js', 'fogsplit/sf-fogdex-ui.js', 'fogsplit/pune/people-ui.js', 'fogsplit/pune/credits-ui.js'],
      /(?:fogMilestone\(|gameMilestone\('fogsplit', )'([a-z0-9-]+)'\)/g, 12]
  ];
  for (const [game, files, pattern, minimum] of sources) {
    const text = (await Promise.all(files.map(file => readFile(new URL(`../${file}`, import.meta.url), 'utf8')))).join('\n');
    const ids = [...text.matchAll(pattern)].map(match => match[1]);
    assert.ok(new Set(ids).size >= minimum, `${game} glue ids found: ${ids.length}`);
    for (const id of ids) assert.ok(isMilestone(game, id), `${game}:${id} is not in the catalog`);
    for (const [, endGame, reason] of text.matchAll(/endGame\((?:'([a-z0-9-]+)'|GAME), ?['"]([a-z]+)['"]\)/g)) {
      assert.ok(GAME_END_REASONS.includes(reason), `${endGame ?? game}: ${reason}`);
    }
    for (const [, reason] of text.matchAll(/Run\.end\(['"]([a-z]+)['"]\)/g)) assert.ok(GAME_END_REASONS.includes(reason), `${game}: ${reason}`);
  }
});

test('game bridge replays calls in order once the core loads, then calls it directly', async () => {
  let resolve;
  let loads = 0;
  const pending = new Promise(done => { resolve = done; });
  const calls = [];
  const record = name => (...args) => { calls.push([name, ...args]); return true; };
  const bridge = createGameBridge(() => { loads++; return pending; });
  assert.equal(bridge.startGame('sev1', { mode: 'default' }), false, 'queued until the core loads');
  assert.equal(bridge.gameMilestone('sev1', 'drive-in'), false);
  resolve({
    getInsightsState: () => ({ page: '/sev1/', status: 'on' }),
    startGame: record('startGame'), gameMilestone: record('gameMilestone'), endGame: record('endGame'), markActive: record('markActive')
  });
  await bridge.ready();
  assert.deepEqual(calls, [['startGame', 'sev1', { mode: 'default' }], ['gameMilestone', 'sev1', 'drive-in']]);
  assert.equal(bridge.endGame('sev1', 'complete'), true);
  assert.deepEqual(calls.at(-1), ['endGame', 'sev1', 'complete']);
  assert.equal(loads, 1);
});

test('game bridge holds calls until the page consent script has started the tracker', async () => {
  const listeners = new Set();
  let page = '';
  const calls = [];
  const core = {
    getInsightsState: () => ({ page, status: 'on' }),
    onInsightsChange(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    startGame: (...args) => { calls.push(args); return true; }
  };
  const bridge = createGameBridge(async () => core);
  bridge.startGame('fogsplit', { mode: 'sf' });
  await bridge.ready();
  assert.equal(bridge.startGame('fogsplit', { mode: 'nyc' }), false, 'still buffered before init()');
  assert.deepEqual(calls, []);
  for (const listener of [...listeners]) listener({});
  assert.deepEqual(calls, [], 'a change before init() keeps buffering');
  page = '/fogsplit/';
  for (const listener of [...listeners]) listener({ page });
  assert.deepEqual(calls, [['fogsplit', { mode: 'sf' }], ['fogsplit', { mode: 'nyc' }]]);
  assert.equal(listeners.size, 0, 'unsubscribes once the buffered calls are replayed');
  assert.equal(bridge.startGame('fogsplit', { mode: 'pune' }), true);
});

test('game bridge pauses a run while tracking is off: its start and end reach the core, its progress does not', async () => {
  const listeners = new Set();
  let status = 'off';
  let time = 0;
  const calls = [];
  // Like the core, accepts every call but only reports one as sent while tracking is on.
  const record = name => (...args) => { calls.push([name, ...args]); return status === 'on'; };
  const core = {
    getInsightsState: () => ({ page: '/night-shift/', status }),
    onInsightsChange(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    startGame: record('startGame'), gameMilestone: record('gameMilestone'), endGame: record('endGame'), markActive: record('markActive')
  };
  const bridge = createGameBridge(async () => core, () => (time += 10_000));
  bridge.startGame('night-shift', { mode: 'case-001' });
  await bridge.ready();
  assert.equal(bridge.gameMilestone('night-shift', 'shift-started'), false);
  assert.equal(bridge.markActive(), false);
  assert.deepEqual(calls, [['startGame', 'night-shift', { mode: 'case-001' }]], 'the core keeps the live play but sends nothing for it');

  // Turning tracking on: the core itself continues that play as a resumed run.
  status = 'on';
  assert.equal(bridge.gameMilestone('night-shift', 'investigation-begun'), true);
  assert.equal(bridge.markActive(), true);
  status = 'off';
  assert.equal(bridge.gameMilestone('night-shift', 'first-exhibit'), false, 'progress while off is never forwarded');
  assert.equal(bridge.markActive(), false);
  assert.equal(bridge.endGame('night-shift', 'complete'), false, 'the end reaches the core, which sends nothing while off');
  status = 'on';
  assert.equal(bridge.markActive(), false, 'without a live run, passive activity is not forwarded');
  assert.equal(bridge.gameMilestone('night-shift', 'case-solved'), false, 'an ended run reports nothing more');
  assert.equal(bridge.endGame('night-shift', 'quit'), false, 'and never ends twice');
  assert.deepEqual(calls.slice(1), [
    ['gameMilestone', 'night-shift', 'investigation-begun'], ['markActive'], ['endGame', 'night-shift', 'complete']
  ]);
});

test('game bridge reports nothing for a run whose start the core rejected or threw on', async () => {
  let status = 'on';
  let time = 0;
  const calls = [];
  const record = name => (...args) => { calls.push([name, ...args]); return true; };
  const core = {
    getInsightsState: () => ({ page: '/sev2/', status }),
    startGame: () => false, gameMilestone: record('gameMilestone'), endGame: record('endGame'), markActive: record('markActive')
  };
  const bridge = createGameBridge(async () => core, () => (time += 10_000));
  await bridge.ready();
  assert.equal(bridge.startGame('sev2', { mode: 'unknown-wing' }), false);
  assert.equal(bridge.gameMilestone('sev2', 'citadel-entered'), false);
  assert.equal(bridge.markActive(), false);
  assert.equal(bridge.endGame('sev2', 'quit'), false, 'no orphan game_end for a rejected start');

  status = 'off';
  core.startGame = () => { throw new Error('boom'); };
  assert.equal(bridge.startGame('sev2', { mode: 'pune' }), false);
  status = 'on';
  assert.equal(bridge.gameMilestone('sev2', 'citadel-entered'), false);
  assert.equal(bridge.endGame('sev2', 'quit'), false);
  assert.deepEqual(calls, []);
});

test('game bridge drops everything when the core is blocked or throws, and caps its buffer', async () => {
  const on = () => ({ page: '/sev2/', status: 'on' });
  const blocked = createGameBridge(() => Promise.reject(new TypeError('blocked by client')));
  assert.equal(blocked.startGame('sev2', { mode: 'pune' }), false);
  await blocked.ready();
  assert.equal(blocked.gameMilestone('sev2', 'ide-opened'), false);
  assert.equal(blocked.endGame('sev2', 'quit'), false);

  const boom = () => { throw new Error('boom'); };
  const throwing = createGameBridge(async () => ({ getInsightsState: on, startGame: boom, gameMilestone: boom }));
  await throwing.ready();
  assert.equal(throwing.startGame('sev2', { mode: 'pune' }), false);
  assert.equal(throwing.gameMilestone('sev2', 'ide-opened'), false);
  assert.equal(throwing.endGame('sev2', 'quit'), false, 'missing core methods are a no-op');

  let resolve;
  const seen = [];
  const capped = createGameBridge(() => new Promise(done => { resolve = done; }));
  capped.startGame('fogsplit', { mode: 'sf' });
  for (let i = 0; i < 40; i++) capped.gameMilestone('fogsplit', `step-${i}`);
  await Promise.resolve();
  resolve({ getInsightsState: on, startGame: () => true, gameMilestone: (game, id) => seen.push(id) });
  await capped.ready();
  assert.equal(seen.length, 31, 'the start plus 31 milestones fill the 32-call buffer');
  assert.deepEqual(seen.slice(0, 2), ['step-0', 'step-1']);
});

test('game bridge throttles markActive and picks the furthest funnel step to seed a resumed run', async () => {
  let time = 0;
  let active = 0;
  const core = {
    getInsightsState: () => ({ page: '/sev2/', status: 'on' }), startGame: () => true, markActive: () => { active++; return true; }
  };
  const bridge = createGameBridge(async () => core, () => time);
  await bridge.ready();
  bridge.startGame('sev2', { mode: 'pune' });
  assert.equal(bridge.markActive(), true);
  time = 9_999;
  assert.equal(bridge.markActive(), false);
  time = 10_000;
  assert.equal(bridge.markActive(), true);
  assert.equal(active, 2);

  const funnel = GAMES.sev2.funnel;
  assert.equal(furthestStep(funnel, new Set(['citadel-entered', 'gate-1-open', 'bonus-deck-cleared'])), 'gate-1-open');
  assert.equal(furthestStep(funnel, []), '');
  assert.equal(furthestStep(funnel, ['bonus-deck-cleared']), '');
});

test('a game run ends once, completes once, and a finished save is not a new completion', () => {
  const calls = [];
  const api = {
    startGame: (game, options) => { calls.push(['start', game, options.resumed]); return true; },
    endGame: (game, reason) => { calls.push(['end', game, reason]); return true; }
  };
  const run = createRun('sev1', api);
  assert.equal(run.end('restart'), false, 'nothing to end before a run starts');
  run.start({ resumed: false });
  assert.equal(run.complete(), true);
  assert.equal(run.complete(), false, 'a second completion in the same run is ignored');
  assert.equal(run.end('restart'), false, 'a restart after completion sends no orphan game_end');
  assert.equal(run.live, false);

  run.start({ resumed: true }, { completed: true });
  assert.equal(run.complete(), false, 'loading a finished save is not a new completion');
  assert.equal(run.end('restart'), true, 'the resumed run is live, so a restart still ends it');

  run.start({ resumed: true }, { completed: true });
  run.start({ resumed: true });
  assert.equal(run.complete(), true, 'an earlier save completed again counts as a new completion');
  assert.deepEqual(calls, [
    ['start', 'sev1', false], ['end', 'sev1', 'complete'],
    ['start', 'sev1', true], ['end', 'sev1', 'restart'],
    ['start', 'sev1', true], ['start', 'sev1', true], ['end', 'sev1', 'complete']
  ]);
});

test('the built games load one versioned core and one versioned bridge per page', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'game-bridge-version-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const importers = [
    'fogsplit/app.js', 'fogsplit/milestones.js', 'fogsplit/sf-fogdex-ui.js', 'fogsplit/sf-story-ui.js',
    'night-shift/game.js', 'sev1/app.js', 'sev2/app.js'
  ];
  const sources = ['assets/game-bridge.js', 'assets/insights.js', 'assets/insights-consent.js', 'assets/insights-catalog.js', ...importers];
  for (const name of sources) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), await readFile(new URL('../' + name, import.meta.url)));
  }
  const version = await versionTrackerModules(dir);
  const out = name => readFile(join(dir, name), 'utf8');
  const resolved = async (name, pattern) => [...(await out(name)).matchAll(pattern)]
    .map(match => { const url = new URL(match[1], 'https://site.invalid/' + name); return url.pathname + url.search; });

  const core = `/assets/insights.js?v=${version}`;
  assert.deepEqual(await resolved('assets/insights-consent.js', /from '(\.\/insights\.js[^']*)'/g), [core]);
  assert.deepEqual(await resolved('assets/game-bridge.js', /import\('([^']+)'\)/g), [core], 'the bridge imports the consent script\'s core URL');
  for (const name of importers) {
    const urls = await resolved(name, /from ["']([^"']*game-bridge\.js[^"']*)["']/g);
    assert.ok(urls.length > 0, name);
    assert.deepEqual(new Set(urls), new Set([`/assets/game-bridge.js?v=${version}`]), name);
  }
});
