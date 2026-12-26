import type { Battle } from '#server/battle/battle.ts';
import type { ServerMod } from '#server/mods.ts';
import { RepeatableLuck } from '#server/mods/repeatable-luck.ts';
import type { Random } from '#server/random.ts';

const ID = 'same-luck';
const isCard = (label: string) => /^(gift|devil)(Model|Chance):/.test(label);

class SameLuck extends RepeatableLuck {
  constructor(private readonly battle: Battle) { super(battle.game, ID, battle.random, true); }
  override value(label: string): number {
    return isCard(label) || this.battle.setup.settings[ID].everything ? super.value(label) : this.usual.value(label);
  }
}

export default {
  settings: { everything: { name: 'Also the same luck with hits and so on', default: true } },

  extendBattle: (Base) => class extends Base {
    override readonly random: Random = new SameLuck(this as Battle);
  },
} satisfies ServerMod;
