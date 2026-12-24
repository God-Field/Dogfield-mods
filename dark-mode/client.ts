import type {ClientHooks, ClientMod} from '../../src/mods';
import {playSound, sounds} from '../../src/services/audio';

const storageKey = 'dark-mode';

export default (mod: ClientMod): ClientHooks => {
  const root = document.documentElement;
  const saved = localStorage.getItem(storageKey);
  root.classList.toggle('dark', saved ? saved === 'on' : matchMedia('(prefers-color-scheme: dark)').matches);

  const createSwitch = () => {
    const button = document.createElement('button');
    button.className = 'dark-mode-switch';
    button.type = 'button';
    button.setAttribute('role', 'switch');
    button.textContent = mod.text('dark');
    button.ariaChecked = String(root.classList.contains('dark'));
    button.addEventListener('click', () => {
      playSound(sounds.click);
      const dark = root.classList.toggle('dark');
      localStorage.setItem(storageKey, dark ? 'on' : 'off');
      for (const other of document.querySelectorAll('.dark-mode-switch')) other.ariaChecked = String(dark);
    });
    return button;
  };

  return {
    page({name, element, mobile}) {
      if (name !== 'settings') return;
      element.append(createSwitch());
      mobile?.append(createSwitch());
    },
  };
};
