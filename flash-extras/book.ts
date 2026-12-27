import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { flashBookEntries } from '#server/flash/book.ts';
import { flashItems } from '#server/flash/catalog.ts';

const harms = ['cold', 'fever', 'hell', 'heaven', 'fog', 'glory', 'illusion', 'dark_cloud'];
const imagesOf = async (kind: string) => (await readFile(new URL(`../../server/flash/data/book/EnglishData_${kind}.csv`, import.meta.url), 'utf8'))
  .trim().split(/\r?\n/).map((line) => line.split(',')[0]);
const images: Record<string, string[]> = { AssistantItem: await imagesOf('AssistantItem'), Mystery: await imagesOf('Mystery') };
const firstOf = (kind: string) => flashBookEntries.findIndex((entry) => entry.kind === kind);

/** Everything that the book can show, in the order of the original. The pictures of 94 old cards are lost. */
export const entries = flashBookEntries.map(({ id, kind, itemId, text }) => {
  const [name, ...about] = text.en.replace(/^#(.*)/, '<$1>').split('\n'), position = id - firstOf(kind);
  const item = itemId === undefined ? undefined : flashItems[itemId]!;
  const image = item ? `${item.type.toLowerCase()}/${item.image}`
    : kind === 'Harm' ? `harm/${harms[position]}` : kind === 'Assistant' ? `assistant/${name.toLowerCase()}`
      : `${kind === 'Mystery' ? 'mystery' : 'assistant'}/${images[kind][position]}`;
  const strength = item?.attackKind === 'ATK' ? `Atk${item.value}` : item?.defenseKind === 'DFS' ? `Def${item.value}` : '';
  const hasImage = existsSync(new URL(`../../public/flash/assets/images/card/${image}.png`, import.meta.url));
  return { name, about: about.join(' '), image: hasImage ? image : null, strength, price: item?.price ?? 0 };
});
