import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze, parseTraceprinter} from './analysis.mjs';

const fixture = new URL('./reference.json', import.meta.url);
const reference = JSON.parse(readFileSync(fixture));
test('matches hand-calculated two-CPU reference including unknown coverage', () => {
  const result = analyze(reference);
  assert.deepEqual(result.cpu.map(({busyUs, idleUs, unknownUs}) => [busyUs, idleUs, unknownUs]), [[20, 20, 15], [30, 0, 25]]);
  assert.deepEqual(result.thread, [{key:'1/1', executionUs:20}, {key:'2/1', executionUs:30}]);
  assert.equal(result.readyDelays[0].delayUs, 10);
  assert.equal(result.unclosedRuns, 1);
});
test('rejects malformed, duplicate, reordered and overlapping records', () => {
  const event = reference.events[1];
  for (const events of [
    [{...event, us: 2 ** 53}], [event, event], [event, {...event, us: 1}],
    [event, {...event, us: 11, cpu: 1}], [{...event, kind: 'unknown'}]
  ]) assert.throws(() => analyze({...reference, events}));
});
test('imports a synthetic traceprinter-format excerpt and checks timestamp scale', () => {
  const trace = parseTraceprinter([
    't:1.002.003us CPU:00 THREAD  :THREADY           pid:7 tid:2',
    't:1.002.008us CPU:00 THREAD  :THRUNNING         pid:7 tid:2',
    't:1.002.018us CPU:00 THREAD  :THRECEIVE         pid:7 tid:2'
  ].join('\n'));
  const result = analyze(trace);
  assert.equal(result.startUs, 1002003);
  assert.equal(result.readyDelays[0].delayUs, 5);
  assert.equal(result.cpu[0].busyUs, 10);
  assert.throws(() => parseTraceprinter('t:0x1310f052 CPU:00 THREAD :THRUNNING pid:1 tid:1'));
  assert.throws(() => parseTraceprinter('t:1.002.008us CPU:00 THREAD :THRUNNING pid:7'));
});
test('Windows CLI entry point emits a JSON report and fails on invalid invocation', () => {
  const options = {cwd: new URL('.', import.meta.url), encoding:'utf8'};
  const result = spawnSync(process.execPath, ['cli.mjs', 'json', 'reference.json'], options);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), analyze(reference));
  assert.equal(spawnSync(process.execPath, ['cli.mjs', 'invalid'], options).status, 1);
});

test('CLI classifies explicit job deadlines and rejects duplicate IDs', (t) => {
  const jobs = [
    {id: 'exact', releaseUs: 0, deadlineUs: 20, completionUs: 20},
    {id: 'late', releaseUs: 1, deadlineUs: 20, completionUs: 21},
    {id: 'overdue', releaseUs: 2, deadlineUs: 30, completionUs: null},
    {id: 'unresolved', releaseUs: 3, deadlineUs: 55, completionUs: null}
  ];
  const directory = mkdtempSync(join(tmpdir(), 'samo-jobs-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  const path = join(directory, 'trace.json');
  writeFileSync(path, JSON.stringify({...reference, jobs}));
  const result = spawnSync(process.execPath, ['cli.mjs', 'json', path], {
    cwd: new URL('.', import.meta.url), encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).jobs.map(({responseUs, deadlineStatus}) =>
    [responseUs, deadlineStatus]), [
    [20, 'met'], [20, 'missed'], [null, 'overdue-at-window-end'], [null, 'unresolved']
  ]);
  assert.throws(() => analyze({...reference, jobs: [jobs[0], jobs[0]]}), /duplicate job/);
});
