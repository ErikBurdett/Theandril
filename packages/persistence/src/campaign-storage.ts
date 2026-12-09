import Dexie, { type Table, type Transaction } from 'dexie';
import { z } from 'zod';
import { checksum } from '@theandril/content';
import { deserializeGame, serializeGame, type GameState } from '@theandril/sim';
import { resumeJournal, type CampaignArchive, type CampaignJournal } from '@theandril/chronicle';
import { assertSaveSize, MAX_SAVE_BYTES, MAX_RECORD_BYTES, MAX_HISTORY_BYTES, MAX_CAMPAIGN_BYTES, MAX_HISTORY_BLOBS, MAX_STORED_HISTORY_BYTES } from './size';

export type SaveKind = 'manual' | 'auto';
export const MAX_CHUNK_BYTES = 256 * 1024;
export const MAX_CHUNK_RECORDS = 256;
export const HISTORY_REPLICAS = 3;
export const MAX_GARBAGE_BLOBS_PER_COMMIT = 64;
export const CAMPAIGN_STORES = {
  saves: '++id,kind', campaignGenerations: '++id,kind', campaignManifests: '&generationId',
  campaignBlobs: '&digest', campaignPayloads: '[digest+replica],digest', campaignGarbage: '&digest',
} as const;
const digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.number().int().min(0).max(1_000_000);
const bytes = z.number().int().min(0).max(MAX_SAVE_BYTES);
const version = z.union([z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.literal(13), z.literal(14), z.literal(15), z.literal(16), z.literal(17), z.literal(18), z.literal(19), z.literal(20), z.literal(21), z.literal(22), z.literal(23), z.literal(24), z.literal(25), z.literal(26), z.literal(27), z.literal(28), z.literal(29), z.literal(30), z.literal(31), z.literal(32), z.literal(33), z.literal(34), z.literal(35), z.literal(36), z.literal(37), z.literal(38), z.literal(39), z.literal(40), z.literal(41), z.literal(42), z.literal(43), z.literal(44), z.literal(45), z.literal(46), z.literal(47), z.literal(48), z.literal(49), z.literal(50), z.literal(51), z.literal(52), z.literal(53), z.literal(54), z.literal(55), z.literal(56), z.literal(57), z.literal(58), z.literal(59), z.literal(60), z.literal(61), z.literal(62), z.literal(63), z.literal(64), z.literal(65), z.literal(66), z.literal(67), z.literal(68), z.literal(69), z.literal(70), z.literal(71), z.literal(72), z.literal(73), z.literal(74), z.literal(75), z.literal(76), z.literal(77), z.literal(78), z.literal(79), z.literal(80), z.literal(81), z.literal(82), z.literal(83)]);
const headerSchema = z.object({
  version: z.literal(2), mode: z.enum(['player', 'watch']), coverage: z.enum(['complete', 'from-save']),
  initialHash: z.string().regex(/^[a-f0-9]{8}$/), initialSaveVersion: version, initialTurn: count.min(1),
  finalHash: z.string().regex(/^[a-f0-9]{8}$/).nullable(), finalHashVersion: version.nullable(),
}).strict();
const legacyManifestSchema = z.object({
  version: z.literal(1), snapshot: z.string().max(MAX_SAVE_BYTES), header: headerSchema,
  originDigest: digestSchema, headDigest: digestSchema.nullable(), recordCount: count,
  recordBytes: bytes, originEscapedBytes: bytes, logicalBytes: bytes,
}).strict();
const manifestSchema = z.discriminatedUnion('version', [legacyManifestSchema, legacyManifestSchema.extend({
  version: z.literal(2), recordBytes: z.number().int().min(0).max(MAX_HISTORY_BYTES), logicalBytes: z.number().int().min(0).max(MAX_CAMPAIGN_BYTES),
  historyBlobCount: count.max(MAX_HISTORY_BLOBS), historyStoredBytes: z.number().int().min(0).max(MAX_STORED_HISTORY_BYTES),
}).strict()]);
const originSchema = z.object({ version: z.literal(1), type: z.literal('origin'), initialSave: z.string().max(MAX_SAVE_BYTES) }).strict();
const chunkSchema = z.object({
  version: z.literal(1), type: z.literal('chunk'), originDigest: digestSchema, previousDigest: digestSchema.nullable(),
  from: count, to: count, records: z.array(z.unknown()).min(1).max(MAX_CHUNK_RECORDS),
}).strict();
const fragmentSchema = z.object({
  version: z.literal(1), type: z.literal('fragment'), originDigest: digestSchema, previousDigest: digestSchema.nullable(),
  from: count, to: count, sequence: count.min(1), part: count, parts: count.min(1), json: z.string().min(1).max(MAX_CHUNK_BYTES),
}).strict();
const historySchema = z.discriminatedUnion('type', [chunkSchema, fragmentSchema]);
const generationSchema = z.object({
  id: z.number().int().positive(), kind: z.enum(['manual', 'auto']), type: z.enum(['legacy', 'chunks']),
  turn: count.min(1), legacyId: z.number().int().positive().nullable(), manifestDigest: digestSchema.nullable(), originDigest: digestSchema.nullable(), headDigest: digestSchema.nullable(),
  metadataChecksum: z.string().regex(/^[a-f0-9]{8}$/),
}).strict();
const blobSchema = z.object({
  digest: digestSchema, type: z.enum(['origin', 'chunk', 'fragment']), previousDigest: digestSchema.nullable(),
  refs: z.number().int().min(0).max(1_000_000), byteLength: bytes, from: count, to: count,
  metadataChecksum: z.string().regex(/^[a-f0-9]{8}$/),
}).strict();
type Generation = z.infer<typeof generationSchema>;
type GenerationRow = Omit<Generation, 'id'> & { id?: number };
type BlobRow = z.infer<typeof blobSchema>;
interface PayloadRow { digest: string; replica: number; payload: string }
interface ManifestRow { generationId: number; payload: string }
export interface LegacySaveRow { id?: number; kind: SaveKind; turn: number; text: string }
interface PreparedBlob extends Omit<BlobRow, 'refs' | 'metadataChecksum'> { payload: string }
interface Cursor { generationId: number; from: number; headDigest: string | null; originDigest: string; recordBytes: number; originEscapedBytes: number; historyBlobCount: number; historyStoredBytes: number; legacyOversizedRecord?: boolean }
export interface CampaignSaveStats { suffixRecords: number; encodedHistoryBytes: number; newBlobs: number; historyPayloadWrites: number; logicalBytes: number; snapshotBytes: number; recordBytes: number; historyBlobCount: number; historyStoredBytes: number }
interface LegacyAdapters {
  validate(text: string): GameState;
  parse(text: string): { game: GameState; archive: CampaignArchive };
  serialize(game: GameState, archive: CampaignArchive): string;
}
const encoder = new TextEncoder();
const byteLength = (text: string): number => encoder.encode(text).byteLength;
function fail(message: string): never { throw new Error('Campaign storage: ' + message); }
function sealGeneration(row: Omit<GenerationRow, 'metadataChecksum'>): GenerationRow {
  const { id: _id, ...body } = row;
  return { ...row, metadataChecksum: checksum(JSON.stringify(body)) };
}
function checkedGeneration(raw: unknown): Generation {
  const row = generationSchema.parse(raw);
  const expected = sealGeneration({ kind: row.kind, type: row.type, turn: row.turn, legacyId: row.legacyId, manifestDigest: row.manifestDigest, originDigest: row.originDigest, headDigest: row.headDigest });
  if (expected.metadataChecksum !== row.metadataChecksum) fail('Generation reference metadata is corrupt.');
  return row;
}
function sealBlob(row: Omit<BlobRow, 'metadataChecksum'>): BlobRow {
  return { ...row, metadataChecksum: checksum(JSON.stringify({ digest: row.digest, type: row.type, previousDigest: row.previousDigest, refs: row.refs, byteLength: row.byteLength, from: row.from, to: row.to })) };
}
function checkedBlob(raw: unknown): BlobRow {
  const row = blobSchema.parse(raw);
  if (sealBlob(row).metadataChecksum !== row.metadataChecksum) fail('Blob reference metadata is corrupt.');
  return row;
}
export async function historyDigest(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Counts exactly the existing envelope's UTF-8 encoding, without revisiting archived records. */
export function logicalCampaignBytes(snapshot: string, header: Omit<CampaignArchive, 'records' | 'initialSave'>, originEscapedBytes: number, recordBytes: number, recordCount: number): number {
  const empty = JSON.stringify({ format: 'theandril-campaign', version: 1, checksum: '00000000', snapshot, archive: { ...header, initialSave: '', records: [] } });
  return byteLength(empty) + originEscapedBytes - 2 + recordBytes + Math.max(0, recordCount - 1);
}

async function prepared(payload: string, type: BlobRow['type'], previousDigest: string | null, from: number, to: number): Promise<PreparedBlob> {
  const byteCount = byteLength(payload);
  if (byteCount > (type === 'origin' ? MAX_SAVE_BYTES : MAX_CHUNK_BYTES)) fail('A history blob exceeds its supported byte limit.');
  return { digest: await historyDigest(payload), type, previousDigest, from, to, byteLength: byteCount, payload };
}

async function encodeSuffix(originDigest: string, head: string | null, from: number, records: CampaignArchive['records']): Promise<{ blobs: PreparedBlob[]; head: string | null; recordBytes: number }> {
  const blobs: PreparedBlob[] = []; let cursor = from; let recordBytes = 0;
  let pending: string[] = []; let pendingBytes = 0;
  const chunkText = (json: string[]) => `{"version":1,"type":"chunk","originDigest":${JSON.stringify(originDigest)},"previousDigest":${JSON.stringify(head)},"from":${cursor},"to":${cursor + json.length},"records":[${json.join(',')}]}`;
  const flush = async () => {
    if (!pending.length) return;
    const item = await prepared(chunkText(pending), 'chunk', head, cursor, cursor + pending.length);
    blobs.push(item); head = item.digest; cursor += pending.length; pending = []; pendingBytes = 0;
  };
  for (const record of records) {
    const json = JSON.stringify(record); const size = byteLength(json); recordBytes += size;
    if (size > MAX_RECORD_BYTES) fail('A history record exceeds the 4 MiB limit. Previous saves are unchanged.');
    if (recordBytes > MAX_HISTORY_BYTES) fail('History exceeds the 128 MiB limit. Previous saves are unchanged.');
    // The small constant reserves all bounded sequence/digest/header overhead, without re-encoding a growing pending array.
    if (pending.length && (pending.length >= MAX_CHUNK_RECORDS || pendingBytes + size + pending.length + 512 > MAX_CHUNK_BYTES)) await flush();
    if (size + 512 <= MAX_CHUNK_BYTES) { pending.push(json); pendingBytes += size; continue; }
    await flush();
    // A legitimate single turn may emit more than one chunk of events. UTF-16 slices are rejoined exactly before JSON parsing.
    const pieces: string[] = [];
    for (let offset = 0; offset < json.length;) {
      let length = Math.min(32_000, json.length - offset);
      while (byteLength(JSON.stringify(json.slice(offset, offset + length))) + 512 > MAX_CHUNK_BYTES) length = Math.floor(length / 2);
      pieces.push(json.slice(offset, offset + length)); offset += length;
    }
    for (const [part, piece] of pieces.entries()) {
      const to = part === pieces.length - 1 ? cursor + 1 : cursor;
      const payload = JSON.stringify({ version: 1, type: 'fragment', originDigest, previousDigest: head, from: cursor, to, sequence: cursor + 1, part, parts: pieces.length, json: piece });
      const item = await prepared(payload, 'fragment', head, cursor, to); blobs.push(item); head = item.digest;
    }
    cursor++;
  }
  await flush(); return { blobs, head, recordBytes };
}

/** DB1 rows remain intact; only small chronological metadata is added during the one-time upgrade. */
export async function migrateLegacyGenerations(transaction: Transaction): Promise<void> {
  const saves = transaction.table<LegacySaveRow, number>('saves');
  const generations = transaction.table<GenerationRow, number>('campaignGenerations');
  for (const key of await saves.orderBy('id').primaryKeys()) {
    const row = await saves.get(key);
    if (row?.id !== undefined) await generations.add(sealGeneration({ kind: row.kind, type: 'legacy', turn: row.turn, legacyId: row.id, manifestDigest: null, originDigest: null, headDigest: null }));
  }
}

/** Storage ownership is private and append-only; canonical state and replay formats are unchanged. */
export class CampaignStorage {
  private readonly generations: Table<GenerationRow, number>;
  private readonly manifests: Table<ManifestRow, number>;
  private readonly blobs: Table<BlobRow, string>;
  private readonly payloads: Table<PayloadRow, [string, number]>;
  private readonly garbage: Table<{ digest: string }, string>;
  private readonly saves: Table<LegacySaveRow, number>;
  private readonly cursors = new WeakMap<CampaignJournal, Map<SaveKind, Cursor>>();
  private queue: Promise<unknown> = Promise.resolve();
  private stats: CampaignSaveStats | null = null;
  constructor(private readonly db: Dexie, private readonly legacy: LegacyAdapters) {
    this.generations = db.table('campaignGenerations'); this.manifests = db.table('campaignManifests'); this.blobs = db.table('campaignBlobs'); this.payloads = db.table('campaignPayloads'); this.saves = db.table('saves'); this.garbage = db.table('campaignGarbage');
  }
  get lastSaveStats(): Readonly<CampaignSaveStats> | null { return this.stats ? { ...this.stats } : null; }
  private serial<T>(run: () => Promise<T>): Promise<T> { const operation = this.queue.catch(() => undefined).then(run); this.queue = operation; return operation; }
  private get tables() { return [this.generations, this.manifests, this.blobs, this.payloads, this.saves, this.garbage]; }

  async saveCampaign(game: GameState, journal: CampaignJournal, kind: SaveKind): Promise<void> {
    z.enum(['manual', 'auto']).parse(kind);
    return this.serial(async () => {
      let cursor = this.cursors.get(journal)?.get(kind);
      // Rotation by another journal/window can invalidate a once-durable prefix. Fall back to a cold suffix before preparing state.
      if (cursor) {
        const row = await this.generations.get(cursor.generationId);
        if (!row || row.originDigest !== cursor.originDigest || row.headDigest !== cursor.headDigest) cursor = undefined;
        else checkedGeneration(row);
      }
      if (cursor?.legacyOversizedRecord) fail('A legacy history record exceeds the 4 MiB limit for new chunked saves. Export a v1 backup; previous saves are unchanged.');
      const packet = journal.prepareCommit(game, cursor?.from ?? 0);
      const snapshot = serializeGame(game); const turn = game.turn; assertSaveSize(snapshot); deserializeGame(snapshot);
      const { initialSave, ...header } = packet.header;
      const originEscapedBytes = cursor?.originEscapedBytes ?? byteLength(JSON.stringify(initialSave));
      const origin = cursor ? undefined : await prepared(JSON.stringify({ version: 1, type: 'origin', initialSave }), 'origin', null, 0, 0);
      const originDigest = cursor?.originDigest ?? origin!.digest;
      const suffix = await encodeSuffix(originDigest, cursor?.headDigest ?? null, packet.from, packet.records);
      const recordBytes = (cursor?.recordBytes ?? 0) + suffix.recordBytes;
      const logicalBytes = logicalCampaignBytes(snapshot, header, originEscapedBytes, recordBytes, packet.to);
      if (recordBytes > MAX_HISTORY_BYTES) fail('History exceeds the 128 MiB limit. Previous saves are unchanged.');
      if (logicalBytes > MAX_CAMPAIGN_BYTES) fail('Campaign exceeds the 192 MiB limit. Previous saves are unchanged.');
      const historyBlobCount = (cursor?.historyBlobCount ?? 0) + suffix.blobs.length;
      const historyStoredBytes = (cursor?.historyStoredBytes ?? 0) + suffix.blobs.reduce((sum, blob) => sum + blob.byteLength, 0);
      const manifest = manifestSchema.parse({ version: 2, snapshot, header, originDigest, headDigest: suffix.head, recordCount: packet.to, recordBytes, originEscapedBytes, logicalBytes, historyBlobCount, historyStoredBytes });
      const payload = JSON.stringify(manifest); assertSaveSize(payload); const manifestDigest = await historyDigest(payload);
      const additions = [...(origin ? [origin] : []), ...suffix.blobs];
      const installed: PreparedBlob[] = [];
      let newBlobs = 0; let generationId = 0;
      // Do not advance or invalidate the previous cursor unless this transaction commits.
      await this.db.transaction('rw', this.tables, async () => {
          if (cursor) {
            const row = await this.generations.get(cursor.generationId);
            if (!row || row.originDigest !== cursor.originDigest || row.headDigest !== cursor.headDigest) fail('The committed prefix was rotated concurrently. Retry this save.');
            checkedGeneration(row);
            await this.verifyPrefix(cursor);
          }
          for (const addition of additions) if (await this.install(addition)) { newBlobs++; installed.push(addition); }
          await this.retain(originDigest); if (suffix.head) await this.retain(suffix.head);
          generationId = await this.generations.add(sealGeneration({ kind, type: 'chunks', turn, legacyId: null, manifestDigest, originDigest, headDigest: suffix.head }));
          await this.manifests.add({ generationId, payload });
          for (const addition of installed) await this.release(addition.digest);
          await this.rotate(kind);
          await this.collectGarbage();
      });
      const contexts = this.cursors.get(journal) ?? new Map<SaveKind, Cursor>();
      contexts.set(kind, { generationId, from: packet.to, headDigest: suffix.head, originDigest, recordBytes, originEscapedBytes, historyBlobCount, historyStoredBytes }); this.cursors.set(journal, contexts);
      this.stats = { suffixRecords: packet.records.length, encodedHistoryBytes: additions.reduce((sum, item) => sum + item.byteLength, 0), newBlobs, historyPayloadWrites: newBlobs * HISTORY_REPLICAS, logicalBytes, snapshotBytes: byteLength(snapshot), recordBytes, historyBlobCount, historyStoredBytes };
    });
  }

  /** The private cursor anchors already validated immutable bytes, not their continued availability.
   * Check every dependency under the publication lock; a surviving head alone cannot justify rotation.
   * Stream one blob at a time without materializing/revalidating the journal's historical records. */
  private async verifyPrefix(cursor: Cursor): Promise<void> {
    originSchema.parse(JSON.parse(await this.verifiedPayload(cursor.originDigest)));
    let head = cursor.headDigest, to = cursor.from, encodedBytes = 0;
    const visited = new Set<string>();
    while (head) {
      if (visited.has(head) || visited.size >= cursor.historyBlobCount) fail('Durable prefix exceeds its blob bound.');
      visited.add(head);
      const payload = await this.verifiedPayload(head), size = byteLength(payload);
      encodedBytes += size;
      if (size > MAX_CHUNK_BYTES || encodedBytes > cursor.historyStoredBytes) fail('Durable prefix exceeds its byte bound.');
      const item = historySchema.parse(JSON.parse(payload));
      if (item.originDigest !== cursor.originDigest || item.to !== to) fail('Durable prefix differs from the journal cursor.');
      head = item.previousDigest; to = item.from;
    }
    if (to !== 0 || visited.size !== cursor.historyBlobCount || encodedBytes !== cursor.historyStoredBytes) fail('Durable prefix is incomplete.');
  }

  private async install(item: PreparedBlob): Promise<boolean> {
    const existing = await this.blobs.get(item.digest);
    if (existing) {
      const checked = checkedBlob(existing);
      if (checked.type !== item.type || checked.previousDigest !== item.previousDigest || checked.byteLength !== item.byteLength || checked.from !== item.from || checked.to !== item.to) fail('Content-addressed blob metadata collision.');
      const copies = await this.payloads.bulkGet([0, 1, 2].map(replica => [item.digest, replica]));
      if (!copies.some(copy => copy?.payload === item.payload)) fail('Existing blob does not match its content address.');
      return false;
    }
    // New blob references start with an installation lease, released after its first real owner is present.
    await this.blobs.add(sealBlob({ digest: item.digest, type: item.type, previousDigest: item.previousDigest, byteLength: item.byteLength, from: item.from, to: item.to, refs: 1 }));
    await this.payloads.bulkAdd([0, 1, 2].map(replica => ({ digest: item.digest, replica, payload: item.payload })));
    if (item.previousDigest) await this.retain(item.previousDigest);
    return true;
  }
  private async retain(digest: string): Promise<void> {
    const row = checkedBlob(await this.blobs.get(digest)); await this.blobs.put(sealBlob({ ...row, refs: row.refs + 1 }));
    if (row.refs === 0) await this.garbage.delete(digest);
  }
  private async release(digest: string): Promise<void> {
    const row = checkedBlob(await this.blobs.get(digest));
    if (row.refs < 1) fail('History reference count underflow.');
    await this.blobs.put(sealBlob({ ...row, refs: row.refs - 1 }));
    if (row.refs === 1) await this.garbage.put({ digest });
  }
  private async collectGarbage(): Promise<void> {
    if (!await this.garbage.count()) return;
    await this.reconcileReferences();
    for (let removed = 0; removed < MAX_GARBAGE_BLOBS_PER_COMMIT; removed++) {
      const job = await this.garbage.orderBy('digest').first(); if (!job) return;
      const row = checkedBlob(await this.blobs.get(job.digest));
      if (row.refs !== 0) fail('Garbage collection encountered a live history reference.');
      await this.payloads.bulkDelete([0, 1, 2].map(replica => [row.digest, replica])); await this.blobs.delete(row.digest); await this.garbage.delete(row.digest);
      if (row.previousDigest) await this.release(row.previousDigest);
    }
  }
  /** Refcounts are scheduling hints, not deletion authority. Before a destructive sweep,
   * derive every incoming edge from digest-verified immutable payloads and manifests.
   * Include orphan successors: their outgoing leases last until their bounded deletion.
   * Keep only small metadata/counts in memory and refuse the transaction if proof is missing. */
  private async reconcileReferences(): Promise<void> {
    const rows = (await this.blobs.toArray()).map(checkedBlob);
    const refs = new Map(rows.map(row => [row.digest, 0]));
    const retain = (digest: string) => {
      const count = refs.get(digest);
      if (count === undefined) fail('History reference points to missing blob metadata.');
      refs.set(digest, count + 1);
    };
    for (const row of rows) {
      const payload = await this.verifiedPayload(row.digest);
      const item = row.type === 'origin' ? originSchema.parse(JSON.parse(payload)) : historySchema.parse(JSON.parse(payload));
      const previous = item.type === 'origin' ? null : item.previousDigest;
      if (item.type !== row.type || previous !== row.previousDigest || byteLength(payload) !== row.byteLength ||
          row.from !== (item.type === 'origin' ? 0 : item.from) || row.to !== (item.type === 'origin' ? 0 : item.to)) fail('Blob reference metadata differs from its payload.');
      if (previous) retain(previous);
    }
    for (const raw of await this.generations.toArray()) {
      const row = checkedGeneration(raw);
      if (row.type === 'legacy') continue;
      const manifest = await this.readManifest(row);
      retain(manifest.originDigest); if (manifest.headDigest) retain(manifest.headDigest);
    }
    for (const row of rows) {
      const actual = refs.get(row.digest)!;
      if (actual !== row.refs) await this.blobs.put(sealBlob({ ...row, refs: actual }));
      if (actual === 0) await this.garbage.put({ digest: row.digest });
      else await this.garbage.delete(row.digest);
    }
  }
  private async rotate(kind: SaveKind): Promise<void> {
    const keys = await this.generations.where('kind').equals(kind).primaryKeys();
    for (const key of keys.sort((a, b) => a - b).slice(0, Math.max(0, keys.length - 3))) {
      const row = checkedGeneration(await this.generations.get(key));
      if (row.type === 'legacy') { if (row.legacyId !== null) await this.saves.delete(row.legacyId); }
      else { if (row.headDigest) await this.release(row.headDigest); if (row.originDigest) await this.release(row.originDigest); await this.manifests.delete(key); }
      await this.generations.delete(key);
    }
  }

  async saveLegacy(text: string, kind: SaveKind, turn: number): Promise<void> {
    z.enum(['manual', 'auto']).parse(kind);
    return this.serial(async () => {
      await this.db.transaction('rw', this.tables, async () => {
        const legacyId = await this.saves.add({ kind, turn, text });
        await this.generations.add(sealGeneration({ kind, type: 'legacy', turn, legacyId, manifestDigest: null, originDigest: null, headDigest: null }));
        await this.rotate(kind);
        await this.collectGarbage();
      });
    });
  }

  private async verifiedPayload(digest: string): Promise<string> {
    if (!digestSchema.safeParse(digest).success) fail('Invalid blob reference.');
    const copies = await this.payloads.bulkGet([0, 1, 2].map(replica => [digest, replica]));
    for (const copy of copies) if (copy && typeof copy.payload === 'string' && copy.payload.length <= MAX_SAVE_BYTES && byteLength(copy.payload) <= MAX_SAVE_BYTES && await Dexie.waitFor(historyDigest(copy.payload)) === digest) return copy.payload;
    return fail('All three payload replicas are missing or corrupt.');
  }

  private async readManifest(row: Generation): Promise<z.infer<typeof manifestSchema>> {
    if (!row.manifestDigest || !row.originDigest || row.legacyId !== null) fail('Incomplete chunked generation metadata.');
    const stored = await this.manifests.get(row.id);
    if (!stored || typeof stored.payload !== 'string' || stored.payload.length > MAX_SAVE_BYTES || byteLength(stored.payload) > MAX_SAVE_BYTES || await Dexie.waitFor(historyDigest(stored.payload)) !== row.manifestDigest) fail('Snapshot manifest is missing or corrupt.');
    const manifest = manifestSchema.parse(JSON.parse(stored.payload));
    if (manifest.originDigest !== row.originDigest || manifest.headDigest !== row.headDigest) fail('Manifest and generation references differ.');
    return manifest;
  }

  private async reconstruct(row: Generation): Promise<{ game: GameState; journal: CampaignJournal }> {
    const manifest = await this.readManifest(row);
    const origin = originSchema.parse(JSON.parse(await this.verifiedPayload(manifest.originDigest)));
    const history: z.infer<typeof historySchema>[] = []; const visited = new Set<string>(); let head = manifest.headDigest;
    let encodedBytes = 0;
    while (head) {
      if (visited.has(head) || visited.size >= (manifest.version === 1 ? 1_000_000 : MAX_HISTORY_BLOBS)) fail('History chain is cyclic or exceeds its bound.'); visited.add(head);
      const payload = await this.verifiedPayload(head); const size = byteLength(payload); encodedBytes += size;
      if (size > MAX_CHUNK_BYTES || encodedBytes > (manifest.version === 1 ? MAX_SAVE_BYTES * 3 : MAX_STORED_HISTORY_BYTES)) fail('History chain exceeds its byte bound.');
      const item = historySchema.parse(JSON.parse(payload));
      if (item.originDigest !== manifest.originDigest) fail('History chunk belongs to a different origin.');
      history.push(item); head = item.previousDigest;
    }
    const records: unknown[] = []; let fragments: string[] = []; let expectedParts = 0; let recordBytes = 0; let fragmentUnits = 0; let legacyOversizedRecord = false;
    for (const item of history.reverse()) {
      if (item.from !== records.length) fail('History sequence is discontinuous.');
      if (item.type === 'chunk') {
        if (fragments.length || item.to !== item.from + item.records.length) fail('History chunk count differs.');
        for (const record of item.records) { recordBytes += byteLength(JSON.stringify(record)); records.push(record); }
      } else {
        if (item.sequence !== records.length + 1 || item.part !== fragments.length || (fragments.length && item.parts !== expectedParts)) fail('Record fragment sequence differs.');
        // Bound assembly before join/JSON.parse. Count actual UTF-8 after rejoining split surrogate pairs.
        fragmentUnits += item.json.length;
        const recordLimit = manifest.version === 1 ? MAX_SAVE_BYTES : MAX_RECORD_BYTES;
        if (fragmentUnits > recordLimit) fail('A fragmented record exceeds its byte limit.');
        expectedParts = item.parts; fragments.push(item.json);
        const complete = fragments.length === expectedParts;
        if (item.to !== records.length + Number(complete)) fail('Record fragment endpoint differs.');
        if (complete) {
          const text = fragments.join(''); const size = byteLength(text);
          if (size > recordLimit) fail('A fragmented record exceeds its byte limit.');
          legacyOversizedRecord ||= size > MAX_RECORD_BYTES;
          recordBytes += size; records.push(JSON.parse(text)); fragments = []; expectedParts = 0; fragmentUnits = 0;
        }
      }
      if (records.length > manifest.recordCount || recordBytes > (manifest.version === 1 ? MAX_SAVE_BYTES : MAX_HISTORY_BYTES)) fail('History exceeds its declared logical bound.');
    }
    if (fragments.length || records.length !== manifest.recordCount || recordBytes !== manifest.recordBytes) fail('History does not reach the saved record count.');
    const escaped = byteLength(JSON.stringify(origin.initialSave));
    const logical = logicalCampaignBytes(manifest.snapshot, manifest.header, escaped, recordBytes, records.length);
    if (escaped !== manifest.originEscapedBytes || logical !== manifest.logicalBytes || logical > (manifest.version === 1 ? MAX_SAVE_BYTES : MAX_CAMPAIGN_BYTES)) fail('Logical envelope byte count differs.');
    if (manifest.version === 2 && (manifest.historyBlobCount !== history.length || manifest.historyStoredBytes !== encodedBytes)) fail('Encoded history count differs.');
    const game = deserializeGame(manifest.snapshot);
    if (game.turn !== row.turn) fail('Snapshot turn differs from its generation.');
    const journal = resumeJournal(game, { ...manifest.header, initialSave: origin.initialSave, records });
    const contexts = new Map<SaveKind, Cursor>(); contexts.set(row.kind, { generationId: row.id, from: records.length, headDigest: manifest.headDigest, originDigest: manifest.originDigest, recordBytes, originEscapedBytes: escaped, historyBlobCount: history.length, historyStoredBytes: encodedBytes, legacyOversizedRecord }); this.cursors.set(journal, contexts);
    return { game, journal };
  }

  async loadCampaign(kind: SaveKind): Promise<{ game: GameState; journal: CampaignJournal }> {
    return this.db.transaction('r', this.tables, async () => {
      const keys = (await this.generations.where('kind').equals(kind).primaryKeys()).sort((a, b) => b - a);
      for (const key of keys) {
        try {
          const row = checkedGeneration(await this.generations.get(key));
          if (row.type === 'chunks') return await this.reconstruct(row);
          const saved = row.legacyId === null ? undefined : await this.saves.get(row.legacyId);
          if (!saved || saved.kind !== kind || saved.turn !== row.turn) fail('Legacy save metadata differs.');
          const { game, archive } = this.legacy.parse(saved.text); return { game, journal: resumeJournal(game, archive) };
        } catch { /* Recovery never deletes or repairs potentially recoverable evidence. */ }
      }
      return fail(keys.length ? 'No valid save remains in this slot. Import a backup.' : `No ${kind} save exists yet.`);
    });
  }
  async loadText(kind: SaveKind): Promise<string> {
    return this.db.transaction('r', this.tables, async () => {
      const keys = (await this.generations.where('kind').equals(kind).primaryKeys()).sort((a, b) => b - a);
      for (const key of keys) {
        try {
          const row = checkedGeneration(await this.generations.get(key));
          if (row.type === 'chunks') { const { game, journal } = await this.reconstruct(row); return this.legacy.serialize(game, journal.materialize()); }
          const saved = row.legacyId === null ? undefined : await this.saves.get(row.legacyId);
          if (!saved || saved.kind !== kind || saved.turn !== row.turn) fail('Legacy save metadata differs.');
          this.legacy.validate(saved.text); return saved.text;
        } catch { /* Try the preceding generation, preserving all rows. */ }
      }
      return fail(keys.length ? 'No valid save remains in this slot. Import a backup.' : `No ${kind} save exists yet.`);
    });
  }
}
