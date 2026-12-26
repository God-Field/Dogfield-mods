import {test} from 'node:test';
import assert from 'node:assert/strict';
import {desktop, open, phone, press, visit} from '#modern-tests/helpers.mjs';
import {load} from '#server/tests/mod-fixtures.mjs';

const button = (page, name, options) => page.getByRole('button', {name, ...options}).filter({visible: true});
const back = page => press(page, 'Back');

test('an account moves to another browser by text or file', async t => {
  const app = await open(t, phone, {mods: await load('save-account')}), {page} = app;
  const identity = page => page.evaluate(() => JSON.parse(localStorage.getItem('godfield.local.identity')));
  const settings = async page => { await back(page); await press(page, 'Settings'); };
  const uid = (await identity(page)).uid;
  await settings(page);
  await press(page, 'Save Account');
  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Download')]);
  assert.equal(file.suggestedFilename(), 'godfield-account.json');
  // A server at home has no clipboard for its pages.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {value: undefined}));
  await press(page, 'Copy');
  await button(page, 'Copy ✓').waitFor();
  await back(page);
  await press(page, 'Load Account');
  await page.getByLabel('Saved account').press('ControlOrMeta+V');
  const text = await page.getByLabel('Saved account').inputValue();
  assert.equal(JSON.parse(text).userName, 'Prophet');
  for (const way of ['text', 'file']) {
    const {page: other} = await visit(t, desktop, app, {name: 'Somebody'});
    const before = await identity(other);
    assert.notEqual(before.uid, uid);
    await settings(other);
    await press(other, 'Load Account');
    const field = other.getByLabel('Saved account'), load = button(other, 'Load', {exact: true});
    await field.fill('{"userName": "Thief", "token": "wrong"}');
    await load.click();
    await other.getByText('This server does not know this account.').waitFor();
    assert.deepEqual(await identity(other), before, 'a wrong text changes nothing');
    if (way === 'text') await field.fill(text);
    else await other.locator('input[type="file"]').setInputFiles(await file.path());
    await Promise.all([other.waitForEvent('load'), load.click()]);
    const name = other.getByRole('textbox', {name: 'Prophet Name'});
    await name.waitFor();
    assert.equal(await name.inputValue(), 'Prophet');
    assert.equal((await identity(other)).uid, uid);
    await name.press('Enter');
    await button(other, /Training/).waitFor();
  }
});
