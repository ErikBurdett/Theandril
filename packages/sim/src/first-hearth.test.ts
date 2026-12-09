import { directionNeighbor, FLOW_DIRECTION } from '@theandril/mapgen';
import { expect, it } from 'vitest';
import { applyCommand, createGame, firstHearthSite, getObservation, getSettlementLandObservation, stateHash } from './index';

it('quotes only the first hearth of the requesting realm and matches its actual worked land', () => {
  const state = createGame({ seed: 20260905, size: 'tiny', factionCount: 2 });
  const owner = state.turnOwnerId, before = stateHash(state);
  const observe = () => getObservation(state, owner, { firstHearthSites: true });
  const caravan = observe().armies.find(army => army.firstHearthSite)!;
  const site = caravan.firstHearthSite!;
  expect(site.blocker).toBeNull();
  expect(site.plots.length).toBeGreaterThan(1);
  for (const plot of site.plots) expect(directionNeighbor(caravan.cell, state.world.width, state.world.height, FLOW_DIRECTION[plot.direction])).toBe(plot.cell);
  expect(getObservation(state, owner).armies.every(army => !army.firstHearthSite)).toBe(true);
  expect(observe().armies.filter(army => army.firstHearthSite).map(army => army.factionId)).toEqual([owner]);
  expect(firstHearthSite(state, owner, caravan.cell, new Set([caravan.cell]), null).plots).toEqual([]);
  expect(stateHash(state)).toBe(before);
  expect(applyCommand(state, { type: 'found', factionId: owner, armyId: caravan.id, name: 'Witness Hearth' }).ok).toBe(true);
  const town = observe().settlements.find(town => town.factionId === owner)!, land = getSettlementLandObservation(state, owner, town.id)!;
  expect(observe().armies.every(army => !army.firstHearthSite)).toBe(true);
  for (const plot of [site.center, ...site.plots]) {
    const actual = land.cells.find(cell => cell.cell === plot.cell)!;
    expect(actual.claimed).toBe(true);
    expect(actual.yields).toMatchObject({ total: plot.total, affinity: plot.affinity });
    expect(actual.biome).toBe(plot.biome);
    expect(actual.worked).toBe(plot.cell === site.center.cell);
  }
  const plot = site.plots[1]!;
  expect(applyCommand(state, { type: 'setWorkedTiles', factionId: owner, settlementId: town.id, cells: [plot.cell] }).ok).toBe(true);
  const harvest = getSettlementLandObservation(state, owner, town.id)!.yields;
  for (const key of ['food', 'industry', 'coin', 'knowledge'] as const) expect(harvest[key] - land.yields[key]).toBe(plot.total[key]);
});
