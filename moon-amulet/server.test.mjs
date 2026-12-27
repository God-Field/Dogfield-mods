import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startBattle } from '#server/battle/battle.ts';
import { Random } from '#server/random.ts';
import { loadDefaults } from '#server/tests/mod-fixtures.mjs';
import { cardKey } from '#src/domain/mod-content.ts';

const key = 'moon-amulet/moon-amulet';
const cardId = ({ catalog }, key) => catalog.find((card) => cardKey(card) === key).id;
const { BattleClass } = (await loadDefaults(undefined, 'moon-amulet')).variant('private');
/** The first player has the turn and the amulet, and the second one is dead. */
function begin({ teams = [], bots = false } = {}, change = () => {}) {
  const random = new Random(1), users = ['A', 'B', 'C', 'D'].map((name) => ({ name, ...(bots ? { isBot: true } : { userId: name }) }));
  const battle = new BattleClass(startBattle(users, { random, BattleClass }), random), { players } = battle.game, [first, second] = players;
  players.forEach((player, index) => { player.team = teams[index]; });
  first.items = [{ id: 1, modelId: cardId(battle, key) }];
  Object.assign(second, { dead: true, hp: 0, mp: 15, cp: 31, curses: ['hell', 'fog'], items: [{ id: 1, modelId: cardId(battle, 'weapons/holy-sword') }] });
  change(battle, ...players);
  const use = (targetPlayerId) => battle.submitPlayerCommand(first.id, { itemIds: [1], targetPlayerId });
  return { battle, players, first, second, use };
}
const stats = ({ hp, mp, cp }) => [hp, mp, cp];

test('an enemy comes back for half of their MP and money, also in fog, and plays on', () => {
  for (const curses of [[], ['fog']]) {
    const { battle, first, second, use } = begin({}, (_, player) => { player.curses = curses; });
    use(second.id);
    assert.deepEqual([stats(first), stats(second)], [[40, 17, 35], [10, 8, 16]]);
    assert.ok(!second.dead && !second.curses?.length && second.items.length === 1);
    assert.equal(battle.game.attackTurnPlayerId, second.id, 'their turn comes in the same round');
  }
});

test('a team mate keeps everything', () => {
  const { first, second, use } = begin({ teams: [1, 1, 2, 2] });
  use(second.id);
  assert.deepEqual([stats(first), stats(second)], [[40, 10, 20], [10, 15, 31]]);
});

test('without somebody who can come back it is for its player', () => {
  const left = (_, __, second) => { second.isBot = true; };
  for (const [target, change] of [[undefined], [1], [3], [2, left]]) {
    const { first, second, players, use } = begin({}, change);
    use(target);
    assert.deepEqual([first.hp >= 50, first.curses, second.dead, players[2].curses ?? []], [true, ['heaven'], true, []], `target ${target}`);
  }
});

test('what Dream showed as the amulet does not reach the dead', () => {
  const { first, second, use } = begin({}, (battle, player) => {
    player.items[0] = { id: 1, modelId: cardId(battle, 'sundries/heart-dew'), fakeModelId: cardId(battle, key) };
  });
  use(second.id);
  assert.deepEqual([first.hp, second.hp, second.dead], [50, 0, true]);
});

test('bots bring back team mates, and otherwise keep it until they need it', () => {
  const choice = (options, change) => {
    const { battle, first } = begin({ bots: true, ...options }, change), { command } = battle.botCommand();
    assert.equal(first.items.length, 1);
    return command.itemIds ? command.targetPlayerId ?? 'self' : 'keeps';
  };
  assert.equal(choice({ teams: [1, 1, 2, 2] }), 2);
  assert.equal(choice(), 'keeps');
  assert.equal(choice({}, (_, player) => { player.hp = 9; }), 'self');
  assert.equal(choice({}, (_, player) => Object.assign(player, { hp: 9, curses: ['heaven'] })), 'keeps');
});
