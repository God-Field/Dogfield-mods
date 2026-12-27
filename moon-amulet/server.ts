import type { ItemDefinition } from '#src/domain/models.ts';
import type { ServerMod } from '#server/mods.ts';
import { areTeammates } from '#server/battle/targets.ts';
import type { Attack, Command, Player } from '#server/types.ts';
import { canReturn } from './rule.ts';

const amulet = 'moon-amulet/moon-amulet';

export default {
  extendBattle: (Base) => class extends Base {
    /** Dream can show the amulet as another card, or the other way round. What does not fit the target goes to its player. */
    override resolvePlayCommand(player: Player, command: Command): void {
      const target = this.findPlayer(command.targetPlayerId);
      const slot = player.items.find(({ id, modelId }) => modelId > 0 && id === command.itemIds?.[0]);
      const isAmulet = !!slot && this.getItemDefinition(slot.modelId).key === amulet;
      const fits = !target || (isAmulet ? canReturn(target) : !target.dead);
      super.resolvePlayCommand(player, fits ? command : { ...command, targetPlayerId: undefined });
    }

    /** Fog does not hide the dead, so it cannot lead to somebody else. */
    protected override resolveItemAttack(player: Player, attack: Attack, cards: readonly ItemDefinition[], command?: Command): boolean {
      const targetPlayerId = command?.targetPlayerId;
      if (cards[0]?.key !== amulet || targetPlayerId === undefined) return super.resolveItemAttack(player, attack, cards, command);
      this.game.attacks = [{ ...attack, targetPlayerId }];
      this.resolveAttackTarget();
      return true;
    }

    override applyItemEffect(player: Player, target: Player, card: ItemDefinition, attack?: Partial<Attack>): boolean | void {
      if (card.key !== amulet || !target.dead) return super.applyItemEffect(player, target, card, attack);
      const [mp, cp] = areTeammates(player, target) ? [0, 0] : [Math.floor(target.mp / 2), Math.floor(target.cp / 2)];
      delete target.dead;
      target.mp -= mp;
      target.cp -= cp;
      this.emit('moon-amulet:revive', { playerId: target.id, mp: target.mp, cp: target.cp });
      if (target.curses?.length) this.removeCurses(target, true);
      this.applyStatBoost(target, 'hp', card.abilityValue, true);
      this.forPlayer(player, () => {
        if (mp) this.applyStatBoost(player, 'mp', mp);
        if (cp) this.applyStatBoost(player, 'cp', cp);
      });
    }

    /** Bots bring back a team mate, or use it when they are low on HP. Until then they keep it. */
    override botCommand() {
      const player = this.findPlayer(this.expectedCommandPlayerId);
      const slot = player?.items.find((item) => item.modelId > 0 && this.getSlotDefinition(item).key === amulet);
      if (!player?.isBot || !slot || this.attack || player.confusionCount) return super.botCommand();
      const friend = this.game.players.find((other) => canReturn(other) && areTeammates(player, other));
      if (friend || player.hp <= 20 && !player.curses?.includes('heaven')) {
        return { player, command: { itemIds: [slot.id], targetPlayerId: friend?.id } };
      }
      const { items } = player;
      player.items = items.filter((item) => item !== slot);
      try {
        return super.botCommand();
      } finally {
        player.items = items;
      }
    }
  },
} satisfies ServerMod;
