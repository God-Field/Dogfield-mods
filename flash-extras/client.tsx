import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { goBack } from '#modern/app/navigation.ts';
import { BoardView } from '#modern/battle/BoardView.tsx';
import { Button, Fit, after, closeDialog, createRoom, modTools, mode, openDialog, openMode, room, state, useSignal, userName, type Battle, type ClientMod } from '#modern/mods/api.ts';
import type { DuelResult, DuelRound, SpiritRecord } from '#server/flash/accounts.ts';
import { Rooms } from '../_default/open-melee/client.tsx';
import { pages } from './pages.ts';

const mod = modTools('flash-extras'), { text } = mod;
const IMAGES = '/flash/assets/images', REFRESH_MS = 2000, SPIRIT_ROUND = 100;

interface Cave { players: number; charge: number; bonus: number; isOpen: boolean }
interface State {
  coins: number; hasTicket: boolean; canDuel: boolean; canDraw: boolean; bonus: number; round: DuelResult; counts: [number, number, number];
  caves: Cave[]; cave: { players: number } | null; spirit: Record<string, SpiritRecord>;
}
interface Entry { id: number; name: string; about: string; image: string | null; strength: string; price: number }

const percent = (part: number, whole: number, digits: number) => (whole ? 100 * part / whole : 0).toFixed(digits);
const scoreOf = ({ game, win, draw }: DuelResult) => text('score', { win, draw, lose: game - win - draw });
const Coins = ({ count }: { count: number }) => <span class="flash-coins" aria-label={text('coins', { count })}>{count}</span>;
const Ticket = () => <img src={`${IMAGES}/component/coin/duel_ticket.png`} alt={text('ticket')} />;

/** A button that is a picture of the original, with its words. */
const Picture = ({ image, label, ...rest }: { image: string; label: string; action: () => unknown; disabled?: boolean; class?: string }) => {
  const [up, over, down] = ['up', 'over', 'down'].map((look) => `url("${IMAGES}/component${image}_${look}.png")`);
  return <Button {...rest} class={`flash-picture ${rest.class ?? ''}`} aria-label={label} style={{ '--up': up, '--over': over, '--down': down }} />;
};

const Message = ({ children, close }: { children: ComponentChildren; close: () => void }) => (
  <div class="flash-message">{children}<Button class="flash-ok" action={close}>{text('ok')}</Button></div>
);

