import { Button, Fit, before, effect, modTools, signal, type ClientMod } from '../../modern/src/mods/api';
import { LanguageControl } from '../../modern/src/screens/Settings';

const mod = modTools('dark-mode');
/** Kept in the browser, because it is up to each player. */
const isDark = signal(localStorage.getItem('dark-mode') !== 'off');
effect(() => {
  localStorage.setItem('dark-mode', isDark.value ? 'on' : 'off');
  document.documentElement.toggleAttribute('data-dark', isDark.value);
});

const DarkSwitch = () => (
  <Button class="settings-action dark-switch" aria-pressed={isDark.value} action={() => { isDark.value = !isDark.value; }}>
    <Fit>{mod.text('dark')} {isDark.value ? '✓' : '✗'}</Fit>
  </Button>
);

export default { views: [before(LanguageControl, DarkSwitch)] } satisfies ClientMod;
