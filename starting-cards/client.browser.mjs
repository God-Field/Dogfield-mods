import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, boxes, desktop, enterRoom, open, overlap, phone, press, rest, seen} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

describe('Starting Cards', {concurrency: 4}, () => {
  test('Starting cards has a picker, whose choice is kept and dealt', async t => {
    await Promise.all([desktop, phone].map(async size => {
      const app = await open(t, size, {mods: await load('starting-cards'), speed: 4}), {page} = app;
      const card = (list, name) => page.locator(`${list} [aria-label="${name}"]`), counter = page.locator('.picker-count');
      // What was chosen before comes late, and does not replace the new choice. The page holds it back itself:
      // `page.route` would turn off the cache, and every picture of the picker would hold up the game's requests.
      await page.evaluate(() => {
        const {fetch} = window, old = Promise.withResolvers();
        window.answerOld = old.resolve;
        window.fetch = async (url, options) => {
          const response = await fetch(url, options);
          if (String(url).includes('playerData')) await old.promise;
          return response;
        };
      });
      await enterRoom(app, 'private');
      await press(page, 'Cards (0)');
      for (const name of ['Bronze Club', 'God Sword', 'God Sword', 'Smile Dew']) await card('.mod-list', name).click();
      await card('.picker-hand', 'Bronze Club').click();
      assert.equal(await counter.innerText(), '3 / 18');
      await press(page, 'Update');
      // The request waits behind the pictures of the picker, which these pages did not fetch ahead.
      await page.getByRole('button', {name: 'Cards (3)'}).waitFor({timeout: 60_000});
      await page.evaluate(() => window.answerOld());
      await rest(page);
      assert.equal(await page.getByRole('button', {name: 'Cards (3)'}).count(), 1);
      await page.locator('.back').click();
      await page.reload();
      await page.locator('input:visible').first().press('Enter');
      await enterRoom(app, 'training');
      const places = (await Promise.all(['.training-count', '.room-buttons > *', '.main-action'].map(name => boxes(page, name)))).flat();
      places.forEach((place, index) => places.slice(index + 1).forEach(other => assert.ok(!overlap(place, other))));
      await press(page, 'Cards (3)');
      for (let count = 0; count < 15; count++) await card('.mod-list', 'Bronze Club').click();
      assert.ok(await card('.mod-list', 'Bronze Club').isDisabled(), 'the hand is full');
      await press(page, 'Clear');
      assert.equal(await counter.innerText(), '0 / 18');
      await page.locator('.back').click();
      await press(page, 'Cards (3)');
      for (let count = 0; count < 15; count++) await card('.mod-list', 'Smile Dew').click();
      await press(page, 'Update');
      await press(page, 'Start Battle');
      // A bot may have taken one already.
      await becomes(async () => {
        const {hand} = await seen(page);
        return hand.length >= 17 && hand.every(name => name === 'God Sword' || name === 'Smile Dew');
      }, true, 'the chosen cards fill every place');
      assert.deepEqual(app.errors, []);
    }));
  });
});
