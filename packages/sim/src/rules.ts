import type { GameState } from './types';

export type RulesVersion = 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | 50 | 51 | 52 | 53 | 54 | 55 | 56 | 57 | 58 | 59 | 60 | 61 | 62 | 63 | 64 | 65 | 66 | 67 | 68 | 69 | 70 | 71 | 72 | 73 | 74 | 75 | 76 | 77 | 78 | 79 | 80 | 81 | 82 | 83;
const activeRules = new WeakMap<GameState, RulesVersion>();
/** The rules a campaign plays by when none are pinned, and the rules a new campaign is created under when none are asked for. */
export const CURRENT_RULES: RulesVersion = 83;
export const rulesVersion = (state: GameState): RulesVersion => activeRules.get(state) ?? CURRENT_RULES;
export const LEGACY_UNIT_IDS = new Set(['unit.colonist', 'unit.scout', 'unit.guard']);
/** Frozen IDs: checking today's catalog would permit resealed future content in old saves. */
export const PRE_SPECIALIST_UNIT_IDS = new Set(['unit.colonist', 'unit.scout', 'unit.guard', 'unit.spearman', 'unit.heavy_infantry', 'unit.cavalry', 'unit.transport', 'unit.coastal_warship', 'unit.ocean_warship']);

/** Execution context only, never canonical state; historical records select their own rules. */
export function withRules<T>(state: GameState, version: RulesVersion, run: () => T): T {
  const previous = activeRules.get(state);
  activeRules.set(state, version);
  try { return run(); }
  finally { if (previous === undefined) activeRules.delete(state); else activeRules.set(state, previous); }
}
