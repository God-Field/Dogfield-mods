import type { Battle } from '#modern/battle/battle.ts';
import { ms, signal } from '#modern/mods/api.ts';
import { enterReplay, type Recording } from './recording.ts';
import { openAfter, openAtStart, play, prepare } from './watching.ts';

export const speeds = [1, 2, 4] as const;

/** What belongs to the battle. Everything in it that takes time is an animation, also the waits of its clock. */
const isOfBattle = (target: Element | null | undefined) => target === document.body || Boolean(target?.closest('.battle, .backdrop'));
function setPace(rate: number): void {
  for (const animation of document.getAnimations()) {
    if (animation.playbackRate !== rate && isOfBattle((animation.effect as KeyframeEffect | null)?.target)) animation.playbackRate = rate;
  }
}

/** Plays a recording, from any moment and as any prophet. It draws nothing. */
export class Replay {
  readonly battle;
  /** The update that is on screen or being played. Before the first one it is -1. */
  readonly position = signal(-1);
  readonly isPlaying = signal(true);
  readonly speed = signal<number>(speeds[0]);
  /** Whose hand is shown. Without a viewer it is nobody's. */
  readonly viewer;
  /** Everybody who took part, also those who joined later or left. */
  readonly players: readonly { id: number; name: string }[];
  private frame = 0;

  /** The rules of the recording have to be in place. */
  constructor(readonly recording: Recording, viewer: number | null = null) {
    prepare(recording.updates);
    this.viewer = signal(viewer);
    this.battle = signal(this.createBattle());
    this.players = [...new Map(recording.updates.flatMap(({ players }) => players).map(({ id, name }) => [id, name]))].map(([id, name]) => ({ id, name }));
  }

  get end(): number { return this.recording.updates.length - 1; }

  private createBattle(): Battle {
    const { mode, updates } = this.recording, position = this.position.peek(), viewer = this.viewer.peek();
    return position < 0 ? openAtStart(mode, updates, viewer) : openAfter(mode, updates[position], viewer);
  }

  /** Starts or continues where it was. */
  open(): void {
    enterReplay(this.recording);
    const pace = () => {
      setPace(this.isPlaying.peek() ? this.speed.peek() : 0);
      this.frame = requestAnimationFrame(pace);
    };
    pace();
    this.seek(this.position.peek());
  }
  close(): void {
    cancelAnimationFrame(this.frame);
    this.battle.peek().close();
    setPace(1);
  }

  /** Shows the moment after an update. It goes on from there unless the replay is paused. */
  seek(position: number): void {
    this.battle.peek().close();
    this.position.value = Math.max(-1, Math.min(this.end, position));
    const battle = this.battle.value = this.createBattle();
    if (this.position.peek() === this.end) this.isPlaying.value = false;
    void this.run(battle);
  }
  /** While an update is played, one step ends it and one step back starts it again. */
  step(by: 1 | -1): void {
    const isUnfinished = this.battle.peek().isPlaying;
    this.seek(this.position.peek() + (by > 0 && isUnfinished ? 0 : by));
  }
  toggle(): void {
    const isAtEnd = this.position.peek() === this.end && !this.battle.peek().isPlaying;
    this.isPlaying.value = !this.isPlaying.peek();
    if (isAtEnd && this.isPlaying.peek()) this.seek(-1);
  }
  watchAs(viewer: number | null): void {
    this.viewer.value = viewer;
    this.seek(this.position.peek() - (this.battle.peek().isPlaying ? 1 : 0));
  }

  /** The clock of a battle stands still while the replay is paused and stops for good when the battle is closed. */
  private async run(battle: Battle): Promise<void> {
    const { updates } = this.recording;
    while (this.position.peek() < this.end) {
      await battle.clock.wait(ms.normal);
      const position = this.position.value += 1, update = updates[position];
      const isNext = update.updateCount === (position === 0 ? 1 : updates[position - 1].updateCount + 1);
      if (!isNext || !update.events.length || !await play(battle, update)) return this.seek(position);
    }
    this.isPlaying.value = false;
  }
}
