import { cardKey } from '#src/domain/mod-content.ts';
import { requireValue } from '#server/errors.ts';
import type { ServerMod } from '#server/mods.ts';
import type { ItemDefinition } from '#src/domain/models.ts';
import type { Player } from '#server/types.ts';

const ID = 'starting-cards', MOST = 36;
/** `startingCards` are the ones that are still to be dealt. */
type Chooser = Player & { startingCards?: number[] };

export default {
  settings: {
    cards: { name: 'Cards to choose', default: 18, min: 1, max: MOST },
    bots: { name: 'Bots get the cards of whoever starts the battle', default: false },
  },

  queries: {
    /** Kept with the player, for every room that has this mod. */
    choose({ rooms, userId, data }) {
      requireValue(Array.isArray(data) && data.length <= MOST && data.every((key) => typeof key === 'string' && key.length <= 100));
      rooms.playerData(ID, userId, { cards: data });
    },
  },

  extendRooms: (Base) => class extends Base {
    override lineup(...args: Parameters<InstanceType<typeof Base>['lineup']>) {
      const users = super.lineup(...args), [room, mode, member] = args, { setup, BattleClass } = this.variant(mode, room);
      if (!users || !setup.mods.includes(ID)) return users;
      const { cards, bots } = setup.settings[ID], { catalog } = BattleClass.prototype;
      const chosenBy = (userId: string): number[] => (this.playerData(ID, userId).cards ?? [])
        .flatMap((key: string) => catalog.find((card) => cardKey(card) === key && card.giftRate > 0)?.id ?? [])
        .slice(0, Math.min(cards, setup.rules.maxItems));
      return users.map((user) => {
        const chooser = user.userId ?? (bots ? member.id : null);
        return chooser ? { ...user, startingCards: chosenBy(chooser) } : user;
      });
    }
  },

  extendBattle: (Base) => class extends Base {
    /** The chosen cards come first. */
    override pickGift(player: Chooser, devil: boolean): ItemDefinition | null {
      const id = player.startingCards?.shift();
      return id === undefined ? super.pickGift(player, devil) : this.getItemDefinition(id);
    }

    override onStart() {
      for (const player of this.game.players as Chooser[]) {
        const { startingCards = [] } = player;
        if (startingCards.length > 0) {
          // More than an opening hand. Clients need places for them before they come.
          startingCards.forEach(() => this.addPlaceholderSlot(player));
          this.syncPlayer(player);
          while (startingCards.length > 0) this.resolveGift(player, false);
        }
        delete player.startingCards;
      }
      super.onStart();
    }
  },
} satisfies ServerMod;
