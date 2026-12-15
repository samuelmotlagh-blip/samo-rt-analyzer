import assert from 'node:assert/strict';
import test from 'node:test';
import {parseTraceprinter} from '../analysis.mjs';
import {assess} from '../phase2/quality.mjs';
import {stressTrace} from '../phase2/stress.mjs';

test('P3-04 rejects malformed headers, unsafe times and unsupported records', () => {
  for (const line of ['truncated', 't:0.000.000us CPU:0 THREAD:UNKNOWN pid:1 tid:1',
    't:9007199255.000.000us CPU:0 THREAD:THREADY pid:1 tid:1']) {
    assert.throws(() => parseTraceprinter(line), /Unsupported|Invalid timestamp/);
  }
  const trace = stressTrace(2);
  trace.events[0].cpu = -1;
  assert.throws(() => assess(trace), /Invalid or out-of-order/);
});

test('P3-05 rejects duplicate and out-of-order event records', () => {
  const duplicate = stressTrace(2);
  duplicate.events.splice(1, 0, {...duplicate.events[0]});
  assert.throws(() => assess(duplicate), /Duplicate event/);
  const reordered = stressTrace(2);
  [reordered.events[0], reordered.events[4]] = [reordered.events[4], reordered.events[0]];
  assert.throws(() => assess(reordered), /out-of-order/);
});

test('P3-06 qualifies a truncated stream and preserves uncertainty in missing completions', () => {
  const trace = stressTrace(2);
  trace.events.length = 24;
  trace.capture.complete = false;
  trace.jobs = [
    {id: 'overdue', releaseUs: 0, deadlineUs: 5, completionUs: null},
    {id: 'at-window-end', releaseUs: 0, deadlineUs: 6, completionUs: null}
  ];
  const report = assess(trace);
  assert.equal(report.unclosedRuns, 4);
  assert.equal(report.quality.completeness, 'incomplete-or-unverified');
  assert.equal(report.outcomeCounts['overdue-at-window-end'], 1);
  assert.equal(report.outcomeCounts.unresolved, 1);
  assert.equal(report.outcomeCounts.missed, 0);
});
