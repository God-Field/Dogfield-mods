import type { RoomService } from '#server/rooms/service.ts';
import type { ServerMod } from '#server/mods.ts';

const openRooms = (rooms: RoomService, searched: string) => [...rooms.store.roomDocuments()]
  .map(([path, room]) => ({ ...room, mode: path.split('/')[1], id: path.split('/')[3] }))
  .filter(({ mode, users }) => mode === searched && users.length > 0);

/** For client.tsx. The mode is like Hidden Melee, whose rooms have a password: here it is the name of the room. */
export const listRooms = (mode: string) => ({ rooms }: { rooms: RoomService }) => {
  const list = openRooms(rooms, mode).map(({ id, password, users, entries = [], game, tiebreakGF, isLocked, setup }) => {
    const battle = game && !game.isOver ? game : null;
    return {
      id, name: password, users: users.length, state: isLocked ? 'closed' : battle ? 'battle' : 'waiting',
      gf: battle?.gf ?? 0, limit: (battle ?? { tiebreakGF }).tiebreakGF ?? null,
      players: (battle?.players ?? entries).map((player) => ({ team: player.team ?? 0, dead: 'dead' in player && !!player.dead })),
      places: battle ? 0 : setup?.rules.maxPlayers ?? 9,
    };
  });
  return { rooms: ['waiting', 'battle', 'closed'].flatMap((state) => list.filter((room) => room.state === state)) };
};

export default { queries: { list: listRooms('open-melee') } } satisfies ServerMod;
