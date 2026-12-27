import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { pictures } from './server.ts';

test('most cards have an old picture, and all of those exist', async () => {
  const pairs = Object.entries(pictures);
  assert.ok(pairs.length > 200, `${pairs.length} pictures`);
  for (const path of pairs.flat()) await access(new URL(`../../public${path}`, import.meta.url));
  assert.equal(pictures['/images/items/sundries/heart-dew.webp'], '/flash/assets/images/card/sundry/heart_no_shizuku.png', 'found by its Japanese name');
});
