// Run with: node --test serverless/maintenance/backup.test.js
// Offline: the platform is replaced by a local SQLite database that runs the same operations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { handle } from './dump-core.js';
import { makeCall, dumpAll, verifyDump, restoreDump, assertOutsideRepo, appIdOf } from './backup.mjs';

// A platform stand-in whose answers come from `impl(args)`; used to inject failures.
const apiWith = (impl) => ({ runFunction: async (t, n, s, args) => ({ result: await impl(args) }) });

const bind = (p = {}) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k.replace(/^:/, ''), v]));
function shim(connection) {
  return {
    async run(sql, p) { connection.prepare(sql).run(bind(p)); return {}; },
    async get(sql, p) { return connection.prepare(sql).get(bind(p)); },
    async all(sql, p) { return connection.prepare(sql).all(bind(p)); },
  };
}
// A stand-in for the platform: runs the owner operation on the given database.
function fakeApi(connection) {
  const db = shim(connection);
  return {
    runFunction: async (token, name, sources, args, ctx) => {
      assert.equal(name, 'endpoints/backup_dump');
      assert.equal(ctx.ownerRun, true);
      assert.ok(sources['lib/backup_core'], 'the core module is sent with the run');
      return { result: await handle(db, args) };
    },
  };
}
const TEST_APP = '1';   // the app id of the test token used below
// Pacing is switched off in the offline tests (the real pace is 6 seconds between calls).
const call = (connection) => makeCall(fakeApi(connection), `app${TEST_APP}:TESTTOKEN`, { interval: 0 });

function sampleDb() {
  const c = new DatabaseSync(':memory:');
  c.exec('CREATE TABLE mp_prefs (uid INTEGER, name TEXT, flag INTEGER)');
  c.exec('CREATE TABLE mp_payments (ref_id INTEGER PRIMARY KEY, charge TEXT, done INTEGER)');
  c.exec('CREATE TABLE mp_empty (x TEXT)');
  const ins = c.prepare('INSERT INTO mp_prefs (uid, name, flag) VALUES (?, ?, ?)');
  for (let i = 1; i <= 1234; i++) ins.run(i, `user ${i}`, i % 2);
  c.exec("INSERT INTO mp_payments (charge, done) VALUES ('ch1', 1), ('ch2', 0)");
  return c;
}

async function tempDir() { return mkdtemp(join(tmpdir(), 'bot-backup-test-')); }

test('the app id is read from the token, and a malformed token is refused', () => {
  assert.equal(appIdOf('app12345:ABC_def-1'), '12345');
  assert.throws(() => appIdOf('123:abc'), /Missing TGCLOUD_TOKEN/);
  assert.throws(() => appIdOf(undefined), /Missing TGCLOUD_TOKEN/);
});

test('the backup folder must be outside the repository', () => {
  assert.throws(() => assertOutsideRepo(resolve('serverless', 'x')), /outside the repository/);
  assert.doesNotThrow(() => assertOutsideRepo(join(tmpdir(), 'backup-x')));
});

test('a dump holds every table, all rows (including more than one page), and a matching manifest', async () => {
  const dir = await tempDir();
  const source = sampleDb();
  const manifest = await dumpAll(call(source), dir, { appId: TEST_APP });
  assert.equal(manifest.appId, TEST_APP);
  assert.deepEqual(manifest.tables.map(t => [t.name, t.rows]), [['mp_empty', 0], ['mp_payments', 2], ['mp_prefs', 1234]]);
  const schema = JSON.parse(await readFile(join(dir, 'schema.json'), 'utf8'));
  assert.deepEqual(schema.map(t => t.name), ['mp_empty', 'mp_payments', 'mp_prefs']);
  assert.match(schema[2].sql, /^CREATE TABLE mp_prefs/);
  const prefs = JSON.parse(await readFile(join(dir, 'mp_prefs.json'), 'utf8'));
  assert.equal(prefs.length, 1234);
  assert.equal(prefs[1233].name, 'user 1234');
  assert.deepEqual(Object.keys(prefs[0]), ['uid', 'name', 'flag'], 'no paging column is written to the dump');
  await rm(dir, { recursive: true, force: true });
});

test('verify passes on an untouched dump and reports a changed file', async () => {
  const dir = await tempDir();
  const source = sampleDb();
  await dumpAll(call(source), dir, { appId: TEST_APP });
  assert.equal((await verifyDump(call(source), dir)).ok, true);
  await writeFile(join(dir, 'mp_payments.json'), '[]');
  const r = await verifyDump(call(source), dir);
  assert.equal(r.ok, false);
  assert.match(r.problems.join('\n'), /mp_payments: file changed/);
  await rm(dir, { recursive: true, force: true });
});

test('verify reports a table that exists in the database but was not in the dump', async () => {
  const dir = await tempDir();
  const source = sampleDb();
  await dumpAll(call(source), dir, { appId: TEST_APP });
  source.exec('CREATE TABLE mp_new (y INTEGER)');
  const r = await verifyDump(call(source), dir);
  assert.equal(r.ok, false);
  assert.match(r.problems.join('\n'), /mp_new: exists in the database but was not in the dump/);
  await rm(dir, { recursive: true, force: true });
});

test('restore into an empty test database reproduces every row', async () => {
  const dir = await tempDir();
  const source = sampleDb();
  await dumpAll(call(source), dir, { appId: TEST_APP });
  const empty = new DatabaseSync(':memory:');
  const r = await restoreDump(call(empty), dir, { testAppId: TEST_APP, appId: TEST_APP });
  assert.deepEqual(r.restored, ['mp_empty:0', 'mp_payments:2', 'mp_prefs:1234']);
  assert.equal(empty.prepare('SELECT COUNT(*) AS n FROM mp_prefs').get().n, 1234);
  assert.equal(empty.prepare("SELECT charge FROM mp_payments WHERE ref_id = 2").get().charge, 'ch2');
  await rm(dir, { recursive: true, force: true });
});

