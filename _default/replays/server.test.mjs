import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createServer } from '#server/http/server.ts';
import { Random } from '#server/random.ts';
import { RoomService } from '#server/rooms/service.ts';
import { Store } from '#server/store.ts';
import { ReplayStore } from './store.ts';
import { loadDefaults, loadNamed } from '#server/tests/mod-fixtures.mjs';

const root = mkdtempSync(join(tmpdir(), 'replays-'));
after(() => rmSync(root, { recursive: true }));
const newDirectory = () => mkdtempSync(join(root, 'data-'));
const running = (directory) => readdirSync(join(directory, 'replays/running'));
const load = (directory, id) => JSON.parse(gunzipSync(new ReplayStore(join(directory, 'replays')).read(id)).toString());

/** The rooms of a server that saves its state in a directory. */
async function openRooms(directory, seed, mods) {
  mods ??= await loadNamed('replays');
  const rooms = new RoomService(new Store(join(directory, 'state.json')), { random: new Random(seed), mods });
  mods.mods.get('replays')?.onServer({ get() {} }, rooms);
  return rooms;
}
const list = (rooms, userId, data) => rooms.invoke('replays:list', userId, { data });
const replayOf = (rooms, { path }) => rooms.store.get(path).mods?.replays?.id;

function startTraining(rooms, userId = 'account-of-ann') {
  const { roomId } = rooms.invoke('create-room', userId, { mode: 'training', userName: 'Ann', lang: 'en' });
  rooms.invoke('start-game', userId, { mode: 'training', roomId, playerCount: 3, gf: 50 });
  return { roomId, userId, path: `modes/training/rooms/${roomId}` };
}
/** Ann prays, forgives and declines until the game is over, or for this many updates. */
function play(rooms, { path, userId, roomId }, updates = Infinity) {
  const seen = [];
  const watch = (room) => { if (room?.game) seen.push(room.game); };
  rooms.store.on(path, watch);
  for (let step = 0; step < 2000 && new Set(seen.map(({ updateCount }) => updateCount)).size < updates; step++) {
    const before = rooms.store.get(path).game;
    if (before.isOver) break;
    rooms.advanceBotTurns();
    const { game } = rooms.store.get(path);
    if (game.isOver || game.updateCount !== before.updateCount) continue;
    // The server decides what a player without a choice does, so any legal move will do.
    const bots = rooms.store.getRoomForUpdate(path);
    for (const player of bots.game.players) player.isBot = true;
    const { command } = rooms.openRoomBattle(bots, 'training').botCommand();
    rooms.invoke('submit-command', userId, { mode: 'training', roomId, command });
  }
  rooms.store.off(path, watch);
  return seen;
}

test('a finished game is kept with every update and without accounts', async () => {
  const directory = newDirectory(), rooms = await openRooms(directory, 5), game = startTraining(rooms);
  const first = rooms.store.get(game.path).game;
  assert.equal(replayOf(rooms, game), undefined, 'a game that goes on has no replay');
  assert.deepEqual(list(rooms, game.userId).replays, [], 'nobody can look into a game that goes on');
  const published = [first, ...play(rooms, game)], id = replayOf(rooms, game);
  const replay = load(directory, id);
  assert.deepEqual(replay.updates.map(({ updateCount }) => updateCount), published.map((_, index) => index + 1));
  const names = (value) => JSON.parse(JSON.stringify(value).replaceAll(game.userId, `player-${first.players.find(({ userId }) => userId).id}`));
  assert.deepEqual(replay.updates, names(published), 'what the clients received, and nothing else');
  assert.ok(!JSON.stringify(replay).includes(game.userId));
  assert.equal(replay.setup, undefined, 'the game had no mods');
  assert.deepEqual(running(directory), []);

  const [summary] = list(rooms, game.userId).replays;
  assert.equal(summary.id, id);
  assert.equal(summary.players.length, 3);
  assert.equal(summary.players[summary.seat - 1].name, 'Ann');
  assert.equal(summary.players.filter(({ isBot }) => isBot).length, 2);
  assert.ok(!JSON.stringify(list(rooms, 'somebody else')).includes(game.userId));
  assert.equal(list(rooms, 'somebody else').replays[0].seat, undefined);
  assert.deepEqual(list(rooms, 'somebody else', { mine: true }).replays, []);
  assert.throws(() => list(rooms, 'somebody else', { before: 7 }), { status: 400 });

  rooms.invoke('reset-game', game.userId, { mode: 'training', roomId: game.roomId });
  rooms.invoke('start-game', game.userId, { mode: 'training', roomId: game.roomId, playerCount: 2, gf: 50 });
  assert.equal(replayOf(rooms, game), undefined, 'the next game has another replay');
  play(rooms, game);
  assert.notEqual(replayOf(rooms, game), id);
  assert.equal(list(rooms, game.userId).replays.length, 2);
});

