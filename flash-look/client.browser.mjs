import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {becomes, boxes, choose, desktop, enterRoom, finish, open, overlap, person, phone, press, put, rest, slot, userId, visit} from '#modern-tests/helpers.mjs';
import {loadDefaults} from '#server/tests/mod-fixtures.mjs';
import {Store} from '#server/store.ts';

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
    const weights = await page.locator('.hand-card-label, .bubble-title, .bubble-primary, .fighter-name, .name-badge, .board-panel').evaluateAll(texts => texts.map(text => getComputedStyle(text).fontWeight));
    assert.deepEqual([...new Set(weights)], ['400'], 'all texts have the same weight');
    if (name === 'phone') assert.match(await page.locator('.hand').evaluate(hand => getComputedStyle(hand, '::after').backgroundImage), /radial-gradient/, 'miracles have places');
    await page.locator('.command-button').click();
    await page.locator('.flash-effect').first().waitFor();
    await shoot(page, `look-effect-${name}`);
    assert.ok(requests.includes('/flash/assets/sounds/card.mp3'));
    assert.deepEqual([failed.filter(url => url.includes('/flash/')), app.errors], [[], []]);
  });

  test('the parts of a battle keep to their places', async t => {
    const mods = await loadDefaults(undefined, 'flash-look'), app = await open(t, desktop, {mods, speed: 2}), {page} = app;
    page.setDefaultTimeout(8000);
    const {catalog} = mods.variant('training').BattleClass.prototype;
    const [miracle] = catalog.filter(card => card.category.key === 'miracles' && card.hitRate > 0 && card.cost >= 10);
    const [sundry] = catalog.filter(card => card.category.key === 'sundries' && card.giftRate > 0 && !card.attack);
    const played = [];
    page.on('request', request => { if (request.url().includes('/sounds/')) played.push(request.url().split('/').at(-1)); });
    const path = await enterRoom(app, 'private');
    await page.locator('.team-button').nth(1).hover();
    await becomes(() => played.at(-1), 'entry_toggle_over.mp3');
    await page.locator('.team-button').nth(1).click();
    await becomes(() => played.includes('entry_toggle_down.mp3'), true);
    const inside = async (outer, inner) => {
      const [box] = await boxes(page, outer);
      for (const part of await boxes(page, inner)) assert.ok(part.x >= box.x - 1 && part.right <= box.right + 1, `${inner} in ${outer}`);
    };
    const players = [person(1, 'Prophet', {isBot: false, mp: 50, items: [slot(1, miracle.id), slot(2, sundry.id)]}), person(2, 'Hera', {curses: ['flash']}), person(3, 'Zeus')];
    put(app, path, {players});
    await page.locator('.command-button').waitFor();
    await rest(page);
    await page.locator('.hand .hand-card-face').and(page.getByRole('button', {name: miracle.name})).click();
    await rest(page);
    await inside('.board .bubble-cost', '.board .bubble-cost > .fit');
    assert.equal(await page.locator('.board-panel').textContent(), `Atk${miracle.attack}`);
    await page.locator('.hand .hand-card-face').and(page.getByRole('button', {name: miracle.name})).click();
    await page.locator('.hand .hand-card-face').and(page.getByRole('button', {name: sundry.name})).click();
    assert.match(await page.locator('.command-button').evaluate(button => getComputedStyle(button, '::after').backgroundImage), /ok_button/, 'also without a sum');
    put(app, path, {gf: 105, attackTurnPlayerId: 3, players, attacks: [{playerId: 3, targetPlayerId: 2, itemModelIds: [miracle.id], buyingItemModelId: 0, atk: 0, hitRate: 0, mp: 0, cp: 0, reversed: false}]});
    await page.reload();
    await page.locator('input:visible').first().press('Enter');
    await page.locator('.flash-thinking').waitFor();
    assert.equal(await page.locator('.board-flash').isVisible(), false, 'only the own defense has this shadow');
    assert.equal(await page.locator('.board-panel').first().evaluate(panel => getComputedStyle(panel).backgroundColor), 'rgb(221, 243, 213)');
    assert.deepEqual(app.errors, []);
  });

  for (const [name, window] of Object.entries({desktop, phone})) test(`who still has a turn in this round (${name})`, async t => {
    const app = await open(t, window, {mods: await loadDefaults(undefined, 'flash-look'), speed: 4}), {page} = app;
    page.setDefaultTimeout(8000);
    const bright = () => page.locator('.fighter-name').evaluateAll(names => names.flatMap((name, index) => getComputedStyle(name).backgroundImage.includes('rgba(255, 255, 255, 0.75)') ? [index + 1] : []));
    const path = await enterRoom(app, 'training'), {store} = app;
    put(app, path, {attackTurnPlayerId: 2, players: [person(1, 'Prophet', {isBot: false}), person(2, 'Hera'), person(3, 'Zeus', {team: 1}), person(4, 'Odin'), person(5, 'Ares', {dead: true, hp: 0})]});
    await page.locator('.fighter-name').first().waitFor();
    await becomes(bright, [3, 4]);
    await page.locator('.miracles-button').click();
    await becomes(bright, [3, 4], 'also beside the miracles');
    const advance = playerId => {
      const {game} = structuredClone(store.get(path));
      put(app, path, {attackTurnPlayerId: playerId, events: [{action: 'advanceGF', playerId}], gf: game.gf + 1});
    };
    advance(3);
    await becomes(bright, [4]);
    advance(4);
    await becomes(bright, []);
    advance(1);
    await becomes(bright, [2, 3, 4], 'a new round');
    assert.deepEqual(app.errors, []);
  });

  for (const [name, window] of Object.entries({desktop, phone})) test(`the pages before a battle (${name})`, async t => {
    const app = await open(t, window, {mods: await loadDefaults(undefined, 'flash-look')}), {page} = app, isDesktop = name === 'desktop';
    page.setDefaultTimeout(8000);
    if (isDesktop) {
      const {x, y} = await page.locator('.back').boundingBox(), picture = () => page.locator('.back').evaluate(button => /offline_button_(\w+)\.png/.exec(getComputedStyle(button).backgroundImage)?.[1]);
      for (const button of ['left', 'right', 'middle']) {
        await page.mouse.move(x + 10, y + 10);
        await page.mouse.down({button});
        await page.mouse.move(x + 15, y + 10);
        assert.equal(await picture(), 'down', button);
        await page.mouse.move(x + 500, y + 300);
        await page.mouse.up({button});
        assert.equal(await picture(), 'up', button);
      }
    }
    await page.locator('.back').click();
    await page.locator('.home').waitFor();
    assert.equal(await page.locator('.home-logo').isVisible(), !isDesktop, 'the picture of the desktop has a logo of its own');
    assert.match(await page.locator('.backdrop').evaluate(sky => getComputedStyle(sky).backgroundImage), isDesktop ? /component\/offline\/background\.jpg/ : /screens\/home\.webp/, 'the same picture, for phones without the logo');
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

  for (const [name, window] of Object.entries({desktop, phone})) test(`the end of a battle with Replays and Spectator (${name})`, async t => {
    const directory = mkdtempSync(join(tmpdir(), 'dogfield-look-'));
    t.after(() => rmSync(directory, {recursive: true, force: true}));
    const app = await open(t, window, {mods: await loadDefaults(undefined, 'flash-look,replays,spectator'), store: new Store(join(directory, 'state.json'))}), {page} = app;
    page.setDefaultTimeout(8000);
    const path = await enterRoom(app, 'training'), [, mode, , roomId] = path.split('/');
    app.rooms.invoke('start-game', userId(app, path), {mode, roomId, playerCount: 9, gf: 50});
    finish(app, path);
    await page.reload();
    await page.locator('input:visible').first().press('Enter');
    await page.locator('.replay-actions').waitFor();
    const showsWinners = message => becomes(() => page.locator('.ending').evaluate(ending => getComputedStyle(ending).opacity), '1', message);
    await showsWinners('the winners follow GAME OVER');
    await shoot(page, `look-ending-${name}`);
    const places = await boxes(page, '.replay-actions > button, .ending .name-badge, .reset-button');
    for (const [index, box] of places.entries()) for (const next of places.slice(index + 1)) assert.equal(overlap(box, next), false, 'no button covers a winner');
    await press(page, 'Watch replay');
    const position = page.getByRole('slider', {name: 'Position'});
    await position.fill(await position.getAttribute('max'));
    await page.locator('.ending').waitFor();
    await showsWinners('a replay that stands still shows the winners');

    const [host, guest] = [await visit(t, window, app, {name: 'Hera'}), await visit(t, window, app, {name: 'Zeus'})];
    const room = await enterRoom({...app, page: host.page}, 'private');
    await press(guest.page, /Hidden Melee/);
    await press(guest.page, 'Chant');
    await becomes(() => app.store.get(room).users.length, 2);
    put(app, room, {players: [person(1, 'Hera', {isBot: false}), person(2, 'Ares', {items: [1, 2, 3].map(id => slot(id, id))})]});
    await guest.page.locator('.watch-button').nth(1).click();
    await becomes(() => guest.page.locator('.hand-card[data-filled]').count(), 3, 'the hand is that of the watched player');
    assert.deepEqual([app, host, guest].flatMap(({errors}) => errors), []);
  });

  for (const [name, window] of Object.entries({desktop, phone})) test(`the rooms of Open Melee (${name})`, async t => {
    const app = await open(t, window, {mods: await loadDefaults(undefined, 'flash-look,open-melee')}), {page} = app;
    page.setDefaultTimeout(8000);
    const host = await visit(t, window, app, {name: 'Hera'});
    for (const player of [host, app]) await choose(player.page, 'Open Melee');
    await press(host.page, 'New Room');
    await press(host.page, 'Create');
    await page.locator('.open-room').waitFor();
    await shoot(page, `look-rooms-${name}`);
    const [row, ...parts] = await boxes(page, '.open-room, .open-room > *');
    for (const [index, part] of parts.entries()) {
      assert.ok(part.x >= row.x && part.right <= row.right && part.y >= row.y && part.bottom <= row.bottom);
      for (const next of parts.slice(index + 1)) assert.equal(overlap(part, next), false, 'nothing in a row covers something else');
    }
    await page.locator('.open-room').click();
    await page.locator('.team-button').first().waitFor();
    assert.deepEqual([...app.errors, ...host.errors], []);
  });
});
