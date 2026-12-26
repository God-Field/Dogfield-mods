import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '#server/http/server.ts';
import { Random } from '#server/random.ts';
import { loadDefaults } from '#server/tests/mod-fixtures.mjs';

/** A tournament with people A, B and so on. `end` lets somebody win a game, or nobody. */
async function openTournament(t, people, settings = {}, others = '') {
  const mods = await loadDefaults(undefined, `tournament${others}`);
  const { server, store, rooms } = await createServer({ botInterval: 0, mods, random: new Random(3) });
  t.after(() => server.close());
  const mode = 'tournament', path = (id) => `modes/${mode}/rooms/${id}`;
  const send = (action, user, data = {}, id = roomId) => rooms.invoke(action, user, { mode, roomId: id, ...data });
  const { roomId } = rooms.invoke('create-room', 'a', { mode, userName: 'A', password: 'x' });
  for (const name of people) {
    if (name !== 'A') send('join-room', name.toLowerCase(), { userName: name });
    send('make-entry', name.toLowerCase());
  }
  send('set-mods', 'a', { mods: ['tournament', ...others.split(',').filter(Boolean)], settings: { tournament: { players: 2, pause: 0, ...settings } } });
  const hub = () => store.get(path(roomId)), cup = () => hub().mods.tournament;
  const playing = () => cup().rounds.flat().filter(({ isPlaying }) => isPlaying);
  const gameOf = (match) => store.getRoomForUpdate(path(match.roomId));
  const end = (match, winner) => {
    const room = gameOf(match);
    for (const player of room.game.players) player.dead = player.name !== winner;
    room.game.isOver = true;
    rooms.finishGame(room, mode);
    rooms.publish(mode, match.roomId, room);
  };
  const names = (match) => match.players.map((player) => cup().entrants[player]?.name ?? null);
  return { store, rooms, send, hub, cup, playing, gameOf, end, names, path, next: () => { rooms.advanceBotTurns(); return playing(); } };
}

test('a tournament plays its rounds at the same time, and the last two one game after another', async (t) => {
  const { send, hub, cup, next, playing, end, names, gameOf, store, path } = await openTournament(t, [...'ABCDEFGHIJ']);
  send('start-game', 'a');
  assert.deepEqual(cup().rounds.map(({ length }) => length), [8, 4, 2, 1]);
  assert.equal(cup().rounds[0].filter(({ winner }) => winner === 0).length, 6, 'ten players leave six places free');
  assert.equal(new Set(cup().rounds[0].flatMap(names).filter(Boolean)).size, 10);
  assert.equal(next().length, 2);
  const [first, second] = playing();
  const { users, mods, game } = gameOf(first);
  assert.deepEqual(users.map(({ name }) => name).sort(), names(first).sort(), 'both are in already');
  assert.equal(game.players.length, 2);
  assert.ok(mods.tournament.hub);
  assert.deepEqual(game.events.at(-2).names, names(first));
  end(first, null);
  assert.equal(next().length, 2, 'nobody won, so they play again');
  assert.notEqual(playing()[0].roomId, first.roomId);
  for (const match of playing()) end(match, names(match)[1]);
  assert.equal(next().length, 4);
  for (const match of playing()) end(match, names(match)[0]);
  assert.equal(next().length, 1, 'everybody can watch the first semi-final');
  const finalists = [];
  for (let count = 0; count < 2; count++) {
    const [match] = next();
    finalists.push(names(match)[0]);
    end(match, finalists.at(-1));
  }
  const [final] = next();
  assert.deepEqual(names(final), finalists);
  assert.throws(() => send('reset-game', final.players[0] === null ? 'a' : finalists[0].toLowerCase(), {}, final.roomId));
  end(final, finalists[1]);
  assert.equal(cup().rounds[3][0].winner, 1);
  assert.equal(next().length, 0);
  for (const { id } of gameOf(second).users) send('leave-room', id, {}, second.roomId);
  next();
  assert.equal(store.get(path(second.roomId)), null, 'rooms of games go when nobody is in them');
  assert.throws(() => send('tournament:again', 'b'));
  send('tournament:again', 'a');
  assert.equal(cup(), undefined);
  assert.equal(hub().entries.length, 10);
});

