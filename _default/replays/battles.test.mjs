/** Watches whole recorded games without a browser and compares the end of every turn with what the server knew. */
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {build} from 'esbuild';
import {openBattle} from '#server/battle/battle.ts';
import {Random} from '#server/random.ts';
import {RoomService} from '#server/rooms/service.ts';
import {Store} from '#server/store.ts';
import {loadDefaults, loadLively, loadNamed} from '#server/tests/mod-fixtures.mjs';
import {ReplayStore} from './store.ts';

const root = resolve(import.meta.dirname, '../../..');
const directory = mkdtempSync(join(tmpdir(), 'replay-test-'));
after(() => rmSync(directory, {recursive: true}));

/** The parts of a browser that the battle asks for. Animations end at once. */
function pretendBrowser(content) {
  const element = () => new Proxy(function () {}, {get: (_, key) => key === Symbol.toPrimitive ? () => '' : element(), apply: element, set: () => true});
  const target = {addEventListener() {}, removeEventListener() {}};
  const define = values => { for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, {value, configurable: true, writable: true}); };
  define({
    window: globalThis, location: {search: '', reload() { throw new Error('The page would reload'); }}, navigator: {language: 'en', languages: ['en']},
    matchMedia: () => ({matches: false, ...target}), localStorage: {getItem: key => key === 'godfield.local.identity' ? '{"uid":"me","token":""}' : null, setItem() {}, removeItem() {}}, Worker: class { postMessage() {} }, CSSStyleSheet: class { replaceSync() {} },
    document: {body: {animate: () => ({finished: Promise.resolve()})}, documentElement: element(), createElement: element, ...target},
    godfieldLocalServer: true,
    fetch: async path => path.startsWith('/api') ? new Response('{}') : path === '/mods.json' ? new Response(JSON.stringify(content), {headers: {ETag: 'test'}})
      : new Response(readFileSync(join(root, 'public', path))),
  });
}
/** A client of its own, because the cards of mods cannot be taken away again. */
async function loadClient(name, content) {
  const outfile = join(directory, `${name}.mjs`);
  await build({
    stdin: {resolveDir: join(root, 'modern/src'), loader: 'ts', contents: `
      import client from '#replays/client.tsx';
      import {addClientMods} from './mods/registry';
      export {readRecording, enterReplay} from '#replays/recording.ts';
      export {openAfter, openAtStart, play, prepare} from '#replays/watching.ts';
      export {initializeFirebase, loadTranslations} from './platform';
      export const start = () => addClientMods([{id: 'replays', client}]);
    `},
    bundle: true, format: 'esm', platform: 'browser', target: 'es2022', outfile, logLevel: 'error',
    jsx: 'automatic', jsxImportSource: 'preact', external: ['/fonts/*', '/images/*'], loader: {'.woff2': 'empty', '.css': 'empty'},
    alias: {'#replays': join(root, 'mods/_default/replays')},
  });
  pretendBrowser(content);
  const client = await import(outfile);
  await client.loadTranslations();
  await client.initializeFirebase();
  client.start();
  return client;
}

/** Plays games in which the built-in bot decides for every person, and returns their replays. */
async function record(seeds, mode, mods) {
  mods ??= await loadNamed('replays');
  const games = mkdtempSync(join(directory, 'games-')), all = [];
  // As the server puts it together.
  const Rooms = [...mods.mods.values()].reduce((Result, {extendRooms}) => extendRooms?.(Result) ?? Result, RoomService);
  for (const seed of seeds) {
    const place = join(games, String(seed)), store = new Store(join(place, 'state.json')), rooms = new Rooms(store, {random: new Random(seed), mods});
    mods.mods.get('replays').onServer({get() {}}, rooms);
    const people = Array.from({length: mode === 'training' ? 1 : 2 + seed % 4}, (_, index) => `account-${index}`);
    const {roomId} = rooms.invoke('create-room', people[0], {mode, userName: 'Person 0', password: String(seed), lang: 'en'});
    const input = more => ({mode, roomId, ...more}), path = `modes/${mode}/rooms/${roomId}`;
    if (mode !== 'training') {
      people.slice(1).forEach((id, index) => rooms.invoke('join-room', id, input({userName: `Person ${index + 1}`})));
      const areTeams = mode === 'private' && people.length === 4 && seed % 8 < 4;
      people.forEach((id, index) => rooms.invoke('make-entry', id, input({team: areTeams ? 1 + index % 2 : 0})));
      if (mode === 'private') rooms.invoke('set-tiebreak', people[0], input({gf: seed % 2 ? 50 : 0}));
      rooms.invoke('start-game', people[0], input());
    } else rooms.invoke('start-game', people[0], input({playerCount: 2 + seed % 5, gf: 50}));
    for (let step = 0; step < 1500; step++) {
      const {game} = store.getRoomForUpdate(path);
      if (game.isOver) break;
      // Somebody gives up, and a bot goes on.
      if (step === 15 && people.length === 5) rooms.invoke('leave-room', people[4], input());
      rooms.advanceBotTurns();
      const now = store.getRoomForUpdate(path);
      if (now.game.isOver || now.game.updateCount !== game.updateCount) continue;
      const bots = structuredClone(now);
      for (const player of bots.game.players) player.isBot = true;
      const {player, command} = rooms.openRoomBattle(bots, mode).botCommand();
      const submit = command => rooms.invoke('submit-command', now.game.players.find(({id}) => id === player.id).userId, input({command}));
      // Bots never discard or sacrifice cards, but people do. The card beside the hand has the number 0.
      const [first, ...others] = player.items.filter(({modelId}) => modelId > 0);
      if (step % 4 === 0 && first && !now.game.attacks?.length) {
        try {
          submit({itemIds: [0, others.at(-1)?.id ?? first.id]});
          continue;
        } catch { /* Not every card can go. */ }
      }
      submit(command);
    }
    const {replays: [replay]} = rooms.invoke('replays:list', people[0], {});
    assert.ok(replay, 'the game ended and was recorded');
    all.push(JSON.parse(gunzipSync(new ReplayStore(join(place, 'replays')).read(replay.id)).toString()));
  }
  return all;
}
const range = (from, count) => Array.from({length: count}, (_, index) => from + index);

