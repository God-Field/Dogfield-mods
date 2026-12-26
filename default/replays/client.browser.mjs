import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, test} from 'node:test';
import {Store} from '#server/store.ts';
import {loadNamed, loadTogether} from '#server/tests/mod-fixtures.mjs';
import {boxes, desktop, enterRoom, finish, open, overlap, phone, press} from '#modern-tests/helpers.mjs';

const layouts = {
  desktop, portrait: phone,
  landscape: {width: 1180, height: 820, touch: true}, compact: {width: 844, height: 390, touch: true},
};

/** Plays a battle to its end, as if the others had been faster than this page. It ends up on the finished battle. */
async function played(t, size, {playerCount = 4, mods} = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'dogfield-replays-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  const app = await open(t, size, {mods: mods ?? await loadNamed('replays'), store: new Store(join(directory, 'state.json'))});
  app.page.setDefaultTimeout(8_000);
  const path = await enterRoom(app, 'training'), [, mode, , roomId] = path.split('/');
  const userId = app.store.get(path).users[0].id;
  app.rooms.invoke('start-game', userId, {mode, roomId, playerCount, gf: 50});
  const game = finish(app, path);
  // Having missed so much, the page has to load again and returns to the battle.
  await app.page.reload();
  await app.page.locator('input:visible').first().press('Enter');
  await app.page.locator('.replay-actions').waitFor();
  return {...app, game, userId};
}
const position = page => page.getByRole('slider', {name: 'Position'});
const at = async page => Number(await position(page).inputValue());
const until = (page, test, argument) => page.waitForFunction(test, argument, {timeout: 10_000});
/** How fast the battle moves: one value for everything in it. */
const pace = (page, rate) => until(page, rate => {
  const all = document.getAnimations().filter(({effect}) => effect?.target === document.body || effect?.target?.closest('.battle, .backdrop'));
  return all.length > 0 && all.every(animation => animation.playbackRate === rate);
}, rate);
const stats = page => page.locator('.battle').evaluate(battle => battle.innerText);

