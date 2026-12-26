import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, desktop, enterRoom, open, phone, press, rest, seen, userId, visit} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

describe('Spectator', {concurrency: 4}, () => {
  for (const [name, window] of both) test(`Spectator (${name})`, async t => {
    const mods = await load('', 'spectator'), app = await open(t, window, {mods, speed: 16}), {page, store, rooms} = app;
    mods.mods.get('spectator').actions = {die: ({battle}) => battle(current => {
      current.applyDamage(current.game.players[0], 99);
      current.resolveDeaths();
    })};
    const path = await enterRoom(app, 'private'), roomId = path.split('/')[3], {catalog} = mods.variant('private').BattleClass.prototype;
    const other = await visit(t, window, app, {name: 'Hera', speed: 16});
    await press(other.page, /Hidden Melee/);
    await press(other.page, 'Chant');
    await becomes(() => store.get(path).users.length, 2);
    await press(page, 'Mods (0)');
    await page.locator('[data-mod="spectator"] input').check();
    await page.getByRole('switch', {name: 'Dead players watch others too'}).check();
    await press(page, 'Update');
    await page.getByRole('button', {name: 'Mods (1)'}).waitFor();
    const buttons = page => page.locator('.watch-button').evaluateAll(all => all.map(button => button.getAttribute('aria-label')));
    const watch = (page, name) => page.locator('.watch-button').and(page.getByLabel(name, {exact: true})).click();
    /** What a player sees, or would see. */
    const view = id => {
      const {game} = store.get(path), self = game.players.find(player => player.id === id), inFog = self.curses?.includes('fog') && !self.dead && !game.isOver;
      return {
        fog: inFog ? game.players.filter(player => !player.dead && player !== self && (!player.team || player.team !== self.team)).length : 0,
        hand: self.items.filter(({modelId}) => modelId > 0).map(({modelId, fakeModelId}) => catalog.find(({id}) => id === (fakeModelId || modelId)).name).sort(),
      };
    };
    const sees = (page, id, message) => becomes(async () => {
      await rest(page);
      return {fog: await page.locator('.fighter-fog').count(), hand: (await seen(page)).hand};
    }, view(id), message);

    // Four play, and Hera only watches. Two of them are played by the test, so that not everything happens at once after a death.
    const player = (id, name, more) => ({id, name, isBot: true, hp: 40, mp: 10, cp: 20, items: [], ...more});
    const start = players => {
      const room = store.getRoomForUpdate(path);
      delete room.game;
      store.set(path, room);
      const next = store.getRoomForUpdate(path);
      next.game = {gf: 1, tiebreakGF: 5, attackTurnPlayerId: 2, updateCount: 1, events: [], players};
      players[0].userId = room.users[0].id;
      next.users = [...next.users.slice(0, 2), ...players.flatMap(({userId, name}) => userId && name !== 'Prophet' ? {id: userId, name} : [])];
      store.set(path, next);
    };
    rooms.random.seed = 1;
    const dealt = catalog.filter(({giftRate}) => giftRate > 0);
    const deal = first => Array.from({length: 9}, (_, index) => ({id: index + 1, modelId: dealt[(first + 17 * index) % dealt.length].id}));
    start([player(1, 'Prophet', {isBot: false, items: deal(1)}), player(2, 'Ares', {isBot: false, userId: 'ares', items: deal(2), curses: ['dream']}), player(3, 'Hades', {isBot: false, userId: 'hades', items: deal(3), curses: ['fog']}), player(4, 'Hermes', {items: deal(4)})]);
    await sees(other.page, 1, 'a spectator starts with the first player');
    assert.deepEqual(await buttons(other.page), ['Prophet', 'Ares', 'Hades', 'Hermes']);
    assert.deepEqual(await buttons(page), [], 'whoever is alive only sees their own cards');
    rooms.invoke('spectator:die', userId(app, path), {mode: 'private', roomId});
    await becomes(() => buttons(page), ['Ares', 'Hades', 'Hermes'], 'the dead can watch');
    await watch(page, 'Hades');
    await becomes(() => other.page.locator('.watch-button[aria-pressed="true"]').getAttribute('aria-label'), 'Ares', 'the next player follows');
    // A whole battle once, and a few moves on a phone.
    for (let move = 0; !store.get(path).game.isOver && (window === desktop || move < 3); move++) {
      assert.ok(move < 200, 'the battle ends');
      const {game} = store.get(path), id = 2 + move % 3, {name} = game.players[id - 1];
      if (move > 0) await watch(other.page, name);
      const copy = structuredClone(game);
      for (const player of copy.players) player.isBot = true;
      const {player, command} = new (mods.variant('private').BattleClass)(copy, rooms.random).botCommand();
      if (player.userId && !player.confusionCount) rooms.invoke('submit-command', player.userId, {mode: 'private', roomId, command});
      else rooms.advanceBotTurns();
      await Promise.all([sees(other.page, id, `move ${move}, ${name}`), sees(page, 3, `move ${move}, seen by the dead`)]);
    }

    // The dead of a team only watch their team, unless the owner lets them watch everybody.
    const teams = () => [player(1, 'Prophet', {isBot: false, dead: true, team: 1, items: deal(1)}), player(2, 'Ares', {team: 1, items: deal(2)}), player(3, 'Hades', {team: 2, items: deal(3), curses: ['fog']}), player(4, 'Hermes', {team: 2, items: deal(4)})];
    const allow = settings => {
      const room = store.getRoomForUpdate(path);
      room.setup = mods.variant('private', {mods: ['spectator'], settings: {spectator: settings}}).setup;
      delete room.game;
      store.set(path, room);
      start(teams());
    };
    allow({deadPlayers: true, teammatesOnly: true});
    await becomes(() => buttons(page), ['Ares']);
    await watch(page, 'Ares');
    await sees(page, 2, 'a team mate');
    assert.deepEqual((await buttons(page)).sort(), ['Ares', 'Prophet'], 'the own name leads back');
    await watch(page, 'Prophet');
    await sees(page, 1, 'the own cards');
    await watch(other.page, 'Hades');
    await sees(other.page, 3, 'fog does not hide the own team');
    await watch(other.page, 'Hades');
    await becomes(() => other.page.locator('.hand-card, .fighter-fog').count(), 0, 'nobody is watched');
    allow({deadPlayers: true, teammatesOnly: false});
    await becomes(() => buttons(page), ['Ares', 'Hades', 'Hermes']);
    allow({deadPlayers: false, teammatesOnly: true});
    await becomes(() => buttons(page), []);
    assert.equal(await page.locator('.fighter').count(), 4);
    assert.deepEqual([...app.errors, ...other.errors, ...[...app.logs, ...other.logs].filter(text => !text.includes('404'))], []);
  });
});
