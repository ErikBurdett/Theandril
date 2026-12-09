import { expect, test } from 'vitest';
import { createGame, getObservation, serializeGame, stateHash } from '@theandril/sim';
import { applyRecordedCommand, createArchive, generateChronicles, parseArchive, replayArchive } from './index';
import { conquestCampaign, CONQUEST_FIXTURE } from '../../test-fixtures/src/conquest-fixture';
import { unificationCampaign } from '../../test-fixtures/src/victory-fixture';

test('the tome names both sides of each refused envoy while the technical archive retains both notices', () => {
  const game = unificationCampaign();
  const [patron, client] = game.factions;
  const terms = { giftCoin: 40, tributeCoin: 3, termTurns: 40 };
  const first = createArchive(game, { mode: 'player', coverage: 'from-save' });
  expect(applyRecordedCommand(game, first, { type: 'proposeClient', factionId: patron!.id, targetFactionId: client!.id, terms }).ok).toBe(true);
  // Import after the proposal. Only the recipient's response and the parties
  // who actually received that response are available in the new archive.
  const archive = createArchive(game, { mode: 'player', coverage: 'from-save' });
  const issue = (command: Parameters<typeof applyRecordedCommand>[2]) => expect(applyRecordedCommand(game, archive, command).ok).toBe(true);
  issue({ type: 'respondClient', factionId: client!.id, offerId: game.diplomacy.clientOffers[0]!.id, accept: false });
  issue({ type: 'endTurn', factionId: game.turnOwnerId });
  issue({ type: 'proposeClient', factionId: patron!.id, targetFactionId: client!.id, terms });
  issue({ type: 'respondClient', factionId: client!.id, offerId: game.diplomacy.clientOffers[0]!.id, accept: false });
  for (let round = 0; round < game.projects[0]!.requiredTurns; round++) issue({ type: 'endTurn', factionId: game.turnOwnerId });

  const refusal = `${client!.name} declined patronage from ${patron!.name}.`;
  const documents = generateChronicles(game, archive);
  const chapters = documents.history.chapters.filter(chapter => chapter.paragraphs.includes(refusal));
  expect(chapters.map(chapter => chapter.turnFrom)).toEqual([archive.initialTurn, archive.initialTurn + 1]);
  expect(chapters.flatMap(chapter => chapter.paragraphs).filter(line => line === refusal)).toHaveLength(2);
  expect(documents.historyText).not.toContain('was refused.');
  expect(JSON.parse(documents.technical).records).toEqual(archive.records);
  expect(archive.records.flatMap(record => record.events).filter(event => event.type === 'client_refused')).toHaveLength(4);
  expect(stateHash(replayArchive(archive))).toBe(stateHash(game));

  // A one-sided archival notice cannot identify the proposer.
  const oneSided = structuredClone(archive);
  oneSided.records[0]!.events = oneSided.records[0]!.events.filter(event => event.factionId === client!.id);
  const partial = generateChronicles(game, oneSided).history.chapters.find(chapter => chapter.turnFrom === archive.initialTurn && chapter.title.startsWith('Turn'))!;
  expect(partial.paragraphs).toContain(oneSided.records[0]!.events[0]!.message);
  expect(partial.paragraphs).not.toContain(refusal);
});

test('the history names the client that withdrew and prints world news once without assigning it to a witness', () => {
  const game = unificationCampaign();
  const [patron, client] = game.factions;
  const archive = createArchive(game, { mode: 'player', coverage: 'from-save' });
  const issue = (command: Parameters<typeof applyRecordedCommand>[2]) => expect(applyRecordedCommand(game, archive, command).ok).toBe(true);
  issue({ type: 'proposeClient', factionId: patron!.id, targetFactionId: client!.id, terms: { giftCoin: 0, tributeCoin: 0, termTurns: 20 } });
  issue({ type: 'respondClient', factionId: client!.id, offerId: game.diplomacy.clientOffers[0]!.id, accept: true });
  issue({ type: 'endTurn', factionId: game.turnOwnerId });
  issue({ type: 'renounceClient', factionId: client!.id });
  // The patron holds eight hearths independently. This withdrawal cannot stop it.
  const bid = game.projects[0]!;
  for (let round = 0; round < bid.requiredTurns; round++) issue({ type: 'endTurn', factionId: game.turnOwnerId });
  const documents = generateChronicles(game, archive);
  const lines = documents.history.chapters.flatMap(chapter => chapter.paragraphs);
  const notices = archive.records.flatMap(record => record.events);
  for (const type of ['victory_project_started', 'campaign_victory']) {
    const copies = notices.filter(event => event.type === type);
    expect(copies).toHaveLength(2);
    const printed = copies[0]!.message.replace('holding 8 of 9', 'directly holding 8 of 9');
    expect(printed).toContain('directly holding 8 of 9');
    expect(lines.filter(line => line.includes(printed))).toEqual([printed]);
  }
  const breach = notices.find(event => event.type === 'client_broken')!;
  expect(lines.filter(line => line.includes(breach.message))).toEqual([`${client!.name} withdrew its oath to ${patron!.name}. ${breach.message}`]);
  expect(JSON.parse(documents.technical).records).toEqual(archive.records);
  expect(stateHash(replayArchive(archive))).toBe(stateHash(game));
});

