import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { importClosure, readSources, relativeImports } from '../module-closure.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const bundle = readSources(at('../tgcloud/'));

test('every import form is found, package imports are ignored', () => {
  const source = [
    "import { db, api } from 'sdk';",
    'import { a,',
    "  b } from './a.js';",
    "export { c } from '../lib/c.js';",
    "const m = await import('./dyn.js');",
    "import './side.js';",
  ].join('\n');
  assert.deepEqual(relativeImports(source), ['./a.js', '../lib/c.js', './dyn.js', './side.js']);
});

test('the closure follows indirect imports and refuses a missing module', () => {
  const sources = {
    'lib/a': "import { b } from './b.js';",
    'lib/b': 'export const b = 1;',
  };
  const closure = importClosure('endpoints/job', "import { a } from '../lib/a.js';", sources);
  assert.deepEqual(Object.keys(closure).sort(), ['endpoints/job', 'lib/a', 'lib/b']);
  assert.throws(
    () => importClosure('endpoints/job', "import '../lib/missing.js';", sources),
    /lib\/missing is not in the bundle/,
  );
});

test('module keys use "/" separators on every platform', () => {
  assert.ok(Object.keys(bundle).every((key) => !key.includes('\\')));
  assert.ok('lib/i18n' in bundle);
});

test('the weekly reminder job ships every module it needs, including lib/i18n', () => {
  const job = readFileSync(at('../jobs/remind.js'), 'utf8');
  const closure = importClosure('endpoints/remind', job, bundle);
  for (const key of ['lib/reminders', 'lib/retention', 'lib/i18n', 'lib/links']) {
    assert.ok(key in closure, `${key} must be sent with the weekly job`);
  }
});

test('the catalog alert job ships its core module', () => {
  const job = readFileSync(at('../jobs/catalog-alert.js'), 'utf8');
  const core = readFileSync(at('../jobs/catalog-alert-core.js'), 'utf8');
  const closure = importClosure('handlers/message', job, { ...bundle, 'lib/catalog-alert-core': core });
  assert.ok('lib/catalog-alert-core' in closure);
});
