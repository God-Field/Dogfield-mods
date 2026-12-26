import { startBattle } from '#server/battle/battle.ts';
import { HttpError, requireValue } from '#server/errors.ts';
import { createRandomId } from '#server/ids.ts';
import type { ServerMod } from '#server/mods.ts';
import { RepeatableLuck, type Luck } from '#server/mods/repeatable-luck.ts';
import { Random } from '#server/random.ts';
import { ownerOnlyActions } from '#server/rooms/requests.ts';
import { createTrainingBots } from '#server/rooms/training-bots.ts';
import type { GameEvent, Room, RoomPayload, StartUser } from '#server/types.ts';
import { currentRound, drawCup, hasPeople, isReady, sideOf, waitingIn, win, type Cup, type GameOfCup } from './cup.ts';

const ID = 'tournament';
const cupOf = (room: Room | null) => { const cup = room?.mods?.[ID] as Cup | undefined; return cup?.rounds && cup; };
const gameOf = (room: Room | null) => { const game = room?.mods?.[ID] as GameOfCup | undefined; return game?.hub ? game : undefined; };

/** Whoever comes first in the list has the first turn. */
class InOrder extends Random {
  override shuffle<Value>(_: string, values: readonly Value[]) { return [...values]; }
}

export default {
  /** People sign up in a room, which then has the tournament. Every game has a room of its own, with the same mods. */
  extendRooms: (Base) => class extends Base {
    override startGame(...args: Parameters<InstanceType<typeof Base>['startGame']>) {
      const [room, mode, member, payload] = args;
      if (mode !== ID) return super.startGame(...args);
      if (cupOf(room)) return;
      const users = this.lineup(room, mode, member, payload);
      if (!users) return;
      const { players, pause } = this.variant(mode, room).setup.settings[ID];
      const bots = createTrainingBots(Math.max(0, players - users.length), room.users.map(({ name }) => name), this.random, payload.lang ?? 'en');
      const entrants = this.random.shuffle('tournament', [...users, ...bots]).map(({ name, userId }) => ({ name, userId }));
      (room.mods ??= {})[ID] = drawCup(entrants, Date.now() + pause * 1000);
    }

    override advanceBotTurns() {
      super.advanceBotTurns();
      for (const [path, room] of this.store.roomDocuments()) {
        const [, mode, , id] = path.split('/');
        if (mode !== ID) continue;
        try {
          if (cupOf(room)) this.advanceCup(id, room);
          else if (gameOf(room)) this.tidyGame(path, room, gameOf(room)!);
        } catch (error) {
          console.error(`The tournament in ${path} is stuck:`, error);
        }
      }
    }

    private advanceCup(id: string, room: Room): void {
      const cup = cupOf(room)!, round = currentRound(cup);
      if (!round || room.users.length === 0) return;
      for (const match of waitingIn(cup)) {
        const here = match.players.filter((player) => room.users.some(({ id }) => id === cup.entrants[player!].userId));
        // Bots let people begin the round.
        const isEarly = here.length > 0 ? here.every((player) => isReady(cup, match, player!))
          : round.some((other) => hasPeople(cup, other) && (other.isPlaying || other.games > 0));
        if (!isEarly && Date.now() < match.startsAt) continue;
        match.roomId = this.openGame(id, room, cup, cup.rounds.indexOf(round), round.indexOf(match));
        match.isPlaying = true;
        delete match.ready;
        this.publish(ID, id, room);
      }
    }

    private openGame(hub: string, { users, setup, tiebreakGF }: Room, { entrants, rounds }: Cup, round: number, index: number): string {
      const match = rounds[round][index], { settings } = this.variant(ID, { users, setup }).setup;
      const people = match.players.map((player) => entrants[player!]);
      const present = users.filter(({ id }) => people.some(({ userId }) => userId === id));
      const room: Room = {
        users: present.map(({ id, name }) => ({ id, name, updatedAt: new Date().toISOString() })),
        ...(setup && { setup }), tiebreakGF, mods: { [ID]: { hub, round, match: index } satisfies GameOfCup },
      };
      const entries = present.map(({ id }) => ({ userId: id, team: 0 }));
      const lineup = present.length > 0 ? this.lineup({ ...room, entries }, ID, present[0], {}) ?? [] : [];
      // A bot plays for whoever left, until they come back.
      let players: StartUser[] = people.map(({ name, userId }) =>
        lineup.find((user) => user.userId === userId) ?? { name, ...(userId && { userId }), isBot: true });
      const last = settings[ID].twoWay && match.games % 2 === 1 ? this.store.getRoomForUpdate(this.path(ID, match.roomId!))?.game : undefined;
      if (last) players = [...last.players].reverse().map(({ name }) => players.find((player) => player.name === name)!);
      else players = this.random.shuffle('playerOrder', players);
      const seed = (last?.secrets?.[ID] as Luck | undefined)?.seed ?? this.random.value(ID);
      room.game = startBattle(players, {
        random: new InOrder(), tiebreakGF, BattleClass: this.variant(ID, room).BattleClass,
        open: (game) => {
          game.mods = { [ID]: { round: rounds.length - round, game: match.games + 1, wins: match.wins, names: people.map(({ name }) => name), isSwitched: !!last } };
          if (settings[ID].twoWay) game.secrets = { [ID]: { seed, counts: {} } satisfies Luck };
          return this.engineOf(room, ID)(game, this.random);
        },
      });
      // The time of the first turn counts too.
      room.game.updatedAt = new Date().toISOString();
      const id = createRandomId(20);
      this.store.rooms.set(this.path(ID, id), { owner: '', banned: [] });
      this.publish(ID, id, room);
      return id;
    }

    /** The two games of a pair have the same luck for the same seat. */
    override engineOf(...args: Parameters<InstanceType<typeof Base>['engineOf']>) {
      const open = super.engineOf(...args);
      return ((game, random) => open(game, game.secrets?.[ID] ? new RepeatableLuck(game, ID, random!) : random)) as typeof open;
    }

    override finishGame(room: Room, mode: string) {
      super.finishGame(room, mode);
      const place = gameOf(room), hub = place && this.store.getRoomForUpdate(this.path(ID, place.hub)), cup = cupOf(hub ?? null);
      if (!room.game?.isOver || !place || !hub || !cup) return;
      const round = cup.rounds[place.round], match = round[place.match], { settings } = this.variant(ID, hub).setup;
      const survivor = room.game.players.find(({ dead }) => !dead);
      const winner = match.players.findIndex((player) => cup.entrants[player!].name === survivor?.name);
      const waiting = waitingIn(cup);
      match.isPlaying = false;
      match.games++;
      if (winner >= 0) match.wins[winner]++;
      const [first, second] = match.wins, isPairOver = !settings[ID].twoWay || match.games % 2 === 0;
      // Otherwise they play again, until somebody has won more.
      if (first !== second && isPairOver) win(cup, place.round, place.match, first > second ? 0 : 1);
      // Everybody gets a moment from when their game can begin, which may be after the games of others.
      for (const next of waitingIn(cup)) if (!waiting.includes(next)) next.startsAt = Date.now() + settings[ID].pause * 1000;
      this.publish(ID, place.hub, hub);
    }

    /** Whoever gives up a game, or runs out of time, leaves the tournament. They can come back like into any room. */
    override removeMember(room: Room, mode: string, userId: string) {
      const player = room.game?.players.find((other) => other.userId === userId);
      // Whoever lost the connection is still in the tournament, until its own room drops them.
      const isLeaving = !room.game?.isOver && player && !player.isBot && !player.dead && !room.droppedUserIds?.includes(userId);
      const place = isLeaving ? gameOf(room) : undefined;
      super.removeMember(room, mode, userId);
      if (place) this.store.get(this.path(ID, place.hub)) && this.invoke('leave-room', userId, { mode: ID, roomId: place.hub });
    }

    /** Who was dropped from the tournament too is back in it, or `tidyGame` would remove them again. */
    override joinRoom(...args: Parameters<InstanceType<typeof Base>['joinRoom']>) {
      super.joinRoom(...args);
      const [room, , userId, { userName }] = args, hub = gameOf(room)?.hub;
      const isDropped = hub && this.store.get<Room>(this.path(ID, hub))?.droppedUserIds?.includes(userId);
      if (isDropped) this.invoke('join-room', userId, { mode: ID, roomId: hub, userName });
    }

    private tidyGame(path: string, { users, game }: Room, { hub, round, match }: GameOfCup): void {
      const room = this.store.get<Room>(this.path(ID, hub)), isDecided = cupOf(room)?.rounds[round]?.[match]?.winner !== undefined;
      // The second game of a pair still needs the luck of the first one.
      if (users.length === 0 && (isDecided || !cupOf(room) || !room?.users.length)) {
        this.store.rooms.delete(path);
        this.store.delete(path);
        this.store.delete(`${path}/messages/all`);
        return;
      }
      const gone = users.find(({ id }) => game?.players.some(({ userId }) => userId === id) && !room?.users.some((user) => user.id === id));
      if (gone) this.invoke('leave-room', gone.id, { mode: ID, roomId: path.split('/')[3] });
    }

    /** Everybody in a tournament hears each other, whatever game they are in. */
    override postMessage(...args: Parameters<InstanceType<typeof Base>['postMessage']>) {
      super.postMessage(...args);
      const [path, room, userId] = args, [, mode, , id] = path.split('/'), hub = gameOf(room)?.hub ?? id;
      if (mode !== ID) return;
      const message = { ...this.store.get(`${path}/messages/all`), name: room.users.find((user) => user.id === userId)!.name };
      for (const [other, stored] of this.store.roomDocuments()) {
        if (other !== path && (other === this.path(ID, hub) || gameOf(stored)?.hub === hub)) this.store.set(`${other}/messages/all`, message);
      }
    }

    /** The server gives the place of whoever runs out of time to a bot, also when nobody else is there to report it. */
    override isAddedQueue(mode: string) { return mode === ID || super.isAddedQueue(mode); }

    /** Nobody owns the room of a game. */
    override invoke(action: string, userId: string, input: unknown = {}) {
      const { mode, roomId, userId: target } = (input ?? {}) as RoomPayload;
      const isOwners = ownerOnlyActions.has(action) || action === 'kick-user' && !!target;
      if (mode === ID && isOwners && gameOf(this.store.get<Room>(this.path(ID, String(roomId))))) throw new HttpError(403);
      return super.invoke(action, userId, input);
    }
  },

  extendBattle: (Base) => class extends Base {
    override onStart() {
      super.onStart();
      const game = this.game.mods?.[ID] as Omit<GameEvent, 'action'> | undefined;
      if (game) this.emit('tournament:game', game);
    }
  },

  queries: {
    /** Clocks differ, and pages count down to the next game. */
    time: () => ({ now: Date.now() }),
  },

  actions: {
    /** A message to the own side, wherever they are. Each of them gets it as their own data. */
    whisper({ rooms, room, mode, member, setup, data: text }) {
      const hub = gameOf(room) ? rooms.store.get<Room>(rooms.path(mode, gameOf(room)!.hub)) : room, cup = cupOf(hub);
      const side = sideOf(cup, member.id);
      requireValue(side, 403);
      requireValue(typeof text === 'string' && text === text.trim() && text.length > 0 && [...text].length <= setup.rules.maxChatLength);
      const message = { id: createRandomId(20), userId: member.id, name: member.name, text };
      for (const { id } of hub!.users) if (sideOf(cup, id) === side) rooms.playerData(ID, id, { message });
    },
    /** Whoever does not want to wait for the time. The game begins when everybody in it is ready. */
    ready({ rooms, room, mode, member }) {
      const place = gameOf(room), hub = place ? rooms.store.getRoomForUpdate(rooms.path(mode, place.hub)) : room, cup = cupOf(hub);
      const player = cup?.entrants.findIndex(({ userId }) => userId === member.id) ?? -1;
      const match = cup && waitingIn(cup).find(({ players }) => players.includes(player));
      // It may just have begun.
      if (!match || isReady(cup, match, player)) return;
      (match.ready ??= []).push(player);
      if (place) rooms.publish(mode, place.hub, hub!);
    },
    /** Back to signing up. Whoever was in stays in. */
    again({ room, isOwner }) {
      if (!isOwner || !cupOf(room) || currentRound(cupOf(room)!)) throw new HttpError(403);
      delete room.mods![ID];
    },
  },
} satisfies ServerMod;