test('retains every command and event after the bounded campaign feed rotates', () => {
  const game = createGame({ seed: 17, size: 'tiny' });
  const archive = createArchive(game, { mode: 'watch' });
  for (let i = 0; i < 65; i++) expect(applyRecordedCommand(game, archive, { type: 'endTurn', factionId: game.turnOwnerId }).ok).toBe(true);
  expect(game.events).toHaveLength(200);
  expect(archive.records).toHaveLength(65);
  expect(archive.records.flatMap(record => record.events).filter(event => event.type === 'turn_started')).toHaveLength(260);
  // Rules 49 adds the ages that begin for each of the two realms (Roads on turn 12, Seams on 24 at the Short pace): four more events.
  // Rules 53 adds the crises of those ages for each realm: begun with Roads, ended as Seams begins, begun with Seams, ended with its term: eight more.
  expect(archive.records.flatMap(record => record.events).filter(event => event.type.startsWith('crisis_'))).toHaveLength(8);
  expect(archive.records.flatMap(record => record.events)).toHaveLength(412); // Includes late upkeep shortfalls.
  expect(archive.records[0]?.turn).toBe(1);
  expect(archive.records.at(-1)?.afterTurn).toBe(66);
  expect(stateHash(replayArchive(parseArchive(JSON.parse(JSON.stringify(archive)) as unknown, game)))).toBe(stateHash(game));
  expect(getObservation(game, game.turnOwnerId)).not.toHaveProperty('archive');
  expect(() => generateChronicles(game, archive)).toThrow(/until victory/);
});

test('records refused orders without state changes, detaches caller data, and verifies exact replay', () => {
  const game = createGame({ seed: 19, size: 'tiny', factionCount: 2 });
  const archive = createArchive(game, { mode: 'player' });
  const hash = stateHash(game);
  const command = { type: 'move' as const, factionId: game.turnOwnerId, armyId: 'army.missing', target: 1 };
  expect(applyRecordedCommand(game, archive, command).ok).toBe(false);
  command.target = 20;
  expect(archive.records[0]?.command).toMatchObject({ target: 1 });
  expect(archive.records[0]?.error).toBeTruthy();
  expect(stateHash(game)).toBe(hash);
  expect(stateHash(replayArchive(archive))).toBe(hash);
  const changed = structuredClone(archive);
  changed.records[0]!.error = 'invented';
  expect(() => replayArchive(changed)).toThrow(/result mismatch/);
});

test('preserves completed tactical rounds, capture consequences and archive continuation', () => {
  const game = conquestCampaign();
  const archive = createArchive(game, { mode: 'player', coverage: 'from-save' });
  const factionId = CONQUEST_FIXTURE.playerFactionId;
  const issue = (command: Parameters<typeof applyRecordedCommand>[2]) => expect(applyRecordedCommand(game, archive, command).ok).toBe(true);
  issue({ type: 'declareWar', factionId, targetFactionId: CONQUEST_FIXTURE.enemyFactionId });
  issue({ type: 'besiege', factionId, armyId: CONQUEST_FIXTURE.playerArmyId, settlementId: CONQUEST_FIXTURE.settlementId });
  for (let i = 0; i < 3; i++) issue({ type: 'endTurn', factionId });
  issue({ type: 'assault', factionId, settlementId: CONQUEST_FIXTURE.settlementId });
  issue({ type: 'autoResolveBattle', factionId });
  expect(game.pendingCapture).not.toBeNull();
  issue({ type: 'resolveCapture', factionId, settlementId: CONQUEST_FIXTURE.settlementId, outcome: 'occupy' });
  const restored = parseArchive(JSON.parse(JSON.stringify(archive)) as unknown, game);
  expect(restored.records.flatMap(record => record.battles)).toHaveLength(1);
  expect(restored.records.flatMap(record => record.battles)[0]?.combat.log.length).toBeGreaterThan(0);
  expect(serializeGame(replayArchive(restored))).toBe(serializeGame(game));
  const missingReport = structuredClone(restored);
  missingReport.records.find(record => record.battles.length)!.battles = [];
  expect(() => parseArchive(missingReport, game)).toThrow(/battle report/);
  expect(() => replayArchive(missingReport)).toThrow(/battle mismatch/);
});

test('rejects discontinuity, mismatched campaign, and false complete-history claims', () => {
  const game = createGame({ seed: 21, size: 'tiny', factionCount: 2 });
  const archive = createArchive(game, { mode: 'player' });
  applyRecordedCommand(game, archive, { type: 'endTurn', factionId: game.turnOwnerId });
  const broken = structuredClone(archive);
  broken.records[0]!.sequence = 7;
  expect(() => parseArchive(broken, game)).toThrow(/sequence/);
  const foreign = createGame({ seed: 22, size: 'tiny', factionCount: 2 });
  expect(() => parseArchive(archive, foreign)).toThrow(/different campaign/);
  expect(() => parseArchive(createArchive(game, { mode: 'watch' }), game)).toThrow(/generated campaign start/);
  expect(parseArchive(createArchive(game, { mode: 'watch', coverage: 'from-save' }), game).coverage).toBe('from-save');
  const other = createGame({ seed: 21, size: 'tiny', factionCount: 2 });
  const otherArchive = createArchive(other, { mode: 'watch' });
  applyRecordedCommand(other, otherArchive, { type: 'found', factionId: other.turnOwnerId, armyId: 'army.1', name: 'Different history' });
  applyRecordedCommand(other, otherArchive, { type: 'endTurn', factionId: other.turnOwnerId });
  expect(() => parseArchive(archive, other)).toThrow(/latest checkpoint/);
});
