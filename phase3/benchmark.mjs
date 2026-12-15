import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpus, release, totalmem} from 'node:os';
import {performance} from 'node:perf_hooks';
import {assess} from '../phase2/quality.mjs';
import {stressTrace} from '../phase2/stress.mjs';

const count = Number(process.argv[2]);
assert.ok([1_000_000, 10_000_000].includes(count), 'Specify 1000000 or 10000000');
const periods = count / 16;
const start = performance.now();
const trace = stressTrace(periods);
const generated = performance.now();
const result = assess(trace);
const analyzed = performance.now();
const memory = process.memoryUsage();
assert.equal(trace.events.length, count);
assert.equal(result.windowUs, 5 * periods - 2);
assert.equal(result.slices.length, 8 * periods - 4);
assert.equal(result.readyDelays.length, 4 * periods);
assert.equal(result.unclosedRuns, 0);
assert.equal(result.unmatchedReady, 0);
assert.equal(result.cpu.length, 4);
assert.equal(result.thread.length, 4);
for (const cpu of result.cpu) {
  assert.equal(cpu.busyUs, 2 * periods);
  assert.equal(cpu.idleUs, 3 * (periods - 1));
  assert.equal(cpu.unknownUs, 1);
}
for (const thread of result.thread) assert.equal(thread.executionUs, 2 * periods);

const digest = createHash('sha256');
digest.update(JSON.stringify(result.cpu) + '\n' + JSON.stringify(result.thread) + '\n');
for (const delay of result.readyDelays) {
  assert.equal(delay.delayUs, 1);
  digest.update(JSON.stringify(delay) + '\n');
}
for (const slice of result.slices) digest.update(JSON.stringify(slice) + '\n');
console.log(JSON.stringify({
  source: 'synthetic', events: count, cpuTracks: 4, node: process.version,
  osBuild: release(), cpu: cpus()[0].model, physicalMemoryBytes: totalmem(),
  generationMs: generated - start, analysisMs: analyzed - generated,
  postAnalysisRssBytes: memory.rss, postAnalysisHeapUsedBytes: memory.heapUsed,
  peakResidentKiB: process.resourceUsage().maxRSS, resultSha256: digest.digest('hex')
}, null, 2));
