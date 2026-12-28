import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, choose, open, press, userId, visit} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

const ID = 'flash-extras';

describe('Flash extras', {concurrency: 2}, () => {
  const start = async (t, name, window) => {
    const app = await open(t, window, {mods: await load(ID)}), known = app.logs.length;
    return {
      ...app, app, check: (...others) => assert.deepEqual([app, ...others].flatMap(({errors}) => errors).concat(app.logs.slice(known)), []),
      shot: async part => {
        await app.page.waitForLoadState('networkidle');
        if (process.env.SHOTS) await app.page.screenshot({path: `${process.env.SHOTS}/flash-extras-${part}-${name}.png`});
      },
    };
  };
  for (const [name, window] of both) {
    test(`the caves and the book (${name})`, async t => {
      const {app, page, store, rooms, shot, check} = await start(t, name, window);
      /** The turn ends, and only this player is left. */
      const win = (path, user) => {
        const [, mode, , roomId] = path.split('/'), room = store.getRoomForUpdate(path), battle = rooms.openRoomBattle(room, mode);
        Object.assign(room.game, {events: [], updateCount: room.game.updateCount + 1});
        for (const player of room.game.players) if (player.userId !== user) Object.assign(player, {hp: 0, items: []});
        battle.finishTurn();
        rooms.finishGame(room, mode);
        rooms.publish(mode, roomId, room);
      };
      const purse = () => page.locator('.flash-purse').innerText();

      await choose(page, 'Spirit Field');
      await page.locator('.flash-cave').nth(4).waitFor();
      assert.equal(await page.getByRole('button', {name: 'Enter', disabled: true}).count(), 4);
      await shot('spirit');
      await press(page, 'Enter');
      await page.locator('.fighter').nth(1).waitFor();
      const path = [...store.roomDocuments()][0][0], self = userId(app, path);
      win(path, self);
      await page.locator('.flash-message').waitFor();
      assert.match(await page.locator('.flash-message').innerText(), /60\s+2 beads/);
      await shot('reward');
      await page.locator('.flash-ok').click();
      await page.locator('.flash-message').waitFor({state: 'detached'});
      await page.locator('.back').click();
      await becomes(purse, '1010');
      assert.match(await page.locator('.flash-cave').first().innerText(), /100\.0%/);

      await press(page, 'Lottery');
      await page.locator('.flash-message').waitFor();
      await shot('lottery');
      await page.locator('.flash-ok').click();
      await becomes(() => page.getByRole('button', {name: 'Lottery'}).isDisabled(), true);

      rooms.playerData(ID, self, {beads: 10, book: Array.from({length: 434}, (_, id) => id).filter(id => id % 9 !== 4)});
      await press(page, 'Artifact Book');
      await press(page, /Draw a new artifact/);
      await page.locator('.flash-unlock > div > *').waitFor();
      await becomes(() => page.locator('.flash-unlock b').innerText(), '0 beads');
      await shot('draw');
      await press(page, 'Page 3');
      await page.getByRole('button', {name: 'Curved Sword'}).click();
      assert.match(await page.locator('.flash-entry').innerText(), /Curved Sword/);
      await shot('book');
      await press(page, 'Page 8');
      await page.locator('.flash-known').first().click();
      await shot('guardians');
      await page.locator('.back').click();
      await page.locator('.flash-cave').first().waitFor();
      check();
    });

    test(`the Free Fight Field (${name})`, async t => {
      const {app, page, store, shot, check} = await start(t, name, window);
      const create = async (page, mode) => {
        await choose(page, mode);
        await press(page, 'New Room');
        await press(page, 'Create');
        await page.getByRole('button', {name: 'Start Battle'}).waitFor();
      };
      const melee = await visit(t, window, app, {name: 'Ares'}), other = await visit(t, window, app, {name: 'Hera'});
      await create(melee.page, 'Open Melee');
      await create(other.page, /^Free Fight Field/);
      // The rooms of Open Melee are not among them.
      await choose(page, /^Free Fight Field/);
      await page.locator('.open-room').waitFor();
      assert.deepEqual(await page.locator('.room-name').allInnerTexts(), ["Hera's room"]);
      await becomes(() => page.locator('.flash-visitors > span').allInnerTexts(), ['Prophet']);
      await shot('rooms');
      await page.locator('.open-room').click();
      for (const player of [page, other.page]) await press(player, 'Solo');
      const path = [...store.roomDocuments()].map(([path]) => path).find(path => path.includes('flash-free-fight'));
      await becomes(() => store.get(path).entries.length, 2);
      await press(other.page, 'Start Battle');
      await page.locator('.fighter').nth(1).waitFor();
      assert.deepEqual(store.get(path).game.players.map(({items}) => items.length), [10, 10]);
      check(melee, other);
    });

    test(`the Duel (${name})`, async t => {
      const {app, page, shot, check} = await start(t, name, window);
      await choose(page, 'Duel Field');
      await page.locator('.flash-count').nth(2).waitFor();
      await shot('duel');
      await press(page, 'Enter');
      await page.locator('.matching').waitFor();
      const other = await visit(t, window, app, {name: 'Hera'});
      await choose(other.page, 'Duel Field');
      await press(other.page, 'Enter');
      await page.locator('.fighter').nth(1).waitFor();
      assert.match(await page.locator('.roster').innerText(), /Hera/, 'names were no secret');
      // Giving up ends the battle for both.
      await other.page.locator('.fighter').nth(1).waitFor();
      await other.page.locator('.back').click();
      await press(other.page, 'Abandon the Battle');
      await page.locator('.flash-message').waitFor();
      await page.locator('.flash-ok').click();
      await page.locator('.back').click();
      await page.locator('.flash-count').first().waitFor();
      const [room] = [...app.store.roomDocuments()].map(([, room]) => room), self = room.game.players.find(({name}) => name === 'Prophet').userId;
      const [[year, record]] = Object.entries(app.rooms.playerData(ID, self).years);
      app.rooms.playerData(ID, self, {years: {[year]: {...record, beat: {weapons: 1, fire: 1}}}});
      await press(page, 'Records');
      await page.locator('.flash-results td, .flash-results dl').first().waitFor();
      await becomes(async () => (await page.locator('.flash-results dl').innerText()).includes('1W0D0L'), true);
      assert.deepEqual(await page.locator('[data-kind="fire"] > *').allInnerTexts(), ['Fire Element', '1', '100.00%', '0', '0.00%']);
      await shot('records');
      check(other);
    });
  }
});
