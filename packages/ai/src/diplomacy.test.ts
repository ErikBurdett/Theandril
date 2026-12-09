import { expect, test } from 'vitest';
import { applyCommand, createGame, getObservation, type GameState } from '@theandril/sim';
import { borderBattleCampaign } from '../../test-fixtures/src/combat-fixture';
import { rebaseAuthoredLand, refreshAuthoredSight } from '../../test-fixtures/src/authored-land';
import { proposePatronage } from './diplomacy';
import { planTurn, planTurnWithReasons } from './index';

function wartime(turns = 0): GameState {
  const state = borderBattleCampaign();
  const targetFactionId = state.factions[1]!.id;
  expect(applyCommand(state, { type: 'declareWar', factionId: state.turnOwnerId, targetFactionId }).ok).toBe(true);
  for (let turn = 0; turn < turns; turn++) expect(applyCommand(state, { type: 'endTurn', factionId: state.turnOwnerId }).ok).toBe(true);
  return state;
}

test('AI seeks an affordable peace after a prolonged war without issuing contradictory attacks', () => {
  const state = wartime(8);
  const view = getObservation(state, state.turnOwnerId);
  const original = structuredClone(view);
  const plan = planTurnWithReasons(view);
  expect(plan.commands).toEqual([{ type: 'proposePeace', factionId: view.factionId, targetFactionId: state.factions[1]!.id, terms: { offerCoin: 0, requestCoin: 0, truceTurns: 10 } }]);
  expect(plan.reasons.join(' ')).toContain('8 turns of war');
  expect(view).toEqual(original);
  expect(applyCommand(state, plan.commands[0]).ok).toBe(true);
  expect(planTurn(getObservation(state, state.turnOwnerId)).some(command => command.type === 'proposePeace')).toBe(false);
});

test('AI responds using shared valuation and respects the resulting binding peace', () => {
  const state = wartime(8);
  const enemy = state.factions[1]!.id;
  expect(applyCommand(state, { type: 'proposePeace', factionId: enemy, targetFactionId: state.turnOwnerId, terms: { offerCoin: 0, requestCoin: 0, truceTurns: 10 } }).ok).toBe(true);
  const plan = planTurnWithReasons(getObservation(state, state.turnOwnerId));
  expect(plan.commands).toHaveLength(1);
  expect(plan.commands[0]).toMatchObject({ type: 'respondPeace', accept: true });
  expect(plan.reasons.join(' ')).toContain('prolonged war');
  expect(applyCommand(state, plan.commands[0]).ok).toBe(true);
  expect(state.wars).toEqual([]);
  const protectedPlan = planTurn(getObservation(state, state.turnOwnerId));
  expect(protectedPlan.some(command => ['declareWar', 'attack', 'besiege'].includes(command.type))).toBe(false);
  for (const command of protectedPlan) expect(applyCommand(state, command).ok).toBe(true);
});

test('AI rejects unaffordable reparations and retains the explanation', () => {
  const state = wartime();
  expect(applyCommand(state, { type: 'proposePeace', factionId: state.factions[1]!.id, targetFactionId: state.turnOwnerId, terms: { offerCoin: 0, requestCoin: 100, truceTurns: 10 } }).ok).toBe(true);
  const plan = planTurnWithReasons(getObservation(state, state.turnOwnerId));
  expect(plan.commands[0]).toMatchObject({ type: 'respondPeace', accept: false });
  expect(plan.reasons.join(' ')).toContain('no longer fund');
  expect(applyCommand(state, plan.commands[0]).ok).toBe(true);
  expect(state.wars).toHaveLength(1);
});

test('AI legally rejects a payment offer whose proposer spends the promised coin', () => {
  const state = wartime();
  const proposerId = state.turnOwnerId;
  const recipientId = state.factions[1]!.id;
  const town = Object.values(state.settlements).find(settlement => settlement.factionId === proposerId)!;
  expect(applyCommand(state, { type: 'proposePeace', factionId: proposerId, targetFactionId: recipientId, terms: { offerCoin: 40, requestCoin: 0, truceTurns: 10 } }).ok).toBe(true);
  expect(planTurn(getObservation(state, recipientId))[0]).toMatchObject({ type: 'respondPeace', accept: true });
  for (const itemId of ['building.granary', 'building.workshop', 'building.market']) {
    expect(applyCommand(state, { type: 'queue', factionId: proposerId, settlementId: town.id, itemId }).ok).toBe(true);
  }
  const treasuries = state.factions.map(faction => faction.treasury);
  expect(treasuries[0]).toBe(30);
  const view = getObservation(state, recipientId);
  expect(view.diplomacy.offers[0]?.acceptanceBlocker).toContain('no longer fund');
  const plan = planTurnWithReasons(view);
  expect(plan.commands).toHaveLength(1);
  expect(plan.commands[0]).toMatchObject({ type: 'respondPeace', accept: false });
  expect(plan.reasons.join(' ')).toContain('no longer fund');
  expect(applyCommand(state, plan.commands[0]).ok).toBe(true);
  expect(state.diplomacy.offers).toEqual([]);
  expect(state.wars).toHaveLength(1);
  expect(state.factions.map(faction => faction.treasury)).toEqual(treasuries);
  expect(planTurn(getObservation(state, recipientId)).some(command => command.type === 'respondPeace')).toBe(false);
});

