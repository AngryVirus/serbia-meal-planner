import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { claimUpdate, completeUpdate, releaseUpdate, DUPLICATE, STALE_CLAIM, ensureGuardTables } from '../tgcloud/lib/guards.js';
import { ensureBroadcastTables, prunePayments, pruneOldClicks } from '../tgcloud/lib/broadcast.js';

// A database with the same SQL behaviour as the bot's (SQLite), in memory.
function makeDb(connection = new DatabaseSync(':memory:')) {
  const bind = (params = {}) => Object.fromEntries(Object.entries(params).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    connection,
    async run(sql, params) { connection.prepare(sql).run(bind(params)); return {}; },
    async get(sql, params) { return connection.prepare(sql).get(bind(params)); },
    async all(sql, params) { return connection.prepare(sql).all(bind(params)); },
  };
}

const MIN = 60 * 1000;

test('a repeated delivery of a finished update is skipped for good, even much later', async () => {
  const db = makeDb();
  const t = await claimUpdate(db, 1001, 0);
  assert.notEqual(t, DUPLICATE);
  await completeUpdate(db, 1001, t);
  assert.equal(await claimUpdate(db, 1001, 1000), DUPLICATE, 'same minute');
  assert.equal(await claimUpdate(db, 1001, 100 * STALE_CLAIM), DUPLICATE, 'long after: still not handled again');
});

test('a crash after the claim: a repeat within the stale window is skipped, after it the update is taken over', async () => {
  const db = makeDb();
  const crashed = await claimUpdate(db, 2002, 0); // the process stopped here, before completing
  assert.notEqual(crashed, DUPLICATE);
  assert.equal(await claimUpdate(db, 2002, STALE_CLAIM - MIN), DUPLICATE, 'a live process still owns it');
  const retry = await claimUpdate(db, 2002, STALE_CLAIM + MIN);
  assert.notEqual(retry, DUPLICATE, 'the stopped claim is taken over, so the message is not lost');
  await completeUpdate(db, 2002, retry);
  assert.equal(await claimUpdate(db, 2002, STALE_CLAIM + 2 * MIN), DUPLICATE);
});

test('a failed handling releases the claim, so Telegram\'s retry is handled', async () => {
  const db = makeDb();
  const t = await claimUpdate(db, 3003, 0);
  await releaseUpdate(db, 3003, t);
  assert.notEqual(await claimUpdate(db, 3003, 1000), DUPLICATE);
});

test('two simultaneous deliveries: exactly one owns the update', async () => {
  const db = makeDb();
  const [a, b] = await Promise.all([claimUpdate(db, 4004, 5000), claimUpdate(db, 4004, 5000)]);
  assert.equal([a, b].filter(x => x !== DUPLICATE).length, 1);
});

test('updates without an id are always handled', async () => {
  const db = makeDb();
  assert.equal(await claimUpdate(db, undefined, 0), null);
  assert.equal(await claimUpdate(db, 0, 0), null);
});

test('an old database (before the new columns) is upgraded, twice, with its data kept', async () => {
  const connection = new DatabaseSync(':memory:');
  // The old schema: no status on payments, no body/clicks_kept on posts, no done on updates.
  connection.exec(`
    CREATE TABLE mp_payments(charge TEXT PRIMARY KEY,uid INTEGER NOT NULL,amount INTEGER NOT NULL,post INTEGER NOT NULL DEFAULT 0,at INTEGER NOT NULL,refunded INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE mp_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,src INTEGER NOT NULL,btn_text TEXT,btn_url TEXT,state TEXT NOT NULL DEFAULT 'draft',created INTEGER NOT NULL,started INTEGER NOT NULL DEFAULT 0,cursor INTEGER NOT NULL DEFAULT 0,sent INTEGER NOT NULL DEFAULT 0,failed INTEGER NOT NULL DEFAULT 0,gone INTEGER NOT NULL DEFAULT 0,lock INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE mp_updates(id INTEGER PRIMARY KEY,token TEXT NOT NULL,at INTEGER NOT NULL);
    INSERT INTO mp_payments(charge,uid,amount,post,at,refunded) VALUES('keep-me',5,50,1,1000,0);
    INSERT INTO mp_posts(kind,src,state,created,sent) VALUES('news',1,'done',1,7);
  `);
  const db = makeDb(connection);
  await ensureBroadcastTables(db);
  await ensureGuardTables(db);
  await ensureBroadcastTables(db); // second run: must change nothing and fail nothing
  await ensureGuardTables(db);
  const kept = await db.get("SELECT charge,status FROM mp_payments WHERE charge='keep-me'", {});
  assert.equal(kept.charge, 'keep-me');
  assert.equal(kept.status, 'paid', 'the old payment keeps its data and gets the new status column');
  assert.equal((await db.get('SELECT sent,clicks_kept FROM mp_posts WHERE id=1', {})).sent, 7);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_updates', {})).n, 0);
});

test('a returned payment is deleted after 3 years, but an active one is never deleted', async () => {
  const db = makeDb();
  const DAY = 24 * 3600 * 1000, now = 5000 * DAY;
  await ensureBroadcastTables(db);
  await db.run("INSERT INTO mp_payments(charge,uid,amount,post,at,refunded,status) VALUES('old-returned',5,50,0,:t,1,'paid')", { ':t': now - 4 * 365 * DAY });
  await db.run("INSERT INTO mp_payments(charge,uid,amount,post,at,refunded,status) VALUES('old-active',6,50,0,:t,0,'paid')", { ':t': now - 4 * 365 * DAY });
  await prunePayments(db, now);
  const left = (await db.all('SELECT charge FROM mp_payments ORDER BY charge', {})).map(r => r.charge);
  assert.deepEqual(left, ['old-active']);
});

test('link presses older than 90 days are removed, the per-post count stays', async () => {
  const db = makeDb();
  const DAY = 24 * 3600 * 1000, now = 400 * DAY;
  await ensureBroadcastTables(db);
  await db.run("INSERT INTO mp_posts(id,kind,src,state,created,sent,clicks_kept) VALUES(1,'news',1,'done',1,10,0)", {});
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,5,:t)', { ':t': now - 120 * DAY });
  await pruneOldClicks(db, now);
  await pruneOldClicks(db, now); // a second run must not count the same press again
  assert.equal((await db.get('SELECT clicks_kept AS k FROM mp_posts WHERE id=1', {})).k, 1);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_clicks', {})).n, 0);
});
