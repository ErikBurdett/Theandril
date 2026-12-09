import { describe, expect, it } from 'vitest';
import { isPassable, neighbors } from '@theandril/mapgen';
import { applyCommand, createGame, deserializeGame, getObservation, serializeGame, stateHash, stateHashForVersion, type GameCommand, type GameState } from './index';
import { withRules } from './rules';
import { conquestCampaign, CONQUEST_FIXTURE } from '../../test-fixtures/src/conquest-fixture';
import { unificationCampaign } from '../../test-fixtures/src/victory-fixture';
import { refreshAuthoredSight } from '../../test-fixtures/src/authored-land';
import { recordWar } from './diplomacy';
import { warPair } from './warfare';

const issue = (state: GameState, command: GameCommand) => {
  const result = applyCommand(state, command);
  expect(result.ok, result.error).toBe(true);
  return result;
};
function scene() {
  const state = createGame({ seed: 20260905, size: 'standard', factionCount: 8, cityStateCount: 0, generatorVersion: 8, rosterVersion: 4, rulesVersion: 83 });
  const [attacker, target, ally, patron, remote, other] = state.factions.map(realm => realm.id) as [string, string, string, string, string, string];
  const armies = Object.values(state.armies);
  const scout = armies.find(army => army.factionId === attacker)!;
  const center = armies.find(army => army.factionId === target)!.cell;
  const approach = neighbors(center, state.world.width, state.world.height).find(cell => isPassable(state.world.terrain[cell]!) && !armies.some(army => army.cell === cell))!;
  expect(approach).toBeDefined();
  const origin = scout.cell;
  scout.cell = approach;
  refreshAuthoredSight(state);
  function allyRealms(a: string, b: string) {
    issue(state, { type: 'proposeAlliance', factionId: a, targetFactionId: b, termTurns: 20 });
    issue(state, { type: 'respondAlliance', factionId: b, offerId: state.alliances.offers[0]!.id, accept: true });
  }
  allyRealms(ally, target);
  allyRealms(ally, remote);
  issue(state, { type: 'proposeClient', factionId: patron, targetFactionId: target, terms: { giftCoin: 0, tributeCoin: 0, termTurns: 20 } });
  issue(state, { type: 'respondClient', factionId: target, offerId: state.diplomacy.clientOffers[0]!.id, accept: true });
  return { state, attacker, target, ally, patron, remote, other, scout, origin, allyRealms };
}
const quote = (state: GameState, attacker: string, target: string) =>
  getObservation(state, attacker, { warDeclarations: true }).factions.find(realm => realm.id === target)?.warDeclaration;

