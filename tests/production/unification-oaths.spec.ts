import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { exportSave } from '@theandril/persistence';
import { serializeGame } from '@theandril/sim';
import { unificationCampaign } from '../../packages/test-fixtures/src/victory-fixture';
import { closeManagement, openRealmAffairs } from '../gameplay/ui-navigation';

test('the portable last-oath position can be played in the built game', async ({ page }) => {
  await page.goto('./');
  expect(await page.evaluate(() => typeof window.__THEANDRIL__)).toBe('undefined');
  const save = fileURLToPath(new URL('../../docs/development/2026-12-03-unification-oaths/last-oath.theandril', import.meta.url));
  await page.getByLabel('Import save file').setInputFiles(save);
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 59');
  const affairs = await openRealmAffairs(page);
  const bid = affairs.getByTestId('unification-faction.reedbound_council');
  await bid.getByRole('button', { name: 'Review oath with Reedbound Council' }).click();
  await affairs.getByRole('button', { name: 'Renounce Reedbound Council', exact: true }).click();
  await expect(bid.getByTestId('client-pledge')).toHaveCount(0);
  await closeManagement(page);
  await page.getByRole('button', { name: 'End turn', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText('Turn 60');
  await openRealmAffairs(page);
  await expect(bid).toContainText('The realm lost the hearth support it needed');
});

test('opening a bid replaces the capital forecast with the actual progress', async ({ page }) => {
  const state = unificationCampaign();
  await page.goto('./');
  await page.getByLabel('Import save file').setInputFiles({ name: 'bidder.theandril', mimeType: 'application/gzip', buffer: Buffer.from(await exportSave(serializeGame(state))) });
  await expect(page.getByTestId('turn-counter')).toHaveText(`Turn ${state.turn}`);
  const openVictory = async () => {
    await page.getByRole('button', { name: 'Realm progression', exact: true }).click();
    await page.getByRole('tab', { name: 'Victory', exact: true }).click();
    return page.getByTestId('unification-status');
  };
  const status = await openVictory();
  await expect(status).toContainText('A public bid opens at your capital when the round ends');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'End turn', exact: true }).click();
  await expect(page.getByTestId('turn-counter')).toHaveText(`Turn ${state.turn + 1}`);
  await openVictory();
  await expect(status).toContainText('Your public bid at Ledger Hearth has held for 0 of 5 turns');
  await expect(status).not.toContainText('A public bid opens');
});
