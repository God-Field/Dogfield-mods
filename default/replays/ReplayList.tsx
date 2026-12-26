import { useEffect, useRef } from 'preact/hooks';
import { TeamIcon } from '#modern/design/teams.tsx';
import { Button, Fit, Icon, modTools, signal } from '#modern/mods/api.ts';
import { icons, state } from '#modern/platform.ts';
import { parseTeam } from '#src/domain/decode.ts';
import { DOWNLOAD_ICON } from './icons.ts';
import { ID } from './id.ts';
import { downloadReplay, openReplayFile, watchReplay } from './open.tsx';
import type { ReplaySummary } from './store.ts';

const mod = modTools(ID);

/** `seat` is the number of the player that the user of this browser was. */
type Row = ReplaySummary & { seat?: number };
interface List { rows: readonly Row[]; hasMore: boolean; status: 'loading' | 'ready' | 'failed' }

const onlyMine = signal(false);
/** It stays while a replay is on screen, so that Back returns to the same place in the list. */
const list = signal<List | null>(null);
let request = 0;

async function load(isMore = false): Promise<void> {
  const run = ++request, rows = isMore ? list.peek()!.rows : [];
  list.value = { rows, hasMore: false, status: 'loading' };
  let next: List;
  try {
    const page = await mod.query<{ replays: Row[]; hasMore: boolean }>('list', { before: rows.at(-1)?.id, mine: onlyMine.peek() });
    next = { rows: [...rows, ...page.replays], hasMore: page.hasMore, status: 'ready' };
  } catch (error) {
    console.error(error);
    next = { rows, hasMore: rows.length > 0, status: 'failed' };
  }
  if (run === request) list.value = next;
}

/** In the bottom bar of the menu. */
export const ReplaysButton = () => (
  <Button class="bar-button to-replays" aria-label={mod.text('replays')} action={() => {
    list.value = null;
    mod.open('replays');
  }}><span class="bar-button-face"><Icon svg={icons.HISTORY_ICON} /><Fit class="bar-button-label">{mod.text('replays')}</Fit></span></Button>
);

const ReplayRow = ({ replay: { id, mode, endedAt, gf, players, seat } }: { replay: Row }) => {
  const date = new Date(endedAt).toLocaleString(state.language.getLanguageCode() ?? undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <li class="replay-row">
      <Button class="replay-watch" action={() => watchReplay(id, seat)}>
        <span class="replay-about"><b>{state.translations.getModeNamesText(mode) || mode}</b><span>{date}</span><span>G.F. {gf}</span></span>
        <span class="replay-players">{players.map(({ name, team = 0, won, isBot }, index) => (
          <span key={index} data-won={won} data-bot={isBot}><TeamIcon team={parseTeam(team)} />{name}</span>
        ))}</span>
      </Button>
      {seat !== undefined && <Button class="replay-download" aria-label={mod.text('download')} action={() => downloadReplay(id)}><Icon svg={DOWNLOAD_ICON} /></Button>}
    </li>
  );
};

export const ReplayList = () => {
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!list.peek()) void load(); }, []);
  const { rows, hasMore, status } = list.value ?? { rows: [], hasMore: false, status: 'loading' };
  const choose = (mine: boolean) => {
    onlyMine.value = mine;
    void load();
  };
  return (
    <section class="replays">
      <div class="replays-tools">
        {[false, true].map((mine) => (
          <Button key={String(mine)} aria-pressed={onlyMine.value === mine} action={() => choose(mine)}>{mod.text(mine ? 'myGames' : 'allGames')}</Button>
        ))}
        <Button class="replays-open" action={() => picker.current!.click()}>{mod.text('openFile')}</Button>
        <input ref={picker} type="file" accept=".json,application/json" hidden onChange={(event) => {
          const field = event.currentTarget, file = field.files?.[0];
          // The same file can be chosen again.
          field.value = '';
          if (file) void openReplayFile(file);
        }} />
      </div>
      <ul class="replays-list">
        {rows.map((replay) => <ReplayRow key={replay.id} replay={replay} />)}
        {status !== 'ready' && <li class="replays-note">{status === 'loading' ? '...' : mod.text('listFailed')}</li>}
        {status === 'ready' && !rows.length && <li class="replays-note">{mod.text('none')}</li>}
        {hasMore && <li><Button class="replays-more" action={() => load(true)}>{mod.text('more')}</Button></li>}
      </ul>
    </section>
  );
};
