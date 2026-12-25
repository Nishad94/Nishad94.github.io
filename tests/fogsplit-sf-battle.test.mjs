import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SF_MAX_HP, SF_MAX_ROUNDS, SF_MOVES, SF_TYPES, SF_TYPE_HELP, advanceSfBattle, createSfBattle,
} from '../fogsplit/sf-battle.js';

const counter = { rally: 'brace', brace: 'feint', feint: 'rally' };
const losesToRival = { rally: 'feint', brace: 'rally', feint: 'brace' };

test('starts with full HP and exactly three documented choices; only legal moves advance', () => {
  const battle = createSfBattle(' fog ', 'TIDE');
  assert.equal(battle.playerType, 'Fog');
  assert.equal(battle.rivalType, 'Tide');
  assert.equal(battle.playerHp, SF_MAX_HP);
  assert.equal(battle.rivalHp, SF_MAX_HP);
  assert.equal(battle.turn, 1);
  assert.equal(battle.status, 'playing');
  assert.match(battle.log, /rival shows their next move/i);
  assert.deepEqual(SF_MOVES.map(move => move.id), ['rally', 'brace', 'feint']);
  assert.ok(SF_MOVES.every(({ label, description }) => label && /beats .*loses to/i.test(description)));
  assert.ok(SF_MOVES.some(move => move.id === battle.rivalNext));
  assert.strictEqual(advanceSfBattle(battle, 'constructor'), battle);
  assert.throws(() => createSfBattle('Unknown', 'Fog'), RangeError);
  assert.throws(() => createSfBattle('Fog', null), RangeError);
});

test('each preview has a working counter, a losing move, and a matched move', () => {
  let battle = createSfBattle('Fog', 'Fog');
  const seen = new Set();
  while (battle.status === 'playing') {
    const preview = battle.rivalNext;
    seen.add(preview);
    const source = Object.freeze({ ...battle });
    const good = advanceSfBattle(source, counter[preview]);
    const bad = advanceSfBattle(source, losesToRival[preview]);
    const match = advanceSfBattle(source, preview);
    assert.equal(good.playerHp, source.playerHp);
    assert.ok(good.rivalHp < source.rivalHp);
    assert.equal(bad.rivalHp, source.rivalHp);
    assert.ok(bad.playerHp < source.playerHp);
    assert.equal(match.playerHp, source.playerHp - 3);
    assert.equal(match.rivalHp, Math.max(0, source.rivalHp - 3));
    assert.match(good.log, /Nice counter/);
    assert.deepEqual(good, advanceSfBattle(source, counter[preview]));
    battle = good;
  }
  assert.equal(seen.size, 3);
});

test('published type relationships match damage in both directions', () => {
  const edges = [['Fog', 'Neon'], ['Sun', 'Fog'], ['Tide', 'Sun'], ['Hill', 'Tide'], ['Neon', 'Hill']];
  assert.deepEqual(SF_TYPES, ['Fog', 'Sun', 'Tide', 'Hill', 'Neon']);
  for (const [strong, weak] of edges) {
    assert.ok(SF_TYPE_HELP[strong].includes(`2 extra damage against ${weak}`));
    assert.ok(SF_TYPE_HELP[weak].includes(`2 less against ${strong}`));
    const battle = createSfBattle(strong, weak);
    assert.equal(advanceSfBattle(battle, counter[battle.rivalNext]).rivalHp, SF_MAX_HP - 11);
    assert.equal(advanceSfBattle(battle, losesToRival[battle.rivalNext]).playerHp, SF_MAX_HP - 7);
    const reverse = createSfBattle(weak, strong);
    assert.equal(advanceSfBattle(reverse, counter[reverse.rivalNext]).rivalHp, SF_MAX_HP - 7);
    assert.equal(advanceSfBattle(reverse, losesToRival[reverse.rivalNext]).playerHp, SF_MAX_HP - 11);
    const match = advanceSfBattle(battle, battle.rivalNext);
    assert.equal(match.rivalHp, SF_MAX_HP - 5);
    assert.equal(match.playerHp, SF_MAX_HP - 1);
  }
  const neutral = createSfBattle('Fog', 'Tide');
  assert.equal(advanceSfBattle(neutral, counter[neutral.rivalNext]).rivalHp, SF_MAX_HP - 9);
});

test('following previews wins in 6–9 rounds in every matchup, including a disadvantaged type', () => {
  for (const playerType of SF_TYPES) {
    for (const rivalType of SF_TYPES) {
      let battle = createSfBattle(playerType, rivalType);
      for (let i = 0; i < SF_MAX_ROUNDS && battle.status === 'playing'; i++) {
        assert.equal(battle.turn, i + 1);
        battle = advanceSfBattle(battle, counter[battle.rivalNext]);
      }
      assert.equal(battle.status, 'won', `${playerType} vs ${rivalType}`);
      assert.ok(battle.turn >= 6 && battle.turn <= 9);
      assert.equal(battle.playerHp, SF_MAX_HP);
      assert.equal(battle.rivalHp, 0);
      assert.equal(battle.rivalNext, '');
      assert.strictEqual(advanceSfBattle(battle, 'rally'), battle);

      let recovery = createSfBattle(playerType, rivalType);
      for (let i = 0; i < SF_MAX_ROUNDS && recovery.status === 'playing'; i++) {
        const choices = i < 2 ? losesToRival : counter;
        recovery = advanceSfBattle(recovery, choices[recovery.rivalNext]);
      }
      assert.equal(recovery.status, 'won', `${playerType} vs ${rivalType} after two mistakes`);
    }
  }
});

test('a knockout ends immediately, including a simultaneous knockout', () => {
  const start = createSfBattle('Fog', 'Fog');
  const loss = advanceSfBattle({ ...start, playerHp: 2 }, losesToRival[start.rivalNext]);
  assert.equal(loss.status, 'lost');
  assert.equal(loss.playerHp, 0);
  assert.equal(loss.turn, 1);
  assert.match(loss.log, /Your rival won/);

  const draw = advanceSfBattle({ ...start, playerHp: 2, rivalHp: 2 }, start.rivalNext);
  assert.equal(draw.status, 'draw');
  assert.equal(draw.playerHp, 0);
  assert.equal(draw.rivalHp, 0);
  assert.equal(draw.rivalNext, '');
});

test('the round limit settles unfinished battles by remaining HP, with ties allowed', () => {
  for (const [status, pickFirst] of [
    ['won', preview => counter[preview]],
    ['lost', preview => losesToRival[preview]],
    ['draw', preview => preview],
  ]) {
    const start = createSfBattle('Hill', 'Hill');
    let battle = advanceSfBattle(start, pickFirst(start.rivalNext));
    for (let round = 2; round <= SF_MAX_ROUNDS; round++) {
      assert.equal(battle.status, 'playing');
      battle = advanceSfBattle(battle, battle.rivalNext);
    }
    assert.equal(battle.status, status);
    assert.equal(battle.turn, SF_MAX_ROUNDS);
    assert.ok(battle.playerHp > 0 && battle.rivalHp > 0);
    assert.equal(battle.rivalNext, '');
    assert.match(battle.log, /Round limit reached/);
  }
});
