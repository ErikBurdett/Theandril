import { describe, expect, it } from 'vitest';
import { CAMPAIGN_PACES, UNIFICATION_VICTORY } from '@theandril/content';
import { unificationCampaign } from '../../test-fixtures/src/victory-fixture';
import { refreshAuthoredSight } from '../../test-fixtures/src/authored-land';
import { applyCommand, applyCommandForVersion, createGame, deserializeGame, getObservation, serializeGame, serializeGameForVersion, stateHash, type GameState } from './index';
import { withRules } from './rules';

const endTurn = (state: GameState) => expect(applyCommand(state, { type: 'endTurn', factionId: state.turnOwnerId })).toMatchObject({ ok: true });
const bid = (state: GameState) => state.projects.find(project => project.projectId === UNIFICATION_VICTORY.id);
const window = CAMPAIGN_PACES.short.projectActiveTurns;

describe('Unification victory (rules 19)', () => {
  it('opens a public bid at the capital and wins after holding the majority through the window', () => {
    const state = unificationCampaign(), player = state.turnOwnerId, rival = state.factions[1]!.id;
    expect(getObservation(state, player).progression.unification).toMatchObject({ held: 8, total: 9, minimum: 8, required: 8, blockers: [] });
    expect(getObservation(state, rival).progression.unification!.blockers).toEqual(expect.arrayContaining([expect.stringContaining('more than two thirds')]));
    endTurn(state);
    expect(bid(state)).toMatchObject({ factionId: player, settlementId: state.land.capitals[player], status: 'active', progress: 0, requiredTurns: window });
    // The bid and its location are public to rivals.
    expect(getObservation(state, rival).projects.some(project => project.projectId === UNIFICATION_VICTORY.id && project.factionId === player)).toBe(true);
    endTurn(state);
    const resumed = deserializeGame(serializeGame(state));
    expect(stateHash(resumed)).toBe(stateHash(state));
    for (let turn = 1; turn < window; turn++) { endTurn(state); endTurn(resumed); }
    expect(state.victory).toMatchObject({ path: 'unification', factionId: player, projectId: bid(state)!.id });
    expect(stateHash(resumed)).toBe(stateHash(state));
    expect(stateHash(deserializeGame(serializeGame(state)))).toBe(stateHash(state));
  });

  it('ends the bid when the realm loses its majority or its capital', () => {
    const lost = unificationCampaign(), rival = lost.factions[1]!.id;
    endTurn(lost);
    for (const town of Object.values(lost.settlements).filter(town => town.factionId === lost.turnOwnerId && town.id !== lost.land.capitals[lost.turnOwnerId]).slice(0, 3)) town.factionId = rival;
    endTurn(lost);
    expect(bid(lost)).toMatchObject({ status: 'cancelled', statusReason: 'The realm no longer holds two thirds of the world’s hearths; the unification bid ended.' });
    expect(lost.victory).toBeNull();

    const fallen = unificationCampaign();
    endTurn(fallen);
    fallen.settlements[bid(fallen)!.settlementId]!.factionId = fallen.factions[1]!.id;
    endTurn(fallen);
    expect(bid(fallen)).toMatchObject({ status: 'cancelled', statusReason: 'The host capital fell; the unification bid ended.' });
  });

  it('is absent from historical rules and refused by older envelopes', () => {
    const state = unificationCampaign();
    expect(applyCommandForVersion(state, { type: 'endTurn', factionId: state.turnOwnerId }, 18)).toMatchObject({ ok: true });
    expect(bid(state)).toBeUndefined();
    // A bid-free rules-18 envelope loads into rules 19 unchanged.
    expect(stateHash(deserializeGame(serializeGameForVersion(state, 18)))).toBe(stateHash(state));
    endTurn(state);
    expect(bid(state)).toBeDefined();
    expect(() => serializeGameForVersion(state, 18)).toThrow('unification bid');
    expect(() => applyCommandForVersion(state, { type: 'endTurn', factionId: state.turnOwnerId }, 18)).toThrow('Historical rules cannot execute unification bids.');
  });
});

