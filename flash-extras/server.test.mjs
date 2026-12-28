import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomService } from '#server/rooms/service.ts';
import { Random } from '#server/random.ts';
import { Store } from '#server/store.ts';
import { loadNamed } from '#server/tests/mod-fixtures.mjs';
import { entries } from './book.ts';
import { pages } from './pages.ts';

const ID = 'flash-extras', DUEL = 'flash-duel', SPIRIT = 'flash-spirit', refused = { status: 403 };
const mods = await loadNamed(ID), Rooms = mods.mods.get(ID).extendRooms(RoomService);
let rooms;
beforeEach(() => { rooms = new Rooms(new Store(), { random: new Random(1), mods }); });

const ask = (userId, name, data) => rooms.invoke(`${ID}:${name}`, userId, { data });
const give = (userId, account) => rooms.playerData(ID, userId, account);
const purse = (userId) => { const { coins, beads } = ask(userId, 'state'); return [coins, beads]; };
const queue = (userId) => rooms.invoke('create-room', userId, { mode: DUEL, userName: userId.toUpperCase() }).roomId;
const enter = (userId, players) => ask(userId, 'enter', { name: 'A', players }).roomId;
const roomOf = (mode, roomId) => rooms.store.get(rooms.path(mode, roomId));
const leave = (userId, mode, roomId) => rooms.invoke('leave-room', userId, { mode, roomId });
/** The turn ends with nobody but `survivors`, by user ID. */
function end(mode, roomId, survivors) {
  const room = rooms.store.getRoomForUpdate(rooms.path(mode, roomId)), battle = rooms.openRoomBattle(room, mode);
  for (const player of room.game.players) if (!survivors.includes(player.userId)) Object.assign(player, { hp: 0, items: [], guardian: undefined });
  battle.finishTurn();
  rooms.finishGame(room, mode);
  rooms.publish(mode, roomId, room);
  return room;
}

test('a duel costs coins or the ticket, and pays the winner', () => {
  give('b', { hasTicket: true, bonus: 21 });
  const roomId = queue('a');
  assert.deepEqual(ask('c', 'state').counts, [0, 1, 1]);
  assert.equal(queue('b'), roomId);
  assert.deepEqual([purse('a'), purse('b'), ask('b', 'state').hasTicket, ask('a', 'state').counts], [[950, 0], [1000, 0], false, [2, 0, 1]]);
  const { game } = roomOf(DUEL, roomId);
  assert.deepEqual([game.tiebreakGF, game.players.map(({ alias }) => alias)], [undefined, [undefined, undefined]]);
  const room = end(DUEL, roomId, ['a']);
  assert.deepEqual([purse('a'), purse('b'), room.mods[ID].rewards], [[1021, 2], [1000, 0], { [room.game.players.find(({ userId }) => userId === 'a').id]: { coins: 71, beads: 2 } }]);
  assert.deepEqual(ask('a', 'state').round, { game: 1, win: 1, draw: 0 });
  // They have met in this round.
  assert.notEqual(queue('a'), queue('b'));
});

test('two who fall together share the bonus, and whoever leaves loses at once', () => {
  let roomId = queue('a');
  queue('b');
  end(DUEL, roomId, []);
  assert.deepEqual([purse('a'), purse('b'), ask('b', 'state').round], [[975, 1], [975, 1], { game: 1, win: 0, draw: 1 }]);
  roomId = queue('c');
  queue('d');
  leave('c', DUEL, roomId);
  assert.equal(roomOf(DUEL, roomId).game.isOver, true);
  assert.deepEqual([purse('c'), purse('d'), ask('c', 'state').round.game], [[950, 0], [1000, 2], 1]);
});

test('fifteen duels make a round, whose score is a bonus for the next one', () => {
  give('a', { round: { game: 14, win: 8, draw: 0 }, opponents: ['z'] });
  const roomId = queue('a');
  queue('b');
  end(DUEL, roomId, ['b']);
  const { round, bonus, years } = ask('a', 'state'), [{ rounds }] = Object.values(years);
  assert.deepEqual([round.game, bonus, rounds.map(({ game, win }) => [game, win]), rooms.playerData(ID, 'a').opponents], [0, 26, [[15, 8]], []]);
});

test('nobody plays without coins', () => {
  give('a', { coins: 49 });
  assert.throws(() => queue('a'), refused);
  assert.throws(() => enter('a', 2), refused);
  assert.throws(() => rooms.invoke('create-room', 'b', { mode: SPIRIT, userName: 'B' }), refused);
});

