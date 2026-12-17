import { MAPS, GRID_SIZE, TICK_MS } from './sim.js';
import { SUBWAY_FARE_TOKENS, formatRailAmount, settleActionPayment } from './economy.js';

const bridgeZ = (MAPS.nyc.bridges.find(b => b.id === 'manhattan').y / GRID_SIZE - 0.5) * 14;
export const SUBWAY_STATIONS = Object.freeze([
  ['96 St', -2.25, -5.7],
  ['86 St', -2.25, -4.95],
  ['72 St', -2.25, -4.1],
  ['Lexington Av/63 St', -3.2, -3.6],
  ['57 St–7 Av', -4.85, -3.2],
  ['Times Sq–42 St', -4.85, -2.25],
  ['34 St–Herald Sq', -4.2, -1.6],
  ['14 St–Union Sq', -3.2, -0.6],
  ['Canal St', -1.6, bridgeZ],
  ['DeKalb Av', 1.55, bridgeZ],
  ['Atlantic Av–Barclays Ctr', 2.45, 0.95],
  ['Prospect Park', 3.4, 1.65],
  ['Church Av', 3.65, 2.45],
  ['Newkirk Plaza', 3.9, 3.3],
  ['Kings Hwy', 4.4, 4.15],
  ['Brighton Beach', 4.8, 5.25],
  ['Coney Island–Stillwell Av', 3.1, 5.7]
].map(([name, x, z]) => Object.freeze({ name, x, z })));

const SECOND = 1000 / TICK_MS;
const fare = formatRailAmount('FOG', SUBWAY_FARE_TOKENS);
const station = index => SUBWAY_STATIONS[index].name;
const validStop = index => Number.isInteger(index) && index >= 0 && index < SUBWAY_STATIONS.length;
const beats = ['Clap', 'Tap'];

export function currentSubwayStop(trip) {
  if (!trip) return null;
  const { from, to, progress } = trip;
  return from + Math.trunc(progress * (to - from));
}

function challenge(trip) {
  if (trip.round === 0) {
    const direction = Math.sign(trip.to - trip.from);
    const next = trip.from + direction;
    const other = validStop(trip.from - direction) ? trip.from - direction : next + direction;
    const choices = [station(next), station(other)];
    if (trip.pattern[0]) choices.reverse();
    return { title: 'Conductor’s cab', prompt: `First stop after ${station(trip.from)} on this model?`,
      choices, answer: choices.indexOf(station(next)) };
  }
  if (trip.round <= 3) {
    return { title: 'Busker’s car', prompt: `Echo the rhythm: ${trip.pattern.map(i => beats[i]).join(' · ')}. Beat ${trip.round}/3`,
      choices: beats, answer: trip.pattern[trip.round - 1] };
  }
  return { title: `Encore · ${trip.score}/4`, prompt: 'Set complete. Enjoy the skyline!', choices: [] };
}

function play(trip, choice) {
  const { choices, answer } = challenge(trip);
  if (!choices[choice]) return;
  const correct = choice === answer;
  if (correct) trip.score++;
  trip.feedback = `${correct ? 'Hit!' : 'Miss.'} ${choices[answer]} · ${trip.score}/4`;
  trip.round++;
}