describe('a bid lost to politics (rules 22 pledges, rules 39 counterplay)', () => {
  it('ends when a client whose pledged hearths carried the bid renounces its oath', () => {
    const state = unificationCampaign(), player = state.turnOwnerId, rival = state.factions[1]!.id;
    // Six own hearths of nine are not two thirds; three pledged by a client are.
    for (const town of Object.values(state.settlements).filter(town => town.factionId === player && town.id !== state.land.capitals[player]).slice(0, 2)) town.factionId = rival;
    refreshAuthoredSight(state);
    state.factions[0]!.treasury = 200;
    expect(getObservation(state, player).progression.unification!.blockers).toEqual(expect.arrayContaining([expect.stringContaining('more than two thirds')]));
    // The same six of nine qualified under the original strictly-over-half bid.
    withRules(state, 20, () => expect(getObservation(state, player).progression.unification).toMatchObject({ held: 6, total: 9, minimum: 6, required: 6, blockers: [] }));
    expect(applyCommand(state, { type: 'proposeClient', factionId: player, targetFactionId: rival, terms: { giftCoin: 40, tributeCoin: 2, termTurns: 20 } })).toMatchObject({ ok: true });
    const offer = state.diplomacy.clientOffers[0]!;
    expect(applyCommand(state, { type: 'respondClient', factionId: rival, offerId: offer.id, accept: true })).toMatchObject({ ok: true });
    expect(getObservation(state, player).progression.unification).toMatchObject({ own: 6, pledged: 3, held: 9, total: 9, blockers: [] });
    expect(getObservation(state, rival).progression.unification).not.toHaveProperty('clientPledge');
    endTurn(state);
    expect(bid(state)).toMatchObject({ factionId: player, status: 'active', progress: 0 });
    const pledge = getObservation(state, rival).progression.unification!.clientPledge;
    expect(pledge).toEqual({ bidId: bid(state)!.id, patronId: player, held: 9, required: 8, pledged: 3, heldAfterWithdrawal: 6, pivotal: true, settlementId: state.land.capitals[rival] });
    expect(getObservation(deserializeGame(serializeGame(state)), rival).progression.unification!.clientPledge).toEqual(pledge);
    expect(getObservation(state, player).progression.unification).not.toHaveProperty('clientPledge');
    withRules(state, 21, () => expect(getObservation(state, rival).progression.unification).not.toHaveProperty('clientPledge'));
    // The client withdraws its hearths; the bid survives only until the round closes.
    expect(applyCommand(state, { type: 'renounceClient', factionId: rival })).toMatchObject({ ok: true });
    expect(getObservation(state, rival).progression.unification).not.toHaveProperty('clientPledge');
    expect(bid(state)).toMatchObject({ status: 'active' });
    endTurn(state);
    expect(bid(state)).toMatchObject({ status: 'cancelled', statusReason: 'The realm no longer holds two thirds of the world’s hearths; the unification bid ended.' });
    expect(state.victory).toBeNull();
    expect(stateHash(deserializeGame(serializeGame(state)))).toBe(stateHash(state));
  });

  it('quotes a strict two-thirds majority to each sworn client while other realms see only the public bid', () => {
    const state = createGame({ seed: 74, size: 'standard', factionCount: 12, cityStateCount: 0, pace: 'short' });
    const [patron, client] = state.factions.map(faction => faction.id) as [string, string, ...string[]];
    const neutral = state.factions[11]!.id;
    expect(getObservation(state, patron).progression.unification).toMatchObject({ held: 0, total: 0, required: 8 });
    withRules(state, 20, () => expect(getObservation(state, patron).progression.unification).toMatchObject({ total: 0, required: 6 }));
    for (const realm of state.factions) {
      const caravan = Object.values(state.armies).find(army => army.factionId === realm.id && army.formations.some(formation => formation.unitId === 'unit.colonist'))!;
      expect(applyCommand(state, { type: 'found', factionId: realm.id, armyId: caravan.id, name: realm.name })).toMatchObject({ ok: true });
    }
    withRules(state, 20, () => expect(getObservation(state, patron).progression.unification).toMatchObject({ total: 12, minimum: 6, required: 7 }));
    const swear = (realmId: string) => {
      expect(applyCommand(state, { type: 'proposeClient', factionId: patron, targetFactionId: realmId, terms: { giftCoin: 0, tributeCoin: 0, termTurns: 20 } })).toMatchObject({ ok: true });
      expect(applyCommand(state, { type: 'respondClient', factionId: realmId, offerId: state.diplomacy.clientOffers[0]!.id, accept: true })).toMatchObject({ ok: true });
    };
    for (const realm of state.factions.slice(1, 9)) swear(realm.id);
    endTurn(state);
    const view = getObservation(state, client);
    expect(view.progression.unification).toMatchObject({ held: 1, total: 12, minimum: 8, required: 9 });
    expect(view.progression.unification!.clientPledge).toEqual({ bidId: bid(state)!.id, patronId: patron, held: 9, required: 9, pledged: 1, heldAfterWithdrawal: 8, pivotal: true, settlementId: state.land.capitals[client] });
    expect(view.settlements.some(town => town.id === state.land.capitals[neutral])).toBe(false);
    const observer = getObservation(state, neutral);
    expect(observer.projects).toContainEqual(bid(state));
    expect(observer.progression.unification).not.toHaveProperty('clientPledge');
    // One extra oath takes this client's withdrawal exactly to the winning threshold.
    const last = state.factions[9]!.id;
    swear(last);
    expect(getObservation(state, client).progression.unification!.clientPledge).toMatchObject({ held: 10, required: 9, heldAfterWithdrawal: 9, pivotal: false });
    expect(applyCommand(state, { type: 'renounceClient', factionId: client })).toMatchObject({ ok: true });
    endTurn(state);
    expect(bid(state)).toMatchObject({ status: 'active', progress: 1 });
    expect(applyCommand(state, { type: 'renounceClient', factionId: last })).toMatchObject({ ok: true });
    const remainingClient = state.factions[2]!.id;
    expect(getObservation(state, remainingClient).progression.unification!.clientPledge).toMatchObject({ held: 8, required: 9, heldAfterWithdrawal: 7, pivotal: false });
    endTurn(state);
    expect(bid(state)).toMatchObject({ status: 'cancelled' });
    expect(getObservation(state, remainingClient).progression.unification).not.toHaveProperty('clientPledge');
  });
});
