import { describe, expect, it } from 'vitest';
import { HEARTH_EVENT_ANSWER_TURNS } from '@theandril/content';
import { createJournal, replayArchive } from '../../chronicle/src';
import { subjectCampaign, CONQUEST_FIXTURE } from '../../test-fixtures/src/conquest-fixture';
import { patronageCampaign } from '../../test-fixtures/src/victory-fixture';
import { applyCommand, applyCommandForVersion, deserializeGame, getObservation, serializeGame, stateHash, stateHashForVersion, type GameCommand, type GameState } from './index';

function offer(state: GameState, settlementId: string, follows = false) {
  const factionId = state.settlements[settlementId]!.factionId;
  const turn = state.turn + (follows ? 2 : 0);
  const id = `event.${turn}.${state.factions.findIndex(faction => faction.id === factionId) + 1}`;
  state.hearthEvents.pending.push({ id, factionId, settlementId, turn, expiresTurn: turn + HEARTH_EVENT_ANSWER_TURNS,
    ...(follows ? { templateId: 'event.river_floods', chainedFrom: 'event.river_rising' } : { templateId: 'event.bumper_harvest' }) });
  state.hearthEvents.pending.sort((a, b) => a.id < b.id ? -1 : 1);
  return id;
}
function issue(state: GameState, command: GameCommand) {
  const result = applyCommand(state, command);
  expect(result.ok, result.error).toBe(true);
  return result.events;
}
function cessionCase() {
  const state = patronageCampaign(), giver = state.turnOwnerId, client = state.factions[1]!.id;
  const host = Object.values(state.settlements).find(town => town.factionId === giver && town.id !== state.land.capitals[giver])!;
  const hosted = offer(state, host.id), other = offer(state, state.land.capitals[client]!);
  const command = { type: 'cedeSettlement', factionId: giver, settlementId: host.id, recipientFactionId: client } as const;
  return { state, command, hosted, other };
}
function fallenCapital() {
  const state = subjectCampaign(), player = state.turnOwnerId, { enemyFactionId, playerArmyId, settlementId } = CONQUEST_FIXTURE;
  issue(state, { type: 'declareWar', factionId: player, targetFactionId: enemyFactionId });
  issue(state, { type: 'besiege', factionId: player, armyId: playerArmyId, settlementId });
  for (let turn = 0; turn < 3; turn++) issue(state, { type: 'endTurn', factionId: player });
  issue(state, { type: 'assault', factionId: player, settlementId });
  issue(state, { type: 'autoResolveBattle', factionId: player });
  offer(state, settlementId, true);
  return deserializeGame(serializeGame(state));
}
describe('rules 83 pending hearth events on loss of their host', () => {
  it('expires only the lost event on a successful cession and replays the same result from the last save', () => {
    const { state, command, hosted, other } = cessionCase();
    const recent = [{ factionId: command.factionId, turn: state.turn }];
    state.hearthEvents.recent = structuredClone(recent);
    const journal = createJournal(state, { mode: 'player', coverage: 'from-save' });
    const result = journal.record(state, command);
    expect(result.ok, result.error).toBe(true);
    const events = result.events;
    expect(events.filter(event => event.type === 'hearth_event_lapsed')).toHaveLength(1);
    expect(events.find(event => event.type === 'hearth_event_lapsed')).toMatchObject({ factionId: command.factionId });
    expect(state.hearthEvents.pending.map(item => item.id)).toEqual([other]);
    expect(state.hearthEvents.recent).toEqual(recent);
    expect(state.events).toContainEqual(events.find(event => event.type === 'hearth_event_lapsed'));
    expect(getObservation(state, command.factionId).hearthEvents?.some(item => item.id === hosted)).toBe(false);
    expect(stateHash(deserializeGame(serializeGame(state)))).toBe(stateHash(state));
    const replay = replayArchive(journal.materialize());
    expect(replay.events).toEqual(state.events);
    expect(stateHash(replay)).toBe(stateHash(state));
  });
  it('retains the decision and the original checkpoint when the cession is refused', () => {
    const { state, command, hosted } = cessionCase(), before = stateHash(state);
    expect(applyCommand(state, { ...command, recipientFactionId: command.factionId }).ok).toBe(false);
    expect(stateHash(state)).toBe(before);
    expect(getObservation(state, command.factionId).hearthEvents?.some(item => item.id === hosted)).toBe(true);
  });
  it.each(['raze', 'occupy', 'sack', 'subject'] as const)('handles %s and keeps a future follow-up only if the realm retains its hearth', outcome => {
    const state = fallenCapital(), { settlementId, enemyFactionId } = CONQUEST_FIXTURE;
    const prior = structuredClone(state.hearthEvents.pending);
    const events = issue(state, { type: 'resolveCapture', factionId: state.turnOwnerId, settlementId, outcome });
    expect(state.hearthEvents.pending).toEqual(outcome === 'subject' ? prior : prior.filter(pending => pending.settlementId !== settlementId));
    expect(events.filter(event => event.type === 'hearth_event_lapsed' && event.factionId === enemyFactionId)).toHaveLength(outcome === 'subject' ? 0 : 1);
    expect(stateHash(deserializeGame(serializeGame(state)))).toBe(stateHash(state));
  });
  it('replays a rules 82 cession with its original events and state hash', () => {
    const { state, command, hosted } = cessionCase();
    const result = applyCommandForVersion(state, command, 82);
    expect(result.ok).toBe(true);
    expect(result.events.map(event => event.type)).toEqual(['settlement_ceded', 'settlement_ceded']);
    expect(state.hearthEvents.pending).toHaveLength(2);
    expect(stateHashForVersion(state, 82)).toBe('951f9b06');
    expect(getObservation(state, command.factionId).hearthEvents?.some(item => item.id === hosted)).toBe(false);
    expect(() => deserializeGame(serializeGame(state))).toThrow(/names a hearth the realm does not hold/);
  });
});
