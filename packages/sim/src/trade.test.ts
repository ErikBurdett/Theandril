import { describe, expect, it } from 'vitest';
import { CONTENT_HASH } from '@theandril/content';
import { applyCommand, createGame, deserializeGame, getObservation, serializeGame, stateHash, type GameCommand, type GameState } from './index';
import { withRules } from './rules';
import { serializeGameForVersion } from './save';
import { refreshAuthoredSight } from '../../test-fixtures/src/authored-land';
import { attunementCampaign } from '../../test-fixtures/src/victory-fixture';
import { MAX_TRADE_PER_REALM, TRADE_COIN_CAP, TRADE_OFFER_TURNS, TRADE_TERM, tradeBetween, tradeCoin, validateTrade } from './trade';

const scene = (): GameState => {
  const state = createGame({ seed: 74, size: 'tiny', factionCount: 4, cityStateCount: 1, pace: 'short', generatorVersion: 4 });
  for (const faction of state.factions) faction.treasury = 200;
  return state;
};
const issue = (state: GameState, command: GameCommand) => { const result = applyCommand(state, command); expect(result.ok, result.error).toBe(true); return result; };
const reject = (state: GameState, command: GameCommand, error: string) => { const before = stateHash(state); expect(applyCommand(state, command)).toMatchObject({ ok: false, error: expect.stringContaining(error) }); expect(stateHash(state)).toBe(before); };
const contact = (state: GameState, seer: string, seen: string) => {
  const mine = Object.values(state.armies).find(army => army.factionId === seer)!, theirs = Object.values(state.armies).find(army => army.factionId === seen)!;
  mine.cell = theirs.cell + 1; refreshAuthoredSight(state);
};
const round = (state: GameState) => { const turn = state.turn; while (state.turn === turn) issue(state, { type: 'endTurn', factionId: state.turnOwnerId }); };

