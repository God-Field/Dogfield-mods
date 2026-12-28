import { modTools, type ClientMod } from '#modern/mods/api.ts';
import { originalModes } from '#modern/platform.ts';

const mod = modTools('hide-original-modes');
originalModes.canHide = () => mod.isOn;

export default {} satisfies ClientMod;
