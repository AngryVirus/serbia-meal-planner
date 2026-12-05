import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handlePlannerUpdate, recoverUnfinishedPayments } from '../tgcloud/lib/planner-bot.js';
import { ensureBroadcastTables, NO_ADS_PRICE } from '../tgcloud/lib/broadcast.js';
import { ensureGuardTables, pruneGuardRows, STALE_CLAIM } from '../tgcloud/lib/guards.js';

// These tests do not rely on Telegram delivering an update twice: a payment that was
// not finished is finished by the next incoming update once its claim has expired.
const MIN = 60 * 1000;
const T0 = 1_000_000_000_000;
const tick = () => new Promise(resolve => setTimeout(resolve, 20));

function makeDb() {
  const connection = new DatabaseSync(':memory:');
  const bind = (p = {}) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    async run(sql, p) { connection.prepare(sql).run(bind(p)); return {}; },
    async get(sql, p) { return connection.prepare(sql).get(bind(p)); },
    async all(sql, p) { return connection.prepare(sql).all(bind(p)); },
  };
}
const one = async (db, sql, p = {}) => Object.values(await db.get(sql, p) || {})[0] ?? null;

// Records what the bot sent. With `hang`, the thank-you message never returns: the process
// has stopped after the payment was recorded but before it finished.
function makeApi({ hang = false } = {}) {
  const calls = [];
  const api = {
    calls,
    hang,
    thanks: () => calls.filter(([m, p]) => m === 'sendMessage' && /Спасибо/.test(p.text || '')).length,
  };
  api.sendMessage = async p => {
    calls.push(['sendMessage', p]);
    if (api.hang && /Спасибо/.test(p.text || '')) return new Promise(() => {});
    return { message_id: calls.length };
  };
  api.answerCallbackQuery = async p => { calls.push(['answerCallbackQuery', p]); return true; };
  return api;
}

const pay = (updateId, charge, { uid = 5, firstName = 'Ana', username = 'ana_name' } = {}) => ({
  update_id: updateId,
  message: {
    message_id: updateId,
    chat: { id: uid, type: 'private' },
    from: { id: uid, is_bot: false, first_name: firstName, username },
    successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: 'noads:1:abcdef12', telegram_payment_charge_id: charge },
  },
});
const helpMessage = (updateId, uid = 9) => ({
  update_id: updateId,
  message: { message_id: updateId, chat: { id: uid, type: 'private' }, from: { id: uid, is_bot: false }, text: '/help' },
});

async function setupDb() {
  const db = makeDb();
  await ensureBroadcastTables(db);
  await ensureGuardTables(db);
  return db;
}

test('a payment that stopped halfway is not lost: a repeat within five minutes changes nothing, and the next update after the claim expires finishes it', async () => {
  const db = await setupDb();
  // The process stops after the payment is recorded, before the thank-you is sent.
  handlePlannerUpdate(pay(501, 'chX'), { db, api: makeApi({ hang: true }), now: T0 });
  await tick();
  assert.equal(await one(db, 'SELECT COUNT(*) FROM mp_payments WHERE charge=:c', { ':c': 'chX' }), 1, 'the payment was recorded');
  const api = makeApi();
  await handlePlannerUpdate(pay(501, 'chX'), { db, api, now: T0 + MIN });
  assert.equal(api.thanks(), 0, 'while the claim is fresh nothing happens, and the payment is not dropped');
  assert.equal(await one(db, 'SELECT done FROM mp_updates WHERE id=501'), 0);
  await handlePlannerUpdate(helpMessage(502), { db, api, now: T0 + 6 * MIN });
  assert.equal(api.thanks(), 1, 'the first update after the claim expired finishes the payment');
  assert.equal(await one(db, 'SELECT done FROM mp_updates WHERE id=501'), 1);
  assert.equal(await one(db, 'SELECT payload FROM mp_updates WHERE id=501'), null, 'the replay copy is removed once handled');
  await handlePlannerUpdate(helpMessage(503), { db, api, now: T0 + 7 * MIN });
  assert.equal(api.thanks(), 1, 'a later repeat does not thank twice');
});

