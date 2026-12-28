import { spiritBonuses, spiritCharges, spiritModes, type DuelResult, type DuelRound, type SpiritRecord } from '#server/flash/accounts.ts';
import { flashBookCost } from '#server/flash/book.ts';
import { flashLotteryInterval } from '#server/flash/lottery.ts';
import { flashSpiritRecoveryInterval } from '#server/flash/service.ts';
import { engine } from '#server/engine.ts';
import { requireValue } from '#server/errors.ts';
import { createRandomId } from '#server/ids.ts';
import type { ServerMod } from '#server/mods.ts';
import type { RoomService } from '#server/rooms/service.ts';
import type { Game, Player, Room } from '#server/types.ts';
import { listRooms } from '../_default/open-melee/server.ts';
import { cardsOfMode as cards, rules } from '../flash-2013/server.ts';
import { entries } from './book.ts';

const ID = 'flash-extras', DUEL = 'flash-duel', SPIRIT = 'flash-spirit', FREE = 'flash-free-fight';
const START_COINS = 1000, DUEL_COST = 50, DUEL_BONUS = 50, LOTTERY_COINS = 25, ROUND = 15, SPIRIT_ROUND = 100, NEXT_CAVE_SCORE = 10, SHOWN_ROUNDS = 20;

/** Duels that ended with the death of the opponent (`beat`) or the own one (`die`), by cause. */
interface Year { result: DuelResult; rounds: DuelRound[]; beat?: Record<string, number>; die?: Record<string, number> }
/** What the server keeps for a player. */
interface Account {
  coins: number;
  hasTicket: boolean;
  drawnAt: number;
  beads: number;
  book: number[];
  /** What the winner of a duel with this player gets on top, from the last whole round. */
  bonus: number;
  round: DuelResult;
  /** Whom they met in this round. */
  opponents: string[];
  years: Record<string, Year>;
  spirit: Record<string, SpiritRecord>;
}
/** `rewards` come once the game is over, by the ID of the player. */
interface RoomState { bonus: number; rewards?: Record<number, { coins: number; beads: number }> }

const accountOf = (rooms: RoomService, userId: string) => ({
  coins: START_COINS, hasTicket: false, drawnAt: 0, beads: 0, book: [], bonus: 0, round: { game: 0, win: 0, draw: 0 }, opponents: [], years: {}, spirit: {},
  ...structuredClone(rooms.playerData(ID, userId)),
}) as Account;
const save = (rooms: RoomService, userId: string, account: Partial<Account>) => { rooms.playerData(ID, userId, account); };
const canDuel = ({ coins, hasTicket }: Account) => hasTicket || coins >= DUEL_COST;
const deathsIn = (game: Game) => ((game.mods ??= {})[ID] ??= {}) as Record<number, string[]>;
const isOpen = ({ spirit }: Account, cave: number) => {
  const before = spirit[spiritModes[cave - 1]];
  return cave === 0 || !!before && (before.score >= NEXT_CAVE_SCORE || !!before.completed || before.best > 0);
};
const seatIn = ({ game }: Readonly<Room>, userId: string) => game?.isOver ? undefined : game?.players.find((player) => player.userId === userId && !player.dead);
const roomsOf = (rooms: RoomService, mode: string) => [...rooms.store.roomDocuments()].filter(([path]) => path.startsWith(`modes/${mode}/rooms/`));
const caveOf = (rooms: RoomService, userId: string) => {
  const [path, room] = roomsOf(rooms, SPIRIT).find(([, room]) => seatIn(room, userId)) ?? [];
  return room ? { roomId: path!.split('/')[3], players: room.game!.players.length } : null;
};

/** The service whose queue is being searched, because `canMatch` only gets players. */
let service: RoomService;
/** When somebody last looked at the page of the Duel. */
const visitors = new Map<string, number>();
/** The same for the Free Fight Field, whose page shows their names. */
const fighters = new WeakMap<RoomService, Map<string, { name: string; time: number }>>();

