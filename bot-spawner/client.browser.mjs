import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, boxes, enterRoom, open, overlap, press, real, rest, seen, userId, visit} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';
import {joiningActions} from '../joining-actions.mjs';

describe('Bot Spawner', {concurrency: 4}, () => {
  for (const [name, window] of both) test(`somebody joins a battle that is going on (${name})`, async t => {
    const mods = await load('bot-spawner'), app = await open(t, window, {mods, speed: 4}), {page, store, rooms} = app;
    mods.mods.get('bot-spawner').actions = joiningActions;
    const path = await enterRoom(app, 'private'), {catalog} = mods.variant('private').BattleClass.prototype, roomId = path.split('/')[3];
    const other = await visit(t, window, app, {name: 'Hera', speed: 4});
    await press(other.page, /Hidden Melee/);
    await press(other.page, 'Chant');
    await becomes(() => store.get(path).users.length, 2);
    await other.page.locator('.lobby').waitFor();
    const [first, second] = store.get(path).users.map(({id}) => id), act = (id, action) => rooms.invoke(`bot-spawner:${action}`, id, {mode: 'private', roomId});
    // One plays alone against a bot, and the other one watches.
    const room = store.getRoomForUpdate(path);
    const player = (id, name, more) => ({id, name, hp: 40, mp: 10, cp: 20, items: [], ...more});
    room.game = {gf: 1, attackTurnPlayerId: 1, updateCount: 1, events: [], players: [player(1, 'Prophet', {userId: first}), player(2, 'Bot', {isBot: true})]};
    store.set(path, room);
    for (const {locator} of [page, other.page].map(page => ({locator: page.locator('.fighter')}))) await locator.nth(1).waitFor();
    assert.equal(await other.page.locator('.hand-card').count(), 0);
    act(second, 'enter');
    const names = () => other.page.locator('.fighter-name-text').allInnerTexts();
    await becomes(names, ['Prophet', 'Bot', 'Hera']);
    await becomes(() => other.page.locator('.hand .hand-card[data-filled]').count(), 9);
    // Nobody sees more through the fog when somebody comes.
    act(first, 'prepare');
    await becomes(() => page.locator('.fighter-fog').count(), 2);
    await rest(page);
    await page.locator('.hand .hand-card[data-filled] button').first().click();
    await page.locator('.command-button').click();
    await becomes(() => page.locator('.fighter').count(), 4);
    await becomes(async () => { await rest(page); return seen(page); }, real(store.get(path).game, catalog));
    assert.equal(await page.locator('.fighter-fog').count(), 3);
    await becomes(async () => (await names()).length, 4);
    // As many as there can be.
    rooms.invoke('bot-spawner:fill', first, {mode: 'private', roomId});
    await becomes(async () => { await rest(other.page); return other.page.locator('.fighter').count(); }, 16);
    const rows = await boxes(other.page, '.fighter');
    assert.ok(rows.every((row, index) => rows.slice(index + 1).every(next => !overlap(row, next))));
    assert.deepEqual([...app.errors, ...other.errors], []);
  });
});
