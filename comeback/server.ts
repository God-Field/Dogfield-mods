import type { ItemDefinition } from '../../src/domain/models.ts';
import type { ServerMod } from '../../server/mods.ts';
import type { Player } from '../../server/types.ts';

export default {
  settings: { hp: { name: 'Helps below this HP', default: 15, min: 1 } },

  extendBattle: (Base) => class extends Base {
    override pickGift(player: Player, devil: boolean): ItemDefinition | null {
      const card = super.pickGift(player, devil);
      if (devil || player.hp >= this.setup.settings.comeback.hp) return card;
      const other = super.pickGift(player, devil);
      return (other?.price ?? 0) > (card?.price ?? 0) ? other : card;
    }
  },
} satisfies ServerMod;
