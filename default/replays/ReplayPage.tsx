import { useLayoutEffect } from 'preact/hooks';
import { BattleBackdrops, DoomCounter } from '#modern/battle/BattlePage.tsx';
import { BoardView } from '#modern/battle/BoardView.tsx';
import { compactVars } from '#modern/battle/compact.ts';
import { EffectsView } from '#modern/battle/EffectsView.tsx';
import { HandView, TradeCard } from '#modern/battle/HandView.tsx';
import { preview } from '#modern/battle/preview.tsx';
import { rosterTable, RosterView } from '#modern/battle/RosterView.tsx';
import { screenImage } from '#modern/design/artwork.ts';
import { isCompact } from '#modern/design/layout.ts';
import { Button, Icon, modTools, page, Stage } from '#modern/mods/api.ts';
import { NEXT_ICON, PAUSE_ICON, PLAY_ICON, PREVIOUS_ICON } from './icons.ts';
import { ID } from './id.ts';
import { speeds, type Replay } from './replay.ts';

const mod = modTools(ID);

/** The replay on screen. */
export function currentReplay(): Replay | null {
  const current = page.value;
  return current.name === 'mod' && current.mod === ID && current.screen === 'replay' ? (current.props as { replay: Replay }).replay : null;
}

/** The page of a battle, without what somebody who plays needs. */
export const ReplayPage = ({ replay }: { replay: Replay }) => {
  // Before anything is painted, because the rules of the recording come with it.
  useLayoutEffect(() => {
    rosterTable.value = 'stats';
    preview.value = null;
    replay.open();
    return () => replay.close();
  }, [replay]);
  const battle = replay.battle.value;
  return <>
    <div class="backdrop" style={{ backgroundImage: `url(${screenImage('room')})` }} />
    <BattleBackdrops battle={battle} />
    <Stage class="battle" page="battle" vars={isCompact.value ? compactVars(battle.fighters.all.length) : undefined}>
      <div class="battle-arena">
        <BoardView battle={battle} />
        <EffectsView battle={battle} />
      </div>
      {battle.hasStarted.value && <div class="battle-lower">
        <HandView battle={battle} />
        <RosterView battle={battle} />
      </div>}
      <TradeCard battle={battle} />
      {preview.value && <div class="battle-preview">{preview.value}</div>}
    </Stage>
  </>;
};

/** In the top bar. */
export const ReplayBadge = ({ replay }: { replay: Replay }) => <DoomCounter battle={replay.battle.value} />;

/** In the bottom bar. */
export const ReplayControls = ({ replay }: { replay: Replay }) => {
  const { isPlaying, position, speed, viewer, end, players } = replay;
  const nextSpeed = speeds[(speeds.findIndex((value) => value === speed.value) + 1) % speeds.length];
  return (
    <div class="replay-controls">
      <Button aria-label={mod.text('previousTurn')} disabled={position.value < 0} action={() => replay.step(-1)}><Icon svg={PREVIOUS_ICON} /></Button>
      <Button aria-label={mod.text(isPlaying.value ? 'pause' : 'play')} action={() => replay.toggle()}><Icon svg={isPlaying.value ? PAUSE_ICON : PLAY_ICON} /></Button>
      <Button aria-label={mod.text('nextTurn')} disabled={position.value >= end && !isPlaying.value} action={() => replay.step(1)}><Icon svg={NEXT_ICON} /></Button>
      <input type="range" aria-label={mod.text('position')} min={0} max={end + 1} value={position.value + 1}
        onInput={(event) => replay.seek(event.currentTarget.valueAsNumber - 1)} />
      <span class="replay-position">{position.value + 1}/{end + 1}</span>
      <Button class="replay-speed" aria-label={mod.text('speed')} action={() => { speed.value = nextSpeed; }}>{speed.value}×</Button>
      <select aria-label={mod.text('whoseHand')} value={viewer.value ?? ''}
        onChange={(event) => replay.watchAs(event.currentTarget.value === '' ? null : Number(event.currentTarget.value))}>
        <option value="">{mod.text('noHand')}</option>
        {players.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </div>
  );
};
