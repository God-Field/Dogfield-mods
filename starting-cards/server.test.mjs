import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '#server/battle/battle.ts';
import { cardKey } from '#src/domain/mod-content.ts';
import { createServer } from '#server/http/server.ts';
import { findMods } from '#server/mod-files.ts';
import { loadMods } from '#server/mods.ts';

test('Starting cards gives everybody what they chose, and nothing that the room does not deal', async (t) => {
  const mods = await loadMods(findMods(undefined, 'starting-cards,storm'));
  // Bots would play before anybody can look at their opening hands.
  t.mock.method(Battle.prototype, 'stepBots', () => {});
  const { server, store, rooms } = await createServer({ botInterval: 0, mods });
  try {
    const choose = (userId, cards) => rooms.invoke('starting-cards:choose', userId, { data: cards });
    const start = (mode, ids, settings, on = ['starting-cards']) => {
      const { roomId } = rooms.invoke('create-room', ids[0], { mode, userName: 'A', password: `${Math.random()}` }), room = { mode, roomId };
      rooms.invoke('set-mods', ids[0], { ...room, mods: on, settings: { 'starting-cards': settings } });
      if (mode === 'private') for (const id of ids) {
        if (id !== ids[0]) rooms.invoke('join-room', id, { ...room, userName: id });
        rooms.invoke('make-entry', id, { ...room, team: 0 });
      }
      rooms.invoke('start-game', ids[0], { ...room, playerCount: 9, gf: null });
      const { players } = store.get(`modes/${mode}/rooms/${roomId}`).game;
      assert.ok(players.every((player) => !('startingCards' in player)));
      const { catalog } = mods.variant(mode, { mods: on }).BattleClass.prototype;
      const names = (player) => player.items.filter(({ modelId }) => modelId > 0).map(({ modelId }) => cardKey(catalog.find((card) => card.id === modelId)));
      return { of: (id) => names(players.find(({ userId }) => userId === id)), bots: players.filter(({ isBot }) => isBot).map(names) };
    };
    const [sword, dew] = ['weapons/god-sword', 'sundries/smile-dew'];
    choose('a', [sword, dew, 'nope', 'storm/thunder-rod', sword]);
    choose('b', [dew, dew, dew]);
    const melee = start('private', ['a', 'b', 'c'], {});
    assert.deepEqual(melee.of('a').slice(0, 3), [sword, dew, sword]);
    assert.deepEqual(melee.of('b').slice(0, 3), [dew, dew, dew]);
    assert.deepEqual(['a', 'b', 'c'].map((id) => melee.of(id).length), [9, 9, 9], 'the rest is random');
    choose('b', Array(20).fill(dew));
    assert.deepEqual(start('private', ['a', 'b'], {}).of('b'), Array(18).fill(dew), 'as many as fit');
    assert.equal(start('private', ['a', 'b'], { cards: 12 }).of('b').length, 12);
    assert.equal(start('private', ['a', 'c'], { cards: 1 }).of('a')[0], sword);
    assert.ok(start('training', ['a'], {}, ['starting-cards', 'storm']).of('a').includes('storm/thunder-rod'));
    const isLikeMine = (hand) => hand[0] === sword && hand[1] === dew && hand[2] === sword;
    assert.equal(start('training', ['a'], { bots: true }).bots.filter(isLikeMine).length, 8);
    assert.equal(start('training', ['a'], {}).bots.filter(isLikeMine).length, 0);
    for (const bad of [null, 'x', [1], Array(37).fill(sword), ['x'.repeat(101)]]) assert.throws(() => choose('a', bad), /400/);
  } finally {
    await server.close();
  }
});
