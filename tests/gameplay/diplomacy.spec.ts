import { closeManagement, openRealmAffairs } from './ui-navigation';
import { expect, test, type Page } from '@playwright/test';
import { applyCommand, createGame, serializeGame, type GameState } from '@theandril/sim';
import { CITY_STATE_TRADE, resourceById } from '@theandril/content';
import { exportSave } from '@theandril/persistence';
import { borderBattleCampaign } from '../../packages/test-fixtures/src/combat-fixture';
import { refreshAuthoredSight } from '../../packages/test-fixtures/src/authored-land';

async function importCampaign(page: Page, state: GameState): Promise<void> {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: 'peace-at-the-ford.theandril', mimeType: 'application/gzip', buffer: Buffer.from(await exportSave(serializeGame(state))) });
  await expect(page.getByTestId('feedback')).toContainText('Imported campaign');
}

test('review a funded peace package, receive AI acceptance, and restore the binding treaty', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await importCampaign(page, borderBattleCampaign());
  await openRealmAffairs(page);
  await page.getByRole('button', { name: 'Declare war on Reedbound Council', exact: true }).click();
  await openRealmAffairs(page);
  await page.getByRole('button', { name: 'Negotiate peace with Reedbound Council', exact: true }).click();
  await page.getByLabel('Coin offered', { exact: true }).fill('40');
  await page.getByLabel('Coin requested', { exact: true }).fill('0');
  await page.getByLabel('Peace duration', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Review peace terms', exact: true }).click();
  await expect(page.getByTestId('peace-assessment')).toContainText(/likely/i);
  await expect(page.getByTestId('peace-assessment')).toContainText('payment');
  await expect(page.getByTestId('peace-assessment')).toBeFocused();
  await page.getByTestId('peace-assessment').screenshot({ path: testInfo.outputPath('peace-assessment.png') });
  await page.screenshot({ path: testInfo.outputPath('peace-review.png'), fullPage: true });
  await page.getByRole('button', { name: 'Send peace offer', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__?.getSummary()?.diplomacy.offers.length)).toBe(1);
  await closeManagement(page);
  await page.getByRole('button', { name: 'End turn', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 2');
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__?.getSummary()?.diplomacy.treaties.length)).toBe(1);
  expect(await page.evaluate(() => window.__THEANDRIL__?.getSummary()?.wars)).toEqual([]);
  await openRealmAffairs(page);
  await expect(page.getByRole('button', { name: 'Declare war on Reedbound Council', exact: true })).toBeDisabled();
  await closeManagement(page);
  await page.getByText('Campaign & settings', { exact: true }).click();
  await page.getByRole('button', { name: 'Save campaign', exact: true }).click();
  await expect(page.getByTestId('feedback')).toContainText('Campaign saved');
  const hash = await page.evaluate(() => window.__THEANDRIL__?.getStateHash());
  await page.reload();
  await page.getByRole('button', { name: 'Load campaign', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 2');
  expect(await page.evaluate(() => window.__THEANDRIL__?.getStateHash())).toBe(hash);
  await openRealmAffairs(page);
  await page.screenshot({ path: testInfo.outputPath('binding-peace.png'), fullPage: true });
  expect(errors).toEqual([]);
});

test('a human can accept an incoming proposal and receive its actual payment', async ({ page }) => {
  const state = borderBattleCampaign();
  const [player, opponent] = state.factions;
  expect(applyCommand(state, { type: 'declareWar', factionId: opponent!.id, targetFactionId: player!.id }).ok).toBe(true);
  expect(applyCommand(state, { type: 'proposePeace', factionId: opponent!.id, targetFactionId: player!.id, terms: { offerCoin: 30, requestCoin: 0, truceTurns: 10 } }).ok).toBe(true);
  const offer = state.diplomacy.offers[0]!;
  const before = player!.treasury;
  await importCampaign(page, state);
  await openRealmAffairs(page);
  await page.getByRole('button', { name: `Accept peace offer ${offer.id}`, exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__?.getSummary()?.treasury)).toBe(before + 30);
  expect(await page.evaluate(() => window.__THEANDRIL__?.getSummary()?.wars)).toEqual([]);
  expect(await page.evaluate(() => window.__THEANDRIL__?.getSummary()?.diplomacy.offers.length)).toBe(0);
});

test('an unfundable incoming offer explains its blocker and remains rejectable', async ({ page }) => {
  const state = borderBattleCampaign();
  const [player, opponent] = state.factions;
  const town = Object.values(state.settlements).find(town => town.factionId === opponent!.id)!;
  expect(applyCommand(state, { type: 'declareWar', factionId: opponent!.id, targetFactionId: player!.id }).ok).toBe(true);
  expect(applyCommand(state, { type: 'proposePeace', factionId: opponent!.id, targetFactionId: player!.id, terms: { offerCoin: 40, requestCoin: 0, truceTurns: 10 } }).ok).toBe(true);
  for (const itemId of ['building.granary', 'building.workshop', 'building.market']) expect(applyCommand(state, { type: 'queue', factionId: opponent!.id, settlementId: town.id, itemId }).ok).toBe(true);
  const offer = state.diplomacy.offers[0]!;
  await importCampaign(page, state);
  await openRealmAffairs(page);
  await expect(page.getByTestId(`peace-offer-${offer.id}`)).toContainText('no longer fund');
  await expect(page.getByRole('button', { name: `Accept peace offer ${offer.id}`, exact: true })).toBeDisabled();
  await page.getByRole('button', { name: `Reject peace offer ${offer.id}`, exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__?.getSummary()?.diplomacy.offers.length)).toBe(0);
  expect(await page.evaluate(() => window.__THEANDRIL__?.getSummary()?.wars.length)).toBe(1);
});

test('a realm offers patronage, sees the oath it made and can release it', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await importCampaign(page, borderBattleCampaign());
  const client = await page.evaluate(() => {
    const view = window.__THEANDRIL__!.getSummary()!;
    return view.factions.find(faction => faction.id !== view.factionId)!;
  });
  await openRealmAffairs(page);
  await page.getByRole('button', { name: `Offer patronage to ${client.name}`, exact: true }).click();
  await page.getByLabel('Subsidy now', { exact: true }).fill('40');
  await page.getByLabel('Tribute each turn', { exact: true }).fill('6');
  await page.getByLabel('Term in turns', { exact: true }).fill('20');
  // Every part of the bargain is stated before it is sent.
  await expect(page.getByTestId('patronage-builder')).toContainText('You pay 40 coin on acceptance');
  await expect(page.getByTestId('tribute-schedule')).toContainText('19 payments of 6 coin before expiry, 114 coin in all');
  await expect(page.getByTestId('tribute-schedule')).toContainText('gain 74 coin');
  await page.getByLabel('Term in turns', { exact: true }).fill('40');
  await page.getByLabel('Tribute each turn', { exact: true }).fill('3');
  await expect(page.getByTestId('tribute-schedule')).toContainText('39 payments of 3 coin before expiry, 117 coin in all');
  await expect(page.getByTestId('tribute-schedule')).toContainText('gain 77 coin');
  await expect(page.getByTestId('patronage-builder')).toContainText('unification bid');
  await page.screenshot({ path: testInfo.outputPath('patronage-offer.png'), fullPage: true });
  await page.getByRole('button', { name: 'Send offer', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__?.getSummary()?.diplomacy.clientOffers.length)).toBe(1);
  expect(errors).toEqual([]);
});

test('a city-state quotes its trade good while the player negotiates an oath', async ({ page }) => {
  const state = createGame({ seed: 74, size: 'tiny', factionCount: 4, cityStateCount: 1, pace: 'short', generatorVersion: 4 });
  const city = state.factions.find(faction => faction.id.startsWith('citystate.'))!;
  const offering = CITY_STATE_TRADE.find(entry => entry.cityStateId === city.id)!;
  const good = resourceById.get(offering.resourceId)!.name;
  const armies = Object.values(state.armies);
  armies.find(army => army.factionId === state.turnOwnerId)!.cell = armies.find(army => army.factionId === city.id)!.cell + 1;
  refreshAuthoredSight(state);
  await importCampaign(page, state);
  const affairs = await openRealmAffairs(page);
  await affairs.getByRole('button', { name: `Offer patronage to ${city.name}`, exact: true }).click();
  const builder = affairs.getByTestId('patronage-builder');
  const quote = builder.getByTestId('tribute-schedule');
  await expect(quote).toContainText(`Each paid turn brings ${offering.amount} ${good}, up to ${19 * offering.amount}`);
  await builder.getByLabel('Tribute each turn', { exact: true }).fill('0');
  await builder.getByLabel('Term in turns', { exact: true }).fill('40');
  await expect(quote).toContainText('This oath carries no coin tribute.');
  await expect(quote).toContainText(`Each turn before expiry brings ${offering.amount} ${good}, up to ${39 * offering.amount}`);
  await builder.getByRole('button', { name: 'Send offer', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__?.getSummary()?.diplomacy.clientOffers[0]?.terms)).toEqual({ giftCoin: 40, tributeCoin: 0, termTurns: 40 });
});

test('an accepted oath is visible to both realms, refuses war and survives a save', async ({ page }) => {
  const state = borderBattleCampaign();
  const [patron, client] = state.factions;
  const terms = { giftCoin: 40, tributeCoin: 6, termTurns: 20 };
  expect(applyCommand(state, { type: 'proposeClient', factionId: patron!.id, targetFactionId: client!.id, terms }).ok).toBe(true);
  const offerId = state.diplomacy.clientOffers[0]!.id;
  expect(applyCommand(state, { type: 'respondClient', factionId: client!.id, offerId, accept: true }).ok).toBe(true);
  await importCampaign(page, state);
  await openRealmAffairs(page);
  await expect(page.getByTestId(`patronage-${client!.id}`)).toContainText('Your client until turn');
  await expect(page.getByTestId('patronage')).toContainText(client!.name);
  await expect(page.getByRole('button', { name: `Declare war on ${client!.name}`, exact: true })).toBeDisabled();
  await closeManagement(page);
  await page.getByText('Campaign & settings', { exact: true }).click();
  await page.getByRole('button', { name: 'Save campaign', exact: true }).click();
  await expect(page.getByTestId('feedback')).toContainText('Campaign saved');
  const hash = await page.evaluate(() => window.__THEANDRIL__?.getStateHash());
  await page.reload();
  await page.getByRole('button', { name: 'Load campaign', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__?.getStateHash())).toBe(hash);
  await openRealmAffairs(page);
  await page.getByRole('button', { name: `Release ${client!.name}`, exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__?.getSummary()?.diplomacy.clients.length)).toBe(0);
  await expect(page.getByRole('button', { name: `Declare war on ${client!.name}`, exact: true })).toBeEnabled();
});
