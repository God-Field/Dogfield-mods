import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startBattle } from '#server/battle/battle.ts';
import { Random } from '#server/random.ts';
import { loadDefaults } from '#server/tests/mod-fixtures.mjs';

test('spectators learn about every change of a hand', async () => {
  const mods = await loadDefaults(undefined, 'spectator'), { BattleClass } = mods.variant('private', { mods: ['spectator'] });
  for (let seed = 1; seed <= 20; seed++) {
    const random = new Random(seed), hands = new Map();
    // A whole battle in one update, as after the death of the last person.
    const game = startBattle(Array.from({ length: 4 }, (_, index) => ({ name: `Bot ${index}`, isBot: true })), { random, tiebreakGF: 30, stepBots: true, BattleClass });
    assert.ok(game.isOver);
    for (const { action, playerId, items } of game.events) if (action === 'spectator:hand') hands.set(playerId, items);
    const ids = (items) => (items ?? []).filter(({ modelId }) => modelId > 0).map(({ id, modelId }) => `${id} ${modelId}`);
    for (const player of game.players) assert.deepEqual(ids(hands.get(player.id)), ids(player.items), `${seed} ${player.name}`);
  }
});
