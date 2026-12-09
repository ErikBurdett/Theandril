import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { aiObservationOptions, planTurn } from '../../../packages/ai/src/index';
import { exportSave } from '../../../packages/persistence/src/index';
import { applyCommand, createGame, getObservation, serializeGame, stateHash, type GameCommand } from '../../../packages/sim/src/index';
import { trackClientTerms, trackUnificationBids } from '../../../scripts/unification-pacing';

// An additional generated campaign with the opening screen's default seats,
// map and AI observation budget. Snapshot only at the start of a player turn.
const game = createGame({ seed: 20260905, pace: 'standard', size: 'standard', layout: 'continents',
  factionCount: 12, cityStateCount: 8, factionDefinitionId: 'faction.ashen_compact' });
const terms = trackClientTerms(game);
const bids = trackUnificationBids();
const refusals: { turn: number; command: GameCommand; error?: string }[] = [];
let record: { turn: number; kind: string; score: number; hash: string; counterparty: string } | undefined;
let snapshot: string | undefined;
function issue(command: GameCommand) {
  const result = applyCommand(game, command);
  terms.record(command, result);
  bids.record(game, command, result);
  if (!result.ok) refusals.push({ turn: game.turn, command, error: result.error });
  return result;
}
while (!game.victory && game.turn < 901) {
  const player = game.turnOwnerId;
  const clients = game.diplomacy.clients.filter(bond => bond.patronId === player);
  const expiring = clients.find(bond => bond.expiresTurn - game.turn <= 3);
  const longOffer = game.diplomacy.clientOffers.find(offer => offer.clientId === player && offer.terms.termTurns === 40);
  const score = longOffer ? 100 : expiring ? clients.length : 0;
  if (score > (record?.score ?? 0)) {
    record = { turn: game.turn, kind: longOffer ? 'incoming long oath' : 'expiring client oath', score, hash: stateHash(game),
      counterparty: longOffer?.patronId ?? expiring!.clientId };
    snapshot = serializeGame(game);
  }
  for (const faction of game.factions) {
    const view = getObservation(game, faction.id, aiObservationOptions(game.turn));
    bids.observe(view);
    for (const command of planTurn(view)) {
      issue(command);
      while (game.battle || game.pendingCapture) {
        if (game.battle) {
          const { attackerFactionId, defenderFactionId } = game.battle;
          const factionId = defenderFactionId === player ? player : attackerFactionId;
          assert.ok(issue({ type: 'autoResolveBattle', factionId }).ok);
        } else if (game.pendingCapture) {
          const response = planTurn(getObservation(game, game.pendingCapture.factionId, aiObservationOptions(game.turn)))[0];
          assert.ok(response?.type === 'resolveCapture' && issue(response).ok);
        }
      }
    }
  }
  assert.ok(issue({ type: 'endTurn', factionId: player }).ok);
}
assert.ok(game.victory);
if (snapshot) await writeFile(new URL('./coalition-campaign.theandril', import.meta.url), await exportSave(snapshot));
console.log(JSON.stringify({ seed: game.world.seed, pace: game.pace, layout: game.world.layout, majorRealms: 12, cityStates: 8,
  victory: game.victory, finalHash: stateHash(game), record, refusals, unificationBids: bids.summary(), clientTerms: terms.summary() }, null, 2));
