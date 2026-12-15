import {readFileSync, writeFileSync} from "node:fs";
import {createHash} from "node:crypto";

try {
  const [input, start, end, output] = process.argv.slice(2);
  if (!input || !output || !/^\d+$/.test(start ?? "") || !/^\d+$/.test(end ?? "")) {
    throw Error("Usage: node select-traceprinter-window.mjs vendor-export.txt START_US END_US excerpt.txt");
  }
  const lo = Number(start), hi = Number(end);
  if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || hi <= lo) {
    throw Error("Expected an increasing half-open window in integer microseconds");
  }
  const source = readFileSync(input);
  const lines = new TextDecoder("utf-8", {fatal:true}).decode(source).split(/\r?\n/);
  const banner = lines.findIndex(x => /^\s*-- KERNEL EVENTS --\s*$/.test(x));
  if (banner < 0 ||
      !lines.slice(0,banner).some(x => /^\s*TRACE_SYSNAME::\s*QNX\s*$/.test(x)) ||
      !lines.slice(0,banner).some(x => /^\s*TRACE_SYS_RELEASE::\s*8\.0(?:\.\d+)?\s*$/.test(x))) {
    throw Error("Expected a complete QNX 8.0 traceprinter text export");
  }
  const re = /^t:\s*(\d+)\.(\d{3})\.(\d{3})us CPU:\s*\d+\s+\S+\s*:/;
  const rows = [];
  let previous = -1;
  for (let i = banner+1; i < lines.length; i++) {
    const m = re.exec(lines[i]);
    if (!m) continue;
    const us = Number(m[1])*1e6 + Number(m[2])*1000 + Number(m[3]);
    if (!Number.isSafeInteger(us) || us < previous) throw Error("Invalid event ordering at source line " + (i+1));
    previous = us;
    if (us >= lo && us < hi) rows.push({us, i});
  }
  if (!rows.length) throw Error("No records within requested window");
  const first = rows[0], last = rows.at(-1);
  // Never selectively drop a non-blank line within the physical source range.
  const span = lines.slice(first.i, last.i+1).filter(x=>x.trim());
  if (span.length !== rows.length || span.some(x => !re.test(x))) {
    throw Error("Non-event or multi-line records in selected source span; no excerpt written");
  }
  const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
  const result = span.join("\n") + "\n";
  writeFileSync(output, result, {flag:"wx"});
  console.log(JSON.stringify({selection:"half-open interval, all event rows",requestedStartUs:lo,requestedEndUs:hi,
    firstSourceLine:first.i+1,lastSourceLine:last.i+1,firstEventUs:first.us,lastEventUs:last.us,rows:span.length,
    threadRows:span.filter(x=>/\sTHREAD\s*:/.test(x)).length,
    originalExportSha256:sha256(source), excerptSha256:sha256(result)},null,2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
