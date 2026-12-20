import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { weeklyCleanup } from '../tgcloud/lib/retention.js';
import { ensureBroadcastTables } from '../tgcloud/lib/broadcast.js';
import { ensureGuardTables } from '../tgcloud/lib/guards.js';

function makeDb() {
  const connection = new DatabaseSync(':memory:');
  const bind = (p = {}) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    async run(sql, p) { connection.prepare(sql).run(bind(p)); return {}; },
    async get(sql, p) { return connection.prepare(sql).get(bind(p)); },
    async all(sql, p) { return connection.prepare(sql).all(bind(p)); },
  };
}
const DAY = 24 * 3600 * 1000;

async function seed() {
  const db = makeDb();
  await ensureBroadcastTables(db);
  await ensureGuardTables(db);
  const now = 400 * DAY;
  await db.run("INSERT INTO mp_posts(id,kind,src,state,created,sent) VALUES(1,'news',1,'done',1,10)", {});
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,5,:t)', { ':t': now - 120 * DAY });
  await db.run("INSERT INTO mp_payments(charge,uid,amount,post,at,refunded,status) VALUES('old-returned',5,50,0,:o,1,'paid')", { ':o': now - 4 * 365 * DAY });
  return { db, now };
}

test('the weekly job keeps press and payment history until the owner approves deleting it', async () => {
  const { db, now } = await seed();
  const report = await weeklyCleanup({ db, now, deleteHistory: false });
  assert.match(report.link_presses_90_days, /^held/);
  assert.match(report.returned_payments_3_years, /^held/);
  assert.equal(report.message_counters_and_update_claims, 'ok');
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_clicks', {})).n, 1, 'the old press is still there');
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_payments', {})).n, 1, 'the returned payment is still there');
});

test('once the owner approves, the same clean-up runs as designed', async () => {
  const { db, now } = await seed();
  const report = await weeklyCleanup({ db, now });
  assert.deepEqual(Object.values(report), ['ok', 'ok', 'ok']);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_clicks', {})).n, 0, 'the old press is counted and removed');
});
