import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { isPassable, neighbors } from '@theandril/mapgen';
import { deserializeCampaign, exportSave, importSave } from '@theandril/persistence';
import { getObservation, serializeGame } from '@theandril/sim';
import { refreshAuthoredSight } from '../../packages/test-fixtures/src/authored-land';
import { closeManagement, openRealmAffairs } from './ui-navigation';

const position = fileURLToPath(new URL('../../docs/development/2026-12-03-coalition-terms/coalition-campaign.theandril', import.meta.url));
const cases = [
  { width: 1440, height: 1000, id: 'faction.cinder_march', name: 'Cinder March', report: '5 hearths', signed: 149 },
  { width: 390, height: 844, id: 'citystate.ossary', name: 'Ossary', report: 'one hearth', signed: 151 },
] as const;

for (const target of cases) {
  test(`send an envoy to ${target.name} from a border report at ${target.width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width: target.width, height: target.height });
    await page.goto('/');
    await page.getByLabel('Import save file').setInputFiles(position);
    await expect(page.getByTestId('turn-counter')).toHaveText('Turn 149');
    const affairs = await openRealmAffairs(page);
    const realm = affairs.getByRole('group', { name: target.name, exact: true });
    const report = `No hearth centers in sight. Border reports place ${target.report} under this banner.`;
    await expect(realm).toContainText(report);
    const button = realm.getByRole('button', { name: `Offer patronage to ${target.name}`, exact: true });
    await button.click();
    const form = realm.getByRole('form', { name: `Offer patronage to ${target.name}`, exact: true });
    await expect(form.getByRole('heading')).toBeFocused();
    await expect(form).toContainText(report);
    await form.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(button).toBeFocused();
    await expect(realm).toContainText(report);
    await button.press('Enter');
    await form.getByLabel('Tribute each turn', { exact: true }).fill('3');
    await form.getByLabel('Term in turns', { exact: true }).fill('40');
    await expect(form).toContainText('39 payments of 3 coin');
    await form.evaluate(element => element.scrollIntoView({ block: 'center' }));
    expect(await form.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`envoy-${target.width}.png`) });
    const sight = () => page.evaluate(id => {
      const view = window.__THEANDRIL__!.getSummary()!;
      return { explored: view.exploredCells, names: view.settlements.filter(town => town.factionId === id).map(town => town.name) };
    }, target.id);
    const known = await sight();
    expect(known.names).toEqual([]);
    await form.getByRole('button', { name: 'Send offer', exact: true }).click();
    await expect(realm).toContainText('Your patronage offer awaits an answer until turn 152');
    expect(await sight()).toEqual(known);
    await closeManagement(page);
    const menu = page.getByTestId('campaign-menu');
    await menu.locator(':scope > summary').click();
    await menu.getByRole('button', { name: 'Save campaign', exact: true }).click();
    await expect(page.getByTestId('feedback')).toContainText('Campaign saved');
    await page.reload();
    await page.getByRole('button', { name: 'Load campaign', exact: true }).click();
    await expect(page.getByTestId('feedback')).toContainText('Campaign restored');
    await openRealmAffairs(page);
    await expect(realm).toContainText(report);
    await expect(realm).toContainText('Your patronage offer awaits an answer until turn 152');
    expect(await sight()).toEqual(known);
    // Ossary first sends a peace offer to Cinder March, then answers a peace offer.
    // Its envoy is still pending as those diplomatic choices take precedence.
    for (let turn = 149; turn <= target.signed; turn++) {
      await expect(realm).toContainText('Your patronage offer awaits an answer until turn 152');
      await closeManagement(page);
      await page.getByRole('button', { name: 'End turn', exact: true }).click();
      await expect(page.getByTestId('turn-counter')).toHaveText(`Turn ${turn + 1}`);
      await openRealmAffairs(page);
    }
    await expect(realm).not.toContainText('Your patronage offer awaits an answer');
    await expect(realm).toContainText(`Your client until turn ${target.signed + 40}`);
  });
}

test('sighting a hearth distinguishes it from the other hearths in border reports', async ({ page }) => {
  const { game } = deserializeCampaign(await importSave(await readFile(position)));
  const id = 'faction.cinder_march';
  const scout = Object.values(game.armies).find(army => army.factionId === game.turnOwnerId && !game.transports[army.id] && army.formations.some(formation => formation.unitId === 'unit.scout'))!;
  // Revisit a previously reported hearth in an authored sight variant of the saved position.
  const town = Object.values(game.settlements).find(town => town.factionId === id && Object.values(game.land.known[game.turnOwnerId]!).some(cell => cell.factionId === id && cell.settlementId === town.id))!;
  const occupied = new Set([...Object.values(game.armies), ...Object.values(game.settlements)].map(item => item.cell));
  const approach = neighbors(town.cell, game.world.width, game.world.height).find(cell => isPassable(game.world.terrain[cell]!) && !occupied.has(cell));
  if (approach === undefined) throw new Error('The scouting position needs open ground beside the recorded hearth.');
  scout.cell = approach;
  refreshAuthoredSight(game);
  const view = getObservation(game, game.turnOwnerId);
  expect(view.settlements.filter(town => town.factionId === id)).toHaveLength(1);
  expect(view.factions.find(faction => faction.id === id)?.rememberedHearths).toBe(4);
  await page.goto('/');
  await page.getByLabel('Import save file').setInputFiles({ name: 'scout-report.theandril', mimeType: 'application/gzip', buffer: Buffer.from(await exportSave(serializeGame(game))) });
  await expect(page.getByTestId('feedback')).toContainText('Imported campaign');
  const realm = (await openRealmAffairs(page)).getByRole('group', { name: 'Cinder March', exact: true });
  await expect(realm).toContainText('One hearth center in sight. Border reports place 4 other hearths under this banner.');
});
