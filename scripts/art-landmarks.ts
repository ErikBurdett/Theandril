/** Reproduce the registered native frames and briefs from the two inspected originals. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cacheKey, cropImage, decodePng, encodePng, LANDMARK_ART_IDS, normalizePalette, paletteSchema, parseAssetManifest, sha256, type ImageRect } from '../packages/art-pipeline/src/index';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = 'assets/art/source/landmarks';
type Source = { prompt: string; generatedAt: string; sha256: string; crop: ImageRect; provider: string; model: string };
const palette = paletteSchema.parse(JSON.parse(await readFile(resolve(root, 'assets/palettes/theandril-master.json'), 'utf8')));
const toolHash = sha256(await readFile(fileURLToPath(import.meta.url)));

async function retain(path: string, bytes: Uint8Array) {
  const full = resolve(root, path);
  await mkdir(dirname(full), { recursive: true });
  try {
    await writeFile(full, bytes, { flag: 'wx' });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    if (!(await readFile(full)).equals(bytes)) throw new Error('Sealed source mismatch at ' + path);
  }
}
for (const id of LANDMARK_ART_IDS) {
  const version = id === 'landmark.drowned_causeway' ? 2 : 1;
  const recordPath = sourceDir + (version === 1 ? '/generation.json' : '/revisions.json');
  const recordBytes = await readFile(resolve(root, recordPath));
  const record: Source = JSON.parse(recordBytes.toString())[id];
  const source = sourceDir + '/' + id + '-v' + version + '.png';
  const original = await readFile(resolve(root, source));
  if (sha256(original) !== record.sha256) throw new Error('Changed landmark original: ' + id);
  const crop = cropImage(decodePng(original), record.crop);
  const ratio = Math.min(56 / crop.width, 44 / crop.height);
  const width = Math.round(crop.width * ratio), height = Math.round(crop.height * ratio);
  const left = Math.floor((64 - width) / 2), top = 48 - height;
  const frame = { width: 64, height: 64, data: new Uint8Array(64 * 64 * 4) };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sourceX = Math.floor((x + 0.5) * crop.width / width);
    const sourceY = Math.floor((y + 0.5) * crop.height / height);
    const at = (sourceY * crop.width + sourceX) * 4;
    frame.data.set(crop.data.subarray(at, at + 4), ((top + y) * 64 + left + x) * 4);
  }
  const png = encodePng(normalizePalette(frame, palette).image);
  const native = 'assets/art/source/native/' + id + '/v' + version + '/idle-se-0.png';
  const brief = parseAssetManifest({
    schemaVersion: 1, id, type: 'map-object', status: 'BRIEF_READY', version,
    nativeResolution: { width: 64, height: 64 }, paletteId: palette.id, contentIds: [id], prompt: record.prompt,
    frames: [{ id: id + '/idle/se/0', direction: 'se', state: 'idle', index: 0, durationMs: 250, pivot: [32, 48], sourcePath: native }],
    animation: { states: { idle: { frames: 1, fps: 4, loop: false } } },
    provenance: { provider: record.provider, model: record.model, promptHash: sha256(record.prompt), sourceRefs: [source, recordPath],
      licenseNotes: ['Original commissioned for Theandril using the built-in image generator with a text-only brief. Service terms apply.'] },
    createdAt: record.generatedAt, referenceHashes: [record.sha256, sha256(recordBytes)],
    processing: [{ tool: 'theandril-landmark-extraction', version: '1', profile: 'registered-map-prop-64', settingsHash: cacheKey({ crop: record.crop, width, height, left, top, palette, toolHash }), inputHash: record.sha256, outputHash: sha256(png) }],
    constraints: { transparentPadding: 2, maxColors: 64, binaryAlpha: true, logicalPixelSize: 1, maxPivotDrift: 0, maxBoundingBoxDrift: 0, requireMotion: false, terrain: 'none' },
    validation: null, review: null,
  });
  await retain(native, png);
  await retain('assets/art/briefs/' + id + '.json', Buffer.from(JSON.stringify(brief, null, 2) + '\n'));
  console.log(id, width + '×' + height, sha256(png));
}
