// An animal's model as the game's loader gives it, without its picture (there is no browser here to decode it).
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { ANIMALS, type AnimalKind } from '../src/animals.ts';
import { unpackGlb } from './unpackGlb.ts';

export async function animalGltf(kind: AnimalKind): Promise<GLTF> {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.readBinary(new Uint8Array(await unpackGlb(fileURLToPath(new URL(`../public/${ANIMALS[kind].url}`, import.meta.url)))));
  for (const t of doc.getRoot().listTextures()) t.dispose();
  const bytes = await io.writeBinary(doc);
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
}
