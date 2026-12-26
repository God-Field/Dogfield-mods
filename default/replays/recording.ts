import { ID } from './id.ts';
import { modTools } from '#modern/mods/api.ts';
import { allCurses, asMap, enterRoomSetup, loadedMods, type GameMode, type GameState, type RoomSetup } from '#modern/platform.ts';
import { decodeGameState, parseMode } from '#src/domain/decode.ts';
import { defaultItemCatalog } from '#src/domain/item-catalog.ts';
import { cardKey } from '#src/domain/mod-content.ts';
import { baseRules, changeRules } from '#src/domain/rules.ts';
import { decodeJson } from '#src/shared/collections.ts';

const mod = modTools(ID);
const knownFormat = 1;

/** A replay as the server keeps it, and as players download it. */
export interface ReplayFile {
  format: number;
  id: string;
  mode: string;
  startedAt: string;
  endedAt: string;
  /** Only when the game had mods. */
  setup?: RoomSetup;
  cards?: string[];
  /** The game after every update, in the format of the room document. */
  updates: unknown[];
}
/** A game that is over, ready to be shown. */
export interface Recording {
  mode: GameMode;
  file: ReplayFile;
  setup: RoomSetup;
  updates: readonly GameState[];
}

/** Why a file cannot be shown, in words for the player. */
export class ReplayError extends Error {}

/** Keys of all cards that mods add, in the order of their numbers. */
const addedCards = (): string[] => defaultItemCatalog.snapshot().filter(({ original }) => original === null).map(cardKey);

/** The rules of a game. Those that the game did not have yet when it was played are as in the original. */
function readRules(mode: GameMode, saved: Partial<RoomSetup['rules']>): RoomSetup['rules'] {
  const base = baseRules(mode.key), known = Object.entries(saved).filter(([name]) => Object.hasOwn(base, name));
  return changeRules(base, Object.fromEntries(known), allCurses.map(({ key }) => key));
}

/** In a duel the other prophet has an alias, but not for whoever watches. */
function readUpdate(value: unknown): GameState {
  const update = decodeGameState(asMap(decodeJson(value)));
  for (const player of update.players) player.alias = null;
  for (const { action, data } of update.events) if (action === 'join') asMap(data.get('player')).set('alias', null);
  return update;
}

/** Checks a file, which can come from anywhere, and prepares it. */
export function readRecording(data: unknown): Recording {
  const file = data as ReplayFile | null;
  if (typeof file !== 'object' || file === null || !Array.isArray(file.updates)) throw new ReplayError(mod.text('notAReplay'));
  if (file.format !== knownFormat) throw new ReplayError(mod.text('otherVersion'));
  const mode = parseMode(file.mode), { setup, cards = [] } = file;
  // Cards are saved by number, so the mods of the server have to be the same.
  const hasMods = !setup || setup.mods.every((id) => loadedMods().some((mod) => mod.id === id)) && cards.join() === addedCards().join();
  if (!mode || !hasMods) throw new ReplayError(setup ? mod.text('needsTheseMods', { mods: setup.mods.join(', ') }) : mod.text('needsMods'));
  // The fields of cards end up in texts that can have markup, and anybody can write a file.
  if (/</.test(JSON.stringify([setup?.patches]))) throw new ReplayError(mod.text('damaged'));
  try {
    const updates = file.updates.map(readUpdate);
    if (!updates.length || !updates.every(({ players }) => players.length > 0)) throw new Error('Incomplete');
    return {
      mode, file, updates,
      setup: setup ? { ...setup, rules: readRules(mode, setup.rules) }
        : { mods: [], settings: {}, rules: baseRules(mode.key), patches: [], hiddenCards: addedCards() },
    };
  } catch (error) {
    console.error(error);
    throw new ReplayError(mod.text('damaged'));
  }
}

/** Switches to the rules and cards of the game. */
export function enterReplay({ mode, file, setup }: Recording): void {
  enterRoomSetup(mode.key, `replay-${file.id}`, setup);
}
