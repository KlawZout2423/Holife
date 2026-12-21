// Shared GLTFLoader factory configured with MeshoptDecoder and KTX2Loader.
// Every model loader in Ho Life uses this so meshopt-compressed and KTX2-textured GLBs decode everywhere.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

let ktx2Loader: KTX2Loader | null = null;
let sharedManager: THREE.LoadingManager | undefined;

/** Provide the WebGLRenderer once at startup so KTX2Loader can detect GPU texture formats. */
export function configureRendererForLoaders(renderer: THREE.WebGLRenderer, manager?: THREE.LoadingManager): void {
  if (manager) sharedManager = manager;
  if (typeof window === 'undefined') return;
  if (!ktx2Loader) {
    ktx2Loader = new KTX2Loader(sharedManager);
    ktx2Loader.setTranscoderPath('/basis/');
  }
  ktx2Loader.detectSupport(renderer);
}

/** Set a shared THREE.LoadingManager for all subsequent GLTFLoader instances. */
export function setSharedLoadingManager(manager: THREE.LoadingManager): void {
  sharedManager = manager;
}

/** Returns a GLTFLoader with MeshoptDecoder and KTX2Loader pre-attached. */
export function createGLTFLoader(manager?: THREE.LoadingManager): GLTFLoader {
  const loader = new GLTFLoader(manager ?? sharedManager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  if (typeof window !== 'undefined') {
    if (!ktx2Loader) {
      ktx2Loader = new KTX2Loader(manager ?? sharedManager);
      ktx2Loader.setTranscoderPath('/basis/');
    }
    loader.setKTX2Loader(ktx2Loader);
  }
  return loader;
}
