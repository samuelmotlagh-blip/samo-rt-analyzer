import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = new URL('../', import.meta.url);
const tests = ['analysis.test.mjs', 'reports.test.mjs', 'phase2/phase2.test.mjs', 'phase3/phase3.test.mjs'];
const files = [
  'analysis.mjs', 'reports.mjs', 'cli.mjs', 'phase2/benchmark.mjs', 'phase2/cli.mjs',
  'phase2/dashboard.mjs', 'phase2/quality.mjs', 'phase2/stress.mjs',
  'phase3/benchmark.mjs', 'phase3/verify.mjs', ...tests
];
const runNode = (...args) => {
  const result = spawnSync(process.execPath, args, {cwd: root, stdio: 'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

for (const file of files) runNode('--check', file);
console.log(`JavaScript syntax checks passed for ${files.length} files.`);
runNode('--test', '--test-reporter=tap', ...tests);

const compilerPath = process.argv[2];
if (!compilerPath) {
  console.error('AST checks require a TypeScript 5.9.3 compiler path as the first argument.');
  process.exit(2);
}
const ts = createRequire(import.meta.url)(resolve(compilerPath));
if (ts.version !== '5.9.3') throw new Error('Expected TypeScript 5.9.3');
const findings = [];
for (const file of files) {
  const url = new URL(file, root);
  const source = ts.createSourceFile(file, readFileSync(url, 'utf8'), ts.ScriptTarget.ESNext, true);
  const report = (node, message) => {
    const {line} = source.getLineAndCharacterOfPosition(node.getStart(source));
    findings.push(`${file}:${line + 1} ${message}`);
  };
  function visit(node) {
    if (ts.isDebuggerStatement(node)) report(node, 'debugger statement');
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'eval') {
      report(node, 'direct eval');
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const specifier = node.moduleSpecifier?.text;
      if (specifier?.startsWith('.') && !existsSync(fileURLToPath(new URL(specifier, url)))) {
        report(node, 'missing relative module');
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (findings.length) {
  console.error(findings.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`AST checks passed for ${files.length} files.`);
}
