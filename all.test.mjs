import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import Ajv from 'ajv';
import { startBattle } from '#server/battle/battle.ts';
import { findMods } from '#server/mod-files.ts';
import { loadMods } from '#server/mods.ts';
import { Random } from '#server/random.ts';
import { loadDefaults } from '#server/tests/mod-fixtures.mjs';

const folder = new URL('./', import.meta.url);
const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));

test('every mod works, alone and together, and bots finish games with them', async () => {
  const defaults = findMods(undefined, undefined), others = (await readdir(folder, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name !== 'default' && !entry.name.startsWith('.')).map(({ name }) => name);
  const names = [...others, ...defaults.map(({ id }) => id)];
  assert.deepEqual(defaults.map(({ id, isDefault }) => [id, isDefault]), [['no-store-buttons', true], ['open-melee', true], ['replays', true], ['tournament', true]], 'the others start off');
  for (const chosen of [...names.map((id) => [id]), names]) {
    const mods = await loadDefaults(undefined, chosen.join());
    for (let seed = 1; seed <= 10; seed++) {
      const { BattleClass } = mods.variant('private', { mods: chosen });
      const random = new Random(seed);
      const bots = Array.from({ length: 2 + seed % 4 }, (_, index) => ({ name: `Bot ${index}`, isBot: true }));
      const game = startBattle(bots, { random, tiebreakGF: 40, BattleClass });
      const battle = new BattleClass(game, random);
      for (let turn = 0; turn < 3000 && !game.isOver; turn++) {
        const { player, command } = battle.botCommand();
        battle.submitPlayerCommand(player.id, command);
      }
      assert.equal(game.isOver, true, `${chosen} ${seed}`);
    }
  }
});

test('what is on by default leaves the original modes alone', async () => {
  const mods = await loadMods(findMods(undefined, undefined));
  for (const mode of ['training', 'private', 'duel']) assert.equal(mods.variant(mode).isVanilla, true, mode);
});

test('editors accept the files of every mod', async () => {
  const files = await readdir(folder, { recursive: true });
  for (const kind of ['data', 'mod']) {
    const isValid = new Ajv({ strict: false }).compile(await readJson(new URL(`../schemas/${kind}.schema.json`, folder)));
    for (const path of files.filter((file) => file.endsWith(`/${kind}.json`))) assert.ok(isValid(await readJson(new URL(path, folder))), `${path}: ${JSON.stringify(isValid.errors)}`);
  }
});
