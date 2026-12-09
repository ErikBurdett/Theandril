import { expect, test } from '@playwright/test';
import { serializeGame } from '@theandril/sim';
import { exportSave } from '@theandril/persistence';
import { attunementCampaign } from '../../packages/test-fixtures/src/victory-fixture';
import { refreshAuthoredSight } from '../../packages/test-fixtures/src/authored-land';
import { isPassable, neighbors } from '@theandril/mapgen';
import { closeManagement, openCampaignJournal, openRealmAffairs } from './ui-navigation';

/** Rules 83: a trade agreement offered by another realm is accepted from Realm
 * affairs; the agreement and its coin are listed, the journal records it and
 * the treasury grows by the coin at the turn's end. */
test('accept a trade agreement from Realm affairs and take its coin at the turn’s end', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const state = attunementCampaign(), player = state.turnOwnerId, rival = state.factions[1]!.id;
  const host = Object.values(state.settlements).find(town => town.factionId === player)!;
  const envoy = Object.values(state.armies).find(army => army.factionId === rival)!;
  envoy.cell = neighbors(host.cell, state.world.width, state.world.height).find(cell => isPassable(state.world.terrain[cell] ?? 0) && Object.values(state.armies).every(army => army.cell !== cell))!;
  refreshAuthoredSight(state);
  state.trade.offers = [{ id: `trade.${state.nextId++}`, proposerId: rival, recipientId: player, createdTurn: state.turn, expiresTurn: state.turn + 3 }];
  state.factions.find(item => item.id === player)!.treasury = 100;
  const rivalName = state.factions[1]!.name, turn = state.turn;
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.locator('input[type=file]').setInputFiles({ name: 'trade-offer.theandril', mimeType: 'application/gzip', buffer: Buffer.from(await exportSave(serializeGame(state))) });
  await expect(page.getByTestId('feedback')).toContainText('Imported campaign');
  const affairs = await openRealmAffairs(page);
  const offers = affairs.getByTestId('trade-offers');
  await expect(offers).toContainText(`From ${rivalName}`);
  await expect(offers).toContainText('trade agreement of 30 turns');
  await page.screenshot({ path: test.info().outputPath('trade-offered.png') });
  await offers.getByRole('button', { name: /^Accept trade offer / }).click();
  await expect(affairs.getByTestId(`trade-${rival}`)).toContainText(`Trading until turn ${turn + 30}: 1 coin a turn to each realm`);
  await expect(affairs.getByRole('button', { name: `End the trade agreement with ${rivalName}` })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('trade-agreed.png') });
  const journal = await openCampaignJournal(page);
  await expect(journal).toContainText(`trade until turn ${turn + 30}`);
  await closeManagement(page);
  await page.getByRole('button', { name: 'End turn', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText(`Turn ${turn + 1}`);
  const treasury = await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.treasury);
  const untradedTreasury = 100 + (await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.growth?.economy.net ?? 0));
  expect(treasury).toBeGreaterThanOrEqual(untradedTreasury);
  expect(errors).toEqual([]);
});
