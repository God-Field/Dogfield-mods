import type { Battle } from '../../server/battle/battle.ts';
import type { ServerMod } from '../../server/mods.ts';

const MODE = 'dungeon';
const HEROES = 1, MONSTERS = 2;
const names = ['Slime', 'Bat', 'Goblin', 'Skeleton', 'Wolf', 'Ghost', 'Ogre', 'Demon'];

/** Everybody still standing rests, and the monsters of the next wave come. */
function startWave(battle: Battle): void {
  const { waves, rest } = battle.setup.settings.dungeon;
  // Saved with the game.
  const state = ((battle.game.mods ??= {}).dungeon ??= { wave: 0 }) as { wave: number };
  const heroes = battle.alive.filter(({ team }) => team === HEROES);
  if (heroes.length === 0 || state.wave >= waves) return;
  const wave = ++state.wave, isLast = wave === waves;
  for (const player of [...battle.game.players]) if (player.team === MONSTERS) battle.removePlayer(player);
  battle.emit('dungeon:wave', { wave, waves });
  if (wave > 1 && rest > 0) for (const hero of heroes) battle.forPlayer(hero, () => battle.applyStatBoost(hero, 'hp', rest, true));
  const monster = { team: MONSTERS, isBot: true, mp: 2 * wave, cp: 10 };
  // One for each hero, and half as many more by the fifth wave. The boss takes the place of one.
  const count = Math.min(names.length, Math.floor(heroes.length * (1 + (wave - 1) / 8)));
  if (isLast) {
    const guardian = battle.random.pick('guardian', battle.guardianPool());
    battle.addPlayer({ ...monster, name: 'Dragon', hp: Math.min(battle.rules.maxHp, 20 + 10 * heroes.length), mp: 20, guardian });
  }
  for (let index = isLast ? 1 : 0; index < count; index++) {
    battle.addPlayer({ ...monster, name: names[(wave + index - 1) % names.length], hp: 5 + 3 * wave }, Math.min(9, 2 + wave));
  }
}

export default {
  extendBattle: (Base) => class extends Base {
    override onStart() {
      super.onStart();
      if (this.mode === MODE) startWave(this);
    }
    override onSideWon() {
      super.onSideWon();
      if (this.mode === MODE) startWave(this);
    }
  },

  extendRooms: (Base) => class extends Base {
    override lineup(...args: Parameters<InstanceType<typeof Base>['lineup']>) {
      const users = super.lineup(...args);
      return args[1] === MODE ? users?.map((user) => ({ ...user, team: HEROES })) ?? null : users;
    }
  },
} satisfies ServerMod;
