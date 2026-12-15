import {analyze} from '../analysis.mjs';

const natural = (value) => Number.isSafeInteger(value) && value >= 0;
const observedStatuses = ['met', 'missed', 'unresolved', 'overdue-at-window-end'];

export function assess(trace) {
  const capture = trace?.capture ?? {};
  const clock = capture.clock ?? 'unverified';
  if (!['unverified', 'shared', 'fixed-offset'].includes(clock)) throw new Error('Invalid clock model');
  if (capture.complete !== undefined && typeof capture.complete !== 'boolean') throw new Error('Invalid capture completeness');
  if (capture.lostEvents !== undefined && !natural(capture.lostEvents)) throw new Error('Invalid lost event count');
  if (capture.complete && capture.lostEvents > 0) throw new Error('Complete capture declares lost events');
  if (!Array.isArray(trace?.events)) throw new Error('Expected an array of events');
  const sequence = new Map();
  let missing = 0n;
  if (capture.sequence === 'per-cpu') {
    for (const event of trace.events) {
      if (!event || !natural(event.cpu) || !natural(event.sequence)) throw new Error('Invalid CPU sequence');
      const previous = sequence.get(event.cpu);
      if (previous !== undefined) {
        if (event.sequence <= previous) throw new Error('Duplicate or decreasing sequence on CPU ' + event.cpu);
        missing += BigInt(event.sequence) - BigInt(previous) - 1n;
      }
      sequence.set(event.cpu, event.sequence);
    }
  } else if (capture.sequence !== undefined) {
    throw new Error('Invalid capture sequence model');
  }
  let input = trace;
  if (clock === 'fixed-offset') {
    const offsets = capture.offsetUs;
    if (!offsets || typeof offsets !== 'object' || Array.isArray(offsets) ||
        Object.values(offsets).some((value) => !Number.isSafeInteger(value))) {
      throw new Error('Invalid CPU clock offsets');
    }
    const previous = new Map();
    const events = trace.events.map((event) => {
      if (!event || !natural(event.us) || !natural(event.cpu) || !Object.hasOwn(offsets, event.cpu)) {
        throw new Error('Missing CPU offset or invalid event clock');
      }
      const us = event.us + offsets[event.cpu];
      if (!natural(us) || us < (previous.get(event.cpu) ?? 0)) {
        throw new Error('Invalid corrected timestamp order on CPU ' + event.cpu);
      }
      previous.set(event.cpu, us);
      return {...event, us};
    });
    events.sort((a, b) => a.us - b.us);
    input = {...trace, events};
  }
  const report = analyze(input);
  const warnings = [];
  const complete = capture.complete === true && missing === 0n;
  if (clock === 'unverified' && report.cpu.length > 1) warnings.push('Cross-CPU clock alignment is unverified.');
  if (!complete) warnings.push('Capture completeness is unverified or incomplete.');
  if (missing) warnings.push(`Missing events within CPU sequences: ${missing}.`);
  if (capture.lostEvents > 0) warnings.push(`Reported lost events: ${capture.lostEvents}.`);
  if (report.unclosedRuns) warnings.push(`Unclosed running intervals: ${report.unclosedRuns}.`);
  if (report.unmatchedReady) warnings.push(`Unmatched ready events: ${report.unmatchedReady}.`);
  if (report.cpu.some(({unknownUs}) => unknownUs)) warnings.push('One or more CPUs have unknown coverage.');
  const suspect = !complete || (clock === 'unverified' && report.cpu.length > 1);
  const jobs = report.jobs ?? [];
  const outcomeCounts = Object.fromEntries(observedStatuses.map((status) => [status, 0]));
  const times = [];
  for (const job of jobs) {
    outcomeCounts[job.deadlineStatus]++;
    if (job.responseUs !== null) times.push(job.responseUs);
  }
  times.sort((a, b) => a - b);
  const count = times.length;
  const response = count ? {
    count, minUs: times[0], meanUs: times.reduce((sum, us) => sum + us / count, 0),
    p95Us: times[Math.ceil(count * 0.95) - 1], maxUs: times.at(-1)
  } : {count: 0, minUs: null, meanUs: null, p95Us: null, maxUs: null};
  return {
    ...report,
    quality: {
      clock, completeness: complete ? 'declared-complete' : 'incomplete-or-unverified',
      evidence: trace.source === 'synthetic' ? 'synthetic' : 'unverified trace export',
      schedulingMetrics: suspect ? 'estimates from available events' : 'derived from declared capture',
      warnings
    },
    outcomeCounts,
    response
  };
}
