import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {becomes, desktop, enterRoom, finish, open, person, phone, press, put, rest, slot, visit} from '#modern-tests/helpers.mjs';
import {loadDefaults} from '#server/tests/mod-fixtures.mjs';
import {Store} from '#server/store.ts';

const sizes = {desktop, phone, tablet: {width: 1180, height: 820, touch: true}};

/** Words and icons that are hard to see on what is behind them, and large parts that are still bright. */
const mistakes = page => page.evaluate(() => {
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', {willReadFrequently: true});
  const read = color => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = ([r, g, b, a], below) => [r, g, b].map((part, index) => part * a + below[index] * (1 - a));
  const light = color => color.slice(0, 3).map(part => part / 255).map(part => part <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4)
    .reduce((sum, part, index) => sum + part * [.2126, .7152, .0722][index], 0);
  const contrast = (a, b) => { const [low, high] = [light(a), light(b)].sort((a, b) => a - b); return (high + .05) / (low + .05); };
  const name = element => `${element.closest('[class]')?.className} "${(element.value ?? element.textContent).trim().slice(0, 30)}"`;
  /** The color behind something, or nothing in front of a picture. */
  const ground = element => {
    const layers = [];
    for (let at = element; at; at = at.parentElement) {
      const {backgroundColor, backgroundImage} = getComputedStyle(at), color = read(backgroundColor);
      if (color[3]) layers.push(color);
      if (color[3] === 1) return layers.reverse().reduce((below, layer) => over(layer, below));
      if (backgroundImage !== 'none') return null;
    }
    return null;
  };
  const found = new Set();
  for (const element of document.querySelectorAll('#app *')) {
    if (!element.checkVisibility({opacityProperty: true, visibilityProperty: true}) || element.closest('svg *, :disabled, option, input[type="checkbox"], .volume-thumb, [data-dead="true"]')) continue;
    const box = element.getBoundingClientRect(), style = getComputedStyle(element);
    const own = read(style.backgroundColor);
    if (own[3] > .5 && !element.closest('.main-action, .mod-settings-update, .gauge, .effects') && light(own) > .35 && box.width * box.height > innerWidth * innerHeight / 200) found.add(`bright: ${name(element)}`);
    if (element.localName !== 'svg' && !element.value && ![...element.childNodes].some(node => node.nodeType === 3 && node.data.trim())) continue;
    const halo = style.textShadow === 'none' ? null : read(style.textShadow.match(/^(rgba?\([^)]*\)|color\([^)]*\))/)[0]);
    const below = halo ?? ground(element);
    if (!below || style.webkitTextStrokeWidth !== '0px') continue;
    const color = read(style.color);
    for (let at = element; at; at = at.parentElement) color[3] *= getComputedStyle(at).opacity;
    const ratio = contrast(over(color, below), below);
    if (ratio < 3) found.add(`${ratio.toFixed(1)}: ${name(element)}`);
  }
  return [...found];
});

