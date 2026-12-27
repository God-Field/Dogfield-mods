import { Command } from '#modern/battle/command.ts';
import type { Fighter } from '#modern/battle/fighters.ts';
import { StatRow } from '#modern/battle/RosterView.tsx';
import { after, effect, modTools, room, signal, type ClientMod } from '#modern/mods/api.ts';
import { firestoreDocument, toInteropObject } from '#modern/platform.ts';

const mod = modTools('flash-2013'), HAND = 16;

/** The HP of the guardians and who still has a turn in this round, as server.ts keeps them. */
const battleState = signal<{ hp?: Record<number, number>; waiting?: number[] } | null>(null);
// Events tell about changes. Who comes into a battle that is going on has to ask.
effect(() => {
  battleState.value = null;
  if (!room.value?.battle.value || !mod.isOn) return;
  const { mode, id } = room.value;
  void mod.query('state', firestoreDocument.room(mode.key, id)).then((answer) => { battleState.value ??= answer; });
});

const FlashStatus = ({ fighter }: { fighter: Fighter }) => fighter.isHidden || fighter.dead.value ? null : <>
  {battleState.value?.waiting?.includes(fighter.id) && <i class="flash-waiting" />}
  {fighter.guardian.value && <b class="flash-guardian-hp">{battleState.value?.hp?.[fighter.id] ?? 20}</b>}
</>;

// The server refuses to pray with a full hand.
const { submit } = Command.prototype;
Command.prototype.submit = function (this: Command) {
  const { hand } = room.value!.battle.value!, isFull = hand.cards.value.filter(({ model, used }) => model.value && !used.value).length >= HAND;
  if (!mod.isOn || !isFull || this.phase.value !== 'attack' || this.chosen.value.length) return submit.call(this);
  this['warn']('discard');
  return Promise.resolve();
};

export default {
  views: [after(StatRow, FlashStatus)],
  events: {
    'flash-2013:state': ({ data }) => { battleState.value = toInteropObject(data.get('state')) as typeof battleState.value; },
    'flash-2013:damage': async ({ data, playerId, damage }, { board, effects, fighters }) => {
      if (damage) await effects.damage(damage, board.affectedSide);
      const lost = data.get('lostHp') as number | undefined;
      if (lost) fighters.get(playerId).changeHp(-lost);
    },
  },
} satisfies ClientMod;