test('restore is refused unless the token app is the typed test app id', async () => {
  const dir = await tempDir();
  const source = sampleDb();
  await dumpAll(call(source), dir, { appId: TEST_APP });
  const empty = () => new DatabaseSync(':memory:');
  // no id typed
  await assert.rejects(restoreDump(call(empty()), dir, { testAppId: undefined, appId: TEST_APP }), /--test-app-id/);
  // token belongs to another app (production) although a test id is typed
  await assert.rejects(restoreDump(call(empty()), dir, { testAppId: '999', appId: TEST_APP }), /Token belongs to app 1/);
  await rm(dir, { recursive: true, force: true });
});

test('restore refuses a dump taken from another app, and refuses to overwrite a non-empty table', async () => {
  const dir = await tempDir();
  const source = sampleDb();
  await dumpAll(call(source), dir, { appId: '777' });
  await assert.rejects(restoreDump(call(new DatabaseSync(':memory:')), dir, { testAppId: TEST_APP, appId: TEST_APP }), /taken from app 777/);
  const dir2 = await tempDir();
  await dumpAll(call(sampleDb()), dir2, { appId: TEST_APP });
  const busy = sampleDb();
  await assert.rejects(restoreDump(call(busy), dir2, { testAppId: TEST_APP, appId: TEST_APP }), /not empty; restore refused/);
  await rm(dir, { recursive: true, force: true });
  await rm(dir2, { recursive: true, force: true });
});

test('a table name with unusual characters is refused by the operations', async () => {
  const db = shim(new DatabaseSync(':memory:'));
  await assert.rejects(handle(db, { op: 'count', table: 'mp_prefs; DROP TABLE x' }), /Refused table name/);
  await assert.rejects(handle(db, { op: 'page', table: '"x"', offset: 0, limit: 5 }), /Refused table name/);
});

test('a dump sends only reading operations to the database', async () => {
  const dir = await tempDir();
  const source = sampleDb();
  const real = call(source);
  const ops = [];
  await dumpAll(async (args) => { ops.push(args.op); return real(args); }, dir, { appId: TEST_APP });
  assert.deepEqual([...new Set(ops)].sort(), ['count', 'page', 'tables']);
  await rm(dir, { recursive: true, force: true });
});

test('a network error is retried up to two times, other platform errors are not', async () => {
  const source = sampleDb();
  let n = 0;
  const flaky = makeCall(apiWith(async (args) => { n++; if (n <= 2) throw Error('fetch failed'); return handle(shim(source), args); }),
    'app1:T', { interval: 0 }, { retryWaitMs: 0 });
  assert.equal((await flaky({ op: 'tables' })).length, 3);
  assert.equal(n, 3);

  let m = 0;
  const always = makeCall(apiWith(async () => { m++; throw Error('ECONNRESET'); }), 'app1:T', { interval: 0 }, { retryWaitMs: 0 });
  await assert.rejects(always({ op: 'tables' }), /ECONNRESET/);
  assert.equal(m, 3);

  let k = 0;
  const platform = makeCall(apiWith(async () => { k++; throw Error('Sqlite query rows_read limit exceeded'); }), 'app1:T', { interval: 0 }, { retryWaitMs: 0 });
  await assert.rejects(platform({ op: 'tables' }), /rows_read/);
  assert.equal(k, 1);
});

test('a request with no answer times out and is retried', async () => {
  let attempts = 0;
  const hang = makeCall(apiWith(() => { attempts++; return new Promise(() => {}); }),
    'app1:T', { interval: 0 }, { timeoutMs: 20, retries: 2, retryWaitMs: 0 });
  await assert.rejects(hang({ op: 'tables' }), /No answer from the platform/);
  assert.equal(attempts, 3);
});

test('an interrupted dump resumes: tables already saved and checked are not read again', async () => {
  const dir = await tempDir();
  const source = sampleDb();
  const real = call(source);
  await assert.rejects(dumpAll(async (args) => {
    if (args.op === 'page' && args.table === 'mp_prefs') throw Error('connection lost mid-table');
    return real(args);
  }, dir, { appId: TEST_APP }), /connection lost/);
  const pagedTables = [];
  const m = await dumpAll(async (args) => { if (args.op === 'page') pagedTables.push(args.table); return real(args); }, dir, { appId: TEST_APP });
  assert.deepEqual([...new Set(pagedTables)], ['mp_prefs']);
  assert.equal(m.tables.find((t) => t.name === 'mp_prefs').rows, 1234);
  assert.equal((await verifyDump(real, dir)).ok, true);
  await rm(dir, { recursive: true, force: true });
});

test('a folder holding another app\'s dump is refused', async () => {
  const dir = await tempDir();
  await dumpAll(call(sampleDb()), dir, { appId: '777' });
  await assert.rejects(dumpAll(call(sampleDb()), dir, { appId: TEST_APP }), /holds a dump of app 777/);
  await rm(dir, { recursive: true, force: true });
});

test('the reading operations never change data', async () => {
  const source = sampleDb();
  const db = shim(source);
  const before = source.prepare('SELECT COUNT(*) AS n FROM mp_prefs').get().n;
  await handle(db, { op: 'tables' });
  await handle(db, { op: 'count', table: 'mp_prefs' });
  await handle(db, { op: 'page', table: 'mp_prefs', after: 0, limit: 200 });
  assert.equal(source.prepare('SELECT COUNT(*) AS n FROM mp_prefs').get().n, before);
});