function recordDuel(account: Account, isWon: boolean, isDraw: boolean, causes: string[]): Partial<Account> {
  const date = new Date().toISOString().slice(0, 10), { years, round } = account;
  const year = years[date.slice(0, 4)] ??= { result: { game: 0, win: 0, draw: 0 }, rounds: [] };
  for (const result of [round, year.result]) {
    result.game++;
    if (isDraw) result.draw++;
    else if (isWon) result.win++;
  }
  const deaths = year[isWon && !isDraw ? 'beat' : 'die'] ??= {};
  for (const cause of causes) deaths[cause] = (deaths[cause] ?? 0) + 1;
  if (round.game < ROUND) return { years, round };
  year.rounds = [{ ...round, date }, ...year.rounds].slice(0, SHOWN_ROUNDS);
  const score = 2 * round.win + round.draw;
  return { years, bonus: score + (score >= 16 ? 10 : 0), round: { game: 0, win: 0, draw: 0 }, opponents: [] };
}

function recordSpirit({ spirit }: Account, players: number, score: number): Partial<Account> {
  const last = spirit[players] ?? { game: 0, score: 0, best: 0 }, record = last.game >= SPIRIT_ROUND ? { ...last, game: 0, score: 0 } : last;
  record.game++;
  record.score += score;
  if (record.game === SPIRIT_ROUND) Object.assign(record, { best: Math.max(record.best, record.score), completed: true });
  return { spirit: { ...spirit, [players]: record } };
}

/** The last one, or everybody who fell together at the end. */
const winnersOf = (game: Game, winners: Player[]) => winners.length ? winners : game.players.filter(({ id }) => game.serverTurn?.turnDeaths?.includes(id));

