import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const USER_DATA = 'C:\\Users\\Eugene\\AppData\\Local\\Temp\\edge_profile_capture_grounded';
const ARTIFACT_DIR = 'C:\\Users\\Eugene\\.gemini\\antigravity\\brain\\9057ccb8-3ed3-4467-a67e-d6c0ca02eafb';

try {
  rmSync(USER_DATA, { recursive: true, force: true });
} catch {}

const edge = spawn(EDGE_PATH, [
  '--remote-debugging-port=9255',
  `--user-data-dir=${USER_DATA}`,
  '--no-first-run',
  '--window-size=1280,720',
  'http://localhost:5173/?debug'
]);

async function wait(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  await wait(3000);
  let targets;
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9255/json');
      targets = await res.json();
      break;
    } catch {
      await wait(1000);
    }
  }

  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);

  let msgId = 1;
  const callbacks = new Map();

  function send(method, params = {}) {
    return new Promise((resolve) => {
      const id = msgId++;
      callbacks.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await new Promise(r => ws.onopen = r);
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && callbacks.has(data.id)) {
      callbacks.get(data.id)(data.result);
      callbacks.delete(data.id);
    }
  };

  console.log('Connected. Waiting for model load...');

  await send('Runtime.evaluate', {
    awaitPromise: true,
    expression: `
    new Promise((resolve) => {
      const start = Date.now();
      const interval = setInterval(() => {
        if (window.holife?.body?.sitHips) {
          clearInterval(interval);
          resolve();
        } else if (Date.now() - start > 20000) {
          clearInterval(interval);
          resolve();
        }
      }, 100);
    })
    `
  });

  console.log('Model ready. Capturing grounded runner poses...');

  async function capturePose(filename, gait, steps, camOffset) {
    await send('Runtime.evaluate', {
      awaitPromise: true,
      expression: `
      (async () => {
        const h = window.holife;
        h.lockCamera(true);
        h.pause(true);
        
        h.player.position.set(1.5, 0, 130);
        h.player.rotation.y = 0;
        h.body.settleNow();
        
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
        if ('${gait}' === 'sprint') {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
        }
        
        for (let i = 0; i < ${steps}; i++) {
          h.step(1/60);
        }
        
        const p = h.player.position;
        h.camera.position.set(p.x + ${camOffset[0]}, p.y + ${camOffset[1]}, p.z + ${camOffset[2]});
        h.camera.lookAt(p.x, p.y + 0.95, p.z);
        h.renderer.render(h.scene, h.camera);
      })()
      `
    });
    
    await wait(200);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot && shot.data) {
      writeFileSync(`${ARTIFACT_DIR}\\${filename}`, Buffer.from(shot.data, 'base64'));
      console.log(`Saved screenshot: ${filename}`);
    }
  }

  // 1. Jog profile during stance contact
  await capturePose('jog_grounded_stance.png', 'jog', 50, [3.2, 0.9, 0]);

  // 2. Jog side view
  await capturePose('jog_grounded_profile.png', 'jog', 60, [3.2, 0.9, 0]);

  // 3. Sprint profile during stance plant
  await capturePose('sprint_grounded_stance.png', 'sprint', 55, [3.5, 0.9, 0]);

  // 4. Sprint rear view
  await capturePose('sprint_grounded_rear.png', 'sprint', 55, [0, 1.2, 3.2]);

  ws.close();
  edge.kill();
  console.log('Capture complete!');
}

main().catch(console.error);
