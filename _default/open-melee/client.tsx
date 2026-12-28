import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { Button, Fit, TextForm, createRoom, modTools, mode, openDialog, openMode, state, useSignal, userName, type ClientMod } from '#modern/mods/api.ts';
import { TeamIcon } from '#modern/design/teams.tsx';
import { allTeams } from '#modern/platform.ts';

const mod = modTools('open-melee');
const REFRESH_MS = 2000, NAME_LENGTH = 20;

/** `places` is how many players fit, or 0 during a battle. */
interface OpenRoom {
  id: string; name: string; users: number; state: 'waiting' | 'battle' | 'closed'; gf: number; limit: number | null;
  players: { team: number; dead: boolean }[]; places: number;
}

/** The first free name, because rooms with the same name are the same room. */
function freeName(name: string, rooms: readonly OpenRoom[]): string {
  let free = name;
  for (let count = 2; rooms.some((room) => room.name === free); count++) free = `${name} ${count}`;
  return free;
}

/** Looks like the dialog for the password of Hidden Melee. */
const NewRoom = ({ rooms }: { rooms: readonly OpenRoom[] }) => {
  const name = useSignal(mod.text('room', { name: userName.value }).slice(0, NAME_LENGTH)), isBusy = useSignal(false);
  const create = async () => {
    if (!name.value.trim()) return;
    isBusy.value = true;
    await createRoom(mode.value!, freeName(name.value.trim(), rooms)).finally(() => { isBusy.value = false; });
  };
  return <TextForm dialog class="password-form" caption={mod.text('roomName')} action={mod.text('create')} maxLength={NAME_LENGTH}
    value={name.value} onInput={(event) => { name.value = event.currentTarget.value; }} busy={isBusy.value} submit={create} />;
};

const RoomRow = ({ id, name, users, state: status, gf, limit, players, places }: OpenRoom) => (
  <Button class="open-room" data-state={status} disabled={status === 'closed'} action={() => openMode(mode.value, id)}>
    <span class="room-status"><Fit>{mod.text(status)}</Fit></span>
    <span class="room-name"><Fit>{name}</Fit></span>
    <span class="room-gf" data-limited={limit !== null}>G.F.<b>{gf}{limit !== null && ` /${limit}`}</b></span>
    <span class="room-players">
      {players.map(({ team, dead }, index) => <TeamIcon key={index} team={allTeams[team]} class={dead ? 'dead' : ''} />)}
      {Array.from({ length: places - players.length }, () => <i />)}
    </span>
    <span class="room-users"><Fit>{state.translations.getMenuText('userCount').replace('{{count}}', String(users))}</Fit></span>
  </Button>
);

/** Other mods can show the rooms of their own mode with it, which their server.ts lists with `listRooms`. */
export const Rooms = ({ list = () => mod.query('list'), children }: { list?: () => Promise<{ rooms: OpenRoom[] }>; children?: ComponentChildren }) => {
  const rooms = useSignal<OpenRoom[] | null>(null);
  useEffect(() => {
    const load = () => list().then((answer) => { rooms.value = answer.rooms; }, () => {});
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const openForm = () => openDialog({ label: mod.text('roomName'), content: () => <NewRoom rooms={rooms.value ?? []} /> });
  return (
    <section class="open-rooms">
      <Button class="new-room" action={openForm}><Fit>{mod.text('newRoom')}</Fit></Button>
      {rooms.value?.map((room) => <RoomRow key={room.id} {...room} />)}
      {rooms.value?.length === 0 && <Fit class="no-rooms">{mod.text('none')}</Fit>}
      {children}
    </section>
  );
};

/** A screen with the name of a mode opens for that mode. */
export default { screens: { 'open-melee': Rooms } } satisfies ClientMod;
