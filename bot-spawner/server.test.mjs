import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startBattle } from '#server/battle/battle.ts';
import { Random } from '#server/random.ts';
import { cardId, loadDefaults } from '#server/tests/mod-fixtures.mjs';

test('a card lets bots join, on the team of its player, as long as there is room', async () => {
  const mods = await loadDefaults(undefined, 'bot-spawner'), { BattleClass } = mods.variant('private');
  for (const team of [undefined, 1]) {
    const game = startBattle([{ name: 'A', userId: 'a', team }, { name: 'B', userId: 'b', team: team && 2 }], { random: new Random(1), BattleClass });
    const battle = new BattleClass(game, new Random(1)), [first, second] = game.players;
    const use = (player) => {
      player.items = [{ id: 1, modelId: cardId(battle, 'bot-spawner/bot-spawner') }];
      battle.submitPlayerCommand(player.id, { itemIds: [1] });
      return game.events.map(({ action }) => action);
    };
    assert.ok(use(first).includes('join'));
    const bot = game.players[2], { player } = game.events.find(({ action }) => action === 'join');
    assert.deepEqual([bot.id, bot.isBot, bot.team, bot.hp, bot.items.length], [3, true, first.team, 40, 9]);
    assert.deepEqual(player, bot, 'clients learn everything about them, also their cards');
    assert.equal(game.attackTurnPlayerId, second.id);
    use(second);
    assert.equal(game.attackTurnPlayerId, bot.id, 'their first turn comes in the same round');
    assert.equal(game.players[3].team, second.team);
    for (let count = 5; count <= 9; count++) battle.addPlayer({ isBot: true });
    game.attackTurnPlayerId = first.id;
    const actions = use(first);
    assert.ok(actions.includes('safe') && !actions.includes('join'), 'nobody joins a full battle');
    assert.equal(game.players.length, 9);
  }
});