export function createSubway({ panel, button, getLedger, getState, onFare }) {
  const queue = [];
  const aboard = {};
  const arrivals = {};
  let nextDeparture = 0;
  const find = selector => panel.querySelector(selector);
  const busy = actor => !!aboard[actor] || queue.some(t => t.actor === actor);

  function reset() {
    queue.length = 0;
    nextDeparture = 0;
    aboard.human = aboard.agent = null;
    arrivals.human = arrivals.agent = '';
    if (panel) {
      button.hidden = getState()?.mapId !== 'nyc';
      toggle(false);
      find('#q-from').value = '5';
      find('#q-to').value = '10';
      find('#q-error').textContent = '';
    }
  }

  function ride(request = {}) {
    const state = getState();
    if (state?.mapId !== 'nyc' || (state.shiftComplete && !state.endless)) return { ok: false, error: 'no_service' };
    if (!request || typeof request !== 'object' || Array.isArray(request) ||
        Object.keys(request).some(k => !['actor', 'from', 'to', 'idempotencyKey'].includes(k))) {
      return { ok: false, error: 'invalid_commute' };
    }
    const { actor = 'human', from = 5, to = 10, idempotencyKey = String(state.tick) } = request;
    if (!['human', 'agent'].includes(actor) || !validStop(from) || !validStop(to) || from === to ||
        typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) return { ok: false, error: 'invalid_commute' };

    const ledger = getLedger();
    const payment = { actor, actionType: 'SUBWAY_FARE', idempotencyKey: `subway:${actor}:${idempotencyKey}` };
    if (ledger.seenIdempotencyKeys.has(payment.idempotencyKey)) return settleActionPayment(ledger, state, payment);
    if (busy(actor)) return { ok: false, error: 'already_riding' };

    // One boarding slot per departure, allocated in payment order. Rides can overlap.
    const boardAt = Math.max(state.tick + SECOND, nextDeparture);
    const duration = (16 + Math.abs(to - from)) * SECOND;
    if (!state.endless && state.elapsedMs + (boardAt + duration - state.tick) * TICK_MS > state.shiftDurationMs) {
      return { ok: false, error: 'shift_ending' };
    }
    const result = settleActionPayment(ledger, state, payment);
    if (!result.ok || result.deduped) return result;

    nextDeparture = boardAt + 2 * SECOND;
    const seed = from + 3 * to + ledger.metrics.txCount;
    queue.push({ actor, from, to, boardAt, duration, round: 0, score: 0, feedback: '',
      pattern: [seed & 1, (seed >> 1) & 1, 1 - (seed & 1)] });
    render();
    onFare?.(result.receipt);
    return result;
  }

  function step() {
    const { mapId, tick } = getState();
    if (mapId !== 'nyc') return;
    const ledger = getLedger();
    if (ledger.agentAutoPilot && tick % (40 * SECOND) === 10 * SECOND && !busy('agent') &&
        ledger.accounts.agentWalletTokens >= 2 * SUBWAY_FARE_TOKENS) {
      const south = Math.floor(tick / (40 * SECOND)) % 2 === 0;
      ride({ actor: 'agent', from: south ? 4 : 12, to: south ? 12 : 4 });
    }
    if (queue.length && queue[0].boardAt <= tick) {
      const trip = queue.shift();
      aboard[trip.actor] = trip;
    }
    for (const actor of ['agent', 'human']) {
      const trip = aboard[actor];
      if (!trip) continue;
      const elapsed = tick - trip.boardAt;
      if (actor === 'agent' && trip.round < 4 && elapsed >= (trip.round + 1) * 3 * SECOND) {
        play(trip, challenge(trip).answer);
      }
      if (elapsed >= trip.duration) {
        arrivals[actor] = `Arrived at ${station(trip.to)} · ${trip.score}/4`;
        aboard[actor] = null;
      }
    }
    render();
  }

  function getTrip() {
    const trip = aboard.human;
    if (!trip) return null;
    const { from, to, boardAt, duration } = trip;
    return { from, to, progress: Math.min(1, (getState().tick - boardAt) / duration) };
  }

  function status(actor) {
    const slot = queue.findIndex(t => t.actor === actor);
    if (slot !== -1) return `Queue #${slot + 1} · ${station(queue[slot].from)} → ${station(queue[slot].to)}`;
    const trip = aboard[actor];
    if (!trip) return arrivals[actor] || 'Ready';
    const game = actor === 'agent' ? ` · ${challenge(trip).title}${trip.round < 4 ? ` ${trip.score}/4` : ''}` : '';
    return `Aboard → ${station(trip.to)}${game}`;
  }

  function toggle(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      render();
      find('#q-close').focus();
    }
  }

  function render() {
    if (!panel || panel.hidden) return;
    const text = (selector, value) => {
      const el = find(selector);
      if (el.textContent !== value) el.textContent = value;
    };
    const accounts = getLedger().accounts;
    text('#q-wallet', `Shared wallet ${accounts.agentWalletTokens.toFixed(2)} · Public fund ${accounts.transitFundTokens.toFixed(2)} FOG`);
    for (const actor of ['human', 'agent']) {
      text(`#q-${actor}`, `${actor === 'human' ? 'You' : 'Agent'} · ${status(actor)}`);
      find(`[data-ride="${actor}"]`).disabled = busy(actor);
    }
    const trip = aboard.human;
    find('#q-car').hidden = !trip;
    if (!trip) return;
    const commute = getTrip();
    const { to, progress } = commute;
    const current = currentSubwayStop(commute);
    const next = current + Math.sign(to - current);
    text('#q-stop', `Next · ${station(next)}`);
    find('progress').value = progress;
    const { title, prompt, choices } = challenge(trip);
    text('#q-title', title);
    text('#q-prompt', prompt);
    text('#q-feedback', trip.feedback);
    for (const i of [0, 1]) {
      const selector = `[data-play="${i}"]`;
      find(selector).hidden = !choices.length;
      text(selector, choices[i] || '');
    }
  }

  if (panel) {
    const options = SUBWAY_STATIONS.map(({ name }, i) => `<option value="${i}">${name}</option>`).join('');
    panel.setAttribute('aria-label', 'NYC Subway');
    button.setAttribute('aria-controls', panel.id);
    panel.innerHTML = `
      <header><span>Q</span><strong>Broadway Express</strong><button type="button" id="q-close" aria-label="Close subway">×</button></header>
      <p>NYC · Selected stops via Manhattan Bridge<br>Public utility · No bids or surge · ${fare} per ride</p>
      <section id="q-car" hidden>
        <div id="q-stop"></div>
        <progress aria-label="Commute progress" max="1"></progress>
        <div aria-live="polite"><strong id="q-title"></strong><p id="q-prompt"></p><span id="q-feedback"></span></div>
        <div class="q-pair"><button type="button" data-play="0"></button><button type="button" data-play="1"></button></div>
        <div id="subway-passengers"></div>
      </section>
      <div class="q-pair">
        <label>From<select id="q-from">${options}</select></label>
        <label>To<select id="q-to">${options}</select></label>
        <button type="button" data-ride="human">Pay &amp; ride</button>
        <button type="button" data-ride="agent">Pay for agent</button>
      </div>
      <p id="q-error" role="alert"></p>
      <div role="status"><p id="q-human"></p><p id="q-agent"></p></div>
      <footer id="q-wallet"></footer>`;
    const close = () => { toggle(false); button.focus(); };
    button.addEventListener('click', () => toggle(panel.hidden));
    find('#q-close').addEventListener('click', close);
    for (const el of [button, panel]) {
      el.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Escape' && !panel.hidden) close();
      });
      el.addEventListener('keyup', e => e.stopPropagation());
    }
    panel.addEventListener('click', e => {
      if (e.target.closest('#subway-passengers')) return;
      const { ride: actor, play: choice } = e.target.dataset;
      if (actor) {
        const result = ride({ actor, from: Number(find('#q-from').value), to: Number(find('#q-to').value) });
        find('#q-error').textContent = result.ok ? '' : ({
          invalid_commute: 'Choose two different stops.',
          insufficient_funds: `You need ${fare} in the shared wallet.`,
          shift_ending: 'Not enough time. Continue in Endless mode to ride.'
        }[result.error] || 'No departure available.');
      } else if (choice !== undefined && aboard.human) {
        play(aboard.human, Number(choice));
        render();
      }
    });
  }
  return { reset, step, getTrip, ride, status };
}
