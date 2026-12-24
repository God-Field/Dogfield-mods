import type { ServerMod } from '../../server/mods.ts';
import type { Disease } from '../../src/domain/rules.ts';

const illnesses: Record<string, Disease[] | undefined> = {
  usual: undefined,
  // Hell gets worse than the original, and nothing heals.
  deadly: [{ id: 'cold', damage: 2 }, { id: 'fever', damage: 4 }, { id: 'hell', damage: 10 }],
  harmless: [{ id: 'cold', damage: 0 }, { id: 'fever', damage: 0 }, { id: 'hell', damage: 0 }, { id: 'heaven', damage: -5 }],
};

export default {
  settings: {
    startingHp: { default: 40, min: 1, max: 999 },
    maxStats: { default: 99, min: 10, max: 999 },
    initialItems: { default: 9, min: 1, max: 36 },
    maxItems: { default: 18, min: 9, max: 36 },
    maxPlayers: { default: 9, min: 2, max: 16 },
    maxTeams: { default: 4, min: 2, max: 8 },
    turnSeconds: { default: 60, min: 10, max: 300 },
    illness: { default: 'usual', options: Object.keys(illnesses) },
    busyGuardians: { default: false },
  },
  rules({ settings }, rules) {
    const { maxStats, illness, busyGuardians, ...numbers } = settings['house-rules'];
    return {
      ...numbers,
      maxHp: maxStats,
      maxMp: maxStats,
      maxCp: maxStats,
      diseases: illnesses[illness] ?? rules.diseases,
      guardianActionPercent: busyGuardians ? 75 : rules.guardianActionPercent,
    };
  },
} satisfies ServerMod;
