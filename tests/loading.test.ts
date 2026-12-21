// The loading screen (src/ui/loading.ts, its markup in index.html) and the shader warm-up behind its "Lighting Ho"
// stretch (src/scene/shaderWarmup.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { ALMOST, CREEP, LoadProgress, STAGES, percent, statusLine } from '../src/ui/loading.ts';
import { drawables, splitEven, warmShaders, SETUP_SHARE } from '../src/scene/shaderWarmup.ts';

test('the stages run in order across the whole bar, and end at 100%', () => {
  let from = 0;
  for (const s of STAGES) {
    assert.ok(s.to > from, `${s.key} ends after it starts`);
    assert.ok(s.expect > 0);
    from = s.to;
  }
  assert.equal(STAGES[STAGES.length - 1].to, 1);
  assert.equal(new Set(STAGES.map((s) => s.key)).size, STAGES.length);
});

test('with nothing reported the bar creeps through a stage but stops short of its end', () => {
  const p = new LoadProgress(0);
  p.enter('town', 0); // 0.14 to 0.42
  const a = p.value(1000);
  const b = p.value(8000);
  const c = p.value(600000);
  assert.ok(a > 0.14 && a < b && b < c, `${a} < ${b} < ${c}`);
  assert.ok(Math.abs(c - (0.14 + 0.28 * CREEP)) < 1e-9, `stops at ${CREEP} of the stage: ${c}`);
});

test('what main.ts reports moves the bar on; it never goes back', () => {
  const p = new LoadProgress(0);
  p.enter('lights', 0); // 0.6 to 0.88
  p.set(0.5);
  assert.ok(Math.abs(p.value(0) - 0.74) < 1e-9);
  p.set(0.2); // less than before: ignored
  assert.ok(Math.abs(p.value(0) - 0.74) < 1e-9);
  p.enter('town', 10); // an earlier stage: ignored
  assert.equal(p.stage.key, 'lights');
  p.enter('people', 20); // from 0.88, and the shown value stays put till that passes it
  assert.ok(p.value(20) >= 0.74);
  p.set(1);
  assert.equal(p.value(20), ALMOST, 'never 100% before it is dismissed');
  assert.equal(p.finish(), 1);
});

test('the page creep it takes over from is kept: the bar does not jump back', () => {
  const p = new LoadProgress(0, 0.08);
  p.enter('ground', 0);
  assert.ok(p.value(0) >= 0.08);
  assert.ok(new LoadProgress(0, 2).value(0) <= 1);
});

test('the percentage rounds down, and the line names the files only while dressing your character', () => {
  assert.equal(percent(0), '0%');
  assert.equal(percent(0.999), '99%');
  assert.equal(percent(1), '100%');
  assert.equal(percent(0.29), '29%'); // not 28% from 0.29 * 100 = 28.999…
  const town = STAGES.find((s) => s.key === 'town')!;
  const people = STAGES.find((s) => s.key === 'people')!;
  assert.equal(statusLine(town, { loaded: 3, total: 9 }, 1), town.label);
  assert.equal(statusLine(people, { loaded: 0, total: 0 }, 1), people.label);
  assert.equal(statusLine(people, { loaded: 143, total: 210 }, 1), `${people.label} · 143 of 210 files`);
  assert.match(statusLine(people, { loaded: 200, total: 210 }, 30), /^Still loading your character · 200 of 210 files$/);
});

test('index.html carries the screen loading.ts drives, its picture, and a tip for each turn of the round', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const part of ['id="ho-loading"', 'class="ho-ld-fill"', 'class="ho-ld-status"', 'class="ho-ld-pct"', 'class="ho-ld-bar"']) {
    assert.ok(html.includes(part), part);
  }
  const src = /class="ho-ld-photo" src="\/([^"]+)"/.exec(html)?.[1];
  assert.ok(src && existsSync(new URL(`../public/${src}`, import.meta.url)), `the backdrop is in public/: ${src}`);
  // Eight tips, 6 s each, in a 48 s round: the CSS and the markup have to agree.
  const tips = [...html.matchAll(/<p style="--i: (\d+)">/g)].map((m) => Number(m[1]));
  assert.deepEqual(tips, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.ok(html.includes('animation: ho-ld-tip 48s') && html.includes('calc(var(--i) * 6s)'));
  // Comes before the game's own elements, so it is the first thing drawn.
  assert.ok(html.indexOf('id="ho-loading"') < html.indexOf('id="hud"'));
});

test('splitEven: near-equal runs in order, none empty, never more than asked', () => {
  const list = Array.from({ length: 10 }, (_, i) => i);
  const runs = splitEven(list, 4);
  assert.equal(runs.length, 4);
  assert.deepEqual(runs.flat(), list);
  assert.ok(runs.every((r) => r.length >= 2 && r.length <= 3));
  assert.equal(splitEven(list, 50).length, 10);
  assert.deepEqual(splitEven([], 4), []);
  assert.equal(splitEven(list, 0).length, 1);
});

function sceneWith(n: number): THREE.Scene {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshBasicMaterial();
  const group = new THREE.Group();
  for (let i = 0; i < n; i++) group.add(new THREE.Mesh(new THREE.BoxGeometry(), mat));
  group.visible = false; // hidden things are compiled too, as renderer.compile() does
  scene.add(group, new THREE.AmbientLight(), new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial()));
  return scene;
}

test('drawables: every mesh, line, point cloud and sprite, hidden or not; not lights or groups', () => {
  assert.equal(drawables(sceneWith(5)).length, 6);
});

test('warmShaders hands each batch to compileAsync with the real scene for lights, and reports up to 1', async () => {
  const scene = sceneWith(20);
  const seen: THREE.Object3D[] = [];
  let lightsLooked = 0;
  const renderer = {
    compileAsync(batch: THREE.Object3D, _camera: THREE.Camera, target: THREE.Scene) {
      assert.equal(target, scene);
      batch.traverseVisible(() => lightsLooked++); // must find nothing: the scene's lights count once
      batch.traverse((o) => seen.push(o));
      return Promise.resolve(batch);
    },
  } as unknown as THREE.WebGLRenderer;
  const reports: number[] = [];
  let frames = 0;
  const r = await warmShaders(renderer, scene, new THREE.PerspectiveCamera(), {
    batches: 4,
    onProgress: (f) => reports.push(f),
    yieldFrame: async () => void frames++,
  });
  assert.equal(r.meshes, 21);
  assert.equal(r.batches, 4);
  assert.equal(r.timedOut, false);
  assert.equal(frames, 4);
  assert.equal(lightsLooked, 0);
  assert.deepEqual(new Set(seen), new Set(drawables(scene)));
  assert.equal(seen.length, 21);
  assert.ok(reports.every((f) => f >= 0 && f <= 1));
  assert.equal(Math.max(...reports), 1);
  assert.ok(reports.includes(SETUP_SHARE));
});

test('warmShaders gives up waiting after its time-out, so a stuck compile cannot hold the game', async () => {
  const renderer = { compileAsync: () => new Promise(() => {}) } as unknown as THREE.WebGLRenderer;
  const r = await warmShaders(renderer, sceneWith(3), new THREE.PerspectiveCamera(), { timeoutMs: 30 });
  assert.equal(r.timedOut, true);
});