/** What both modes have in common: the purse, the lottery and the way to the book. */
const Field = ({ name, children }: { name: string; children: (account: State) => ComponentChildren }) => {
  const account = useSignal<State | null>(null);
  const load = () => mod.query('state').then((answer) => { account.value = answer; }, () => {});
  useEffect(() => {
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const draw = async () => {
    const { coins } = await mod.query('draw');
    await load();
    openDialog({ label: text('lotteryResult'), content: () => <Message close={closeDialog}><b>{text('lotteryResult')}</b>{coins ? <Coins count={coins} /> : <Ticket />}</Message> });
  };
  if (!account.value) return null;
  const { coins, hasTicket, canDraw } = account.value;
  return (
    <section class="flash-field" data-name={name}>
      <div class="flash-purse">{hasTicket && <Ticket />}<Coins count={coins} /></div>
      {children(account.value)}
      <div class="flash-extras">
        <Picture class="flash-lottery" image="_en/offline/entrance/lottery_button" label={text('lottery')} disabled={!canDraw} action={draw} />
        <Picture class="flash-to-book" image="_en/offline/entrance/book_button" label={text('book')} action={() => mod.open('book')} />
      </div>
    </section>
  );
};

const FreeFight = () => {
  const visitors = useSignal<string[]>([]);
  const list = async () => {
    const answer = await mod.query('rooms', userName.value);
    visitors.value = answer.visitors;
    return answer;
  };
  return <Rooms list={list}><aside class="flash-visitors"><b>{text('players', { count: visitors.value.length })}</b>{visitors.value.map((name, index) => <Fit key={index}>{name}</Fit>)}</aside></Rooms>;
};

const Duel = () => <Field name="duel">{({ hasTicket, canDuel, bonus, round, counts }) => <>
  <dl class="flash-box"><dt>{text('charge')}</dt><dd>{hasTicket ? <Ticket /> : <Coins count={50} />}</dd><dt>{text('bonus')}</dt><dd><Coins count={50} /></dd></dl>
  <dl class="flash-box"><dt>{text('currentResult')}</dt><dd>{scoreOf(round)}</dd><dt>{text('scoreBonus')}</dt><dd><Coins count={bonus} /></dd></dl>
  <div class="flash-band">
    <Picture class="flash-enter" image="_en/duel/entry_button" label={text('enter')} disabled={!canDuel} action={() => createRoom(mode.value!, undefined, state.language)} />
  </div>
  {['playing', 'waiting', 'others'].map((key, index) => <p key={key} class="flash-count"><span>{text(key)}</span><span>{text('players', { count: counts[index] })}</span></p>)}
  <Picture class="flash-records" image="_en/duel/result_button" label={text('records')} action={() => mod.open('records')} />
</>}</Field>;

const Spirit = () => <Field name="spirit">{({ caves, cave, coins, spirit }) => <div class="flash-caves">
  {caves.map(({ players, charge, bonus, isOpen }) => {
    const { game, score, best } = spirit[players] ?? { game: 0, score: 0, best: 0 };
    const enter = async () => openMode(mode.value, (await mod.query('enter', { name: userName.value, players })).roomId);
    return (
      <article key={players} class="flash-cave">
        <h2>{text('cave', { players })}</h2>
        <dl><dt>{text('charge')}</dt><dd><Coins count={charge} /></dd><dt>{text('bonus')}</dt><dd><Coins count={bonus} /></dd></dl>
        <Picture image="_en/spirit/entry_button" label={text('enter')} disabled={cave ? cave.players !== players : !isOpen || coins < charge} action={enter} />
        <h3>{text('result')}</h3>
        <dl><dt>{text('rate')}</dt><dd>{percent(score, game * players, 1)}<small>%</small></dd><dt>{text('bead')}</dt><dd>{score}</dd></dl>
        <small>{text('gameCount', { count: game })}</small>
        <h3>{text('best')}</h3>
        <dl><dt>{text('rate')}</dt><dd>{best > 0 && percent(best, SPIRIT_ROUND * players, 1)}<small>%</small></dd><dt>{text('bead')}</dt><dd>{best || ''}</dd></dl>
      </article>
    );
  })}
</div>}</Field>;

const kinds = ['weapons', 'armor', 'miracles', 'sundries', 'guardians', 'none', 'fire', 'water', 'wood', 'stone', 'light', 'darkness', 'poverty', 'disease', 'suicide'];
type Deaths = Record<string, number>;

const Records = () => {
  const years = useSignal<Record<string, { result: DuelResult; rounds: DuelRound[]; beat?: Deaths; die?: Deaths }>>({}), chosen = useSignal(String(new Date().getUTCFullYear()));
  useEffect(() => { void mod.playerData().then((account) => { years.value = account.years ?? {}; }); }, []);
  const { result, rounds, beat = {}, die = {} } = years.value[chosen.value] ?? { result: { game: 0, win: 0, draw: 0 }, rounds: [] }, { game, win, draw } = result;
  return (
    <section class="flash-results">
      <h2>{text('result')}</h2>
      <nav>{[...new Set([...Object.keys(years.value), chosen.value])].sort().map((year) =>
        <Button key={year} aria-pressed={year === chosen.value} action={() => { chosen.value = year; }}>{year}</Button>)}</nav>
      <dl>
        <dt>{text('games')}</dt><dd>{game}</dd><dt>{text('bead')}</dt><dd>{2 * win + draw}</dd><dt>{text('result')}</dt><dd>{scoreOf(result)}</dd>
        <dt>{text('winRate')}</dt><dd>{percent(win, game, 2)}%</dd><dt>{text('drawRate')}</dt><dd>{percent(draw, game, 2)}%</dd>
      </dl>
      <table class="flash-deaths">
        <thead><tr><th /><th colSpan={2}>{text('beat')}</th><th colSpan={2}>{text('die')}</th></tr></thead>
        <tbody>{kinds.map((kind) => <tr key={kind} data-kind={kind}><th>{text(`kind.${kind}`)}</th>
          {[beat, die].flatMap(({ [kind]: count = 0 }, index) => [<td key={index}>{count}</td>, <td key={`${index}%`}>{percent(count, game, 2)}%</td>])}</tr>)}</tbody>
      </table>
      <table class="flash-rounds">
        <thead><tr><th>{text('roundResult')}</th><th>{text('bead')}</th><th>{text('date')}</th></tr></thead>
        <tbody>{rounds.map((round, index) => <tr key={index}><td>{scoreOf(round)}</td><td>{2 * round.win + round.draw}</td><td>{round.date}</td></tr>)}</tbody>
      </table>
    </section>
  );
};

const CardPicture = ({ entry: { image, name } }: { entry: Entry }) => image ? <img src={`${IMAGES}/card/${image}.png`} alt="" /> : <span class="flash-lost">{name}</span>;

const Book = () => {
  const book = useSignal<{ beads: number; count: number; cost: number; found: Entry[] } | null>(null), page = useSignal(0), shown = useSignal<number | null>(null);
  const load = () => mod.query('book').then((answer) => { book.value = answer; });
  useEffect(() => { void load(); }, []);
  if (!book.value) return null;
  const { beads, count, cost, found } = book.value, entries = new Map(found.map((entry) => [entry.id, entry]));
  const entry = entries.get(shown.value ?? -1);
  const open = (next: number) => { page.value = next; shown.value = null; };
  const unlock = async () => {
    const { id } = await mod.query('unlock');
    await load();
    shown.value = id;
  };
  return (
    <section class="flash-book">
      <h2>{text('book')}</h2>
      <Picture class="flash-close" image="/offline/book/close_button" label={text('ok')} action={goBack} />
      <p class="flash-found"><span>{text('achievement')}</span>{found.length} / {count}</p>
      <div class="flash-entry">{entry && <>
        <CardPicture entry={entry} /><b><Fit>{entry.name}</Fit></b><small>{entry.strength}</small>{entry.price > 0 && <i>¥ {entry.price}</i>}
        <p>{entry.about || entry.name}</p>
      </>}</div>
      <nav>{[...Array(pages.length + 1).keys()].map((index) => {
        const image = `${IMAGES}/component_en/offline/book/tab/${index}_${index === page.value ? 'selected_disabled' : 'up'}.png`;
        return <Button key={index} aria-label={index ? text('page', { page: index }) : text('book')} aria-pressed={index === page.value} action={() => open(index)}><img src={image} alt="" /></Button>;
      })}</nav>
      <div class="flash-page" style={{ backgroundImage: `url("${IMAGES}/component/offline/book/page/${page.value}.jpg")` }}>
        {page.value === 0 ? <div class="flash-unlock">
          <div>{entry && <CardPicture entry={entry} />}</div>
          <Picture image="_en/offline/book/element_add_button" label={text('draw', { cost })} disabled={beads < cost || found.length === count} action={unlock} />
          <b>{text('beads', { count: beads })}</b>
        </div> : pages[page.value - 1].flatMap((row, y) => row.map((id, x) => {
          const known = id === null ? undefined : entries.get(id);
          return known && <Button key={id} class="flash-known" aria-label={known.name} style={{ gridArea: `${y + 1} / ${x + 1}` }} onMouseOver={() => { shown.value = id; }}
            action={() => { shown.value = id; }}><CardPicture entry={known} /></Button>;
        }))}
      </div>
    </section>
  );
};

/** What the winner gets, once the battle has shown who that is. */
const Reward = ({ battle }: { battle: Battle }) => {
  const isClosed = useSignal(false), reward = room.value?.mods.value['flash-extras']?.rewards?.[battle.self?.id ?? 0];
  if (!reward || isClosed.value || !battle.board.ending.value) return null;
  return <Message close={() => { isClosed.value = true; }}><b>{text('bonus')}</b><Coins count={reward.coins} /><span>{text('beads', { count: reward.beads })}</span></Message>;
};

export default {
  screens: { 'flash-free-fight': FreeFight, 'flash-duel': Duel, 'flash-spirit': Spirit, records: Records, book: Book },
  views: [after(BoardView, Reward)],
} satisfies ClientMod;
