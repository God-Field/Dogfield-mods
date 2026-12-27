import { readFile } from 'node:fs/promises';
import { itemCatalog } from '#server/engine.ts';
import { flashItems } from '#server/flash/catalog.ts';
import type { ServerMod } from '#server/mods.ts';

const root = new URL('../../', import.meta.url), read = (path: string) => readFile(new URL(path, root), 'utf8');
const plain = (name: string): string => name.replaceAll('<br />', ' ').replace(/[#<>≪≫＜＞]/g, '').toLowerCase();

// The Japanese names have changed less than the English ones.
const oldNames = new Map((await read('server/flash/data/book/JapaneseData_Item.csv')).split('\n').map((line) => line.split(',') as [string, string]));
const newNames = new Map((JSON.parse(await read('public/i18n/ja.json')).items as { category: string; imageName: string; name: string }[])
  .map(({ category, imageName, name }) => [`${category}/${imageName}`, name]));

const oldPictures = new Map(flashItems.filter(({ image }) => image).flatMap(({ name, type, image }) =>
  [name, oldNames.get(image) ?? name].map((title) => [plain(title), `/flash/assets/images/card/${type.toLowerCase()}/${image}.png`])));

/** The old picture of every card that still has its name, by the new one. */
export const pictures: Record<string, string> = {};
for (const { name, category, shownCategory, imageName } of itemCatalog.filter(() => true)) {
  const old = oldPictures.get(plain(newNames.get(`${category.key}/${imageName}`) ?? name)) ?? oldPictures.get(plain(name));
  if (old) pictures[`/images/items/${shownCategory.key}/${imageName}.webp`] = old;
}

export default { queries: { pictures: () => pictures } } satisfies ServerMod;
