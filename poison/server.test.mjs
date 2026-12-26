import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battleWith, loadDefaults } from '#server/tests/mod-fixtures.mjs';

test('poison hurts each turn, and an antidote ends it', async () => {
  const mods = await loadDefaults(undefined, 'poison');
  const { battle, attacker, defender } = battleWith(mods, 'private', ['poison/poison-dagger'], ['poison/antidote']);
  battle.rules = { ...battle.rules, guardianActionPercent: 0 };
  battle.random.chance = () => false;
  battle.random.value = () => 0.9;
  battle.submit(attacker.userId, { itemIds: [1], targetPlayerId: defender.id });
  battle.submit(defender.userId, {});
  assert.deepEqual([defender.hp, defender.curses], [36, ['poison']]);
  battle.onTurnEnd(defender);
  assert.equal(defender.hp, 33);
  battle.submit(defender.userId, { itemIds: [1] });
  assert.deepEqual([defender.hp, defender.curses ?? []], [38, []]);
});