const describe = battle => ({
  gf: battle.doomCount.value,
  fighters: battle.fighters.all.map(fighter => ({
    id: fighter.id, ...fighter.stats.value, dead: fighter.dead.value, curses: fighter.curses.value.map(({key}) => key).sort(),
    guardian: fighter.guardian.value?.key ?? null, confusion: fighter.confusion.value, used: fighter.usedMiracles.value.map(({id}) => id),
  })),
  fog: battle.fog.value,
  hand: battle.hand.cards.value.filter(card => card.model.value)
    .map(card => [card.id, card.model.value.id, card.fake.value?.id ?? 0, card.used.value].join()).sort(),
  places: battle.hand.cards.value.length,
});

async function compare(client, replays) {
  const seen = new Map();
  let turns = 0;
  for (const replay of replays) {
    const recording = client.readRecording(replay), {updates, mode} = recording;
    client.enterReplay(recording);
    client.prepare(updates);
    // Everybody who was ever there.
    for (const viewer of [null, ...new Set(updates.flatMap(({players}) => players.map(({id}) => id)))]) {
      const battle = client.openAtStart(mode, updates, viewer);
      let hasWon = false;
      for (const update of updates) {
        for (const {action} of update.events) seen.set(action, (seen.get(action) ?? 0) + 1);
        const where = `game ${replay.id}, update ${update.updateCount}, seen by ${viewer}: ${update.events.map(({action}) => action).join(' ')}`;
        assert.ok(await client.play(battle, update), where);
        const known = client.openAfter(mode, update, viewer);
        const shown = describe(battle), right = describe(known);
        // Clients give a card from a guardian a new place, like the original, while the server uses an empty one.
        hasWon ||= update.events.some(({action}) => action === 'addItem');
        if (hasWon && shown.places > right.places) shown.places = right.places;
        assert.deepEqual(shown, right, where);
        turns++;
      }
      assert.ok(battle.isOver.value);
    }
  }
  return {seen, turns};
}

const common = ['useAttackItems', 'useDefenseItems', 'dealDamage', 'die', 'endGame'];

test('a replay shows every prophet the game that the server played', async () => {
  const client = await loadClient('original', (await loadNamed('replays')).content);
  const people = await compare(client, await record(range(1, 20), 'private'));
  const bots = await compare(client, await record(range(100, 15), 'training'));
  assert.ok(people.turns > 1000 && bots.turns > 500, `${people.turns} and ${bots.turns} turns`);
  for (const action of [...common, 'pray', 'discard', 'sacrifice', 'sell', 'buy', 'setBought', 'redraw', 'removeItems']) {
    assert.ok(people.seen.has(action) || bots.seen.has(action), `no game had ${action}`);
  }
});