// Every test has a server and a browser window of its own.
describe('replays', {concurrency: true}, () => {
  for (const [name, size] of Object.entries(layouts)) {
    test(`a finished battle can be watched again: ${name}`, async t => {
      const {page, errors, game} = await played(t, size);
      if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/${name}-ending.png`});
      // Nothing the battle shows at its end is covered.
      const actions = await boxes(page, '.replay-actions > button');
      assert.equal(actions.length, 2);
      for (const [index, action] of actions.entries()) {
        for (const other of [...actions.slice(index + 1), ...await boxes(page, '.ending .name-badge, .ending-banner, .reset-button, .hand-card, .roster-row, .bar')]) {
          assert.ok(!overlap(action, other), JSON.stringify({action, other}));
        }
        assert.ok(action.x >= 0 && action.right <= size.width);
      }

      await press(page, 'Watch replay');
      const slider = position(page);
      await slider.waitFor();
      const controls = [...await boxes(page, '.replay-controls > *'), ...await boxes(page, '.bar-name:not(:empty), .volume-bars')].filter(({x, right}) => right > x);
      for (const [index, control] of controls.entries()) {
        assert.ok(control.x >= 0 && control.right <= size.width && control.bottom <= size.height);
        for (const other of controls.slice(index + 1)) assert.ok(!overlap(control, other), JSON.stringify({control, other}));
      }
      assert.ok(!(await boxes(page, '.hand-card')).some(card => controls.some(control => overlap(card, control))));

      // It plays by itself, at the speed that was chosen, and stands still when paused.
      await pace(page, 1);
      await press(page, 'Speed'), await press(page, 'Speed');
      await pace(page, 4);
      await until(page, () => document.querySelector('.replay-controls input').valueAsNumber >= 2);
      await press(page, 'Pause');
      await pace(page, 0);
      const paused = [await at(page), await stats(page)];
      await page.waitForTimeout(700);
      assert.deepEqual([await at(page), await stats(page)], paused);
      await press(page, 'Next turn');
      await press(page, 'Next turn');
      assert.ok(await at(page) > paused[0]);
      await press(page, 'Previous turn');
      const before = await at(page);
      await press(page, 'Play');
      await until(page, before => document.querySelector('.replay-controls input').valueAsNumber > before, before);

      if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/${name}-watching.png`});

      // The end is the end of the battle that was played.
      await slider.fill(await slider.getAttribute('max'));
      await page.locator('.ending').waitFor();
      const winners = game.players.filter(({hp}) => hp > 0).map(player => player.name);
      assert.deepEqual((await page.locator('.ending .name-badge').allInnerTexts()).map(text => text.trim()), winners);
      // Another player's hand.
      const hand = () => page.locator('.hand-card[data-filled]').count();
      const viewer = page.getByRole('combobox', {name: 'Whose hand to show'});
      for (const player of game.players) {
        await viewer.selectOption(String(player.id));
        assert.equal(await hand(), player.items.filter(({modelId}) => modelId).length, player.name);
      }
      await viewer.selectOption('');
      assert.equal(await hand(), 0);

      await press(page, 'Back');
      await page.locator('.replay-actions').waitFor();
      assert.deepEqual(errors, []);
    });
  }

  test('replays are listed for everybody, and a downloaded file can be opened', async t => {
    const {page, errors, rooms, store} = await played(t, desktop);
    // A game between other people.
    const other = 'somebody-else', {roomId} = rooms.invoke('create-room', other, {mode: 'training', userName: 'Stranger', lang: 'en'});
    rooms.invoke('start-game', other, {mode: 'training', roomId, playerCount: 2, gf: 50});
    finish({rooms, store}, `modes/training/rooms/${roomId}`);

    const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Download')]);
    assert.match(download.suggestedFilename(), /^god-field-.*\.json$/);
    const file = readFileSync(await download.path());
    assert.ok(JSON.parse(file).updates.length > 1);

    await press(page, 'Back');
    await press(page, 'Replays');
    const rows = page.locator('.replay-row');
    await rows.nth(1).waitFor();
    assert.equal(await rows.count(), 2);
    // Only those who played get the file.
    assert.equal(await rows.filter({hasText: 'Stranger'}).getByRole('button', {name: 'Download'}).count(), 0);
    assert.equal(await page.getByRole('button', {name: 'Download'}).count(), 1);
    await press(page, 'My games');
    await until(page, () => document.querySelectorAll('.replay-row').length === 1);
    await press(page, 'All games');
    await rows.nth(1).waitFor();
    await rows.filter({hasText: 'Stranger'}).locator('.replay-watch').click();
    await position(page).waitFor();
    await press(page, 'Back');
    await rows.nth(1).waitFor();

    const picker = page.locator('.replays-tools input');
    await picker.setInputFiles({name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"updates": 1}')});
    await page.getByRole('alert').waitFor();
    await press(page, 'Back');
    await page.getByRole('alert').waitFor({state: 'detached'});
    await picker.setInputFiles({name: 'game.json', mimeType: 'application/json', buffer: file});
    await position(page).waitFor();
    await press(page, 'Back');
    await rows.first().waitFor();
    assert.deepEqual(errors, []);
  });

  test('a replay has the pace that the mods of its game set', async t => {
    const {page, errors} = await played(t, desktop, {mods: await loadTogether(await loadNamed('replays'))});
    const normal = time => until(page, time => getComputedStyle(document.documentElement).getPropertyValue('--normal') === time, time);
    await normal('50ms');
    const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Download')]);
    const file = JSON.parse(readFileSync(await download.path()));
    assert.equal(file.setup.rules.animationPercent, 10);
    // The same game, played when the mod was slow.
    file.setup.rules.animationPercent = 200;
    await press(page, 'Back');
    await press(page, 'Replays');
    await page.locator('.replays-tools input').setInputFiles({name: 'slow.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file))});
    await position(page).waitFor();
    await normal('1000ms');
    // The speed of the replay comes on top of it.
    await press(page, 'Speed'), await press(page, 'Speed');
    await pace(page, 4);
    await until(page, () => document.querySelector('.replay-controls input').valueAsNumber >= 1);
    await position(page).fill(await position(page).getAttribute('max'));
    await page.locator('.ending').waitFor();
    await press(page, 'Back');
    await normal('50ms');
    assert.deepEqual(errors, []);
  });

  test('a replay of a Dungeon shows the monsters of each moment', async t => {
    const mods = await loadNamed('replays,dungeon'), {page, errors, rooms, store} = await played(t, desktop, {mods});
    const {roomId} = rooms.invoke('create-room', 'hero', {mode: 'dungeon', userName: 'Hero', password: 'x', lang: 'en'}), room = {mode: 'dungeon', roomId};
    rooms.invoke('make-entry', 'hero', {...room, team: 0});
    rooms.invoke('start-game', 'hero', room);
    const path = `modes/dungeon/rooms/${roomId}`, seen = [];
    const see = value => { if (value?.game) seen[value.game.updateCount - 1] = value.game.players; };
    see(store.get(path));
    store.on(path, see);
    finish({rooms, store}, path);
    await press(page, 'Back');
    await press(page, 'Replays');
    await page.locator('.replay-row', {hasText: 'Dungeon'}).locator('.replay-watch').click();
    await position(page).waitFor();
    // The first monster joins while the battle starts.
    await until(page, () => document.querySelector('.replay-controls input').valueAsNumber >= 1);
    await press(page, 'Pause');
    for (const moment of [1, Math.ceil(seen.length / 2), seen.length]) {
      await position(page).fill(String(moment));
      assert.deepEqual(await page.locator('.fighter-name-text').allInnerTexts(), seen[moment - 1].map(({name}) => name), `update ${moment} of ${seen.length}`);
    }
    const viewer = page.getByRole('combobox', {name: 'Whose hand to show'});
    assert.equal(await viewer.locator('option').count(), 1 + new Set(seen.flat().map(({id}) => id)).size);
    const monster = seen.at(-1).at(-1);
    await viewer.selectOption(String(monster.id));
    assert.equal(await page.locator('.hand-card[data-filled]').count(), monster.items.filter(({modelId}) => modelId).length);
    assert.deepEqual(errors, []);
  });
});
