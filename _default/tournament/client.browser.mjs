import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, boxes, desktop, enterRoom, open, overlap, phone, press, userId, visit} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

describe('Tournament', {concurrency: 4}, () => {
  test('a tournament opens its games by itself and shows the bracket in between', async t => {
    await Promise.all([desktop, phone].map(async size => {
      const app = await open(t, size, {mods: await load('tournament'), speed: 4}), {page, rooms, store} = app, mode = 'tournament';
      const others = await Promise.all(['Ben', 'Cleo'].map(name => visit(t, size, app, {name, speed: 4}))), [ben, cleo] = others.map(({page}) => page);
      for (const one of [page, ben, cleo]) {
        await press(one, /Tournament/);
        await press(one, 'Chant');
        await one.locator('.lobby').waitFor();
        await one.evaluate(() => {
          window.banners = [];
          new MutationObserver(changes => {
            for (const {addedNodes} of changes) for (const node of addedNodes) {
              const banner = node.querySelector?.('.cup-banner') ?? (node.matches?.('.cup-banner') ? node : null);
              if (banner) window.banners.push(banner.textContent);
            }
          }).observe(document.body, {childList: true, subtree: true});
        });
      }
      for (const one of [page, ben]) await press(one, 'Join');
      const [path] = [...store.roomDocuments()].find(([path]) => path.includes(mode)), roomId = path.split('/')[3];
      await becomes(() => store.get(path).entries.length, 2);
      rooms.invoke('set-mods', store.get(path).users[0].id, {mode, roomId, mods: [mode], settings: {[mode]: {players: 2, pause: 0, twoWay: true}}});
      await press(page, 'Start Battle');
      for (const one of [page, ben, cleo]) await one.locator('.cup').waitFor();
      const final = () => store.get(path).mods[mode].rounds[0][0];
      const end = name => {
        const game = `modes/${mode}/rooms/${final().roomId}`, room = store.getRoomForUpdate(game);
        for (const player of room.game.players) if (player.name !== name) Object.assign(player, {dead: true, hp: 0});
        Object.assign(room.game, {isOver: true, events: [{action: 'endGame'}], updateCount: room.game.updateCount + 1});
        rooms.finishGame(room, mode);
        rooms.publish(mode, final().roomId, room);
      };
      rooms.advanceBotTurns();
      const banners = async text => {
        for (const [name, one] of Object.entries({page, ben, cleo})) await becomes(async () => {
          const [banner, shown] = await one.evaluate(() => [window.banners.at(-1), document.body.innerText]);
          return text.test(banner) || shown;
        }, true, `${name}: ${text}`);
      };
      // The game of others only opens when its place in the bracket is pressed.
      await page.locator('.battle').waitFor();
      assert.equal(await cleo.locator('.cup').count(), 1);
      await press(cleo, /Watch$/);
      await banners(/Final.*(Prophet 0 : 0 Ben|Ben 0 : 0 Prophet)$/);
      const users = () => store.get(`modes/${mode}/rooms/${final().roomId}`).users.map(({name}) => name).sort().join();
      await becomes(users, 'Ben,Cleo,Prophet');
      await page.locator('.back').click();
      await press(page, 'Play');
      await page.locator('.battle').waitFor();
      await page.locator('.to-cup').click();
      assert.match(await page.locator('.cup-overview').innerText(), /Final[^]*(Ben|Prophet)[^]*Now/);
      assert.ok(await page.locator('.cup-overview .cup-match').isDisabled());
      const [added, bible] = (await Promise.all(['.to-cup', '.to-bible'].map(name => boxes(page, name)))).flat();
      assert.ok(!overlap(added, bible));
      await page.locator('.to-cup').click();
      await page.locator('.cup-overview').waitFor({state: 'detached'});
      await cleo.locator('.back').click();
      await becomes(users, 'Ben,Prophet', 'whoever only watches leaves the game');
      // The first moments of a room are not for chatting.
      await page.waitForTimeout(2100);
      const say = async (one, text) => {
        if (size === phone) await press(one, 'Oracle');
        await one.locator('.chat-input, .chat-composer input').fill(text);
        await one.locator('.chat-input, .chat-composer input').press('Enter');
      };
      const heard = one => one.locator('.chat-crossing').allInnerTexts();
      await say(cleo, 'Hello');
      for (const one of [page, ben]) await becomes(() => heard(one), ['Cleo: Hello']);
      await say(ben, 'Hi');
      await becomes(async () => (await heard(cleo)).at(-1), 'Ben: Hi');
      if (size === phone) await press(ben, 'Oracle');
      await press(ben, size === phone ? 'Oracle to Contestants' : 'Oracle to All');
      if (size === phone) await ben.locator('.chat-composer-icon').first().click();
      else await ben.getByRole('button', {name: 'Oracle to Contestants'}).waitFor();
      await say(ben, 'Psst');
      await becomes(async () => (await heard(page)).at(-1), 'Ben: Psst');
      if (size === phone) await press(cleo, 'Oracle');
      await press(cleo, size === phone ? 'Oracle to Watchers' : 'Oracle to All');
      if (size === phone) await cleo.locator('.chat-composer-icon').first().click();
      else await cleo.getByRole('button', {name: 'Oracle to Watchers'}).waitFor();
      await say(cleo, 'Boo');
      await becomes(async () => (await heard(cleo)).at(-1), 'Cleo: Boo');
      await cleo.getByRole('button', {name: /Watch$/}).waitFor();
      end('Ben');
      await page.locator('.to-hub').click();
      await becomes(async () => (await page.locator('.cup-player').allInnerTexts()).map(text => text.replace(/\s+/g, ' ')).sort().join(), 'Ben 1,Prophet 0');
      rooms.advanceBotTurns();
      // Also for Ben, who still looks at the end of the last game.
      await page.locator('.battle').waitFor();
      await press(cleo, /Watch$/);
      await banners(/(Prophet 0 : 1 Ben|Ben 1 : 0 Prophet).*Rematch, seats swapped$/);
      assert.equal(await cleo.locator('.to-cup').count(), 1);
      end('Ben');
      for (const one of [page, ben, cleo]) await one.locator('.to-hub').click();
      if (size === desktop) await ben.getByRole('button', {name: 'Oracle to All'}).waitFor();
      // The log stays, whatever room they are in, and has only what was for them.
      for (const [one, last] of [[page, 'Ben: Psst'], [ben, 'Ben: Psst'], [cleo, 'Cleo: Boo']]) {
        await press(one, 'Oracle Log');
        assert.deepEqual(await one.locator('.chat-log p').allInnerTexts(), ['Cleo: Hello', 'Ben: Hi', last]);
        await press(one, 'Oracle Log');
      }
      for (const one of [page, ben, cleo]) assert.match(await one.locator('.cup-panel').innerText(), /Champion\s+Ben/);
      assert.equal(await ben.getByRole('button', {name: 'New Tournament'}).count(), 0);
      await press(page, 'New Tournament');
      for (const one of [page, ben, cleo]) await one.locator('.lobby').waitFor();
      for (const {errors} of [app, ...others]) assert.deepEqual(errors, []);
    }));
  });
  test('a tournament with bots counts down to the own game, where the player gets their turn', async t => {
    await Promise.all([desktop, phone].map(async size => {
      const app = await open(t, size, {mods: await load('tournament', 'dungeon,stacking'), speed: 4}), {page, rooms, store} = app, mode = 'tournament';
      const list = async () => {
        await press(page, /^Mods/);
        const ids = await page.locator('.mod').evaluateAll(mods => mods.map(({dataset}) => dataset.mod));
        await page.locator('.back').click();
        return ids;
      };
      // An answer that comes late does not make the countdown think that the clocks differ.
      await page.evaluate(() => {
        const {fetch} = window;
        window.fetch = async (url, options) => {
          const response = await fetch(url, options);
          if (!String(url).includes('tournament:time')) return response;
          await new Promise(resolve => setTimeout(resolve, 4000));
          window.isClockLate = true;
          return response;
        };
      });
      await enterRoom(app, 'private');
      assert.deepEqual(await list(), ['stacking'], 'mods with modes of their own only show up there');
      await page.locator('.back').click();
      await press(page, /Tournament/);
      await press(page, 'Chant');
      await press(page, 'Join');
      const [path] = [...store.roomDocuments()].find(([path]) => path.includes(mode));
      await becomes(() => store.get(path).entries?.length, 1);
      assert.deepEqual(await list(), ['tournament', 'stacking']);
      await press(page, 'Start Battle');
      const panel = page.locator('.cup-panel'), seconds = async () => Number((await panel.innerText()).match(/^You're up in\s+(\d+)$/)[1]);
      await panel.waitFor();
      const first = await seconds();
      assert.ok(first > 20 && first <= 30, String(first));
      await becomes(async () => await seconds() < first, true);
      await page.waitForFunction(() => window.isClockLate);
      const startsAt = Math.min(...store.get(path).mods[mode].rounds[0].map(match => match.startsAt));
      await page.waitForTimeout(500);
      const left = (startsAt - Date.now()) / 1000, shown = await seconds();
      assert.ok(Math.abs(shown - left) <= 1, `${shown} shown, ${left} left`);
      rooms.advanceBotTurns();
      assert.equal(await page.locator('.cup-panel').count(), 1);
      await press(page, 'Ready');
      await becomes(() => page.getByRole('button', {name: 'Ready'}).isDisabled(), true);
      rooms.advanceBotTurns();
      await page.locator('.battle').waitFor();
      assert.match((await page.locator('.roster').innerText()), /Prophet/);
      const {entrants, rounds} = store.get(path).mods[mode], own = rounds[0].find(({players}) => players.some(player => entrants[player].name === 'Prophet'));
      const game = () => store.get(`modes/${mode}/rooms/${own.roomId}`).game, me = game().players.find(({userId}) => userId);
      for (let count = 0; count < 5 && game().attackTurnPlayerId !== me.id; count++) rooms.advanceBotTurns();
      await page.locator('.command-button').waitFor();
      assert.deepEqual(app.errors, []);
    }));
  });
  test('whoever plays the second semi-final can watch the first one, and is taken to the own game', async t => {
    await Promise.all([desktop, phone].map(async size => {
      const app = await open(t, size, {mods: await load('tournament'), speed: 4}), {page, rooms, store} = app, mode = 'tournament';
      await press(page, /Tournament/);
      await press(page, 'Chant');
      await press(page, 'Join');
      const [path] = [...store.roomDocuments()].find(([path]) => path.includes(mode)), roomId = path.split('/')[3];
      for (const userName of ['Ann', 'Ben', 'Cleo']) for (const action of ['join-room', 'make-entry']) rooms.invoke(action, userName, {mode, roomId, userName});
      await becomes(() => store.get(path).entries.length, 4);
      await press(page, 'Start Battle');
      await page.locator('.cup').waitFor();
      const change = edit => { const room = store.get(path); edit(room.mods[mode]); store.set(path, room); };
      // The draw is random, and the test is about the second game.
      change(({entrants, rounds}) => {
        const own = entrants.findIndex(({name}) => name === 'Prophet'), [{players: [other]}, second] = [rounds[0].find(({players}) => !players.includes(own)), rounds[0][1]];
        if (!second.players.includes(own)) [entrants[own], entrants[other]] = [entrants[other], entrants[own]];
        for (const match of rounds[0]) match.startsAt = 0;
      });
      rooms.advanceBotTurns();
      const semiFinals = () => store.get(path).mods[mode].rounds[0], names = () => page.locator('.roster').innerText();
      assert.deepEqual(semiFinals().map(({isPlaying}) => !!isPlaying), [true, false]);
      await page.locator('.cup-panel').getByText('The other semi-final').waitFor();
      await press(page, /Watch$/);
      await page.locator('.roster .fighter').first().waitFor();
      assert.doesNotMatch(await names(), /Prophet/);
      const first = `modes/${mode}/rooms/${semiFinals()[0].roomId}`, room = store.getRoomForUpdate(first);
      Object.assign(room.game.players[0], {dead: true, hp: 0});
      Object.assign(room.game, {isOver: true, events: [{action: 'endGame'}], updateCount: room.game.updateCount + 1});
      rooms.finishGame(room, mode);
      rooms.publish(mode, semiFinals()[0].roomId, room);
      await page.locator('.cup-panel').getByText("You're up in").waitFor();
      const other = store.get(path).mods[mode].entrants[semiFinals()[1].players.find(player => store.get(path).mods[mode].entrants[player].name !== 'Prophet')].name;
      await page.locator('.cup-panel').getByText(`Waiting for ${other}`).waitFor();
      rooms.invoke('tournament:ready', other, {mode, roomId});
      await page.locator('.cup-panel').getByText(`${other} is ready`).waitFor();
      await press(page, 'Ready');
      await becomes(() => semiFinals()[1].ready?.length, 2);
      rooms.advanceBotTurns();
      await becomes(async () => /Prophet/.test(await names().catch(() => '')), true);
      assert.ok(!store.get(first)?.users.some(({name}) => name === 'Prophet'), 'they do not stay in the room of the others');
      assert.deepEqual(app.errors, []);
    }));
  });
});
