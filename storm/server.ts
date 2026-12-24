import type { Battle } from '../../server/battle/battle.ts';
import { areEnemies } from '../../server/battle/targets.ts';
import { requireValue } from '../../server/errors.ts';
import type { ServerMod } from '../../server/mods.ts';
import type { Player } from '../../server/types.ts';

const YEARS_BETWEEN_STRIKES = 4;
const STRIKE_DAMAGE = 10;

const raijin = { category: 'guardians', guardian: 'raijin', element: 'thunder' };

export default {
  // Owners of a Hidden Melee can change these. client.ts and the i18n files name them.
  settings: {
    strikeEvery: { default: 0, max: 20 },
    staticDamage: { default: 2, max: 20 },
  },

  curses: { static: { color: '#3377dd', mild: true } },
  // Only stone cards stop thunder attacks.
  elements: { thunder: { color: '#3377dd', defendedBy: ['stone'] } },
  // The cards that summon a random guardian can bring this one. It acts with its cards below.
  guardians: { raijin: { color: '#3377dd' } },
  // A group of cards with a Bible page of its own.
  categories: { gadgets: { base: 'sundries' } },

  // giftRate is the card's weight among all cards that can be dealt. extendBattle has the abilities.
  cards: {
    'thunder-rod': { category: 'weapons', element: 'thunder', atk: 6, ability: 'stormShock', curse: 'static', price: 15, giftRate: 3 },
    'lightning-jar': { category: 'gadgets', targeted: true, ability: 'stormChain', abilityValue: 8, price: 10, giftRate: 3 },
    'rubber-boots': { category: 'armor', element: 'stone', def: 4, ability: 'stormGround', price: 5, giftRate: 3 },
    spark: { ...raijin, atk: 4, hitRate: 75, guardianAttackRate: 10 },
    thunderclap: { ...raijin, atk: 8, hitRate: 50, guardianAttackRate: 6 },
    'static-field': { ...raijin, atk: 2, hitRate: 75, ability: 'stormShock', curse: 'static', guardianAttackRate: 4 },
  },

  extendBattle: (Base) => class extends Base {
    override applyItemEffect(...args: Parameters<Battle['applyItemEffect']>) {
      const [attacker, target, card] = args;
      if (card.ability !== 'stormChain') {
        return super.applyItemEffect(...args);
      }
      strike(this, target, card.abilityValue);
      const others = this.alive.filter((player) => player !== target && areEnemies(attacker, player));
      const next = this.pickFromPool('stormChain', others);
      if (next) {
        strike(this, next, Math.floor(card.abilityValue / 2));
      }
    }

    override onDamageDealt(...args: Parameters<Battle['onDamageDealt']>) {
      super.onDamageDealt(...args);
      const [, defender, cards] = args;
      for (const card of cards.filter(({ ability }) => ability === 'stormShock')) {
        this.addCurse(defender, card.curse?.key);
      }
    }

    override onDefended(...args: Parameters<Battle['onDefended']>) {
      super.onDefended(...args);
      const [defender, , cards] = args;
      if (cards.some(({ ability }) => ability === 'stormGround') && defender.curses?.includes('static')) {
        defender.curses = defender.curses.filter((curse) => curse !== 'static');
        this.emit('storm:grounded', { playerId: defender.id });
      }
    }

    // Static makes every hit hurt more, and lightning strikes at the end of a turn.
    override applyDamage(player: Player, amount: number, ...rest: [boolean?, boolean?]) {
      const { staticDamage } = this.setup.settings.storm;
      super.applyDamage(player, amount + (player.curses?.includes('static') ? staticDamage : 0), ...rest);
    }

    override onTurnEnd(player: Player) {
      super.onTurnEnd(player);
      const years = this.mode === 'thunderstorm' ? YEARS_BETWEEN_STRIKES : this.setup.settings.storm.strikeEvery;
      if (years > 0 && this.game.gf % years === 0 && this.alive.length > 0) {
        strike(this, this.random.pick('stormTarget', this.alive), STRIKE_DAMAGE);
      }
    }
  },

  modes: {
    thunderstorm: { base: 'training', rules: { startingHp: 60, initialItems: 12 } },
    // Its own queue, ratings and ranking. client.ts shows who waits.
    'storm-royale': {
      base: 'duel',
      matchmaking: { players: 3, botsAfterSeconds: 8, tiebreakGF: 60 },
      rules: { devilPercent: 50, guardianActionPercent: 40 },
    },
  },

  // Saved for each player and shown on the Bible page in client.ts.
  onGameOver({ rooms, winners }) {
    for (const { userId } of winners) {
      if (userId) {
        const { wins = 0 } = rooms.playerData('storm', userId);
        rooms.playerData('storm', userId, { wins: wins + 1 });
      }
    }
  },

  actions: {
    // The button in client.ts. Each player can call one strike per game, on their turn.
    call: ({ mode, member, battle }) => battle((current) => {
      requireValue(mode === 'thunderstorm' && !current.attack, 403);
      const player = current.requirePlayer(current.game.attackTurnPlayerId);
      requireValue(player.userId === member.id, 403);
      const state = ((current.game.mods ??= {}).storm ??= { called: [] }) as { called: number[] };
      requireValue(!state.called.includes(player.id), 403);
      state.called.push(player.id);
      const enemies = current.alive.filter((other) => areEnemies(player, other));
      strike(current, current.random.pick('stormCall', enemies), STRIKE_DAMAGE);
      current.resolveDeaths();
    }),
  },
} satisfies ServerMod;

function strike(battle: Battle, player: Player, damage: number) {
  battle.forPlayer(player, () => {
    battle.emit('storm:strike', { playerId: player.id });
    battle.applyDamage(player, damage);
  });
}
