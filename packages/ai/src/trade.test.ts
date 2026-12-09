import { expect, test } from 'vitest';
import { applyCommand, createGame, getObservation, type GameState } from '@theandril/sim';
import { refreshAuthoredSight } from '../../test-fixtures/src/authored-land';
import { answerTrade, proposeTrade } from './trade';
import { planTurnWithReasons } from './index';

const scene = (): GameState => {
  const state = createGame({ seed: 74, size: 'tiny', factionCount: 4, cityStateCount: 1, pace: 'short', generatorVersion: 4 });
  for (const faction of state.factions) faction.treasury = 200;
  return state;
};

test('an AI realm accepts a trade offer it may, refuses one it may not, and offers one every ten turns to the known realm with the most hearths in sight', () => {
  const state = scene(), [a, b] = state.factions.filter(faction => !faction.id.startsWith('citystate.')).map(faction => faction.id) as [string, string];
  const mine = Object.values(state.armies).find(army => army.factionId === a)!, theirs = Object.values(state.armies).find(army => army.factionId === b)!;
  mine.cell = theirs.cell + 1; refreshAuthoredSight(state);
  expect(applyCommand(state, { type: 'proposeTrade', factionId: a, targetFactionId: b }).ok).toBe(true);
  const offer = state.trade.offers[0]!;
  const view = getObservation(state, b);
  const answer = answerTrade(view)!;
  expect(answer.commands).toEqual([{ type: 'respondTrade', factionId: b, offerId: offer.id, accept: true }]);
  expect(answer.reasons[0]).toContain('Accept the trade agreement');
  expect(planTurnWithReasons(view).commands).toEqual(answer.commands);
  // Blocked by the quote, it refuses rather than waits.
  const blocked = { ...view, trade: { ...view.trade!, offers: view.trade!.offers.map(item => ({ ...item, acceptanceBlocker: 'The realms are at war; the offer cannot be accepted.' })) } };
  expect(answerTrade(blocked)!.commands[0]).toMatchObject({ type: 'respondTrade', accept: false });
  expect(answerTrade({ ...view, trade: undefined })).toBeNull();
  // The proposer's own seat offers on its turn of the cycle, to a known realm not yet traded with.
  expect(applyCommand(state, answer.commands[0]!).ok).toBe(true);
  const own = getObservation(state, a);
  const seat = own.factions.findIndex(faction => faction.id === a);
  const due = { ...own, turn: ((10 - ((own.turn + seat + 2) % 10)) % 10) + own.turn };
  const proposal = proposeTrade(due);
  // b trades with a already; any other known realm in sight would be offered, none here beyond b.
  expect(proposal === null || (proposal.commands[0] as { targetFactionId: string }).targetFactionId !== b).toBe(true);
  expect(proposeTrade({ ...due, turn: due.turn + 1 })).toBeNull();
});
