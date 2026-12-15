function summarizeDelays(delays) {
  const summary = new Map();
  for (const {key, delayUs} of delays) {
    const stats = summary.get(key) ?? {count: 0, minUs: delayUs, maxUs: delayUs};
    stats.count++;
    stats.minUs = Math.min(stats.minUs, delayUs);
    stats.maxUs = Math.max(stats.maxUs, delayUs);
    summary.set(key, stats);
  }
  return summary;
}

export function compare(baseline, candidate) {
  if (baseline.source !== candidate.source) throw new Error('Comparison requires the same source label');
  const baselineCpus = new Map(baseline.cpu.map((row) => [row.cpu, row]));
  const candidateCpus = new Map(candidate.cpu.map((row) => [row.cpu, row]));
  const cpus = [...new Set([...baselineCpus.keys(), ...candidateCpus.keys()])].sort((a, b) => a - b);
  const baselineDelays = summarizeDelays(baseline.readyDelays);
  const candidateDelays = summarizeDelays(candidate.readyDelays);
  const keys = [...new Set([...baselineDelays.keys(), ...candidateDelays.keys()])].sort();
  const baselineJobs = new Map(baseline.jobs?.map((job) => [job.id, job]));
  const candidateJobs = new Map(candidate.jobs?.map((job) => [job.id, job]));
  const jobIds = [...new Set([...baselineJobs.keys(), ...candidateJobs.keys()])].sort();
  return {
    schema: 1, source: baseline.source, baselineWindowUs: baseline.windowUs, candidateWindowUs: candidate.windowUs,
    cpu: cpus.map((cpu) => {
      const before = baselineCpus.get(cpu);
      const after = candidateCpus.get(cpu);
      const left = before?.observedBusyFractionOfWindow;
      const right = after?.observedBusyFractionOfWindow;
      return {
        cpu, baseline: before ?? null, candidate: after ?? null,
        observedBusyPercentagePointChange: left == null || right == null ? null : (right - left) * 100
      };
    }),
    threadReadyDelay: keys.map((key) => {
      const before = baselineDelays.get(key);
      const after = candidateDelays.get(key);
      return {
        key, baseline: before ?? null, candidate: after ?? null,
        maximumReadyDelayChangeUs: before && after ? after.maxUs - before.maxUs : null
      };
    }),
    ...(jobIds.length > 0 && {
      jobs: jobIds.map((id) => {
        const before = baselineJobs.get(id) ?? null;
        const after = candidateJobs.get(id) ?? null;
        return {
          id, baseline: before, candidate: after,
          responseChangeUs: before?.responseUs != null && after?.responseUs != null
            ? after.responseUs - before.responseUs : null
        };
      })
    })
  };
}

export function slicesCsv(report) {
  const header = 'source,cpu,pid_tid,kind,start_us,end_us';
  return [header, ...report.slices.map(({cpu, key, kind, startUs, endUs}) =>
    [report.source, cpu, key ?? '', kind, startUs, endUs].join(','))].join('\n') + '\n';
}

const scenarios = Object.freeze({
  'medical-equipment': [10, 30, 100],
  'automotive-testing': [6, 12, 50],
  'satellite-monitoring': [50, 90, 500],
  'industrial-automation': [4, 24, 80],
  robotics: [3, 16, 40],
  'infrastructure-monitoring': [20, 35, 200]
});

export const scenarioNames = Object.freeze(Object.keys(scenarios));

export function syntheticTrace(name, variation) {
  if (!Object.hasOwn(scenarios, name) || !['baseline', 'candidate'].includes(variation)) {
    throw new Error('Invalid synthetic scenario or variation');
  }
  const [readyDelay, execution, period] = scenarios[name];
  const delay = readyDelay + (variation === 'candidate' ? 2 : 0);
  const events = [];
  const jobs = [];
  for (let base = 0; base < period * 8; base += period) {
    const completionUs = base + delay + execution;
    jobs.push({
      id: `job-${jobs.length + 1}`,
      releaseUs: base,
      deadlineUs: base + readyDelay + execution + 1,
      completionUs
    });
    events.push(
      {us: base, cpu: 0, pid: 1, tid: 1, kind: 'ready'},
      {us: base + delay, cpu: 0, pid: 1, tid: 1, kind: 'running'},
      {us: completionUs, cpu: 0, pid: 1, tid: 1, kind: 'off'},
      {us: completionUs, cpu: 0, pid: 0, tid: 0, kind: 'idle'}
    );
  }
  events.push({us: period * 8, cpu: 0, pid: 2, tid: 1, kind: 'running'});
  return {source: 'synthetic', scenario: name, variation, events, jobs};
}
