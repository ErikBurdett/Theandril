import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getObservation, stateHash, type GameState } from '@theandril/sim';
import { attunementCampaign } from '../../../packages/test-fixtures/src/victory-fixture';
import { HearthEvents } from './hearth-events';

function offered(): GameState {
  const state = attunementCampaign(), player = state.turnOwnerId, host = Object.values(state.settlements).find(town => town.factionId === player)!;
  state.hearthEvents.pending = [{ id: `event.${state.nextId++}`, factionId: player, settlementId: host.id, templateId: 'event.bumper_harvest', turn: state.turn, expiresTurn: state.turn + 5 }];
  return state;
}
const render = (state: GameState) => renderToStaticMarkup(createElement(HearthEvents, { view: getObservation(state, state.turnOwnerId), busy: false, issue: () => { throw new Error('Rendering issued an order.'); } }));

describe('hearth events panel (rules 46)', () => {
  it('updates the default when the realm cannot afford the first answer', () => {
    const state = offered();
    state.hearthEvents.pending[0]!.templateId = 'event.kiln_fire';
    const realm = state.factions.find(item => item.id === state.turnOwnerId)!;
    realm.treasury = 29;
    expect(render(state)).toContain('Current default: Let it burn out');
    realm.treasury = 30;
    expect(render(state)).toContain('Current default: Douse the works');
  });
  it('names the hearth, tells the story, quotes every answer and renders nothing when there is no event', () => {
    const state = offered(), before = stateHash(state), html = render(state);
    expect(html).toContain('A heavy harvest');
    expect(html).toContain('Glasswatch');
    expect(html).toContain('aria-label="Fill the granary: A heavy harvest at Glasswatch"');
    expect(html).toContain('aria-label="Sell the surplus: A heavy harvest at Glasswatch"');
    expect(html).toContain('+12 stored food');
    expect(html).toContain('+40 coin');
    expect(html).toContain('Current default: Fill the granary');
    expect(stateHash(state)).toBe(before);
    state.hearthEvents.pending = [];
    expect(render(state)).toBe('');
    // Rules 48: a chained event names what it follows, and an answer that schedules a follow-up says what comes and when.
    const player = state.turnOwnerId, host = Object.values(state.settlements).find(town => town.factionId === player)!;
    state.hearthEvents.pending = [{ id: `event.${state.turn}.1`, factionId: player, settlementId: host.id, templateId: 'event.riders_strike', turn: state.turn, expiresTurn: state.turn + 5, chainedFrom: 'event.riders_on_the_ridge' }];
    const chained = render(state);
    expect(chained).toContain('following riders on the ridge');
    expect(chained).toContain('Then, after 2 turns: the riders driven off.');
  });
});
