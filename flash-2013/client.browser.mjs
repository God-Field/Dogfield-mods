import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, choose, open, press, real, rest, seen, userId} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

describe('Flash 2013', {concurrency: 2}, () => {
  for (const [name, window] of both) test(`guardians with HP and a full hand (${name})`, async t => {
    const mods = await load('flash-2013'), app = await open(t, window, {mods, speed: 4}), {page, store} = app;
    const {catalog} = mods.variant('flash-2013').BattleClass.prototype, shell = catalog.find(({name}) => name === 'Heart Shell');
    const sword = catalog.find(({attack, hitRate, ability, giftRate}) => giftRate > 0 && attack === 10 && !hitRate && !ability);
    await choose(page, 'Flash: Private Free Fight');
    await press(page, 'Chant');
    await page.getByRole('button', {name: 'Start Battle'}).waitFor();
    const [[path]] = [...store.roomDocuments()], room = store.getRoomForUpdate(path);
    const player = (id, name, more) => ({id, name, hp: 40, mp: 10, cp: 20, items: [], ...more});
    room.game = {gf: 1, attackTurnPlayerId: 1, updateCount: 1, events: [], mods: {'flash-2013': {hp: {2: 13}, ill: {}, waiting: [2]}}, players: [
      player(1, 'Prophet', {userId: userId(app, path), items: Array.from({length: 16}, (_, index) => ({id: index + 1, modelId: (index ? shell : sword).id}))}),
      player(2, 'Bot', {isBot: true, guardian: 'mars'}),
    ]};
    store.set(path, room);
    // The page has to ask for what no event told it.
    const hp = page.locator('.flash-guardian-hp'), answer = () => store.get(path).game;
    await becomes(() => hp.innerText(), '13');
    assert.equal(await page.locator('.flash-waiting').count(), 1);
    await page.locator('.command-button').click();
    await page.getByRole('alert').waitFor();
    assert.equal(store.get(path).game.updateCount, 1, 'nobody can pray with a full hand');
    if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/flash-rules-${name}.png`});
    await page.locator('.hand').getByRole('button', {name: sword.name}).click();
    await page.locator('.command-button').click();
    await becomes(() => answer().players[1].hp + answer().mods['flash-2013'].hp[2], 43);
    await becomes(async () => { await rest(page); return seen(page); }, real(answer(), catalog));
    assert.equal(await hp.first().innerText(), '3');
    // Fog hides everybody else, and used miracles cannot be discarded.
    const game = structuredClone(answer()), miracle = catalog.find(({name}) => name === '#Song');
    Object.assign(game, {attackTurnPlayerId: 1, attacks: [], events: [], updateCount: game.updateCount + 1, players: [
      {...player(1, 'Prophet', {userId: userId(app, path), curses: ['fog'], items: [{id: 1, modelId: shell.id}, {id: 2, modelId: miracle.id, used: true}]}), team: 1},
      {...player(2, 'Friend', {isBot: true}), team: 1}, {...player(3, 'Bot', {isBot: true}), team: 2},
    ]});
    store.set(path, {...store.getRoomForUpdate(path), game});
    await page.reload();
    await page.locator('input:visible').first().press('Enter');
    await page.locator('.command-button').waitFor();
    assert.equal(await page.locator('.fighter-fog').count(), 2);
    await page.locator('.trade-card').getByRole('button').click();
    await page.locator('.hand').getByRole('button', {name: miracle.name}).click();
    assert.equal(await page.locator('.hand-card-face[aria-pressed="true"]').count(), 1, 'it takes the place of the discard');
    assert.deepEqual(app.errors.concat(app.logs.filter(text => !text.includes('404'))), []);
  });
});
