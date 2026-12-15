const natural = (value) => Number.isSafeInteger(value) && value >= 0;
const kinds = new Set(['running', 'ready', 'off', 'idle']);
const terminal = '(?:THDEAD|THSTOPPED|THSEND|THRECEIVE|THREPLY|THWAITPAGE|THSIGSUSPEND|THSIGWAITINFO|THNANOSLEEP|THMUTEX|THCONDVAR|THJOIN|THINTR|THSEM|THNET_SEND|THNET_REPLY|THDESTROY)';
const threadState = new RegExp('^(THRUNNING|THREADY|' + terminal + ')\\s+pid:(\\d+)\\s+tid:(\\d+)(?:\\s+.*)?$');

export function parseTraceprinter(text) {
  const events = [];
  let last = -1;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const header = /^t:\s*(\d+)\.(\d{3})\.(\d{3})us CPU:\s*(\d+)\s+(\S+)\s*:\s*(.*)$/.exec(line);
    if (!header) throw new Error('Unsupported event header on line ' + (index + 1));
    const [, seconds, millis, micros, cpu, category, body] = header;
    const us = Number(seconds) * 1e6 + Number(millis) * 1000 + Number(micros);
    if (!natural(us) || us < last) throw new Error('Invalid timestamp order on line ' + (index + 1));
    last = us;
    if (category !== 'THREAD' || /^THCREATE(?:\s|$)/.test(body)) continue;
    const state = threadState.exec(body);
    if (!state) throw new Error('Unsupported thread record on line ' + (index + 1));
    const [, name, pid, tid] = state;
    const kind = name === 'THRUNNING' ? 'running' : name === 'THREADY' ? 'ready' : 'off';
    events.push({us, cpu: Number(cpu), pid: Number(pid), tid: Number(tid), kind});
  }
  return {source: 'traceprinter-unverified', events};
}

function analyzeJobs(jobs, startUs, endUs) {
  if (!Array.isArray(jobs)) throw new Error('Expected an array of jobs');
  const ids = new Set();
  return jobs.map((job) => {
    if (!job || typeof job.id !== 'string' || !job.id.trim() || ids.has(job.id) ||
        !natural(job.releaseUs) || job.releaseUs < startUs || job.releaseUs > endUs ||
        !natural(job.deadlineUs) || job.deadlineUs < job.releaseUs ||
        (job.completionUs !== null && (!natural(job.completionUs) ||
          job.completionUs < job.releaseUs || job.completionUs > endUs))) {
      throw new Error('Invalid or duplicate job definition');
    }
    const {id, releaseUs, deadlineUs, completionUs} = job;
    ids.add(id);
    const responseUs = completionUs === null ? null : completionUs - releaseUs;
    const deadlineStatus = completionUs === null
      ? (endUs > deadlineUs ? 'overdue-at-window-end' : 'unresolved')
      : (completionUs > deadlineUs ? 'missed' : 'met');
    return {id, releaseUs, deadlineUs, completionUs, responseUs, deadlineStatus};
  });
}

export function analyze(trace) {
  if (!trace || !['synthetic', 'traceprinter-unverified'].includes(trace.source) ||
      !Array.isArray(trace.events) || !trace.events.length) throw new Error('A non-empty labeled trace is required');
  const cpus = new Map();
  const running = new Map();
  const ready = new Map();
  const threads = new Map();
  const slices = [];
  const delays = [];
  let last = -1;
  let group = new Set();

  function close(cpu, us) {
    const slot = cpus.get(cpu);
    if (!slot.current) return;
    const {kind, key, start} = slot.current;
    const duration = us - start;
    if (kind === 'running') {
      slot.busyUs += duration;
      threads.set(key, (threads.get(key) ?? 0) + duration);
      running.delete(key);
    } else slot.idleUs += duration;
    if (duration) slices.push({cpu, key, kind, startUs: start, endUs: us});
    slot.current = null;
  }

  for (const event of trace.events) {
    if (!event || ![event.us, event.cpu, event.pid, event.tid].every(natural) ||
        !kinds.has(event.kind) || event.us < last) throw new Error('Invalid or out-of-order event');
    const {us, cpu, pid, tid, kind} = event;
    if (us !== last) group = new Set();
    last = us;
    const key = pid + '/' + tid;
    const signature = [cpu, key, kind].join(':');
    if (group.has(signature)) throw new Error('Duplicate event at ' + us + ' us');
    group.add(signature);
    if (!cpus.has(cpu)) cpus.set(cpu, {busyUs: 0, idleUs: 0, current: null});
    if (kind === 'ready' || kind === 'off') {
      if (running.has(key)) close(running.get(key), us);
      if (kind === 'ready') {
        if (ready.has(key)) throw new Error('Ambiguous repeated ready event for ' + key);
        ready.set(key, us);
      } else ready.delete(key);
      continue;
    }
    if (kind === 'running' && running.has(key)) throw new Error('Overlapping running events for ' + key);
    close(cpu, us);
    cpus.get(cpu).current = {kind, key: kind === 'idle' ? null : key, start: us};
    if (kind === 'running') {
      running.set(key, cpu);
      if (ready.has(key)) delays.push({key, cpu, readyUs: ready.get(key), runUs: us, delayUs: us - ready.get(key)});
      ready.delete(key);
    }
  }

  const startUs = trace.events[0].us;
  const windowUs = last - startUs;
  return {
    schema: 1, source: trace.source, startUs, endUs: last, windowUs,
    cpu: [...cpus].map(([cpu, {busyUs, idleUs}]) => ({
      cpu, busyUs, idleUs, unknownUs: windowUs - busyUs - idleUs,
      observedBusyFractionOfWindow: windowUs ? busyUs / windowUs : null
    })),
    thread: [...threads].map(([key, executionUs]) => ({key, executionUs})),
    readyDelays: delays, slices, unclosedRuns: running.size, unmatchedReady: ready.size,
    ...(Object.hasOwn(trace, 'jobs') && {jobs: analyzeJobs(trace.jobs, startUs, last)})
  };
}
