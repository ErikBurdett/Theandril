import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { exportSave } from '@theandril/persistence';
import { applyCommand, createGame, getObservation, serializeGame, type GameCommand } from '@theandril/sim';
import { refreshAuthoredSight } from '../../packages/test-fixtures/src/authored-land';
import { unificationCampaign } from '../../packages/test-fixtures/src/victory-fixture';
import { closeManagement, openRealmAffairs } from './ui-navigation';

/** Author only the distribution of the nine hearths. The oath, tribute, bid
 * and its four accumulated turns all go through the simulation. */
async function importOathCampaign(page: Page, stage: 'final-round' | 'offer' | 'offer-during-bid') {
  const state = unificationCampaign();
  const client = state.turnOwnerId, patron = state.factions.find(faction => faction.id !== client)!;
  const seat = state.settlements[state.land.capitals[client]!]!;
  const otherHearths = Object.values(state.settlements).filter(town => town.factionId === client && town.id !== seat.id);
  // With just the client's capital remaining, the patron qualifies on its own.
  const transferred = stage === 'offer-during-bid' ? 7 : 5;
  for (const hearth of otherHearths.slice(0, transferred)) hearth.factionId = patron.id;
  refreshAuthoredSight(state);
  patron.treasury = 200;
  const issue = (command: GameCommand) => {
    const result = applyCommand(state, command);
    if (!result.ok) throw new Error(result.error);
  };
  if (stage === 'offer-during-bid') issue({ type: 'endTurn', factionId: client });
  issue({ type: 'proposeClient', factionId: patron.id, targetFactionId: client, terms: { giftCoin: 40, tributeCoin: 2, termTurns: 20 } });
  const offerId = state.diplomacy.clientOffers[0]!.id;
  if (stage === 'final-round') {
    issue({ type: 'respondClient', factionId: client, offerId, accept: true });
    for (let round = 0; round < 5; round++) issue({ type: 'endTurn', factionId: client });
    expect(state.projects).toContainEqual(expect.objectContaining({ factionId: patron.id, status: 'active', progress: 4, requiredTurns: 5 }));
  }

  await page.goto('/');
  const name = stage === 'final-round' ? 'last-oath.theandril' : stage === 'offer' ? 'first-offer.theandril' : 'open-bid-offer.theandril';
  const buffer = Buffer.from(await exportSave(serializeGame(state)));
  await writeFile(test.info().outputPath(name), buffer);
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/gzip', buffer });
  await expect(page.getByTestId('feedback')).toContainText('Imported campaign');
  return { patron, seat, turn: state.turn, offerId };
}

