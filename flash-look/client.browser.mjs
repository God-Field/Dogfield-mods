import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, boxes, desktop, enterRoom, open, overlap, person, phone, press, put, rest, slot, visit} from '#modern-tests/helpers.mjs';
import {loadDefaults} from '#server/tests/mod-fixtures.mjs';

const shoot = (page, name) => process.env.SHOTS && page.screenshot({path: `${process.env.SHOTS}/${name}.png`});

describe('Flash look', {concurrency: 2}, () => {
  for (const [name, window] of Object.entries({desktop, phone})) test(`a battle with the old look (${name})`, async t => {
    const mods = await loadDefaults(undefined, 'flash-look'), app = await open(t, window, {mods, speed: 2}), {page} = app;
    page.setDefaultTimeout(8000);
    const {catalog} = mods.variant('training').BattleClass.prototype;
    const some = (category, count) => catalog.filter(card => card.category.key === category && card.giftRate > 0).slice(0, count).map(({id}) => id);
    const requests = [], failed = [];
    page.on('request', request => requests.push(new URL(request.url()).pathname));
    page.on('response', response => { if (response.status() >= 400) failed.push(response.url()); });
    await shoot(page, `look-menu-${name}`);
    const path = await enterRoom(app, 'training');
    await shoot(page, `look-lobby-${name}`);
    await press(page, 'Start Battle');
    await page.locator('.flash-start').waitFor();
    await page.locator('.command-button').or(page.locator('.board-badge')).first().waitFor();
    await rest(page);
    const items = [...some('weapons', 8), ...some('armor', 3), ...some('trade', 2)].map((id, index) => slot(index + 1, id))
      .concat(some('miracles', 3).map((id, index) => ({...slot(index + 20, id), used: true})));
    // The page misses the events in between, and shows the battle as it is.
    put(app, path, {attackTurnPlayerId: 1, attacks: [], events: [], players: [
      person(1, 'Prophet', {isBot: false, items, curses: ['cold', 'dream']}), person(2, 'Hera', {guardian: 'mars', curses: ['flash', 'darkcloud']}),
      person(3, 'Zeus', {team: 1}), person(4, 'Ares', {team: 2, dead: true, hp: 0}),
    ]});
    await page.locator('.command-button').waitFor();
    await rest(page);
    await becomes(() => page.locator('.hand-card[data-filled]').count(), 17);
    const places = await boxes(page, '.hand > .hand-card[data-filled]');
    for (const [index, box] of places.entries()) for (const next of places.slice(index + 1)) assert.equal(overlap(box, next), false, 'no card covers another');
    assert.ok(await page.locator('.fighter-curse[src*="/flash/"]').count() >= 4);
    assert.ok(await page.locator('.hand img[src*="/flash/assets/images/card/trade/"]').count() >= 2, 'cards that were drawn again have their old pictures');
    await page.locator('.hand .hand-card-face').nth(3).click();
    await shoot(page, `look-battle-${name}`);
    await page.locator('.command-button').click();
    await page.locator('.flash-effect').first().waitFor();
    await shoot(page, `look-effect-${name}`);
    assert.ok(requests.includes('/flash/assets/sounds/card.mp3'));
    assert.deepEqual([failed.filter(url => url.includes('/flash/')), app.errors], [[], []]);
  });

  for (const [name, window] of Object.entries({desktop, phone})) test(`the pages before a battle (${name})`, async t => {
    const app = await open(t, window, {mods: await loadDefaults(undefined, 'flash-look')}), {page} = app, isDesktop = name === 'desktop';
    page.setDefaultTimeout(8000);
    await page.locator('.back').click();
    await page.locator('.home').waitFor();
    assert.equal(await page.locator('.home-logo').isVisible(), !isDesktop, 'the picture of the desktop has a logo of its own');
    await shoot(page, `look-home-${name}`);
    await page.locator('input:visible').first().press('Enter');
    if (isDesktop) {
      await press(page, /Hidden Melee/);
      await shoot(page, 'look-password');
      await page.locator('.flash-cancel').click();
      await becomes(() => page.locator('.password-form, .flash-cancel').count(), 0, 'the window closes');
    }
    await enterRoom(app, 'private');
    const other = await visit(t, window, app, {name: 'Hera'});
    await press(other.page, /Hidden Melee/);
    await press(other.page, 'Chant');
    for (const {page} of [app, other]) await page.locator('.team-button').first().click();
    await page.locator(isDesktop ? '.fighter' : '.lobby-entry', {hasText: 'Hera'}).waitFor();
    assert.equal(await page.locator('.flash-users').count(), isDesktop ? 1 : 0);
    await shoot(page, `look-room-${name}`);
    await press(page, 'Start Battle');
    await page.locator('.battle').waitFor();
    await becomes(() => page.locator('.flash-users').count(), 0, 'the list is not in front of the hand');
    if (isDesktop) await page.locator('.flash-users-toggle').click();
    await becomes(() => page.locator('.flash-users').count(), isDesktop ? 1 : 0);
    assert.deepEqual([...app.errors, ...other.errors], []);
  });
});
