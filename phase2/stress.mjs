export function stressTrace(periods = 6250) {
  const events = [];
  for (let period = 0; period < periods; period++) {
    for (const [kind, offset] of [['ready', 0], ['running', 1], ['off', 3], ['idle', 3]]) {
      for (let cpu = 0; cpu < 4; cpu++) {
        events.push({kind, us: period * 5 + offset, cpu, pid: cpu + 1, tid: 1});
      }
    }
  }
  return {source: 'synthetic', capture: {clock: 'shared', complete: true}, events};
}
