import { expect, test } from 'vitest';
import { applyCommand, createGame, getObservation, type GameCommand, type Observation } from '../../packages/sim/src/index';
import { patronageCampaign } from '../../packages/test-fixtures/src/victory-fixture';
import { trackClientTerms, trackDistantEnvoys, trackUnificationBids } from '../../scripts/unification-pacing';

test('links an envoy sent on old reports to its own answer or unanswered expiry', () => {
  const game = createGame({ seed: 74, factionCount: 3, cityStateCount: 0, size: 'tiny' });
  const [patron, client] = game.factions;
  const view = getObservation(game, patron!.id);
  // Detached planning input isolates the recorder from the sight selector.
  const { id, name, color, definitionId } = client!;
  view.factions = [{ id, name, color, definitionId, rememberedHearths: 2 }];
  const envoys = trackDistantEnvoys(game);
  function issue(command: GameCommand, planningView?: Observation) {
    const result = applyCommand(game, command);
    expect(result.ok, result.error).toBe(true);
    envoys.record(command, result, planningView);
  }
  const send = () => issue({ type: 'proposeClient', factionId: patron!.id, targetFactionId: id, terms: { giftCoin: 0, tributeCoin: 0, termTurns: 40 } }, view);
  const answer = (accept: boolean) => issue({ type: 'respondClient', factionId: id, offerId: game.diplomacy.clientOffers[0]!.id, accept });
  send();
  expect(envoys.summary()[0]).toMatchObject({ patronId: patron!.id, clientId: id, turn: 1, reports: 2, outcome: 'pending' });
  answer(false);
  send();
  answer(true);
  issue({ type: 'releaseClient', factionId: patron!.id, clientId: id });
  send();
  while (game.diplomacy.clientOffers.length) issue({ type: 'endTurn', factionId: game.turnOwnerId });
  expect(envoys.summary().map(item => [item.outcome, item.answeredTurn])).toEqual([['declined', 1], ['accepted', 1], ['unanswered', undefined]]);
});

test('counts negotiated terms, fulfilled and defaulted oaths, and time spent with multiple clients', () => {
  const state = createGame({ seed: 74, factionCount: 3, cityStateCount: 0, size: 'tiny' });
  const [patron, first, second] = state.factions.map(faction => faction.id);
  const tracker = trackClientTerms(state);
  const issue = (command: GameCommand) => {
    const result = applyCommand(state, command);
    expect(result.ok, result.error).toBe(true);
    tracker.record(command, result);
  };
  const swear = (client: string, termTurns: number, tributeCoin: number) => {
    issue({ type: 'proposeClient', factionId: patron!, targetFactionId: client, terms: { giftCoin: 0, tributeCoin, termTurns } });
    issue({ type: 'respondClient', factionId: client, offerId: state.diplomacy.clientOffers[0]!.id, accept: true });
  };
  swear(first!, 10, 0);
  swear(second!, 20, 0);
  issue({ type: 'releaseClient', factionId: patron!, clientId: second! });
  swear(second!, 40, 0);
  issue({ type: 'renounceClient', factionId: second! });
  swear(second!, 40, 200);
  for (let i = 0; i < 10; i++) issue({ type: 'endTurn', factionId: state.turnOwnerId });
  expect(tracker.summary()).toEqual({ initial: 0, swornByTerm: { 10: 1, 20: 1, 40: 2 }, imposed: 0,
    completedTerm: 1, tributeLapsed: 1, released: 1, renounced: 1, activeAtFinish: 0, peakClientsOfOnePatron: 2, bondTurns: 13 });
});

test('one political challenge is counted across public copies, a refused repeat and end-of-round cancellation', () => {
  const state = patronageCampaign();
  const tracker = trackUnificationBids();
  const issue = (command: GameCommand) => {
    const result = applyCommand(state, command);
    tracker.record(state, command, result);
    return result.ok;
  };
  const endRound = { type: 'endTurn', factionId: state.turnOwnerId } as const;
  const withdraw = { type: 'renounceClient', factionId: state.factions[1]!.id } as const;
  const bestObservedBacking = { turn: state.turn, factionId: state.turnOwnerId, held: 9, pledged: 3, required: 8, total: 9 };
  tracker.observe(getObservation(state, state.turnOwnerId));
  expect(issue(endRound)).toBe(true);
  expect(tracker.summary()).toEqual({ opened: 1, contestedByWithdrawal: 0, oathWithdrawals: 0, cancelled: 0, won: 0, bestObservedBacking });
  expect(issue(withdraw)).toBe(true);
  expect(issue(withdraw)).toBe(false);
  tracker.observe(getObservation(state, state.turnOwnerId));
  expect(tracker.summary()).toEqual({ opened: 1, contestedByWithdrawal: 1, oathWithdrawals: 1, cancelled: 0, won: 0, bestObservedBacking });
  expect(issue(endRound)).toBe(true);
  expect(tracker.summary()).toEqual({ opened: 1, contestedByWithdrawal: 1, oathWithdrawals: 1, cancelled: 1, won: 0, bestObservedBacking });
});

test('keeping the same oath counts one completed bid across the entire window', () => {
  const state = patronageCampaign();
  const tracker = trackUnificationBids();
  const command = { type: 'endTurn', factionId: state.turnOwnerId } as const;
  const turns = getObservation(state, state.turnOwnerId).progression.unification!.requiredTurns;
  for (let round = 0; round <= turns; round++) {
    const result = applyCommand(state, command);
    expect(result.ok).toBe(true);
    tracker.record(state, command, result);
  }
  expect(state.victory?.path).toBe('unification');
  expect(tracker.summary()).toMatchObject({ opened: 1, contestedByWithdrawal: 0, oathWithdrawals: 0, cancelled: 0, won: 1 });
});
