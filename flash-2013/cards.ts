import { flashItems, type FlashItem } from '#server/flash/catalog.ts';
import type { ServerMod } from '#server/mods.ts';

// The words of the Flash version and what the game calls the same things now.
const categories: Record<string, string> = { TRADE: 'trade', WEAPON: 'weapons', PROTECTOR: 'armor', MAGIC: 'miracles', SUNDRY: 'sundries' };
const elements: Record<string, string> = { FIRE: 'fire', WATER: 'water', TREE: 'wood', SOIL: 'stone', LIGHT: 'light', DARK: 'darkness' };
const curses: Record<string, string> = {
  COLD: 'cold', FEVER: 'fever', HELL: 'hell', HEAVEN: 'heaven', FOG: 'fog', ILLUSION: 'dream', GLORY: 'flash', DARK_CLOUD: 'darkcloud',
};
const uses: Record<string, string> = {
  EXCHANGE: 'exchange', SELL: 'sell', BUY: 'buy', INCREASE_HP: 'boostHP', INCREASE_MP: 'boostMP', INCREASE_YEN: 'boostCP', ADD_HARM: 'addCurse',
  REMOVE_LOWER_HARMS: 'removeMildCurses', REMOVE_ALL_HARMS: 'removeAllCurses', INCREASE_OR_DECREASE_HP: 'boostHPOrDealDamage',
  REMOVE_ITEMS: 'removeItems', REMOVE_ABILITIES: 'removeUsedMiracles', SET_ASSISTANT: 'setGuardian', MYSTERY: 'callPhenomenon',
};
const extras: Record<string, string> = {
  ABSORB_HP: 'absorbHP', DAMAGE_TO_SELF: 'dealSameDamage', MAGICAL: 'atkBy2xMP', MAGIC_FREE: 'cutCost', ADD_ATTRIBUTE: 'setElement',
  WIDE_ATK: 'attackEveryEnemy', DOUBLE_ATK: 'doubleAtk', DYING_ATTACK: 'attackDyingly', REVIVE: 'revive', PESTLE: 'danger', MORTAR: 'attractDanger',
  BLOCK_WEAPON: 'blockWeapon', FLICK_WEAPON: 'bounceWeapon', REFLECT_WEAPON: 'reflectWeapon', BLOCK_MAGIC: 'blockMiracle',
  FLICK_MAGIC: 'bounceMiracle', REFLECT_MAGIC: 'reflectMiracle', REFLECT_ANY: 'reflectAnything', REMOVE_ATTRIBUTE: 'filterAtkElement',
};
const counters: Record<string, string> = { ADD_HARM: 'counterCurse', INCREASE_MP: 'counterBoost2xMP', ABSORB_YEN: 'counterTakeCP' };

function abilityOf({ attackKind, attackExtra, defenseKind, defenseExtra, attribute }: FlashItem): string {
  if (defenseKind === 'COUNTER') return counters[attackKind] ?? (attribute === 'SOIL' ? 'counter2xAtk' : 'counterAtk');
  if (curses[defenseExtra]) return 'selfCurse';
  if (curses[attackExtra] && attackKind === 'ATK') return 'addCurseOnDamage';
  if (curses[attackExtra] && attackKind === 'INCREASE_MP') return 'boostMPAndAddCurse';
  return extras[attackExtra] ?? extras[defenseExtra] ?? uses[attackKind] ?? '';
}

function cardOf(item: FlashItem) {
  const { type, attackExtra: extra, defenseKind, value, subValue } = item, category = categories[type]!, element = elements[item.attribute];
  const curse = curses[extra] ?? curses[item.defenseExtra], isAttack = item.attackKind === 'ATK' && defenseKind !== 'COUNTER';
  const addsAttack = ['INCREASE_ATK', 'ADD_ATTRIBUTE'].includes(extra), isWide = extra === 'WIDE_ATK';
  return {
    name: item.name.replaceAll('<br />', ' ').replace(/^#(.*)/, '<$1>'), category, ability: abilityOf(item), price: item.price, giftRate: item.embeddedWeight,
    imageName: `/flash/assets/images/card/${type.toLowerCase()}/${item.image}.png`,
    combinesWith: ['trade/discard'],
    ...(element && { element }), ...(curse && { curse }),
    ...(isAttack ? { atk: value } : addsAttack ? { atk: subValue } : value > 0 && defenseKind !== 'DFS' && { abilityValue: value }),
    ...((addsAttack || isWide || extra === 'DOUBLE_ATK') && { isPlusAtk: true as const }),
    ...(item.hitRate > 0 && !isWide && { hitRate: item.hitRate }),
    ...(defenseKind === 'DFS' && { def: type === 'WEAPON' ? subValue : value }),
    ...(type === 'MAGIC' && { cost: subValue }),
  };
}

export const cards: ServerMod['cards'] = Object.fromEntries(flashItems.filter(({ embeddedWeight }) => embeddedWeight > 0).map((item) => [`c${item.id}`, cardOf(item)]));

/** Guardians and phenomena are the ones of today with other values. */
const attacks = {
  'fire-whisper': 2, 'fire-tweet': 3, 'fire-buzz': 4, 'fire-roar': 5, 'fire-shout': 6, pebble: 3, stone: 5, boulder: 7, 'body-press': 10, 'diamond-axe': 16, wink: 1,
};
export const patches: ServerMod['patches'] = {
  ...Object.fromEntries(Object.entries(attacks).map(([id, atk]) => [`guardians/${id}`, { atk }])),
  'guardians/thinking': { ability: 'addCurseOnDamage', curse: 'darkcloud' },
  'guardians/ominous-premonition': { ability: '', atk: 2 },
  'guardians/seafood-soup': { guardianAttackRate: 4 },
  'guardians/beach-aroma': { guardianAttackRate: 5 },
  'guardians/healthy-seafood-soup': { guardianAttackRate: 2 },
  'guardians/fresh-beach-aroma': { guardianAttackRate: 3 },
  'phenomena/gigantic-tub': { atk: 60 },
  'phenomena/warm-current': { abilityValue: 60 },
  'phenomena/mushroom-outbreak': { ability: 'setCurseOfEverybody', curse: 'dream' },
  'phenomena/gold-mountain': { ability: 'boostCPOfEverybody', abilityValue: 99 },
};
