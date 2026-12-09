import { z } from 'zod';
import type { CommandResult, DomainEvent, GameState } from './types';
import { atWar, warPair } from './warfare';
import { rulesVersion } from './rules';
import { isCityState } from './seats';
import { relation } from './diplomacy';

/** Rules 83: a trade agreement is a term of thirty turns between two realms
 * at peace. Each turn it stands, each realm takes coin equal to the smaller
 * of the two realms' hearth counts, at most six. War between the parties
 * ends it before the next collection; ending it before its term is a slight the partner
 * remembers. A city-state keeps to its own market and makes none. Offers
 * await an answer for three turns; a realm keeps at most four agreements and
 * offers. Canonical from save 83. */
const id = z.string().min(1).max(100);
const turn = z.number().int().min(1).max(1_000_030);
export const TRADE_OFFER_TURNS = 3;
export const TRADE_TERM = 30;
export const TRADE_COIN_CAP = 6;
export const MAX_TRADE_PER_REALM = 4;
export const tradeOfferSchema = z.object({ id, proposerId: id, recipientId: id, createdTurn: turn, expiresTurn: turn }).strict();
export const tradeAgreementSchema = z.object({ id, parties: z.tuple([id, id]), proposerId: id, startedTurn: turn, expiresTurn: turn }).strict();
export const tradeStateSchema = z.object({ offers: z.array(tradeOfferSchema).max(1128), agreements: z.array(tradeAgreementSchema).max(1128) }).strict();
export type TradeOffer = z.infer<typeof tradeOfferSchema>;
export type TradeAgreement = z.infer<typeof tradeAgreementSchema>;
export type TradeState = z.infer<typeof tradeStateSchema>;
export interface ObservedTradeOffer extends TradeOffer { acceptanceBlocker: string | null }
export interface ObservedTradeAgreement extends TradeAgreement { coin: number }
/** Every agreement is public; the realm's own offers carry their acceptance blockers; `quote` is what the realm's own hearths bring, at most the cap. */
export interface ObservedTrade { agreements: ObservedTradeAgreement[]; offers: ObservedTradeOffer[]; quote: number }
export const tradeCommandSchemas = [
  z.object({ type: z.literal('proposeTrade'), factionId: id, targetFactionId: id }).strict(),
  z.object({ type: z.literal('respondTrade'), factionId: id, offerId: id, accept: z.boolean() }).strict(),
  z.object({ type: z.literal('endTrade'), factionId: id, partnerId: id }).strict(),
] as const;
const fail = (error: string): CommandResult => ({ ok: false, error, events: [] });
const byId = (a: { id: string }, b: { id: string }): number => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const same = (pair: [string, string], a: string, b: string): boolean => pair.includes(a) && pair.includes(b);
const pairEvents = (state: GameState, a: string, b: string, type: string, message: string): DomainEvent[] => [a, b].map(factionId => ({ turn: state.turn, factionId, type, message }));
const nameOf = (state: GameState, factionId: string): string => state.factions.find(faction => faction.id === factionId)?.name ?? factionId;
const hearths = (state: GameState, factionId: string): number => Object.values(state.settlements).filter(town => town.factionId === factionId).length;

export const emptyTrade = (): TradeState => ({ offers: [], agreements: [] });
export const tradeBetween = (state: GameState, a: string, b: string): TradeAgreement | undefined => state.trade.agreements.find(agreement => same(agreement.parties, a, b));
/** The coin each party takes a turn: the smaller realm's hearths, at most the cap. */
export const tradeCoin = (state: GameState, a: string, b: string): number => Math.min(TRADE_COIN_CAP, hearths(state, a), hearths(state, b));
const commitments = (state: GameState, factionId: string): number => state.trade.agreements.filter(agreement => agreement.parties.includes(factionId)).length + state.trade.offers.filter(offer => offer.proposerId === factionId).length;

