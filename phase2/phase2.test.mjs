import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseTraceprinter} from '../analysis.mjs';
import {syntheticTrace} from '../reports.mjs';
import {assess} from './quality.mjs';
import {stressTrace} from './stress.mjs';

test('preserves one microsecond across second rollover and rejects overflow', () => {
  const event = (time, state) => `t:${time}us CPU:0 THREAD:${state} pid:1 tid:1`;
  const read = (a, b) => parseTraceprinter(event(a, 'THRUNNING') + '\n' + event(b, 'THDEAD'));
  for (const [a, b] of [['1.999.999', '2.000.000'], ['9007199254.740.990', '9007199254.740.991']]) {
    assert.equal(assess(read(a, b)).thread[0].executionUs, 1);
  }
  assert.throws(() => read('9007199254.740.991', '9007199254.740.992'), /Invalid timestamp order on line 2/);
});

const event = (us, cpu, pid, kind, sequence) => ({us, cpu, pid, tid: 1, kind, sequence});

test('detects unverified multicore alignment and corrects a known fixed offset', () => {
  const events = [event(0, 0, 1, 'ready'), event(9, 0, 1, 'running'),
    event(13, 0, 1, 'ready'), event(105, 1, 1, 'running'), event(107, 1, 1, 'off')];
  const trace = {source: 'synthetic', events};
  assert.match(assess(trace).quality.warnings.join(' '), /alignment is unverified/);
  const capture = {clock: 'fixed-offset', offsetUs: {0: 0, 1: -90}, complete: true};
  assert.deepEqual(assess({...trace, capture}).readyDelays.map(({delayUs}) => delayUs), [9, 2]);
  assert.throws(() => assess({...trace, capture: {...capture, offsetUs: {0: 0}}}), /Missing CPU offset/);
  const reversed = [events[1], events[0], ...events.slice(2)];
  assert.throws(() => assess({...trace, events: reversed, capture}), /Invalid corrected timestamp order/);
});

test('flags sequence gaps and unmatched observations and rejects duplicate sequence IDs', () => {
  const events = [event(0, 0, 1, 'ready', 10), event(20, 0, 2, 'running', 13)];
  const trace = {source: 'synthetic', capture: {complete: true, sequence: 'per-cpu'}, events};
  const report = assess(trace);
  assert.equal(report.quality.schedulingMetrics, 'estimates from available events');
  for (const warning of [/Missing events.*2/, /Unmatched ready/, /Unclosed running/, /unknown coverage/]) {
    assert.match(report.quality.warnings.join(' '), warning);
  }
  assert.throws(() => assess({...trace, events: [events[0], {...events[1], sequence: 10}]}),
    /Duplicate or decreasing sequence on CPU 0/);
});

test('deadline detector agrees with a deterministic boundary oracle', () => {
  const trace = syntheticTrace('robotics', 'baseline');
  const expected = [];
  trace.jobs = Array.from({length: 300}, (_, index) => {
    const deadlineUs = index % 50 + 2;
    const completionUs = deadlineUs + (index % 3 - 1);
    expected.push(index % 3 === 2 ? 'missed' : 'met');
    return {id: String(index), releaseUs: 0, deadlineUs, completionUs};
  });
  trace.jobs.push({id: 'edge', releaseUs: 0, deadlineUs: 320, completionUs: null},
    {id: 'past', releaseUs: 0, deadlineUs: 319, completionUs: null});
  expected.push('unresolved', 'overdue-at-window-end');
  const report = assess(trace);
  assert.deepEqual(report.jobs.map(({deadlineStatus}) => deadlineStatus), expected);
  assert.equal(report.response.count, 300);
  assert.equal(report.response.p95Us, 49);
});

test('stress accounts for 100,000 multicore observations', () => {
  const report = assess(stressTrace());
  assert.equal(report.readyDelays.length, 25000);
  assert.equal(report.slices.length, 49996);
  assert.equal(report.cpu.reduce((sum, {busyUs}) => sum + busyUs, 0), 50000);
});

test('CLI generates JSON and a standalone, escaped comparison dashboard', () => {
  const temp = mkdtempSync(join(tmpdir(), 'samo-phase2-'));
  try {
    const files = ['baseline', 'candidate'].map((variation) => {
      const trace = syntheticTrace('robotics', variation);
      trace.jobs[0].id = '<script>alert(1)</script>';
      const path = join(temp, variation + '.json');
      writeFileSync(path, JSON.stringify(trace));
      return path;
    });
    const cli = fileURLToPath(new URL('./cli.mjs', import.meta.url));
    const run = (...args) => spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8'});
    const report = run('report', 'json', files[1]);
    assert.equal(report.status, 0, report.stderr);
    assert.equal(JSON.parse(report.stdout).outcomeCounts.missed, 8);
    const page = run('dashboard', 'json', ...files);
    assert.equal(page.status, 0, page.stderr);
    assert.match(page.stdout, /Ready-to-running delay/);
    assert.match(page.stdout, /8 missed/);
    assert.match(page.stdout, /&lt;script&gt;/);
    assert.doesNotMatch(page.stdout, /<script>/);
    assert.equal(run('dashboard', 'json', files[0]).status, 1);
  } finally {
    rmSync(temp, {recursive: true, force: true});
  }
});