export default {
  modes: {
    [FREE]: { name: 'Free Fight Field', text: 'The old rules vs Anyone', base: 'private', cards, rules },
    [DUEL]: {
      name: 'Duel Field', text: '1 vs 1 for God Coins', base: 'duel', cards, rules: { ...rules, turnSeconds: 60 },
      matchmaking: {
        rated: false, waitSeconds: 60,
        canMatch: (joining, [waiting]) => {
          const [mine, theirs] = [joining, waiting].map(({ userId }) => accountOf(service, userId));
          return canDuel(theirs) && !mine.opponents.includes(waiting.userId) && !theirs.opponents.includes(joining.userId);
        },
      },
    },
    [SPIRIT]: { name: 'Spirit Field', text: 'Alone in the caves for God Coins', base: 'duel', cards, rules: { ...rules, turnSeconds: 60 }, matchmaking: { rated: false } },
  },

  queries: {
    rooms({ rooms, userId, data }) {
      const now = Date.now(), present = fighters.get(rooms) ?? new Map();
      fighters.set(rooms, present);
      if (typeof data === 'string' && data) present.set(userId, { name: data.slice(0, 100), time: now });
      for (const [id, { time }] of present) if (now - time > 5000) present.delete(id);
      return { ...listRooms(FREE)({ rooms }), visitors: [...present.values()].map(({ name }) => name) };
    },
    state({ rooms, userId }) {
      const now = Date.now(), account = accountOf(rooms, userId), { opponents: _, drawnAt, ...own } = account;
      visitors.set(userId, now);
      for (const [id, time] of visitors) if (now - time > 10_000) visitors.delete(id);
      const duels = roomsOf(rooms, DUEL).map(([, room]) => room);
      const playing = duels.flatMap(({ game }) => game && !game.isOver ? game.players.map((player) => player.userId!) : []);
      const waiting = duels.flatMap(({ game, users }) => game ? [] : users.map(({ id }) => id));
      return {
        ...own, canDuel: canDuel(account), canDraw: now - drawnAt >= flashLotteryInterval, cave: caveOf(rooms, userId),
        caves: spiritModes.map((players, index) => ({ players, charge: spiritCharges[index], bonus: spiritBonuses[index], isOpen: isOpen(account, index) })),
        counts: [playing.length, waiting.length, [...visitors.keys()].filter((id) => !playing.includes(id) && !waiting.includes(id)).length],
      };
    },
    /** One of two prizes every 20 hours. */
    draw({ rooms, userId }) {
      const { coins, drawnAt } = accountOf(rooms, userId), now = Date.now();
      requireValue(now - drawnAt >= flashLotteryInterval, 403);
      const prize = rooms.random.chance('flashLottery', 50) ? LOTTERY_COINS : 0;
      save(rooms, userId, { drawnAt: now, coins: coins + prize, ...(!prize && { hasTicket: true }) });
      return { coins: prize };
    },
    book: ({ rooms, userId }) => {
      const { book, beads } = accountOf(rooms, userId);
      return { beads, count: entries.length, cost: flashBookCost, found: book.map((id) => ({ id, ...entries[id] })) };
    },
    unlock({ rooms, userId }) {
      const { book, beads } = accountOf(rooms, userId), missing = [...entries.keys()].filter((id) => !book.includes(id));
      requireValue(beads >= flashBookCost && missing.length > 0, 403);
      const id = rooms.random.pick('flashBook', missing);
      save(rooms, userId, { beads: beads - flashBookCost, book: [...book, id] });
      return { id };
    },
    /** Opens a cave, or the one that this player is still in. */
    enter({ rooms, userId, data }) {
      const { name, players } = Object(data), index = spiritModes.indexOf(players), account = accountOf(rooms, userId), charge = spiritCharges[index];
      const open = caveOf(rooms, userId);
      if (open) return open;
      requireValue(index >= 0 && typeof name === 'string' && name.length > 0 && name.length <= 100);
      requireValue(isOpen(account, index) && account.coins >= charge, 403);
      save(rooms, userId, { coins: account.coins - charge });
      return { roomId: (rooms as RoomService & { openCave(user: Room['users'][number], bonus: number): string }).openCave({ id: userId, name }, spiritBonuses[index]) };
    },
  },

  extendRooms: (Base) => class extends Base {
    override createRoom(...args: Parameters<InstanceType<typeof Base>['createRoom']>) {
      const [userId, { mode }] = args;
      service = this;
      requireValue(mode !== SPIRIT && (mode !== DUEL || canDuel(accountOf(this, userId))), 403);
      return super.createRoom(...args);
    }

    /** The bonus tells which cave it is, and with it how many play. */
    openCave(user: Room['users'][number], bonus: number): string {
      const roomId = createRandomId(20), room: Room = { users: [user], mods: { [ID]: { bonus } satisfies RoomState } };
      this.store.rooms.set(this.path(SPIRIT, roomId), { owner: user.id, banned: [] });
      this.startQueuedGame(room, SPIRIT, roomId);
      this.publish(SPIRIT, roomId, room);
      return roomId;
    }

    override queueLineup(...args: Parameters<InstanceType<typeof Base>['queueLineup']>) {
      const [{ users: [{ id, name }], mods }, mode] = args;
      if (mode === DUEL) return super.queueLineup(...args)?.map(({ alias: _, ...user }) => user) ?? null;
      if (mode !== SPIRIT) return super.queueLineup(...args);
      const others = spiritModes[spiritBonuses.findIndex((bonus) => bonus === (mods![ID] as RoomState).bonus)] - 1;
      return [{ userId: id, name }, ...Array.from({ length: others }, (_, index) => ({ name: `Spirit ${index + 1}`, isBot: true }))];
    }

    protected override startQueuedGame(room: Room, mode: string, roomId: string) {
      super.startQueuedGame(room, mode, roomId);
      if (![DUEL, SPIRIT].includes(mode)) return;
      // The original had no Apocalypse.
      delete room.game!.tiebreakGF;
      if (mode === SPIRIT) return;
      let bonus = DUEL_BONUS;
      for (const { id } of room.users) {
        const account = accountOf(this, id);
        bonus += account.bonus;
        const opponents = [...account.opponents, ...room.users.map((user) => user.id).filter((other) => other !== id)];
        save(this, id, { opponents, ...(account.hasTicket ? { hasTicket: false } : { coins: account.coins - DUEL_COST }) });
      }
      room.mods = { [ID]: { bonus } satisfies RoomState };
    }

    /** Nobody waits in a cave, so there is time to come back to it. */
    protected override absenceLimit(...args: Parameters<InstanceType<typeof Base>['absenceLimit']>) {
      const [room, mode, userId] = args;
      return mode === SPIRIT && seatIn(room, userId) ? flashSpiritRecoveryInterval : super.absenceLimit(...args);
    }
    protected override kickTimedOutPlayer(...args: Parameters<InstanceType<typeof Base>['kickTimedOutPlayer']>) {
      return args[1] !== SPIRIT && super.kickTimedOutPlayer(...args);
    }

    /** Whoever leaves has lost, and no bot plays for them. */
    protected override removeMember(room: Room, mode: string, userId: string) {
      const player = [DUEL, SPIRIT].includes(mode) && seatIn(room, userId);
      if (player) {
        this.changeBattle(room, mode, (battle) => (battle as typeof battle & { giveUp(player: Player): void }).giveUp(battle.requirePlayer(player.id)));
        this.finishGame(room, mode);
      }
      super.removeMember(room, mode, userId);
    }
  },

  extendBattle: (Base) => class extends Base {
    private isGivenUp = false;
    giveUp(player: Player): void {
      player.dead = true;
      this.emit('die', { playerId: player.id });
      delete this.game.dyingPlayerIds;
      delete this.game.serverTurn;
      this.isGivenUp = true;
      this.endGameIfWon();
    }

    // What killed whom, for the records.

    private readonly causes = new Map<Player, string[]>();
    private isIllness = false;
    /** An attack counts for the kind of its card and for its element. What players do to themselves is neither. */
    private noteCause(player: Player, isDebt = false): void {
      const { attack } = this;
      if (this.causes.has(player)) return;
      if (this.isIllness || isDebt) this.causes.set(player, [this.isIllness ? 'disease' : 'poverty']);
      else if (attack && attack.playerId !== player.id) {
        const element = engine.getAttackElement(this.attackDefinitions(attack))?.key ?? 'none';
        this.causes.set(player, [this.getItemDefinition(attack.itemModelIds[0]!).category.key, element]);
      }
    }
    private duringIllness<Result>(run: () => Result): Result {
      const before = this.isIllness;
      this.isIllness = true;
      try { return run(); } finally { this.isIllness = before; }
    }
    protected override applyTurnDisease(player: Player) { this.duringIllness(() => super.applyTurnDisease(player)); }
    override applyDisease(...args: Parameters<InstanceType<typeof Base>['applyDisease']>) { return this.duringIllness(() => super.applyDisease(...args)); }
    override applyStatChange(...args: Parameters<InstanceType<typeof Base>['applyStatChange']>) {
      const [player, stat] = args, { hp } = player;
      super.applyStatChange(...args);
      if (hp > 0 && player.hp <= 0) this.noteCause(player, stat !== 'hp');
    }
    /** Darkness kills without taking HP. */
    override onDamageDealt(...args: Parameters<InstanceType<typeof Base>['onDamageDealt']>) {
      super.onDamageDealt(...args);
      if (args[1].hp <= 0) this.noteCause(args[1]);
    }
    protected override resolvePlayerDeath(player: Player) {
      super.resolvePlayerDeath(player);
      if (player.dead) deathsIn(this.game)[player.id] = this.causes.get(player) ?? ['suicide'];
      this.causes.delete(player);
    }

    override hasWinningSide() { return this.isGivenUp || super.hasWinningSide(); }
  },

  onGameOver({ rooms, room, mode, game, winners }) {
    const last = winnersOf(game, winners), state = room.mods![ID] as RoomState, share = (amount: number) => Math.floor(amount / last.length);
    state.rewards = {};
    for (const player of game.players) {
      const { id, userId } = player, isWon = last.includes(player);
      if (!userId) continue;
      const account = accountOf(rooms, userId), beads = isWon ? share(game.players.length) : 0, coins = isWon ? share(state.bonus) : 0;
      const isDraw = isWon && last.length > 1;
      const record = mode === DUEL ? recordDuel(account, isWon, isDraw, deathsIn(game)[isWon && !isDraw ? game.players.find((other) => other !== player)!.id : id] ?? []) : recordSpirit(account, game.players.length, beads);
      save(rooms, userId, { ...record, coins: account.coins + coins, beads: account.beads + beads });
      if (isWon) state.rewards[id] = { coins, beads };
    }
  },
} satisfies ServerMod;
