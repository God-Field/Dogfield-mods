import type { RoomService } from '../../server/rooms/service.ts';
import type { ServerMod } from '../../server/mods.ts';

const MODE = 'open-melee';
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
      const list = openRooms(rooms).map(({ id, password, users, entries = [], game, tiebreakGF, isLocked, setup }) => {
        const battle = game && !game.isOver ? game : null;
        return {
          id, name: password, users: users.length, state: isLocked ? 'closed' : battle ? 'battle' : 'waiting',
          gf: battle?.gf ?? 0, limit: (battle ?? { tiebreakGF }).tiebreakGF ?? null,
          players: (battle?.players ?? entries).map((player) => ({ team: player.team ?? 0, dead: 'dead' in player && !!player.dead })),
          places: battle ? 0 : setup?.rules.maxPlayers ?? 9,
        };
      });
      return { rooms: ['waiting', 'battle', 'closed'].flatMap((state) => list.filter((room) => room.state === state)) };
    },
  },
} satisfies ServerMod;
