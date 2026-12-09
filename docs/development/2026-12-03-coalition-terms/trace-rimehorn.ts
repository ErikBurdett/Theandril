import assert from 'node:assert/strict';
import { applyCommand, createGame, getObservation, stateHash, type GameCommand, type Observation } from '../../../packages/sim/src/index';
import { planTurn } from '../../../packages/ai/src/index';

// Matched to the Long twelve-realm pacing case. Only this evidence script
// reads a client's actual hearth count; its AI always receives the ordinary view.
const state = createGame({ seed: 20260905, pace: 'long', size: 'standard', factionCount: 12 });
const patron = 'faction.rimehorn_clans';
const samples = [];
function sample(view: Observation, commands: GameCommand[]) {
  const standing = view.progression.unification!;
  const bonds = state.diplomacy.clients.filter(bond => bond.patronId === patron);
  const clients = bonds.map(bond => ({
    id: bond.clientId, began: bond.startedTurn, expires: bond.expiresTurn,
    hearths: Object.values(state.settlements).filter(town => town.factionId === bond.clientId).length,
  }));
  const visible = view.factions.filter(faction => faction.id !== patron).map(faction => ({
    id: faction.id, hearths: view.settlements.filter(town => town.factionId === faction.id).length,
    atWar: view.wars.includes(faction.id),
    bound: view.diplomacy.clients.some(bond => bond.patronId === faction.id || bond.clientId === faction.id),
    pending: view.diplomacy.clientOffers.some(offer => offer.patronId === faction.id || offer.clientId === faction.id),
    allied: view.alliances?.pacts.some(pact => pact.parties.includes(patron) && pact.parties.includes(faction.id)) ?? false,
  })).filter(faction => faction.hearths > 0);
  assert.equal(clients.reduce((sum, client) => sum + client.hearths, 0), standing.pledged);
  return { turn: view.turn, treasury: view.treasury, owned: standing.own, pledged: standing.pledged,
    required: standing.required, total: standing.total, clients, visible,
    scheduledCourtship: (view.turn + view.factions.findIndex(faction => faction.id === patron)) % 10 === 0,
    offers: commands.filter(command => command.type === 'proposeClient') };
}
function issue(command: GameCommand) {
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.error);
}
while (!state.victory && state.turn <= 900) {
  for (const faction of state.factions) {
    const view = getObservation(state, faction.id);
    const commands = planTurn(view);
    if (faction.id === patron && state.turn >= 65 && state.turn <= 125) samples.push(sample(view, commands));
    for (const command of commands) {
      issue(command);
      while (state.battle || state.pendingCapture) {
        if (state.battle) {
          const battle = state.battle;
          const controller = [battle.attackerFactionId, battle.defenderFactionId].includes(state.turnOwnerId) ? state.turnOwnerId : battle.attackerFactionId;
          issue({ type: 'autoResolveBattle', factionId: controller });
        } else if (state.pendingCapture) {
          const decision = planTurn(getObservation(state, state.pendingCapture.factionId))[0];
          assert.equal(decision?.type, 'resolveCapture');
          issue(decision!);
        }
      }
    }
  }
  issue({ type: 'endTurn', factionId: state.turnOwnerId });
}
assert.ok(state.victory);
console.log(JSON.stringify({ seed: state.world.seed, pace: state.pace, patron, finalTurn: state.turn,
  winner: state.victory.factionId, path: state.victory.path, hash: stateHash(state), samples }, null, 2));