test('a payment whose handling failed is finished by the next update at once, without waiting for the claim to expire', async () => {
  const db = await setupDb();
  const api = makeApi();
  const run = db.run;
  let failed = false;
  db.run = async (sql, p) => {
    if (!failed && /INSERT OR IGNORE INTO mp_payments/.test(sql)) { failed = true; throw new Error('disk I/O error'); }
    return run(sql, p);
  };
  await assert.rejects(handlePlannerUpdate(pay(601, 'chY'), { db, api, now: T0 }), /disk I\/O/);
  assert.equal(api.thanks(), 0);
  await handlePlannerUpdate(helpMessage(602), { db, api, now: T0 + 1000 });
  assert.equal(api.thanks(), 1, 'the failed payment is handled one second later');
});

test('two recoveries at the same moment finish the payment once', async () => {
  const db = await setupDb();
  handlePlannerUpdate(pay(701, 'chW'), { db, api: makeApi({ hang: true }), now: T0 });
  await tick();
  const api = makeApi();
  await Promise.all([
    handlePlannerUpdate(helpMessage(702), { db, api, now: T0 + 6 * MIN }),
    handlePlannerUpdate(helpMessage(703), { db, api, now: T0 + 6 * MIN }),
  ]);
  assert.equal(api.thanks(), 1);
});

test('the replay copy keeps no name, username or message text', async () => {
  const db = await setupDb();
  handlePlannerUpdate(pay(801, 'chV', { firstName: 'Ana', username: 'ana_name' }), { db, api: makeApi({ hang: true }), now: T0 });
  await tick();
  const payload = await one(db, 'SELECT payload FROM mp_updates WHERE id=801');
  assert.ok(payload, 'the replay copy exists while the payment is unfinished');
  assert.doesNotMatch(payload, /Ana|ana_name/);
  assert.match(payload, /chV/, 'it keeps what the payment handling needs');
});

test('ordinary messages leave no replay copy, and a failed one is released as before', async () => {
  const db = await setupDb();
  const api = makeApi();
  const send = api.sendMessage;
  let failOnce = true;
  api.sendMessage = async p => { if (failOnce && p.chat_id === 9) { failOnce = false; throw new Error('network down'); } return send(p); };
  await assert.rejects(handlePlannerUpdate(helpMessage(901), { db, api, now: T0 }), /network down/);
  assert.equal(await one(db, 'SELECT COUNT(*) FROM mp_updates WHERE id=901'), 0, 'the claim of an ordinary message is removed');
  await handlePlannerUpdate(helpMessage(901), { db, api, now: T0 + 1 });
  assert.equal(api.calls.filter(([m, p]) => m === 'sendMessage' && p.chat_id === 9).length, 1, 'the retry was handled and answered once');
});

test('a corrupt replay copy is counted as failed and does not stop the other payments', async () => {
  const db = await setupDb();
  await db.run("INSERT INTO mp_updates(id,token,at,done,payload) VALUES(1001,'',0,0,'{not json')", {});
  handlePlannerUpdate(pay(1002, 'chU'), { db, api: makeApi({ hang: true }), now: T0 });
  await tick();
  const api = makeApi();
  const report = await recoverUnfinishedPayments({ db, api, now: T0 + 6 * MIN });
  assert.equal(report.failed, 1);
  assert.equal(report.recovered, 1);
  assert.equal(api.thanks(), 1);
  assert.equal(await one(db, 'SELECT done FROM mp_updates WHERE id=1002'), 1);
});

test('an unfinished payment survives the seven-day clean-up, a finished one is removed', async () => {
  const db = await setupDb();
  handlePlannerUpdate(pay(1101, 'chT'), { db, api: makeApi({ hang: true }), now: T0 });
  await tick();
  await handlePlannerUpdate(pay(1102, 'chS', { uid: 6 }), { db, api: makeApi(), now: T0 });
  const eightDays = T0 + 8 * 24 * 60 * MIN;
  await pruneGuardRows(db, eightDays);
  assert.equal(await one(db, 'SELECT COUNT(*) FROM mp_updates WHERE id=1101'), 1, 'the unfinished payment is kept');
  assert.equal(await one(db, 'SELECT COUNT(*) FROM mp_updates WHERE id=1102'), 0, 'the finished one is removed');
  const api = makeApi();
  await recoverUnfinishedPayments({ db, api, now: eightDays });
  assert.equal(api.thanks(), 1, 'and it is still finished after the clean-up');
  assert.ok(STALE_CLAIM > 0);
});
