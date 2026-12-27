import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, boxes, desktop, enterRoom, open, overlap, person, phone, press, put, rest, slot} from '#modern-tests/helpers.mjs';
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
});
