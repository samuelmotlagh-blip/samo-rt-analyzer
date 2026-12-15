import {cpus, release} from 'node:os';
import {performance} from 'node:perf_hooks';
import {assess} from './quality.mjs';
import {stressTrace} from './stress.mjs';

const trace = stressTrace();
assess(trace);
const passesMs = [];
for (let pass = 0; pass < 5; pass++) {
  const start = performance.now();
  assess(trace);
  passesMs.push(Number((performance.now() - start).toFixed(2)));
}
console.log(JSON.stringify({
  input: 'synthetic', observedTiming: 'host wall-clock, analysis and quality checks only',
  node: process.version, osBuild: release(), cpu: cpus()[0].model,
  eventCount: trace.events.length, cpuTracks: 4, warmups: 1, passesMs,
  medianMs: [...passesMs].sort((a, b) => a - b)[2]
}, null, 2));