test('AI preserves first-contact fighting and offers limited tribute for later exhaustion', () => {
  const state = wartime();
  expect(planTurn(getObservation(state, state.turnOwnerId)).some(command => command.type === 'proposePeace')).toBe(false);
  for (let turn = 0; turn < 3; turn++) expect(applyCommand(state, { type: 'endTurn', factionId: state.turnOwnerId }).ok).toBe(true);
  const view = getObservation(state, state.turnOwnerId);
  view.armies = view.armies.map(army => army.factionId === view.factionId ? { ...army, morale: 20 } : army);
  const offer = planTurn(view)[0];
  expect(offer?.type).toBe('proposePeace');
  if (offer?.type !== 'proposePeace') throw new Error('Missing recovery peace proposal.');
  expect(offer.terms.offerCoin).toBeGreaterThan(0);
  expect(offer.terms.offerCoin).toBeLessThanOrEqual(Math.floor((view.treasury - 8) / 4));
});

test('patronage favors a scarce good from either roster of observed city-states', () => {
  const state = createGame({ seed: 1, size: 'standard', factionCount: 2, cityStateCount: 2 });
  const [patron, donor] = state.factions;
  const companies = Object.values(state.armies);
  for (const realm of state.factions) {
    const settler = companies.find(army => army.factionId === realm.id && army.formations.some(unit => unit.unitId === 'unit.colonist'))!;
    expect(applyCommand(state, { type: 'found', factionId: realm.id, armyId: settler.id, name: realm.name }).ok).toBe(true);
  }
  state.settlements[state.land.capitals[donor!.id]!]!.factionId = patron!.id;
  for (const city of state.factions.slice(2)) {
    const scout = Object.values(state.armies).find(army => army.factionId === city.id)!;
    scout.factionId = patron!.id;
  }
  rebaseAuthoredLand(state);
  state.turn = 10;
  patron!.treasury = 200;
  const proposal = () => proposePatronage(getObservation(state, patron!.id))?.commands[0];
  state.resources.stockpiles[patron!.id] = { 'resource.salt': 6 };
  expect(proposal()).toMatchObject({ type: 'proposeClient', targetFactionId: 'citystate.fenlock' });
  state.resources.stockpiles[patron!.id] = { 'resource.grain': 6 };
  expect(proposal()).toMatchObject({ type: 'proposeClient', targetFactionId: 'citystate.dunwell' });
});

function coalitionCourt() {
  const state = createGame({ seed: 74, size: 'standard', factionCount: 16, cityStateCount: 1 });
  const [patron, client, target, ...others] = state.factions;
  const city = state.factions.find(faction => faction.id.startsWith('citystate.'))!;
  const donors = others.filter(realm => realm !== city);
  for (const realm of state.factions) {
    const caravan = Object.values(state.armies).find(army => army.factionId === realm.id && army.formations.some(formation => formation.unitId === 'unit.colonist'))!;
    expect(applyCommand(state, { type: 'found', factionId: realm.id, armyId: caravan.id, name: realm.name }).ok).toBe(true);
    realm.treasury = 200;
  }
  const capital = (id: string) => state.settlements[state.land.capitals[id]!]!;
  // Author a five-hearth patron, a three-hearth prospective client, and a
  // further three-hearth neighbour. Its surveyors see the neighbour and the city.
  for (const [index, realm] of donors.slice(0, 8).entries()) {
    capital(realm.id).factionId = index < 4 ? patron!.id : index < 6 ? client!.id : target!.id;
  }
  const surveyDestinations = [...Object.values(state.settlements).filter(town => town.factionId === target!.id), capital(city.id)];
  surveyDestinations.forEach((town, index) => {
    const scout = Object.values(state.armies).find(army => army.factionId === donors[index]!.id)!;
    scout.factionId = patron!.id;
    scout.cell = town.cell;
  });
  const borderRival = donors.at(-1)!;
  Object.values(state.armies).find(army => army.factionId === borderRival.id)!.cell = capital(target!.id).cell;
  rebaseAuthoredLand(state);
  state.turn = 10;
  return { state, patron: patron!, client: client!, target: target!, city, borderRival };
}

