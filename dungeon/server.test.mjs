import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startBattle } from '#server/battle/battle.ts';
import { HttpError } from '#server/errors.ts';
import { createServer } from '#server/http/server.ts';
import { findMods } from '#server/mod-files.ts';
import { loadMods } from '#server/mods.ts';
import { Random } from '#server/random.ts';
import { loadDefaults, withMods } from '#server/tests/mod-fixtures.mjs';

test('the waves of the Dungeon come one after another, and the last one ends it', async () => {
  const mods = await loadDefaults(undefined, 'dungeon');
  const { BattleClass } = mods.variant('dungeon', { settings: { dungeon: { waves: 3, rest: 7 } } });
  const game = startBattle([{ name: 'A', userId: 'a', team: 1 }, { name: 'B', userId: 'b', team: 1 }], { random: new Random(1), BattleClass });
  const battle = new BattleClass(game, new Random(1)), monsters = () => game.players.filter(({ team }) => team === 2);
  const clear = () => {
    const player = battle.requirePlayer(game.attackTurnPlayerId);
    for (const monster of monsters()) monster.hp = 0;
    player.items = [];
    battle.submitPlayerCommand(player.id, { itemIds: [] });
    return game.events.map(({ action }) => action);
  };
  assert.deepEqual(monsters().map(({ name, isBot }) => [name, isBot]), [['Slime', true], ['Bat', true]]);
  const [first, second] = game.players;
  second.hp = 20;
  const actions = clear();
  assert.ok(actions.indexOf('leave') < actions.indexOf('dungeon:wave') && actions.indexOf('dungeon:wave') < actions.indexOf('join'));
  assert.deepEqual([game.isOver, game.attackTurnPlayerId, first.hp, second.hp], [undefined, second.id, 47, 27]);
  assert.deepEqual(monsters().map(({ name }) => name), ['Bat', 'Goblin']);
  clear();
  assert.deepEqual([game.mods.dungeon.wave, monsters()[0].name, Boolean(monsters()[0].guardian)], [3, 'Dragon', true]);
  clear();
  assert.equal(game.isOver, true);
  assert.equal(battle.alive.length, 2);

  const lost = startBattle([{ name: 'A', userId: 'a', team: 1 }], { random: new Random(1), BattleClass });
  const last = new BattleClass(lost, new Random(1));
  for (const player of lost.players) player.hp = 0;
  last.finishTurn();
  assert.deepEqual([lost.isOver, lost.mods.dungeon.wave, last.alive.length], [true, 1, 0], 'nobody is left to meet another wave');
});

test('bots finish the Dungeon in every group', async () => {
  const mods = await loadDefaults(undefined, 'dungeon'), { BattleClass } = mods.variant('dungeon');
  let won = 0, lost = 0;
  for (let seed = 1; seed <= 32; seed++) {
    const random = new Random(seed);
    const heroes = Array.from({ length: 1 + seed % 8 }, (_, index) => ({ name: `Hero ${index}`, isBot: true, team: 1 }));
    const game = startBattle(heroes, { random, BattleClass, stepBots: false }), battle = new BattleClass(game, random);
    for (let turn = 0; turn < 6000 && !game.isOver; turn++) {
      const { player, command } = battle.botCommand();
      battle.submitPlayerCommand(player.id, command);
      assert.ok(game.players.length <= 16);
      assert.equal(new Set(game.players.map(({ id }) => id)).size, game.players.length);
    }
    assert.equal(game.isOver, true, `seed ${seed}`);
    if (battle.alive.some(({ team }) => team === 1)) won++; else lost++;
  }
  assert.ok(won > 0 && lost > 0, `${won} won, ${lost} lost`);
});

test('one player can enter the Dungeon, talk to the team, and let somebody else in later', () => withMods({
  'late/mod.json': {},
  'late/server.ts': `export default { actions: { enter: ({ member, battle }) => battle((current) => { current.addPlayer({ userId: member.id, name: member.name, team: 1 }); }) } };`,
}, async (directory) => {
  const mods = await loadMods([...findMods(undefined, 'dungeon'), ...findMods(directory).map((mod) => ({ ...mod, isDefault: true }))]);
  const { server, store, rooms } = await createServer({ botInterval: 0, mods });
  const { roomId } = rooms.createRoom('one', { mode: 'dungeon', userName: 'One', password: 'x' }), room = { mode: 'dungeon', roomId };
  rooms.invoke('join-room', 'two', { ...room, userName: 'Two' });
  const path = [...store.roomDocuments()][0][0], game = () => store.get(path).game;
  assert.throws(() => rooms.invoke('make-entry', 'one', { ...room, team: 1 }), HttpError, 'nobody chooses a team');
  rooms.invoke('make-entry', 'one', { ...room, team: 0 });
  assert.throws(() => rooms.invoke('shuffle-teams', 'one', room), HttpError);
  rooms.invoke('start-game', 'one', room);
  assert.deepEqual(game().players.map(({ team }) => team), [1, 2]);
  rooms.invoke('post-message', 'one', { ...room, text: 'hello', team: 1 });
  assert.equal(store.get(`${path}/messages/team1`).text, 'hello');
  rooms.invoke('late:enter', 'two', room);
  const late = game().players.at(-1);
  assert.deepEqual([late.id, late.userId, late.isBot, late.items.length], [3, 'two', undefined, 9]);
  const saved = store.getRoomForUpdate(path);
  saved.game.attackTurnPlayerId = 3;
  store.set(path, saved);
  const copy = structuredClone(game());
  copy.players[2].isBot = true;
  const { command } = new (mods.variant('dungeon').BattleClass)(copy, new Random(1)).botCommand();
  const { updateCount } = game();
  rooms.invoke('submit-command', 'two', { ...room, command });
  assert.equal(game().updateCount, updateCount + 1, 'they play like everybody else');
  await server.close();
}));
