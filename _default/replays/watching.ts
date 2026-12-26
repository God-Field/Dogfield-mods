/**
 * Lets the battle of the game show a recording. It gets the recorded updates as if they came from the
 * server. What a player does with the own cards, no event tells, so this does it for the watched one.
 */
import { Battle } from '#modern/battle/battle.ts';
import { HandCard } from '#modern/battle/hand.ts';
import { effect, ms, untracked, type ClientMod } from '#modern/mods/api.ts';
import type { BattleEvent, GameMode, GameState, ItemSlot } from '#modern/platform.ts';
import type { Room } from '#modern/rooms/room.ts';
import type { Side } from '#modern/battle/sides.ts';

type Handler = NonNullable<ClientMod['events']>[string];
type Next = Parameters<Handler>[2];

interface Watched {
  /** The number of the player through whose eyes the battle is seen. */
  viewer: number | null;
  /** While this is set, nobody is asked to do anything, so that the sounds are those of other players. */
  isOutside: boolean;
  /** Something could not be shown. */
  hasFailed: boolean;
}
const watched = new WeakMap<Battle, Watched>();
export const isReplay = (battle: Battle): boolean => watched.has(battle);

/** A battle where nobody decides anything. */
function openBattle(mode: GameMode, update: GameState, viewer: number | null): Battle {
  const room = { mode, send: async () => {}, forfeit: async () => {} } satisfies Pick<Room, 'mode' | 'send' | 'forfeit'>;
  const battle = new Battle(room as Pick<Room, keyof typeof room> as Room, update);
  const { board, command, fighters, timer } = battle, state: Watched = { viewer, isOutside: false, hasFailed: false };
  watched.set(battle, state);
  Object.defineProperty(fighters, 'self' satisfies keyof typeof fighters, {
    get: () => !state.isOutside && fighters.all.find(({ id }) => id === viewer) || null,
  });
  // The board makes room for the buttons of a purchase, which do not come.
  let restore = () => {};
  timer.startOwnTurn = () => {
    const guardian = board.guardian.value, putBack = board.remember();
    restore = () => { board.guardian.value = guardian; putBack(); };
  };
  timer.watch = () => {};
  command.start = () => restore();
  return battle;
}

/** The battle before its first update. */
export const openAtStart = (mode: GameMode, updates: readonly GameState[], viewer: number | null): Battle => openBattle(mode, updates[0], viewer);

/** The battle after an update. */
export function openAfter(mode: GameMode, update: GameState, viewer: number | null): Battle {
  const battle = openBattle(mode, update, viewer);
  // Without events there is nothing to play.
  battle.receive(Object.assign(Object.create(update) as GameState, { events: [] }));
  return battle;
}

/** Plays what led to the next update. Returns whether all of it could be shown. It never ends when the battle is closed. */
export async function play(battle: Battle, update: GameState): Promise<boolean> {
  battle.receive(update);
  await new Promise<void>((resolve) => {
    const stop = effect(() => {
      if (battle.shown.value !== update) return;
      resolve();
      queueMicrotask(() => stop());
    });
  });
  const { hand, self } = battle, state = watched.get(battle)!;
  // The watched player can leave while others still play.
  if (!self) hand.load([]);
  else if (self.isBot.value) {
    for (const slot of update.players.find(({ id }) => id === self.id)!.items) deal(battle, slot);
    if (!self.dead.value) hand.arrange();
  }
  return !state.hasFailed;
}

/** Puts a card in the first empty place. The server announces no gifts to bots, so theirs show up when they are used. */
function deal({ hand, self }: Battle, slot: ItemSlot): void {
  if (!self!.isBot.value || slot.id === 0 || slot.modelId === 0) return;
  if (hand.cards.value.some((card) => card.model.value && card.id === slot.id)) return;
  const empty = hand.cards.value.find((card) => !card.model.value);
  if (!empty) return hand.add(slot);
  empty.fill(slot);
  empty.cover.value = null;
}

const attacker = ({ board }: Battle) => board.fighterOn(board.attackSide);
const affected = ({ board, fighters }: Battle, { playerId }: BattleEvent) =>
  playerId === 0 ? board.fighterOn(board.affectedSide) : fighters.find(playerId) ?? null;

