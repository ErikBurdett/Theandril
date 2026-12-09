import { z } from 'zod';
import { ATTUNEMENT_VICTORY, CONTENT_HASH, PROSPERITY_PROJECT } from '@theandril/content';
import { mapSizeOf, type MapSize } from '@theandril/mapgen';
import { sameJson, stablePrettyJson } from './json-equivalence';
import { schema13CampaignBattleSchema, type BattlePresentationObserver } from '@theandril/sim';
import { describePatronageRefusal, describeVictoryEvent, isCityState } from '@theandril/sim';
import { applyCommand, applyCommandForVersion, battleReportForVersion, commandSchemaForVersion, createGame, deserializeGame, eventSchema, campaignBattleSchema, schema15CampaignBattleSchema, legacyCampaignBattleSchema, schema6CampaignBattleSchema, schema7CampaignBattleSchema, serializeGame, stateHash, stateHashForVersion, SAVE_VERSION, type BattleReport, type CommandResult, type DomainEvent, type GameCommand, type GameState, type PhaseObserver } from '@theandril/sim';

export { CampaignJournal, createJournal, resumeJournal } from './journal';
export type { JournalHeader, JournalCommit, JournalOptions } from './journal';

export type CampaignMode = 'player' | 'watch';
export type ArchiveCoverage = 'complete' | 'from-save';
export type ArchiveRulesVersion = 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | 50 | 51 | 52 | 53 | 54 | 55 | 56 | 57 | 58 | 59 | 60 | 61 | 62 | 63 | 64 | 65 | 66 | 67 | 68 | 69 | 70 | 71 | 72 | 73 | 74 | 75 | 76 | 77 | 78 | 79 | 80 | 81 | 82 | 83;
export type ArchivedBattleReport = BattleReport | z.infer<typeof legacyCampaignBattleSchema> | z.infer<typeof schema6CampaignBattleSchema> | z.infer<typeof schema7CampaignBattleSchema>;
export interface ArchiveRecord {
  sequence: number;
  turn: number;
  afterTurn: number;
  command: unknown;
  ok: boolean;
  error: string | null;
  events: DomainEvent[];
  battles: ArchivedBattleReport[];
  checkpoint: string | null;
  checkpointVersion: ArchiveRulesVersion | null;
  rulesVersion: ArchiveRulesVersion;
}
export interface CampaignArchive {
  version: 2;
  mode: CampaignMode;
  coverage: ArchiveCoverage;
  initialSave: string;
  initialHash: string;
  initialSaveVersion: ArchiveRulesVersion;
  initialTurn: number;
  records: ArchiveRecord[];
  finalHash: string | null;
  finalHashVersion: ArchiveRulesVersion | null;
}
export interface HistoryChapter { title: string; turnFrom: number; turnTo: number; paragraphs: string[] }
export interface ChronicleDocuments {
  history: { title: string; subtitle: string; coverage: string; chapters: HistoryChapter[] };
  technicalPages: { turn: number; text: string }[];
  technical: string;
  historyText: string;
}

