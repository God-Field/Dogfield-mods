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

test('the server only gives cards to whoever can watch', async () => {
  const mods = await loadDefaults(undefined, 'spectator');
  const player = (id, team, dead) => ({ id, team, dead, name: `${id}`, hp: 1, mp: 0, cp: 0, items: [] });
  /** Whose cards a dead and a living player of the first team, one without a team and somebody who only watches can see. */
  const seen = (settings) => {
    const { BattleClass } = mods.variant('private', { mods: ['spectator'], settings: { spectator: settings } });
    const players = [player(1, 1, true), player(2, 1), player(3, 2), player(4, undefined, true)];
    const battle = new BattleClass({ gf: 1, attackTurnPlayerId: 2, updateCount: 1, events: [], players });
    return [players[0], players[1], players[3], undefined].map((viewer) => players.filter((owner) => owner !== viewer && battle.canSeeHand(viewer, owner)).map(({ id }) => id).join(''));
  };
  assert.deepEqual(seen({ deadPlayers: true, teammatesOnly: true }), ['2', '', '123', '1234']);
  assert.deepEqual(seen({ deadPlayers: true, teammatesOnly: false }), ['234', '', '123', '1234']);
  assert.deepEqual(seen({ deadPlayers: false, teammatesOnly: false }), ['', '', '', '1234']);
});
