import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, unlinkSync, rmdirSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze} from './analysis.mjs';
import {compare, scenarioNames, syntheticTrace} from './reports.mjs';

test('six synthetic scenario pairs preserve execution and add 2 µs of ready delay', () => {
  assert.equal(scenarioNames.length, 6);
  for (const name of scenarioNames) {
    const before = analyze(syntheticTrace(name, 'baseline'));
    const after = analyze(syntheticTrace(name, 'candidate'));
    const result = compare(before, after);
    assert.equal(result.cpu[0].observedBusyPercentagePointChange, 0);
    assert.equal(result.threadReadyDelay[0].maximumReadyDelayChangeUs, 2);
    assert.equal(result.threadReadyDelay[0].candidate.count, 8);
    assert.deepEqual(result.jobs.map(({baseline, candidate, responseChangeUs}) =>
      [baseline.deadlineStatus, candidate.deadlineStatus, responseChangeUs]),
    Array.from({length: 8}, () => ['met', 'missed', 2]));
    assert.equal(before.cpu[0].unknownUs, before.readyDelays[0].delayUs);
  }
  assert.throws(() => syntheticTrace('constructor', 'baseline'));
});

test('job comparison preserves missing and unresolved observations', () => {
  const trace = syntheticTrace('robotics', 'baseline');
  const [first, second] = trace.jobs;
  const baseline = analyze({...trace, jobs: [first]});
  const candidate = analyze({...trace, jobs: [{...first, completionUs: null}, second]});
  const [unresolved, added] = compare(baseline, candidate).jobs;
  assert.equal(unresolved.candidate.deadlineStatus, 'overdue-at-window-end');
  assert.equal(unresolved.responseChangeUs, null);
  assert.equal(added.baseline, null);
  assert.equal(added.responseChangeUs, null);
  const legacy = analyze({...trace, jobs: []});
  assert.equal(Object.hasOwn(compare(legacy, legacy), 'jobs'), false);
});

test('CLI creates reusable demo JSON and emits comparison and CSV', (context) => {
  const cwd = mkdtempSync(join(tmpdir(), 'samo-rt-test-'));
  const written = [];
  context.after(() => {
    for (const path of written) unlinkSync(path);
    rmdirSync(cwd);
  });
  const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url));
  const run = (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], {cwd, encoding: 'utf8'});
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  for (const variation of ['baseline', 'candidate']) {
    const path = join(cwd, variation + '.json');
    writeFileSync(path, run('demo', 'robotics', variation));
    written.push(path);
  }
  const report = JSON.parse(run('compare', 'json', 'baseline.json', 'candidate.json'));
  assert.equal(report.threadReadyDelay[0].maximumReadyDelayChangeUs, 2);
  assert.equal(report.jobs[0].responseChangeUs, 2);
  assert.equal(report.jobs[0].candidate.deadlineStatus, 'missed');
  for (const [variation, responseUs, deadlineStatus] of [
    ['baseline', 19, 'met'], ['candidate', 21, 'missed']
  ]) {
    const {jobs} = JSON.parse(run('json', variation + '.json'));
    assert.deepEqual(jobs.map((job) => [job.responseUs, job.deadlineStatus]),
      Array.from({length: 8}, () => [responseUs, deadlineStatus]));
  }
  assert.match(run('csv', 'json', 'baseline.json'), /synthetic,0,1\/1,running,3,19/);
});
