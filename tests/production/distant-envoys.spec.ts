import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { closeManagement, openCampaignJournal } from '../gameplay/ui-navigation';

const save = fileURLToPath(new URL('../../docs/development/2026-12-04-distant-envoys/distant-envoy.theandril', import.meta.url));

for (const answer of ['Accept', 'Refuse'] as const) {
  test(`the Ashen Compact can ${answer.toLowerCase()} Morrow Spore’s distant envoy in the built game`, async ({ page }, info) => {
    await page.goto('./');
    expect(await page.evaluate(() => typeof window.__THEANDRIL__)).toBe('undefined');
    await page.getByLabel('Import save file').setInputFiles(save);
    await expect(page.getByTestId('turn-counter')).toHaveText('Turn 78');
    const decisions = page.getByTestId('next-action-causes');
    await decisions.locator(':scope > summary').click();
    await decisions.getByRole('button', { name: 'Review patronage offer from Morrow Spore', exact: true }).click();
    const offer = page.getByRole('article', { name: 'Patronage offer from Morrow Spore', exact: true });
    await expect(offer).toBeFocused();
    await expect(offer).toContainText('Accepting would pledge your 4 hearths to Morrow Spore');
    await expect(offer).toContainText('39 payments of 3 coin');
    if (answer === 'Accept') await offer.screenshot({ path: info.outputPath('morrow-envoy.png') });
    await offer.getByRole('button', { name: `${answer} patronage offer client.1028`, exact: true }).click();
    await expect(offer).toHaveCount(0);
    const oath = page.getByRole('article', { name: 'Your oath to Morrow Spore', exact: true });
    if (answer === 'Accept') await expect(oath).toContainText('until turn 118');
    else await expect(oath).toHaveCount(0);
    await closeManagement(page);
    await expect(page.getByRole('banner')).toContainText(answer === 'Accept' ? '207 coin' : '167 coin');
    const journal = await openCampaignJournal(page);
    await expect(journal.getByTestId('chronicle')).toContainText(answer === 'Accept'
      ? 'Ashen Compact answers to Morrow Spore until turn 118' : 'Ashen Compact declined patronage from Morrow Spore.');
  });
}
