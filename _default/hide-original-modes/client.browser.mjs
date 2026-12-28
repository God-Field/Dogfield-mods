import {test} from 'node:test';
import assert from 'node:assert/strict';
import {desktop, open, phone, press} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

test('players can hide the original modes, and get them back', async t => {
  for (const size of [desktop, phone]) {
    const app = await open(t, size, {mods: await load('hide-original-modes')}), {page} = app;
    const start = (query = '') => page.goto(page.url().split('?')[0] + query);
    const menu = async query => {
      await start(query);
      await page.locator('input:visible').first().press('Enter');
      await page.locator('.menu').waitFor({state: 'attached'});
      return page.locator('.mode-card').evaluateAll(all => all.map(({dataset}) => dataset.key));
    };
    const toggle = async (...indexes) => {
      await start();
      await press(page, 'Settings');
      const switches = page.getByRole('region', {name: 'Game Modes'}).getByRole('switch');
      await switches.first().waitFor();
      assert.equal(await switches.count(), 3);
      assert.equal(await page.locator('[data-mod="hide-original-modes"]').count(), 0, 'the mod itself is not listed');
      for (const index of indexes) await switches.nth(index).click();
    };
    const all = await menu();
    assert.equal(all.length, 3);
    await toggle(0);
    assert.deepEqual(await menu(), all.slice(1));
    await toggle(1, 2);
    assert.deepEqual(await menu(), []);
    assert.deepEqual(await menu('?mods=off'), all);
    await toggle(0, 1, 2);
    assert.deepEqual(await menu(), all);
    assert.deepEqual(app.errors, []);
  }
});
