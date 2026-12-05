import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { startErase, confirmErase, cancelErase, eraseOwnData } from '../tgcloud/lib/privacy.js';
import { weeklyCleanup } from '../tgcloud/lib/retention.js';
import { sendWeeklyReminders, ensureReminderTable, setReminder } from '../tgcloud/lib/reminders.js';
import { ensureBroadcastTables, NO_ADS_PRICE } from '../tgcloud/lib/broadcast.js';
import { pruneGuardRows, ensureGuardTables } from '../tgcloud/lib/guards.js';

function makeDb() {
  const connection = new DatabaseSync(':memory:');
  const bind = (p = {}) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    connection,
    async run(sql, p) { connection.prepare(sql).run(bind(p)); return {}; },
    async get(sql, p) { return connection.prepare(sql).get(bind(p)); },
    async all(sql, p) { return connection.prepare(sql).all(bind(p)); },
  };
}
const DAY = 24 * 3600 * 1000;
const MIN = 60 * 1000;

test('the "yes" button works once: a second tap or a tap after 10 minutes deletes nothing', async () => {
  const db = makeDb();
  await db.run('CREATE TABLE mp_prefs(id INTEGER PRIMARY KEY,no_ads INTEGER NOT NULL DEFAULT 0,blocked INTEGER NOT NULL DEFAULT 0)', {});
  await db.run('INSERT INTO mp_prefs(id,no_ads,blocked) VALUES(5,0,0)', {});
  const token = await startErase(db, 5, 0);
  assert.equal(await confirmErase(db, 5, token, MIN), true, 'the first tap confirms');
  assert.equal(await confirmErase(db, 5, token, 2 * MIN), false, 'the same button again does nothing');
  const token2 = await startErase(db, 5, 3 * MIN);
  assert.equal(await confirmErase(db, 5, token2, 3 * MIN + 11 * MIN), false, 'a button older than 10 minutes is void');
});

test('an old button is void after a new question was asked, and after "no"', async () => {
  const db = makeDb();
  const old = await startErase(db, 5, 0);
  const newer = await startErase(db, 5, MIN);
  assert.equal(await confirmErase(db, 5, old, MIN), false, 'the older question is void');
  assert.equal(await confirmErase(db, 5, newer, MIN), true);
  const third = await startErase(db, 5, 2 * MIN);
  await cancelErase(db, 5);
  assert.equal(await confirmErase(db, 5, third, 2 * MIN), false, 'after "no" the button is void');
});

test('two taps on the same valid button at the same time: exactly one confirms', async () => {
  const db = makeDb();
  const token = await startErase(db, 5, 0);
  const [a, b] = await Promise.all([confirmErase(db, 5, token, MIN), confirmErase(db, 5, token, MIN)]);
  assert.equal([a, b].filter(Boolean).length, 1);
});

test('a failed erasure can be repeated: the steps already done change nothing, the rest are done', async () => {
  const db = makeDb();
  await db.run('CREATE TABLE mp_clicks(post INTEGER NOT NULL,uid INTEGER NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(post,uid))', {});
  await db.run('CREATE TABLE mp_activity(id INTEGER PRIMARY KEY,first INTEGER)', {});
  await db.run('INSERT INTO mp_activity(id,first) VALUES(5,1)', {});
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,5,1)', {});
  const realRun = db.run;
  let failOnce = true;
  db.run = async (sql, p) => {
    if (failOnce && /FROM mp_activity WHERE id=:u/.test(sql)) { failOnce = false; throw new Error('disk I/O error'); }
    return realRun(sql, p);
  };
  await assert.rejects(eraseOwnData(db, 5), /disk I\/O/);
  const report = await eraseOwnData(db, 5);
  assert.ok(report.cleared.includes('mp_clicks'));
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_activity WHERE id=5', {})).n, 0);
  const again = await eraseOwnData(db, 5);
  assert.deepEqual(again.cleared.length > 0, true, 'a third run is harmless');
});

test('a person who erased their data gets no reminder, even if they were in the list when it was read', async () => {
  const db = makeDb();
  await ensureReminderTable(db);
  const api = { calls: [], async sendMessage(p) { this.calls.push(p.chat_id); if (p.chat_id === 5) await db.run('DELETE FROM mp_reminders WHERE id=6', {}); return {}; } };
  await db.run('INSERT INTO mp_reminders(id,active,last_sent) VALUES(5,1,0),(6,1,0),(7,1,0)', {});
  await sendWeeklyReminders({ db, api, now: 100 * DAY, gap: 0 });
  assert.deepEqual(api.calls, [5, 7], 'the erased person 6 is not sent to');
});

test('the weekly clean-up removes old clicks, old returned payments and old counters, and keeps recent or active data', async () => {
  const db = makeDb();
  const now = 4000 * DAY;
  await ensureBroadcastTables(db);
  await ensureGuardTables(db);
  await db.run("INSERT INTO mp_posts(id,kind,src,state,created,sent) VALUES(1,'news',1,'done',1,10)", {});
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,5,:t),(1,6,:r)', { ':t': now - 120 * DAY, ':r': now - 1 * DAY });
  await db.run("INSERT INTO mp_payments(charge,uid,amount,post,at,refunded,status) VALUES('old-returned',5,50,0,:o,1,'paid'),('old-active',6,50,0,:o,0,'paid')", { ':o': now - 4 * 365 * DAY });
  await db.run('INSERT INTO mp_rate(uid,win,n) VALUES(5,:old,3),(6,:new,1)', { ':old': Math.floor(now / MIN) - 5000, ':new': Math.floor(now / MIN) });
  const report = await weeklyCleanup({ db, now });
  assert.deepEqual(Object.values(report), ['ok', 'ok', 'ok']);
  assert.equal((await db.get('SELECT clicks_kept AS k FROM mp_posts WHERE id=1', {})).k, 1, 'the old press is kept as a count');
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_clicks', {})).n, 1, 'the recent press stays');
  assert.deepEqual((await db.all('SELECT charge FROM mp_payments ORDER BY charge', {})).map(r => r.charge), ['old-active'], 'the active payment is never deleted');
  assert.deepEqual((await db.all('SELECT uid FROM mp_rate', {})).map(r => r.uid), [6], 'old message counters are removed');
  await weeklyCleanup({ db, now });
  assert.equal((await db.get('SELECT clicks_kept AS k FROM mp_posts WHERE id=1', {})).k, 1, 'a second run counts nothing twice');
});

test('a failing clean-up part is reported and the other parts still run', async () => {
  // The click clean-up fails (forced); the payment and counter parts must still run.
  const db = makeDb();
  await ensureGuardTables(db);
  await db.run('INSERT INTO mp_rate(uid,win,n) VALUES(5,:old,3)', { ':old': Math.floor(10 * DAY / MIN) - 5000 });
  const realRun = db.run;
  db.run = async (sql, p) => {
    if (/DELETE FROM mp_clicks|UPDATE mp_posts SET clicks_kept/.test(sql)) throw new Error('disk I/O error');
    return realRun(sql, p);
  };
  const report = await weeklyCleanup({ db, now: 10 * DAY });
  assert.equal(report.link_presses_90_days, 'failed: disk I/O error');
  assert.equal(report.returned_payments_3_years, 'ok');
  assert.equal(report.message_counters_and_update_claims, 'ok');
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_rate', {})).n, 0, 'the counter clean-up still ran');
});

test('a price guard row and reference constants are still defined', () => {
  assert.equal(NO_ADS_PRICE, 50);
  assert.equal(typeof pruneGuardRows, 'function');
  assert.equal(typeof setReminder, 'function');
});
