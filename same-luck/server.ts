import { createHash } from 'node:crypto';
import type { Battle } from '#server/battle/battle.ts';
import type { ServerMod } from '#server/mods.ts';
import { Random } from '#server/random.ts';

const ID = 'same-luck';
interface Luck { seed: number; counts: Record<string, number> }

/** Counts what each player draws, so that the first card is the same for everybody, the second one too, and so on. */
class SameLuck extends Random {
  constructor(private readonly battle: Battle, private readonly usual: Random) { super(); }

  override value(label: string): number {
    const { game, setup } = this.battle, [kind, player = game.attackTurnPlayerId] = label.split(':');
    const isCard = /^(gift|devil)(Model|Chance)$/.test(kind);
    // What bots decide is not luck.
    if (kind.startsWith('bot') || !isCard && !setup.settings[ID].everything) return this.usual.value(label);
    const luck = ((game.secrets ??= {})[ID] ??= { seed: this.usual.value(ID), counts: {} }) as Luck;
    const count = luck.counts[`${kind}:${player}`] = (luck.counts[`${kind}:${player}`] ?? 0) + 1;
    return createHash('sha256').update(`${luck.seed}:${kind}:${count}`).digest().readUInt32BE() / 2 ** 32;
  }
}

export default {
  settings: { everything: { name: 'Also the same luck with hits and so on', default: true } },

  extendBattle: (Base) => class extends Base {
    override readonly random: Random = new SameLuck(this, (this as Battle).random);
  },
} satisfies ServerMod;
