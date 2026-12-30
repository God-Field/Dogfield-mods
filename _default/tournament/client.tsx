import { useEffect, useState } from 'preact/hooks';
import { BattlePage, ResultAction } from '#modern/battle/BattlePage.tsx';
import { handleBack } from '#modern/app/navigation.ts';
import { bibleOpen, dialog } from '#modern/app/store.ts';
import type { Chat } from '#modern/chat/chat.ts';
import { BarButton, Button, Fit, Stage, closeDialog, computed, effect, modTools, ms, openDialog, openMode, playSound, room, signal, sounds, untracked, wrap, type ClientMod } from '#modern/mods/api.ts';
import { callCloudFunction, ChatMessage, firestoreDocument, getFirebaseUserId, icons, roomAction, subscribeToFirestoreDocument, toInteropObject } from '#modern/platform.ts';
import { Lobby } from '#modern/rooms/Lobby.tsx';
import { championOf, currentRound, isReady, sideOf, waitingIn, type Cup, type Match } from './cup.ts';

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
  const id = hub.value, current = inTournament.value;
  const show = (mods: { tournament?: Cup } | null) => { cup.value = mods?.tournament?.rounds ? mods.tournament : null; };
  if (!id) return void (cup.value = null);
  // That room is on screen, and knows already.
  if (current?.id === id) return show(current.mods.value);
  return subscribeToFirestoreDocument(firestoreDocument.room(MODE, id), (data) => show(toInteropObject(data.get('mods')) as { tournament?: Cup } | null));
});

/** How far the clock of the server is ahead. */
let ahead = 0;
effect(() => {
  const asked = Date.now();
  // The server read its clock at some time between the question and the answer. Only what does not fit that is corrected.
  if (hub.value) void mod.query('time').then(({ now }) => { ahead = Math.min(Math.max(ahead, now - Date.now()), now - asked); }, () => {});
});

const playsIn = ({ entrants }: Cup, { players }: Match) => players.some((player) => player !== null && entrants[player].userId === getFirebaseUserId());

function open(roomId: string): void {
  const last = room.peek(), battle = last?.battle.peek();
  const stays = !isGame.peek() || battle?.self && !battle.isOver.peek();
  openMode(last!.mode, roomId);
  if (!stays) void callCloudFunction(roomAction.leaveRoom, new Map([['mode', MODE], ['roomId', last!.id]])).catch(() => {});
}

/** The chat goes on in the next room, with what was said and what somebody was writing. */
let chat: Chat | null = null;
effect(() => {
  const last = chat, next = chat = inTournament.value?.chat ?? null;
  if (!last || !next || last === next) return;
  untracked(() => {
    next.log.value = last.log.value.map((entry, index, { length }) => ({ ...entry, id: index - length }));
    next.draft.value = last.draft.value;
    next.isHidden.value = last.isHidden.value;
    next.group.value = last.group.value;
    next.toTeam.value = last.toTeam.value;
  });
});
/** Contestants can also talk among themselves, and so can those who watch. */
const side = computed(() => cup.value && sideOf(cup.value, getFirebaseUserId()));
effect(() => {
  const current = inTournament.value?.chat;
  if (!current) return;
  const group = side.value ? { label: mod.text(side.value), send: (text: string) => mod.action('whisper', text).catch(() => {}) } : null;
  untracked(() => {
    current.group.value = group;
    current.refreshAudience();
  });
});
effect(() => {
  if (!side.value) return;
  // The first answer is the last message, which may be an old one.
  let last: string | null | undefined;
  return subscribeToFirestoreDocument(`playerData/${MODE}/${getFirebaseUserId()}`, (data) => {
    const { message } = (toInteropObject(data) ?? {}) as { message?: { id: string; userId: string; name: string; text: string } };
    const isNew = last !== undefined && !!message && message.id !== last;
    last = message?.id ?? null;
    if (isNew) untracked(() => chat?.receive(new ChatMessage(message.userId, message.text, message.name, true)));
  });
});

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

/** The next game of this player, while it only waits for its time. */
const ownWaiting = computed(() => cup.value && waitingIn(cup.value).find((match) => playsIn(cup.value!, match)));

const ReadyButton = ({ class: name = '' }: { class?: string }) => {
  const all = cup.value, match = ownWaiting.value;
  if (!all || !match) return null;
  const own = match.players.find((player) => all.entrants[player!].userId === getFirebaseUserId())!;
  return (
    <Button class={`main-action cup-ready ${name}`} disabled={isReady(all, match, own)} action={() => {
      overAt = 0;
      return mod.action('ready');
    }}><Fit>{mod.text('ready')}</Fit></Button>
  );
};

