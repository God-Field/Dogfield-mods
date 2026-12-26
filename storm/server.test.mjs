import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battleWith, loadDefaults } from '#server/tests/mod-fixtures.mjs';

test('lightning does not strike once the game is won', async () => {
  const mods = await loadDefaults(undefined, 'storm');
  for (let seed = 1; seed <= 20; seed++) {
    const { battle, game, attacker, defender } = battleWith(mods, 'thunderstorm', ['storm/thunder-rod']);
    battle.random.seed = seed;
    game.gf = 4;
    attacker.hp = 5;
    defender.hp = 1;
    battle.submit(attacker.userId, { itemIds: [1], targetPlayerId: defender.id });
    battle.submit(defender.userId, {});
    assert.deepEqual([game.isOver, attacker.dead, attacker.hp], [true, undefined, 5], `seed ${seed}`);
  }
});

test('lightning strikes everybody once before it strikes somebody again', async () => {
  const { battle, game, attacker, defender } = battleWith(await loadDefaults(undefined, 'storm'), 'thunderstorm', []);
  const strike = () => { game.gf += 4; battle.onTurnEnd(attacker); return [attacker.hp, defender.hp]; };
  game.gf = 0;
  assert.deepEqual(strike().sort(), [50, 60]);
  assert.deepEqual(strike(), [50, 50]);
  assert.deepEqual(strike().sort(), [40, 50]);
  assert.deepEqual(strike(), [40, 40]);
});
