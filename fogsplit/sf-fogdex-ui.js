import { SF_CREATURES, SF_HABITATS, SF_TRANSIT, advanceSfFogdex, getSfSurvey } from './sf-fogdex.js';
import { renderSfCreatureArt } from './sf-creature-art.js';
import { SF_MAX_HP, SF_MOVES, SF_TYPE_HELP, createSfBattle, advanceSfBattle } from './sf-battle.js';
import { renderSfGolf } from './sf-golf.js';
import { renderSfCycling } from './sf-cycling.js';
import { gameMilestone } from '../assets/game-bridge.js';

const dayNow = () => Math.floor(Date.now() / 86_400_000);
const challengeNames = { golf: 'Presidio Short Course', cycling: 'Embarcadero Ride' };
const scoreText = (id, score) => id === 'golf' ? `${score} ${score === 1 ? 'stroke' : 'strokes'}` : `${(score / 1000).toFixed(2)} s`;

function reward(id, source, amount) {
  window.dispatchEvent(new CustomEvent('fogsplit:reward', { detail: { id, source, amount } }));
}

export function mountSfFogdex({ body, heading, eyebrow, read, write, conditions, focusTarget, button, text, leave }) {
  let cleanup;
  let screen;
  const grid = () => text('section', '', 'sf-fogdex-grid');
  const back = () => button('Back to Fogdex & city games', home);
  const subtitle = value => text('p', value, 'sf-story-meta');
  const state = () => read().fogdex;

  function change(action) {
    const next = advanceSfFogdex(state(), action);
    if (next === state()) return false;
    write(next);
    return true;
  }

  function dispose() {
    cleanup?.();
    cleanup = undefined;
  }

  function page(title, label = 'SAN FRANCISCO FIELD JOURNAL', next = title) {
    const same = screen === next;
    screen = next;
    eyebrow.textContent = label;
    heading.textContent = title;
    body.replaceChildren();
    if (!same) body.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }

  function home() {
    dispose();
    page('Fogdex & city games');
    const data = state();
    const recommended = !data.active ? ['Find your first companion in the Presidio.', 'Visit the Presidio', () => habitat('presidio')]
      : !read().introDone ? ['Tell Lark what happened to the fog.', 'Open the SF story log', leave]
      : !data.badge ? ['Meet Lark for your first friendly match.', 'Challenge Lark', leader]
      : ['The badge points to a new signal on Twin Peaks.', 'Follow the Twin Peaks signal', finale];
    const objective = text('section', '', 'sf-fogdex-card');
    objective.append(text('h3', 'Your next step'), text('p', recommended[0]), button(recommended[1], recommended[2], true));
    const actions = grid();
    actions.append(button(`Habitats · ${data.sightings.length} / ${Object.keys(SF_CREATURES).length} seen`, habitats),
      button(`Scrapbook · ${data.companions.length} companions`, scrapbook),
      button('City challenges', games), button('Transit stops', transit),
      button('Daily field survey', survey));
    if (data.badge) actions.append(button('Visit Lark for a rematch', leader));
    body.append(objective, actions, button('Back to SF story log', leave));
  }

  function habitats() {
    page('Habitats');
    const places = grid();
    for (const id of Object.keys(SF_CREATURES)) {
      const creature = SF_CREATURES[id];
      const place = SF_HABITATS[creature.habitat];
      const choice = button(place.name, () => habitat(creature.habitat));
      choice.append(text('small', state().sightings.includes(id) ? creature.name : creature.cue, 'sf-story-meta'));
      places.append(choice);
    }
    body.append(text('p', 'Visit a district and look for signs. Some creatures only appear at certain times or after a street discovery.'), places, back());
  }

  function habitat(id, scan = false, arrival = '') {
    const spot = SF_HABITATS[id];
    if (!scan) focusTarget(spot);
    const now = conditions();
    const day = dayNow();
    const wasDone = state().surveyDay === day;
    if (scan) change({ type: 'scan', id, conditions: now, day });
    page(spot.name, `${now.phase} · ${now.weather === 'dry' ? 'Dry' : 'Rain'}`, id);
    if (arrival) body.append(subtitle(arrival));
    const scanButton = button('Look for signs', () => habitat(id, true), true);
    body.append(scanButton);
    if (scan) {
      const idFound = state().sightings.find(key => SF_CREATURES[key].habitat === id);
      const clue = Object.values(SF_CREATURES).find(creature => creature.habitat === id)?.cue;
      const report = text('div', '', 'sf-fogdex-grid');
      report.setAttribute('role', 'status');
      if (idFound) report.append(creatureCard(idFound, () => habitat(id, true)));
      else report.append(text('p', `No tracks right now. ${clue ?? ''}`));
      if (!wasDone && state().surveyDay === day) {
        report.append(text('strong', 'Daily survey logged.'));
        gameMilestone('fogsplit', 'daily-survey');
      }
      body.append(report);
      if (!idFound) scanButton.focus();
    } else {
      const creature = Object.values(SF_CREATURES).find(entry => entry.habitat === id);
      if (creature) body.append(subtitle(creature.cue));
    }
    body.append(button('All habitats', habitats), back());
  }

  function creatureCard(id, refresh) {
    const creature = SF_CREATURES[id];
    const data = state();
    const card = text('section', '', 'sf-fogdex-card sf-creature-card');
    card.append(renderSfCreatureArt(creature), text('h3', creature.name), subtitle(`${creature.type} · ${SF_HABITATS[creature.habitat].name}`),
      text('p', creature.entry));
    if (!data.companions.includes(id)) card.append(button(`Befriend ${creature.name}`, () => {
      if (change({ type: 'befriend', id })) reward(`fogdex:companion:${id}`, 'fogdex', 5);
      refresh();
      heading.focus();
    }, true));
    else if (data.active === id) card.append(text('strong', 'Active companion'));
    else card.append(button('Make active companion', () => {
      change({ type: 'select', id });
      refresh();
      heading.focus();
    }));
    return card;
  }

  function scrapbook() {
    page('Field scrapbook');
    const data = state();
    const notes = grid();
    if (!data.sightings.length) notes.append(text('p', 'No sightings yet. Start at the Presidio.'));
    for (const id of data.sightings) notes.append(creatureCard(id, scrapbook));
    if (data.badge) notes.append(text('p', 'Keepsake: Ferry Signal Badge · 40 XP'));
    if (data.surveyCount > 0) notes.append(text('p', `Field Survey stamps: ${data.surveyCount} · ${data.surveyCount * 10} XP`));
    for (const id of Object.keys(challengeNames)) {
      if (data[id] !== null) notes.append(text('p', `${challengeNames[id]} personal best: ${scoreText(id, data[id])}`));
    }
    body.append(notes, back());
  }

  function survey() {
    page('Daily field survey');
    const day = dayNow();
    const id = getSfSurvey(day);
    body.append(text('p', state().surveyDay === day
      ? 'Survey finished. A new assignment is posted each day at midnight UTC.'
      : `Today, visit ${SF_HABITATS[id].name} and look for signs. A survey counts even if no creature appears.`),
    button(`Visit ${SF_HABITATS[id].name}`, () => habitat(id), true), back());
  }

  function transit() {
    page('Transit board');
    const stops = grid();
    for (const { id, label } of SF_TRANSIT) stops.append(button(label, () =>
      habitat(id, false, `Arrived at ${SF_HABITATS[id].name} · no fare charged.`)));
    body.append(text('p', 'Choose a route for a free ride straight to its district. These are simplified game routes.'), stops, back());
  }

  function leader() {
    focusTarget(SF_HABITATS.ferry);
    page('Lark · Ferry Building captain', 'THE MISSING FOG · FIRST BADGE');
    const data = state();
    body.append(text('p', read().introDone && data.active
      ? 'Lark: “My Tide partner can pick up the signal. Show me how you and your companion work together.”'
      : 'Complete The Missing Fog and befriend a companion to unlock the match.'));
    if (read().introDone && data.active) body.append(button(data.badge ? 'Start a friendly rematch' : 'Start friendly match', () =>
      { gameMilestone('fogsplit', 'battle-started'); battle(createSfBattle(SF_CREATURES[state().active].type, 'Tide')); }, true));
    body.append(back());
  }

  function battle(match) {
    page('Ferry signal match', 'FRIENDLY TURN-BASED MATCH');
    const rival = SF_CREATURES['brine-bell'];
    const active = SF_CREATURES[state().active];
    const stats = grid();
    stats.classList.add('sf-battle-stats');
    for (const [creature, hp, side] of [[active, match.playerHp, '-active'], [rival, match.rivalHp, '-rival']]) {
      const card = text('div', '', 'sf-fogdex-card');
      const bar = text('progress', '');
      bar.max = SF_MAX_HP;
      bar.value = hp;
      bar.setAttribute('aria-label', `${creature.name} HP`);
      card.append(renderSfCreatureArt(creature, side), text('strong', creature.name),
        subtitle(`${creature.type} · ${hp} HP`), bar);
      stats.append(card);
    }
    const report = text('p', match.log);
    report.setAttribute('role', 'status');
    body.append(stats, report);
    if (match.status === 'playing') {
      const moves = grid();
      moves.classList.add('sf-battle-moves');
      const rivalMove = SF_MOVES.find(move => move.id === match.rivalNext);
      moves.append(text('p', `Turn ${match.turn} · Next rival move: ${rivalMove.label}`));
      for (const move of SF_MOVES) {
        const control = button(move.label, () => {
          battle(advanceSfBattle(match, move.id));
          (Array.from(body.querySelectorAll('button')).find(node => node.textContent.startsWith(move.label)) ?? heading).focus();
        });
        control.title = move.description;
        control.append(text('small', `Beats ${SF_MOVES.find(other => other.id === move.beats).label}`, 'sf-story-meta'));
        moves.append(control);
      }
      const types = text('details', '');
      types.append(text('summary', 'How types work'), text('p', SF_TYPE_HELP[active.type]));
      body.append(moves, types, button('Leave friendly match', leader));
    } else {
      if (match.status === 'won' && change({ type: 'badge' })) reward('battle:ferry-signal-badge', 'battle', 12);
      if (match.status === 'won') body.append(text('strong', 'Ferry Signal Badge · 40 XP'), button('Follow the Twin Peaks signal', finale, true));
      else body.append(text('p', 'No progress lost. Try a different move or bring another companion.'));
      body.append(button('Return to Lark', leader), back());
    }
  }

  function finale() {
    focusTarget(SF_HABITATS.peaks);
    page('A signal from Twin Peaks', 'THE MISSING FOG · NEXT CHAPTER');
    body.append(text('p', 'At the summit, Lark’s badge pulses three times. Sutro Tower sends three pulses back, even though its lights are dark. Fog is gathering around its feet.'),
      subtitle('Chapter complete. The summit mystery continues in a future chapter.'), back());
  }

  function games() {
    dispose();
    page('City challenges');
    body.append(text('p', 'Try a short round or a timed ride. Your first finish earns XP; your best score stays in the scrapbook.'),
      button('Golf · Presidio Short Course', () => game('golf'), true),
      button('Cycling · Embarcadero Ride', () => game('cycling'), true), back());
  }

  function game(id) {
    page(challengeNames[id], 'CITY CHALLENGE');
    if (id === 'golf') focusTarget(SF_HABITATS.presidio);
    const play = grid();
    const onFinish = ({ score, label, completed = true }) => {
      if (!completed) {
        result.textContent = 'Try another round to record a score.';
        return;
      }
      change({ type: 'record', id, score });
      reward(`${id}:${crypto.randomUUID()}`, id, 6);
      result.textContent = `${label} · Personal best: ${scoreText(id, state()[id])}`;
    };
    const result = text('p', '');
    result.setAttribute('role', 'status');
    body.append(play, result, button('Back to city challenges', games));
    const render = id === 'golf' ? renderSfGolf : renderSfCycling;
    cleanup = render(play, {
      onFinish, button, text, focusTarget,
      onStart: () => gameMilestone('fogsplit', `${id}-started`),
      followTarget: spot => focusTarget(spot, { continuous: true })
    });
  }

  return { home, dispose };
}
