import {readFileSync, statSync} from 'node:fs';
import {parseTraceprinter} from '../analysis.mjs';
import {compare} from '../reports.mjs';
import {assess} from './quality.mjs';
import {dashboard} from './dashboard.mjs';

function readReport(format, path) {
  const info = statSync(path);
  if (!info.isFile() || info.size > 32 * 1024 * 1024) throw new Error('Expected a regular file up to 32 MiB');
  const data = new TextDecoder('utf-8', {fatal: true}).decode(readFileSync(path));
  return assess(format === 'json' ? JSON.parse(data) : parseTraceprinter(data));
}

try {
  const [mode, format, ...files] = process.argv.slice(2);
  if (!['json', 'traceprinter'].includes(format) ||
      !((mode === 'report' && files.length === 1) || (mode === 'dashboard' && files.length === 2))) {
    throw new Error('Usage: node phase2/cli.mjs report <json|traceprinter> <file> | dashboard <json|traceprinter> <baseline> <candidate>');
  }
  const [baseline, candidate] = files.map((path) => readReport(format, path));
  const output = candidate
    ? dashboard(baseline, candidate, compare(baseline, candidate))
    : JSON.stringify(baseline, null, 2) + '\n';
  process.stdout.write(output);
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
