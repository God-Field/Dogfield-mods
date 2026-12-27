import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { requireValue } from '#server/errors.ts';
import type { ServerMod } from '#server/mods.ts';
import type { RoomService } from '#server/rooms/service.ts';
import { ReplayStore } from './store.ts';

const stores = new WeakMap<RoomService, ReplayStore>();

/** Beside the saved state of the server. A server that saves nothing has no replays either. */
function openStore({ store }: RoomService): ReplayStore | null {
  const days = process.env.REPLAY_DAYS ? Number(process.env.REPLAY_DAYS) : null;
  if (days !== null && !(days > 0)) throw new Error('REPLAY_DAYS must be a number of days');
  return store.file ? new ReplayStore(join(dirname(store.file), 'replays'), days) : null;
}

/**
 * Not with `extendRooms`: that would put this mod into the setup of every room, and a room with mods
 * has neither the engine nor the bot player of `SERVER_PLUGIN`.
 */
function recordGames(rooms: RoomService, replays: ReplayStore): void {
  const publish = rooms.publish.bind(rooms);
  rooms.publish = (mode, roomId, room, ...rest) => {
    const path = rooms.path(mode, roomId);
    try {
      replays.record(path, mode, room, rooms.mods.variant(mode, room.setup).setup, Object.keys(rooms.mods.content.cards));
    } catch (error) {
      // The game goes on without its replay.
      console.error(`Recording ${path} failed:`, error);
    }
    publish(mode, roomId, room, ...rest);
  };
  const { store } = rooms, deleteRoom = store.deleteRoom.bind(store);
  store.deleteRoom = (path) => {
    replays.discard(path);
    deleteRoom(path);
  };
}

export default {
  queries: {
    /** The latest games of everybody, or only the own ones. */
    list({ rooms, userId, data }) {
      const { before, mine } = (data ?? {}) as { before?: unknown; mine?: unknown };
      requireValue(before === undefined || typeof before === 'string');
      return stores.get(rooms)?.list(userId, { before: before as string | undefined, mine: mine === true }) ?? { replays: [], hasMore: false };
    },
  },
  onServer(server, rooms) {
    const replays = openStore(rooms);
    if (!replays) return;
    replays.resume(rooms.store);
    stores.set(rooms, replays);
    recordGames(rooms, replays);
    // Every account can watch every finished game. Like all of /api, this needs one.
    server.get<{ Params: { id: string } }>('/api/replays/:id', async (request, reply) => {
      const file = replays.read(request.params.id);
      requireValue(file, 404);
      reply.type('application/json; charset=utf-8');
      if (!/\bgzip\b/.test(String(request.headers['accept-encoding'] ?? ''))) return reply.send(gunzipSync(file));
      return reply.header('Content-Encoding', 'gzip').send(file);
    });
  },
} satisfies ServerMod;
