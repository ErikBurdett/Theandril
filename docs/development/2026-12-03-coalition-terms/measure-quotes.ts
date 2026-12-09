import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { aiObservationOptions } from '../../../packages/ai/src/index';
import { deserializeCampaign, importSave } from '../../../packages/persistence/src/index';
import { getObservation, stateHash } from '../../../packages/sim/src/index';

// Use the visible factions and real court contacts at the retained decision.
const bytes = await readFile(new URL('./coalition-campaign.theandril', import.meta.url));
const { game } = deserializeCampaign(await importSave(bytes));
const before = stateHash(game);
const cost = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const samples = game.factions.map(faction => {
  const options = aiObservationOptions(game.turn);
  const view = getObservation(game, faction.id, options);
  const oldIdentities = view.factions.map(({ id, definitionId, name, color }) => ({ id, definitionId, name, color }));
  const timings = [];
  for (let i = 0; i < 15; i++) {
    const start = performance.now();
    getObservation(game, faction.id, options);
    timings.push(performance.now() - start);
  }
  return { faction: faction.id, knownRealms: view.factions.length, goods: view.factions.filter(realm => realm.patronageGood).length,
    extraJsonBytes: cost(view.factions) - cost(oldIdentities), medianFullObservationMs: timings.sort((a, b) => a - b)[7] };
});
assert.equal(stateHash(game), before);
console.log(JSON.stringify({ turn: game.turn, hash: before, settlements: Object.keys(game.settlements).length,
  armies: Object.keys(game.armies).length, repetitionsPerFaction: 15, samples }, null, 2));
