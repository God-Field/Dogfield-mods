import { Button, computed, effect, modTools, ms, playSound, room, sounds, untracked, wrap, type ClientMod } from '#modern/mods/api.ts';
import type { Fighter } from '#modern/battle/fighters.ts';
import { FighterRow } from '#modern/battle/RosterView.tsx';
import { randomIndex } from '#modern/platform.ts';
import { canReturn } from './rule.ts';

const mod = modTools('moon-amulet');

const command = computed(() => {
  const current = mod.isOn ? room.value?.battle.value?.command : null;
  return current?.phase.value === 'attack' ? current : null;
});
const card = computed(() => command.value?.chosen.value[0]?.shown);
const isChosen = computed(() => card.value?.key === 'moon-amulet/moon-amulet');
const isDead = ({ dead, isBot, userId }: Fighter) => canReturn({ dead: dead.value, isBot: isBot.value, userId });

// Whom the last card pointed at may not fit the next one.
effect(() => {
  const aim = command.value?.aim.value, battle = room.value?.battle.value, self = battle?.self;
  if (!aim || !self || (isChosen.value ? aim === self || isDead(aim) : !aim.dead.value)) return;
  const enemies = card.value?.isDirectTargetCommand() ? battle.fighters.enemiesOf(self) : [];
  untracked(() => command.value!.aimAt(enemies[randomIndex(enemies.length)] ?? null));
});

export default {
  views: [
    wrap(FighterRow, (Original) => ({ battle, fighter }) => {
      if (!isChosen.value) return <Original battle={battle} fighter={fighter} />;
      return (
        <div class="moon-row" data-fits={fighter === battle.self || isDead(fighter)}>
          <Original battle={battle} fighter={fighter} />
          {isDead(fighter) && <Button class="moon-aim" aria-label={fighter.shownName} sound={null} action={() => command.value?.aimAt(fighter)} />}
        </div>
      );
    }),
  ],
  events: {
    async 'moon-amulet:revive'({ playerId, mp, cp }, battle) {
      const { fighters, self, fog, clock } = battle, fighter = fighters.get(playerId);
      playSound(sounds.revive);
      fighter.dead.value = false;
      fighter.setMp(mp);
      fighter.stats.value = { ...fighter.stats.value, cp };
      if (fog.value === 'on' && self && fighter.isEnemyOf(self)) void battle.hide(fighter, true);
      await clock.wait(ms.normal);
    },
  },
} satisfies ClientMod;