test('everybody in a tournament hears each other, whatever game they are in', async (t) => {
  const { send, next, store, path, hub, gameOf } = await openTournament(t, ['A', 'B', 'C', 'D', 'E', 'F']);
  const [roomId] = [...store.roomDocuments()].map(([key]) => key.split('/')[3]);
  send('start-game', 'a');
  const [one, two] = next(), heard = (id) => { const { userId, text, name } = store.get(`${path(id)}/messages/all`) ?? {}; return [userId, text, name]; };
  const [writer] = gameOf(one).users;
  send('post-message', writer.id, { text: 'hi' }, one.roomId);
  for (const id of [roomId, two.roomId]) assert.deepEqual(heard(id), [writer.id, 'hi', writer.name]);
  const { id, name } = hub().users.at(-1);
  send('post-message', id, { text: 'all' });
  for (const other of [one.roomId, two.roomId]) assert.deepEqual(heard(other), [id, 'all', name]);
});

test('contestants of a tournament can talk among themselves, and so can those who watch', async (t) => {
  const { send, next, store, hub, end, names, rooms } = await openTournament(t, ['A', 'B', 'C']);
  send('join-room', 'w', { userName: 'W' });
  assert.throws(() => send('tournament:whisper', 'a', { data: 'early' }));
  send('start-game', 'a');
  const [match] = next(), [winner, loser] = names(match).map((name) => name.toLowerCase());
  const heard = (id) => rooms.playerData('tournament', id).message?.text;
  send('tournament:whisper', loser, { data: 'one' }, match.roomId);
  assert.deepEqual(['a', 'b', 'c', 'w'].map(heard), ['one', 'one', 'one', undefined]);
  end(match, winner.toUpperCase());
  send('tournament:whisper', winner, { data: 'two' });
  for (const { id } of hub().users) assert.equal(heard(id), { [loser]: 'one', w: undefined }[id] ?? (id === 'w' ? undefined : 'two'));
  send('tournament:whisper', loser, { data: 'three' });
  assert.deepEqual([loser, 'w', winner].map(heard), ['three', 'three', 'two']);
  for (const data of ['', ' x', 5, 'x'.repeat(200)]) assert.throws(() => send('tournament:whisper', winner, { data }));
  assert.ok(![...store.roomDocuments()].some(([path]) => JSON.stringify(store.get(`${path}/messages/all`) ?? '').includes('one')));
});

test('a game of a tournament begins when its players are ready, or some time after it can begin', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { send, cup, next, playing, end, names } = await openTournament(t, [...'ABCDEFGH'], { pause: 30 });
  const ready = (name, room) => send('tournament:ready', name.toLowerCase(), {}, room);
  assert.equal(ready('A'), null, 'nothing to be ready for');
  send('start-game', 'a');
  const [first, ...others] = cup().rounds[0].map(names);
  ready(first[0]);
  ready(first[0]);
  assert.equal(next().length, 0);
  ready(first[1]);
  assert.deepEqual(next().map(names), [first]);
  assert.equal(playing()[0].ready, undefined);
  now += 30_000;
  assert.equal(next().length, 4);
  const [match, ...slow] = playing(), { roomId } = match;
  end(match, first[0]);
  now += 60_000;
  for (const other of slow) end(other, names(other)[0]);
  assert.equal(next().length, 0, 'the time only runs once everybody else is done');
  assert.equal(cup().rounds[1][0].startsAt, now + 30_000);
  ready(first[0], roomId);
  assert.equal(next().length, 0);
  ready(others[0][0], slow[0].roomId);
  assert.deepEqual(next().map(names), [[first[0], others[0][0]]]);
});

test('bots are always ready, and begin with the people', async (t) => {
  const { send, next } = await openTournament(t, ['A'], { players: 8, pause: 30 });
  send('start-game', 'a');
  assert.equal(next().length, 0);
  send('tournament:ready', 'a');
  next();
  assert.equal(next().length, 4);
});

test('nobody waits for a semi-final between bots', async (t) => {
  for (let count = 0; count < 5; count++) {
    const { send, cup, next, names } = await openTournament(t, ['A'], { players: 4 });
    send('start-game', 'a');
    const [mine, bots] = [true, false].map((isMine) => cup().rounds[0].findIndex((match) => names(match).includes('A') === isMine));
    next();
    assert.ok(cup().rounds[0][mine].roomId && cup().rounds[0][bots].roomId);
  }
});

