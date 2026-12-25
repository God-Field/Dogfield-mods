import { Fit, modTools, ms, playSound, sounds, type ClientMod } from '../../modern/src/mods/api';

const mod = modTools('dungeon');

export default {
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
