import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { createJournal } from '@theandril/chronicle';
import { exportSave, serializeCampaign } from '@theandril/persistence';
import { applyCommand, createGame, getObservation, type GameCommand } from '@theandril/sim';
import { closeManagement, openRealmAffairs } from './ui-navigation';

async function coalitionPosition(turn: number, mode: 'player' | 'watch' = 'player') {
  const state = createGame({ seed: 74, size: 'standard', factionCount: 6, cityStateCount: 1 });
  const patron = state.turnOwnerId;
  const majors = state.factions.filter(faction => faction.id.startsWith('faction.') && faction.id !== patron);
  const [long, short, foreignPatron, foreignClient] = majors;
  const city = state.factions.find(faction => faction.id.startsWith('citystate.'))!;
  // Isolate the treaty terms from fiscal failure while preparing the position.
  for (const faction of state.factions) faction.treasury = 200;
  const issue = (command: GameCommand) => {
    const result = applyCommand(state, command);
    if (!result.ok) throw new Error(result.error);
  };
  for (const faction of state.factions) {
    const caravan = Object.values(state.armies).find(army => army.factionId === faction.id && army.formations.some(item => item.unitId === 'unit.colonist'))!;
    issue({ type: 'found', factionId: faction.id, armyId: caravan.id, name: faction.name });
  }
  const swear = (patronId: string, clientId: string, termTurns: number, tributeCoin: number) => {
    issue({ type: 'proposeClient', factionId: patronId, targetFactionId: clientId, terms: { giftCoin: 24, tributeCoin, termTurns } });
    issue({ type: 'respondClient', factionId: clientId, offerId: state.diplomacy.clientOffers[0]!.id, accept: true });
  };
  swear(patron, long!.id, 20, 4);
  swear(foreignPatron!.id, foreignClient!.id, 10, 2);
  swear(patron, short!.id, 10, 3);
  swear(patron, city.id, 10, 2);
  while (state.turn < turn) issue({ type: 'endTurn', factionId: patron });
  const view = getObservation(state, patron);
  expect(view.projects).toHaveLength(0);
  const goods = view.diplomacy.clientGoods!.find(item => item.clientId === city.id)!;
  const first = view.diplomacy.clients.find(bond => bond.patronId === patron && bond.expiresTurn === 11)!;
  const bytes = Buffer.from(await exportSave(serializeCampaign(state, createJournal(state, { mode, coverage: 'from-save' }).materialize())));
  return { patron, short: short!, long: long!, foreignClient: foreignClient!, city, goods, bytes, first };
}

async function importPosition(page: Page, bytes: Buffer) {
  await page.goto('/');
  await page.getByLabel('Import save file').setInputFiles({ name: 'coalition-terms.theandril', mimeType: 'application/gzip', buffer: bytes });
  await expect(page.getByTestId('feedback')).toContainText('Imported campaign');
}

for (const width of [1440, 390]) {
  test(`a patron reviews expiring oaths and releases one client at ${width}px`, async ({ page }, info) => {
    const position = await coalitionPosition(10);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await importPosition(page, position.bytes);
    await writeFile(info.outputPath('expiring-oaths.theandril'), position.bytes);
    const initialHash = await page.evaluate(() => window.__THEANDRIL__!.getStateHash());
    const hud = page.getByTestId('next-action-causes');
    await hud.locator(':scope > summary').click();
    await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getSummary()!.exploredCells)).toBeGreaterThan(0);
    if (width === 1440) await page.screenshot({ path: info.outputPath('client-oath-deadline.png') });
    await hud.getByRole('button', { name: '2 client oaths end on turn 11' }).click();
    const affairs = page.getByRole('dialog', { name: 'Realm affairs' });
    const ledger = affairs.getByRole('region', { name: 'Your client oaths' });
    const rows = ledger.getByRole('article');
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toHaveAttribute('id', position.first.id);
    await expect(rows.first()).toBeFocused();
    await expect(rows.nth(0)).toContainText('Expires turn 11 · 1 turn left');
    await expect(rows.nth(1)).toContainText('Expires turn 11 · 1 turn left');
    await expect(rows.nth(2)).toContainText('Expires turn 21 · 11 turns left');
    const short = ledger.getByRole('article', { name: `Oath of ${position.short.name}`, exact: true });
    const city = ledger.getByRole('article', { name: `Oath of ${position.city.name}`, exact: true });
    await expect(short).toContainText('Tribute is 3 coin per turn. No further payment is scheduled.');
    await expect(city).toContainText(`Each paid turn also brings ${position.goods.amount} ${position.goods.name}.`);
    await expect(rows.nth(2)).toContainText('40 coin remains scheduled');
    await expect(ledger).not.toContainText(position.foreignClient.name);
    expect(await page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe(initialHash);
    await ledger.evaluate(element => element.scrollIntoView({ block: 'start' }));
    expect(await ledger.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`client-oaths-${width}.png`) });
    const release = affairs.getByRole('button', { name: `Release ${position.short.name}`, exact: true });
    await expect(release).toHaveCount(1);
    await release.click();
    await expect(short).toHaveCount(0);
    await expect(rows).toHaveCount(2);
    await closeManagement(page);
    await hud.locator(':scope > summary').click();
    const remaining = hud.getByRole('button', { name: `Oath of ${position.city.name} ends on turn 11` });
    await expect(remaining).toBeVisible();
    await remaining.click();
    await expect(city).toBeFocused();
    await closeManagement(page);
    await page.getByRole('button', { name: 'End turn', exact: true }).click();
    await expect(page.getByTestId('turn-counter')).toHaveText('Turn 11');
    await expect(remaining).toHaveCount(0);
    await openRealmAffairs(page);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(position.long.name);
    await expect(rows.first()).toContainText('Expires turn 21 · 10 turns left');
  });
}

test('the three-turn expiry warning opens on time', async ({ page }) => {
  const position = await coalitionPosition(7);
  await importPosition(page, position.bytes);
  const jump = page.getByTestId('next-action-causes').getByRole('button', { name: '2 client oaths end on turn 11', includeHidden: true });
  await expect(jump).toHaveCount(0);
  await page.getByRole('button', { name: 'End turn', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 8');
  await page.getByTestId('next-action-causes').locator(':scope > summary').click();
  await expect(jump).toBeVisible();
});

test('watch can inspect an oath without being prompted to release it', async ({ page }) => {
  const position = await coalitionPosition(10, 'watch');
  await importPosition(page, position.bytes);
  await expect(page.getByTestId('watch-controls')).toContainText('AI watch paused');
  await expect(page.getByRole('button', { name: '2 client oaths end on turn 11', includeHidden: true })).toHaveCount(0);
  const affairs = await openRealmAffairs(page);
  await expect(affairs.getByRole('button', { name: `Release ${position.short.name}`, exact: true })).toBeDisabled();
});
