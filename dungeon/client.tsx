import { BoardView } from '#modern/battle/BoardView.tsx';
import { Fit, modTools, ms, playSound, sounds, wrap, type ClientMod } from '#modern/mods/api.ts';

const mod = modTools('dungeon'), HEROES = 1;

export default {
  views: [
    // When the monsters win, or nobody is left, the group has lost.
    wrap(BoardView, (Original) => ({ battle }) => {
      const ending = battle.board.ending.value;
      return !ending || ending.winners.some(({ team }) => team.key === HEROES) ? <Original battle={battle} /> : <section class="board">
        <div class="ending" data-draw="true"><div class="ending-banner"><Fit>{mod.text('defeat')}</Fit></div></div>
      </section>;
    }),
  ],
  events: {
    'dungeon:wave': ({ data }, { board, effects }) => {
      const wave = data.get('wave'), waves = data.get('waves');
      board.clear();
      playSound(sounds.startGame);
      return effects.picture(
        <div class="dungeon-wave" data-boss={wave === waves}>
          <Fit>{mod.text('wave', { wave, waves })}</Fit>
          {wave === waves && <Fit>{mod.text('boss')}</Fit>}
        </div>, ms.message);
    },
  },
} satisfies ClientMod;
