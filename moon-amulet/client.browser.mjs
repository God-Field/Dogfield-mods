import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, enterRoom, open, real, rest, seen, visit, press} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';
import {cardKey} from '#src/domain/mod-content.ts';

describe('Moon Amulet', {concurrency: 4}, () => {
  for (const [name, window] of both) test(`a dead player comes back (${name})`, async t => {
    const mods = await load('moon-amulet'), app = await open(t, window, {mods, speed: 4}), {page, store} = app;
    const path = await enterRoom(app, 'private'), {catalog} = mods.variant('private').BattleClass.prototype;
    const cardId = key => catalog.find(card => cardKey(card) === key).id;
    const other = await visit(t, window, app, {name: 'Hera', speed: 4});
    await press(other.page, /Hidden Melee/);
    await press(other.page, 'Chant');
    await becomes(() => store.get(path).users.length, 2);
    await other.page.locator('.lobby').waitFor();
    const [first, second] = store.get(path).users.map(({id}) => id), slot = (id, key) => ({id, modelId: cardId(key)});
    const room = store.getRoomForUpdate(path);
    const player = (id, name, more) => ({id, name, hp: 40, mp: 10, cp: 20, items: [], ...more});
    room.game = {gf: 1, attackTurnPlayerId: 1, updateCount: 1, events: [], players: [
      player(1, 'Prophet', {userId: first, curses: ['fog'], items: [slot(1, 'moon-amulet/moon-amulet'), slot(2, 'weapons/holy-sword')]}),
      player(2, 'Hera', {userId: second, dead: true, hp: 0, mp: 15, cp: 31, curses: ['hell', 'dream'], items: [{...slot(1, 'sundries/heart-dew'), fakeModelId: cardId('sundries/heaven-herb')}]}),
      player(3, 'Bot', {isBot: true}),
      player(4, 'Left', {userId: 'gone', isBot: true, dead: true, hp: 0}),
    ]};
    store.set(path, room);
    const card = name => page.locator('.hand').getByRole('button', {name}), row = name => page.locator('.fighter-aim, .moon-aim').and(page.getByLabel(name, {exact: true}));
    const aims = () => page.locator('.fighter-aim, .moon-aim').filter({visible: true}).evaluateAll(all => all.map(button => button.getAttribute('aria-label')));
    await card('Moon Amulet').click();
    await becomes(aims, ['Prophet', 'Hera']);
    if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/moon-${name}.png`});
    await row('Hera').click();
    // A sword cannot point at the dead.
    await card('Holy Sword').click();
    await becomes(aims, ['Prophet', 'Bot']);
    await becomes(() => page.locator('.board').getByText('Hera').count(), 0);
    await card('Moon Amulet').click();
    await row('Hera').click();
    await page.locator('.command-button').click();
    await becomes(() => store.get(path).game.players[1].dead ?? false, false);
    const {game} = store.get(path);
    assert.deepEqual(game.players.slice(0, 2).map(({hp, mp, cp}) => [hp, mp, cp]), [[40, 17, 35], [10, 8, 16]]);
    await becomes(async () => { await rest(page); return seen(page); }, real(game, catalog));
    assert.equal(await page.locator('.fighter-fog').count(), 2, 'fog hides them again');
    // Whoever came back sees everybody and has the turn.
    await becomes(async () => { await rest(other.page); return seen(other.page); }, real({...game, players: game.players.map(player => player.id === 1 ? {...player, userId: undefined} : player)}, catalog));
    await other.page.locator('.command-button').waitFor();
    if (process.env.SHOTS) await other.page.screenshot({path: `${process.env.SHOTS}/moon-back-${name}.png`});
    assert.deepEqual([...app.errors, ...other.errors, ...[...app.logs, ...other.logs].filter(text => !text.includes('404'))], []);
  });
});