test('caves open one after another, and pay for a win', () => {
  assert.throws(() => enter('a', 3), refused);
  const roomId = enter('a', 2);
  assert.deepEqual([purse('a'), roomOf(SPIRIT, roomId).game.players.map(({ name }) => name).sort()], [[950, 0], ['A', 'Spirit 1']]);
  assert.equal(enter('a', 2), roomId, 'going back costs nothing');
  end(SPIRIT, roomId, ['a']);
  assert.deepEqual([purse('a'), ask('a', 'state').spirit], [[1010, 2], { 2: { game: 1, score: 2, best: 0 } }]);
  give('a', { spirit: { 2: { game: 99, score: 0, best: 0 }, 3: { game: 9, score: 9, best: 0 } } });
  leave('a', SPIRIT, enter('a', 2));
  assert.deepEqual(ask('a', 'state').caves.map(({ isOpen }) => isOpen), [true, true, false, false, false], 'after 100 games, even without a win');
  end(SPIRIT, enter('a', 3), ['a']);
  assert.equal(ask('a', 'state').caves[2].isOpen, true);
  assert.equal(roomOf(SPIRIT, enter('a', 5)).game.players.length, 5);
});

test('there are 30 minutes to come back to a cave', () => {
  const roomId = enter('a', 2), path = rooms.path(SPIRIT, roomId), now = Date.now();
  rooms.checkPresence(now);
  rooms.checkPresence(now + 29 * 60_000);
  const room = rooms.store.getRoomForUpdate(path);
  room.game.updatedAt = new Date(0).toISOString();
  assert.equal(rooms.kickTimedOutPlayer(room, SPIRIT), false);
  assert.equal(roomOf(SPIRIT, roomId).users.length, 1);
  rooms.checkPresence(now + 31 * 60_000);
  assert.deepEqual([ask('a', 'state').cave, ask('a', 'state').spirit[2].game], [null, 1]);
});

test('the lottery has a prize every 20 hours, and beads open the book', () => {
  const { coins } = ask('a', 'draw'), account = ask('a', 'state');
  assert.deepEqual([account.coins, account.hasTicket, account.canDraw], [1000 + coins, coins === 0, false]);
  assert.throws(() => ask('a', 'draw'), refused);
  give('a', { drawnAt: Date.now() - 20 * 3_600_000, beads: 19, book: [...entries.keys()].slice(1) });
  ask('a', 'draw');
  assert.deepEqual(ask('a', 'unlock'), { id: 0 });
  give('a', { beads: 10 });
  assert.throws(() => ask('a', 'unlock'), refused);
  give('b', { beads: 9 });
  assert.throws(() => ask('b', 'unlock'), refused);
});

test('every entry has one place in the book, and only the lost pictures are missing', () => {
  assert.deepEqual(pages.flat(2).filter((id) => id !== null).sort((a, b) => a - b), [...entries.keys()]);
  assert.equal(entries.filter(({ image }) => image === null).length, 94);
});

test('the records count what killed the loser', () => {
  const card = (battle, name) => battle.catalog.find((item) => item.name === name && item.giftRate > 0).id;
  /** The first player of a duel acts, and the other one never defends. Tells what killed whom, and what is in the records. */
  const fight = (user, act) => {
    const roomId = queue(user);
    queue(`${user}2`);
    const room = rooms.store.getRoomForUpdate(rooms.path(DUEL, roomId)), battle = rooms.openRoomBattle(room, DUEL);
    const player = battle.requirePlayer(room.game.attackTurnPlayerId), other = room.game.players.find((candidate) => candidate !== player);
    for (const each of room.game.players) Object.assign(each, { hp: 1, mp: 99, cp: 0, items: [], curses: [], guardian: undefined });
    act({ battle, player, other, play: (names, target = other) => {
      player.items = names.map((name, index) => ({ id: index + 1, modelId: card(battle, name) }));
      battle.submitPlayerCommand(player.id, { itemIds: names.map((_, index) => index + 1), targetPlayerId: target.id });
      if (battle.attack) battle.submitPlayerCommand(battle.expectedCommandPlayerId, { itemIds: [] });
    } });
    assert.equal(room.game.isOver, true, user);
    rooms.finishGame(room, DUEL);
    rooms.publish(DUEL, roomId, room);
    const yearOf = ({ userId }) => Object.values(ask(userId, 'state').years)[0];
    return { player: yearOf(player), other: yearOf(other) };
  };
  const weapon = fight('a', ({ play }) => play(['God Sword']));
  assert.deepEqual([weapon.player.beat, weapon.other.die, weapon.player.die], [{ weapons: 1, none: 1 }, { weapons: 1, none: 1 }, undefined]);
  assert.deepEqual(fight('b', ({ play }) => play(['<Fireball>'])).other.die, { miracles: 1, fire: 1 });
  assert.deepEqual(fight('c', ({ other, play }) => { other.hp = 99; play(['Shadow Dart']); }).other.die, { weapons: 1, darkness: 1 });
  const ill = fight('d', ({ battle, player }) => { player.curses = ['hell']; battle.finishTurn(); });
  assert.deepEqual([ill.player.die, ill.other.beat], [{ disease: 1 }, { disease: 1 }]);
  assert.deepEqual(fight('e', ({ battle, other }) => { other.mp = 0; battle.applyStatChange(other, 'cp', -5); battle.finishTurn(); }).other.die, { poverty: 1 });
  assert.deepEqual(fight('f', ({ player, play }) => play(['God Sword'], player)).player.die, { suicide: 1 });
});
