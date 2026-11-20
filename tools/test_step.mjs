import { locomotionWeights, cycleRate, STRIDE } from '../src/character.ts';
const speed = 3.2;
const w = locomotionWeights(speed);
const rate = cycleRate(speed, w, STRIDE);
const dt = 1/60;
let phase = 0;
let playerZ = 0;
for (let s = 0; s < 15; s++) {
  phase = (phase + rate * dt) % 1;
  playerZ -= speed * dt;
  const clipPhase = (phase + 0.75) % 1;
  const clipTime = clipPhase * 0.7333333333333333;
  console.log(`step ${s} | t=${(s*dt).toFixed(3)} | phase=${phase.toFixed(3)} | clipPhase=${clipPhase.toFixed(3)} | clipTime=${clipTime.toFixed(3)}`);
}
