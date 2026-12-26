import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle, startBattle } from '#server/battle/battle.ts';
import { createServer } from '#server/http/server.ts';
import { Random } from '#server/random.ts';
import { battleWith, loadDefaults, twoPlayers } from '#server/tests/mod-fixtures.mjs';

test('Same luck deals everybody the same cards, and rolls the same', async (t) => {
  const mods = await loadDefaults(undefined, 'same-luck');
  const names = (player) => player.items.map(({ modelId }) => modelId);
  const { game, battle } = battleWith(mods, 'private', []);
  t.mock.method(Battle.prototype, 'stepBots', () => {});
  const start = (choice) => startBattle([...twoPlayers, { name: 'C', isBot: true }], { random: new Random(5), BattleClass: mods.variant('private', choice).BattleClass });
  const same = start(), hands = same.players.map(names);
  assert.equal(hands[0].length, 9);
  assert.deepEqual([hands[1], hands[2]], [hands[0], hands[0]]);
  assert.ok(new Set(hands[0]).size > 3);
  assert.notDeepEqual(names(startBattle(twoPlayers, { random: new Random(6), BattleClass: mods.variant('private').BattleClass }).players[0]), hands[0], 'another battle has other cards');
  const roll = (everything) => {
    const { BattleClass } = mods.variant('private', { mods: ['same-luck'], settings: { 'same-luck': { everything } } });
    return [1, 2].map((id) => Array.from({ length: 5 }, () => {
      game.attackTurnPlayerId = id;
      // Every command opens the battle again.
      return new BattleClass(game, new Random(id)).random.value('hit');
    }));
  };
  const [mine, yours] = roll(true);
  assert.deepEqual(mine, yours);
  assert.equal(new Set(mine).size, 5);
  assert.notDeepEqual(...roll(false));
  battle.addPlayer({ name: 'Late', isBot: true });
  assert.equal(game.players.at(-1).items.length, 9);

  const { server, store, rooms } = await createServer({ botInterval: 0, mods });
  try {
    const { roomId } = rooms.invoke('create-room', 'a', { mode: 'training', userName: 'A' }), path = `modes/training/rooms/${roomId}`;
    rooms.invoke('start-game', 'a', { mode: 'training', roomId, playerCount: 2, gf: null });
    assert.equal('secrets' in store.get(path).game, false, 'nobody can look at the next cards');
    const { seed, counts } = store.getRoomForUpdate(path).game.secrets['same-luck'];
    assert.ok(seed > 0);
    assert.deepEqual(counts, { 'giftModel:1': 9, 'giftModel:2': 9 });
  } finally {
    await server.close();
  }
});
