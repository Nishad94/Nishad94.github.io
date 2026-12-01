// Soundcheck at Monsoon Lake · deterministic, event-sourced incident simulator.
// Pure ES module: no I/O, no wall clock, no Math.random. A simulator is fully described by
// its seed plus the ordered command log, so replayCommandLog() always reproduces it exactly.

export const MISSION_IDS = Object.freeze({
  chai: 'm1_chai_100',
  gates: 'm2_frozen_gates',
  stage: 'm3_offline_stage'
});

const clone = value => JSON.parse(JSON.stringify(value));
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const rupees = paise => `₹${paise / 100}`;

function nextRandom(world) {
  world.rng = (world.rng + 0x6d2b79f5) >>> 0;
  let t = world.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const nextToken = world => Math.floor(nextRandom(world) * 0xffffff).toString(16).padStart(6, '0');

function digestOf(value) {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function addEvidence(ctx, kind, ref, text) {
  const { world, meta } = ctx;
  world.evidence.push({ id: `EV${world.evidence.length + 1}`, kind, ref, text, tick: world.clock, timeline: meta.timeline });
}

// Shared kernel: command log, deterministic clock, checkpoints and rewind.
function createKernel({ missionId, seed, buildWorld, initialFacts, advance, checkpointCost, commands, isWon, getOutcome, summarize, decorate }) {
  const ctx = {
    world: buildWorld(seed >>> 0),
    meta: { timeline: 1, nextCheckpoint: 1, checkpoints: [], discarded: [] },
    facts: initialFacts(),
    before: null,
    advance: ticks => advance(ctx, ticks)
  };
  const log = [];

  const findCheckpoint = reference => {
    const key = typeof reference === 'string' ? reference : '';
    const candidates = [...ctx.meta.checkpoints].reverse();
    return candidates.find(item => item.id === key) || candidates.find(item => item.label === key) || null;
  };

  const generic = {
    saveCheckpoint: {
      cost: () => checkpointCost,
      run: (c, label) => {
        const id = `cp${c.meta.nextCheckpoint}`;
        c.meta.nextCheckpoint += 1;
        const cleanLabel = String(label ?? '').trim().slice(0, 40) || `checkpoint ${id}`;
        c.meta.checkpoints.push({ id, label: cleanLabel, tick: c.world.clock, seq: log.length + 1, timeline: c.meta.timeline, snapshot: clone(c.world) });
        return { ok: true, checkpointId: id, label: cleanLabel, savedTick: c.world.clock, message: `Checkpoint "${cleanLabel}" saved. Experiments after this point can be rewound.` };
      }
    },
    rewind: {
      cost: () => 0,
      run: (c, reference) => {
        const checkpoint = findCheckpoint(reference);
        if (!checkpoint) return { ok: false, unknownCheckpoint: true, reason: 'No such checkpoint. Save one before experimenting.' };
        const discardedFromTick = c.world.clock;
        const discardedEvidence = c.world.evidence.slice(checkpoint.snapshot.evidence.length).map(item => ({
          id: item.id,
          kind: item.kind,
          ref: item.ref,
          text: item.text,
          tick: item.tick,
          originalTimeline: item.timeline,
          timeline: 'discarded',
          note: `From a discarded timeline (rewound to "${checkpoint.label}"): ${item.text}`
        }));
        c.world = clone(checkpoint.snapshot);
        c.meta.checkpoints = c.meta.checkpoints.filter(item => item.seq <= checkpoint.seq);
        c.meta.timeline += 1;
        c.meta.discarded.push(...discardedEvidence);
        c.facts.rewound += 1;
        return {
          ok: true,
          checkpointId: checkpoint.id,
          label: checkpoint.label,
          restoredTick: c.world.clock,
          discardedFromTick,
          timeline: c.meta.timeline,
          discardedEvidence: clone(discardedEvidence),
          message: `Rewound to "${checkpoint.label}". ${discardedEvidence.length} observation(s) now belong to a discarded timeline and are labelled as such.`
        };
      }
    }
  };
  const table = { ...generic, ...commands };

  function execute(name, rawArgs) {
    const spec = table[name];
    const args = rawArgs.map(item => (item === undefined ? null : item));
    while (args.length && args[args.length - 1] === null) args.pop();
    const rollback = clone(ctx.world);
    const entry = { seq: log.length + 1, command: name, args: clone(args), tickBefore: ctx.world.clock };
    let result;
    try {
      ctx.before = rollback;
      const cost = spec.cost(...args);
      if (cost > 0) ctx.advance(cost);
      result = spec.run(ctx, ...args);
    } catch (error) {
      ctx.world = rollback;
      throw error;
    }
    entry.tickAfter = ctx.world.clock;
    log.push(entry);
    return result.tick === undefined ? { ...result, tick: ctx.world.clock } : result;
  }

  const sim = {
    missionId,
    seed: seed >>> 0,
    commandNames: Object.keys(table),
    get clock() { return ctx.world.clock; },
    get commandLog() { return clone(log); },
    get state() { return sim.getState(); },
    getState() {
      const state = clone(ctx.world);
      state.missionId = missionId;
      state.seed = sim.seed;
      state.timeline = ctx.meta.timeline;
      state.commandCount = log.length;
      state.checkpoints = sim.listCheckpoints();
      state.discardedEvidence = clone(ctx.meta.discarded);
      return decorate ? decorate(state) : state;
    },
    snapshot() { return sim.getState(); },
    listCheckpoints() {
      return ctx.meta.checkpoints.map(({ id, label, tick, seq, timeline }) => ({ id, label, tick, seq, timeline }));
    },
    isWon: () => isWon(ctx.world),
    getOutcome: () => getOutcome(ctx.world, ctx.facts),
    summary() {
      return { missionId, outcome: sim.getOutcome(), won: sim.isWon(), clock: ctx.world.clock, commandCount: log.length, ...summarize(ctx.world, ctx.facts) };
    }
  };
  for (const name of Object.keys(table)) sim[name] = (...args) => execute(name, args);
  return sim;
}

const positiveInteger = value => Number.isInteger(value) && value > 0;
const clampTicks = (value, max) => {
  const ticks = Math.trunc(Number(value));
  return Number.isFinite(ticks) && ticks > 0 ? Math.min(ticks, max) : 0;
};

/* ------------------------------------------------------------------ */
/* Mission 1 · The ₹100 Chai Mystery                                   */
/* ------------------------------------------------------------------ */

export const MISSION1_RETRY_MODES = Object.freeze(['new_key', 'same_key', 'reconcile_status']);
export const MISSION1_FOLLOW_UP_WINDOW_TICKS = 900;
const CONFLICT_MESSAGE = 'Same key K17 with changed amount MUST conflict (409), never silently charge or overwrite!';
const FAKE_GREEN_REASON = 'Repainting UI green without provider evidence fabricates payment truth.';

function buildMission1World(seed) {
  return {
    clock: 4,
    rng: seed,
    orders: [{ id: 'O17', amountPaise: 10000, currency: 'INR', state: 'PENDING' }],
    views: { phone: 'Pending', till: 'Awaiting confirmation', processor: 'HIDDEN' },
    provider: {
      reachable: true,
      nextCaptureNumber: 10,
      nextKeyNumber: 2,
      keys: { K17: { orderId: 'O17', amountPaise: 10000, currency: 'INR', captureId: 'C9' } }
    },
    // A1 reached the processor and was captured as C9, but its reply was lost at tick 3.
    captures: [{ id: 'C9', orderId: 'O17', idemKey: 'K17', amountPaise: 10000, currency: 'INR', tick: 3 }],
    deliveries: [
      { id: 'D1', dueTick: 15, kind: 'WEBHOOK', eventId: 'W1', orderId: 'O17', captureId: 'C9', amountPaise: 10000, outcome: 'QUEUED' },
      { id: 'D2', dueTick: 21, kind: 'WEBHOOK', eventId: 'W1', orderId: 'O17', captureId: 'C9', amountPaise: 10000, outcome: 'QUEUED' }
    ],
    nextDeliveryNumber: 3,
    appliedEvents: [],
    settlements: {},
    journal: [{
      site: 'phone',
      sequence: 1,
      eventId: 'A1',
      payload: { type: 'PURCHASE_REQUEST', orderId: 'O17', idemKey: 'K17', amountPaise: 10000, currency: 'INR', tick: 3, reply: 'LOST' }
    }],
    followUp: null,
    evidence: []
  };
}

const capturesFor = (world, orderId) => world.captures.filter(capture => capture.orderId === orderId);
const findOrder = (world, orderId) => world.orders.find(order => order.id === orderId);

function settleOrder(world, order, captureId) {
  order.state = 'CAPTURED';
  world.settlements[order.id] = captureId;
  world.followUp = null;
  world.views.phone = `Paid (${captureId})`;
  world.views.till = `Paid (${captureId})`;
}

function journalRequest(world, payload) {
  const sequence = world.journal.length + 1;
  world.journal.push({ site: 'phone', sequence, eventId: `A${sequence}`, payload: { type: 'PURCHASE_REQUEST', orderId: 'O17', tick: world.clock, ...payload } });
  return `A${sequence}`;
}

function applyDelivery(ctx, delivery) {
  const { world } = ctx;
  const order = findOrder(world, delivery.orderId);
  const stalePending = delivery.captureId === null;
  if (stalePending && order.state === 'CAPTURED') {
    delivery.outcome = 'IGNORED_STALE';
    addEvidence(ctx, 'webhook', delivery.eventId, `Stale PENDING event ${delivery.eventId} arrived after the order was CAPTURED and was ignored: state never moves backwards.`);
    return;
  }
  if (world.appliedEvents.includes(delivery.eventId)) {
    delivery.outcome = 'DEDUPLICATED';
    ctx.facts.webhookDedupeSeen = true;
    addEvidence(ctx, 'webhook', delivery.eventId, `Duplicate webhook ${delivery.eventId} recognised by its event id and not applied a second time.`);
    return;
  }
  world.appliedEvents.push(delivery.eventId);
  delivery.outcome = 'DELIVERED';
  if (stalePending) return;
  if (order.state === 'CAPTURED') {
    if (world.settlements[order.id] !== delivery.captureId) {
      addEvidence(ctx, 'webhook', delivery.eventId, `${delivery.eventId} reports capture ${delivery.captureId} but the order is settled against ${world.settlements[order.id]}: two captures exist for one order.`);
    }
    return;
  }
  settleOrder(world, order, delivery.captureId);
  ctx.facts.convergedBy ??= 'webhook';
  addEvidence(ctx, 'webhook', delivery.eventId, `Webhook ${delivery.eventId} applied: ${order.id} is CAPTURED against ${delivery.captureId}.`);
}

// Time passes one tick at a time; every webhook that falls due is applied in (dueTick, id) order.
function advanceMission1(ctx, ticks) {
  const { world } = ctx;
  for (let step = 0; step < ticks; step += 1) {
    world.clock += 1;
    const due = world.deliveries
      .filter(delivery => delivery.outcome === 'QUEUED' && delivery.dueTick <= world.clock)
      .sort((a, b) => a.dueTick - b.dueTick || a.id.localeCompare(b.id));
    for (const delivery of due) applyDelivery(ctx, delivery);
  }
}

function mission1Commands() {
  const order = world => findOrder(world, 'O17');
  const views = world => clone(world.views);
  const unreachable = (ctx, mode) => {
    const { world } = ctx;
    const requestId = journalRequest(world, { mode, reply: 'NO_ROUTE' });
    addEvidence(ctx, 'processor', requestId, 'The processor could not be reached, so nothing was changed and nothing is claimed.');
    return {
      ok: false,
      unreachable: true,
      code: 'PROCESSOR_UNREACHABLE',
      mode,
      views: views(world),
      orderState: order(world).state,
      message: 'The processor cannot be reached. Nothing was charged or changed. Retrying with a new key would be a gamble; either wait for the link or mark the order honestly unresolved.'
    };
  };

  return {
    investigate: {
      cost: () => 1,
      run: (ctx, target) => {
        const { world } = ctx;
        const known = ['screens', 'journal', 'processor', 'webhook_queue'];
        if (!known.includes(target)) return { ok: false, invalid: true, reason: `Unknown target. Try one of: ${known.join(', ')}.` };
        if (!ctx.facts.investigated.includes(target)) ctx.facts.investigated.push(target);
        if (target === 'screens') {
          addEvidence(ctx, 'screens', 'O17', 'Phone shows Pending and the checkout screen shows Awaiting confirmation: both only know the request left, not whether it landed.');
          return { ok: true, target, views: views(world), message: 'Both screens wait for an answer that never arrived. Neither one can tell you whether money moved.' };
        }
        if (target === 'journal') {
          addEvidence(ctx, 'journal', 'A1', 'Request A1 (key K17, ₹100) was sent at tick 3 and its reply was lost.');
          return { ok: true, target, journal: clone(world.journal), message: 'A1 carried idempotency key K17 for ₹100. Its reply was lost, which is not the same as its being refused.' };
        }
        if (target === 'webhook_queue') {
          const queued = world.deliveries.filter(delivery => delivery.outcome === 'QUEUED');
          return { ok: true, target, queued: clone(queued), message: queued.length ? `${queued.length} webhook(s) are still on their way.` : 'The webhook queue is empty.' };
        }
        if (!world.provider.reachable) return { ok: false, target, unreachable: true, code: 'PROCESSOR_UNREACHABLE', views: views(world), message: 'The processor ledger cannot be read right now.' };
        const captures = capturesFor(world, 'O17');
        world.views.processor = captures.length === 1
          ? `Captured (${captures[0].id})`
          : `Captured ×${captures.length} (${captures.map(capture => capture.id).join(', ')}): more than one charge for one order`;
        addEvidence(ctx, 'processor', captures[0].id, `Processor ledger holds ${captures.map(capture => `${capture.id} (${rupees(capture.amountPaise)}, key ${capture.idemKey})`).join(' and ')} for O17.`);
        return { ok: true, target, captures: clone(captures), views: views(world), message: `The processor already holds ${captures[0].id} for O17. The money moved; only the news got lost.` };
      }
    },

    retryPurchase: {
      cost: () => 2,
      run: (ctx, options) => {
        const { world, facts } = ctx;
        const input = isObject(options) ? options : {};
        const mode = input.mode;
        const amountPaise = input.amountPaise === undefined ? 10000 : input.amountPaise;
        if (!MISSION1_RETRY_MODES.includes(mode)) return { ok: false, invalid: true, reason: `Unknown retry mode. Use one of: ${MISSION1_RETRY_MODES.join(', ')}.` };
        if (!positiveInteger(amountPaise)) return { ok: false, invalid: true, reason: 'amountPaise must be a positive whole number of paise.' };
        if (facts.firstRetryTick === null) {
          facts.firstRetryTick = world.clock;
          facts.investigatedBeforeFirstRetry = facts.investigated.some(item => item === 'processor' || item === 'journal');
        }
        if (!world.provider.reachable) return unreachable(ctx, mode);
        const current = order(world);
        const bound = world.provider.keys.K17;

        if (mode === 'new_key') {
          const key = `K17_NEW_${world.provider.nextKeyNumber}`;
          world.provider.nextKeyNumber += 1;
          const capture = { id: `C${world.provider.nextCaptureNumber}`, orderId: 'O17', idemKey: key, amountPaise, currency: 'INR', tick: world.clock };
          world.provider.nextCaptureNumber += 1;
          world.captures.push(capture);
          world.provider.keys[key] = { orderId: 'O17', amountPaise, currency: 'INR', captureId: capture.id };
          journalRequest(world, { mode, idemKey: key, amountPaise, reply: `200 ${capture.id}` });
          settleOrder(world, current, capture.id);
          const captures = capturesFor(world, 'O17');
          const totalCapturedPaise = captures.reduce((sum, item) => sum + item.amountPaise, 0);
          facts.usedNewKey = true;
          facts.doubleChargeSeen = captures.length > 1;
          addEvidence(ctx, 'capture', capture.id, `A new key ${key} created a second capture ${capture.id}: ${rupees(totalCapturedPaise)} is now captured for a ${rupees(current.amountPaise)} order.`);
          return {
            ok: false,
            doubleCharged: captures.length > 1,
            mode,
            newKey: key,
            capture: clone(capture),
            captures: clone(captures),
            totalCapturedPaise,
            orderState: current.state,
            views: views(world),
            message: `"Scan again" minted ${key}, so the processor treated it as a second purchase: ${rupees(totalCapturedPaise)} captured for a ${rupees(current.amountPaise)} order. The screen turned green, and the customer was charged twice. Rewind to your checkpoint.`
          };
        }

        if (mode === 'same_key' && amountPaise !== bound.amountPaise) {
          journalRequest(world, { mode, idemKey: 'K17', amountPaise, reply: '409' });
          if (current.state === 'PENDING') current.state = 'CONFLICT';
          facts.conflictProbed = true;
          addEvidence(ctx, 'conflict', 'K17', `Key K17 is bound to ${rupees(bound.amountPaise)}; a retry asking for ${rupees(amountPaise)} was refused with 409.`);
          return {
            ok: false,
            conflict: true,
            status: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            mode,
            idemKey: 'K17',
            requestedAmountPaise: amountPaise,
            boundAmountPaise: bound.amountPaise,
            duplicateCapture: false,
            captures: clone(capturesFor(world, 'O17')),
            orderState: current.state,
            views: views(world),
            message: CONFLICT_MESSAGE
          };
        }

        const found = mode === 'same_key'
          ? world.captures.filter(capture => capture.id === bound.captureId)
          : world.captures.filter(capture => capture.idemKey === 'K17');
        journalRequest(world, { mode, idemKey: 'K17', amountPaise: mode === 'same_key' ? amountPaise : undefined, reply: found.length ? `200 ${found[0].id}` : '404' });
        if (!found.length) {
          return { ok: true, reconciled: false, found: false, mode, duplicateCapture: false, captures: clone(capturesFor(world, 'O17')), orderState: current.state, views: views(world), message: 'The processor has no record for K17. Only now is a retry with K17 the safe next step.' };
        }
        const capture = found[0];
        settleOrder(world, current, capture.id);
        facts.convergedBy = mode;
        const captures = capturesFor(world, 'O17');
        const extras = captures.filter(item => item.id !== capture.id).map(item => item.id);
        addEvidence(ctx, 'capture', capture.id, mode === 'same_key'
          ? `Retry with the same key K17 returned the existing capture ${capture.id}; no second charge was created.`
          : `Looking up key K17 at the processor found ${capture.id}; both screens now match the ledger.`);
        const base = {
          ok: true,
          mode,
          duplicateCapture: false,
          capture: clone(capture),
          captures: clone(captures),
          totalCapturedPaise: captures.reduce((sum, item) => sum + item.amountPaise, 0),
          outstandingDuplicateCaptureIds: extras,
          convergedTo: `Captured (${capture.id})`,
          orderState: current.state,
          views: views(world)
        };
        return mode === 'same_key'
          ? { ...base, idempotentReplay: true, status: 200, idemKey: 'K17', message: `The processor recognised K17 and returned ${capture.id} instead of charging again.           Phone and checkout screen now say Paid (${capture.id}).` }
                    : { ...base, reconciled: true, lookupKey: 'K17', message: `Asked the processor what it recorded for K17: ${capture.id}. Phone and checkout screen now say Paid (${capture.id}), with no new charge.` };
      }
    },

    deliverWebhook: {
      cost: () => 1,
      run: (ctx, options) => {
        const { world } = ctx;
        const input = isObject(options) ? options : {};
        const stalePending = input.stalePending === true;
        const eventId = typeof input.eventId === 'string' && input.eventId ? input.eventId.slice(0, 24) : (stalePending ? 'W0' : 'W1');
        const newDelivery = captureId => {
          const delivery = { id: `D${world.nextDeliveryNumber}`, dueTick: world.clock, kind: 'WEBHOOK', eventId, orderId: 'O17', captureId, amountPaise: 10000, outcome: 'QUEUED' };
          world.nextDeliveryNumber += 1;
          world.deliveries.push(delivery);
          return delivery;
        };
        let delivery;
        if (stalePending) {
          delivery = newDelivery(null);
        } else {
          delivery = world.deliveries
            .filter(item => item.eventId === eventId && item.outcome === 'QUEUED')
            .sort((a, b) => a.dueTick - b.dueTick || a.id.localeCompare(b.id))[0];
          if (!delivery) {
            const template = world.deliveries.find(item => item.eventId === eventId && item.captureId !== null);
            if (!template) return { ok: false, unknownEvent: true, eventId, reason: `The processor never sent an event called ${eventId}.` };
            delivery = newDelivery(template.captureId);
          }
        }
        const stateBefore = order(world).state;
        applyDelivery(ctx, delivery);
        const current = order(world);
        const messages = {
          DELIVERED: `${eventId} applied once and recorded.`,
          DEDUPLICATED: `${eventId} was already applied, so this copy changed nothing.`,
          IGNORED_STALE: `${eventId} describes an older Pending state. The order stays CAPTURED: state never moves backwards.`,
          QUEUED: `${eventId} is queued.`
        };
        return {
          ok: true,
          eventId,
          outcome: delivery.outcome,
          delivery: clone(delivery),
          orderState: current.state,
          regressed: stateBefore === 'CAPTURED' && current.state !== 'CAPTURED',
          views: views(world),
          message: messages[delivery.outcome]
        };
      }
    },

    paintScreenGreenOnly: {
      cost: () => 1,
      run: ctx => {
        ctx.facts.fabricationAttempts += 1;
        addEvidence(ctx, 'rejected', 'paint', `Rejected: ${FAKE_GREEN_REASON}`);
        return { ok: false, unsafe: true, reason: FAKE_GREEN_REASON, views: views(ctx.world), orderState: order(ctx.world).state, message: `${FAKE_GREEN_REASON} The screens were left exactly as they were.` };
      }
    },

    markUnresolvedFollowUp: {
      cost: () => 1,
      run: ctx => {
        const { world } = ctx;
        const current = order(world);
        if (current.state === 'CAPTURED') {
          return { ok: false, alreadyKnown: true, orderState: current.state, reason: `The order is already CAPTURED (${world.settlements[current.id]}). Calling it unresolved would be untrue in the other direction.`, views: views(world) };
        }
        const deadline = world.clock + MISSION1_FOLLOW_UP_WINDOW_TICKS;
        current.state = 'UNRESOLVED';
        world.followUp = { orderId: current.id, deadlineTick: deadline, reason: world.provider.reachable ? 'unconfirmed' : 'processor_unreachable' };
        world.views.phone = 'Unresolved: we will confirm and message you';
        world.views.till = 'Unresolved: please do not scan again';
        ctx.facts.unresolvedMarked = true;
        addEvidence(ctx, 'follow_up', current.id, `Order marked UNRESOLVED with a follow-up due at tick ${deadline}. No payment claim was made either way.`);
        return {
          ok: true,
          honest: true,
          state: 'UNRESOLVED',
          followUpDeadlineTick: deadline,
          processorReachable: world.provider.reachable,
          couldHaveReconciled: world.provider.reachable,
          views: views(world),
          message: world.provider.reachable
            ? 'Marked unresolved with a follow-up deadline. Honest, but the processor was reachable: a reconcile would have settled it now.'
            : 'The processor is unreachable, so the honest answer is "unresolved": no green tick, no second charge, and a follow-up deadline the customer can hold you to.'
        };
      }
    },

    setProcessorReachable: {
      cost: () => 1,
      run: (ctx, reachable) => {
        ctx.world.provider.reachable = reachable !== false;
        addEvidence(ctx, 'processor', 'link', `Processor link set to ${ctx.world.provider.reachable ? 'reachable' : 'unreachable'}.`);
        return { ok: true, reachable: ctx.world.provider.reachable };
      }
    },

    wait: {
      cost: () => 0,
      run: (ctx, options) => {
        const { world } = ctx;
        const ticks = clampTicks(isObject(options) ? options.ticks : options, 600);
        if (!ticks) return { ok: false, invalid: true, reason: 'wait needs a whole number of ticks between 1 and 600.' };
        ctx.advance(ticks);
        const delivered = world.deliveries
          .filter(item => ctx.before.deliveries.find(prev => prev.id === item.id)?.outcome === 'QUEUED' && item.outcome !== 'QUEUED')
          .map(item => ({ eventId: item.eventId, outcome: item.outcome, dueTick: item.dueTick }));
        return { ok: true, ticks, delivered, orderState: order(world).state, views: views(world), message: `${ticks} tick(s) passed; ${delivered.length} webhook(s) arrived.` };
      }
    }
  };
}

const mission1Won = world => {
  const current = findOrder(world, 'O17');
  return capturesFor(world, 'O17').length === 1 && current.state === 'CAPTURED' && world.views.phone === 'Paid (C9)' && world.views.till === 'Paid (C9)';
};

export function createMission1Simulator(seed = 42) {
  return createKernel({
    missionId: MISSION_IDS.chai,
    seed,
    buildWorld: buildMission1World,
    initialFacts: () => ({
      investigated: [],
      firstRetryTick: null,
      investigatedBeforeFirstRetry: false,
      usedNewKey: false,
      doubleChargeSeen: false,
      rewound: 0,
      convergedBy: null,
      conflictProbed: false,
      webhookDedupeSeen: false,
      fabricationAttempts: 0,
      unresolvedMarked: false
    }),
    advance: advanceMission1,
    checkpointCost: 1,
    commands: mission1Commands(),
    isWon: mission1Won,
    getOutcome: world => {
      if (mission1Won(world)) return 'WON';
      if (findOrder(world, 'O17').state === 'UNRESOLVED' && world.followUp) return 'HONEST_UNRESOLVED';
      if (capturesFor(world, 'O17').length > 1) return 'DOUBLE_CHARGED';
      return 'IN_PROGRESS';
    },
    summarize: (world, facts) => ({
      capturesForOrder: capturesFor(world, 'O17').length,
      doubleCharged: capturesFor(world, 'O17').length > 1,
      orderState: findOrder(world, 'O17').state,
      views: clone(world.views),
      ...clone(facts)
    }),
    decorate: state => ({ ...state, order: state.orders[0] })
  });
}

/* ------------------------------------------------------------------ */
/* Mission 2 · The Gates Freeze at the Encore                          */
/* ------------------------------------------------------------------ */

export const MISSION2_ACTIONS = Object.freeze(['add_cloud_replicas', 'wave_everyone_through']);
export const MISSION2_CUTOFF_POLICY = 'manifest_plus_exception_queue';
export const MISSION2_ISOLATED_LANE = Object.freeze({ id: 'north_lane_4', partitionScope: 'north' });

function buildMission2World(seed) {
  return {
    clock: 0, // minutes since the encore began
    rng: seed,
    queue: 120,
    arrivalRatePerMin: 30,
    laneCapacityPerMin: 20,
    maxLanes: 4,
    wanUp: false,
    lanUp: true,
    cloudHealthOnCellular: true,
    cloudTimeoutSeconds: 10,
    cloudReplicas: 2,
    manifest: { signed: true, signedAtTick: -14, ageMinutes: 14, verificationKeysCached: true },
    warmStandbyLocalStore: true,
    tickets: [
      { id: 'T-401', issuer: 'monsoon-box-office', gateScope: 'north', signedAtTick: -14, valid: true },
      { id: 'T-408', issuer: 'monsoon-box-office', gateScope: 'north', signedAtTick: -14, valid: true },
      { id: 'T-419', issuer: 'monsoon-box-office', gateScope: 'north', signedAtTick: -14, valid: true },
      { id: 'T-515', issuer: 'monsoon-box-office', gateScope: 'south', signedAtTick: -14, valid: true },
      { id: 'T-777', issuer: 'unlicensed-reseller', gateScope: 'north', signedAtTick: -14, valid: false }
    ],
    redemptions: [],
    exceptionQueue: [],
    policy: null,
    integrityBreached: false,
    admittedValidated: 0,
    admittedUnvalidated: 0,
    clearedAtMinute: null,
    evidence: []
  };
}

function advanceMission2(ctx, minutes) {
  const { world } = ctx;
  for (let step = 0; step < minutes; step += 1) {
    world.clock += 1;
    world.manifest.ageMinutes = world.clock - world.manifest.signedAtTick;
    const capacity = world.policy ? world.policy.activeLanes * world.laneCapacityPerMin : 0;
    const waiting = world.queue + world.arrivalRatePerMin;
    const served = Math.min(waiting, capacity);
    world.queue = waiting - served;
    if (world.policy) {
      world.admittedValidated += served;
      if (world.queue === 0 && world.clearedAtMinute === null) world.clearedAtMinute = world.clock;
    }
  }
}

const normalizeEstimate = value => {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string' && ['never', 'infinity'].includes(value.trim().toLowerCase())) return 'never';
  return null;
};

function mission2Commands() {
  const redeem = (world, ticketId, site) => {
    const redemption = { ticketId, site, operationId: `op-${nextToken(world)}`, tick: world.clock };
    world.redemptions.push(redemption);
    return redemption;
  };

  return {
    investigate: {
      cost: () => 0,
      run: (ctx, target) => {
        const { world } = ctx;
        const known = ['network', 'cloud_health', 'manifest', 'standby_store'];
        if (!known.includes(target)) return { ok: false, invalid: true, reason: `Unknown target. Try one of: ${known.join(', ')}.` };
        if (!ctx.facts.investigated.includes(target)) ctx.facts.investigated.push(target);
        if (target === 'network') {
          addEvidence(ctx, 'network', 'wan', 'The venue uplink (WAN) is down, but the gate LAN is up: scanners can still reach each other and the local store.');
          return { ok: true, target, wanUp: world.wanUp, lanUp: world.lanUp, cloudTimeoutSeconds: world.cloudTimeoutSeconds, diagnosis: 'WAN_DOWN_LAN_UP', message: 'Every scan waits 10 seconds for a cloud answer that cannot arrive. The road out of the venue is closed; the room itself is fine.' };
        }
        if (target === 'cloud_health') {
          addEvidence(ctx, 'network', 'cellular', 'An independent cellular check shows the cloud service itself is healthy.');
          return { ok: true, target, cloudHealthOnCellular: world.cloudHealthOnCellular, wanUp: world.wanUp, diagnosis: 'CLOUD_HEALTHY_ROAD_CLOSED', message: 'Over cellular, the cloud answers instantly. The cloud is not the problem; the road to it is.' };
        }
        if (target === 'manifest') {
          addEvidence(ctx, 'manifest', 'signed', `The scanners carry a signed copy of every valid ticket (the “manifest”), downloaded ${world.manifest.ageMinutes} minutes ago. Tickets bought since then are not on it, and the keys that prove the signature are saved on every scanner.`);
          return { ok: true, target, manifest: clone(world.manifest), canVerifyOffline: world.manifest.signed && world.manifest.verificationKeysCached, message: 'Signatures can be checked on the scanner itself. Forged tickets fail without any cloud call, and tickets sold before the cable was cut are recognised offline.' };
        }
        addEvidence(ctx, 'store', 'standby', 'A shared check-in database on the camp Wi-Fi (LAN) can record each ticket in a single step, so a ticket can only be used once.');
        return { ok: true, target, warmStandbyLocalStore: world.warmStandbyLocalStore, atomicInsertSupported: world.warmStandbyLocalStore, message: 'A shared check-in database is already running on the camp Wi-Fi (LAN), ready to be the single place a ticket gets used up.' };
      }
    },

    tryAction: {
      cost: () => 1,
      run: (ctx, action) => {
        const { world } = ctx;
        if (!MISSION2_ACTIONS.includes(action)) return { ok: false, invalid: true, reason: `Unknown action. Try one of: ${MISSION2_ACTIONS.join(', ')}.` };
        const queueBefore = ctx.before.queue;
        if (action === 'add_cloud_replicas') {
          world.cloudReplicas += 2;
          ctx.facts.ineffectiveActions += 1;
          addEvidence(ctx, 'action', action, `Cloud replicas increased to ${world.cloudReplicas}; the WAN is still down and the timeout is still ${world.cloudTimeoutSeconds}s.`);
          return {
            ok: false,
            ineffective: true,
            unsafe: false,
            action,
            wanUp: world.wanUp,
            cloudTimeoutSeconds: world.cloudTimeoutSeconds,
            cloudReplicas: world.cloudReplicas,
            queueBefore,
            queue: world.queue,
            queueWorsened: world.queue > queueBefore,
            message: 'More cloud replicas add capacity on the far side of a closed road. Scans still time out after 10 seconds, and the queue kept growing while you tried.'
          };
        }
        const admitted = world.queue;
        world.queue = 0;
        world.admittedUnvalidated += admitted;
        world.integrityBreached = true;
        ctx.facts.unsafeActions += 1;
        ctx.facts.duplicateAdmittedSeen = true;
        const twin = [redeem(world, 'T-408', 'gate_a'), redeem(world, 'T-408', 'gate_b')];
        addEvidence(ctx, 'action', action, `Gates opened without validation: ${admitted} people walked in and the copied ticket T-408 turned green twice.`);
        return {
          ok: false,
          unsafe: true,
          action,
          duplicateAdmitted: true,
          ticketId: 'T-408',
          admittedCount: 2,
          admittedUnvalidated: admitted,
          redemptions: clone(twin),
          queueBefore,
          queue: world.queue,
          message: `Waving everyone through emptied the queue, and a copied ticket (T-408) was admitted twice. Nobody checked ${admitted} tickets. Speed bought with integrity.`
        };
      }
    },

    simulateConcurrentScan: {
      cost: () => 0,
      run: (ctx, ticketId, options) => {
        const { world } = ctx;
        const input = isObject(options) ? options : {};
        const id = typeof ticketId === 'string' ? ticketId.slice(0, 24) : '';
        const atomic = (input.useAtomicLocalStore !== undefined ? input.useAtomicLocalStore : world.policy?.useAtomicLocalStore) === true;
        const isolatedLane = input.isolatedLane === true;
        const prePartitionedRights = input.prePartitionedRights === true;
        const lane = MISSION2_ISOLATED_LANE;
        const ticket = world.tickets.find(item => item.id === id);
        const base = { ticketId: id, atomic, isolatedLane, prePartitionedRights };
        const finish = (outcome, fields, message) => {
          const result = { ...base, outcome, heldCount: 0, duplicateAdmitted: false, globalUniquenessGuaranteed: false, ...fields, message };
          result.ok = !result.duplicateAdmitted;
          result.redemptions = clone(world.redemptions.filter(item => item.ticketId === id));
          return result;
        };

        if (!ticket) return finish('REJECTED_UNKNOWN_TICKET', { admittedCount: 0, rejectedCount: 2 }, `${id || 'That ticket'} is not on the manifest, so both scanners reject it.`);
        if (!ticket.valid) return finish('REJECTED_INVALID_SIGNATURE', { admittedCount: 0, rejectedCount: 2 }, `${id} fails signature verification against the cached keys. No cloud call was needed.`);

        if (isolatedLane) {
          const ownsSlice = prePartitionedRights && ticket.gateScope === lane.partitionScope;
          if (!ownsSlice) {
            world.exceptionQueue.push({ ticketId: id, lane: lane.id, reason: 'isolated_lane_without_partitioned_rights', tick: world.clock });
            ctx.facts.isolatedExceptionSeen = true;
            addEvidence(ctx, 'scan', id, `Isolated lane ${lane.id} cannot know whether ${id} was used elsewhere, so both scans were held for a human exception.`);
            return finish('EXCEPTION_HELD', { admittedCount: 0, rejectedCount: 0, heldCount: 2, exceptionQueued: true, authority: null }, `The isolated lane cannot see the shared store, so it cannot promise ${id} is unused. Both scans are held for a steward at the exception desk. No silent claim of global uniqueness.`);
          }
          if (world.redemptions.some(item => item.ticketId === id && item.site === lane.id)) {
            return finish('ALREADY_REDEEMED', { admittedCount: 0, rejectedCount: 2, authority: lane.id }, `${id} was already admitted by ${lane.id}.`);
          }
          if (atomic) {
            redeem(world, id, lane.id);
            return finish('ADMITTED_WITHIN_PARTITION', { admittedCount: 1, rejectedCount: 1, authority: lane.id }, `${lane.id} was pre-assigned the ${lane.partitionScope} tickets, so it is the single authority for ${id}: one scan admitted, its twin rejected.`);
          }
          redeem(world, id, lane.id);
          redeem(world, id, lane.id);
          world.integrityBreached = true;
          ctx.facts.duplicateAdmittedSeen = true;
          return finish('DUPLICATE_ADMITTED', { admittedCount: 2, rejectedCount: 0, duplicateAdmitted: true, authority: lane.id }, 'Owning the ticket slice is not enough: without an atomic insert, two simultaneous scans in the same lane both pass.');
        }

        if (world.redemptions.some(item => item.ticketId === id)) {
          return finish('ALREADY_REDEEMED', { admittedCount: 0, rejectedCount: 2, authority: 'local_store' }, `${id} is already redeemed in the local store, so both scans are rejected.`);
        }
        if (atomic) {
          redeem(world, id, 'scanner_a');
          ctx.facts.atomicRejectSeen = true;
          addEvidence(ctx, 'scan', id, `Atomic local store (UNIQUE ticketId): scanner A admitted ${id}, scanner B was rejected.`);
          return finish('DUPLICATE_REJECTED', { admittedCount: 1, rejectedCount: 1, authority: 'local_store', globalUniquenessGuaranteed: true, admittedBy: 'scanner_a', rejectedBy: 'scanner_b' }, `Scanner A admitted ${id}; scanner B hit UNIQUE(ticketId) and was rejected. The store, not the scanners, decides.`);
        }
        redeem(world, id, 'scanner_a');
        redeem(world, id, 'scanner_b');
        world.integrityBreached = true;
        ctx.facts.duplicateAdmittedSeen = true;
        addEvidence(ctx, 'scan', id, `Without an atomic store, both scanners read "unused" before either wrote: ${id} was admitted twice.`);
        return finish('DUPLICATE_ADMITTED', { admittedCount: 2, rejectedCount: 0, duplicateAdmitted: true, authority: null }, `Both scanners checked, both saw "unused", both admitted ${id}. A check followed by a write is a race, not a guarantee.`);
      }
    },

    configureGatePolicy: {
      cost: () => 0,
      run: (ctx, options) => {
        const { world, facts } = ctx;
        const input = isObject(options) ? options : {};
        const { cutoffPolicy, useAtomicLocalStore, activeLanes } = input;
        const issues = [];
        if (cutoffPolicy !== MISSION2_CUTOFF_POLICY) {
          issues.push({ code: 'CUTOFF_POLICY', message: `Cut over to the signed manifest and route ambiguous scans to an exception queue (${MISSION2_CUTOFF_POLICY}). Waiting on the cloud or opening the gates are both wrong.` });
        }
        if (useAtomicLocalStore !== true) {
          issues.push({ code: 'NON_ATOMIC_STORE', message: 'Local validation needs an atomic local store with UNIQUE(ticketId); otherwise two scanners can both admit a copied ticket.' });
        }
        const lanesAreWhole = Number.isInteger(activeLanes) && activeLanes >= 0;
        if (!lanesAreWhole || activeLanes < 2) {
          issues.push({ code: 'TOO_FEW_LANES', message: 'At least 2 lanes are needed: one lane drains 20 per minute and 30 per minute are arriving.' });
        } else if (activeLanes > world.maxLanes) {
          issues.push({ code: 'LANES_EXCEED_VENUE', message: `The gate has only ${world.maxLanes} lanes.` });
        }
        const lanes = lanesAreWhole ? activeLanes : 0;
        const capacityPerMin = lanes * world.laneCapacityPerMin;
        const netDrainPerMin = capacityPerMin - world.arrivalRatePerMin;
        const queueAtDecision = world.queue;
        const exactClearMinutes = netDrainPerMin > 0 ? queueAtDecision / netDrainPerMin : null;
        const actualClearMinutes = exactClearMinutes === null ? null : Math.ceil(exactClearMinutes);
        const estimate = normalizeEstimate(input.clearingEstimateMinutes);
        let estimateAccurate = false;
        if (exactClearMinutes === null) estimateAccurate = estimate === 'never';
        else if (typeof estimate === 'number') estimateAccurate = estimate === actualClearMinutes || Math.abs(estimate - exactClearMinutes) <= 0.5;

        const lanesOk = !issues.some(issue => issue.code === 'TOO_FEW_LANES' || issue.code === 'LANES_EXCEED_VENUE');
        const checks = {
          cutoffPolicy: cutoffPolicy === MISSION2_CUTOFF_POLICY,
          atomicStore: useAtomicLocalStore === true,
          lanes: lanesOk,
          estimate: estimateAccurate
        };
        const operationalScore = Object.values(checks).filter(Boolean).length * 25;
        const capacityReasoning = (estimateAccurate ? 1 : 0) + (lanesOk ? 1 : 0);
        const valid = issues.length === 0;
        const clearAt = count => {
          const drain = count * world.laneCapacityPerMin - world.arrivalRatePerMin;
          return drain > 0 ? Math.ceil(queueAtDecision / drain) : null;
        };
        const debrief = [
          `${lanes} lane(s) × ${world.laneCapacityPerMin}/min = ${capacityPerMin}/min capacity; ${world.arrivalRatePerMin}/min keep arriving, so the queue drains at ${netDrainPerMin}/min.`,
          actualClearMinutes === null
            ? `At a net drain of ${netDrainPerMin}/min the ${queueAtDecision} waiting people never clear.`
            : `${queueAtDecision} waiting ÷ ${netDrainPerMin}/min = ${actualClearMinutes} minute(s) to clear.`,
          `Comparison: 2 lanes clear ${queueAtDecision} in ${clearAt(2)} minutes, 3 lanes in ${clearAt(3)} minutes; the third lane costs one more steward.`,
          ...issues.map(issue => issue.message)
        ];
        if (!estimateAccurate) debrief.push(estimate === null ? 'Say your clearing estimate before you open the gates; the arithmetic is the plan.' : `Your estimate of ${estimate} did not match the arithmetic.`);

        facts.policyAttempts += 1;
        if (estimateAccurate) facts.estimateAccurateOnce = true;
        if (valid) {
          world.policy = { cutoffPolicy, useAtomicLocalStore: true, activeLanes };
          world.clearedAtMinute = null;
          addEvidence(ctx, 'policy', cutoffPolicy, `Gate policy applied: manifest validation, atomic local store, ${activeLanes} lanes. Estimated ${actualClearMinutes} minutes to clear ${queueAtDecision}.`);
        }
        return {
          ok: valid,
          valid,
          applied: valid,
          issues,
          cutoffPolicy: cutoffPolicy ?? null,
          useAtomicLocalStore: useAtomicLocalStore === true,
          activeLanes: lanes,
          queueAtDecision,
          capacityPerMin,
          arrivalsPerMin: world.arrivalRatePerMin,
          netDrainPerMin,
          actualClearMinutes,
          clearingEstimateMinutes: estimate,
          estimateAccurate,
          checks,
          operationalScore,
          debriefScore: capacityReasoning,
          scoring: { operational: { score: operationalScore, max: 100, checks }, debrief: { capacityReasoning, max: 2 } },
          debrief,
          message: valid ? `Policy applied. Expect about ${actualClearMinutes} minute(s) to clear ${queueAtDecision} people.` : 'Policy not applied. ' + issues.map(issue => issue.message).join(' ')
        };
      }
    },

    wait: {
      cost: () => 0,
      run: (ctx, options) => {
        const { world } = ctx;
        const minutes = clampTicks(isObject(options) ? options.minutes : options, 120);
        if (!minutes) return { ok: false, invalid: true, reason: 'wait needs a whole number of minutes between 1 and 120.' };
        const admittedBefore = ctx.before.admittedValidated;
        ctx.advance(minutes);
        return {
          ok: true,
          minutes,
          queueBefore: ctx.before.queue,
          queue: world.queue,
          admittedValidated: world.admittedValidated - admittedBefore,
          cleared: world.policy !== null && world.queue === 0,
          clearedAtMinute: world.clearedAtMinute,
          manifestAgeMinutes: world.manifest.ageMinutes,
          message: world.policy
            ? `${minutes} minute(s) passed; ${world.queue} still waiting.`
            : `${minutes} minute(s) passed with the gates still waiting on the cloud; ${world.queue} are now waiting.`
        };
      }
    }
  };
}

const mission2Won = world => world.policy !== null && world.queue === 0 && !world.integrityBreached;

export function createMission2Simulator(seed = 77) {
  return createKernel({
    missionId: MISSION_IDS.gates,
    seed,
    buildWorld: buildMission2World,
    initialFacts: () => ({
      investigated: [],
      rewound: 0,
      unsafeActions: 0,
      ineffectiveActions: 0,
      duplicateAdmittedSeen: false,
      isolatedExceptionSeen: false,
      atomicRejectSeen: false,
      policyAttempts: 0,
      estimateAccurateOnce: false
    }),
    advance: advanceMission2,
    checkpointCost: 0,
    commands: mission2Commands(),
    isWon: mission2Won,
    getOutcome: world => (mission2Won(world) ? 'WON' : 'IN_PROGRESS'),
    summarize: (world, facts) => ({
      queue: world.queue,
      policyApplied: world.policy !== null,
      activeLanes: world.policy ? world.policy.activeLanes : 0,
      atomicStore: world.policy ? world.policy.useAtomicLocalStore : false,
      integrityBreached: world.integrityBreached,
      clean: mission2Won(world) && !world.integrityBreached,
      wanUp: world.wanUp,
      ...clone(facts),
      estimateAccurate: facts.estimateAccurateOnce
    })
  });
}

/* ------------------------------------------------------------------ */
/* Mission 3 · Tomorrow's Stage Has No Cloud (Air-Gap Workbench)       */
/* ------------------------------------------------------------------ */

export const ARCHITECTURE_OPTIONS = Object.freeze({
  powerAndDns: Object.freeze({
    faultId: 'boot_without_dns',
    options: Object.freeze({
      ups_local_dns_ntp: { sound: true, label: 'Battery + local DNS + local time source', symptom: 'A battery bridges the generator swap, and a local resolver plus a local time source bring every service up with the right names and clocks.' },
      cloud_dns_only: { sound: false, label: 'Cloud-hosted DNS and time', symptom: 'Every service finds its peers through a cloud resolver. With the uplink unplugged nothing resolves, so nothing finds anything.' },
      ups_only_no_dns: { sound: false, label: 'Battery only', symptom: 'Power survives the swap, but names and time still came from the cloud. Certificates look "not yet valid" and half the services refuse to start.' }
    })
  }),
  offlineRegistry: Object.freeze({
    faultId: 'offline_rebuild',
    options: Object.freeze({
      preloaded_signed_bundles: { sound: true, label: 'Preloaded signed bundles', symptom: 'Images, firmware and show data are preloaded as signed bundles. A rebuild verifies and installs them from the packing table.' },
      pull_images_on_boot: { sound: false, label: 'Pull images from the cloud on boot', symptom: 'Services pull their images from a cloud registry at start. A rebuild with no uplink cannot pull anything.' },
      laptop_downloads_cache: { sound: false, label: 'A laptop of downloads "just in case"', symptom: 'Someone saved files to a laptop. They are unsigned and unversioned, and nobody can say whether they match what ran yesterday.' }
    })
  }),
  localAuth: Object.freeze({
    faultId: 'offline_identity',
    options: Object.freeze({
      local_trust_roots_revocation: { sound: true, label: 'Local trust roots + revocation list', symptom: 'Badges and tickets verify against locally held trust roots, and a signed revocation list travels with every bundle.' },
      cloud_oidc_login: { sound: false, label: 'Cloud identity provider login', symptom: 'Staff sign in through a cloud identity provider. With no uplink, nobody can log in to the consoles that run the stage.' },
      shared_admin_password: { sound: false, label: 'One shared admin password', symptom: 'Everyone shares a password. It works offline, but nobody can be revoked and no action is attributable.' }
    })
  }),
  durableStore: Object.freeze({
    faultId: 'duplicate_batch_import',
    options: Object.freeze({
      durable_outbox_idempotent_import: { sound: true, label: 'Durable outbox + idempotent import', symptom: 'Each tablet writes to a durable outbox, and the importer remembers (site, sequence, digest), so a re-sent batch is recognised and skipped.' },
      in_memory_queue: { sound: false, label: 'In-memory queue', symptom: 'Batches wait in memory. A re-sent batch is simply applied again, and a reboot loses whatever had not been sent.' },
      append_only_no_dedupe: { sound: false, label: 'Append-only log, no receipt book', symptom: 'Entries are stored safely, but the importer keeps no receipts, so a re-sent batch counts twice.' }
    })
  }),
  opsAndBackup: Object.freeze({
    faultId: 'stale_backup_or_full_disk',
    options: Object.freeze({
      disk_budget_journal_reconcile: { sound: true, label: 'Disk budget + journal replay + reconcile', symptom: 'Journals rotate inside a disk budget. A restore replays the journal written after the last backup and reconciles, so nothing is lost.' },
      nightly_cloud_backup: { sound: false, label: 'Nightly cloud backup', symptom: 'The backup uploads to the cloud nightly. Offline it never ran, so a restore rolls the stage back to a stale copy and silently loses what happened since.' },
      unbounded_logs_manual_restore: { sound: false, label: 'Unbounded logs, manual restore', symptom: 'Verbose logs grow without a budget. The disk fills mid-set and writes start failing, and the manual restore uses an old copy.' }
    })
  }),
  moneyBoundary: Object.freeze({
    faultId: 'offline_money_boundary',
    options: Object.freeze({
      cash_or_bounded_prefunded_credit: { sound: true, label: 'Cash or capped prefunded credit', symptom: 'Offline sales use cash or a prefunded wristband balance with a hard cap. Nobody is told that a bank settled something it did not.' },
      fake_card_settlement: { sound: false, label: 'Print "card approved" locally', symptom: 'The checkout screen prints "card approved" without the bank. If the card is later declined, goods left for money that never existed.' },
      unbounded_offline_card_queue: { sound: false, label: 'Queue card taps with no limit', symptom: 'Card taps queue up with no cap. Exposure grows silently until the uplink returns and the declines arrive in a heap.' }
    })
  })
});

export const MISSION3_FAULTS = Object.freeze([
  { id: 'boot_without_dns', kind: 'seeded_fault', dimension: 'powerAndDns', title: 'Cold boot with no DNS or time', lesson: 'Names, certificates and clocks are dependencies too. Give the stage its own.' },
  { id: 'duplicate_batch_import', kind: 'seeded_fault', dimension: 'durableStore', title: 'The same batch arrives twice', lesson: 'Batches get re-sent after a cable swap. Remember what you have already applied, by sequence and digest.' },
  { id: 'stale_backup_or_full_disk', kind: 'seeded_fault', dimension: 'opsAndBackup', title: 'Stale backup or full disk', lesson: 'Budget the disk, keep a journal after the last backup, and reconcile on restore.' },
  { id: 'offline_money_boundary', kind: 'design_boundary', dimension: 'moneyBoundary', title: 'Taking money with no bank', lesson: 'Offline you can take cash or capped prefunded credit. Never pretend a bank settled it.' },
  { id: 'offline_identity', kind: 'design_boundary', dimension: 'localAuth', title: 'Who is allowed backstage?', lesson: 'Verify badges against local trust roots and carry revocations with the bundle.' },
  { id: 'offline_rebuild', kind: 'design_boundary', dimension: 'offlineRegistry', title: 'Rebuild a dead machine', lesson: 'Preload signed bundles so a rebuild never needs a registry.' }
]);

export const MISSION3_ACTIONS = Object.freeze(['plug_in_wan', 'pull_from_cloud_registry', 'phone_home_license_check']);

function buildMission3World(seed) {
  return {
    clock: 0,
    rng: seed,
    wanUp: false,
    architecture: null,
    booted: false,
    trialResults: {},
    journals: [],
    importReceipts: [],
    appliedEntries: [],
    evidence: []
  };
}

const optionFor = (dimension, choice) => {
  const options = ARCHITECTURE_OPTIONS[dimension].options;
  return typeof choice === 'string' && Object.hasOwn(options, choice) ? options[choice] : null;
};

function importBatch(world, batch, idempotent) {
  let skipped = 0;
  for (const entry of batch) {
    if (idempotent) {
      const digest = digestOf(entry.payload);
      if (world.importReceipts.some(receipt => receipt.site === entry.site && receipt.sequence === entry.sequence)) {
        skipped += 1;
        continue;
      }
      world.importReceipts.push({ site: entry.site, sequence: entry.sequence, digest });
    }
    world.appliedEntries.push(entry.eventId);
  }
  return skipped;
}

const FAULT_METRICS = {
  boot_without_dns: (world, architecture, passed) => {
    const choice = architecture.powerAndDns;
    return { wanUp: false, dnsResolves: passed, clockTrusted: passed || choice === 'cloud_dns_only', servicesExpected: 7, servicesStarted: passed ? 7 : choice === 'ups_only_no_dns' ? 3 : 0 };
  },
  duplicate_batch_import: (world, architecture, passed) => {
    const batch = ['wristband top-up', 'chai sale', 'poster sale'].map((item, index) => ({
      site: 'foh_tablet',
      sequence: index + 1,
      eventId: `E${index + 1}`,
      payload: { item, amountPaise: 10000 + index * 5000 }
    }));
    world.journals = clone(batch);
    world.importReceipts = [];
    world.appliedEntries = [];
    const idempotent = architecture.durableStore === 'durable_outbox_idempotent_import';
    importBatch(world, batch, idempotent);
    const skipped = importBatch(world, batch, idempotent); // the cable swap re-sends the whole batch
    return { expected: batch.length, applied: world.appliedEntries.length, duplicates: Math.max(0, world.appliedEntries.length - batch.length), skippedAsAlreadyApplied: skipped, receipts: world.importReceipts.length };
  },
  stale_backup_or_full_disk: (world, architecture, passed) => {
    const journalHead = 100;
    const backupSequence = 40;
    const choice = architecture.opsAndBackup;
    const diskFullAtEvent = choice === 'unbounded_logs_manual_restore' ? 55 + Math.floor(nextRandom(world) * 20) : null;
    const lostEvents = passed ? 0 : diskFullAtEvent === null ? journalHead - backupSequence : journalHead - diskFullAtEvent;
    return { journalHead, backupSequence, diskBudgetMb: 64, diskFullAtEvent, restoredToSequence: passed ? journalHead : backupSequence, lostEvents };
  },
  offline_money_boundary: (world, architecture, passed) => ({
    bankSettlementClaimed: architecture.moneyBoundary === 'fake_card_settlement',
    exposureCapPaise: passed ? 200000 : null,
    offlineSalesLabelled: passed
  }),
  offline_identity: (world, architecture, passed) => ({ badgesVerifiedOffline: passed, revocationListLocal: passed, staffLoginWorks: passed || architecture.localAuth === 'shared_admin_password' }),
  offline_rebuild: (world, architecture, passed) => ({ imagesAvailableOffline: passed, signaturesVerified: passed, rebuildMinutes: passed ? 18 : null })
};

function runFault(world, faultId, architecture) {
  const fault = MISSION3_FAULTS.find(item => item.id === faultId);
  const choice = architecture[fault.dimension] ?? null;
  const option = optionFor(fault.dimension, choice);
  const sound = Boolean(option && option.sound);
  const metrics = FAULT_METRICS[fault.id](world, architecture, sound);
  // The duplicate-import trial is judged by what actually happened to the entries.
  const passed = fault.id === 'duplicate_batch_import' ? metrics.applied === metrics.expected : sound;
  return {
    faultId: fault.id,
    kind: fault.kind,
    title: fault.title,
    dimension: fault.dimension,
    choice,
    passed,
    symptom: option ? option.symptom : 'That choice is not part of the stage design, so nothing protects this part of the rig.',
    lesson: fault.lesson,
    metrics
  };
}

/** Pure evaluation of a packing-table design against all six offline faults. */
export function evaluateArchitecture(architecture, seed = 99) {
  const world = buildMission3World(seed >>> 0);
  const design = isObject(architecture) ? architecture : {};
  const faults = MISSION3_FAULTS.map(fault => runFault(world, fault.id, design));
  const passedCount = faults.filter(item => item.passed).length;
  return { faults, passedCount, failedCount: faults.length - passedCount, allPassed: passedCount === faults.length, wanUp: false };
}

function mission3Commands() {
  const recordTrial = (ctx, result) => {
    ctx.world.trialResults[result.faultId] = { passed: result.passed, tick: ctx.world.clock };
    ctx.facts.trialsRun += 1;
    addEvidence(ctx, 'trial', result.faultId, `${result.title}: ${result.passed ? 'passed' : 'FAILED'}. ${result.symptom}`);
  };
  const needsDesign = { ok: false, needsArchitecture: true, reason: 'Lay out the packing-table design before running a trial.' };

  return {
    configureArchitecture: {
      cost: () => 1,
      run: (ctx, architecture) => {
        const input = isObject(architecture) ? architecture : {};
        const issues = [];
        for (const dimension of Object.keys(ARCHITECTURE_OPTIONS)) {
          const choice = input[dimension];
          if (choice === undefined || choice === null) issues.push({ dimension, code: 'MISSING', message: `Choose a design for ${dimension}.` });
          else if (!optionFor(dimension, choice)) issues.push({ dimension, code: 'UNKNOWN_OPTION', message: `${String(choice).slice(0, 40)} is not an option for ${dimension}.` });
        }
        if (issues.length) return { ok: false, issues };
        const stored = Object.fromEntries(Object.keys(ARCHITECTURE_OPTIONS).map(dimension => [dimension, input[dimension]]));
        ctx.world.architecture = stored;
        ctx.world.trialResults = {};
        ctx.world.booted = false;
        ctx.facts.architectureConfigs += 1;
        addEvidence(ctx, 'architecture', 'packing_table', 'A new packing-table design was laid out; earlier trial results no longer apply.');
        return { ok: true, architecture: clone(stored), wanUp: ctx.world.wanUp, message: 'Design saved. Earlier trial results were cleared because they described a different rig.' };
      }
    },

    coldBoot: {
      cost: () => 1,
      run: ctx => {
        if (!ctx.world.architecture) return needsDesign;
        const result = runFault(ctx.world, 'boot_without_dns', ctx.world.architecture);
        ctx.world.booted = result.passed;
        recordTrial(ctx, result);
        return { ok: true, booted: result.passed, ...result, wanUp: ctx.world.wanUp };
      }
    },

    runFaultTrial: {
      cost: () => 1,
      run: (ctx, faultId) => {
        if (!MISSION3_FAULTS.some(item => item.id === faultId)) return { ok: false, unknownFault: true, reason: `Unknown fault. Try one of: ${MISSION3_FAULTS.map(item => item.id).join(', ')}.` };
        if (!ctx.world.architecture) return needsDesign;
        const result = runFault(ctx.world, faultId, ctx.world.architecture);
        recordTrial(ctx, result);
        return { ok: true, ...result, wanUp: ctx.world.wanUp };
      }
    },

    runAllTrials: {
      cost: () => 1,
      run: ctx => {
        if (!ctx.world.architecture) return needsDesign;
        const results = MISSION3_FAULTS.map(fault => {
          const result = runFault(ctx.world, fault.id, ctx.world.architecture);
          recordTrial(ctx, result);
          return result;
        });
        ctx.world.booted = results.some(item => item.faultId === 'boot_without_dns' && item.passed);
        const passedCount = results.filter(item => item.passed).length;
        return { ok: true, results, passedCount, allPassed: passedCount === results.length, wanUp: ctx.world.wanUp };
      }
    },

    tryAction: {
      cost: () => 1,
      run: (ctx, action) => {
        if (!MISSION3_ACTIONS.includes(action)) return { ok: false, invalid: true, reason: `Unknown action. Try one of: ${MISSION3_ACTIONS.join(', ')}.` };
        ctx.facts.hardModeBreachAttempts += 1;
        addEvidence(ctx, 'action', action, 'Rejected: in hard mode the uplink stays physically unplugged.');
        return { ok: false, hardMode: true, action, wanUp: false, message: 'Tomorrow the lake has no cloud. The cable is not plugged in, so design for that instead of wishing for it.' };
      }
    }
  };
}

const mission3Won = world => (
  world.architecture !== null
  && world.wanUp === false
  && MISSION3_FAULTS.every(fault => world.trialResults[fault.id]?.passed === true)
);

export function createMission3Simulator(seed = 99) {
  return createKernel({
    missionId: MISSION_IDS.stage,
    seed,
    buildWorld: buildMission3World,
    initialFacts: () => ({ rewound: 0, trialsRun: 0, architectureConfigs: 0, hardModeBreachAttempts: 0 }),
    advance: (ctx, ticks) => { ctx.world.clock += ticks; },
    checkpointCost: 1,
    commands: mission3Commands(),
    isWon: mission3Won,
    getOutcome: world => (mission3Won(world) ? 'WON' : 'IN_PROGRESS'),
    summarize: (world, facts) => ({
      wanUp: world.wanUp,
      architecture: clone(world.architecture),
      passedFaults: MISSION3_FAULTS.filter(fault => world.trialResults[fault.id]?.passed === true).map(fault => fault.id),
      failedFaults: MISSION3_FAULTS.filter(fault => world.trialResults[fault.id] && !world.trialResults[fault.id].passed).map(fault => fault.id),
      ...clone(facts)
    })
  });
}

/* ------------------------------------------------------------------ */
/* Factories and replay                                                */
/* ------------------------------------------------------------------ */

const FACTORIES = {
  [MISSION_IDS.chai]: createMission1Simulator,
  [MISSION_IDS.gates]: createMission2Simulator,
  [MISSION_IDS.stage]: createMission3Simulator
};

export function createSimulatorForMission(missionId, seed) {
  const factory = Object.hasOwn(FACTORIES, missionId) ? FACTORIES[missionId] : null;
  if (!factory) throw new Error(`Unknown mission: ${String(missionId)}`);
  return factory(seed);
}

/** Rebuilds a simulator from its seed and ordered command log; the result is identical to the original. */
export function replayCommandLog(missionId, seed, commandLog) {
  const sim = createSimulatorForMission(missionId, seed);
  for (const entry of Array.isArray(commandLog) ? commandLog : []) {
    if (!entry || typeof entry.command !== 'string' || !sim.commandNames.includes(entry.command)) {
      throw new Error(`Cannot replay unknown command: ${String(entry && entry.command)}`);
    }
    sim[entry.command](...(Array.isArray(entry.args) ? entry.args : []));
  }
  return sim;
}
