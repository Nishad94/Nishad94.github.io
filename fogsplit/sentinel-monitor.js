import { verifyLedgerBalanceInvariant, computeMarketState } from './economy.js';
import { getLeafList } from './sim.js';

const AUDIT_LOG_CAP = 30;
const sessionExpiries = new WeakMap();

export function isStudioOrigin() {
  const location = globalThis.location;
  return location?.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(location.hostname);
}

function hasOwnerSession(state) {
  return Date.now() < sessionExpiries.get(state);
}

export const MONITORING_SUBAGENTS = Object.freeze([
  Object.freeze({
    id: 'telemetry-probe',
    name: 'Telemetry Probe (Admin)',
    role: 'Collects live GPU/FPS, spatial quadtree saturation, double-entry ledger conservation, and multiplayer room diagnostics.',
    privilege: 'SUPER_ADMIN_ONLY',
    biddable: false,
  }),
  Object.freeze({
    id: 'graphics-auditor',
    name: 'Graphics Auditor (Admin)',
    role: 'Audits frame budget, draw calls, atmosphere, and procedural city evolution to propose graphics self-improvements.',
    privilege: 'SUPER_ADMIN_ONLY',
    biddable: false,
  }),
  Object.freeze({
    id: 'sim-evolution-architect',
    name: 'Sim Evolution Architect (Admin)',
    role: 'Audits quadtree overload, rider panic elasticity, driver trust, and surge pressure to propose simulation upgrades.',
    privilege: 'SUPER_ADMIN_ONLY',
    biddable: false,
  }),
  Object.freeze({
    id: 'sentinel-gatekeeper',
    name: 'Sentinel Gatekeeper (Admin)',
    role: 'Certifies double-entry ledger conservation and safety budgets before approving autonomous self-improvement sweeps.',
    privilege: 'SUPER_ADMIN_ONLY',
    biddable: false,
  }),
]);

function recordAudit(sentinelState, type, actor, detail) {
  if (!Array.isArray(sentinelState.auditLog)) {
    sentinelState.auditLog = [];
  }
  sentinelState.auditLog.unshift({
    ts: Date.now(),
    type,
    actor: actor || 'system',
    detail,
  });
  if (sentinelState.auditLog.length > AUDIT_LOG_CAP) {
    sentinelState.auditLog.length = AUDIT_LOG_CAP;
  }
}

export function createSentinelState() {
  return {
    adminActor: null,
    biddable: false,
    autoSelfImprove: false,
    sweepCount: 0,
    lastAutoTick: -100,
    latestDiagnostics: null,
    pipelineRun: null,
    pendingProposals: [],
    auditLog: [],
    blockedBidCount: 0,
    frameMs: 16.6,
    mpStatus: null,
  };
}

