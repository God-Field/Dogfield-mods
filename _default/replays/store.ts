import {
  appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createRandomId } from '#server/ids.ts';
import type { Store } from '#server/store.ts';
import type { Game, Room } from '#server/types.ts';
import type { RoomSetup } from '#src/domain/mod-content.ts';
import { ID } from './id.ts';

const FORMAT = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A game that nobody has continued for this long will not end any more. */
const ABANDONED_AFTER_MS = 7 * DAY_MS;
const PAGE_SIZE = 20;

interface Header {
  format: typeof FORMAT;
  id: string;
  mode: string;
  startedAt: string;
  /** Only with mods, whose cards and rules the game needs. */
  setup?: RoomSetup;
  /** Keys of all cards that mods add, in order. Updates refer to cards by position. */
  cards?: string[];
}
/** Every update that the clients received, from the first gift to the end. */
export interface Replay extends Header {
  endedAt: string;
  updates: Game[];
}

/** What the list of replays tells about a game. */
export interface ReplaySummary {
  id: string;
  mode: string;
  endedAt: string;
  /** The G.F. in which the game ended. */
  gf: number;
  players: { name: string; team?: number; isBot?: true; won?: true }[];
}
/** The accounts stay on the server. They tell whose game it was, by the number of the player. */
interface Entry extends ReplaySummary {
  seats: Record<string, number>;
}

interface Recording {
  id: string;
  /** The latest `updateCount` in the file. */
  last: number;
  /** Everybody who has played, because mods can let people join and leave. */
  seats: Entry['seats'];
}

const seatsOf = ({ players }: Game): Entry['seats'] =>
  Object.fromEntries(players.flatMap(({ id, userId }) => userId ? [[userId, id]] : []));

function summarize({ id, mode, endedAt, updates }: Replay): ReplaySummary {
  const { gf, players } = updates.at(-1)!;
  const survivor = players.find((player) => !player.dead);
  return {
    id, mode, endedAt, gf,
    players: players.map((player) => ({
      name: player.name,
      ...(player.team ? { team: player.team } : {}),
      ...(player.userId ? {} : { isBot: true }),
      ...(survivor && (player === survivor || (survivor.team && player.team === survivor.team)) ? { won: true } : {}),
    })),
  };
}

/** Anybody can watch a replay, so it has no secrets, and accounts become seats. Mods can keep them anywhere in a game. */
function publicPart(room: Room): Game {
  const { serverTurn, secrets, ...game } = room.game!;
  const names = new Map(room.users.map(({ id }) => [id, 'guest']));
  for (const { id, userId } of game.players) {
    if (userId) names.set(userId, `player-${id}`);
  }
  const clean = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(clean);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [
      names.get(key) ?? key,
      // Somebody can be called like an account.
      typeof inner === 'string' && key !== 'name' && key !== 'alias' ? names.get(inner) ?? inner : clean(inner),
    ]));
  };
  return clean(game) as Game;
}

/** The lines up to the first one that was cut off, for example by a crash. */
function readLines(file: string): any[] {
  const values: unknown[] = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    try {
      values.push(JSON.parse(line));
    } catch {
      break;
    }
  }
  return values;
}

