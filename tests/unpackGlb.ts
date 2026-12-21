// The models in public/ are packed (meshopt, WebP: tools/build_assets.mjs). This gives a test the same file with its
// numbers unpacked, as a plain GLB, so the checks read what the game's loader ends up with.
import { NodeIO, VertexLayout } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

export async function unpackGlb(file: string): Promise<Buffer> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
    .setVertexLayout(VertexLayout.SEPARATE); // one block per attribute: the tests read them as plain arrays
  const doc = await io.read(file);
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_meshopt_compression') e.dispose();
  return Buffer.from(await io.writeBinary(doc));
}
