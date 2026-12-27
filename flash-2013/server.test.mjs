import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startBattle } from '#server/battle/battle.ts';
import { flashItems } from '#server/flash/catalog.ts';
import { Random } from '#server/random.ts';
import { loadNamed, playOut } from '#server/tests/mod-fixtures.mjs';
import { cardKey } from '#src/domain/mod-content.ts';

const mods = await loadNamed('flash-2013'), { BattleClass } = mods.variant('flash-2013');
const { catalog } = BattleClass.prototype;
const card = (name) => catalog.find((other) => other.name === name) ?? assert.fail(name);
const ids = (player, isUsed = false) => player.items.filter(({ modelId, used }) => modelId && !!used === isUsed).map(({ modelId }) => modelId);

/** Two players without cards. Guardians do nothing unless `rules` says so. */
function begin(names = ['A', 'B'], rules = {}) {
  const random = new Random(1), battle = new BattleClass(startBattle(names.map((name) => ({ name, userId: name })), { random, BattleClass }), random);
  Object.assign(battle, { rules: { ...battle.rules, guardianActionPercent: 0, ...rules } });
  const { players } = battle.game;
  for (const player of players) player.items = [];
  const deal = (player, ...cards) => { player.items.push(...cards.map((name, index) => ({ id: player.items.length + index + 1, modelId: card(name).id }))); };
  const play = (player, itemIds, more = {}) => {
    battle.game.attackTurnPlayerId = player.id;
    battle.submitPlayerCommand(player.id, { itemIds, ...more });
  };
  return { battle, players, deal, play, answer: (player, itemIds = []) => battle.submitPlayerCommand(player.id, { itemIds }) };
}
const actions = ({ game }) => game.events.map(({ action }) => action);
const repeat = (count, name) => Array(count).fill(name);

test('it deals the cards of 2013, and other modes keep theirs', () => {
  assert.equal(catalog.filter(({ giftRate }) => giftRate > 0).length, flashItems.filter(({ embeddedWeight }) => embeddedWeight > 0).length);
  assert.equal(begin().battle.rules.initialItems, 10);
  assert.equal(mods.variant('training').isVanilla, true);
});

test('bots finish battles', () => {
  for (const mode of ['flash-2013', 'flash-2013-training']) for (let seed = 1; seed <= 15; seed++) {
    playOut(mods.variant(mode).BattleClass, seed, 2 + seed % 8, ({ game }) => {
      for (const player of game.players) {
        if (player.dead) continue;
        assert.ok(ids(player).length <= 17 && ids(player, true).length <= 7, 'one more than fits, until the turn is over');
        assert.ok(!game.mods['flash-2013'].hp[player.id] === !player.guardian, 'only guardians have HP');
      }
    });
  }
});

test('everybody has one turn in a round, and the order changes', () => {
  const { battle, players } = begin(['A', 'B', 'C', 'D', 'E']), orders = new Set();
  battle.game.gf = 1;
  let round = [players[0].id];
  for (let turn = 1; turn < 40; turn++) {
    if (round.length === 5) {
      assert.equal(new Set(round).size, 5);
      orders.add(round.join());
      round = [];
    }
    if (round.length) assert.equal(battle.state.waiting.length, 5 - round.length);
    battle.advanceTurn();
    round.push(battle.game.attackTurnPlayerId);
  }
  assert.ok(orders.size > 3);
});

test('a guardian loses HP first and leaves without any', () => {
  const { battle, players: [, player] } = begin();
  battle.setGuardian(player);
  battle.applyDamage(player, 15);
  assert.deepEqual([player.hp, battle.state.hp[player.id]], [40, 5]);
  battle.applyDamage(player, 12);
  assert.deepEqual([player.hp, player.guardian, battle.state.hp], [33, undefined, {}]);
  battle.setGuardian(player);
  battle.applyDisease(player, 'heaven');
  battle.applyDisease(player, null, true);
  assert.deepEqual([player.hp, player.guardian], [0, undefined], 'nothing helps against the end of Heaven');
});

test('debts are taken from the guardian too', () => {
  const { battle, players: [seller, buyer], deal, play, answer } = begin();
  const { name, price } = catalog.find((other) => other.giftRate > 0 && other.price === 30);
  deal(seller, 'Sell', name);
  Object.assign(buyer, { hp: 30, mp: 1, cp: 0 });
  battle.setGuardian(buyer);
  play(seller, [1, 2], { targetPlayerId: buyer.id });
  answer(buyer);
  assert.deepEqual([buyer.hp, buyer.mp, buyer.guardian], [30 - (price - 1 - 20), 0, undefined]);
  assert.ok(actions(battle).indexOf('sell') < actions(battle).indexOf('flash-2013:damage'));
});