/** Looks at one screen after another, and collects what is wrong with all of them. */
function looker(name, players) {
  const found = {};
  return {
    look: async (page, screen, isPaused = false) => {
      // Animations of a paused replay never end.
      if (!isPaused) await rest(page);
      const wrong = await mistakes(page);
      if (wrong.length) found[screen] = wrong;
      if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/${name}-${screen}.png`});
    },
    end: () => assert.deepEqual([found, players.flatMap(({errors}) => errors)], [{}, []]),
  };
}
/** A press beside a window closes it. */
const close = page => page.locator('.dialog-host').click({position: {x: 4, y: 4}});
const reload = async page => {
  await page.reload();
  await page.locator('input:visible').first().press('Enter');
};
const back = page => page.locator('.back').click();

describe('Dark mode', {concurrency: 3}, () => {
  for (const [name, size] of Object.entries(sizes)) {
    test(`the original screens (${name})`, async t => {
      const app = await open(t, size, {mods: await loadDefaults(undefined, 'dark-mode')}), {page, store} = app, {look, end} = looker(name, [app]);
      page.setDefaultTimeout(8000);
      store.set('rankings/duel', {records: Array.from({length: 30}, (_, index) => ({userName: `Prophet ${index}`, rating: 90 - index}))});
      await look(page, 'menu');
      await press(page, /Hidden Melee/);
      await look(page, 'password');
      await close(page);
      await press(page, /Royal Duel/);
      await look(page, 'duel');
      await press(page, 'Ranking');
      await page.locator('.ranking-row').first().waitFor();
      await look(page, 'ranking');
      await press(page, 'Ranking');
      await press(page, 'Fight');
      await page.locator('.matching').waitFor();
      await look(page, 'matching');
      await back(page);
      if (await page.locator('.mode-card').count() === 0) await back(page);
      await page.locator('.to-bible').click();
      const count = await page.locator('.bible-category').count();
      if (name === 'phone') await look(page, 'bible');
      for (let index = 0; index < count; index++) {
        await page.locator('.bible-index .bible-category').nth(index)[size.touch || index ? 'click' : 'waitFor']();
        if (index > 1) await page.locator('.bible-tile').first()[size.touch ? 'click' : 'hover']();
        await look(page, `bible-${index}`);
                if (name === 'phone') await page.locator('.bible-heading button').click({force: true});
      }
      await back(page);
      await back(page);
      await page.locator('.home').waitFor();
      await look(page, 'home');
      await page.locator('.to-settings').click();
      await look(page, 'settings');
      if (size.touch) {
        await press(page, 'Language');
        await look(page, 'languages');
        await close(page);
      }
      await press(page, 'Delete Account');
      await look(page, 'delete');
      await close(page);
      await press(page, 'Credits');
      await look(page, 'credits');
      end();
    });

    test(`rooms and battles (${name})`, async t => {
      const mods = await loadDefaults(undefined, 'dark-mode'), app = await open(t, size, {mods, speed: 3}), {page} = app;
      const other = await visit(t, size, app, {name: 'Hera', speed: 3}), {look, end} = looker(name, [app, other]);
      page.setDefaultTimeout(8000);
      await enterRoom(app, 'training');
      await look(page, 'training');
      await page.locator('.training-count').click();
      await look(page, 'trainees');
      await close(page);
      await press(page, /Apocalypse/);
      await look(page, 'apocalypse');
      await close(page);
      await back(page);

      const path = await enterRoom(app, 'private');
      await press(other.page, /Hidden Melee/);
      await press(other.page, 'Chant');
      for (const {page} of [app, other]) await page.locator('.team-button').nth(0).click();
      await page.locator('.lobby-entry').nth(1).waitFor();
      await look(page, 'lobby');
      if (name !== 'desktop') {
        await press(page, '2 prophets');
        await look(page, 'prophets');
        await page.keyboard.press('Escape');
      }
      await press(page, 'Start Battle');
      await page.locator('.command-button').or(page.locator('.board-badge')).first().waitFor();
      await rest(page);
      const {catalog} = mods.variant('private').BattleClass.prototype;
      const some = (category, count) => catalog.filter(card => card.category.key === category && card.giftRate > 0).slice(0, count).map(({id}) => id);
      const items = [...some('weapons', 6), ...some('armor', 3), ...some('sundries', 2), ...some('trade', 2)].map((id, index) => slot(index + 1, id))
        .concat(some('miracles', 3).map((id, index) => ({...slot(index + 20, id), used: true})));
      const players = [
        person(1, 'Prophet', {isBot: false, items, curses: ['cold', 'dream'], guardian: 'earth'}), person(2, 'Mia', {team: 1, guardian: 'mars', curses: ['flash', 'darkcloud']}),
        ...[2, 3, 4].map(team => person(team + 1, `Team ${team}`, {team})), person(6, 'Ares', {dead: true, hp: 0}),
      ];
      put(app, path, {players, tiebreakGF: 40});
      await reload(page);
      await page.locator('.command-button').waitFor();
      await look(page, 'battle');
      // They are gone too soon to look at them, so these stay.
      const effects = {
        'fx-coins': '<div class="coins"><b>$20</b></div>', 'fx-damage': '<div><b class="fit">30</b></div>', 'fx-exchange': '<span class="icon"><svg viewBox="0 0 1 1"/></span>',
        'fx-stat" data-stat="hp': '<b>10HP</b>', 'fx-stat" data-stat="mp': '<b>10MP</b>', 'fx-word" data-word="safe': '<b>Safe</b>', 'fx-word" data-word="poor': '<b>Poor</b>',
        'fx-outcome': '<div data-outcome="hit"><b>Hit</b></div>', 'fx-outcome ': '<div data-outcome="miss"><b>Miss</b></div>', 'fx-death': '<div><b>Dead</b></div>',
      };
      await page.locator('.effects').evaluate((layer, effects) => { layer.innerHTML = effects; },
        Object.entries(effects).map(([name, content]) => `<div class="effect"><div class="${name}">${content}</div></div>`).join(''));
      await look(page, 'effects');
      await reload(page);
      await page.locator('.hand .hand-card-face').nth(1).click();
      await look(page, 'chosen');
      put(app, path, {gf: 40, players});
      await reload(page);
      await page.locator('.backdrop[data-darkness]').waitFor();
      await page.locator('.hand .hand-card-face').nth(1).click();
      await page.locator('.board-target').waitFor();
      await look(page, 'doomed');
      // The words of the Apocalypse, an alert and the end, which are also gone too soon.
      await page.locator('.board').evaluate(board => board.insertAdjacentHTML('beforeend', `<div class="apocalypse-banner"><b class="fit">Apocalypse</b><b class="fit">Everybody dies</b></div>
        <div class="command-alert" data-dark="true" style="top: 300px; animation: none">Alert</div><div class="ending" style="top: 0"><div class="ending-banner" data-dark="true">Victory</div></div>`));
      await look(page, 'doomed-words');
      put(app, path, {gf: 1, players: players.map(player => ({...player, curses: player.id === 1 ? ['fog'] : []}))});
      await reload(page);
      await reload(other.page);
      await page.locator('.backdrop[data-fog]').waitFor();
      await look(page, 'fog');

      const say = async (one, text) => {
        if (size.touch) await press(one, 'Oracle');
        await one.locator('.chat-input, .chat-composer input').fill(text);
        await one.locator('.chat-input, .chat-composer input').press('Enter');
      };
      // The first moments of a room are not for chatting.
      await page.waitForTimeout(2100);
      await say(page, 'Good morning');
      await say(other.page, 'It is still dark');
      await page.locator('.chat-crossing').nth(1).waitFor();
      await look(page, 'chat');
      await press(page, 'Oracle Log');
      await page.locator('.chat-log').getByText('dark').waitFor();
      await look(page, 'log');
      end();
    });

    test(`Tournament, Open Melee and Replays (${name})`, async t => {
      const directory = mkdtempSync(join(tmpdir(), 'dogfield-dark-'));
      t.after(() => rmSync(directory, {recursive: true, force: true}));
      const mods = await loadDefaults(undefined, 'dark-mode,tournament,open-melee,replays,save-account');
      const app = await open(t, size, {mods, store: new Store(join(directory, 'state.json')), speed: 3}), {page, rooms, store} = app;
      const other = await visit(t, size, app, {name: 'Hera'}), {look, end} = looker(name, [app, other]);
      page.setDefaultTimeout(8000);
      await look(page, 'menu-more');

      const training = await enterRoom(app, 'training'), [, mode, , roomId] = training.split('/');
      rooms.invoke('start-game', store.get(training).users[0].id, {mode, roomId, playerCount: 4, gf: 50});
      finish(app, training);
      await reload(page);
      await page.locator('.replay-actions').waitFor();
      await look(page, 'ending');
      await press(page, 'Watch replay');
      await page.locator('.replay-controls').waitFor();
      await page.locator('.fighter').first().waitFor();
      await press(page, 'Pause');
      await look(page, 'replay', true);
      await back(page);
      await back(page);
      if (await page.locator('.mode-card').count() === 0) await back(page);
      await press(page, /Replays/);
      await page.locator('.replay-row').first().waitFor();
      await look(page, 'replays');
      await back(page);

      await press(page, /Tournament/);
      await look(page, 'tournament-password');
      await press(page, 'Chant');
      await press(page, 'Join');
      const [cup] = [...store.roomDocuments()].find(([path]) => path.includes('tournament')), cupId = cup.split('/')[3];
      for (const userName of ['Ann', 'Ben', 'Cleo', 'Dan', 'Eve']) for (const action of ['join-room', 'make-entry']) rooms.invoke(action, userName, {mode: 'tournament', roomId: cupId, userName});
      await becomes(() => store.get(cup).entries.length, 6);
      await look(page, 'tournament-lobby');
      await press(page, /^Mods/);
      await look(page, 'tournament-mods');
      await back(page);
      await press(page, 'Start Battle');
      await page.locator('.cup').waitFor();
      await look(page, 'cup');
      const change = edit => { const room = structuredClone(store.get(cup)); edit(room.mods.tournament); store.set(cup, room); };
      change(({rounds}) => { for (const match of rounds[0]) match.startsAt = 0; });
      rooms.advanceBotTurns();
      await page.locator('.battle, .cup-match[data-playing="true"]').first().waitFor();
      await look(page, 'cup-playing');
      if (await page.locator('.to-cup').count()) {
        await page.locator('.to-cup').click();
        await look(page, 'cup-overview');
      }

      // Two of these rooms are made up, so nothing may play in them.
      const host = await visit(t, size, app, {name: 'Zeus'}), list = other.page;
      for (const {page} of [other, host]) await press(page, 'Open Melee');
      await look(list, 'no-rooms');
      await press(host.page, 'New Room');
      await press(host.page, 'Create');
      await host.page.getByRole('button', {name: 'Start Battle'}).waitFor();
      const [first, room] = [...store.roomDocuments()].find(([path]) => path.includes('open-melee'));
      const alike = (id, more) => store.set(first.replace(/[^/]+$/, id), {...structuredClone(room), password: `Room ${id}`, ...more});
      alike('two', {isLocked: true});
      alike('three', {game: {gf: 12, tiebreakGF: 40, attackTurnPlayerId: 1, attacks: [], events: [], updateCount: 1, players: [0, 1, 2, 3, 4].map(team => person(team + 1, `Team ${team}`, {team, dead: team === 3}))}});
      await list.locator('.open-room').nth(2).waitFor();
      await look(list, 'rooms');
      await press(list, 'New Room');
      await look(list, 'new-room');
      end();
    });
  }

  test('the original screens with Flash look have no dark mode', async t => {
    const colors = async mods => {
      const {page, errors} = await open(t, desktop, {mods: await loadDefaults(undefined, mods)});
      const seen = await page.evaluate(() => [document.body, ...document.querySelectorAll('#app, #app *')].map(element => {
        const {color, backgroundColor, borderColor, filter} = getComputedStyle(element);
        return [element.className, color, backgroundColor, borderColor, filter].join(' ');
      }));
      assert.deepEqual(errors, []);
      return seen;
    };
    assert.deepEqual(await colors('dark-mode,flash-look'), await colors('flash-look'));
  });
});
