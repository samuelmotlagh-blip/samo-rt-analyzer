import {readFileSync, statSync} from 'node:fs';
import {analyze, parseTraceprinter} from './analysis.mjs';
import {compare, slicesCsv, syntheticTrace} from './reports.mjs';

function readReport(format, path) {
  const info = statSync(path);
  if (!info.isFile() || info.size > 32 * 1024 * 1024) throw new Error('Expected a regular file up to 32 MiB');
  const text = new TextDecoder('utf-8', {fatal: true}).decode(readFileSync(path));
  const trace = format === 'json' ? JSON.parse(text) : parseTraceprinter(text);
  return analyze(trace);
}

try {
  const [mode, ...args] = process.argv.slice(2);
  const isFormat = (value) => ['json', 'traceprinter'].includes(value);
  let report;
  if (isFormat(mode) && args.length === 1) {
    report = readReport(mode, args[0]);
  } else if (mode === 'compare' && args.length === 3 && isFormat(args[0])) {
    const [format, baseline, candidate] = args;
    report = compare(readReport(format, baseline), readReport(format, candidate));
  } else if (mode === 'csv' && args.length === 2 && isFormat(args[0])) {
    report = slicesCsv(readReport(...args));
  } else if (mode === 'demo' && args.length === 2) {
    report = syntheticTrace(...args);
  } else {
    throw new Error('Usage: node cli.mjs <json|traceprinter> <file> | compare <format> <baseline> <candidate> | csv <format> <file> | demo <scenario> <baseline|candidate>');
  }
  process.stdout.write(typeof report === 'string' ? report : JSON.stringify(report, null, 2) + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
