import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { Battle } from '#modern/battle/battle.ts';
import { Command } from '#modern/battle/command.ts';
import type { Fighter } from '#modern/battle/fighters.ts';
import { NameRow, StatRow } from '#modern/battle/RosterView.tsx';
import { Bubble, ItemBubble } from '#modern/cards/Bubble.tsx';
import { after, effect, modTools, room, signal, state, wrap, type ClientMod } from '#modern/mods/api.ts';
import { firestoreDocument, toInteropObject } from '#modern/platform.ts';

const mod = modTools('flash-2013'), HAND = 16;

/** The HP of the guardians and who still has a turn in this round, as server.ts keeps them. */
const battleState = signal<{ hp?: Record<number, number>; waiting?: number[] } | null>(null);
// Events tell about changes. Who comes into a battle that is going on has to ask.
effect(() => {
  battleState.value = null;
  if (!room.value?.battle.value || !mod.isOn) return;
  const { mode, id } = room.value;
  let isCurrent = true;
  void mod.query('state', firestoreDocument.room(mode.key, id)).then((answer) => { if (isCurrent) battleState.value ??= answer; }, () => {});
  return () => { isCurrent = false; };
});

const FlashStatus = ({ fighter }: { fighter: Fighter }) => fighter.isHidden || fighter.dead.value || !fighter.guardian.value ? null
  : <b class="flash-guardian-hp">{battleState.value?.hp?.[fighter.id] ?? 20}</b>;

/** Miracles have a price here, and a card shows its cost only when it has none. */
const Cost = createContext(0);

// Fog hides teammates too.
const { fadeFog } = Battle.prototype, load = Battle.prototype['load'];
const teammates = ({ fighters, self }: Battle) => mod.isOn && self ? fighters.alive.filter((other) => other !== self && !other.isEnemyOf(self)) : [];
Battle.prototype.fadeFog = function (this: Battle, isFoggy) {
  for (const teammate of teammates(this)) void this.hide(teammate, isFoggy);
  return fadeFog.call(this, isFoggy);
};
Battle.prototype['load'] = function (this: Battle, game) {
  load.call(this, game);
  if (this.fog.value === 'on') for (const teammate of teammates(this)) teammate.fog.value = 'closed';
};

// The server refuses to discard used miracles, and to pray with a full hand.
const { submit } = Command.prototype, fits = Command.prototype['fits'];
Command.prototype['fits'] = function (this: Command, chosen, card) {
  return !(mod.isOn && card.used.value && chosen[0]?.shown?.ability === 'discard') && fits.call(this, chosen, card);
};
Command.prototype.submit = function (this: Command) {
  const { hand } = room.value!.battle.value!, isFull = hand.cards.value.filter(({ model, used }) => model.value && !used.value).length >= HAND;
  if (!mod.isOn || !isFull || this.phase.value !== 'attack' || this.chosen.value.length) return submit.call(this);
  this['warn']('discard');
  return Promise.resolve();
};

export default {
  views: [
    after(StatRow, FlashStatus),
    // Every list of the players has their names.
    wrap(NameRow, (Original) => ({ children, ...props }) => {
      const { fighter } = props, isWaiting = !fighter.isHidden && !fighter.dead.value && battleState.value?.waiting?.includes(fighter.id);
      return <Original {...props}>{children}{isWaiting && <i class="flash-waiting" />}</Original>;
    }),
    wrap(ItemBubble, (Original) => (props) => <Cost.Provider value={props.item.price > 0 ? props.item.cost : 0}><Original {...props} /></Cost.Provider>),
    wrap(Bubble, (Original) => ({ children, ...props }) => {
      const cost = useContext(Cost);
      return <Original {...props}>{children}{cost > 0 && <div class="flash-cost"><small>{state.translations.getGameText('cost')} MP</small>{cost}</div>}</Original>;
    }),
  ],
  events: {
    'flash-2013:state': ({ data }) => { battleState.value = toInteropObject(data.get('state')) as typeof battleState.value; },
    'flash-2013:damage': async ({ data, playerId, damage }, { board, effects, fighters }) => {
      if (damage) await effects.damage(damage, board.affectedSide);
      const lost = data.get('lostHp') as number | undefined;
      if (lost) fighters.get(playerId).changeHp(-lost);
    },
  },
} satisfies ClientMod;
