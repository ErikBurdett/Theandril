import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { closeManagement, openCampaignJournal, openRealmAffairs } from './ui-navigation';

const position = fileURLToPath(new URL('../../docs/development/2026-12-09-rival-oaths/duskpress.theandril', import.meta.url));
const player = 'faction.ashen_compact', patron = 'faction.reedbound_council', client = 'citystate.duskpress';

async function importDuskpress(page: Page) {
  await page.goto('/');
  await page.getByLabel('Import save file').setInputFiles(position);
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 139');
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe('d691d5cd');
  const affairs = await openRealmAffairs(page);
  const target = affairs.getByRole('group', { name: 'Duskpress', exact: true });
  await expect(target).toContainText('Sworn to Reedbound Council until turn 140');
  await expect(target.getByRole('button', { name: 'Offer patronage to Duskpress' })).toHaveCount(0);
  return { affairs, target };
}

async function saveAndRestore(page: Page) {
  await closeManagement(page);
  const menu = page.getByTestId('campaign-menu');
  await menu.locator(':scope > summary').click();
  await menu.getByRole('button', { name: 'Save campaign', exact: true }).click();
  await expect(page.getByTestId('feedback')).toContainText('Campaign saved');
  const hash = await page.evaluate(() => window.__THEANDRIL__!.getStateHash());
  await page.reload();
  await page.getByRole('button', { name: 'Load campaign', exact: true }).click();
  await expect(page.getByTestId('feedback')).toContainText('Campaign restored');
  await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe(hash);
}

test('review and cancel the Duskpress declaration before bringing its patron into the war', async ({ page }, info) => {
  const { affairs, target } = await importDuskpress(page);
  // Ashen sees one Duskpress army. Its reports of the patron's borders give no direct war contact.
  const distant = affairs.getByRole('group', { name: 'Reedbound Council', exact: true });
  await expect(distant.getByRole('button', { name: 'Declare war on Reedbound Council', exact: true })).toBeDisabled();
  await expect(distant).toContainText('Scout a faction before declaring war.');
  const launcher = target.getByRole('button', { name: 'Review war with Duskpress', exact: true });
  await launcher.click();
  const review = target.getByRole('group', { name: 'War with Duskpress', exact: true });
  await expect(review.getByRole('heading')).toBeFocused();
  await expect(review).toContainText('Reedbound Council, its patron, would join the war against you.');
  await expect(review).toContainText('If you are still at war at the next collection, trade with Reedbound Council ends before either realm is paid. Each realm currently earns 4 coin per turn.');
  await review.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: info.outputPath('duskpress-war-1440.png') });
  await review.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(review).toHaveCount(0);
  await expect(launcher).toBeFocused();
  expect(await page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe('d691d5cd');
  await launcher.press('Enter');
  await review.getByRole('button', { name: 'Declare war on Duskpress', exact: true }).click();
  await expect(target).toContainText('At war');
  await expect(distant).toContainText('At war');
  const wars = [client, 'faction.cinder_march', patron];
  expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.wars)).toEqual(wars);
  const journal = await openCampaignJournal(page);
  await expect(journal).toContainText('Reedbound Council enters the war against Ashen Compact for its client Duskpress.');
  await saveAndRestore(page);
  expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.wars)).toEqual(wars);
  expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.alliances!.calls)).toContainEqual({ partnerId: client, allyId: patron, attackerId: player, turn: 139 });
  expect(await page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe('62ecea8e');
  await info.attach('war-seal', { body: await page.evaluate(() => window.__THEANDRIL__!.getStateHash()!), contentType: 'text/plain' });
});

test('wait out the rival oath and secure Duskpress as a client on a phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { target } = await importDuskpress(page);
  const launcher = target.getByRole('button', { name: 'Review war with Duskpress', exact: true });
  await launcher.click();
  const review = target.getByRole('group', { name: 'War with Duskpress', exact: true });
  await expect(review).toContainText('Reedbound Council, its patron, would join the war against you.');
  await target.evaluate(element => element.scrollIntoView({ block: 'start' }));
  expect(await review.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('duskpress-war-390.png') });
  await review.getByRole('button', { name: 'Cancel', exact: true }).click();
  await closeManagement(page);
  await page.getByRole('button', { name: 'End turn', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 140');
  await openRealmAffairs(page);
  await expect(target).not.toContainText('Sworn to Reedbound Council');
  await target.getByRole('button', { name: 'Offer patronage to Duskpress', exact: true }).click();
  const form = target.getByRole('form', { name: 'Offer patronage to Duskpress', exact: true });
  await form.getByLabel('Subsidy now', { exact: true }).fill('40');
  await form.getByLabel('Tribute each turn', { exact: true }).fill('3');
  await form.getByLabel('Term in turns', { exact: true }).fill('40');
  await expect(form).toContainText('Witness silver');
  await form.getByRole('button', { name: 'Send offer', exact: true }).click();
  await expect(target).toContainText('Your patronage offer awaits an answer');
  await closeManagement(page);
  await page.getByRole('button', { name: 'End turn', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 141');
  await openRealmAffairs(page);
  await expect(target).toContainText('Your client until turn 180');
  await saveAndRestore(page);
  const result = await page.evaluate(() => window.__THEANDRIL__!.getSummary()!);
  expect(result.diplomacy.clients).toContainEqual(expect.objectContaining({ clientId: client, patronId: player, startedTurn: 140, expiresTurn: 180 }));
  expect(result.wars).toEqual(['faction.cinder_march']);
  expect(await page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe('9bd15d86');
  await info.attach('peace-seal', { body: await page.evaluate(() => window.__THEANDRIL__!.getStateHash()!), contentType: 'text/plain' });
});
