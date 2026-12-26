import { useEffect } from 'preact/hooks';
import { BattlePage, ResultAction } from '#modern/battle/BattlePage.tsx';
import { handleBack } from '#modern/app/navigation.ts';
import { Button, Fit, Stage, computed, effect, modTools, ms, openMode, playSound, room, signal, sounds, untracked, wrap, type ClientMod } from '#modern/mods/api.ts';
import { callCloudFunction, firestoreDocument, getFirebaseUserId, roomAction, subscribeToFirestoreDocument, toInteropObject } from '#modern/platform.ts';
import { Lobby } from '#modern/rooms/Lobby.tsx';
import { championOf, currentRound, isForEverybody, type Cup, type Match } from './cup.ts';

const mod = modTools('tournament');
const MODE = 'tournament';
/** How long everybody sees the end of a game before the next one opens. */
const END_MS = 4000;

const inTournament = computed(() => room.value?.mode.key === MODE ? room.value : null);
const isGame = computed(() => !!inTournament.value?.mods.value.tournament?.hub);

/** The room where people signed up, also during a game. */
const hub = signal<string | null>(null);
effect(() => {
  const current = inTournament.value;
  if (!current) hub.value = null;
  else if (current.users.value.length > 0) hub.value = current.mods.value.tournament?.hub ?? current.id;
});
const cup = signal<Cup | null>(null);
effect(() => {
  const id = hub.value;
  if (!id) return void (cup.value = null);
  return subscribeToFirestoreDocument(firestoreDocument.room(MODE, id), (data) => {
    const saved = (toInteropObject(data.get('mods')) as { tournament?: Cup } | null)?.tournament;
    cup.value = saved?.rounds ? saved : null;
  });
});

const playsIn = ({ entrants }: Cup, { players }: Match) => players.some((player) => player !== null && entrants[player].userId === getFirebaseUserId());

function open(roomId: string): void {
  const last = room.peek(), battle = last?.battle.peek();
  const stays = !isGame.peek() || battle?.self && !battle.isOver.peek();
  openMode(last!.mode, roomId);
  if (!stays) void callCloudFunction(roomAction.leaveRoom, new Map([['mode', MODE], ['roomId', last!.id]])).catch(() => {});
}

/** The own game opens by itself, and so does one for everybody, but only once. After that there is the bracket to press. */
const opened = new Set<string>();
effect(() => {
  const current = inTournament.value, all = cup.value, battle = current?.battle.value;
  const round = all && currentRound(all), playing = round?.filter(({ isPlaying }) => isPlaying) ?? [];
  if (!current || !all || !round) return;
  const own = playing.find((match) => playsIn(all, match)), match = own ?? (isForEverybody(round) ? playing[0] : undefined), next = match?.roomId;
  if (!next || opened.has(next)) return;
  if (next === current.id) return void opened.add(next);
  if (battle && !battle.isOver.value && (battle.self || !own)) return;
  const timer = setTimeout(() => { opened.add(next); open(next); }, battle?.isOver.value ? END_MS : 0);
  return () => clearTimeout(timer);
});
// Nobody owns the room of a game.
effect(() => { if (isGame.value) Object.defineProperty(inTournament.value, 'isOwner', { value: false }); });

const roundName = (matches: number) => mod.text(({ 1: 'final', 2: 'semiFinals', 4: 'quarterFinals' } as Record<number, string>)[matches] ?? 'firstRound');

const MatchBox = ({ all, match }: { all: Cup; match: Match }) => {
  const { players, wins, winner, isPlaying, roomId } = match, isBye = winner !== undefined && players.includes(null);
  return (
    <Button class="cup-match" data-playing={!!isPlaying} data-bye={isBye} disabled={!isPlaying} action={() => open(roomId!)}>
      {players.map((player, index) => (
        <span key={index} class="cup-player" data-result={winner === undefined ? 'open' : winner === index ? 'won' : 'lost'}
          data-own={player !== null && all.entrants[player].userId === getFirebaseUserId()}>
          <Fit>{player === null ? '' : all.entrants[player].name}</Fit>
          {!isBye && player !== null && <b>{wins[index]}</b>}
        </span>
      ))}
      {isPlaying && <Fit class="cup-label">{mod.text(playsIn(all, match) ? 'play' : 'watch')}</Fit>}
    </Button>
  );
};

const Bracket = ({ all }: { all: Cup }) => {
  const champion = championOf(all);
  return (
    <Stage page="lobby">
      <section class="cup">
        {all.rounds.map((round) => (
          <div key={round.length} class="cup-round" data-current={round === currentRound(all)}>
            <strong><Fit>{roundName(round.length)}</Fit></strong>
            <div>{round.map((match, index) => <MatchBox key={index} all={all} match={match} />)}</div>
            {champion && round.length === 1 && <>
              <div class="cup-champion"><Fit>{mod.text('champion')}</Fit><strong><Fit>{champion.name}</Fit></strong></div>
              {room.value?.isOwner && <Button class="main-action" action={() => mod.action('again')}><Fit>{mod.text('again')}</Fit></Button>}
            </>}
          </div>
        ))}
      </section>
    </Stage>
  );
};

export default {
  views: [
    wrap(Lobby, (Original) => (props) => cup.value ? <Bracket all={cup.value} /> : <Original {...props} />),
    // Back shows the bracket, and the game goes on.
    wrap(BattlePage, (Original) => (props) => {
      useEffect(() => isGame.value ? handleBack(() => { open(hub.peek()!); return true; }) : undefined, [props.battle, isGame.value]);
      return <Original {...props} />;
    }),
    wrap(ResultAction, (Original) => (props) => !isGame.value ? <Original {...props} /> : props.battle.isOver.value && (
      <Button class="main-action reset-button" action={() => open(hub.peek()!)}><Fit>{mod.text('bracket')}</Fit></Button>
    )),
  ],
  events: {
    'tournament:game': ({ data }, { effects }) => {
      const wins = toInteropObject(data.get('wins')) as number[], names = toInteropObject(data.get('names')) as string[];
      playSound(sounds.startGame);
      return effects.picture(
        <div class="cup-banner">
          <Fit>{roundName(2 ** (Number(data.get('round')) - 1))}</Fit>
          <Fit>{names[0]} <b>{wins[0]}</b> : <b>{wins[1]}</b> {names[1]}</Fit>
          {data.get('isSwitched') === true && <Fit>{mod.text('switched')}</Fit>}
        </div>, ms.message);
    },
  },
} satisfies ClientMod;
