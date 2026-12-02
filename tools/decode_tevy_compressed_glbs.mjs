/**
 * Offline decoder for the 19 unique tevy.dev GLBs downloaded on 29 November 2026.
 *
 * The sources ship EXT_meshopt_compression and KHR_texture_basisu. The game has no runtime decoders, and Blender 5.1
 * cannot import Meshopt directly, so this script writes plain GLBs into tools/.cache/nov29_decor: Meshopt buffer views
 * are expanded with the already installed meshoptimizer package, and KTX2 images are transcoded to PNG with the Basis
 * Universal module already bundled inside three.js. Nothing is downloaded or installed. Byte-identical duplicates are
 * skipped. Output only lands in tools/.cache; the baked public/models/29-nov-decor.glb is built by Blender afterwards.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const DOWNLOADS = process.env.HOLIFE_DOWNLOADS ?? 'C:\\Users\\Eugene\\Downloads';
const CACHE = join(ROOT, 'tools', '.cache', 'nov29_decor');
const RGBA32 = 13; // Basis Universal transcoder format; Blender can read the resulting PNG directly.

const SOURCES = [
  ['apartmentBlock', 'apartment-block-v2-lod0.glb'],
  ['billboardTower', 'billboard-tower-v2-lod0.glb'],
  ['movingBoxes', 'cardboard-moving-boxes-v1-lod0.glb'],
  ['cornerSofa', 'corner-sofa-v1-lod0.glb'],
  ['drainChannel', 'covered-drain-channel-2-m-v1-lod0.glb'],
  ['cubiclePod', 'cubicle-pod-v2-lod0.glb'],
  ['doubleBed', 'double-bed-v1-lod0.glb'],
  ['footballGoal', 'football-goal-v1-lod0.glb'],
  ['footballPitch', 'football-pitch-v1-lod0.glb'],
  ['glassShelter', 'glass-bus-shelter-v1-lod1.glb'],
  ['groceryShelves', 'grocery-shelf-run-v2-lod0.glb'],
  ['trafficSignal', 'horizontal-traffic-signal-v1-lod1.glb'],
  ['newsstand', 'newsstand-kiosk-v1-lod0.glb'],
  ['laserPrinter', 'office-laser-printer-v1-lod0.glb'],
  ['produceDisplay', 'produce-display-v2-lod0.glb'],
  ['rooftopCondensers', 'rooftop-condenser-pair-v1-lod0.glb'],
  ['rooftopDish', 'rooftop-satellite-dish-large-v1-lod0.glb'],
  ['storefront', 'storefront-module-v2-lod0.glb'],
  ['wallClock', 'wall-clock-v1-lod0.glb'],
];
const DUPLICATE = 'glass-bus-shelter-v1-lod1 (1).glb';

const align = (n) => (n + 3) & ~3;
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

function parseGlb(file) {
  if (file.toString('ascii', 0, 4) !== 'glTF' || file.readUInt32LE(4) !== 2) throw new Error('not a GLB 2.0 file');
  const total = file.readUInt32LE(8);
  if (total !== file.length) throw new Error(`GLB length ${total} != file length ${file.length}`);
  let at = 12;
  let json = null;
  let bin = null;
  while (at + 8 <= file.length) {
    const length = file.readUInt32LE(at);
    const type = file.readUInt32LE(at + 4);
    const data = file.subarray(at + 8, at + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = Buffer.from(data);
    at += 8 + length;
  }
  if (!json || !bin) throw new Error('GLB is missing its JSON or BIN chunk');
  return { json, bin };
}

function writeGlb(json, bin) {
  const jsonText = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = (4 - (jsonText.length % 4)) % 4;
  const binPad = (4 - (bin.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonText, Buffer.alloc(jsonPad, 0x20)]);
  const binChunk = Buffer.concat([bin, Buffer.alloc(binPad)]);
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 'ascii');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}
function rgbaToPng(rgba, width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // no filter: the source is already decoded pixels
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

let BasisModule;
async function initBasis() {
  const require = createRequire(import.meta.url);
  const lib = require.resolve('three/examples/jsm/libs/basis/basis_transcoder.js');
  // three.js ships this as ESM but the file is an Emscripten UMD bundle; evaluate it in a CJS shell so its
  // `module.exports = BASIS` branch runs. No code is changed: only the loader wrapper is supplied.
  const moduleObj = { exports: {} };
  const load = new Function('module', 'exports', 'require', '__filename', '__dirname',
    `${readFileSync(lib, 'utf8')}\nreturn module.exports;`);
  const BASIS = load(moduleObj, moduleObj.exports, require, lib, dirname(lib));
  if (typeof BASIS !== 'function') throw new Error('Basis Universal transcoder did not export its factory');
  const wasmBinary = readFileSync(lib.replace(/basis_transcoder\.js$/, 'basis_transcoder.wasm'));
  await new Promise((resolve, reject) => {
    BasisModule = { wasmBinary, onRuntimeInitialized: resolve, onAbort: reject };
    BASIS(BasisModule);
  });
  BasisModule.initializeBasis();
}
function transcodeKtx2(bytes) {
  const file = new BasisModule.KTX2File(new Uint8Array(bytes));
  if (!file.isValid()) throw new Error('invalid KTX2 image');
  try {
    if (!file.startTranscoding()) throw new Error('KTX2 startTranscoding failed');
    const width = file.getWidth();
    const height = file.getHeight();
    const dst = new Uint8Array(file.getImageTranscodedSizeInBytes(0, 0, 0, RGBA32));
    if (!file.transcodeImage(dst, 0, 0, 0, RGBA32, 0, -1, -1)) throw new Error('KTX2 transcodeImage failed');
    return { rgba: Buffer.from(dst.buffer, dst.byteOffset, dst.byteLength), width, height };
  } finally {
    file.close();
    file.delete();
  }
}

function expandMeshopt(json, bin) {
  const buffers = json.buffers ?? [];
  const views = json.bufferViews ?? [];
  const chunks = [];
  let length = 0;
  const append = (bytes) => {
    const offset = align(length);
    if (offset > length) {
      chunks.push(Buffer.alloc(offset - length));
      length = offset;
    }
    chunks.push(bytes);
    length += bytes.length;
    return offset;
  };
  const map = new Map(); // original real buffer index -> { buffer, offset }
  for (let i = 0; i < buffers.length; i++) {
    if (buffers[i].extensions?.EXT_meshopt_compression) continue; // virtual decoded buffer
    const bytes = bin.subarray(buffers[i].byteOffset ?? 0, (buffers[i].byteOffset ?? 0) + buffers[i].byteLength);
    const offset = append(bytes);
    map.set(i, { buffer: i, offset });
  }
  const realBuffers = [...map.keys()];
  if (realBuffers.length !== 1) throw new Error(`expected one real source buffer, found ${realBuffers.length}`);
  const sourceBytes = bin.subarray(
    buffers[realBuffers[0]].byteOffset ?? 0,
    (buffers[realBuffers[0]].byteOffset ?? 0) + buffers[realBuffers[0]].byteLength,
  );

  const decodedViews = new Map(); // view index -> { buffer, byteOffset, byteLength }
  for (let virtual = 0; virtual < buffers.length; virtual++) {
    if (map.has(virtual)) continue; // a real buffer, already copied
    const sourceViews = views
      .map((v, i) => [i, v])
      .filter(([, v]) => v.extensions?.EXT_meshopt_compression && (v.extensions.EXT_meshopt_compression.buffer ?? v.buffer) === realBuffers[0]);
    if (!sourceViews.length) continue;
    const base = align(length);
    for (const [i, v] of sourceViews) {
      const ext = v.extensions.EXT_meshopt_compression;
      const srcOffset = ext.byteOffset ?? 0;
      const src = sourceBytes.subarray(srcOffset, srcOffset + ext.byteLength);
      const stride = ext.byteStride;
      const count = ext.count;
      const expected = count * stride;
      if (!Number.isInteger(stride) || !Number.isInteger(count) || expected !== v.byteLength) {
        throw new Error(`view ${i}: decoded length ${expected} != view length ${v.byteLength}`);
      }
      const dst = new Uint8Array(expected);
      MeshoptDecoder.decodeGltfBuffer(dst, count, stride, src, ext.mode, ext.filter);
      const offset = append(Buffer.from(dst.buffer, dst.byteOffset, dst.byteLength));
      decodedViews.set(i, { buffer: virtual, byteOffset: offset, byteLength: expected });
    }
    buffers[virtual] = { byteLength: length - base };
  }

  const newViews = views.map((v, i) => {
    const decoded = decodedViews.get(i);
    if (decoded) {
      const { extensions, ...plain } = v;
      void extensions;
      return { ...plain, ...decoded };
    }
    const mapped = map.get(v.buffer);
    if (!mapped) throw new Error(`view ${i} references an unknown buffer ${v.buffer}`);
    const { extensions, ...plain } = v;
    void extensions;
    return { ...plain, buffer: mapped.buffer, byteOffset: mapped.offset + (v.byteOffset ?? 0) };
  });
  json.bufferViews = newViews;
  json.buffers = buffers;
  return Buffer.concat(chunks, length);
}

function transcodeImages(json, bin) {
  const images = json.images ?? [];
  const textures = json.textures ?? [];
  let out = bin;
  for (let i = 0; i < images.length; i++) {
    const image = images[i];
    if (image.mimeType !== 'image/ktx2') continue;
    if (image.uri) throw new Error(`image ${i} is an external KTX2 URI`);
    const view = json.bufferViews[image.bufferView];
    const start = view.byteOffset ?? 0;
    const src = out.subarray(start, start + view.byteLength);
    const { rgba, width, height } = transcodeKtx2(src);
    if (rgba.length !== width * height * 4) throw new Error(`image ${i}: unexpected RGBA size`);
    const png = rgbaToPng(rgba, width, height);
    const offset = align(out.length);
    const pad = Buffer.alloc(offset - out.length);
    out = Buffer.concat([out, pad, png]);
    const bufferIndex = json.buffers.length;
    json.buffers.push({ byteLength: png.length });
    const viewIndex = json.bufferViews.length;
    json.bufferViews.push({ buffer: bufferIndex, byteOffset: offset, byteLength: png.length });
    images[i] = { name: image.name, mimeType: 'image/png', bufferView: viewIndex };
  }
  for (const texture of textures) {
    const basisu = texture.extensions?.KHR_texture_basisu;
    if (!basisu) continue;
    texture.source = basisu.source;
    delete texture.extensions.KHR_texture_basisu;
    if (!Object.keys(texture.extensions).length) delete texture.extensions;
  }
  json.images = images;
  json.textures = textures;
  // A GLB has one BIN chunk; Blender's importer expects all buffer views in buffer 0. Every offset above is already
  // absolute in `out`, so consolidating the decoded buffers is a metadata rewrite, not a byte copy.
  for (const view of json.bufferViews) view.buffer = 0;
  json.buffers = [{ byteLength: out.length }];
  return out;
}

function stripExtensions(json) {
  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    json[key] = (json[key] ?? []).filter((e) => e !== 'EXT_meshopt_compression' && e !== 'KHR_texture_basisu');
    if (!json[key].length) delete json[key];
  }
}

async function main() {
  if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true });
  await MeshoptDecoder.ready;
  await initBasis();
  const primaryHash = sha256(readFileSync(join(DOWNLOADS, SOURCES.find(([, f]) => f === 'glass-bus-shelter-v1-lod1.glb')[1])));
  const duplicateHash = sha256(readFileSync(join(DOWNLOADS, DUPLICATE)));
  if (primaryHash !== duplicateHash) throw new Error('the second glass shelter is no longer an identical duplicate');

  const report = [];
  for (const [family, filename] of SOURCES) {
    const source = readFileSync(join(DOWNLOADS, filename));
    const { json, bin } = parseGlb(source);
    const plain = expandMeshopt(json, bin);
    const finalBin = transcodeImages(json, plain);
    stripExtensions(json);
    const outPath = join(CACHE, `${family}.glb`);
    const output = writeGlb(json, finalBin);
    writeFileSync(outPath, output);
    const images = (json.images ?? []).length;
    const pngs = (json.images ?? []).filter((i) => i.mimeType === 'image/png').length;
    report.push({ family, source: filename, bytes: output.length, images, pngs });
    console.log(`DECOR_DECODE ${family}: ${source.length} -> ${output.length} bytes, ${pngs}/${images} PNG textures`);
  }
  writeFileSync(join(CACHE, 'decode-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`DECOR_DECODE_DONE ${report.length} plain GLBs in ${CACHE}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
