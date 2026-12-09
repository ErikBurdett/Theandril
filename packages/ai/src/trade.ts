import { isCityState, type GameCommand, type Observation } from '@theandril/sim';
import type { AiPlan } from './diplomacy';

/** Rules 83: a trade agreement costs nothing and pays both realms, so an AI
 * realm accepts every offer it may and, every ten turns, offers one to the
 * known realm at peace with the most hearths in sight that it does not trade
 * with yet. A city-state makes none. */
const hearths = (view: Observation, factionId: string): number => view.settlements.filter(town => town.factionId === factionId).length;

export function answerTrade(view: Observation): AiPlan | null {
  const factionId = view.factionId;
  if (!view.trade || isCityState(factionId) || view.strategicCommandBlocker) return null;
  const incoming = [...view.trade.offers].sort((a, b) => a.createdTurn - b.createdTurn || (a.id < b.id ? -1 : 1))
    .find(offer => offer.recipientId === factionId && offer.expiresTurn > view.turn);
  if (!incoming) return null;
  const accept = !incoming.acceptanceBlocker;
  return {
    commands: [{ type: 'respondTrade', factionId, offerId: incoming.id, accept }],
    reasons: [`${accept ? 'Accept' : 'Refuse'} the trade agreement ${incoming.proposerId} offers: ${accept ? `up to ${view.trade.quote} coin a turn for nothing given` : incoming.acceptanceBlocker}.`],
  };
}
export function proposeTrade(view: Observation): AiPlan | null {
  const factionId = view.factionId;
  if (!view.trade || isCityState(factionId) || view.factions.length < 2) return null;
  const seat = view.factions.findIndex(faction => faction.id === factionId);
  if (seat < 0 || (view.turn + seat + 2) % 10 !== 0) return null;
  const trading = new Set(view.trade.agreements.filter(agreement => agreement.parties.includes(factionId)).flatMap(agreement => agreement.parties));
  const pending = new Set(view.trade.offers.flatMap(offer => [offer.proposerId, offer.recipientId]));
  const held = view.trade.agreements.filter(agreement => agreement.parties.includes(factionId)).length + view.trade.offers.filter(offer => offer.proposerId === factionId).length;
  if (held >= 4) return null;
  const full = (id: string) => view.trade!.agreements.filter(agreement => agreement.parties.includes(id)).length >= 4;
  const candidate = view.factions.map(faction => faction.id)
    .filter(id => id !== factionId && !isCityState(id) && !view.wars.includes(id) && !trading.has(id) && !pending.has(id) && !full(id))
    .sort((a, b) => hearths(view, b) - hearths(view, a) || (a < b ? -1 : 1))[0];
  if (!candidate) return null;
  const command: GameCommand = { type: 'proposeTrade', factionId, targetFactionId: candidate };
  return { commands: [command], reasons: [`Offer ${candidate} a trade agreement: ${hearths(view, candidate)} of its hearths in sight beside our ${hearths(view, factionId)}, up to ${view.trade.quote} coin a turn.`] };
}