// Local UI only. The channel carries game data, never proof of identity.
export function createSentinelSession({ onChange, onDirective } = {}) {
  const state = createSentinelState();
  let channel;
  let refreshTimer;
  let expiryTimer;
  let revision = 0;

  function lock() {
    ++revision;
    clearTimeout(refreshTimer);
    clearTimeout(expiryTimer);
    sessionExpiries.delete(state);
    if (channel) {
      channel.onmessage = null;
      channel.close();
      channel = null;
    }
    Object.assign(state, createSentinelState());
    onChange?.();
  }

  async function verify() {
    if (!isStudioOrigin()) return false;
    const request = ++revision;
    let session;
    try {
      const response = await fetch('/api/session', {
        method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) session = await response.json();
    } catch { /* Unavailable Studio is not an authenticated session. */ }
    if (request !== revision) return false;
    if (session?.authenticated !== true || session.role !== 'super_admin'
      || !Number.isSafeInteger(session.expiresAt) || session.expiresAt <= Date.now()) {
      lock();
      return false;
    }

    const starting = !hasOwnerSession(state);
    if (starting && sessionExpiries.has(state)) lock();
    sessionExpiries.set(state, session.expiresAt);
    clearTimeout(refreshTimer);
    clearTimeout(expiryTimer);
    refreshTimer = setTimeout(verify, 15000);
    expiryTimer = setTimeout(lock, Math.min(session.expiresAt - Date.now(), 2147483647));
    if (starting) {
      state.adminActor = 'Studio owner';
      try {
        const connection = new BroadcastChannel('fogsplit-sentinel-telemetry');
        channel = connection;
        connection.onmessage = ({ data }) => {
          if (channel !== connection) return;
          if (data?.type === 'lock') lock();
          else if (data?.type === 'directive' && hasOwnerSession(state)) onDirective?.(data.payload);
        };
      } catch { /* Local controls can work without cross-tab messaging. */ }
      onChange?.();
    }
    return true;
  }

  return {
    state, verify, lock,
    get active() { return hasOwnerSession(state); },
    publish(diagnostics) {
      if (hasOwnerSession(state) && diagnostics) {
        channel?.postMessage({ type: 'telemetry', payload: diagnostics });
      }
    },
  };
}

export function attemptBidOnSentinel(
  sentinelState,
  { bidder = 'External AI Agent', amountTokens = 50, isSuperAdmin = false } = {}
) {
  if (!isSuperAdmin || !hasOwnerSession(sentinelState)) {
    sentinelState.blockedBidCount = (sentinelState.blockedBidCount || 0) + 1;
    const message = `Blocked bid (${amountTokens} tokens) from ${bidder}: Sentinel Monitor & its monitoring pipeline are strictly Super-Admin gated and non-biddable.`;
    recordAudit(sentinelState, 'BID_REJECTED_403', bidder, message);
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN_SUPER_ADMIN_ONLY',
      message,
    };
  }

  const message = `Super Admin (${sentinelState.adminActor}) authorized monitoring pipeline allocation.`;
  recordAudit(sentinelState, 'SUPER_ADMIN_COMMISSION', sentinelState.adminActor, message);
  return {
    ok: true,
    status: 200,
    message,
  };
}