test('illness gets likelier to worsen with every turn until it is cured', () => {
  const { battle, players: [player] } = begin();
  battle.addCurse(player, 'cold');
  battle.applyTurnDisease(player);
  assert.deepEqual([player.curses, battle.state.ill[player.id]], [['cold'], 1], 'never on the first turn');
  battle.state.ill[player.id] = 100;
  battle.applyTurnDisease(player);
  assert.deepEqual([player.curses, battle.state.ill[player.id]], [['fever'], 101]);
  battle.removeCurses(player, false);
  assert.equal(battle.state.ill[player.id], undefined);
});

test('a hand holds 16 cards and 6 used miracles', () => {
  const { battle, players: [player, other], deal, play } = begin();
  deal(player, ...repeat(16, 'Heart Shell'));
  assert.throws(() => play(player, []), 'no prayer with a full hand');
  play(player, [1]);
  const hand = ids(player);
  assert.equal(hand.length, 16);
  other.items = [];
  deal(other, 'Sell', 'Moon Shell');
  play(other, [1, 2], { targetPlayerId: player.id });
  battle.submitPlayerCommand(player.id, { itemIds: [] });
  assert.deepEqual(ids(player), hand, 'the sold card is lost');
  const miracles = catalog.filter(({ category, giftRate }) => category.key === 'miracles' && giftRate > 0).slice(0, 7);
  player.items = miracles.map(({ id }, index) => ({ id: index + 1, modelId: id, used: true }));
  battle.refillConsumedSlots(player);
  assert.deepEqual(ids(player, true), miracles.slice(1).map(({ id }) => id), 'the oldest is forgotten');
});

test('weapons can be discarded, and the Mortar cannot', () => {
  const { players: [player], deal, play } = begin();
  deal(player, 'Dangerous Pestle', 'Dangerous Mortar', 'Moon Shell');
  play(player, [0, 1, 2]);
  assert.deepEqual(ids(player), [card('Dangerous Mortar').id, card('Moon Shell').id]);
  player.items.push({ id: 9, modelId: card('<Song>').id, used: true });
  assert.throws(() => play(player, [0, 9]), 'used miracles stay');
});

test('the Mortar makes the Pestle ten times stronger', () => {
  const { battle, players: [player, holder], deal, play } = begin();
  deal(player, 'Dangerous Pestle');
  deal(holder, 'Dangerous Mortar');
  play(player, [1]);
  assert.equal(battle.game.events.find(({ action }) => action === 'dealDamage').damage, 300);
  assert.ok(holder.dead);
});

test('with Mirage the Pestle strikes every enemy, and those with a Mortar harder', () => {
  const { battle, players: [player, holder, other], deal, play, answer } = begin(['A', 'B', 'C']);
  deal(player, 'Dangerous Pestle', '<Mirage>');
  deal(holder, 'Dangerous Mortar');
  play(player, [1, 2]);
  answer(other);
  assert.deepEqual([holder.dead, other.hp, player.hp], [true, 10, 40]);
});

test('phenomena do what they did', () => {
  const cause = (id, change = () => {}) => {
    const { battle, players, deal } = begin(['A', 'B', 'C']);
    for (const player of players) battle.setGuardian(player);
    change(players, deal);
    battle.applyItemEffect(players[0], players[0], catalog.find((other) => cardKey(other) === `phenomena/${id}`));
    return { battle, players };
  };
  for (const player of cause('tornado').players) assert.deepEqual([player.hp, player.guardian], [1, undefined]);
  for (const { cp } of cause('gold-mountain').players) assert.equal(cp, 99);
  for (const { curses } of cause('mushroom-outbreak').players) assert.deepEqual(curses, ['dream']);
  for (const { guardian } of cause('solar-eclipse').players) assert.ok(guardian);
  const { players } = cause('magnetic-storm', ([first, second], deal) => {
    deal(first, ...repeat(3, 'Moon Shell'));
    deal(second, 'Heart Shell');
    second.items.push({ id: 2, modelId: card('<Song>').id, used: true });
  });
  assert.deepEqual(players.map((player) => ids(player).length), [3, 1, 0], 'hands keep their size');
  assert.equal(ids(players[1], true).length, 1, 'and used miracles their player');
});

test('the Broom leaves the Mortar', () => {
  const { battle, players: [player, target], deal, play, answer } = begin();
  deal(player, 'Night Broom');
  deal(target, 'Dangerous Mortar');
  play(player, [1], { targetPlayerId: target.id });
  answer(target);
  assert.ok(ids(target).includes(card('Dangerous Mortar').id));
});

test('Fog hides which teammate is chosen', () => {
  const chosen = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const { battle, players: [player, ...others], deal, play } = begin(['A', 'B', 'C', 'D']);
    battle.random.seed = seed;
    for (const other of [player, ...others.slice(0, 2)]) other.team = 1;
    others[2].team = 2;
    player.curses = ['fog'];
    deal(player, 'Moon Drop');
    play(player, [1], { targetPlayerId: others[0].id });
    chosen.add(battle.attack.targetPlayerId);
  }
  assert.deepEqual([...chosen].sort(), [2, 3]);
});
