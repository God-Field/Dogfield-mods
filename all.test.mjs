import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import Ajv from 'ajv';
import { findMods } from '#server/mod-files.ts';
import { loadMods } from '#server/mods.ts';
import { dataSchema, manifestSchema } from '#server/mods/schema.ts';
import { loadDefaults, playOut } from '#server/tests/mod-fixtures.mjs';

const folder = new URL('./', import.meta.url);
const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));

test('every mod works, alone and together, and bots finish games with them', async () => {
  const found = findMods(undefined, undefined), names = found.map(({ id }) => id);
  assert.deepEqual(found.filter(({ isDefault }) => isDefault).map(({ id }) => id).sort(), ['no-store-buttons', 'open-melee', 'replays', 'save-account', 'tournament'], 'the others start off');
  for (const chosen of [...names.map((id) => [id]), names]) {
    const mods = await loadDefaults(undefined, chosen.join());
    for (let seed = 1; seed <= 10; seed++) playOut(mods.variant('private', { mods: chosen }).BattleClass, seed, 2 + seed % 4);
  }
});

test('what is on by default leaves the original modes alone', async () => {
  const mods = await loadMods(findMods(undefined, undefined));
  for (const mode of ['training', 'private', 'duel']) assert.equal(mods.variant(mode).isVanilla, true, mode);
});

test('editors accept the files of every mod', async () => {
  const files = await readdir(folder, { recursive: true });
  for (const [kind, schema] of Object.entries({ data: dataSchema, mod: manifestSchema })) {
    const isValid = new Ajv({ strict: false }).compile(schema);
    for (const path of files.filter((file) => file.endsWith(`/${kind}.json`))) assert.ok(isValid(await readJson(new URL(path, folder))), `${path}: ${JSON.stringify(isValid.errors)}`);
  }
});