export function collectLiveDiagnostics(state, { simState, ledger, cityEvo, perf = {}, mpStatus = {} } = {}) {
  if (!hasOwnerSession(state)) return null;
  const leaves = simState?.nodes ? getLeafList(simState.nodes) : [];
  const leafCount = leaves.length;
  const overloadedCells = leaves.filter(l => l.status === 'overloaded').length;
  const waitingPings = Array.isArray(simState?.pings)
    ? simState.pings.filter(p => p.status === 'waiting' || p.status === 'batched').length
    : 0;

  const canComputeMarket = Boolean(
    simState
    && simState.nodes
    && Array.isArray(simState.pings)
    && Array.isArray(simState.drivers)
    && simState.dials
  );
  const mkt = canComputeMarket
    ? computeMarketState(simState)
    : { congestionMultiplier: 1.0, riderPanicIndex: 0.04, driverTrustIndex: 1.0 };

  const ledgerBalanced = ledger ? verifyLedgerBalanceInvariant(ledger) : true;

  const graphics = {
    fps: Math.round(perf.fps || 60),
    frameMs: Number((perf.frameMs || 16.6).toFixed(1)),
    drawCalls: Number(perf.drawCalls || 1),
    evolutionSpawns: cityEvo?.totalSpawns || 0,
    generation: cityEvo?.generation || 1,
    atmosphere: cityEvo?.atmosphere || 'twilight-dusk',
    rain: cityEvo?.rain || 0,
  };

  const simulation = {
    tick: simState?.tick || 0,
    mapId: simState?.mapId || 'nyc',
    leafCount,
    overloadedCells,
    waitingPings,
    served: simState?.stats?.served || 0,
    missed: simState?.stats?.missed || 0,
    happiness: Math.round(simState?.dials?.happiness ?? 100),
    speed: Math.round(simState?.dials?.speed ?? 100),
    fairness: Math.round(simState?.dials?.fairness ?? 100),
  };

  const economy = {
    ledgerBalanced,
    activeRail: ledger?.activeRail || 'FOG',
    congestionMultiplier: mkt.congestionMultiplier,
    riderPanicIndex: mkt.riderPanicIndex,
    driverTrustIndex: mkt.driverTrustIndex,
    txCount: ledger?.metrics?.txCount || 0,
  };

  const multiplayer = {
    roomId: mpStatus?.roomId || 'local',
    players: mpStatus?.players?.length || 1,
    storageBackend: mpStatus?.storageBackend || 'local',
  };

  const anomalies = [];
  let health = 100;

  if (graphics.fps < 42) {
    anomalies.push({
      code: 'FPS_DIP',
      severity: graphics.fps < 30 ? 'critical' : 'warn',
      message: `Framerate dipped to ${graphics.fps} FPS (${graphics.frameMs}ms/frame).`,
    });
    health -= Math.min(25, Math.round((45 - graphics.fps) * 0.9));
  }

  if (simulation.overloadedCells > 0) {
    anomalies.push({
      code: 'OVERLOADED_RADAR',
      severity: simulation.overloadedCells >= 3 ? 'critical' : 'warn',
      message: `${simulation.overloadedCells} spatial quadtree cell(s) overloaded.`,
    });
    health -= Math.min(25, simulation.overloadedCells * 8);
  }

  if (economy.riderPanicIndex >= 0.55) {
    anomalies.push({
      code: 'RIDER_PANIC_SPIKE',
      severity: economy.riderPanicIndex >= 0.78 ? 'critical' : 'warn',
      message: `Rider panic index elevated at ${economy.riderPanicIndex}.`,
    });
    health -= Math.min(20, Math.round((economy.riderPanicIndex - 0.4) * 35));
  }

  if (simulation.fairness < 65) {
    anomalies.push({
      code: 'FAIRNESS_DROP',
      severity: simulation.fairness < 45 ? 'critical' : 'warn',
      message: `Driver fairness dropped to ${simulation.fairness}%.`,
    });
    health -= Math.min(18, Math.round((65 - simulation.fairness) * 0.45));
  }

  if (!economy.ledgerBalanced) {
    anomalies.push({
      code: 'LEDGER_DRIFT',
      severity: 'critical',
      message: 'Double-entry ledger supply conservation invariant failed.',
    });
    health -= 45;
  }

  if (graphics.generation <= 1 && graphics.evolutionSpawns < 3 && simulation.tick >= 10) {
    anomalies.push({
      code: 'CITY_STALE_GEN1',
      severity: 'info',
      message: `City remains at Gen ${graphics.generation} with ${graphics.evolutionSpawns} architectural spawns after tick ${simulation.tick}.`,
    });
    health -= 5;
  }

  if (simulation.happiness < 65) {
    health -= Math.min(12, Math.round((65 - simulation.happiness) * 0.3));
  }

  const healthScore = Math.max(0, Math.min(100, Math.round(health)));

  return {
    ts: Date.now(),
    graphics,
    simulation,
    economy,
    multiplayer,
    anomalies,
    healthScore,
  };
}

