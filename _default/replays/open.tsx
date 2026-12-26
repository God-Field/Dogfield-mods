import { show } from '#modern/app/navigation.ts';
import { modTools, openDialog, page } from '#modern/mods/api.ts';
import { getFirebaseIdToken } from '#modern/platform.ts';
import { ID } from './id.ts';
import { enterReplay, readRecording, ReplayError, type ReplayFile } from './recording.ts';
import { Replay } from './replay.ts';

const mod = modTools(ID);

async function load(id: string): Promise<ReplayFile> {
  const response = await fetch(`/api/replays/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${await getFirebaseIdToken()}` } });
  if (!response.ok) throw new Error(`Loading a replay failed with status ${response.status}`);
  return await response.json() as ReplayFile;
}

function explain(error: unknown): void {
  console.error(error);
  const message = error instanceof ReplayError ? error.message : mod.text('loadFailed');
  openDialog({ label: mod.text('replays'), content: () => <p class="replay-message" role="alert">{message}</p> });
}

/** Shows a replay file. `viewer` is the number of the player whose hand is open at first. */
function open(data: unknown, viewer: number | null): void {
  const recording = readRecording(data), { mode } = recording;
  // The battle needs the rules from the beginning.
  enterReplay(recording);
  show({ name: 'mod', mod: ID, screen: 'replay', mode, props: { replay: new Replay(recording, viewer) }, from: page.peek() });
}

export async function watchReplay(id: string, viewer: number | null = null): Promise<void> {
  const from = page.peek();
  try {
    const file = await load(id);
    // The player may have gone somewhere else in the meantime.
    if (page.peek() === from) open(file, viewer);
  } catch (error) {
    explain(error);
  }
}

export async function openReplayFile(file: File): Promise<void> {
  try {
    open(await file.text().then(JSON.parse).catch(() => null), null);
  } catch (error) {
    explain(error);
  }
}

export async function downloadReplay(id: string): Promise<void> {
  try {
    const file = await load(id), link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
    link.download = `god-field-${file.endedAt.slice(0, 10)}-${id.slice(0, 6)}.json`;
    link.click();
    // Some browsers read the file only after the click.
    window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  } catch (error) {
    explain(error);
  }
}
