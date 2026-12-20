import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { sendBatch, postsReport, ensureBroadcastTables } from '../tgcloud/lib/broadcast.js';

// The bot keeps link presses and returned payments. Sending a broadcast batch and the owner's
// /posts report must never delete them.
const DAY = 24 * 3600 * 1000;

function fakeDb() {
  const connection = new DatabaseSync(':memory:');
  const bind = (params = {}) => Object.fromEntries(Object.entries(params).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    async run(sql, params) { connection.prepare(sql).run(bind(params)); return {}; },
    async get(sql, params) { return connection.prepare(sql).get(bind(params)); },
    async all(sql, params) { return connection.prepare(sql).all(bind(params)); },
  };
}

test('a broadcast batch and the /posts report delete no old link presses and no old returned payments', async () => {
  const db = fakeDb();
  const now = 2000 * DAY;
  await ensureBroadcastTables(db);
  await db.run("INSERT INTO mp_posts(id,kind,src,btn_text,btn_url,state,created,sent) VALUES(1,'news',1,'Открыть','https://example.com','done',1,10)", {});
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,5,:t)', { ':t': now - 400 * DAY });
  await db.run("INSERT INTO mp_payments(charge,uid,amount,post,at,refunded,status) VALUES('oldRefunded',6,50,0,:t,1,'paid')", { ':t': now - 4 * 365 * DAY });
  // Post 999 does not exist, so the batch sends nothing; it only runs its start-up work first.
  await sendBatch({ db, api: {}, postId: 999, ownerId: 1, now, gap: 0 });
  assert.match(await postsReport(db, now), /Нажали на кнопку «Открыть»: <b>1<\/b>/, 'the owner still sees the old press');
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_clicks', {})).n, 1, 'the old link press is kept');
  assert.deepEqual((await db.all('SELECT charge FROM mp_payments', {})).map(r => r.charge), ['oldRefunded'], 'the old returned payment is kept');
});