function buildGraphicsProposal(diagnostics, sweep) {
  const { graphics, simulation } = diagnostics;
  const mapLabel = String(simulation.mapId || 'nyc').toUpperCase();

  if (graphics.fps < 38) {
    return {
      id: `gfx-sweep-${sweep}`,
      track: 'graphics',
      agent: 'Graphics Auditor (Admin)',
      title: 'Clear Heavy Weather & Shift to Crisp Dawn',
      rationale: `FPS dipped to ${graphics.fps} (${graphics.frameMs}ms/frame, rain=${graphics.rain}). Stripping dense rain shaders for crisp dawn lighting restores smooth frame pacing.`,
      cityPrompt: `Clear heavy rain and mist over ${mapLabel}, shift to crisp dawn daylight with clean skyline contrast for peak framerate.`,
    };
  }

  if (graphics.fps >= 45 && graphics.evolutionSpawns < 6) {
    const blueprints = [
      {
        title: 'Add Reflective Supertalls & Waterfront Parks',
        cityPrompt: `Evolve ${mapLabel} with reflective glass supertalls, lush waterfront parks, and warm golden-hour rim lighting.`,
      },
      {
        title: 'Seed Neon Jazz Cafes & Cultural Plazas',
        cityPrompt: `Upgrade ${mapLabel} avenues with glowing neon jazz cafes, botanical courtyards, and dramatic cyberpunk twilight reflections.`,
      },
      {
        title: 'Sculpt Transit Arches & Terraced Skybridges',
        cityPrompt: `Expand ${mapLabel} skyline with terraced skybridges, sculptural transit hubs, and vibrant dusk atmospheric glow.`,
      },
    ];
    const pick = blueprints[(sweep + graphics.evolutionSpawns) % blueprints.length];
    return {
      id: `gfx-sweep-${sweep}`,
      track: 'graphics',
      agent: 'Graphics Auditor (Admin)',
      title: pick.title,
      rationale: `Ample GPU headroom (${graphics.fps} FPS, ${graphics.drawCalls} draw calls) with low architectural spawn density (${graphics.evolutionSpawns} spawns, Gen ${graphics.generation}).`,
      cityPrompt: pick.cityPrompt,
    };
  }

  const nextMood = graphics.atmosphere === 'cyberpunk-neon' ? 'golden-hour sunset' : 'cyberpunk neon twilight';
  return {
    id: `gfx-sweep-${sweep}`,
    track: 'graphics',
    agent: 'Graphics Auditor (Admin)',
    title: `Atmospheric Polish (${nextMood})`,
    rationale: `Frame budget healthy at ${graphics.fps} FPS (Gen ${graphics.generation}, ${graphics.evolutionSpawns} spawns). Refining lighting mood and street landmarks sustains visual freshness.`,
    cityPrompt: `Refine ${mapLabel} with ${nextMood} lighting, illuminated street plazas, and crisp glass facade highlights.`,
  };
}

function buildSimulationProposal(diagnostics, sweep) {
  const { simulation, economy } = diagnostics;
  const mapLabel = String(simulation.mapId || 'nyc').toUpperCase();

  if (simulation.overloadedCells > 0) {
    return {
      id: `sim-sweep-${sweep}`,
      track: 'simulation',
      agent: 'Sim Evolution Architect (Admin)',
      title: 'Auto-Balance Overloaded Quadtree Cells',
      rationale: `${simulation.overloadedCells} radar leaf cell(s) overloaded with ${simulation.waitingPings} waiting pings. Subdividing hot spatial cells cuts dispatch latency.`,
      simAction: 'AUTO_BALANCE_QUADTREE',
    };
  }

  if (economy.riderPanicIndex >= 0.55 || economy.congestionMultiplier >= 1.75) {
    return {
      id: `sim-sweep-${sweep}`,
      track: 'simulation',
      agent: 'Sim Evolution Architect (Admin)',
      title: 'Stabilize Surge Elasticity & Queue Pressure',
      rationale: `Congestion multiplier at ${economy.congestionMultiplier}x and rider panic index at ${economy.riderPanicIndex}. Damping surge spikes cools impatience loss aversion.`,
      simAction: 'SURGE_STABILIZE',
    };
  }

  if (economy.driverTrustIndex < 0.72 || simulation.fairness < 72) {
    return {
      id: `sim-sweep-${sweep}`,
      track: 'simulation',
      agent: 'Sim Evolution Architect (Admin)',
      title: 'Boost Driver Fairness & Park Rest Hubs',
      rationale: `Driver trust index fell to ${economy.driverTrustIndex} (fairness ${simulation.fairness}%). Activating fairness corridor bonuses restores fleet retention.`,
      simAction: 'FAIRNESS_PARK_BOOST',
    };
  }

  return {
    id: `sim-sweep-${sweep}`,
    track: 'simulation',
    agent: 'Sim Evolution Architect (Admin)',
    title: 'Launch Story Syndicate Demand Wave',
    rationale: `Simulation stable (${simulation.leafCount} leaves, ${economy.congestionMultiplier}x surge, trust ${economy.driverTrustIndex}). Injecting a curated narrative wave stress-tests spatial dispatch.`,
    simAction: 'STORY_SYNDICATE_WAVE',
    storyPrompt: `Unleash a midnight transit festival surge across ${mapLabel} districts with shifting demand hotspots and cooperative batching incentives.`,
  };
}