/** Marks the cards in the hand one after another, when they appear on the board. */
function markPlayed({ board, hand }: Battle, side: Side, slots: readonly ItemSlot[]): () => void {
  const before = board.cardsOn(side).length;
  return effect(() => {
    const played = slots.slice(0, Math.max(0, board.cardsOn(side).length - before));
    untracked(() => { for (const { id } of played) hand.find(id).isChosen.value = true; });
  });
}

async function attack(event: BattleEvent, battle: Battle, next: Next): Promise<void> {
  const { board, hand, self } = battle, { items } = event;
  if (!self || attacker(battle) !== self) return next();
  for (const slot of items) deal(battle, slot);
  // A discard starts with the card beside the hand.
  if (items[0]?.id === 0) hand.trade.value = new HandCard(items[0]);
  // The hand of a confused player follows by itself.
  if (self.confusion.value > 0) return next();
  const stop = markPlayed(battle, board.attackSide, items);
  await next();
  stop();
  if (items.length === 0) return hand.add();
  hand.settle(items[0].id);
  hand.trade.value = null;
  hand.arrange();
}

async function defend(event: BattleEvent, battle: Battle, next: Next): Promise<void> {
  const { board, hand, self } = battle, { items } = event;
  if (!self || affected(battle, event) !== self || items.length === 0) return next();
  for (const slot of items) deal(battle, slot);
  const stop = markPlayed(battle, board.affectedSide, items);
  await next();
  stop();
  hand.settle();
  hand.arrange();
}

/** For events that take cards out of the hand of `whose`. */
const takeFrom = (whose: (battle: Battle, event: BattleEvent) => unknown, slotsOf: (event: BattleEvent) => readonly (ItemSlot | null)[]): Handler =>
  (event, battle, next) => {
    if (battle.self && whose(battle, event) === battle.self) for (const slot of slotsOf(event)) if (slot) deal(battle, slot);
    return next();
  };
const itemsOf = ({ items, item }: BattleEvent) => [...items, item];
const overflowOf = ({ overflowItem }: BattleEvent) => [overflowItem];

async function fromOutside(battle: Battle, next: Next): Promise<void> {
  const state = watched.get(battle)!;
  state.isOutside = true;
  try {
    await next();
  } finally {
    state.isOutside = false;
  }
}
/** Somebody has to defend. In a battle that is played, they would take their time now. */
const aim = (needsTarget: boolean): Handler => async (_, battle, next) => {
  await fromOutside(battle, next);
  const { board, clock } = battle;
  if (needsTarget && !board.fighterOn(board.targetSide)) return;
  const fighter = board.fighterOn(board.affectedSide);
  if (fighter && !fighter.dead.value && !fighter.isBot.value) await clock.wait(ms.normal);
};

const handlers: Record<string, Handler> = {
  useAttackItems: attack,
  useDefenseItems: defend,
  ...Object.fromEntries(['useDevilItem', 'attractDanger', 'revive', 'removeItems', 'removeUsedMiracles', 'removeSomething', 'buy']
    .map((action) => [action, takeFrom(affected, itemsOf)])),
  attackDyingly: takeFrom((battle, event) => battle.fighters.find(event.attack!.playerId), itemsOf),
  sell: takeFrom(affected, overflowOf),
  ...Object.fromEntries(['pray', 'setBought', 'addItem'].map((action) => [action, takeFrom(attacker, overflowOf)])),
  advanceGF: (_, battle, next) => fromOutside(battle, next),
  setTargetPlayer: aim(true),
  bounce: aim(true),
  hit: aim(false),
  reflect: aim(false),
};

/** What the battle does for the events of recordings. `prepare` adds those that a recording has. */
export const events: Record<string, Handler> = {};
export function prepare(updates: readonly GameState[]): void {
  for (const { action } of updates.flatMap((update) => update.events)) {
    events[action] ??= async (event, battle, next) => {
      const state = watched.get(battle);
      if (!state) return next();
      // A live battle would load the page again. A replay goes on with the next update instead.
      if (state.hasFailed) return;
      try {
        await (handlers[action] ?? ((_, __, next) => next()))(event, battle, next);
      } catch (error) {
        console.error(error);
        state.hasFailed = true;
      }
    };
  }
}
