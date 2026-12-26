import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, choose, desktop, open, openBible, press, real, rest, seen, userId} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

describe('Storm', {concurrency: 4}, () => {
  for (const [name, window] of both) test(`Storm (${name})`, async t => {
    const app = await open(t, window, {mods: await load('storm')}), {page, store, rooms} = app;
    await choose(page, 'Thunderstorm');
    await page.getByRole('button', {name: 'Start Battle'}).waitFor();
    // With this seed the own player begins.
    rooms.random.seed = 15;
    await press(page, 'Start Battle');
    await page.locator('.storm-call').waitFor();
    const [path] = [...store.roomDocuments()].find(([path]) => path.includes('thunderstorm'));
    const before = store.get(path).game, {catalog} = rooms.mods.variant('thunderstorm').BattleClass.prototype;
    // Chosen cards go back when lightning interrupts the choice.
    await page.locator('.hand-card[data-filled] .pressable').first().click();
    await Promise.all([page.locator('.storm-strike', {hasText: 'Lightning!'}).waitFor(), press(page, 'Call lightning')]);
    await rest(page);
    const {game} = store.get(path), [struck] = game.players.filter(({hp}, index) => hp !== before.players[index].hp);
    assert.equal(struck.hp, 50);
    await becomes(async () => (await seen(page)).players, real(game, catalog).players);
    assert.equal(await page.locator('.storm-call, .storm-strike, .hand-card-chosen, .board-card').count(), 0);
    await page.locator('.command-button').waitFor();

    rooms.playerData('storm', userId(app, path), {wins: 3});
    await openBible(page, 'Records');
    await page.getByText('Battles won with Storm: 3').waitFor();
    assert.deepEqual(app.errors, []);
  });
  test('a waiting room of its own', async t => {
    const {page} = await open(t, desktop, {mods: await load('storm')});
    await choose(page, 'Storm Royale');
    await press(page, 'Fight');
    await page.getByText('1 of 3 players').waitFor();
    assert.equal(await page.locator('.matching').count(), 0);
  });
});