test('rooms stay as they are without mods, also for the engine and the bot player of a plugin', async () => {
  const mods = await loadNamed('replays');
  assert.equal(mods.content.mods[0].chosenBy, 'player');
  for (const mode of ['training', 'private', 'duel']) assert.ok(mods.variant(mode).isVanilla, mode);
});

test('what mods keep secret stays out of replays', async () => {
  const directory = newDirectory(), rooms = await openRooms(directory, 5, await loadDefaults(undefined, 'replays,same-luck')), game = startTraining(rooms);
  assert.ok(rooms.store.getRoomForUpdate(game.path).game.secrets['same-luck']);
  const published = [rooms.store.get(game.path).game, ...play(rooms, game)], replay = load(directory, replayOf(rooms, game));
  assert.deepEqual(replay.setup.mods, ['same-luck']);
  assert.deepEqual(replay.updates.map((update) => Object.keys(update).sort()), published.map((update) => Object.keys(update).sort()));
  assert.ok(!/secrets|serverTurn/.test(JSON.stringify(replay)));
});

test('people who join late or leave early have played too', async () => {
  const mods = await loadDefaults(undefined, 'replays,bot-spawner');
  const change = (run) => ({ member, battle }) => battle((current) => run(current, member));
  mods.mods.get('bot-spawner').actions = {
    enter: change((battle, { id, name }) => battle.addPlayer({ userId: id, name })),
    remove: change((battle, { id }) => {
      const player = battle.game.players.find(({ userId }) => userId === id);
      Object.assign(player, { hp: 0, dead: true });
      battle.removePlayer(player);
    }),
    end: change((battle) => {
      for (const player of battle.alive.slice(1)) battle.applyDamage(player, player.hp, true);
      for (const player of battle.game.players) player.items = [];
      battle.resolveDeaths();
    }),
  };
  const directory = newDirectory(), rooms = await openRooms(directory, 5, mods);
  const people = ['account-of-ann', 'account-of-bob', 'account-of-cat', 'account-of-dan'];
  const { roomId } = rooms.invoke('create-room', people[0], { mode: 'private', userName: 'Ann', password: 'x', lang: 'en' }), room = { mode: 'private', roomId };
  for (const id of people.slice(1)) rooms.invoke('join-room', id, { ...room, userName: id.slice(-3) });
  for (const id of people.slice(0, 2)) rooms.invoke('make-entry', id, { ...room, team: 0 });
  rooms.invoke('start-game', people[0], room);
  for (const id of people.slice(2)) rooms.invoke('bot-spawner:enter', id, room);
  rooms.invoke('bot-spawner:remove', people[3], room);
  for (let step = 0; step < 9 && list(rooms, people[0]).replays.length === 0; step++) rooms.invoke('bot-spawner:end', people[0], room);
  const [{ id, players }] = list(rooms, people[0]).replays;
  assert.equal(players.length, 3);
  assert.deepEqual(people.map((userId) => Boolean(list(rooms, userId, { mine: true }).replays[0]?.seat)), [true, true, true, true]);
  assert.equal(list(rooms, people[2]).replays[0].seat, 3);
  assert.equal(list(rooms, people[3]).replays[0].seat, 4);
  assert.ok(!JSON.stringify(load(directory, id)).includes('account-of'));
});

test('a recording goes on after a restart, also when the last update was not saved', async () => {
  const directory = newDirectory(), file = join(directory, 'state.json');
  const rooms = await openRooms(directory, 8), game = startTraining(rooms);
  play(rooms, game, 5);
  const state = readFileSync(file);
  play(rooms, game, 2);
  // The server stopped between recording an update and saving the room, and in the middle of writing a line.
  writeFileSync(file, state);
  appendFileSync(join(directory, 'replays/running', running(directory)[0]), '{"players":[{"id":1,"na');

  const again = await openRooms(directory, 9);
  const { updateCount } = again.store.get(game.path).game, published = play(again, game);
  const { updates } = load(directory, replayOf(again, game));
  assert.deepEqual(updates.map((update) => update.updateCount), Array.from({ length: updates.length }, (_, index) => index + 1));
  assert.deepEqual(updates[updateCount].events, published.find((update) => update.updateCount === updateCount + 1).events);
});

