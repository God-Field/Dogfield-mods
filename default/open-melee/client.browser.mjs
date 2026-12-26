import {describe, test} from 'node:test';
import assert from 'node:assert/strict';
import {becomes, both, choose, open, press, visit} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

describe('Open Melee', {concurrency: 4}, () => {
  for (const [name, window] of both) test(`Open Melee (${name})`, async t => {
    const app = await open(t, window, {mods: await load('open-melee')}), {page, store} = app, players = [app];
    const join = async name => {
      const player = await visit(t, window, app, {name});
      players.push(player);
      await choose(player.page, 'Open Melee');
      return player.page;
    };
    const listOf = page => () => page.locator('.open-room').evaluateAll(rooms => rooms.map(room => ['status', 'name', 'gf', 'users'].map(part => room.querySelector(`.room-${part}`).textContent).join(' | ')));
    await choose(page, 'Open Melee');
    assert.equal(await page.locator('.bar-title').innerText(), 'Open Melee');
    await page.locator('.no-rooms').waitFor();
    await press(page, 'New Room');
    await press(page, 'Create');
    await page.getByRole('button', {name: 'Start Battle'}).waitFor();
    const [[path]] = [...store.roomDocuments()];

    const hera = await join('Hera');
    await becomes(listOf(hera), ["Joinable | Prophet's room | G.F.0 /100 | 1 prophets"]);
    assert.equal(await hera.locator('.room-players > i').count(), 9);
    await hera.locator('.open-room').click();
    for (const player of [page, hera]) await press(player, 'Solo');
    await becomes(() => store.get(path).entries.length, 2);
    await press(page, 'Start Battle');

    await becomes(() => !!store.get(path).game, true);
    const battle = store.getRoomForUpdate(path);
    Object.assign(battle.game, {gf: 1, tiebreakGF: 40});
    battle.game.players[1].dead = true;
    store.set(path, battle);

    // Others can watch the battle. Leaving leads back to the list.
    const ares = await join('Ares');
    await becomes(listOf(ares), ["In Battle | Prophet's room | G.F.1 /40 | 2 prophets"]);
    assert.deepEqual([await ares.locator('.team-icon').count(), await ares.locator('.dead').count(), await ares.locator('.room-players > i').count()], [2, 1, 0]);
    await ares.locator('.open-room').click();
    await ares.locator('.fighter').nth(1).waitFor();
    await ares.locator('.back').click();
    await becomes(listOf(ares), ["In Battle | Prophet's room | G.F.1 /40 | 2 prophets"]);
    store.set(path, {...store.getRoomForUpdate(path), isLocked: true});
    await becomes(listOf(ares), ["Closed | Prophet's room | G.F.1 /40 | 2 prophets"]);
    assert.ok(await ares.locator('.open-room').isDisabled());

    // A name that is taken gets a number.
    await press(ares, 'New Room');
    await ares.locator('.password-form input').fill("Prophet's room");
    await press(ares, 'Create');
    await ares.getByRole('button', {name: 'Start Battle'}).waitFor();
    assert.deepEqual([...store.roomDocuments()].map(([, room]) => room.password), ["Prophet's room", "Prophet's room 2"]);

    // Whoever closed the game is dropped, and empty rooms are not in the list.
    for (const player of players) await player.page.close();
    await becomes(() => [...store.roomDocuments()].every(([path, {users}]) => users.every(({id}) => app.rooms.presence.absence(path, id) > 0)), true);
    app.rooms.checkPresence(Date.now() + 60_000);
    const zeus = await join('Zeus');
    await zeus.locator('.no-rooms').waitFor();
    await zeus.locator('.back').click();
    await zeus.locator('.mode-card').first().waitFor();
    assert.deepEqual(players.flatMap(({errors}) => errors), []);
  });
});