const hash = z.string().regex(/^[a-f0-9]{8}$/);
const turn = z.number().int().min(1).max(1_000_000);
const legacyRecordSchema = z.object({
  sequence: z.number().int().positive(), turn, afterTurn: turn,
  command: z.unknown(), ok: z.boolean(), error: z.string().max(5000).nullable(),
  events: z.array(eventSchema).max(200_000), battles: z.array(legacyCampaignBattleSchema).max(1), checkpoint: hash.nullable(),
}).strict();
const legacyArchiveSchema = z.object({
  version: z.literal(1), mode: z.enum(['player', 'watch']), coverage: z.enum(['complete', 'from-save']),
  initialSave: z.string().max(64 * 1024 * 1024), initialHash: hash, initialTurn: turn,
  records: z.array(legacyRecordSchema).max(1_000_000), finalHash: hash.nullable(),
}).strict();
const hashVersion = z.union([z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.literal(13), z.literal(14), z.literal(15), z.literal(16), z.literal(17), z.literal(18), z.literal(19), z.literal(20), z.literal(21), z.literal(22), z.literal(23), z.literal(24), z.literal(25), z.literal(26), z.literal(27), z.literal(28), z.literal(29), z.literal(30), z.literal(31), z.literal(32), z.literal(33), z.literal(34), z.literal(35), z.literal(36), z.literal(37), z.literal(38), z.literal(39), z.literal(40), z.literal(41), z.literal(42), z.literal(43), z.literal(44), z.literal(45), z.literal(46), z.literal(47), z.literal(48), z.literal(49), z.literal(50), z.literal(51), z.literal(52), z.literal(53), z.literal(54), z.literal(55), z.literal(56), z.literal(57), z.literal(58), z.literal(59), z.literal(60), z.literal(61), z.literal(62), z.literal(63), z.literal(64), z.literal(65), z.literal(66), z.literal(67), z.literal(68), z.literal(69), z.literal(70), z.literal(71), z.literal(72), z.literal(73), z.literal(74), z.literal(75), z.literal(76), z.literal(77), z.literal(78), z.literal(79), z.literal(80), z.literal(81), z.literal(82), z.literal(83)]);
// Reports are validated in their original format. Never add modern metadata to old evidence.
const recordSchema = z.discriminatedUnion('rulesVersion', [
  legacyRecordSchema.extend({ checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(4) }).strict(),
  legacyRecordSchema.extend({ checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(5) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema6CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(6) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema7CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(7) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema13CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(8) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema13CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(9) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema13CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(10) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema13CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(11) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema13CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(12) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema13CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(13) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema15CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(14) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(schema15CampaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(15) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(16) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(17) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(18) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(19) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(20) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(21) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(22) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(23) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(24) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(25) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(26) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(27) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(28) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(29) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(30) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(31) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(32) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(33) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(34) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(35) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(36) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(37) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(38) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(39) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(40) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(41) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(42) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(43) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(44) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(45) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(46) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(47) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(48) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(49) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(50) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(51) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(52) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(53) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(54) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(55) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(56) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(57) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(58) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(59) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(60) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(61) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(62) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(63) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(64) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(65) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(66) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(67) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(68) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(69) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(70) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(71) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(72) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(73) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(74) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(75) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(76) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(77) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(78) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(79) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(80) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(81) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(82) }).strict(),
  legacyRecordSchema.extend({ battles: z.array(campaignBattleSchema).max(1), checkpointVersion: hashVersion.nullable(), rulesVersion: z.literal(83) }).strict(),
]);
const archiveSchema = legacyArchiveSchema.extend({ version: z.literal(2), initialSaveVersion: hashVersion, records: z.array(recordSchema).max(1_000_000), finalHashVersion: hashVersion.nullable() }).strict();

function snapshotVersion(text: string): ArchiveRulesVersion {
  const value: unknown = JSON.parse(text);
  return z.object({ version: hashVersion }).parse(value).version;
}
function migrateArchive(raw: unknown): CampaignArchive {
  const version = z.object({ version: z.number().int() }).parse(raw).version;
  if (version === 2) return archiveSchema.parse(raw);
  if (version !== 1) throw new Error('Unsupported campaign archive version.');
  const prior = legacyArchiveSchema.parse(raw);
  if (snapshotVersion(prior.initialSave) !== 4) throw new Error('Legacy archive requires a schema-4 origin.');
  // Preserve the original snapshot and every recorded hash; only annotate their formats.
  return { ...prior, version: 2, initialSaveVersion: 4, records: prior.records.map(record => ({ ...record, checkpointVersion: record.checkpoint ? 4 : null, rulesVersion: 4 })), finalHashVersion: prior.finalHash ? 4 : null };
}

function mapSize(game: GameState): MapSize {
  const match = mapSizeOf(game.world.width, game.world.height, game.world.generatorVersion);
  if (!match) throw new Error('Archive world dimensions are unsupported.');
  return match;
}

/** Archive work is observational; it never participates in canonical state hashes. */
export function createArchive(game: GameState, options: { mode: CampaignMode; coverage?: ArchiveCoverage }): CampaignArchive {
  return { version: 2, mode: options.mode, coverage: options.coverage ?? 'complete', initialSave: serializeGame(game),
    initialHash: stateHash(game), initialSaveVersion: SAVE_VERSION, initialTurn: game.turn, records: [], finalHash: game.victory ? stateHash(game) : null, finalHashVersion: game.victory ? SAVE_VERSION : null };
}

/** The only worker command entry point: capture results before the bounded feeds rotate. */
export function applyRecordedCommand(game: GameState, archive: CampaignArchive, command: GameCommand, observe?: PhaseObserver, onBattle?: BattlePresentationObserver): CommandResult {
  // Detach before applying: caller-owned proposals must not rewrite old records later.
  const submitted: unknown = structuredClone(command);
  const beforeTurn = game.turn;
  const result = applyCommand(game, command, observe, onBattle);
  const finishedBattle = result.events.some(event => event.type === 'battle_finished') ? game.battleReports.at(-1) : undefined;
  const checkpoint = result.ok && (command.type === 'endTurn' || game.victory) ? stateHash(game) : null;
  archive.records.push({ sequence: archive.records.length + 1, turn: beforeTurn, afterTurn: game.turn, command: submitted,
    ok: result.ok, error: result.error ?? null, events: structuredClone(result.events),
    battles: finishedBattle ? [structuredClone(battleReportForVersion(finishedBattle, SAVE_VERSION))] : [], checkpoint, checkpointVersion: checkpoint ? SAVE_VERSION : null, rulesVersion: SAVE_VERSION });
  if (game.victory && !archive.finalHash) { archive.finalHash = checkpoint ?? stateHash(game); archive.finalHashVersion = SAVE_VERSION; }
  return result;
}

/** Strict shape/provenance validation. Full replay is an explicit diagnostic, not a load-time world scan per order. */
export function parseArchive(raw: unknown, current: GameState): CampaignArchive {
  const archive = migrateArchive(raw);
  const initial = deserializeGame(archive.initialSave);
  if (snapshotVersion(archive.initialSave) !== archive.initialSaveVersion || stateHashForVersion(initial, archive.initialSaveVersion) !== archive.initialHash || initial.turn !== archive.initialTurn) throw new Error('Archive initial snapshot mismatch.');
  if (initial.world.seed !== current.world.seed || initial.world.width !== current.world.width || initial.world.height !== current.world.height
    || initial.turnOwnerId !== current.turnOwnerId || initial.pace !== current.pace || initial.world.generatorVersion !== current.world.generatorVersion || initial.world.layout !== current.world.layout || initial.rosterVersion !== current.rosterVersion || initial.factions.map(f => f.id).join('|') !== current.factions.map(f => f.id).join('|')) throw new Error('Archive belongs to a different campaign.');
  if (archive.coverage === 'complete') {
    const cityStateCount = initial.factions.filter(faction => isCityState(faction.id)).length;
    const generated = createGame({ rulesVersion: archive.initialSaveVersion, seed: initial.world.seed, size: mapSize(initial), factionCount: initial.factions.length - cityStateCount, ...(cityStateCount ? { cityStateCount } : {}), pace: initial.pace, generatorVersion: initial.world.generatorVersion, rosterVersion: initial.rosterVersion, ...(initial.world.layout !== 'legacy' ? { layout: initial.world.layout } : {}), ...(archive.initialSaveVersion >= 9 ? { factionDefinitionId: initial.factions[0]!.definitionId } : {}) });
    if (stateHashForVersion(generated, archive.initialSaveVersion) !== archive.initialHash) throw new Error('Complete history must begin at the generated campaign start.');
  }
  let expectedTurn = initial.turn;
  let latestRulesVersion = archive.initialSaveVersion;
  for (let i = 0; i < archive.records.length; i++) {
    const record = archive.records[i]!;
    if (record.sequence !== i + 1 || record.turn !== expectedTurn) throw new Error('Archive sequence is discontinuous.');
    const parsed = commandSchemaForVersion(record.rulesVersion).safeParse(record.command);
    if (record.ok && !parsed.success) throw new Error('Archive contains an invalid accepted command.');
    const advances = record.ok && parsed.success && parsed.data.type === 'endTurn';
    if (record.afterTurn !== expectedTurn + (advances ? 1 : 0)) throw new Error('Archive turn transition mismatch.');
    if ((!record.ok && (record.events.length || record.battles.length || record.checkpoint || !record.error)) || (record.ok && record.error)) throw new Error('Archive command result is inconsistent.');
    if (advances && !record.checkpoint) throw new Error('Archive is missing a turn checkpoint.');
    if (Boolean(record.checkpoint) !== Boolean(record.checkpointVersion)) throw new Error('Archive checkpoint format is missing or spurious.');
    if (record.checkpointVersion && record.checkpointVersion !== record.rulesVersion) throw new Error('Archive checkpoint differs from its command rules version.');
    if (record.rulesVersion < latestRulesVersion) throw new Error('Archive cannot downgrade its command rules or checkpoint format.');
    latestRulesVersion = record.rulesVersion;
    if (record.events.some(event => event.turn < record.turn || event.turn > record.afterTurn || !initial.factions.some(f => f.id === event.factionId))) throw new Error('Archive event provenance is invalid.');
    if (record.battles.length !== (record.events.some(event => event.type === 'battle_finished') ? 1 : 0)) throw new Error('Archive is missing or inventing a completed battle report.');
    if (record.battles.some(battle => !battle.combat.result)) throw new Error('Archive contains an unfinished battle report.');
    expectedTurn = record.afterTurn;
  }
  if (expectedTurn !== current.turn) throw new Error('Archive does not reach the saved turn.');
  const latestCheckpoint = archive.records.length ? archive.records.at(-1)?.checkpoint : archive.initialHash;
  const latestVersion = archive.records.length ? archive.records.at(-1)?.checkpointVersion : archive.initialSaveVersion;
  if (latestCheckpoint && latestVersion && latestCheckpoint !== stateHashForVersion(current, latestVersion)) throw new Error('Archive latest checkpoint does not match the saved campaign.');
  if (Boolean(archive.finalHash) !== Boolean(archive.finalHashVersion) || Boolean(current.victory) !== Boolean(archive.finalHash) || (archive.finalHash && archive.finalHashVersion && archive.finalHash !== stateHashForVersion(current, archive.finalHashVersion))) throw new Error('Archive victory seal mismatch.');
  return archive;
}

/** Verify every accepted/rejected order, event and turn checkpoint using the real rules. */
export function replayArchive(archive: CampaignArchive): GameState {
  const game = deserializeGame(archive.initialSave);
  if (stateHashForVersion(game, archive.initialSaveVersion) !== archive.initialHash) throw new Error('Archive initial hash mismatch.');
  for (const record of archive.records) {
    if (game.turn !== record.turn) throw new Error(`Replay turn mismatch at order ${record.sequence}.`);
    const result = applyCommandForVersion(game, record.command, record.rulesVersion);
    if (result.ok !== record.ok || (result.error ?? null) !== record.error || !sameJson(result.events, record.events) || game.turn !== record.afterTurn) throw new Error(`Replay result mismatch at order ${record.sequence}.`);
    const finishedBattle = result.events.some(event => event.type === 'battle_finished') ? game.battleReports.at(-1) : undefined;
    const battles = finishedBattle ? [battleReportForVersion(finishedBattle, record.rulesVersion)] : [];
    if (!sameJson(battles, record.battles)) throw new Error(`Replay battle mismatch at order ${record.sequence}.`);
    if (record.checkpoint && record.checkpointVersion && stateHashForVersion(game, record.checkpointVersion) !== record.checkpoint) throw new Error(`Replay checkpoint mismatch at order ${record.sequence}.`);
  }
  if (archive.finalHash && archive.finalHashVersion && stateHashForVersion(game, archive.finalHashVersion) !== archive.finalHash) throw new Error('Replay victory seal mismatch.');
  parseArchive(archive, game);
  return game;
}

const routine = new Set(['army_moved', 'production_queued', 'turn_started', 'campaign_started', 'battle_round', 'siege_progress', 'victory_project_progress', 'land_work_progress']);
const publicNews = new Set(['victory_project_started', 'victory_project_paused', 'victory_project_resumed', 'victory_project_cancelled', 'campaign_victory', 'epoch_begun', 'crisis_begun', 'crisis_ended']);
function uniqueEvents(events: DomainEvent[]): DomainEvent[] {
  const seen = new Set<string>();
  return events.filter(event => {
    // Participant notifications duplicate the same public happening, not separate battles.
    const key = JSON.stringify([event.turn, event.type, event.message, event.cell]);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}

function clientDecisionText(record: ArchiveRecord, event: DomainEvent, names: Map<string, string>): string | undefined {
  const refusal = event.type === 'client_refused';
  const withdrawal = event.type === 'client_broken' || event.type === 'client_ended';
  if (!refusal && !withdrawal) return;
  const fallback = refusal ? event.message : undefined;
  const command = record.command;
  if (!record.ok || !command || typeof command !== 'object' || !('type' in command)
    || !('factionId' in command) || typeof command.factionId !== 'string') return fallback;
  if (refusal ? command.type !== 'respondClient' || !('accept' in command) || command.accept !== false
    : command.type !== 'renounceClient') return fallback;
  // Copies go to the two parties. The response order identifies the client,
  // even when the archive starts after the original offer or oath.
  const parties = new Set(record.events.filter(copy => copy.type === event.type && copy.turn === event.turn && copy.message === event.message).map(copy => copy.factionId));
  if (!parties.delete(command.factionId) || parties.size !== 1) return fallback;
  const [patronId] = parties;
  const client = names.get(command.factionId), patron = patronId && names.get(patronId);
  if (!client || !patron) return fallback;
  return refusal ? describePatronageRefusal(client, patron) : `${client} withdrew its oath to ${patron}. ${event.message}`;
}

/** No generated motives, speeches or invented casualties: narrative is a rendering of evidence. */
export function generateChronicles(game: GameState, archive: CampaignArchive): ChronicleDocuments {
  if (!game.victory || !archive.finalHash) throw new Error('The campaign chronicles are sealed until victory.');
  if (!archive.finalHashVersion || stateHashForVersion(game, archive.finalHashVersion) !== archive.finalHash) throw new Error('The campaign no longer matches its chronicle seal.');
  const initial = deserializeGame(archive.initialSave);
  const names = new Map(initial.factions.map(faction => [faction.id, faction.name]));
  const coverage = archive.coverage === 'complete'
    ? `Complete record: generated start on turn ${archive.initialTurn} through victory on turn ${game.turn}.`
    : `Partial record: this campaign was imported on turn ${archive.initialTurn}. A complete earlier record is unavailable; no earlier history has been invented.`;
  const chapters: HistoryChapter[] = [{ title: 'Prologue — The scattered hearths', turnFrom: initial.turn, turnTo: initial.turn, paragraphs: [
    'The Witness Roads had failed, and distant bargains no longer bound the hearthlands. In this campaign, new communities set their claims upon the land.',
    `The record opens with ${initial.factions.map(f => f.name).join(', ')}. Its world bears the seed ${initial.world.seed}.`, coverage,
  ] }];
  const byTurn = new Map<number, { events: DomainEvent[]; records: ArchiveRecord[] }>();
  const clientDecisions = new Map<DomainEvent, string>();
  for (const record of archive.records) {
    const entry = byTurn.get(record.turn) ?? { events: [], records: [] };
    entry.records.push(record); byTurn.set(record.turn, entry);
    for (const event of uniqueEvents(record.events)) {
      const target = byTurn.get(event.turn) ?? { events: [], records: [] };
      target.events.push(event); byTurn.set(event.turn, target);
      const decision = clientDecisionText(record, event, names);
      if (decision) clientDecisions.set(event, decision);
    }
  }
  for (const [number, entry] of [...byTurn].sort(([a], [b]) => a - b)) {
    const events = entry.events;
    const paragraphs: string[] = [];
    for (const event of events) {
      if (routine.has(event.type)) continue;
      // A public notice's factionId identifies a recipient, not its actor.
      paragraphs.push(clientDecisions.get(event) ?? (publicNews.has(event.type) ? describeVictoryEvent(event) : `${names.get(event.factionId) ?? event.factionId}: ${event.message}`));
    }
    const movements = events.filter(event => event.type === 'army_moved').length;
    const queues = events.filter(event => event.type === 'production_queued').length;
    const landProgress = events.filter(event => event.type === 'land_work_progress').length;
    const rejected = entry.records.filter(record => !record.ok).length;
    if (movements || queues) paragraphs.push(`The lesser entries record ${movements} march${movements === 1 ? '' : 'es'} and ${queues} new production order${queues === 1 ? '' : 's'}. Their exact destinations and commissions survive in the technical ledger.`);
    if (landProgress) paragraphs.push(`Across the hinterlands, ${landProgress} land-work order${landProgress === 1 ? '' : 's'} advanced. Their paid commitments and remaining work are preserved in the technical ledger.`);
    if (rejected) paragraphs.push(`${rejected} order${rejected === 1 ? ' was' : 's were'} refused by the campaign rules and changed no realm. The technical ledger preserves the reasons.`);
    if (!paragraphs.length) paragraphs.push('No new public achievement or calamity was recorded in this turn; the ledgers of the realms continued.');
    const begun = events.find(e => e.type === 'epoch_begun');
    const title = events.some(e => e.type === 'campaign_victory') ? `Turn ${number} — The closing of the book`
      : begun ? `Turn ${number} — ${begun.message.split(' begins:')[0]}`
      : events.some(e => e.type === 'settlement_captured') ? `Turn ${number} — Hearths under new banners`
        : events.some(e => e.type === 'battle_finished') ? `Turn ${number} — The reckoning of arms`
          : events.some(e => e.type === 'war_declared') ? `Turn ${number} — The broken peace`
            : events.some(e => e.type === 'settlement_founded') ? `Turn ${number} — New hearths`
              : `Turn ${number} — The annals of the realms`;
    chapters.push({ title, turnFrom: number, turnTo: number, paragraphs });
  }
  chapters.push({ title: 'Epilogue — The seal of the witnesses', turnFrom: game.turn, turnTo: game.turn, paragraphs: [
    game.victory.path === 'unification'
      ? `On turn ${game.turn}, ${names.get(game.victory.factionId) ?? game.victory.factionId} achieved Unification, holding a majority of the world's hearths through the public window. The rival realms' contest ended, and this book was sealed.`
      : game.victory.path === 'attunement'
      ? `On turn ${game.turn}, ${names.get(game.victory.factionId) ?? game.victory.factionId} achieved ${ATTUNEMENT_VICTORY.name}, sealing the working that bound the Ashfall's seams to its realm through the public window. The rival realms' contest ended, and this book was sealed.`
      : `On turn ${game.turn}, ${names.get(game.victory.factionId) ?? game.victory.factionId} achieved Prosperity through the completion of the ${PROSPERITY_PROJECT.name}. The rival realms' contest ended, and this book was sealed.`,
    `The witnesses preserved ${archive.records.length} submitted orders. The final canonical seal is ${archive.finalHash}. This tome follows the recorded events; it does not claim knowledge of unrecorded motives.`,
  ] });
  const history = { title: 'The Book of Rekindled Hearths', subtitle: `A chronicle of world ${initial.world.seed}`, coverage, chapters };
  const technicalRecord = { format: 'theandril-technical-log', version: 2, gameVersion: '0.1.0', saveVersion: SAVE_VERSION, contentHash: CONTENT_HASH,
    coverage, mode: archive.mode, seed: initial.world.seed, size: mapSize(initial), pace: initial.pace, factions: initial.factions.map(({ id, name }) => ({ id, name })),
    initialSnapshot: JSON.parse(archive.initialSave) as unknown, initialHash: archive.initialHash, initialSaveVersion: archive.initialSaveVersion, generatorVersion: initial.world.generatorVersion, rosterVersion: initial.rosterVersion, records: archive.records,
    victory: game.victory, finalHash: archive.finalHash, finalHashVersion: archive.finalHashVersion,
    replay: 'Deserialize initialSnapshot with the recorded rules/content version. Apply records.command in sequence, including rejected orders; compare results, events and end-turn checkpoints. Checksums detect accidental corruption, not malicious forgery.',
  };
  // The sorting replacer can format directly: avoid parsing/cloning a complete
  // compact history only to encode the same records a second time for display.
  const technical = stablePrettyJson(technicalRecord);
  const technicalPages = [...byTurn].sort(([a], [b]) => a - b).map(([number, entry]) => ({ turn: number, text: [
    `World ${initial.world.seed} · ${initial.pace} pace · ${archive.mode} mode`,
    `Orders issued on turn ${number}. End-turn orders also record the transition into the following turn.`,
    `Initial seal ${archive.initialHash} · Final seal ${archive.finalHash}`,
    ...entry.records.map(record => `Order ${record.sequence} · turn ${record.turn} → ${record.afterTurn} · ${record.ok ? 'ACCEPTED' : 'REFUSED'}\n${stablePrettyJson(record)}`),
    ...(entry.records.length ? [] : ['No orders were issued on this turn. Its events were produced by the preceding end-turn order.', ...entry.events.map(event => event.message)]),
  ].join('\n\n') }));
  if (!technicalPages.length) technicalPages.push({ turn: archive.initialTurn, text: `${coverage}\n\nNo orders have been recorded since this completed campaign was imported. The full JSON contains the imported initial snapshot and final result.` });
  const historyText = [history.title, history.subtitle, coverage, ...chapters.flatMap(chapter => [chapter.title, ...chapter.paragraphs])].join('\n\n');
  return { history, technicalPages, technical, historyText };
}
