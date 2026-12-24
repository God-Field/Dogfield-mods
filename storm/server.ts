import type { ServerMod } from '../../server/mods.ts';
import type { Player } from '../../server/types.ts';

const STRIKE_DAMAGE = 10;

/** data.json has the rest. Only code can remember whom lightning struck before. */
export default {
  extendBattle: (Base) => class extends Base {
    override onTurnEnd(player: Player) {
      super.onTurnEnd(player);
      const years = this.mode === 'thunderstorm' ? 4 : this.setup.settings.storm.strikeEvery;
      if (years === 0 || this.game.gf % years !== 0 || this.alive.length === 0) return;
      // Saved with the game. Nobody is struck twice before everybody was struck once.
      const state = ((this.game.mods ??= {}).storm ??= { struck: [] }) as { struck: number[] };
      if (this.alive.every(({ id }) => state.struck.includes(id))) state.struck = [];
      const target = this.random.pick('stormTarget', this.alive.filter(({ id }) => !state.struck.includes(id)));
      state.struck.push(target.id);
      this.forPlayer(target, () => this.applyDamage(target, STRIKE_DAMAGE));
    }
  },
} satisfies ServerMod;