describe('war declarations in Realm affairs', () => {
  it('forecasts exactly the direct allies and patron, preserving sight, archive state and notice order', () => {
    const { state, attacker, target, ally, patron, remote } = scene();
    const before = stateHash(state);
    const preview = quote(state, attacker, target);
    const plain = getObservation(state, attacker);
    const view = getObservation(state, attacker, { warDeclarations: true });
    expect(plain.factions.some(realm => realm.id === patron)).toBe(false);
    expect(view.factions.map(realm => realm.id)).toEqual(plain.factions.map(realm => realm.id));
    expect(view.cells).toEqual(plain.cells);
    expect(view.armies).toEqual(plain.armies);
    expect(view.settlements).toEqual(plain.settlements);
    expect(view.factions.find(realm => realm.id === attacker)).not.toHaveProperty('warDeclaration');
    expect(plain.factions.every(realm => !('warDeclaration' in realm))).toBe(true);
    expect(stateHash(state)).toBe(before);
    const loaded = deserializeGame(serializeGame(state));
    const result = issue(loaded, { type: 'declareWar', factionId: attacker, targetFactionId: target });
    // Recorded before extracting the declaration forecast from the command.
    expect(stateHashForVersion(state, 83)).toBe('f4bf6224');
    expect(stateHashForVersion(loaded, 83)).toBe('697a332b');
    expect(preview).toEqual({ blocker: null, responders: [
      { factionId: ally, role: 'ally', outcome: 'joins' }, { factionId: patron, role: 'patron', outcome: 'joins' },
    ] });
    expect(quote(state, attacker, target)).toEqual(preview);
    expect(result.events.map(event => event.type)).toEqual(['war_declared', 'war_declared', ...Array(3).fill('alliance_answered'), ...Array(3).fill('patronage_answered')]);
    expect(loaded.wars).toHaveLength(3);
    expect(loaded.wars).not.toContainEqual(warPair(attacker, remote));
  });

  it('distinguishes neutrality and existing war from new calls, including the historical guarantee gate', () => {
    const { state, attacker, target, ally, patron, allyRealms } = scene();
    allyRealms(attacker, ally);
    state.wars.push(warPair(attacker, patron));
    recordWar(state, attacker, patron);
    expect(quote(state, attacker, target)?.responders).toEqual([
      { factionId: ally, role: 'ally', outcome: 'blocked', reason: 'it is allied with both.' },
      { factionId: patron, role: 'patron', outcome: 'alreadyAtWar' },
    ]);
    withRules(state, 57, () => expect(quote(state, attacker, target)?.responders.map(item => item.role)).toEqual(['ally']));
    withRules(state, 49, () => expect(quote(state, attacker, target)?.responders).toEqual([]));
    const result = issue(state, { type: 'declareWar', factionId: attacker, targetFactionId: target });
    expect(result.events.filter(event => event.type === 'alliance_unanswered')).toHaveLength(3);
    expect(state.alliances.calls).toHaveLength(0);
    expect(quote(state, attacker, target)).toEqual({ blocker: 'These factions are already at war.', responders: [] });
  });

  it('requires current contact for the declaration, even after a realm was seen', () => {
    const { state, attacker, target, scout, origin } = scene();
    const foundingArmy = Object.values(state.armies).find(army => army.factionId === target && army.formations.some(formation => formation.unitId === 'unit.colonist'))!;
    issue(state, { type: 'found', factionId: target, armyId: foundingArmy.id, name: 'Border hearth' });
    scout.cell = origin;
    refreshAuthoredSight(state);
    expect(getObservation(state, attacker).factions.find(realm => realm.id === target)?.rememberedHearths).toBe(1);
    const forecast = quote(state, attacker, target);
    expect(forecast).toEqual({ blocker: 'Scout a faction before declaring war.', responders: [] });
    const before = stateHash(state);
    expect(applyCommand(state, { type: 'declareWar', factionId: attacker, targetFactionId: target }).error).toBe(forecast!.blocker);
    expect(stateHash(state)).toBe(before);
  });

  it('reports each direct ally in order and keeps a paid supply partner and a patron under truce neutral', () => {
    const { state, attacker, target, ally, patron, other, scout, allyRealms } = scene();
    allyRealms(target, other);
    const colonist = Object.values(state.armies).find(army => army.factionId === ally && army.formations.some(formation => formation.unitId === 'unit.colonist'))!;
    issue(state, { type: 'found', factionId: ally, armyId: colonist.id, name: 'Supply hearth' });
    const town = Object.values(state.settlements).find(town => town.factionId === ally)!;
    const frontier = scout.cell;
    scout.cell = neighbors(town.cell, state.world.width, state.world.height).find(cell => isPassable(state.world.terrain[cell]!)
      && !Object.values(state.armies).some(army => army.cell === cell))!;
    refreshAuthoredSight(state);
    issue(state, { type: 'proposeSupplyAccess', factionId: attacker, targetFactionId: ally, settlementId: town.id, feeCoin: 1, termTurns: 10 });
    issue(state, { type: 'respondSupplyAccess', factionId: ally, offerId: state.supplyAccess.offers[0]!.id, accept: true });
    scout.cell = frontier;
    refreshAuthoredSight(state);

    state.wars.push(warPair(attacker, patron));
    recordWar(state, attacker, patron);
    issue(state, { type: 'proposePeace', factionId: attacker, targetFactionId: patron, terms: { offerCoin: 0, requestCoin: 0, truceTurns: 10 } });
    issue(state, { type: 'respondPeace', factionId: patron, offerId: state.diplomacy.offers[0]!.id, accept: true });
    const peace = `A binding peace protects this faction until turn ${state.turn + 10}.`;
    const supply = 'a supply agreement binds the realms.';
    expect(quote(state, attacker, patron)).toEqual({ blocker: peace, responders: [] });
    const responders = quote(state, attacker, target)!.responders;
    expect(responders.map(call => call.factionId)).toEqual([...[ally, other].sort(), patron]);
    expect(responders).toEqual(expect.arrayContaining([
      { factionId: ally, role: 'ally', outcome: 'blocked', reason: supply },
      { factionId: other, role: 'ally', outcome: 'joins' },
      { factionId: patron, role: 'patron', outcome: 'blocked', reason: peace },
    ]));
    const result = issue(state, { type: 'declareWar', factionId: attacker, targetFactionId: target });
    expect(state.wars).toEqual([warPair(attacker, target), warPair(attacker, other)].sort());
    expect(result.events.find(event => event.type === 'alliance_unanswered')!.message).toContain(supply);
    expect(result.events.find(event => event.type === 'patronage_unanswered')!.message).toContain(peace);
  });

  it('shares strategic command blockers while besieging, settling a capture, and after victory', () => {
    const state = conquestCampaign(), { playerFactionId: player, enemyFactionId: rival, settlementId, playerArmyId } = CONQUEST_FIXTURE;
    function verify(game: GameState, actor: string, target: string, blocker: string) {
      expect(quote(game, actor, target)).toEqual({ blocker, responders: [] });
      expect(applyCommand(game, { type: 'declareWar', factionId: actor, targetFactionId: target })).toEqual({ ok: false, error: blocker, events: [] });
    }
    issue(state, { type: 'declareWar', factionId: player, targetFactionId: rival });
    issue(state, { type: 'besiege', factionId: player, armyId: playerArmyId, settlementId });
    for (let turn = 0; turn < 3; turn++) issue(state, { type: 'endTurn', factionId: player });
    issue(state, { type: 'assault', factionId: player, settlementId });
    verify(state, player, rival, 'Resolve the pending battle before issuing strategic commands.');
    issue(state, { type: 'autoResolveBattle', factionId: player });
    verify(state, player, rival, 'Resolve the settlement capture before issuing strategic commands.');

    const victor = unificationCampaign();
    for (let turn = 0; !victor.victory && turn < 20; turn++) issue(victor, { type: 'endTurn', factionId: victor.turnOwnerId });
    verify(victor, victor.factions[1]!.id, victor.turnOwnerId, 'This campaign has ended in victory.');
  });
});
