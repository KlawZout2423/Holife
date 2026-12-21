// The game's own characters and clips in Node, for tests that measure where a body's joints end up.
import { readFileSync } from 'node:fs';

(globalThis as { ProgressEvent?: unknown }).ProgressEvent ??= class {};

/** A model as a data: URL with its pictures left out, which Node can't decode and a pose doesn't need. */
export function withoutPictures(name: string): string {
  const b = readFileSync(new URL(`../public/models/${name}.glb`, import.meta.url));
  const n = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete json[k];
  for (const m of json.meshes ?? []) for (const p of m.primitives) delete p.material;
  json.extensionsRequired = (json.extensionsRequired ?? []).filter((e: string) => !/texture/i.test(e));
  const text = JSON.stringify(json);
  const head = Buffer.from(text + ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4));
  const start = Buffer.from(b.subarray(0, 20));
  start.writeUInt32LE(20 + head.length + b.length - 20 - n, 8);
  start.writeUInt32LE(head.length, 12);
  return `data:application/octet-stream;base64,${Buffer.concat([start, head, b.subarray(20 + n)]).toString('base64')}`;
}