test('a patron with established backing courts visible hearths on sustainable terms', () => {
  const { state, patron, client, target, city, borderRival } = coalitionCourt();
  const view = () => getObservation(state, patron!.id);
  const ordinary = { giftCoin: 40, tributeCoin: 6, termTurns: 20 };
  expect(proposePatronage(view())?.commands[0]).toMatchObject({ type: 'proposeClient', targetFactionId: city.id, terms: ordinary });

  expect(applyCommand(state, { type: 'proposeClient', factionId: patron!.id, targetFactionId: client!.id, terms: ordinary }).ok).toBe(true);
  expect(applyCommand(state, { type: 'respondClient', factionId: client!.id, offerId: state.diplomacy.clientOffers[0]!.id, accept: true }).ok).toBe(true);
  const backing = view(), original = structuredClone(backing);
  expect(backing.progression.unification).toMatchObject({ own: 5, pledged: 3, held: 8, required: 12 });
  const proposed = proposePatronage(backing)!;
  const extended = { giftCoin: 40, tributeCoin: 3, termTurns: 40 };
  expect(proposed.commands[0]).toEqual({ type: 'proposeClient', factionId: patron!.id, targetFactionId: target!.id, terms: extended });
  expect(proposed.reasons[0]).toContain('8 supporting hearths need 12');
  expect(planTurnWithReasons(backing).commands).toContainEqual(proposed.commands[0]);
  expect(backing).toEqual(original);
  expect(proposePatronage({ ...backing, treasury: 119 })).toBeNull();
  expect(proposePatronage({ ...backing, turn: 11 })).toBeNull();
  expect(proposePatronage({ ...backing, settlements: backing.settlements.filter(town => town.factionId !== target!.id) })?.commands[0])
    .toMatchObject({ targetFactionId: city.id });

  // Fighting a third party makes this neighbour seek protection. The actual
  // acceptance debits the subsidy and establishes the quoted expiry and tribute.
  expect(applyCommand(state, { type: 'declareWar', factionId: borderRival.id, targetFactionId: target!.id })).toMatchObject({ ok: true });
  expect(applyCommand(state, proposed.commands[0]!).ok).toBe(true);
  const answer = planTurn(getObservation(state, target!.id))[0]!;
  expect(answer).toMatchObject({ type: 'respondClient', accept: true });
  const treasury = patron!.treasury;
  expect(applyCommand(state, answer).ok).toBe(true);
  expect(patron!.treasury).toBe(treasury - extended.giftCoin);
  expect(state.diplomacy.clients.find(bond => bond.clientId === target!.id)).toMatchObject({ terms: extended, expiresTurn: 50 });
  expect(view().progression.unification).toMatchObject({ held: 11, required: 12 });
  while (state.turn < 30) expect(applyCommand(state, { type: 'endTurn', factionId: patron!.id })).toMatchObject({ ok: true });
  expect(state.diplomacy.clients.map(bond => bond.clientId)).toEqual([target!.id]);
  expect(view().progression.unification).toMatchObject({ own: 5, pledged: 3, held: 8 });
});

