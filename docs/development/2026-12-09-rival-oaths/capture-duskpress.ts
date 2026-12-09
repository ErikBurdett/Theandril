import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { aiObservationOptions, planTurn } from '../../../packages/ai/src/index';
import { exportSave } from '../../../packages/persistence/src/index';
import { applyCommand, createGame, deserializeGame, getObservation, serializeGame, stateHash, type GameCommand, type GameState } from '../../../packages/sim/src/index';

const game = createGame({ seed: 74, size: 'tiny', pace: 'standard', factionCount: 4, cityStateCount: 4,
  layout: 'continents', factionDefinitionId: 'faction.ashen_compact' });
const player = game.turnOwnerId, target = 'citystate.duskpress', rival = 'faction.reedbound_council';

function issue(state: GameState, command: GameCommand) {
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.error);
  return result;
}

function round(state: GameState, automatePlayer: boolean) {
  for (const faction of state.factions) {
    if (!automatePlayer && faction.id === player) continue;
    const view = getObservation(state, faction.id, aiObservationOptions(state.turn));
    for (const command of planTurn(view)) {
      issue(state, command);
      while (state.battle || state.pendingCapture) {
        if (state.battle) {
          const { attackerFactionId, defenderFactionId } = state.battle;
          const involved = attackerFactionId === player || defenderFactionId === player;
          assert.ok(automatePlayer || !involved, 'A manual seat would need to resolve this battle.');
          issue(state, { type: 'autoResolveBattle', factionId: involved ? player : attackerFactionId });
        } else if (state.pendingCapture) {
          const owner = state.pendingCapture.factionId;
          assert.ok(automatePlayer || owner !== player, 'A manual seat would need to resolve this capture.');
          const choice = planTurn(getObservation(state, owner, aiObservationOptions(state.turn)))[0];
          assert.ok(choice?.type === 'resolveCapture');
          issue(state, choice);
        }
      }
    }
  }
  issue(state, { type: 'endTurn', factionId: player });
}

while (game.turn < 139) round(game, true);
const original = serializeGame(game);
const seal = stateHash(game);
assert.equal(seal, 'd691d5cd');
const before = getObservation(game, player);
const originalBond = before.diplomacy.clients.find(bond => bond.clientId === target);
assert.equal(originalBond?.patronId, rival);
assert.equal(originalBond.expiresTurn, 140);
await writeFile(new URL('./duskpress.theandril', import.meta.url), await exportSave(original));

const war = deserializeGame(original);
const declared = issue(war, { type: 'declareWar', factionId: player, targetFactionId: target });
const call = declared.events.find(event => event.type === 'patronage_answered' && event.factionId === player);
assert.ok(call);

const peaceful = deserializeGame(original);
round(peaceful, false);
assert.ok(!peaceful.diplomacy.clients.some(bond => bond.clientId === target));
issue(peaceful, { type: 'proposeClient', factionId: player, targetFactionId: target, terms: { giftCoin: 40, tributeCoin: 3, termTurns: 40 } });
round(peaceful, false);
const signed = peaceful.diplomacy.clients.find(bond => bond.patronId === player && bond.clientId === target);
assert.equal(signed?.startedTurn, 140);
console.log(JSON.stringify({ seed: game.world.seed, turn: game.turn, seal, originalBond, warsBefore: before.wars, warsAfter: getObservation(war, player).wars,
  targetArmiesInSight: before.armies.filter(army => army.factionId === target).length, targetCentersInSight: before.settlements.filter(town => town.factionId === target).length,
  patronArmiesInSight: before.armies.filter(army => army.factionId === rival).length, patronCentersInSight: before.settlements.filter(town => town.factionId === rival).length,
  warAnnouncement: call.message, signed, peacefulTurn: peaceful.turn, warSeal: stateHash(war), peacefulSeal: stateHash(peaceful) }, null, 2));
