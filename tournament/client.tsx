import { useEffect, useState } from 'preact/hooks';
import { BattlePage, ResultAction } from '#modern/battle/BattlePage.tsx';
import { handleBack } from '#modern/app/navigation.ts';
import { Button, Fit, Stage, computed, effect, modTools, ms, openMode, playSound, room, signal, sounds, untracked, wrap, type ClientMod } from '#modern/mods/api.ts';
import { callCloudFunction, firestoreDocument, getFirebaseUserId, roomAction, subscribeToFirestoreDocument, toInteropObject } from '#modern/platform.ts';
import { Lobby } from '#modern/rooms/Lobby.tsx';
import { championOf, currentRound, waitsForAnother, type Cup, type Match } from './cup.ts';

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

/** How far the clock of the server is ahead. */
let ahead = 0;
effect(() => {
  const asked = Date.now();
  if (hub.value) void mod.query('time').then(({ now }) => { ahead = now - (asked + Date.now()) / 2; }, () => {});
});

const playsIn = ({ entrants }: Cup, { players }: Match) => players.some((player) => player !== null && entrants[player].userId === getFirebaseUserId());

function open(roomId: string): void {
  const last = room.peek(), battle = last?.battle.peek();
  const stays = !isGame.peek() || battle?.self && !battle.isOver.peek();
  openMode(last!.mode, roomId);
  if (!stays) void callCloudFunction(roomAction.leaveRoom, new Map([['mode', MODE], ['roomId', last!.id]])).catch(() => {});
}

let overAt = 0;
effect(() => { if (inTournament.value?.battle.value?.isOver.value) overAt = Date.now(); });
/** The own game opens by itself, but only once. For that one and those of others there is the bracket to press. */
const opened = new Set<string>();
effect(() => {
  const current = inTournament.value, all = cup.value, battle = current?.battle.value;
  const next = all && currentRound(all)?.find((match) => match.isPlaying && playsIn(all, match))?.roomId;
  if (!current || !next || opened.has(next)) return;
  if (next === current.id) return void opened.add(next);
  if (battle?.self && !battle.isOver.value) return;
  const timer = setTimeout(() => { opened.add(next); open(next); }, battle?.self ? Math.max(0, overAt + END_MS - Date.now()) : 0);
  return () => clearTimeout(timer);
});
// Nobody owns the room of a game.
effect(() => { if (isGame.value) Object.defineProperty(inTournament.value, 'isOwner', { value: false }); });

const roundName = (matches: number) => mod.text(({ 1: 'final', 2: 'semiFinals', 4: 'quarterFinals' } as Record<number, string>)[matches] ?? 'firstRound');

/** When the next game starts: the own one, or for whoever has none the first one. */
const NextGame = ({ all, onlyOwn }: { all: Cup; onlyOwn?: boolean }) => {
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  const round = currentRound(all) ?? [], open = round.filter(({ winner }) => winner === undefined), own = open.find((match) => playsIn(all, match));
  if (own?.isPlaying || !own && onlyOwn) return null;
  if (own && waitsForAnother(all, round, own)) return <div class="cup-panel"><Fit>{mod.text('after')}</Fit><strong><Fit>{mod.text('otherSemiFinal')}</Fit></strong></div>;
  const starts = (own ? [own] : open.filter((match) => !match.isPlaying && !waitsForAnother(all, round, match))).map(({ startsAt }) => startsAt);
  if (starts.length === 0) return null;
  const seconds = Math.max(0, Math.round((Math.min(...starts) - now - ahead) / 1000));
  return <div class="cup-panel" role="timer"><Fit>{mod.text(own ? 'yourGame' : 'nextGame')}</Fit><strong>{seconds}</strong></div>;
};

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
      <section class="cup" style={{ '--rounds': all.rounds.length }}>
        {champion ? <div class="cup-panel"><Fit>{mod.text('champion')}</Fit><strong><Fit>{champion.name}</Fit></strong></div> : <NextGame all={all} />}
        {champion && room.value?.isOwner && <Button class="main-action" action={() => mod.action('again')}><Fit>{mod.text('again')}</Fit></Button>}
        {all.rounds.map((round, index) => (
          <div key={round.length} class="cup-round" style={{ '--column': index + 1 }} data-current={round === currentRound(all)}>
            <strong><Fit>{roundName(round.length)}</Fit></strong>
            <div>{round.map((match, index) => <MatchBox key={index} all={all} match={match} />)}</div>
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
    wrap(ResultAction, (Original) => (props) => !isGame.value ? <Original {...props} /> : props.battle.isOver.value && <>
      <Button class="main-action reset-button" action={() => open(hub.peek()!)}><Fit>{mod.text('bracket')}</Fit></Button>
      {cup.value && <NextGame all={cup.value} onlyOwn />}
    </>),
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
