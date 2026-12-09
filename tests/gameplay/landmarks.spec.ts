import { expect, test, type Page } from '@playwright/test';
import { landmarks, serializeGame } from '@theandril/sim';
import { landmarkKind } from '@theandril/content';
import { hexDistance } from '@theandril/mapgen';
import { exportSave } from '@theandril/persistence';
import { attunementCampaign } from '../../packages/test-fixtures/src/victory-fixture';
import { closeManagement, openCampaignJournal, openRealmAffairs, openSelectedOrders, selectFromRegistry } from './ui-navigation';

/** Rules 51: a landmark on explored ground is named on its hex, with what it
 * yields to the hearth that works it. */
test('select a landmark hex and read its name, story and yield in the hex inspector', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const state = attunementCampaign(), player = state.turnOwnerId;
  const host = Object.values(state.settlements).find(town => town.factionId === player)!;
  const site = landmarks(state.world).filter(item => state.explored[player]!.has(item.cell)).sort((a, b) => hexDistance(a.cell, host.cell, state.world.width) - hexDistance(b.cell, host.cell, state.world.width))[0]!;
  const kind = landmarkKind(site.kindId)!;
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.locator('input[type=file]').setInputFiles({ name: 'landmark.theandril', mimeType: 'application/gzip', buffer: Buffer.from(await exportSave(serializeGame(state))) });
  await expect(page.getByTestId('feedback')).toContainText('Imported campaign');
  await selectFromRegistry(page, 'settlements', host.name);
  await page.getByTestId('map-container').scrollIntoViewIfNeeded();
  const point = await page.evaluate(cell => window.__THEANDRIL__!.getCellScreenPoint(cell), site.cell);
  expect(point?.inViewport).toBe(true);
  await page.mouse.click(point!.x, point!.y);
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getSelection().cell)).toBe(site.cell);
  // The hex inspector lives in the selected-orders window.
  const orders = await openSelectedOrders(page);
  const inspector = orders.getByTestId('landmark');
  await expect(inspector).toContainText(kind.name);
  await expect(inspector).toContainText(kind.description.slice(0, 40));
  await expect(inspector).toContainText('Worked by the hearth that claims it');
  await page.screenshot({ path: test.info().outputPath('landmark-inspector.png') });
  expect(errors).toEqual([]);
});

/** Rules 52: an event of the old places is offered at a hearth whose borders
 * hold a landmark and answered from Realm affairs like any other. */
test('answer a landmark event from Realm affairs and read its coin in the treasury and the journal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const state = attunementCampaign(), player = state.turnOwnerId;
  const host = Object.values(state.settlements).find(town => town.factionId === player)!;
  state.factions.find(item => item.id === player)!.treasury = 100;
  state.hearthEvents.pending = [{ id: `event.${state.turn}.1`, factionId: player, settlementId: host.id, templateId: 'event.pilgrims_at_the_place', turn: state.turn, expiresTurn: state.turn + 5 }];
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.locator('input[type=file]').setInputFiles({ name: 'pilgrims.theandril', mimeType: 'application/gzip', buffer: Buffer.from(await exportSave(serializeGame(state))) });
  await expect(page.getByTestId('feedback')).toContainText('Imported campaign');
  const affairs = await openRealmAffairs(page);
  const panel = affairs.getByTestId('hearth-events');
  await expect(panel).toContainText('Pilgrims at the old place');
  await expect(panel).toContainText(`within the borders of ${host.name}`);
  await expect(panel).toContainText('+40 coin');
  await page.screenshot({ path: test.info().outputPath('landmark-event-offered.png') });
  await panel.getByRole('button', { name: `Charge a toll: Pilgrims at the old place at ${host.name}` }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByText(/\b140\b.*coin|coin.*\b140\b/).first()).toBeVisible();
  const journal = await openCampaignJournal(page);
  await expect(journal).toContainText('Pilgrims at the old place at');
  await expect(journal).toContainText('charge a toll');
  expect(errors).toEqual([]);
});

const discoveries = [
  { name: 'Witness Stair', kindId: 'landmark.witness_stair', seed: 286, home: 456, march: 457, site: 461 },
  { name: 'Drowned Causeway', kindId: 'landmark.drowned_causeway', seed: 77, home: 1178, march: 1179, site: 1325 },
];

async function beginArchipelago(page: Page, seed: number, watch = false) {
  await page.goto('/');
  await page.getByLabel('World seed').fill(String(seed));
  await page.getByLabel('World size').selectOption('tiny');
  await page.getByLabel('Map type').selectOption('archipelago');
  await page.getByRole('spinbutton', { name: 'Faction count', exact: true }).fill('4');
  await page.getByRole('spinbutton', { name: 'City-states', exact: true }).fill('0');
  if (watch) await page.getByLabel('Campaign mode').selectOption('watch');
  await page.getByRole('button', { name: 'Begin campaign', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 1');
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getArtDiagnostics()?.state)).toBe('ready');
}