describe('trade agreements (rules 83)', () => {
  it('is offered, answered, pays both realms each turn, is public, ends with war or its term, and is nothing under rules 82', () => {
    const state = scene(), [a, b, c] = state.factions.filter(faction => !faction.id.startsWith('citystate.')).map(faction => faction.id) as [string, string, string];
    const city = state.factions.find(faction => faction.id.startsWith('citystate.'))!.id;
    reject(state, { type: 'proposeTrade', factionId: a, targetFactionId: a }, 'different known realm');
    reject(state, { type: 'proposeTrade', factionId: a, targetFactionId: city }, 'city-state');
    const offered = issue(state, { type: 'proposeTrade', factionId: a, targetFactionId: b });
    expect(offered.events.map(event => event.factionId).sort()).toEqual([a, b].sort());
    const offer = state.trade.offers[0]!;
    expect(offer).toMatchObject({ proposerId: a, recipientId: b, expiresTurn: state.turn + TRADE_OFFER_TURNS });
    reject(state, { type: 'proposeTrade', factionId: a, targetFactionId: b }, 'standing offer');
    reject(state, { type: 'proposeTrade', factionId: b, targetFactionId: a }, 'answer it first');
    reject(state, { type: 'respondTrade', factionId: c, offerId: offer.id, accept: true }, 'incoming trade offer');
    // The observation: offers seen by both parties with the blocker, the quote from own hearths.
    expect(getObservation(state, b).trade!.offers[0]).toMatchObject({ id: offer.id, acceptanceBlocker: null });
    expect(getObservation(state, c).trade!.offers).toEqual([]);
    expect(getObservation(state, a).trade!.quote).toBe(Math.min(TRADE_COIN_CAP, Object.values(state.settlements).filter(town => town.factionId === a).length));
    const agreed = issue(state, { type: 'respondTrade', factionId: b, offerId: offer.id, accept: true });
    expect(agreed.events[0]!.message).toContain(`trade until turn ${state.turn + TRADE_TERM}`);
    const agreement = tradeBetween(state, a, b)!;
    expect(agreement).toMatchObject({ proposerId: a, startedTurn: state.turn, expiresTurn: state.turn + TRADE_TERM });
    expect(state.trade.offers).toEqual([]);
    expect(getObservation(state, c).trade!.agreements[0]).toMatchObject({ id: agreement.id, coin: tradeCoin(state, a, b) });
    reject(state, { type: 'proposeTrade', factionId: b, targetFactionId: a }, 'trade already');
    // Each turn both realms take the coin: the smaller realm's hearths, at most the cap. The brink fixture's two realms hold a hearth each.
    const paying = attunementCampaign(), p = paying.turnOwnerId, q = paying.factions.find(item => item.id !== p)!.id;
    issue(paying, { type: 'proposeTrade', factionId: p, targetFactionId: q });
    issue(paying, { type: 'respondTrade', factionId: q, offerId: paying.trade.offers[0]!.id, accept: true });
    const coin = tradeCoin(paying, p, q);
    expect(coin).toBe(1);
    const sealed = serializeGame(paying);
    const untraded = deserializeGame(sealed); untraded.trade.agreements = [];
    round(paying); round(untraded);
    for (const id of [p, q]) expect(paying.factions.find(f => f.id === id)!.treasury - untraded.factions.find(f => f.id === id)!.treasury).toBe(coin);
    expect(stateHash(deserializeGame(serializeGame(paying)))).toBe(stateHash(paying));
    // The same round from the save is the same round.
    const replayed = deserializeGame(sealed); round(replayed);
    expect(stateHash(replayed)).toBe(stateHash(paying));
    // Ending early is remembered. Enemy trade ends before its next payment.
    const early = deserializeGame(serializeGame(paying));
    const trust = early.diplomacy.relations.find(item => item.parties.includes(p) && item.parties.includes(q))?.trust ?? 0;
    const ended = issue(early, { type: 'endTrade', factionId: p, partnerId: q });
    expect(ended.events[0]!.type).toBe('trade_broken');
    expect(early.diplomacy.relations.find(item => item.parties.includes(p) && item.parties.includes(q))!.trust).toBe(trust - 10);
    reject(early, { type: 'endTrade', factionId: p, partnerId: q }, 'no trade agreement');
    contact(paying, p, q);
    issue(paying, { type: 'declareWar', factionId: p, targetFactionId: q });
    const wartime = deserializeGame(serializeGame(paying));
    expect(stateHash(wartime)).toBe(stateHash(paying));
    const stale = deserializeGame(serializeGame(paying));
    stale.diplomacy.relations.find(relation => relation.parties.includes(p) && relation.parties.includes(q))!.warStartedTurn = stale.turn - 1;
    expect(() => validateTrade(stale)).toThrow('war');
    round(paying);
    round(wartime);
    expect(stateHash(wartime)).toBe(stateHash(paying));
    expect(tradeBetween(paying, p, q)).toBeUndefined();
    expect(paying.events.some(event => event.type === 'trade_ended' && event.message.includes('war'))).toBe(true);
    reject(paying, { type: 'proposeTrade', factionId: p, targetFactionId: q }, 'Make peace');
    // Limits: a realm keeps at most four agreements and offers; an offer expires unanswered.
    const limits = scene(), realms = limits.factions.filter(faction => !faction.id.startsWith('citystate.')).map(faction => faction.id);
    for (const other of realms.slice(1)) issue(limits, { type: 'proposeTrade', factionId: realms[0]!, targetFactionId: other });
    expect(limits.trade.offers).toHaveLength(3);
    for (let turn = 0; turn < TRADE_OFFER_TURNS; turn++) round(limits);
    expect(limits.trade.offers).toEqual([]);
    expect(limits.events.filter(event => event.type === 'trade_offer_expired')).not.toHaveLength(0);
    expect(MAX_TRADE_PER_REALM).toBe(4);
    expect(() => validateTrade(limits)).not.toThrow();
    const broken = deserializeGame(serializeGame(limits)); broken.trade.agreements = [{ id: 'deal.1', parties: [realms[1]!, realms[0]!], proposerId: realms[0]!, startedTurn: 1, expiresTurn: 1 + TRADE_TERM }];
    expect(() => validateTrade(broken)).toThrow('in order');
    // Nothing under rules 82: no command, no observation; sealing refused once anything stands; a v82 envelope loads with none.
    const older = scene();
    withRules(older, 82, () => {
      reject(older, { type: 'proposeTrade', factionId: a, targetFactionId: b }, 'historical rules');
      expect(getObservation(older, a).trade).toBeUndefined();
    });
    const v82 = serializeGameForVersion(older, 82);
    expect(JSON.parse(v82)).toMatchObject({ version: 82, contentHash: CONTENT_HASH });
    expect(JSON.parse(v82).state.trade).toBeUndefined();
    const loaded = deserializeGame(v82);
    expect(loaded.trade).toEqual({ offers: [], agreements: [] });
    expect(stateHash(loaded)).toBe(stateHash(older));
    expect(JSON.parse(serializeGame(loaded))).toMatchObject({ version: 83 });
    issue(older, { type: 'proposeTrade', factionId: a, targetFactionId: b });
    expect(() => serializeGameForVersion(older, 82)).toThrow('trade agreements unavailable');
  });
});
