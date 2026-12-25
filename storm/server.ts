import type { Battle } from '../../server/battle/battle.ts';
import { areEnemies } from '../../server/battle/targets.ts';
import { requireValue } from '../../server/errors.ts';
import type { ServerMod } from '../../server/mods.ts';
import type { Player } from '../../server/types.ts';

const STRIKE_DAMAGE = 10;

/** client.tsx shows the event. */
function strike(battle: Battle, target: Player) {
  battle.forPlayer(target, () => {
    battle.emit('storm:strike');
    battle.applyDamage(target, STRIKE_DAMAGE);
  });
}

/** data.json has the cards, the curse, the guardian and the modes. Only code can remember things. */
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
      strike(this, target);
    }
  },

  actions: {
    /** The button in client.tsx: each player can call lightning once per battle, on their turn. */
    call: ({ mode, member, battle }) => battle((current) => {
      const player = current.requirePlayer(current.game.attackTurnPlayerId);
      const state = ((current.game.mods ??= {}).stormCalls ??= {}) as Record<number, true>;
      requireValue(mode === 'thunderstorm' && player.userId === member.id && !current.attack && !state[player.id], 403);
      state[player.id] = true;
      strike(current, current.random.pick('stormCall', current.alive.filter((other) => areEnemies(player, other))));
      current.resolveDeaths();
    }),
  },

  /** Saved for each player, for the page that client.tsx adds to the Bible. */
  onGameOver({ rooms, winners }) {
    for (const { userId } of winners) {
      if (userId) rooms.playerData('storm', userId, { wins: (rooms.playerData('storm', userId).wins ?? 0) + 1 });
    }
  },
} satisfies ServerMod;
