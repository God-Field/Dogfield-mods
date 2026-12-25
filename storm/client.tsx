import { CommandView } from '../../modern/src/battle/CommandViews';
import { Button, Fit, Stage, after, modTools, mode, ms, playSound, room, sounds, useSignal, wrap, type Battle, type ClientMod } from '../../modern/src/mods/api';
import { Matching } from '../../modern/src/rooms/Duel';
import { useEffect } from 'preact/hooks';

const mod = modTools('storm');

/** A button next to the command, on the first turn of the own player in a Thunderstorm. */
const CallButton = ({ battle }: { battle: Battle }) => {
  const wasUsed = useSignal(false);
  if (mode.value?.key !== 'thunderstorm' || battle.command.phase.value !== 'attack' || wasUsed.value) return null;
  return (
    <Button class="storm-call framed" action={async () => {
      wasUsed.value = true;
      await mod.action('call');
    }}><Fit>{mod.text('call')}</Fit></Button>
  );
};

/** Who waits for a Storm Royale. */
const Waiting = () => (
  <Stage unscaled>
    <section class="storm-waiting">
      <Fit>{mod.text('waiting', { count: room.value?.users.value.length, players: 3 })}</Fit>
      {room.value?.users.value.map(({ userId, displayName }) => <Fit key={userId}>{displayName}</Fit>)}
    </section>
  </Stage>
);

/** A page of the Bible with what server.ts saved in `onGameOver`. */
const Records = () => {
  const wins = useSignal(0);
  useEffect(() => { void mod.playerData().then((data) => { wins.value = data.wins ?? 0; }); }, []);
  return <div class="bible-scroll bible-explanations"><div class="bible-note storm-wins">{mod.text('wins', { count: wins.value })}</div></div>;
};

export default {
  views: [
    after(CommandView, CallButton),
    wrap(Matching, (Original) => (props) => props.mode.key === 'storm-royale' ? <Waiting /> : <Original {...props} />),
  ],
  events: {
    'storm:strike': (_, { board, effects }) => {
      playSound(sounds.devilToDealDamage1);
      return effects.picture(<div class="storm-strike" data-side={board.affectedSide}><Fit>{mod.text('strike')}</Fit></div>, ms.long);
    },
  },
  bible: { records: Records },
} satisfies ClientMod;