async function openDecision(page: Page, name: string) {
  const decisions = page.getByTestId('next-action-causes');
  if (await decisions.getAttribute('open') === null) await decisions.locator(':scope > summary').click();
  await decisions.getByRole('button', { name, exact: true }).click();
  return page.getByRole('dialog', { name: 'Realm affairs' });
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`a client can find its pledged seat and withdraw its decisive oath at ${viewport.width}px`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize(viewport);
    const { patron, seat, turn } = await importOathCampaign(page, 'final-round');
    const affairs = await openDecision(page, 'Review pivotal Unification bid');
    const bid = affairs.getByTestId(`unification-${patron.id}`);
    const pledge = bid.getByTestId('client-pledge');
    await expect(bid).toContainText('4/5 turns held');
    await expect(pledge).toContainText('support of 9 hearths and needs 8');
    await expect(pledge).toContainText('Your oath pledges 3 hearths');
    await expect(pledge).toContainText('Withdrawing now would leave 6');
    await expect(pledge).toContainText('the bid ends by the close of the round');
    const locate = pledge.getByRole('button', { name: `Locate pledged hearth ${seat.name}`, exact: true });
    await locate.scrollIntoViewIfNeeded();
    await expect(locate).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`pledge-ledger-${viewport.width}.png`) });
    const beforeReview = await page.evaluate(() => window.__THEANDRIL__!.getStateHash());
    await locate.click();
    await expect(affairs).toHaveCount(0);
    await expect(page.getByTestId('next-action-causes')).not.toHaveAttribute('open');
    const selection = page.getByTestId('current-selection');
    await expect(selection).toContainText(seat.name);
    await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getSelection())).toEqual({ settlementId: seat.id, cell: seat.cell });
    await expect.poll(() => page.evaluate(cell => window.__THEANDRIL__!.getCellScreenPoint(cell)?.inViewport, seat.cell)).toBe(true);
    await expect(selection.getByRole('button', { name: 'Review Unification bid' })).toBeInViewport();
    await page.screenshot({ path: info.outputPath(`pledged-hearth-${viewport.width}.png`) });
    await selection.getByRole('button', { name: 'Review Unification bid' }).click();
    await pledge.getByRole('button', { name: `Review oath with ${patron.name}`, exact: true }).click();
    const renounce = affairs.getByRole('button', { name: `Renounce ${patron.name}`, exact: true });
    await expect(renounce).toBeFocused();
    await expect(renounce).toBeInViewport();
    expect(await page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe(beforeReview);
    await renounce.click();
    await expect(pledge).toHaveCount(0);
    await expect(bid).toContainText('active · 4/5 turns held');
    await closeManagement(page);

    // A client can leave between renouncing and the round that resolves the bid.
    await page.getByText('Campaign & settings', { exact: true }).click();
    await page.getByRole('button', { name: 'Save campaign', exact: true }).click();
    await expect(page.getByTestId('feedback')).toContainText('Campaign saved');
    const savedHash = await page.evaluate(() => window.__THEANDRIL__!.getStateHash());
    await page.reload();
    await page.getByRole('button', { name: 'Load campaign', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__THEANDRIL__!.getStateHash())).toBe(savedHash);
    await openRealmAffairs(page);
    await expect(bid).toContainText('active · 4/5 turns held');
    await expect(pledge).toHaveCount(0);
    await closeManagement(page);
    await page.getByRole('button', { name: 'End turn', exact: true }).click();
    await expect(page.getByTestId('turn-counter')).toHaveText(`Turn ${turn + 1}`);
    await openRealmAffairs(page);
    await expect(bid).toContainText('cancelled');
    await expect(bid).toContainText('the unification bid ended');
    if (viewport.width === 1440) {
      await bid.scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath('oath-withdrawn-bid-ended.png') });
    }
    expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.victory)).toBeNull();
    expect(errors).toEqual([]);
  });
}

