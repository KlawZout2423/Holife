// The photo textures behind the hard surfaces (src/scene/nature.ts). Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PHOTOS, pavementMaterial, plasterMaterial } from '../src/scene/nature.ts';

/** Width and height of a JPEG, read from its start-of-frame marker; throws if the file is cut short. */
function jpegSize(path: string): [number, number] {
  const b = readFileSync(path);
  assert.equal(b.readUInt16BE(0), 0xffd8, `${path} is not a JPEG`);
  assert.equal(b.readUInt16BE(b.length - 2), 0xffd9, `${path} is cut short (no end marker)`);
  for (let i = 2; i < b.length; ) {
    const marker = b.readUInt16BE(i);
    if (marker >= 0xffc0 && marker <= 0xffc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error(`${path} has no frame header`);
}

test('every photo texture is in public/, whole, and a power-of-two square (so it mipmaps)', () => {
  for (const [kind, photo] of Object.entries(PHOTOS)) {
    const files = photo.keepPainted ? ['nor.jpg'] : ['diff.jpg', 'nor.jpg'];
    for (const file of files) {
      const [w, h] = jpegSize(`public/${photo.folder}${file}`);
      assert.equal(w, h, `${kind} ${file} is not square`);
      assert.equal(w & (w - 1), 0, `${kind} ${file} is ${w} px, not a power of two`);
    }
  }
});

test("the 28 November downloads take the road and earth over, while the old photos stay where they belong", () => {
  assert.equal(PHOTOS.asphalt.folder, 'textures/asphalt_02/');
  assert.equal(PHOTOS.asphalt.tile, 3); // measured from asphalt_02_4k.blend's 3 m plane
  assert.equal(PHOTOS.asphaltWorn.folder, 'textures/asphalt_01/');
  assert.equal(PHOTOS.asphaltWorn.tile, 2.08);
});

test('outside a browser the surfaces fall back to plain colours', () => {
  assert.equal(pavementMaterial('asphalt').color.getHex(), 0x3d3e40);
  assert.equal(pavementMaterial('asphaltWorn').color.getHex(), 0x3d3e40);
  assert.equal(pavementMaterial('asphaltWorn').userData.ground, 'asphalt'); // same grip under the wheels
  assert.equal(pavementMaterial('concrete').color.getHex(), 0x8f8b84);
  assert.equal(plasterMaterial(0xffffff).color.getHex(), 0xe8dfc8);
});
