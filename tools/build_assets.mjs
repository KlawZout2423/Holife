// Repeatable Phase 1 asset optimization pipeline: source-assets/ -> public/
// Run via: npm run assets:build            (everything)
//          npm run assets:build -- sky models/anim   (only the files under these folders of source-assets/)
// Keeps raw originals untouched in source-assets/ and regenerates optimized assets in public/.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ffmpegPath from 'ffmpeg-static';
import sharp from 'sharp';
import { NodeIO, VertexLayout } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, meshopt, resample, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'source-assets');
const OUT = join(ROOT, 'public');

if (!existsSync(SRC)) {
  console.error('[assets:build] Missing source-assets/ directory. Copy originals there first.');
  process.exit(1);
}

const AMBIENT_AUDIO = new Set([
  'jungle-birds.mp3',
  'wind-trees.mp3',
  'night-crickets.mp3',
  'cinema-chatter.mp3',
]);
const UI_AUDIO = new Set(['camera-accept.mp3', 'notification-chime.mp3']);

// Pictures keep the size they were made at. A first version cut people to 512 px, and their faces and clothes went
// soft and dull; nearly all the saving comes from the WebP, meshopt and sky packing, not from throwing detail away.
/** Bump, roughness and shade maps are numbers, not colours: lossy WebP halves their colour resolution. */
const DATA_MAPS = /^(normalTexture|metallicRoughnessTexture|occlusionTexture|clearcoatNormalTexture)$/;
const COLOUR_MAPS = /^(?!(normalTexture|metallicRoughnessTexture|occlusionTexture|clearcoatNormalTexture)$)/;

function walk(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function ensureDir(filePath) {
  mkdirSync(dirname(filePath), { recursive: true });
}

function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2);
}