/** When the next game starts: the own one, or for whoever has none the first one. */
const NextGame = ({ all, onlyOwn }: { all: Cup; onlyOwn?: boolean }) => {
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  const round = currentRound(all) ?? [], waiting = waitingIn(all), own = ownWaiting.value;
  if (round.some((match) => match.isPlaying && playsIn(all, match)) || onlyOwn && side.value !== 'contestants') return null;
  if (!own && side.value === 'contestants') {
    return <div class="cup-panel"><Fit>{mod.text('after')}</Fit><strong><Fit>{mod.text(round.length === 2 ? 'otherSemiFinal' : 'otherGames')}</Fit></strong></div>;
  }
  if (waiting.length === 0) return null;
  const seconds = Math.max(0, Math.round((Math.min(...(own ? [own] : waiting).map(({ startsAt }) => startsAt)) - now - ahead) / 1000));
  const other = own?.players.find((player) => all.entrants[player!].userId !== getFirebaseUserId());
  const { userId, name } = all.entrants[other!] ?? {};
  return (
    <div class="cup-panel" role="timer">
      <Fit>{mod.text(own ? 'yourGame' : 'nextGame')}</Fit><strong>{seconds}</strong>
      {own && userId && <Fit class="cup-other">{mod.text(isReady(all, own, other!) ? 'isReady' : 'waitsFor', { name })}</Fit>}
    </div>
  );
};

const MatchBox = ({ all, match, isFixed }: { all: Cup; match: Match; isFixed?: boolean }) => {
  const { players, wins, winner, isPlaying, roomId } = match, isBye = winner !== undefined && players.includes(null);
  return (
    <Button class="cup-match" data-playing={!!isPlaying} data-bye={isBye} disabled={!isPlaying || isFixed} action={() => open(roomId!)}>
      {players.map((player, index) => (
        <span key={index} class="cup-player" data-result={winner === undefined ? 'open' : winner === index ? 'won' : 'lost'}
          data-own={player !== null && all.entrants[player].userId === getFirebaseUserId()}>
          <Fit>{player === null ? '' : all.entrants[player].name}</Fit>
          {!isBye && player !== null && <b>{wins[index]}</b>}
        </span>
      ))}
      {isPlaying && <Fit class="cup-label">{mod.text(isFixed ? 'now' : playsIn(all, match) ? 'play' : 'watch')}</Fit>}
    </Button>
  );
};

/** With `isFixed` it only shows how things stand. */
const Bracket = ({ all, isFixed }: { all: Cup; isFixed?: boolean }) => {
  const champion = championOf(all);
  return (
    <section class="cup" style={{ '--rounds': all.rounds.length }}>
      {champion ? <div class="cup-panel"><Fit>{mod.text('champion')}</Fit><strong><Fit>{champion.name}</Fit></strong></div> : <NextGame all={all} />}
      {!isFixed && <ReadyButton />}
      {champion && !isFixed && room.value?.isOwner && <Button class="main-action" action={() => mod.action('again')}><Fit>{mod.text('again')}</Fit></Button>}
      {all.rounds.map((round, index) => (
        <div key={round.length} class="cup-round" style={{ '--column': index + 1 }} data-current={round === currentRound(all)}>
          <strong><Fit>{roundName(round.length)}</Fit></strong>
          <div>{round.map((match, index) => <MatchBox key={index} all={all} match={match} isFixed={isFixed} />)}</div>
        </div>
      ))}
    </section>
  );
};

/** During a game, over it. */
const Overview = () => <section class="cup-overview" role="dialog" aria-label={mod.text('bracket')}>{cup.value && <Bracket all={cup.value} isFixed />}</section>;
const OverviewButton = () => isGame.value && cup.value && (
  <BarButton class="to-cup" label={mod.text('bracket')} icon={icons.RANKING_ICON} action={() => {
    playSound(sounds.click);
    const isOpen = dialog.value?.content === Overview && !bibleOpen.value;
    bibleOpen.value = false;
    if (isOpen) closeDialog();
    else openDialog({ label: mod.text('bracket'), keepUnderBible: true, content: Overview });
  }} />
);

export default {
  barButtons: [OverviewButton],
  views: [
    wrap(Lobby, (Original) => (props) => cup.value ? <Stage><Bracket all={cup.value} /></Stage> : <Original {...props} />),
    // Back shows the bracket, and the game goes on.
    wrap(BattlePage, (Original) => (props) => {
      useEffect(() => isGame.value ? handleBack(() => { open(hub.peek()!); return true; }) : undefined, [props.battle, isGame.value]);
      return <Original {...props} />;
    }),
    wrap(ResultAction, (Original) => (props) => !isGame.value ? <Original {...props} /> : props.battle.isOver.value && <>
      <ReadyButton class="reset-button" />
      <Button class="main-action reset-button to-hub" action={() => open(hub.peek()!)}><Fit>{mod.text('bracket')}</Fit></Button>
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