test('two-way games have the same luck with switched seats, until somebody has won more', async (t) => {
  const { send, cup, next, end, gameOf } = await openTournament(t, ['A', 'B'], { twoWay: true });
  send('start-game', 'a');
  const hands = ({ game }) => game.players.map(({ items }) => items.map(({ modelId }) => modelId));
  const order = ({ game }) => game.players.map(({ name }) => name);
  const seen = [];
  for (const winner of ['A', 'B', 'A', null]) {
    const [match] = next();
    seen.push(gameOf(match));
    end(match, winner);
  }
  const [first, second, third, fourth] = seen;
  assert.deepEqual(hands(second), hands(first));
  assert.deepEqual(order(second), order(first).toReversed());
  assert.notDeepEqual(hands(first)[0], hands(first)[1]);
  assert.notDeepEqual(hands(third), hands(first), 'the next pair has other luck');
  assert.deepEqual(hands(fourth), hands(third));
  const [[final]] = cup().rounds;
  assert.deepEqual([final.games, final.wins[final.winner]], [4, 2]);
  assert.equal(JSON.stringify(cup()).includes('seed'), false);
  assert.equal(next().length, 0);
});

test('with Same luck, two-way games also deal both players the same', async (t) => {
  const { send, next, end, gameOf } = await openTournament(t, ['A', 'B'], { twoWay: true }, ',same-luck');
  send('start-game', 'a');
  const seen = ['A', 'B', 'A'].map((winner) => {
    const [match] = next(), { game } = gameOf(match);
    end(match, winner);
    const [one, two] = game.players.map(({ items }) => items.map(({ modelId }) => modelId).join());
    assert.equal(one, two);
    return one;
  });
  assert.equal(seen[0], seen[1]);
  assert.notEqual(seen[0], seen[2]);
});

test('a bot plays for whoever leaves a tournament, until they come back', async (t) => {
  const { send, hub, next, gameOf } = await openTournament(t, ['A', 'B']);
  send('start-game', 'a');
  const [match] = next(), isBot = () => !!gameOf(match).game.players.find(({ name }) => name === 'A').isBot;
  assert.equal(isBot(), false);
  send('leave-room', 'a', {}, match.roomId);
  assert.equal(isBot(), true);
  assert.deepEqual(hub().users.map(({ name }) => name), ['B'], 'giving up a game leaves the tournament');
  send('join-room', 'a', { userName: 'A' });
  send('join-room', 'a', { userName: 'A' }, match.roomId);
  assert.equal(isBot(), false);
  send('leave-room', 'a');
  next();
  assert.equal(isBot(), true, 'leaving the tournament also leaves the game');
});

test('bots fill a tournament, and it ends without the people who went away', async (t) => {
  t.mock.method(console, 'error');
  const { send, hub, cup, next, names, playing, store, path } = await openTournament(t, ['A', 'B'], { players: 8 });
  send('join-room', 'c', { userName: 'C' });
  send('start-game', 'a');
  assert.equal(cup().entrants.length, 8);
  assert.equal(next().length, 4);
  const mine = playing().find((match) => names(match).includes('A'));
  // The time is up for everybody, and nobody is there to report it.
  const later = Date.now() + 1e9;
  t.mock.method(Date, 'now', () => later);
  for (let count = 0; count < 20000 && cup().rounds[2][0].winner === undefined; count++) next();
  assert.notEqual(cup().rounds[2][0].winner, undefined);
  assert.deepEqual(hub().users.map(({ name }) => name), ['C']);
  next();
  assert.equal(store.get(path(mine.roomId)), null);
  assert.equal(console.error.mock.callCount(), 0);
});

test('whoever loses the connection comes back into the tournament and the game', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { store, rooms, send, hub, gameOf, next, path } = await openTournament(t, [...'AB']);
  send('start-game', 'a');
  const [match] = next(), hubPath = [...store.roomDocuments()].map(([path]) => path).find((other) => other !== path(match.roomId));
  const seat = () => gameOf(match).game.players.find(({ userId }) => userId === 'a').isBot === true;
  const pass = (seconds) => { t.mock.timers.tick(seconds * 1000); rooms.checkPresence(); };
  const watch = (user) => [hubPath, path(match.roomId)].map((room) => rooms.presence.connect(room, user));
  watch('b');
  const pages = watch('a');
  pages.forEach((close) => close());
  pass(30);
  assert.equal(seat(), true, 'a bot takes over');
  assert.equal(hub().users.length, 2, 'the tournament waits longer');
  pass(30);
  assert.deepEqual(hub().users.map(({ name }) => name), ['B']);
  watch('a');
  send('join-room', 'a', { userName: 'A' }, match.roomId);
  assert.equal(seat(), false);
  assert.deepEqual(hub().users.map(({ name }) => name), ['B', 'A']);
  next();
  assert.ok(gameOf(match).users.some(({ id }) => id === 'a'), 'and they stay');
});
