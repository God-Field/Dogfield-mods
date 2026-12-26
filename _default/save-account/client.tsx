import { useState } from 'preact/hooks';
import { ensureUser } from '#modern/app/navigation.ts';
import { getSettings } from '#modern/platform.ts';
import { CreditsButton, DialogButton } from '#modern/screens/Settings.tsx';
import { Button, Fit, TextForm, before, modTools, type ClientMod } from '#modern/mods/api.ts';

const mod = modTools('save-account');
/** Where the game keeps who this browser plays as: `uid` and `token`. */
const IDENTITY = 'godfield.local.identity';

/** What another browser needs to go on as this player. */
async function savedAccount(): Promise<string> {
  await ensureUser();
  return JSON.stringify({ userName: getSettings().userName ?? '', ...JSON.parse(localStorage.getItem(IDENTITY)!) });
}

async function copy(text: string): Promise<void> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  // Browsers only have a clipboard on secure pages, which a server at home is not.
  const field = document.createElement('textarea');
  field.value = text;
  document.body.append(field);
  field.select();
  const isCopied = document.execCommand('copy');
  field.remove();
  if (!isCopied) throw new Error('Copying failed');
}

/** Replaces the account in this browser, if the server knows the other one. */
async function takeOver(saved: string): Promise<void> {
  const { userName, uid, token } = JSON.parse(saved);
  const response = await fetch('/api/doc?path=status/user_count', { headers: { Authorization: `Bearer ${token}` } });
  if (!uid || !response.ok) throw new Error('The server does not know this account');
  localStorage.setItem(IDENTITY, JSON.stringify({ uid, token }));
  const settings = getSettings();
  settings.userName = userName || settings.userName;
  settings.clearRoomHistorySettings();
  settings.saveSettings();
  window.location.reload();
}

function download(text: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = 'godfield-account.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

function SaveDialog() {
  const [done, setDone] = useState<string | null>(null);
  const way = (name: 'copy' | 'download', save: (text: string) => unknown) => <Button class="settings-action framed" action={async () => {
    await save(await savedAccount());
    setDone(name);
  }}><Fit>{mod.text(name)}{done === name && ' ✓'}</Fit></Button>;
  return <section class="account-dialog" role="dialog" aria-label={mod.text('saveAccount')}>
    <strong><Fit>{mod.text('saveAccount')}</Fit></strong>
    <p>{mod.text('keepSecret')}</p>
    {way('copy', copy)}
    {way('download', download)}
  </section>;
}

function LoadDialog() {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [hasFailed, setFailed] = useState(false);
  const change = (next: string) => { setText(next.trim()); setFailed(false); };
  async function submit() {
    setBusy(true);
    try {
      await takeOver(text);
    } catch (error) {
      console.warn(error);
      setFailed(true);
      setBusy(false);
    }
  }
  return <section class="account-dialog" role="dialog" aria-label={mod.text('loadAccount')}>
    <strong><Fit>{mod.text('loadAccount')}</Fit></strong>
    <p data-failed={hasFailed}>{mod.text(hasFailed ? 'unknownAccount' : 'replaces')}</p>
    <label class="settings-action framed pressable"><Fit>{mod.text('chooseFile')}</Fit>
      <input type="file" accept=".json,application/json" onChange={async event => { change(await event.currentTarget.files?.[0]?.text() ?? ''); }}/>
    </label>
    <TextForm class="account-form" caption={mod.text('savedAccount')} action={mod.text('load')} value={text}
      onInput={event => change(event.currentTarget.value)} busy={busy || !text} submit={submit}/>
  </section>;
}

const AccountButtons = () => <>
  <DialogButton label={mod.text('saveAccount')}>{() => <SaveDialog />}</DialogButton>
  <DialogButton label={mod.text('loadAccount')}>{() => <LoadDialog />}</DialogButton>
</>;

export default { views: [before(CreditsButton, AccountButtons)] } satisfies ClientMod;