function writeWhole(file: string, content: string | Uint8Array): void {
  writeFileSync(`${file}.tmp`, content, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

/**
 * Records every game and keeps the finished ones, each in a file of its own.
 * `running/` has the games that still go on, one update per line, so that they survive a restart.
 * `index.jsonl` has what the list shows, oldest first.
 */
export class ReplayStore {
  private readonly recordings = new Map<string, Recording>();
  private entries = new Map<string, Entry>();
  private readonly index: string;

  /** Without `keepDays` replays are kept forever. */
  constructor(private readonly directory: string, private readonly keepDays: number | null = null) {
    this.index = join(directory, 'index.jsonl');
    mkdirSync(join(directory, 'running'), { recursive: true });
    this.loadIndex();
    this.prune();
  }

  private file(id: string): string {
    return join(this.directory, `${id}.json.gz`);
  }
  private runningFile(id: string): string {
    return join(this.directory, 'running', `${id}.jsonl`);
  }

  private loadIndex(): void {
    const saved = existsSync(this.index) ? readLines(this.index) as Entry[] : [];
    const known = new Map(saved.map((entry) => [entry.id, entry]));
    const entries: Entry[] = [];
    for (const name of readdirSync(this.directory)) {
      const id = /^(\w+)\.json\.gz$/.exec(name)?.[1];
      if (!id) continue;
      try {
        // A file that somebody copied here, or that a crash kept out of the index.
        entries.push(known.get(id) ?? { ...summarize(this.parse(id)), id, seats: {} });
      } catch (error) {
        console.error(`${name} is not a replay:`, error);
      }
    }
    entries.sort((a, b) => a.endedAt.localeCompare(b.endedAt));
    this.entries = new Map(entries.map((entry) => [entry.id, entry]));
    if (entries.length !== saved.length || entries.some(({ id }) => !known.has(id))) this.saveIndex();
  }
  private saveIndex(): void {
    writeWhole(this.index, [...this.entries.values()].map((entry) => `${JSON.stringify(entry)}\n`).join(''));
  }
  private parse(id: string): Replay {
    return JSON.parse(gunzipSync(readFileSync(this.file(id))).toString()) as Replay;
  }

  /** Continues the games that were going on when the server stopped. `store` knows how far they got. */
  resume(store: Store): void {
    for (const name of readdirSync(join(this.directory, 'running'))) {
      const file = join(this.directory, 'running', name);
      const [header, ...updates] = readLines(file) as [Header & { path: string }, ...Game[]];
      const game = header && store.get<Room>(header.path)?.game;
      if (!game || game.isOver || updates.length === 0 || Date.now() - statSync(file).mtimeMs > ABANDONED_AFTER_MS) {
        rmSync(file);
        continue;
      }
      // An update that was recorded but not saved with the room never happened.
      const kept = updates.filter(({ updateCount }) => updateCount <= game.updateCount);
      writeWhole(file, [header, ...kept].map((line) => `${JSON.stringify(line)}\n`).join(''));
      this.recordings.set(header.path, { id: header.id, last: kept.at(-1)?.updateCount ?? 0, seats: seatsOf(game) });
    }
  }

  /** Takes in the state of a room before it is published. After a game the room has the ID of its replay. */
  record(path: string, mode: string, room: Room, setup: RoomSetup, cards: string[]): void {
    const { game } = room;
    if (game && !game.isOver) delete room.mods?.[ID];
    let recording = this.recordings.get(path);
    if (recording && (!game || game.updateCount < recording.last)) {
      this.discard(path);
      recording = undefined;
    }
    if (!game || room.mods?.[ID]) return;
    if (!recording) {
      // The beginning is missing when recording was off.
      if (game.updateCount !== 1) return;
      recording = { id: createRandomId(20), last: 0, seats: {} };
      const header: Header = {
        format: FORMAT, id: recording.id, mode, startedAt: new Date().toISOString(),
        ...(setup.mods.length > 0 ? { setup, cards } : {}),
      };
      writeFileSync(this.runningFile(recording.id), `${JSON.stringify({ ...header, path })}\n`, { mode: 0o600 });
      this.recordings.set(path, recording);
    }
    Object.assign(recording.seats, seatsOf(game));
    if (game.updateCount > recording.last || game.isOver) {
      appendFileSync(this.runningFile(recording.id), `${JSON.stringify(publicPart(room))}\n`);
      recording.last = game.updateCount;
    }
    if (game.isOver) {
      this.finish(recording.id, recording.seats);
      this.recordings.delete(path);
      (room.mods ??= {})[ID] = { id: recording.id };
    }
  }

  private finish(id: string, seats: Entry['seats']): void {
    const [{ path, ...header }, ...lines] = readLines(this.runningFile(id)) as [Header & { path: string }, ...Game[]];
    const updates = [...new Map(lines.map((update) => [update.updateCount, update])).values()];
    const replay: Replay = { ...header, endedAt: new Date().toISOString(), updates };
    writeWhole(this.file(id), gzipSync(JSON.stringify(replay)));
    const entry: Entry = { ...summarize(replay), seats };
    this.entries.set(id, entry);
    appendFileSync(this.index, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    rmSync(this.runningFile(id));
    this.prune();
  }

  /** Forgets a game that nobody will finish. */
  discard(path: string): void {
    const recording = this.recordings.get(path);
    this.recordings.delete(path);
    if (recording) rmSync(this.runningFile(recording.id), { force: true });
  }

  private prune(): void {
    if (this.keepDays === null) return;
    const limit = new Date(Date.now() - this.keepDays * DAY_MS).toISOString();
    const expired = [...this.entries.values()].filter(({ endedAt }) => endedAt < limit);
    if (expired.length === 0) return;
    for (const { id } of expired) {
      this.entries.delete(id);
      rmSync(this.file(id), { force: true });
    }
    this.saveIndex();
  }

  /** The latest games first. `before` is the last ID of the page before. */
  list(userId: string, { before, mine = false }: { before?: string; mine?: boolean } = {}) {
    this.prune();
    const entries = [...this.entries.values()].reverse().filter(({ seats }) => !mine || Object.hasOwn(seats, userId));
    const start = before === undefined ? 0 : entries.findIndex(({ id }) => id === before) + 1;
    return {
      replays: entries.slice(start, start + PAGE_SIZE).map(({ seats, ...summary }) => ({ ...summary, ...(Object.hasOwn(seats, userId) ? { seat: seats[userId] } : {}) })),
      hasMore: entries.length > start + PAGE_SIZE,
    };
  }

  /** The compressed file of a finished game. */
  read(id: string): Buffer | null {
    this.prune();
    return this.entries.has(id) ? readFileSync(this.file(id)) : null;
  }
}
