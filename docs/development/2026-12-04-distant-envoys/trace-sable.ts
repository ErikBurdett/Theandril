import assert from 'node:assert/strict';
import { planTurn } from '../../../packages/ai/src/index';
import { answerPatronage } from '../../../packages/ai/src/diplomacy';
import { applyCommand, createGame, getObservation, stateHash, type GameCommand, type Observation } from '../../../packages/sim/src/index';
import { clientProposalObjection } from '../../../packages/sim/src/clients';

// Match the Long headline case's view, controller and command order exactly.
// Personal observations drive orders. Only the independent witness below reads the world.
const state = createGame({ seed: 20260905, pace: 'long', size: 'standard', factionCount: 12 });
const sable = 'faction.sable_steppe';
const terms = { giftCoin: 40, tributeCoin: 3, termTurns: 40 };
const opportunities = [];
const decisions = [];
let peak;
function court(view: Observation) {
  return view.factions.filter(realm => realm.id !== sable).map(realm => ({
    realm: realm.name,
    visible: view.settlements.filter(town => town.factionId === realm.id).length,
    reported: realm.rememberedHearths ?? 0,
    atWar: view.wars.includes(realm.id),
    allied: view.alliances?.pacts.some(pact => pact.parties.includes(sable) && pact.parties.includes(realm.id)) ?? false,
    patron: view.diplomacy.clients.find(bond => bond.clientId === realm.id)?.patronId,
    clients: view.diplomacy.clients.filter(bond => bond.patronId === realm.id).map(bond => bond.clientId),
    pending: view.diplomacy.clientOffers.some(offer => offer.patronId === realm.id || offer.clientId === realm.id),
  }));
}
function issue(command: GameCommand) {
  const result = applyCommand(state, command);
  assert.ok(result.ok, result.error);
}
while (!state.victory && state.turn <= 900) {
  for (const faction of state.factions) {
    const view = getObservation(state, faction.id);
    const orders = planTurn(view);
    if (faction.id === sable && state.turn >= 140 && state.turn <= 184) {
      const standing = view.progression.unification!;
      const scheduled = (view.turn + view.factions.findIndex(realm => realm.id === sable)) % 10 === 0;
      if (scheduled || view.turn === 154) {
        const observed = court(view);
        opportunities.push({ turn: view.turn, scheduled, held: standing.held, own: standing.own, required: standing.required,
          eligibleBySizeAndTies: observed.filter(realm => !realm.atWar && !realm.allied && !realm.pending && !realm.patron && !realm.clients.length
            && (realm.visible || realm.reported) > 0 && (realm.visible || realm.reported) < standing.own).map(realm => realm.realm),
          offeredTo: orders.find(command => command.type === 'proposeClient')?.targetFactionId ?? null });
        if (view.turn === 154) {
          assert.deepEqual([standing.held, standing.pledged, standing.required], [29, 23, 45]);
          const allTowns = Object.values(state.settlements);
          peak = { turn: view.turn, standing, capital: view.settlements.find(town => town.id === state.land.capitals[sable])?.name,
            treasury: view.treasury, observed,
            witnessOnly: state.factions.filter(other => other.id !== sable).map(other => ({
              realm: other.name, hearths: allTowns.filter(town => town.factionId === other.id).length,
              swornToSableUntil: state.diplomacy.clients.find(bond => bond.patronId === sable && bond.clientId === other.id)?.expiresTurn,
              proposalObjection: clientProposalObjection(state, sable, other.id, terms),
            })) };
        }
      }
    }
    for (const order of orders) {
      if (state.turn >= 135 && state.turn <= 185 && order.type === 'respondClient') {
        const offer = view.diplomacy.clientOffers.find(item => item.id === order.offerId);
        if (offer?.patronId === sable) decisions.push({ sent: offer.createdTurn, answer: view.turn, realm: faction.name, accepted: order.accept, reason: answerPatronage(view)?.reasons[0] });
      }
      issue(order);
      while (state.battle || state.pendingCapture) {
        if (state.battle) {
          const { attackerFactionId, defenderFactionId } = state.battle;
          issue({ type: 'autoResolveBattle', factionId: defenderFactionId === state.turnOwnerId ? state.turnOwnerId : attackerFactionId });
        } else if (state.pendingCapture) {
          const decision = planTurn(getObservation(state, state.pendingCapture.factionId))[0];
          assert.ok(decision?.type === 'resolveCapture');
          issue(decision);
        }
      }
    }
  }
  issue({ type: 'endTurn', factionId: state.turnOwnerId });
}
assert.ok(peak);
assert.equal(stateHash(state), 'b1121c73');
console.log(JSON.stringify({ seed: state.world.seed, pace: state.pace, realm: sable, peak, opportunities, decisions, victory: state.victory, hash: stateHash(state) }, null, 2));
