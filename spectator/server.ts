import type { ServerMod } from '../../server/mods.ts';

export default {
  /**
   * One update can have the turns of many bots, and original events do not say everything that happens to a hand.
   * So every hand that changed follows the event that changed it.
   */
  extendBattle: (Base) => class extends Base {
    private readonly sentHands = new Map(this.game.players.map(({ id, items }) => [id, JSON.stringify(items)]));

    override emit(...args: Parameters<InstanceType<typeof Base>['emit']>) {
      super.emit(...args);
      for (const { id, items } of this.game.players) {
        const hand = JSON.stringify(items);
        if (this.sentHands.get(id) === hand) continue;
        this.sentHands.set(id, hand);
        this.game.events.push({ action: 'spectator:hand', playerId: id, items: JSON.parse(hand) });
      }
    }
  },
} satisfies ServerMod;
