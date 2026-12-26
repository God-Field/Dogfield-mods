import { BottomBar, Shell } from '#modern/app/Shell.tsx';
import { ResultAction } from '#modern/battle/BattlePage.tsx';
import { after, Button, Fit, Icon, modTools, page, wrap, type Battle, type ClientMod } from '#modern/mods/api.ts';
import { ModScreen } from '#modern/mods/ModScreen.tsx';
import type { Room } from '#modern/rooms/room.ts';
import { DOWNLOAD_ICON, PLAY_ICON } from './icons.ts';
import { ID } from './id.ts';
import { downloadReplay, watchReplay } from './open.tsx';
import { ReplayList, ReplaysButton } from './ReplayList.tsx';
import { currentReplay, ReplayBadge, ReplayControls, ReplayPage } from './ReplayPage.tsx';
import { events } from './watching.ts';

const mod = modTools(ID);

/** After a battle: everybody can watch it again, and those who played can keep it. */
const ReplayActions = ({ room, battle }: { room: Room; battle: Battle }) => {
  const id: string | undefined = room.mods.value[ID]?.id, { self } = battle;
  if (!battle.isOver.value || !id) return null;
  return (
    <div class="replay-actions" data-draw={!battle.fighters.winners.length}>
      <Button aria-label={mod.text('watch')} action={() => watchReplay(id, self?.id)}><Icon svg={PLAY_ICON} /><Fit>{mod.text('watchAgain')}</Fit></Button>
      {self && <Button action={() => downloadReplay(id)}><Icon svg={DOWNLOAD_ICON} /><Fit>{mod.text('download')}</Fit></Button>}
    </div>
  );
};

export default {
  events,
  screens: {
    replays: ReplayList,
    // `ModScreen` below shows it, because a battle needs a stage of its own. Without a text, its title is the mode.
    replay: () => null,
  },
  views: [
    after(ResultAction, ReplayActions),
    wrap(ModScreen, (Original) => () => {
      const replay = currentReplay();
      return replay ? <ReplayPage replay={replay} /> : <Original />;
    }),
    wrap(Shell, (Original) => (props) => {
      const replay = currentReplay();
      return replay ? <Original {...props} view="replay-battle" badge={<ReplayBadge replay={replay} />} footer={<ReplayControls replay={replay} />} />
        : <Original {...props} />;
    }),
    wrap(BottomBar, (Original) => ({ children }) => (
      <Original>{page.value.name === 'menu' ? <>{children}<ReplaysButton /></> : children}</Original>
    )),
  ],
} satisfies ClientMod;
