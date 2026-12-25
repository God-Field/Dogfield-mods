import { useEffect } from 'preact/hooks';
import { Button, Fit, TextForm, createRoom, modTools, mode, openMode, useSignal, userName, type ClientMod } from '../../modern/src/mods/api';

const mod = modTools('open-rooms');
const REFRESH_MS = 2000, NAME_LENGTH = 20;

interface OpenRoom { id: string; name: string; players: number; state: 'waiting' | 'battle' | 'closed' }

/** The first free name, because rooms with the same name are the same room. */
function freeName(name: string, rooms: readonly OpenRoom[]): string {
  let free = name;
  for (let count = 2; rooms.some((room) => room.name === free); count++) free = `${name} ${count}`;
  return free;
}

const Rooms = () => {
  const rooms = useSignal<OpenRoom[] | null>(null);
  const name = useSignal(mod.text('room', { name: userName.value }).slice(0, NAME_LENGTH));
  const isBusy = useSignal(false);
  useEffect(() => {
    const load = () => mod.query('list').then((answer) => { rooms.value = answer.rooms; }, () => {});
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const create = async () => {
    if (!name.value.trim()) return;
    isBusy.value = true;
    await createRoom(mode.value!, freeName(name.value.trim(), rooms.value ?? [])).finally(() => { isBusy.value = false; });
  };
  return (
    <section class="open-rooms">
      <TextForm class="new-room" caption={mod.text('roomName')} action={mod.text('create')} maxLength={NAME_LENGTH}
        value={name.value} onInput={(event) => { name.value = event.currentTarget.value; }} busy={isBusy.value} submit={create} />
      <div class="room-list">
        {rooms.value?.length === 0 && <Fit class="no-rooms">{mod.text('none')}</Fit>}
        {rooms.value?.map(({ id, name, players, state }) => (
          <Button key={id} class="open-room framed" data-state={state} disabled={state === 'closed'} action={() => openMode(mode.value, id)}>
            <Fit>{name}</Fit><Fit>{mod.text(state, { count: players })}</Fit>
          </Button>
        ))}
      </div>
    </section>
  );
};

/** A screen with the name of a mode opens for that mode. */
export default { screens: { 'open-rooms': Rooms } } satisfies ClientMod;
