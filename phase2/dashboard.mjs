const escape = (value) => String(value ?? '—').replace(/[&<>"']/g, (char) =>
  ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[char]);
const formatter = new Intl.NumberFormat('en', {maximumFractionDigits: 3});
const number = (value) => value == null ? '—' : formatter.format(value);

function timeline(report) {
  const tracks = new Map(report.cpu.map(({cpu}) => [cpu, []]));
  const limit = 4000;
  for (const slice of report.slices.slice(0, limit)) tracks.get(slice.cpu).push(slice);
  return `<figure><figcaption>Closed intervals · elapsed µs · ${number(report.windowUs)} µs window
    ${report.slices.length > limit ? ` · First ${limit} of ${report.slices.length} intervals` : ''}</figcaption>
    <p>Blue: running · green: idle · gray: uncovered or unshown. Hover over an interval for its timestamps.</p>
    ${[...tracks].map(([cpu, slices]) => `<div class="lane"><b>CPU ${cpu}</b><div class="track">
      ${slices.map(({key, kind, startUs, endUs}) => {
        const left = (startUs - report.startUs) / report.windowUs * 100;
        const width = (endUs - startUs) / report.windowUs * 100;
        return `<span class="${kind}" style="left:${left}%;width:${width}%" title="${escape(
          `${kind} ${key ?? ''} · ${startUs}–${endUs} µs`)}"></span>`;
      }).join('')}</div></div>`).join('')}</figure>`;
}

function recording(label, report) {
  const {response, outcomeCounts, quality} = report;
  return `<section><h2>${label}</h2><p>${escape(quality.schedulingMetrics)} · Clock: ${escape(quality.clock)}</p>
    <dl><dt>Completed samples</dt><dd>${response.count}</dd>
    <dt>Response min / mean / p95 / max (µs)</dt><dd>${['minUs', 'meanUs', 'p95Us', 'maxUs'].map((key) => number(response[key])).join(' / ')}</dd>
    <dt>Deadline outcomes</dt><dd>${outcomeCounts.met} met · <strong class="warning">${outcomeCounts.missed} missed ·
    ${outcomeCounts['overdue-at-window-end']} overdue without completion</strong> · ${outcomeCounts.unresolved} unresolved</dd></dl>
    ${quality.warnings.length ? `<ul class="warning">${quality.warnings.map((warning) => `<li>${escape(warning)}</li>`).join('')}</ul>` : ''}
    ${timeline(report)}</section>`;
}

export function dashboard(baseline, candidate, comparison) {
  const coverage = (cpu) => cpu ? [cpu.busyUs, cpu.idleUs, cpu.unknownUs].map(number).join(' / ') : '—';
  const cap = 1000;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SAMO RT Analyzer comparison</title><style>
*{box-sizing:border-box}body{font:16px/1.55 system-ui,sans-serif;color:#162b40;background:#edf3f7;margin:0}
main{max-width:1200px;margin:auto;padding:clamp(16px,4vw,48px)}h1,h2,p{margin-top:0}h1{font-size:clamp(30px,5vw,50px);line-height:1.1}
section{padding:20px;background:#fff;border:1px solid #c9d6e2;border-radius:12px;margin-bottom:16px;overflow:auto}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:16px}
dt{font-weight:700}dd{margin:0 0 10px}figure{margin:0}figcaption{font-weight:700}.warning{color:#9b321d}
.lane{display:grid;grid-template-columns:5rem 1fr;align-items:center;margin:5px 0}.track{position:relative;height:22px;background:#e1e8ef}
.track span{position:absolute;height:100%;background:#2363c2}.track .idle{background:#2b806b}
table{border-collapse:collapse;width:100%;text-align:left}th,td{border-bottom:1px solid #c9d6e2;padding:8px;vertical-align:top}th{background:#edf3f7}
</style></head><body><main><header><h1>Scheduling comparison</h1>
<p>Evidence: <strong>${escape(baseline.quality.evidence)}</strong>. Timelines use each recording’s own start and window.</p></header>
<div class="grid">${recording('Baseline', baseline)}${recording('Candidate', candidate)}</div>
<section><h2>CPU coverage</h2><table><thead><tr><th>CPU</th><th>Baseline busy / idle / unknown (µs)</th>
<th>Candidate busy / idle / unknown (µs)</th><th>Busy change (percentage points)</th></tr></thead><tbody>
${comparison.cpu.map((row) => `<tr><th scope="row">${row.cpu}</th><td>${coverage(row.baseline)}</td>
<td>${coverage(row.candidate)}</td><td>${number(row.observedBusyPercentagePointChange)}</td></tr>`).join('')}
</tbody></table></section>
${comparison.threadReadyDelay.length ? `<section><h2>Ready-to-running delay</h2>
${comparison.threadReadyDelay.length > cap ? `<p>First ${cap} of ${comparison.threadReadyDelay.length} threads.</p>` : ''}
<table><thead><tr><th>PID/TID</th><th>Baseline samples / max (µs)</th>
<th>Candidate samples / max (µs)</th><th>Maximum change (µs)</th></tr></thead><tbody>
${comparison.threadReadyDelay.slice(0, cap).map((row) => {
  const delay = (stats) => stats ? `${stats.count} / ${number(stats.maxUs)}` : '—';
  return `<tr><th scope="row">${escape(row.key)}</th><td>${delay(row.baseline)}</td>
<td>${delay(row.candidate)}</td><td>${number(row.maximumReadyDelayChangeUs)}</td></tr>`;
}).join('')}
</tbody></table></section>` : ''}
${comparison.jobs ? `<section><h2>Job deadlines</h2>${comparison.jobs.length > cap ? `<p>First ${cap} of ${comparison.jobs.length} jobs.</p>` : ''}
<table><thead><tr><th>Job</th><th>Baseline</th><th>Candidate</th><th>Response change (µs)</th></tr></thead><tbody>
${comparison.jobs.slice(0, cap).map((row) => `<tr><th scope="row">${escape(row.id)}</th><td>${escape(row.baseline?.deadlineStatus)}</td>
<td>${escape(row.candidate?.deadlineStatus)}</td><td>${number(row.responseChangeUs)}</td></tr>`).join('')}
</tbody></table></section>` : ''}</main></body></html>\n`;
}