test('a coalition sends an envoy on an old border report only after exhausting eligible choices in sight', () => {
  const { state, patron, client, target, city } = coalitionCourt();
  const terms = { giftCoin: 40, tributeCoin: 3, termTurns: 40 };
  const view = () => getObservation(state, patron.id);
  const capital = state.settlements[state.land.capitals[patron.id]!]!;
  for (const army of Object.values(state.armies).filter(army => army.factionId === patron.id)) army.cell = capital.cell;
  refreshAuthoredSight(state);
  const independent = view();
  expect(independent.settlements.every(town => town.factionId === patron.id)).toBe(true);
  expect(independent.factions.find(realm => realm.id === target.id)?.rememberedHearths).toBe(3);
  expect(proposePatronage(independent)).toBeNull();
  expect(applyCommand(state, { type: 'proposeClient', factionId: patron.id, targetFactionId: client.id, terms }).ok).toBe(true);
  expect(applyCommand(state, { type: 'respondClient', factionId: client.id, offerId: state.diplomacy.clientOffers[0]!.id, accept: true }).ok).toBe(true);
  const court = view();
  expect(court.factions.find(realm => realm.id === city.id)?.rememberedHearths).toBe(1);
  const tied = court.factions.map(realm => realm.id === target.id ? { ...realm, rememberedHearths: 1 } : realm);
  expect(proposePatronage({ ...court, factions: tied })?.commands[0]).toMatchObject({ targetFactionId: city.id });
  expect(proposePatronage({ ...court, wars: [target.id] })?.commands[0]).toMatchObject({ targetFactionId: city.id });
  const noSmallerCourt = court.factions.map(realm => ({ ...realm, rememberedHearths: court.progression.unification!.own }));
  expect(proposePatronage({ ...court, factions: noSmallerCourt })).toBeNull();
  const planned = proposePatronage(court)!;
  expect(planned.commands).toEqual([{ type: 'proposeClient', factionId: patron.id, targetFactionId: target.id, terms }]);
  expect(planned.reasons[0]).toContain('old border reports suggest 3 hearths');
  expect(planTurn(court)).toContainEqual(planned.commands[0]);
  const confirmed = court.progression.unification;
  expect(applyCommand(state, planned.commands[0]!).ok).toBe(true);
  expect(view().progression.unification).toEqual(confirmed);
  expect(proposePatronage(view())?.commands[0]).toMatchObject({ targetFactionId: city.id });
  const refusal = planTurn(getObservation(state, target.id))[0]!;
  expect(refusal).toMatchObject({ type: 'respondClient', accept: false });
  expect(applyCommand(state, refusal).ok).toBe(true);

  const scout = Object.values(state.armies).find(army => army.factionId === patron.id)!;
  scout.cell = state.settlements[state.land.capitals[city.id]!]!.cell;
  refreshAuthoredSight(state);
  expect(proposePatronage(view())?.commands[0]).toMatchObject({ targetFactionId: city.id });
  expect(view().progression.unification).toEqual(confirmed);
});

test('rules 39: a client renounces an oath that stands behind its patron’s unification bid, and refuses to pledge to a bidding realm', async () => {
  const { unificationCampaign } = await import('../../test-fixtures/src/victory-fixture');
  const { answerPatronage } = await import('./diplomacy');
  const { planTurnWithReasons } = await import('./index');
  const state = unificationCampaign(), player = state.turnOwnerId, rival = state.factions[1]!.id;
  for (const town of Object.values(state.settlements).filter(town => town.factionId === player && town.id !== state.land.capitals[player]).slice(0, 2)) town.factionId = rival;
  state.factions[0]!.treasury = 200; state.factions[1]!.treasury = 200;
  const offerTerms = { giftCoin: 40, tributeCoin: 2, termTurns: 20 };
  expect(applyCommand(state, { type: 'proposeClient', factionId: player, targetFactionId: rival, terms: offerTerms })).toMatchObject({ ok: true });
  // No bid yet: the usual bargain applies and a realm under pressure accepts.
  const before = answerPatronage({ ...getObservation(state, rival), wars: ['faction.elsewhere'] });
  expect(before?.commands[0]).toMatchObject({ type: 'respondClient', accept: true });
  expect(applyCommand(state, before!.commands[0]!)).toMatchObject({ ok: true });
  expect(applyCommand(state, { type: 'endTurn', factionId: player })).toMatchObject({ ok: true });
  expect(state.projects.some(project => project.factionId === player && project.status === 'active')).toBe(true);
  // The bid is public; the client withdraws its hearths and the whole turn plan leads with it.
  const view = getObservation(state, rival), copy = structuredClone(view);
  const resist = answerPatronage(view);
  expect(view).toEqual(copy);
  expect(resist?.commands).toEqual([{ type: 'renounceClient', factionId: rival }]);
  expect(resist?.reasons[0]).toContain('price of a breach');
  expect(planTurnWithReasons(view).commands[0]).toEqual({ type: 'renounceClient', factionId: rival });
  expect(applyCommand(state, resist!.commands[0]!)).toMatchObject({ ok: true });
  // A fresh offer from the bidding realm is refused while the bid stands.
  expect(applyCommand(state, { type: 'proposeClient', factionId: player, targetFactionId: rival, terms: offerTerms })).toMatchObject({ ok: true });
  const refusal = answerPatronage({ ...getObservation(state, rival), wars: ['faction.elsewhere'] });
  expect(refusal?.commands[0]).toMatchObject({ type: 'respondClient', accept: false });
  expect(refusal?.reasons[0]).toContain('public unification bid');
});
