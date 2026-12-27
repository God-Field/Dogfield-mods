import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, choose, open, press, real, rest, seen, userId} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

describe('Flash 2013', {concurrency: 2}, () => {
  for (const [name, window] of both) test(`guardians with HP and a full hand (${name})`, async t => {
    const mods = await load('flash-2013'), app = await open(t, window, {mods, speed: 4}), {page, store} = app;
    const {catalog} = mods.variant('flash-2013').BattleClass.prototype, shell = catalog.find(({name}) => name === 'Heart Shell');
    const sword = catalog.find(({attack, hitRate, ability, giftRate}) => giftRate > 0 && attack === 10 && !hitRate && !ability);
    await choose(page, 'Flash 2013');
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
    assert.deepEqual(app.errors.concat(app.logs.filter(text => !text.includes('404'))), []);
  });
});