test('games without a beginning or an end leave nothing behind', async () => {
  const directory = newDirectory(), without = await openRooms(directory, 3, await loadNamed('')), game = startTraining(without);
  play(without, game, 3);
  const rooms = await openRooms(directory, 3);
  assert.ok(play(rooms, game).at(-1).isOver);
  assert.equal(replayOf(rooms, game), undefined);
  assert.deepEqual([running(directory), list(rooms, game.userId).replays], [[], []]);

  const { roomId } = startTraining(rooms, 'somebody');
  assert.equal(running(directory).length, 1);
  rooms.invoke('leave-room', 'somebody', { mode: 'training', roomId });
  assert.deepEqual(running(directory), [], 'an abandoned game is forgotten at once');

  startTraining(rooms, 'somebody else');
  assert.equal(running(directory).length, 1);
  // The rooms are gone, for example because the mods changed.
  rmSync(join(directory, 'state.json'));
  await openRooms(directory, 3);
  assert.deepEqual(running(directory), []);
});

test('a game goes on when its recording cannot be saved', async (t) => {
  const directory = newDirectory(), rooms = await openRooms(directory, 5);
  const errors = t.mock.method(console, 'error', () => {});
  rmSync(join(directory, 'replays'), { recursive: true });
  const game = startTraining(rooms);
  assert.ok(play(rooms, game).at(-1).isOver);
  assert.equal(replayOf(rooms, game), undefined);
  assert.ok(errors.mock.callCount() > 0);
});

test('the list has pages, survives a lost index and forgets old games only when asked to', async (t) => {
  const directory = newDirectory(), rooms = await openRooms(directory, 1), folder = join(directory, 'replays');
  for (let index = 0; index < 23; index++) play(rooms, startTraining(rooms));
  const first = list(rooms, 'account-of-ann');
  assert.deepEqual([first.replays.length, first.hasMore], [20, true]);
  const second = list(rooms, 'account-of-ann', { before: first.replays.at(-1).id, mine: true });
  assert.deepEqual([second.replays.length, second.hasMore], [3, false]);
  const ids = [...first.replays, ...second.replays].map(({ id }) => id);
  assert.equal(new Set(ids).size, 23);

  rmSync(join(folder, 'index.jsonl'));
  writeFileSync(join(folder, 'broken.json.gz'), 'no replay');
  const errors = t.mock.method(console, 'error', () => {});
  const restored = new ReplayStore(folder);
  errors.mock.restore();
  assert.deepEqual(new Set(restored.list('x').replays.map(({ id }) => id)), new Set(ids.slice(0, 20)));

  // Pretend that the oldest game ended long ago.
  const index = readFileSync(join(folder, 'index.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  index[0].endedAt = '2020-01-01T00:00:00.000Z';
  writeFileSync(join(folder, 'index.jsonl'), index.map((entry) => `${JSON.stringify(entry)}\n`).join(''));
  assert.ok(new ReplayStore(folder).read(index[0].id), 'kept forever');
  t.after(() => { delete process.env.REPLAY_DAYS; });
  process.env.REPLAY_DAYS = 'soon';
  await assert.rejects(openRooms(directory, 1), /REPLAY_DAYS must be a number of days/);
  process.env.REPLAY_DAYS = '30';
  await openRooms(directory, 1);
  assert.ok(!readdirSync(folder).includes(`${index[0].id}.json.gz`));
  assert.ok(readdirSync(folder).includes(`${index[1].id}.json.gz`));
});

test('the server hands out finished games to every account', async (t) => {
  const start = async (options) => {
    const app = await createServer({ botInterval: 0, ...options });
    t.after(() => app.server.close());
    const { token } = (await app.server.inject({ method: 'POST', url: '/api/auth' })).json();
    const headers = { authorization: `Bearer ${token}` };
    return {
      ...app,
      get: (url, more) => app.server.inject({ url, headers: { ...headers, ...more } }),
      list: async (data) => (await app.server.inject({ method: 'POST', url: '/api/functions/replays:list', headers, payload: { data } })).json(),
    };
  };
  const { server, rooms, get, list } = await start({ mods: await loadNamed('replays'), store: new Store(join(newDirectory(), 'state.json')) });
  const game = startTraining(rooms);
  play(rooms, game);
  const id = replayOf(rooms, game);
  assert.equal((await server.inject(`/api/replays/${id}`)).statusCode, 403, 'like every other document');
  assert.equal((await list()).replays[0].id, id);
  assert.deepEqual(await list({ mine: true }), { replays: [], hasMore: false });
  const plain = (await get(`/api/replays/${id}`)).json();
  const packed = await get(`/api/replays/${id}`, { 'accept-encoding': 'gzip, br' });
  assert.equal(packed.headers['content-encoding'], 'gzip');
  assert.deepEqual(JSON.parse(gunzipSync(packed.rawPayload).toString()), plain);
  for (const other of ['nothing', '..%2Findex', '__proto__']) assert.equal((await get(`/api/replays/${other}`)).statusCode, 404, other);

  const unsaved = await start({ mods: await loadNamed('replays') });
  play(unsaved.rooms, startTraining(unsaved.rooms));
  assert.deepEqual(await unsaved.list(), { replays: [], hasMore: false }, 'a server that saves nothing has no replays');
});