for (const { name, kindId, seed, home, march, site } of discoveries) {
  test(`scout the ${name}, read its map silhouette and remember it on returning home`, async ({ page }, info) => {
    await beginArchipelago(page, seed);

    const footprint = () => page.evaluate(cell =>
      window.__THEANDRIL__!.getArtDiagnostics()!.tileFootprints.find(item => item.cell === cell && item.role === 'landmark'), site);
    expect(await page.evaluate(cell => window.__THEANDRIL__!.getTerrainArt(cell), site)).toBeUndefined();
    expect(await footprint()).toBeUndefined();

    await selectFromRegistry(page, 'armies', /Wayfinder/);
    await openSelectedOrders(page);
    await page.getByRole('button', { name: `Move to cell ${march}`, exact: true }).click();
    await closeManagement(page);
    await expect.poll(footprint).toMatchObject({ assetId: kindId, boundsKind: 'opaque-union', alpha: 1 });
    const discovered = await page.evaluate(() => window.__THEANDRIL__!.getStateHash());
    await page.getByTestId('map-container').focus();
    await page.keyboard.press('Escape');
    await page.mouse.move(0, 0);
    await page.getByTestId('map-container').screenshot({ path: info.outputPath(kindId + '-discovered.png') });
    const point = await page.evaluate(cell => window.__THEANDRIL__!.getCellScreenPoint(cell), site);
    expect(point?.inViewport).toBe(true);
    await page.mouse.click(point!.x, point!.y);
    await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getSelection().cell)).toBe(site);
    await openSelectedOrders(page);
    await expect(page.getByTestId('landmark')).toContainText(name);
    await closeManagement(page);
    await page.getByRole('button', { name: 'Focus selection', exact: true }).click();
    await page.mouse.move(0, 0);
    await expect.poll(footprint).toMatchObject({ assetId: kindId });
    await page.getByTestId('map-container').screenshot({ path: info.outputPath(kindId + '-normal.png') });
    const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true });
    for (let i = 0; i < 4; i++) await zoomIn.click();
    await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getPerformanceCounters().zoom)).toBeGreaterThan(2);
    await expect.poll(footprint).toMatchObject({ assetId: kindId });
    await page.getByTestId('map-container').screenshot({ path: info.outputPath(kindId + '-near.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Focus selection', exact: true }).click();
    await expect.poll(footprint).toMatchObject({ assetId: kindId, alpha: 1 });
    await page.getByTestId('map-container').screenshot({ path: info.outputPath(kindId + '-390.png') });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('button', { name: 'Focus selection', exact: true }).click();
    const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true });
    for (let i = 0; i < 7; i++) await zoomOut.click();
    await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getArtDiagnostics()?.lod)).toBe('strategic-glyphs');
    expect(await footprint()).toBeUndefined();
    expect(await page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe(discovered);
    for (let i = 0; i < 3; i++) await zoomIn.click();

    await selectFromRegistry(page, 'armies', /Wayfinder/);
    await openSelectedOrders(page);
    await page.getByRole('button', { name: `Move to cell ${home}`, exact: true }).click();
    await closeManagement(page);
    await expect.poll(footprint).toMatchObject({ assetId: kindId, alpha: .4 });
    expect(await page.evaluate(cell => window.__THEANDRIL__!.getTerrainArt(cell)?.visible, site)).toBe(false);
  });
}

test('restoring spectator fog removes the revealed Witness Stair from the cached map', async ({ page }) => {
  const { seed, site, kindId } = discoveries[0]!;
  await beginArchipelago(page, seed, true);
  const footprint = () => page.evaluate(cell =>
    window.__THEANDRIL__!.getArtDiagnostics()!.tileFootprints.find(item => item.role === 'landmark' && item.cell === cell), site);
  const hash = await page.evaluate(() => window.__THEANDRIL__!.getStateHash());
  expect(await footprint()).toBeUndefined();
  await page.getByRole('button', { name: 'Reveal spectator map', exact: true }).click();
  await expect.poll(footprint).toMatchObject({ assetId: kindId, alpha: 1 });
  expect(await page.evaluate(cell => window.__THEANDRIL__!.getSummary()!.landmarks!.some(site => site.cell === cell), site)).toBe(false);
  await page.getByRole('button', { name: 'Restore fog of war', exact: true }).click();
  await expect.poll(footprint).toBeUndefined();
  expect(await page.evaluate(cell => window.__THEANDRIL__!.getTerrainArt(cell), site)).toBeUndefined();
  expect(await page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe(hash);
});
