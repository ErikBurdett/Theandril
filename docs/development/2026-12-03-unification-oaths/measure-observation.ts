import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { applyCommand, createGame, getObservation, stateHash, type GameCommand } from '../../../packages/sim/src/index';

// Authored diplomatic workload on generated land, using ordinary founding and
// oath commands. Run with tsx from the repository root.
const state = createGame({ seed: 74, size: 'legendary', factionCount: 40, cityStateCount: 0 });
function issue(command: GameCommand) {
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.error);
}
for (const faction of state.factions) {
  const caravan = Object.values(state.armies).find(army => army.factionId === faction.id && army.formations.some(unit => unit.unitId === 'unit.colonist'))!;
  issue({ type: 'found', factionId: faction.id, armyId: caravan.id, name: faction.name });
}
const [patron, client] = state.factions;
const neutral = state.factions.at(-1)!;
const threshold = getObservation(state, patron!.id).progression.unification!.required;
for (const faction of state.factions.slice(1, threshold)) {
  issue({ type: 'proposeClient', factionId: patron!.id, targetFactionId: faction.id, terms: { giftCoin: 0, tributeCoin: 0, termTurns: 20 } });
  issue({ type: 'respondClient', factionId: faction.id, offerId: state.diplomacy.clientOffers[0]!.id, accept: true });
}
issue({ type: 'endTurn', factionId: state.turnOwnerId });
const hash = stateHash(state);
const measurements = [patron!, client!, neutral].map(faction => {
  const timings: number[] = [];
  for (let i = 0; i < 31; i++) {
    const start = performance.now();
    getObservation(state, faction.id, { developmentCandidates: false });
    if (i > 0) timings.push(performance.now() - start);
  }
  timings.sort((a, b) => a - b);
  const view = getObservation(state, faction.id, { developmentCandidates: false });
  const pledge = view.progression.unification!.clientPledge;
  assert.equal(pledge?.pivotal, faction.id === client!.id ? true : undefined);
  const extraFields = { patronageCounterparts: view.diplomacy.patronageCounterparts, clientPledge: pledge, required: threshold };
  return { factionId: faction.id, disclosedCounterparts: view.diplomacy.patronageCounterparts?.length ?? 0,
    extraFieldsObjectBytes: Buffer.byteLength(JSON.stringify(extraFields)), medianFullObservationMs: timings[15], pledge };
});
assert.equal(stateHash(state), hash);
console.log(JSON.stringify({ size: 'legendary', cells: state.world.width * state.world.height, realms: state.factions.length,
  swornClients: state.diplomacy.clients.length, threshold, stateHash: hash, measurements }, null, 2));
