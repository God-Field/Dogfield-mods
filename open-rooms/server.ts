import type { RoomService } from '../../server/rooms/service.ts';
import type { ServerMod } from '../../server/mods.ts';

const MODE = 'open-rooms';
/** The pages of players tell the server at least this often that they are still there. */
const AWAY_AFTER_MS = 5 * 60 * 1000;

const openRooms = (rooms: RoomService) => [...rooms.store.roomDocuments()]
  .map(([path, room]) => ({ ...room, mode: path.split('/')[1], id: path.split('/')[3] }))
  .filter(({ mode, users }) => mode === MODE && users.length > 0);

export default {
  queries: {
    /** For client.tsx. The mode is like Hidden Melee, whose rooms have a password: here it is the name of the room. */
    list({ rooms }) {
      // Whoever closed the page without leaving would keep a room in the list forever.
      for (const { id, users } of openRooms(rooms)) for (const user of users) {
        if (Date.parse(user.updatedAt ?? '') < Date.now() - AWAY_AFTER_MS) rooms.invoke('leave-room', user.id, { mode: MODE, roomId: id });
      }
      return { rooms: openRooms(rooms).map(({ id, password, users, game, isLocked }) =>
        ({ id, name: password, players: users.length, state: isLocked ? 'closed' : game && !game.isOver ? 'battle' : 'waiting' })) };
    },
  },
} satisfies ServerMod;