/** Every reason a trade agreement cannot be offered, in the order a player meets them. */
export function tradeProposalObjection(state: GameState, proposerId: string, recipientId: string): string | null {
  if (rulesVersion(state) < 83) return 'Trade agreements are unavailable under these historical rules.';
  if (!state.factions.some(faction => faction.id === proposerId) || !state.factions.some(faction => faction.id === recipientId) || proposerId === recipientId) return 'Choose a different known realm.';
  if (isCityState(proposerId) || isCityState(recipientId)) return 'A city-state keeps to its own market and makes no trade agreement.';
  if (atWar(state, proposerId, recipientId)) return 'Make peace before offering a trade agreement.';
  if (tradeBetween(state, proposerId, recipientId)) return 'The realms trade already.';
  if (state.trade.offers.some(offer => offer.proposerId === proposerId && offer.recipientId === recipientId)) return 'Await the answer to your standing offer.';
  if (state.trade.offers.some(offer => offer.proposerId === recipientId && offer.recipientId === proposerId)) return 'That realm has offered you a trade agreement; answer it first.';
  if (commitments(state, proposerId) >= MAX_TRADE_PER_REALM) return `A realm keeps at most ${MAX_TRADE_PER_REALM} trade agreements and offers.`;
  if (state.trade.agreements.filter(agreement => agreement.parties.includes(recipientId)).length >= MAX_TRADE_PER_REALM) return 'That realm trades with as many realms as a realm may.';
  return null;
}
/** Checked again on acceptance: nothing may have changed between the realms. */
export function tradeAcceptanceBlocker(state: GameState, offer: TradeOffer): string | null {
  if (!state.factions.some(faction => faction.id === offer.proposerId) || !state.factions.some(faction => faction.id === offer.recipientId)) return 'The offer references an unknown realm.';
  if (atWar(state, offer.proposerId, offer.recipientId)) return 'The realms are at war; the offer cannot be accepted.';
  if (tradeBetween(state, offer.proposerId, offer.recipientId)) return 'The realms trade already.';
  if (state.trade.agreements.filter(agreement => agreement.parties.includes(offer.recipientId)).length >= MAX_TRADE_PER_REALM) return 'Your realm trades with as many realms as a realm may.';
  return null;
}
export function proposeTrade(state: GameState, factionId: string, targetFactionId: string): CommandResult {
  const objection = tradeProposalObjection(state, factionId, targetFactionId);
  if (objection) return fail(objection);
  const offer: TradeOffer = { id: `trade.${state.nextId++}`, proposerId: factionId, recipientId: targetFactionId, createdTurn: state.turn, expiresTurn: state.turn + TRADE_OFFER_TURNS };
  state.trade.offers = [...state.trade.offers, offer].sort(byId);
  return { ok: true, events: pairEvents(state, factionId, targetFactionId, 'trade_proposed', `${nameOf(state, factionId)} offers ${nameOf(state, targetFactionId)} a trade agreement of ${TRADE_TERM} turns; it awaits an answer until turn ${offer.expiresTurn}.`) };
}
export function respondTrade(state: GameState, factionId: string, offerId: string, accept: boolean): CommandResult {
  if (rulesVersion(state) < 83) return fail('Trade agreements are unavailable under these historical rules.');
  const offer = state.trade.offers.find(item => item.id === offerId && item.recipientId === factionId);
  if (!offer) return fail('Choose an incoming trade offer.');
  if (offer.expiresTurn <= state.turn) return fail('This trade offer is no longer valid.');
  const blocker = accept ? tradeAcceptanceBlocker(state, offer) : null;
  if (blocker) return fail(blocker);
  state.trade.offers = state.trade.offers.filter(item => item.id !== offer.id);
  if (!accept) return { ok: true, events: pairEvents(state, offer.proposerId, offer.recipientId, 'trade_refused', `${nameOf(state, offer.recipientId)} refused the trade agreement ${nameOf(state, offer.proposerId)} offered.`) };
  const agreement: TradeAgreement = { id: `deal.${state.nextId++}`, parties: warPair(offer.proposerId, offer.recipientId), proposerId: offer.proposerId, startedTurn: state.turn, expiresTurn: state.turn + TRADE_TERM };
  state.trade.agreements = [...state.trade.agreements, agreement].sort(byId);
  return { ok: true, events: pairEvents(state, offer.proposerId, offer.recipientId, 'trade_agreed', `${nameOf(state, offer.proposerId)} and ${nameOf(state, offer.recipientId)} trade until turn ${agreement.expiresTurn}: each takes ${tradeCoin(state, offer.proposerId, offer.recipientId)} coin a turn while it stands.`) };
}
/** Ending a trade before its term is a slight the partner remembers; after it, the agreement simply ends. */
export function endTrade(state: GameState, factionId: string, partnerId: string): CommandResult {
  if (rulesVersion(state) < 83) return fail('Trade agreements are unavailable under these historical rules.');
  const agreement = tradeBetween(state, factionId, partnerId);
  if (!agreement) return fail('Your realm has no trade agreement with that realm.');
  const lawful = state.turn >= agreement.expiresTurn;
  state.trade.agreements = state.trade.agreements.filter(item => item.id !== agreement.id);
  if (lawful) return { ok: true, events: pairEvents(state, factionId, partnerId, 'trade_ended', `The trade agreement of ${nameOf(state, factionId)} and ${nameOf(state, partnerId)} ran its term and ended.`) };
  const memory = relation(state, factionId, partnerId);
  memory.trust = Math.max(-100, memory.trust - 10);
  return { ok: true, events: pairEvents(state, factionId, partnerId, 'trade_broken', `${nameOf(state, factionId)} ended its trade agreement with ${nameOf(state, partnerId)} before turn ${agreement.expiresTurn}; the slight is remembered.`) };
}
/** The turn's coin, expired offers, and agreements ended by their term, a war or a vanished realm. */
export function advanceTrade(state: GameState): DomainEvent[] {
  if (rulesVersion(state) < 83) return [];
  const events: DomainEvent[] = [];
  state.trade.offers = state.trade.offers.filter(offer => {
    if (offer.expiresTurn > state.turn) return true;
    events.push(...pairEvents(state, offer.proposerId, offer.recipientId, 'trade_offer_expired', `The trade agreement ${nameOf(state, offer.proposerId)} offered ${nameOf(state, offer.recipientId)} expired without an answer.`));
    return false;
  });
  state.trade.agreements = state.trade.agreements.filter(agreement => {
    const [a, b] = agreement.parties;
    const known = state.factions.some(faction => faction.id === a) && state.factions.some(faction => faction.id === b);
    if (known && atWar(state, a, b)) { events.push(...pairEvents(state, a, b, 'trade_ended', `The war between ${nameOf(state, a)} and ${nameOf(state, b)} ended their trade agreement.`)); return false; }
    if (!known || agreement.expiresTurn <= state.turn) { events.push(...pairEvents(state, a, b, 'trade_ended', `The trade agreement of ${nameOf(state, a)} and ${nameOf(state, b)} ran its term and ended.`)); return false; }
    const coin = tradeCoin(state, a, b);
    for (const factionId of agreement.parties) { const faction = state.factions.find(item => item.id === factionId); if (faction && coin) faction.treasury += coin; }
    return true;
  });
  return events;
}
/** Agreements are public; offers are seen by their two parties, with the acceptance blocker quoted. */
export function observeTrade(state: GameState, factionId: string): ObservedTrade | undefined {
  if (rulesVersion(state) < 83) return undefined;
  return {
    agreements: state.trade.agreements.map(agreement => ({ ...agreement, parties: [...agreement.parties] as [string, string], coin: tradeCoin(state, agreement.parties[0], agreement.parties[1]) })),
    offers: state.trade.offers.filter(offer => offer.proposerId === factionId || offer.recipientId === factionId).map(offer => ({ ...offer, acceptanceBlocker: tradeAcceptanceBlocker(state, offer) })),
    quote: Math.min(TRADE_COIN_CAP, hearths(state, factionId)),
  };
}
export const hasTrade = (state: GameState): boolean => (state.trade?.agreements.length ?? 0) > 0 || (state.trade?.offers.length ?? 0) > 0;
export function assertNoTrade(state: GameState): void {
  if (hasTrade(state)) throw new Error('This campaign has trade agreements unavailable in historical rules.');
}
export function validateTrade(state: GameState): void {
  const assert = (condition: unknown, message: string): void => { if (!condition) throw new Error('Invalid save: trade ' + message); };
  const factions = new Set(state.factions.map(faction => faction.id));
  const ordered = (values: { id: string }[]): boolean => values.every((value, index) => !index || byId(values[index - 1]!, value) < 0);
  assert(ordered(state.trade.agreements) && ordered(state.trade.offers), 'records must be unique and canonically ordered');
  const pairs = new Set<string>();
  for (const agreement of state.trade.agreements) {
    assert(/^deal\.[1-9][0-9]*$/.test(agreement.id) && Number(agreement.id.slice(5)) < state.nextId, 'has invalid entity IDs');
    assert(factions.has(agreement.parties[0]) && factions.has(agreement.parties[1]) && agreement.parties[0] < agreement.parties[1], 'requires two distinct known realms in order');
    assert(agreement.parties.includes(agreement.proposerId), 'names a proposer outside the agreement');
    assert(!isCityState(agreement.parties[0]) && !isCityState(agreement.parties[1]), 'binds a city-state');
    if (atWar(state, ...agreement.parties)) {
      // Collection clears the agreement at round close, so a new war can coexist with it for this turn.
      const war = state.diplomacy.relations.find(memory => same(memory.parties, ...agreement.parties));
      assert(war?.warStartedTurn === state.turn, 'binds realms already at war before this turn');
    }
    assert(agreement.startedTurn <= state.turn && agreement.expiresTurn === agreement.startedTurn + TRADE_TERM && agreement.expiresTurn > state.turn, 'has an invalid term');
    const key = agreement.parties.join('|');
    assert(!pairs.has(key), 'binds one pair twice'); pairs.add(key);
  }
  for (const factionId of factions) assert(state.trade.agreements.filter(agreement => agreement.parties.includes(factionId)).length <= MAX_TRADE_PER_REALM, 'exceeds a realm’s agreements');
  const pending = new Set<string>();
  for (const offer of state.trade.offers) {
    assert(/^trade\.[1-9][0-9]*$/.test(offer.id) && Number(offer.id.slice(6)) < state.nextId, 'has invalid entity IDs');
    assert(factions.has(offer.proposerId) && factions.has(offer.recipientId) && offer.proposerId !== offer.recipientId, 'requires two distinct known realms');
    const key = warPair(offer.proposerId, offer.recipientId).join('|');
    assert(!pending.has(key), 'has duplicate offers for one pair'); pending.add(key);
    assert(offer.createdTurn <= state.turn && offer.expiresTurn === offer.createdTurn + TRADE_OFFER_TURNS && offer.expiresTurn > state.turn, 'has an invalid offer lifetime');
  }
}
