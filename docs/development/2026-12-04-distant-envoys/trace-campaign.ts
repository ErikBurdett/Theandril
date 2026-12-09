import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { aiObservationOptions, planTurn } from '../../../packages/ai/src/index';
import { exportSave } from '../../../packages/persistence/src/index';
import { applyCommand, createGame, getObservation, serializeGame, stateHash, type GameCommand, type Observation } from '../../../packages/sim/src/index';
import { trackClientTerms, trackDistantEnvoys, trackUnificationBids } from '../../../scripts/unification-pacing';

// Compare the same generated opening and record an actual player decision.
// Masking just the optional field reproduces the previous planner's inputs.
const baseline = process.argv.includes('--baseline');
const game = createGame({ seed: 20260905, pace: 'standard', size: 'standard', layout: 'continents',
  factionCount: 12, cityStateCount: 8, factionDefinitionId: 'faction.ashen_compact' });
const player = game.turnOwnerId;
const envoys = trackDistantEnvoys(game);
const terms = trackClientTerms(game);
const bids = trackUnificationBids();
const sentToPlayer = new Set<string>();
const refusals: { turn: number; command: GameCommand; error?: string }[] = [];
let position: { turn: number; kind: 'send' | 'answer'; realm: string; reports: number; hash: string } | undefined;
let snapshot: string | undefined;

function issue(command: GameCommand, view?: Observation) {
  const result = applyCommand(game, command);
  envoys.record(command, result, view);
  terms.record(command, result);
  bids.record(game, command, result);
  if (!result.ok) refusals.push({ turn: game.turn, command, error: result.error });
  if (result.ok && view && command.type === 'proposeClient' && command.targetFactionId === player
    && view.factions.find(faction => faction.id === player)?.rememberedHearths && !view.settlements.some(town => town.factionId === player)) {
    const offer = game.diplomacy.clientOffers.find(item => item.patronId === view.factionId && item.clientId === player)!;
    sentToPlayer.add(offer.id);
  }
  return result;
}

function observe(factionId: string) {
  const view = getObservation(game, factionId, aiObservationOptions(game.turn));
  if (baseline) for (const faction of view.factions) delete faction.rememberedHearths;
  return view;
}

while (!game.victory && game.turn < 901) {
  for (const faction of game.factions) {
    const view = observe(faction.id);
    const commands = planTurn(view);
    bids.observe(view);
    if (faction.id === player && !baseline && position?.kind !== 'send') {
      const dispatch = commands.find(command => command.type === 'proposeClient');
      const reports = dispatch && view.factions.find(faction => faction.id === dispatch.targetFactionId)?.rememberedHearths;
      const incoming = view.diplomacy.clientOffers.find(offer => sentToPlayer.has(offer.id));
      if (dispatch && reports && !view.settlements.some(town => town.factionId === dispatch.targetFactionId)) {
        position = { turn: game.turn, kind: 'send', realm: dispatch.targetFactionId, reports, hash: stateHash(game) };
        snapshot = serializeGame(game);
      } else if (!position && incoming) {
        const record = envoys.summary().find(item => item.patronId === incoming.patronId && item.turn === incoming.createdTurn)!;
        position = { turn: game.turn, kind: 'answer', realm: incoming.patronId, reports: record.reports, hash: stateHash(game) };
        snapshot = serializeGame(game);
      }
    }
    for (const command of commands) {
      issue(command, view);
      while (game.battle || game.pendingCapture) {
        if (game.battle) {
          const { attackerFactionId, defenderFactionId } = game.battle;
          assert.ok(issue({ type: 'autoResolveBattle', factionId: defenderFactionId === player ? player : attackerFactionId }).ok);
        } else if (game.pendingCapture) {
          const decision = planTurn(observe(game.pendingCapture.factionId))[0];
          assert.ok(decision?.type === 'resolveCapture' && issue(decision).ok);
        }
      }
    }
  }
  assert.ok(issue({ type: 'endTurn', factionId: player }).ok);
}
assert.ok(game.victory);
if (snapshot) await writeFile(new URL('./distant-envoy.theandril', import.meta.url), await exportSave(snapshot));
const hash = stateHash(game);
if (baseline) assert.equal(hash, '116612a0');
console.log(JSON.stringify({ seed: game.world.seed, majors: 12, cityStates: 8, baseline, victory: game.victory, hash,
  position, refusals, distantEnvoys: envoys.summary(), clientTerms: terms.summary(), unificationBids: bids.summary() }, null, 2));