/** Parse Radiance RGBE .hdr into float32 RGB [w*h*3] and write the packed-light JPG + downsampled RGBE .hdr. */
async function buildSky(srcHdr, outDir) {
  const buf = (await import('node:fs')).readFileSync(srcHdr);
  // Decode header
  let pos = 0;
  let line = '';
  const readLine = () => {
    const start = pos;
    while (pos < buf.length && buf[pos] !== 0x0a) pos++;
    const s = buf.toString('ascii', start, pos).replace(/\r$/, '');
    pos++;
    return s;
  };
  let width = 0;
  let height = 0;
  while (pos < buf.length) {
    line = readLine();
    const m = /^-Y\s+(\d+)\s+\+X\s+(\d+)$/.exec(line);
    if (m) {
      height = Number(m[1]);
      width = Number(m[2]);
      break;
    }
  }
  if (!width || !height) throw new Error('Invalid HDR header');

  // Decode RLE scanlines into float32 RGB
  const rgb = new Float32Array(width * height * 3);
  const scan = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    if (buf[pos] === 2 && buf[pos + 1] === 2 && ((buf[pos + 2] << 8) | buf[pos + 3]) === width) {
      pos += 4;
      for (let ch = 0; ch < 4; ch++) {
        let x = 0;
        while (x < width) {
          const count = buf[pos++];
          if (count > 128) {
            const run = count - 128;
            const val = buf[pos++];
            for (let k = 0; k < run; k++) scan[x++ * 4 + ch] = val;
          } else {
            for (let k = 0; k < count; k++) scan[x++ * 4 + ch] = buf[pos++];
          }
        }
      }
    } else {
      for (let i = 0; i < width * 4; i++) scan[i] = buf[pos++];
    }
    const rowOff = y * width * 3;
    for (let x = 0; x < width; x++) {
      const e = scan[x * 4 + 3];
      if (e > 0) {
        const f = Math.ldexp ? Math.ldexp(1, e - 136) : Math.pow(2, e - 136);
        rgb[rowOff + x * 3 + 0] = scan[x * 4 + 0] * f;
        rgb[rowOff + x * 3 + 1] = scan[x * 4 + 1] * f;
        rgb[rowOff + x * 3 + 2] = scan[x * 4 + 2] * f;
      }
    }
  }

  // Box-downsample helper
  const downsample = (tw, th) => {
    const out = new Float32Array(tw * th * 3);
    const sx = width / tw;
    const sy = height / th;
    for (let y = 0; y < th; y++) {
      const y0 = Math.floor(y * sy);
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
      for (let x = 0; x < tw; x++) {
        const x0 = Math.floor(x * sx);
        const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
        let r = 0, g = 0, b = 0, n = 0;
        for (let yy = y0; yy < y1; yy++) {
          for (let xx = x0; xx < x1; xx++) {
            const o = (yy * width + xx) * 3;
            r += rgb[o];
            g += rgb[o + 1];
            b += rgb[o + 2];
            n++;
          }
        }
        const dst = (y * tw + x) * 3;
        out[dst] = r / n;
        out[dst + 1] = g / n;
        out[dst + 2] = b / n;
      }
    }
    return out;
  };

  // 1) The photo at full size for the background, its light packed as v / (1 + v) with the sRGB curve: src/scene/sky.ts
  // (decodeSky) unpacks it to linear light again. A picture already tone-mapped here would skip the renderer's own
  // tone mapping and show about 12% too dim, with its clouds clipped.
  const bgU8 = Buffer.alloc(width * height * 3);
  for (let i = 0; i < bgU8.length; i++) {
    const s = rgb[i] / (1 + rgb[i]);
    bgU8[i] = Math.round(255 * (s <= 0.0031308 ? s * 12.92 : 1.055 * Math.pow(s, 1 / 2.4) - 0.055));
  }
  const jpgOut = join(outDir, 'kloofendal_2k.jpg');
  ensureDir(jpgOut);
  await sharp(bgU8, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4', mozjpeg: true })
    .toFile(jpgOut);

  // 2) 256x128 uncompressed RGBE .hdr for true HDR PMREM PBR lighting
  const envW = 256;
  const envH = 128;
  const envF = downsample(envW, envH);
  const header = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${envH} +X ${envW}\n`, 'ascii');
  const pixels = Buffer.alloc(envW * envH * 4);
  for (let i = 0; i < envW * envH; i++) {
    const r = envF[i * 3 + 0];
    const g = envF[i * 3 + 1];
    const b = envF[i * 3 + 2];
    const maxC = Math.max(r, g, b);
    if (maxC < 1e-32) {
      pixels[i * 4 + 0] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = pixels[i * 4 + 3] = 0;
    } else {
      const exp = Math.floor(Math.log2(maxC)) + 1;
      const scale = Math.pow(2, -exp) * 256;
      pixels[i * 4 + 0] = Math.min(255, Math.floor(r * scale));
      pixels[i * 4 + 1] = Math.min(255, Math.floor(g * scale));
      pixels[i * 4 + 2] = Math.min(255, Math.floor(b * scale));
      pixels[i * 4 + 3] = Math.max(0, Math.min(255, exp + 128));
    }
  }
  const hdrOut = join(outDir, 'kloofendal_env_256.hdr');
  writeFileSync(hdrOut, Buffer.concat([header, pixels]));

  // The original stays in source-assets/sky/; the dim 1K picture was this script's first try.
  for (const old of ['kloofendal_48d_partly_cloudy_puresky_2k.hdr', 'kloofendal_1k.jpg']) rmSync(join(outDir, old), { force: true });
  console.log(
    `[sky] ${mb(statSync(srcHdr).size)} MB -> kloofendal_2k.jpg (${mb(statSync(jpgOut).size)} MB) + kloofendal_env_256.hdr (${mb(statSync(hdrOut).size)} MB)`,
  );
}

async function main() {
  const t0 = Date.now();
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;

  const io = new NodeIO()
    .setVertexLayout(VertexLayout.SEPARATE) // one array per attribute, as in the originals: the game merges them
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    });

  // Copy Three.js Basis/KTX2 transcoder files into public/basis/
  const basisSrc = join(ROOT, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'basis');
  const basisOut = join(OUT, 'basis');
  mkdirSync(basisOut, { recursive: true });
  for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
    copyFileSync(join(basisSrc, f), join(basisOut, f));
  }

  const only = process.argv.slice(2);
  const files = walk(SRC).filter((f) => only.length === 0 || only.some((o) => relative(SRC, f).replace(/\\/g, '/').startsWith(o)));
  let totalBefore = 0;
  let glbBefore = 0, glbAfter = 0;
  let audioBefore = 0, audioAfter = 0;
  let texBefore = 0, texAfter = 0;

  for (const srcPath of files) {
    const rel = relative(SRC, srcPath).replace(/\\/g, '/');
    const dstPath = join(OUT, rel);
    const size = statSync(srcPath).size;
    totalBefore += size;
    const ext = extname(rel).toLowerCase();

    // 1) Sky 2K HDR -> 2K packed JPG + 256 HDR
    if (rel === 'sky/kloofendal_48d_partly_cloudy_puresky_2k.hdr') {
      await buildSky(srcPath, join(OUT, 'sky'));
      continue;
    }

    // 2) props-atlas.png -> props-atlas.webp (alpha preserved)
    if (rel === 'models/props-atlas.png') {
      const webpPath = join(OUT, 'models', 'props-atlas.webp');
      ensureDir(webpPath);
      await sharp(srcPath).webp({ quality: 90, alphaQuality: 100, effort: 5 }).toFile(webpPath);
      if (existsSync(dstPath)) rmSync(dstPath);
      const after = statSync(webpPath).size;
      texBefore += size;
      texAfter += after;
      console.log(`[atlas] ${rel}: ${mb(size)} MB -> props-atlas.webp (${mb(after)} MB)`);
      continue;
    }

    // 3) GLBs: WebP textures at their own size + lossless meshopt. No quantize(), dedup() or filters: those turn
    // normals into bytes, rescale bodies and merge materials (the keke's red lamps went that way), while the game
    // merges and measures this geometry and finds its parts by name. Every number comes out as it went in.
    if (ext === '.glb') {
      ensureDir(dstPath);
      const isAnimOnly = rel.startsWith('models/anim/');
      const doc = await io.read(srcPath);
      const transforms = [];
      if (isAnimOnly) {
        transforms.push(dedup(), resample());
      } else {
        transforms.push(
          textureCompress({ encoder: sharp, targetFormat: 'webp', slots: COLOUR_MAPS, quality: 90 }),
          textureCompress({ encoder: sharp, targetFormat: 'webp', slots: DATA_MAPS, nearLossless: true, quality: 60 }),
        );
      }
      if (transforms.length) await doc.transform(...transforms);
      doc
        .createExtension(EXTMeshoptCompression)
        .setRequired(true)
        .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
      await io.write(dstPath, doc);
      const after = statSync(dstPath).size;
      glbBefore += size;
      glbAfter += after;
      console.log(`[glb] ${rel}: ${mb(size)} MB -> ${mb(after)} MB`);
      continue;
    }

    // 4) Audio MP3s: mono, ambient loops 25s @ 64k, effects/engines trimmed @ 96k
    if (ext === '.mp3' && rel.startsWith('audio/')) {
      ensureDir(dstPath);
      const baseName = rel.split('/').pop();
      const args = ['-y', '-i', srcPath, '-ac', '1'];
      if (AMBIENT_AUDIO.has(baseName)) {
        args.push('-t', '25', '-af', 'afade=t=in:st=0:d=0.6,afade=t=out:st=24.4:d=0.6', '-b:a', '64k');
      } else if (UI_AUDIO.has(baseName)) {
        args.push('-b:a', '96k');
      } else {
        args.push('-t', '6', '-b:a', '96k');
      }
      args.push(dstPath);
      execFileSync(ffmpegPath, args, { stdio: 'pipe' });
      const after = statSync(dstPath).size;
      audioBefore += size;
      audioAfter += after;
      console.log(`[audio] ${rel}: ${mb(size)} MB -> ${mb(after)} MB`);
      continue;
    }

    // 5) Textures & terrain JPG/PNG optimization (exact filenames and sizes kept)
    if ((ext === '.jpg' || ext === '.jpeg') && (rel.startsWith('textures/') || rel.startsWith('terrain/') || rel === 'models/props-atlas.jpg')) {
      ensureDir(dstPath);
      const bump = /(^|\/)nor\.jpe?g$/.test(rel); // directions, not colours: keep all of every channel
      await sharp(srcPath).jpeg({ quality: bump ? 94 : 88, chromaSubsampling: bump ? '4:4:4' : '4:2:0', progressive: true, mozjpeg: true }).toFile(dstPath);
      if (statSync(dstPath).size >= size) copyFileSync(srcPath, dstPath);
      const after = statSync(dstPath).size;
      texBefore += size;
      texAfter += after;
      continue;
    }

    if (ext === '.png' && rel.startsWith('textures/')) {
      ensureDir(dstPath);
      await sharp(srcPath).png({ compressionLevel: 9 }).toFile(dstPath);
      const after = statSync(dstPath).size;
      texBefore += size;
      texAfter += after;
      continue;
    }

    // Everything else (.bin, .exr, .md, .txt) copied as-is
    ensureDir(dstPath);
    copyFileSync(srcPath, dstPath);
  }

  if (only.length > 0) return console.log(`Only ${only.join(', ')}: ${files.length} files in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  const totalAfter = walk(OUT).reduce((sum, f) => sum + statSync(f).size, 0);
  console.log('\n=== Phase 1 Asset Build Summary ===');
  console.log(`GLBs:     ${mb(glbBefore)} MB -> ${mb(glbAfter)} MB`);
  console.log(`Audio:    ${mb(audioBefore)} MB -> ${mb(audioAfter)} MB`);
  console.log(`Textures: ${mb(texBefore)} MB -> ${mb(texAfter)} MB`);
  console.log(`TOTAL:    ${mb(totalBefore)} MB -> ${mb(totalAfter)} MB (${(((totalBefore - totalAfter) / totalBefore) * 100).toFixed(1)}% smaller)`);
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
