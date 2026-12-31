// Connects the games to the shared insights core without a static import: if the core is blocked,
// fails to load or tracking is off, every call sends nothing, never throws and the game keeps running.
const MAX_QUEUE = 32;
const ACTIVE_EVERY_MS = 10_000;

// The specifier stays a literal so the build gives it the same ?v= as the consent script's import:
// one core module per page, never a cached older copy.
export function createGameBridge(load = () => import('/assets/insights.js'), now = () => Date.now()) {
  let core = null;
  let failed = false;
  let loading = null;
  let lastActive = -Infinity;
  const queue = [];
  // Games whose current run the core accepted. Run boundaries (start, end) always reach the core: while
  // tracking is off it sends nothing and only notes which play is live, so if tracking is turned back on
  // it continues that play as a resumed run and discards the time in between. Progress and activity reach
  // the core only while tracking is on, and only for an accepted run, so nothing done while off is reported.
  const runs = new Map();

  function state(tracker) {
    try {
      return tracker.getInsightsState?.() ?? {};
    } catch {
      return {};
    }
  }

  // The page's consent script owns init(); until it runs, the core would drop game events.
  const started = tracker => Boolean(state(tracker).page);
  const tracking = () => state(core).status === 'on';

  // true when the core accepted the call, false when it declined, null when it threw.
  function invoke(name, args) {
    try {
      return core[name]?.(...args) === true;
    } catch {
      return null;
    }
  }

  // Decided when a call reaches the core (buffered calls replay through here too), not when the game made it.
  function forward(name, args) {
    const on = tracking();
    const game = args[0];
    if (name === 'startGame') {
      const result = invoke(name, args);
      // While tracking is on the core confirms an accepted start. While it is off the core returns false
      // even for a start it keeps, so there only a throw rejects the run.
      runs.set(game, on ? result === true : result !== null);
      return on && result === true;
    }
    if (name === 'endGame') {
      const live = runs.get(game) === true;
      runs.delete(game);
      return live && invoke(name, args) === true;
    }
    if (!on) return false;
    if (name === 'markActive') return [...runs.values()].includes(true) && invoke(name, args) === true;
    return runs.get(game) === true && invoke(name, args) === true;
  }

  function connect() {
    loading ??= Promise.resolve().then(load).then(module => {
      const tracker = module ?? {};
      let stop = null;
      const replay = () => {
        if (typeof stop === 'function') stop();
        core = tracker;
        for (const [name, args] of queue.splice(0)) forward(name, args);
      };
      if (typeof tracker.onInsightsChange !== 'function') return replay();
      stop = tracker.onInsightsChange(() => {
        if (!core && started(tracker)) replay();
      });
      if (started(tracker)) replay();
    }, () => {
      failed = true;
      queue.length = 0;
    });
    return loading;
  }

  function call(name, args) {
    if (core) return forward(name, args);
    if (!failed && queue.length < MAX_QUEUE) queue.push([name, args]);
    connect();
    return false;
  }

  return {
    ready: connect,
    startGame: (game, options) => call('startGame', [game, options]),
    gameMilestone: (game, id) => call('gameMilestone', [game, id]),
    endGame: (game, reason) => call('endGame', [game, reason]),
    markActive() {
      const at = now();
      if (at - lastActive < ACTIVE_EVERY_MS) return false;
      lastActive = at;
      return call('markActive', []);
    }
  };
}

const bridge = createGameBridge();
export const { startGame, gameMilestone, endGame, markActive } = bridge;

// One play from start to its single game_end. A restart after completion sends nothing more, and
// `completed` seeds a restored save that already finished so loading it again is not a new completion.
export function createRun(game, api = bridge) {
  let live = false;
  let completed = false;
  const end = reason => {
    if (!live) return false;
    live = false;
    return api.endGame(game, reason);
  };
  return {
    start(options, { completed: done = false } = {}) {
      live = true;
      completed = done === true;
      return api.startGame(game, options);
    },
    complete() {
      if (completed) return false;
      completed = true;
      return end('complete');
    },
    end,
    get live() { return live; }
  };
}

// Emits each newly reached milestone once; `seen` is seeded from restored progress so saves don't replay.
export function reportMilestones(game, seen, ids) {
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    gameMilestone(game, id);
  }
}

// The furthest funnel step among `ids` ('' when none), used to seed a restored run's drop-off point.
export function furthestStep(funnel, ids) {
  let best = '';
  for (const id of ids) if (funnel.indexOf(id) > funnel.indexOf(best)) best = id;
  return best;
}

// Passive play (cutscenes, tours) counts as activity, sampled on a slow timer while visible.
export function keepActiveWhile(isPlaying, every = ACTIVE_EVERY_MS) {
  const timer = setInterval(() => {
    try {
      if (document.visibilityState === 'visible' && isPlaying()) markActive();
    } catch { /* Never interrupt the game. */ }
  }, every);
  return () => clearInterval(timer);
}