test('keeping that same oath lets the rival win at the round’s close', async ({ page }, info) => {
  const { patron } = await importOathCampaign(page, 'final-round');
  await page.getByRole('button', { name: 'Realm progression', exact: true }).click();
  const progression = page.getByRole('dialog', { name: 'Realm progression' });
  await progression.getByRole('tab', { name: 'Victory', exact: true }).click();
  const pledge = progression.getByTestId(`unification-${patron.id}`).getByTestId('client-pledge');
  await pledge.getByRole('button', { name: `Review oath with ${patron.name}`, exact: true }).click();
  await expect(progression).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Renounce ${patron.name}`, exact: true })).toBeFocused();
  await closeManagement(page);
  await page.getByRole('button', { name: 'End turn', exact: true }).click();
  await expect(page.getByTestId('victory-result')).toContainText(`${patron.name} achieved Unification`);
  expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.victory)).toMatchObject({ path: 'unification', factionId: patron.id });
  await page.screenshot({ path: info.outputPath('oath-kept-rival-victory.png') });
});

for (const answer of ['Accept', 'Refuse'] as const) {
  test(`${answer} an oath before a public bid and see whose hearths back it`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { patron, turn, offerId } = await importOathCampaign(page, 'offer');
    const affairs = await openDecision(page, `Review patronage offer from ${patron.name}`);
    const offer = affairs.getByTestId(`patronage-offer-${offerId}`);
    await expect(offer).toBeFocused();
    await expect(affairs.getByRole('button', { name: `Offer patronage to ${patron.name}`, exact: true })).toHaveCount(0);
    await expect(offer.getByTestId('oath-support')).toContainText(`Accepting would pledge your 3 hearths to ${patron.name} for Unification`);
    await expect(offer).toContainText('40 coin now for a 20-turn oath');
    await expect(offer.getByTestId('tribute-schedule')).toContainText('19 payments of 2 coin before expiry, 38 coin in all');
    await expect(offer.getByTestId('tribute-schedule')).toContainText('gain 2 coin');
    await expect(offer.getByRole('button', { name: `View Unification bid by ${patron.name}` })).toHaveCount(0);
    if (answer === 'Accept') await page.screenshot({ path: info.outputPath('incoming-oath-390.png') });
    const treasury = await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.treasury);
    await offer.getByRole('button', { name: `${answer} patronage offer ${offerId}`, exact: true }).click();
    await expect(offer).toHaveCount(0);
    expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.treasury)).toBe(treasury + (answer === 'Accept' ? 40 : 0));
    const standing = affairs.getByTestId('faction-encounters').getByTestId('oath-support');
    if (answer === 'Accept') await expect(standing).toContainText(`Your oath pledges your 3 hearths to ${patron.name} for Unification`);
    else await expect(standing).toHaveCount(0);
    await closeManagement(page);
    await page.getByRole('button', { name: 'End turn', exact: true }).click();
    await expect(page.getByTestId('turn-counter')).toHaveText(`Turn ${turn + 1}`);
    await openRealmAffairs(page);
    const bid = affairs.getByTestId(`unification-${patron.id}`);
    if (answer === 'Accept') {
      await expect(bid).toContainText('active · 0/5 turns held');
      await expect(bid.getByTestId('client-pledge')).toContainText('Your oath pledges 3 hearths');
    } else {
      await expect(bid).toHaveCount(0);
      expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.diplomacy.clients)).toEqual([]);
    }
  });
}

test('an incoming oath links to an existing public bid before consent', async ({ page }) => {
  const { patron, offerId } = await importOathCampaign(page, 'offer-during-bid');
  const affairs = await openDecision(page, `Review patronage offer from ${patron.name}`);
  const offer = affairs.getByTestId(`patronage-offer-${offerId}`);
  const support = offer.getByTestId('oath-support');
  await expect(support).toContainText('your 1 hearth');
  await expect(support).toContainText('The public bid has held for 0 of 5 turns');
  await offer.getByRole('button', { name: `View Unification bid by ${patron.name}`, exact: true }).click();
  const bid = affairs.getByTestId(`unification-${patron.id}`);
  await expect(bid).toBeFocused();
  await expect(bid).toContainText('active · 0/5 turns held');
  await expect(bid.getByTestId('client-pledge')).toHaveCount(0);
  expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.diplomacy.clients)).toEqual([]);
});

test('answer and renounce an oath from a known envoy whose realm is still beyond sight', async ({ page }) => {
  const state = createGame({ seed: 74, size: 'standard', factionCount: 12 });
  const client = state.turnOwnerId, patron = state.factions[1]!;
  const before = getObservation(state, client);
  expect(before.factions.map(faction => faction.id)).toEqual([client]);
  const sent = applyCommand(state, { type: 'proposeClient', factionId: patron.id, targetFactionId: client,
    terms: { giftCoin: 40, tributeCoin: 2, termTurns: 20 } });
  expect(sent.ok, sent.error).toBe(true);
  const offerId = state.diplomacy.clientOffers[0]!.id;
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: 'envoy-beyond-sight.theandril', mimeType: 'application/gzip', buffer: Buffer.from(await exportSave(serializeGame(state))) });
  await expect(page.getByTestId('feedback')).toContainText('Imported campaign');
  const affairs = await openDecision(page, `Review patronage offer from ${patron.name}`);
  const offer = affairs.getByTestId(`patronage-offer-${offerId}`);
  await expect(offer).toBeFocused();
  await expect(offer).toContainText(`From ${patron.name}`);
  await expect(offer.getByTestId('oath-support')).toContainText(`You hold no hearths to pledge to ${patron.name} today`);
  const war = affairs.getByRole('button', { name: `Declare war on ${patron.name}`, exact: true });
  await expect(war).toHaveCount(0);
  await offer.getByRole('button', { name: `Accept patronage offer ${offerId}`, exact: true }).click();
  const personalOath = affairs.getByTestId('patronage');
  await expect(personalOath).toContainText(`Your realm answers to ${patron.name}`);
  await expect(personalOath.getByTestId('oath-support')).toContainText('You hold no hearths to pledge');
  await expect(war).toHaveCount(0);
  const geography = await page.evaluate(() => {
    const view = window.__THEANDRIL__!.getSummary()!;
    return { factions: view.factions.map(faction => faction.id), armies: view.armies.map(army => army.id),
      settlements: view.settlements.map(town => town.id), explored: view.exploredCells };
  });
  expect(geography).toEqual({ factions: [client], armies: before.armies.map(army => army.id),
    settlements: before.settlements.map(town => town.id), explored: before.cells.length });
  await personalOath.getByRole('button', { name: `Renounce ${patron.name}`, exact: true }).click();
  await expect(personalOath).toHaveCount(0);
  expect(await page.evaluate(() => window.__THEANDRIL__!.getSummary()!.diplomacy.clients)).toEqual([]);
});