export function runMonitoringPipeline(sentinelState, diagnostics) {
  const snapshot = diagnostics || collectLiveDiagnostics(sentinelState);
  if (!hasOwnerSession(sentinelState) || !snapshot) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN_SUPER_ADMIN_ONLY',
      message: 'Sign in to local Studio as the owner to execute the monitoring pipeline.',
    };
  }

  const nextSweep = (sentinelState.sweepCount || 0) + 1;

  const probeStage = {
    id: 'telemetry-probe',
    agent: 'Telemetry Probe (Admin)',
    status: snapshot.anomalies.some(a => a.severity === 'critical') ? 'alert' : 'ok',
    summary: `Health ${snapshot.healthScore}/100 · ${snapshot.graphics.fps} FPS (${snapshot.graphics.drawCalls} draw calls) · ${snapshot.simulation.leafCount} leaves (${snapshot.simulation.overloadedCells} overloaded) · ${snapshot.anomalies.length} anomaly(s).`,
  };

  const graphicsProposal = buildGraphicsProposal(snapshot, nextSweep);
  const graphicsStage = {
    id: 'graphics-auditor',
    agent: 'Graphics Auditor (Admin)',
    status: snapshot.graphics.fps < 38 ? 'optimize' : 'upgrade',
    summary: `Proposed graphics improvement: "${graphicsProposal.title}" (${snapshot.graphics.fps} FPS, Gen ${snapshot.graphics.generation}).`,
    proposalId: graphicsProposal.id,
  };

  const simProposal = buildSimulationProposal(snapshot, nextSweep);
  const simStage = {
    id: 'sim-evolution-architect',
    agent: 'Sim Evolution Architect (Admin)',
    status: simProposal.simAction === 'STORY_SYNDICATE_WAVE' ? 'evolve' : 'mitigate',
    summary: `Proposed simulation action ${simProposal.simAction}: "${simProposal.title}".`,
    proposalId: simProposal.id,
  };

  const ledgerSafe = snapshot.economy.ledgerBalanced === true;
  const verdict = ledgerSafe ? 'APPROVED_FOR_SELF_IMPROVEMENT' : 'HOLD_ANOMALY';
  const gatekeeperStage = {
    id: 'sentinel-gatekeeper',
    agent: 'Sentinel Gatekeeper (Admin)',
    status: ledgerSafe ? 'approved' : 'hold',
    verdict,
    summary: ledgerSafe
      ? `Certified double-entry ledger balance (${snapshot.economy.activeRail} rail, ${snapshot.economy.txCount} tx) and safety budgets. Approved graphics + simulation evolution.`
      : 'HOLD: Double-entry ledger balance invariant failed. Self-improvement execution blocked until anomaly is resolved.',
  };

  const stages = [probeStage, graphicsStage, simStage, gatekeeperStage];
  const proposals = [graphicsProposal, simProposal];

  sentinelState.sweepCount = nextSweep;
  sentinelState.latestDiagnostics = snapshot;
  sentinelState.pendingProposals = verdict === 'APPROVED_FOR_SELF_IMPROVEMENT' ? proposals : [];
  sentinelState.pipelineRun = {
    ok: true,
    status: 200,
    sweep: nextSweep,
    ts: Date.now(),
    actor: sentinelState.adminActor,
    diagnostics: snapshot,
    stages,
    proposals,
    verdict,
  };

  recordAudit(
    sentinelState,
    'PIPELINE_SWEEP',
    sentinelState.adminActor,
    `Sweep #${nextSweep} completed (${verdict}): ${graphicsProposal.title} + ${simProposal.simAction}.`
  );

  return {
    ok: true,
    status: 200,
    sweep: sentinelState.sweepCount,
    diagnostics: snapshot,
    stages,
    proposals,
    verdict,
  };
}
