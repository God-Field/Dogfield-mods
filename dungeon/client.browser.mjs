import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, choose, open, press, real, rest, seen, userId} from '#modern-tests/helpers.mjs';
import {load, ownPlayer} from '#server/tests/mod-fixtures.mjs';
import {joiningActions} from '../joining-actions.mjs';

describe('Dungeon', {concurrency: 4}, () => {
  for (const [name, window] of both) test(`Dungeon (${name})`, async t => {
    const mods = await load('dungeon'), app = await open(t, window, {mods, speed: 4}), {page, store, rooms} = app;
    mods.mods.get('dungeon').actions = joiningActions;
    await choose(page, 'Dungeon');
    await press(page, 'Chant');
    await page.getByRole('button', {name: 'Start Battle'}).waitFor();
    assert.equal(await page.locator('.team-button').count(), 1, 'there are no teams to choose from');
    assert.equal(await page.getByRole('button', {name: /Shuffle Teams|Apocalypse/}).count(), 0);
    // They are gone too soon to look for them.
    const collectBanners = () => page.evaluate(() => {
      window.banners = [];
      new MutationObserver(() => {
        const text = [...document.querySelectorAll('.dungeon-wave > .fit')].map(line => line.textContent).join('');
        if (text && window.banners.at(-1) !== text) window.banners.push(text);
      }).observe(document.body, {childList: true, subtree: true, characterData: true});
    });
    await collectBanners();
    await press(page, 'Join');
    const [[path]] = [...store.roomDocuments()], {catalog} = mods.variant('dungeon').BattleClass.prototype;
    await becomes(() => store.get(path).entries?.length, 1);
    await press(page, 'Start Battle');
    const same = message => becomes(async () => { await rest(page); return seen(page); }, real(store.get(path).game, catalog), message);
    for (let wave = 1; wave <= 5; wave++) {
      await becomes(() => page.evaluate(() => window.banners.at(-1)), wave === 5 ? 'Wave 5 / 5Boss fight!' : `Wave ${wave} / 5`);
      assert.equal(store.get(path).game.mods.dungeon.wave, wave);
      await same(`wave ${wave}`);
      assert.equal(await page.locator('.fighter').count(), store.get(path).game.players.length, 'the dead of older waves are gone');
      if (wave === 2) {
        await page.reload();
        await page.locator('input:visible').first().press('Enter');
        await page.locator('.fighter').first().waitFor();
        await same('after a reload');
        await collectBanners();
      }
      rooms.invoke('dungeon:clear', userId(app, path), {mode: 'dungeon', roomId: path.split('/')[3]});
    }
    assert.equal(await page.locator('.ending-banner').textContent(), 'Victory');
    assert.equal(store.get(path).game.tiebreakGF, undefined, 'the Apocalypse would come long before the boss');
    assert.deepEqual(app.errors.concat(app.logs.filter(text => !text.includes('404'))), []);
  });

  for (const [name, window] of both) test(`a lost Dungeon (${name})`, async t => {
    const mods = await load('dungeon'), app = await open(t, window, {mods, speed: 4}), {page, store, rooms} = app;
    mods.mods.get('dungeon').actions = {fall: context => ownPlayer(context, (battle, player) => {
      player.items = [];
      battle.applyDamage(player, player.hp, true);
      battle.resolveDeaths();
    })};
    await choose(page, 'Dungeon');
    await press(page, 'Chant');
    await press(page, 'Join');
    const [[path]] = [...store.roomDocuments()];
    await becomes(() => store.get(path).entries?.length, 1);
    await press(page, 'Start Battle');
    await page.locator('.fighter').first().waitFor();
    rooms.invoke('dungeon:fall', userId(app, path), {mode: 'dungeon', roomId: path.split('/')[3]});
    assert.equal(await page.locator('.ending-banner').textContent(), 'Defeat');
    assert.equal(await page.locator('.ending .name-badge').count(), 0, 'the monsters are not celebrated');
    assert.deepEqual(app.errors.concat(app.logs.filter(text => !text.includes('404'))), []);
  });
});
