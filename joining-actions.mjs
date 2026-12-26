import { cardKey } from '#src/domain/mod-content.ts';
import { giveTurn, ownPlayer } from '#server/tests/mod-fixtures.mjs';

/** Actions for tests of battles that somebody joins. */
export const joiningActions = {
  /** Fog around the own player, who has the turn and nothing but a Bot Spawner. */
  prepare: (context) => ownPlayer(context, (battle, player) => {
    player.curses = ['fog'];
    player.items = [{ id: 1, modelId: battle.catalog.find((card) => cardKey(card) === 'bot-spawner/bot-spawner').id }];
    battle.syncPlayer(player);
    giveTurn(battle, player);
  }),
  /** The one who asks comes in. */
  enter: ({ member, battle }) => battle((current) => { current.addPlayer({ userId: member.id, name: member.name }); }),
  fill: ({ battle }) => battle((current) => { while (current.addPlayer({ isBot: true })); }),
  /** All monsters fall at once, without a card that saves or avenges them. */
  clear: (context) => ownPlayer(context, (battle, player) => {
    for (const other of battle.alive) if (other.team !== player.team) {
      other.items = [];
      battle.applyDamage(other, other.hp, true);
    }
    battle.resolveDeaths();
  }),
};