test('a replay brings the cards and rules of its mods', async () => {
  const mods = await loadLively(await loadNamed('replays')), replays = await record(range(1, 8), 'private', mods);
  const client = await loadClient('lively', mods.content);
  const {seen} = await compare(client, replays);
  for (const action of common) assert.ok(seen.has(action), action);
  assert.equal(replays[0].setup.rules.startingHp, 18);
  // A game from before a rule was added is shown as it was then, and impossible rules are not accepted.
  const withRules = change => ({...replays[0], setup: {...replays[0].setup, rules: {...replays[0].setup.rules, ...change}}});
  const rulesOf = change => client.readRecording(JSON.parse(JSON.stringify(withRules(change)))).setup.rules;
  assert.deepEqual(rulesOf({}), replays[0].setup.rules);
  assert.equal(rulesOf({animationPercent: 50}).animationPercent, 50);
  assert.equal(rulesOf({animationPercent: undefined}).animationPercent, 100);
  assert.deepEqual(rulesOf({ruleOfAnotherVersion: 1}), replays[0].setup.rules);
  for (const animationPercent of [0, 1e9, null, '1ms']) assert.throws(() => rulesOf({animationPercent}), /damaged/);
  assert.throws(() => client.readRecording({...replays[0], cards: ['m/other']}), /need the same mods .*: m\./);
});

test('a replay follows those who join and leave', async () => {
  const mods = await loadDefaults(undefined, 'replays,dungeon,bot-spawner'), client = await loadClient('joining', mods.content);
  const {seen} = await compare(client, await record(range(1, 10), 'dungeon', mods));
  for (const action of ['join', 'leave', 'dungeon:wave']) assert.ok(seen.has(action), action);
  assert.ok(seen.get('dungeon:wave') > seen.get('startGame'), 'some groups met a second wave');
  const spawned = await compare(client, await record(range(1, 12), 'private', mods));
  assert.ok(spawned.seen.has('join'));
});

test('a hand shows all cards that a shuffle brings', async () => {
  const client = await loadClient('shuffle', (await loadNamed('replays')).content), [replay] = await record([46], 'private');
  const {seen} = await compare(client, [replay]);
  assert.ok(seen.get('replaceItems') > 1, 'everybody got other cards');
  const {mode, updates} = client.readRecording(replay), [{id}] = updates[0].players;
  for (const [spent, change] of [[0, 0], [0, -2], [2, 0], [2, 1], [2, 2], [2, 4], [0, 3]]) {
    const {hand} = client.openAtStart(mode, updates, id), places = hand.cards.value.length;
    // The places of cards that were played stay empty for a while.
    for (const card of hand.cards.value.slice(0, spent)) card.model.value = null;
    const slots = Array.from({length: places - spent + change}, (_, index) => ({id: index + 1, modelId: index + 1}));
    hand.replace(slots);
    const shown = hand.cards.value.filter(card => card.model.value), where = `${spent} spent, ${change} more`;
    assert.deepEqual(shown.map(card => card.id).sort((a, b) => a - b), slots.map(({id}) => id), where);
    assert.equal(hand.cards.value.length, Math.max(places, slots.length), where);
  }
});

test('what cannot be shown is skipped, and the replay goes on', async t => {
  const client = await loadClient('broken', (await loadNamed('replays')).content), [replay] = await record([3], 'private');
  // Somebody plays a card that they never had.
  const isPlay = ({action, items}) => action === 'useAttackItems' && items.length > 0;
  const index = replay.updates.findIndex(({events}) => events.some(isPlay)), event = replay.updates[index].events.find(isPlay);
  event.items[0].id = 99;
  const recording = client.readRecording(replay), {mode, updates} = recording;
  client.enterReplay(recording);
  client.prepare(updates);
  const errors = t.mock.method(console, 'error', () => {}), results = [];
  for (const id of new Set(updates[0].players.map(({id}) => id))) {
    const before = index === 0 ? client.openAtStart(mode, updates, id) : client.openAfter(mode, updates[index - 1], id);
    results.push(await client.play(before, updates[index]));
    // From the next moment on everything is right again.
    if (index + 1 < updates.length) assert.ok(await client.play(client.openAfter(mode, updates[index], id), updates[index + 1]));
  }
  assert.equal(results.filter(isWhole => !isWhole).length, 1, `only the hand of whoever played it has a problem: ${results}`);
  assert.ok(errors.mock.callCount() > 0);
});

test('files that are not replays are refused in words', async () => {
  const client = await loadClient('files', (await loadNamed('replays')).content);
  const [replay] = await record([3], 'training');
  for (const [file, message] of [
    [null, /not a replay file/], [[], /not a replay file/], [{updates: 1}, /not a replay file/], [{...replay, format: 2}, /different version/],
    [{...replay, mode: 'nowhere'}, /need the same mods/], [{...replay, updates: []}, /damaged/], [{...replay, updates: [{}]}, /damaged/],
    [{...replay, setup: {mods: [], settings: {}, patches: [], hiddenCards: [], rules: {maxHp: '<img src=x>'}}, cards: []}, /damaged/],
  ]) assert.throws(() => client.readRecording(file), message);
  client.readRecording(replay);
});
