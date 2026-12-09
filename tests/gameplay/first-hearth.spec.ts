import { expect, test } from '@playwright/test';
import { yieldText } from '../../apps/web/src/land-text';
import { selectFromRegistry } from './ui-navigation';

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`a caravan can scout or found from the map and assign its quoted first household plot at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByLabel('World seed').fill('20260905');
    await page.getByRole('button', { name: 'Begin campaign', exact: true }).click();
    const hud = page.getByTestId('current-selection'), popup = page.getByTestId('map-actions');
    const firstHearth = hud.getByRole('button', { name: 'Found here', exact: true });
    await firstHearth.click();
    const initial = await page.evaluate(() => window.__THEANDRIL__!.getStateHash());
    const founder = await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.ownArmies.find(army => army.firstHearthSite)!);
    const site = founder.firstHearthSite!;
    await expect(popup.getByRole('region', { name: 'Founding site' })).toContainText(yieldText(site.center.total));
    await expect(popup).toContainText('Founding supplies: 0 coin');
    await popup.getByRole('button', { name: /Scout with Wayfinder/ }).click();
    await expect(hud).toContainText('Wayfinder');
    expect(await page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe(initial);
    await selectFromRegistry(page, 'armies', founder.name);
    await firstHearth.click();
    const plot = site.plots[1]!;
    await popup.getByLabel('First household plot').selectOption(String(plot.cell));
    await expect(popup.getByLabel('First household plot').locator('option:checked')).toContainText(new RegExp('^' + plot.direction, 'i'));
    await expect(popup.getByTestId('first-household-yield')).toContainText(yieldText(plot.total));
    await popup.getByLabel('Settlement name').fill('Emberwatch');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: info.outputPath(`first-hearth-site-${viewport.width}.png`) });
    await popup.getByRole('button', { name: 'Found settlement', exact: true }).click();
    await expect(hud).toContainText('Emberwatch');
    const land = popup.getByTestId('land-cell');
    await expect(land).toContainText('Hex ' + plot.cell);
    await expect(land).toContainText(yieldText(plot.total));
    await land.getByRole('button', { name: 'Assign worker', exact: true }).click();
    await expect(land).toContainText('Owned · worker assigned');
    await expect(page.getByTestId('household-counts')).toContainText('0 unassigned');
    await page.screenshot({ path: info.outputPath(`first-household-assigned-${viewport.width}.png`) });
  });
}
