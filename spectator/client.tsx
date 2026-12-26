import { Button, computed, effect, modTools, playSound, room, signal, sounds, untracked, wrap, type Battle, type ClientMod } from '../../modern/src/mods/api';
import type { Fighter } from '../../modern/src/battle/fighters';
import { Hand, HandCard } from '../../modern/src/battle/hand';
import { HandView } from '../../modern/src/battle/HandView';
import { FighterRow } from '../../modern/src/battle/RosterView';
import { CurseFog, TeamSolo, type ItemSlot } from '../../modern/src/platform';

const mod = modTools('spectator');

const currentBattle = computed(() => {
  const battle = room.value?.battle.value;
  return battle && mod.isOn ? battle : null;
});
/** Whose name was pressed. Null is the own view. */
const choice = signal<{ battle: Battle; id: number | null } | null>(null);

function canWatch({ self }: Battle, fighter: Fighter): boolean {
  if (!self) return true;
  const { deadPlayers, teammatesOnly } = mod.settings;
  return self !== fighter && self.dead.value && deadPlayers && (!teammatesOnly || self.team === TeamSolo || self.team === fighter.team);
}

/** Whose cards are shown. Somebody who never played starts with the first player. */
const watched = computed<Fighter | null>(() => {
  const battle = currentBattle.value;
  if (!battle) return null;
  const { all, alive, self } = battle.fighters, id = choice.value?.battle === battle ? choice.value.id : undefined;
  const fighter = id === null ? null : all.find((other) => other.id === id) ?? (self ? null : alive[0]);
  return fighter && canWatch(battle, fighter) ? fighter : null;
});

/** The cards of everybody, at the moment that the battle shows. */
const slots = signal<ReadonlyMap<number, readonly ItemSlot[]>>(new Map());
effect(() => { slots.value = new Map(currentBattle.value?.shown.value?.players.map(({ id, items }) => [id, items])); });

const hand = signal<{ fighter: Fighter; cards: Hand } | null>(null);

/** Cards that stay keep their element, so that they slide to their new places. */
function update(cards: Hand, items: readonly ItemSlot[]): void {
  const before = new Map(cards.cards.value.map((card) => [card.id, card]));
  cards.cards.value = items.map((slot) => {
    const card = slot.modelId > 0 && before.get(slot.id);
    // A new card, or an empty place.
    if (!card) return new HandCard(slot);
    card.fill(slot);
    card.cover.value = null;
    card.isChosen.value = false;
    return card;
  });
  cards.arrange();
}
effect(() => {
  const battle = currentBattle.value, fighter = watched.value, items = slots.value.get(fighter?.id ?? 0) ?? [];
  untracked(() => {
    if (!battle || !fighter) return void (hand.value = null);
    if (hand.value?.fighter !== fighter) hand.value = { fighter, cards: new Hand(battle.clock) };
    update(hand.value.cards, items);
  });
});

/** The fog around the watched player hides the same players as for them. */
let isFoggy = false;
effect(() => {
  const battle = currentBattle.value, fighter = watched.value;
  const isInFog = !!battle && !!fighter && fighter.has(CurseFog) && !fighter.dead.value && !battle.isOver.value;
  if (!battle || !isInFog && !isFoggy) return;
  isFoggy = isInFog;
  battle.fog.value = isInFog ? 'on' : 'off';
  for (const other of battle.fighters.all) other.fog.value = isInFog && !other.dead.value && other.isEnemyOf(fighter) ? 'closed' : 'clear';
});

/** The played cards are marked in the hand until they are gone. */
async function markPlayed(fighter: Fighter | null, items: readonly ItemSlot[], next: () => Promise<void>): Promise<void> {
  if (fighter && hand.value?.fighter === fighter) for (const card of hand.value.cards.cards.value) {
    if (items.some(({ id }) => id === card.id)) card.isChosen.value = true;
  }
  await next();
}

export default {
  views: [
    wrap(FighterRow, (Original) => ({ battle, fighter }) => {
      const isWatched = watched.value === fighter;
      const canPress = canWatch(battle, fighter) || fighter === battle.self && watched.value !== null;
      if (!canPress) return <Original battle={battle} fighter={fighter} />;
      return (
        <div class="watch" data-watched={isWatched}>
          <Button class="watch-button" aria-label={fighter.shownName} aria-pressed={isWatched}
            action={() => { choice.value = { battle, id: isWatched || fighter === battle.self ? null : fighter.id }; }} />
          <Original battle={battle} fighter={fighter} />
        </div>
      );
    }),
    wrap(HandView, (Original) => ({ battle }) => {
      if (!hand.value) return <Original battle={battle} />;
      const { fighter, cards } = hand.value;
      // The same battle, seen by somebody else.
      return <Original key={fighter.id} battle={Object.create(battle, { hand: { value: cards }, self: { value: fighter } })} />;
    }),
  ],
  events: {
    'spectator:hand': ({ playerId, items }) => { slots.value = new Map(slots.value).set(playerId, items); },
    async gift({ playerId, item }, _, next) {
      await next();
      if (!item || hand.value?.fighter.id !== playerId) return;
      const { cards } = hand.value;
      if (!cards.hasEmptyPlace) cards.add();
      await cards.receive(item, () => playSound(sounds.gift));
      if (!cards.hasEmptyPlace) cards.arrange();
    },
    useAttackItems: ({ items }, { board }, next) => markPlayed(board.fighterOn(board.attackSide), items, next),
    useDefenseItems: ({ items }, { board }, next) => markPlayed(board.fighterOn(board.affectedSide), items, next),
  },
} satisfies ClientMod;
