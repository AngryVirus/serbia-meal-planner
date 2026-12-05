import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { paymentDone, refundNoAds, hasNoAds, ensureBroadcastTables, NO_ADS_PRICE } from '../tgcloud/lib/broadcast.js';

const OWNER = 340780041;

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

// Records what the bot sent and lets a test make the Telegram refund fail in a chosen way.
function makeApi({ refund = async () => true } = {}) {
  const calls = [];
  let n = 1;
  const api = {
    calls,
    refundCalls: () => calls.filter(([m]) => m === 'refundStarPayment').length,
    sentTo: id => calls.filter(([m, p]) => m === 'sendMessage' && p.chat_id === id).map(([, p]) => p),
    alerts: () => calls.filter(([m]) => m === 'answerCallbackQuery').map(([, p]) => p.text),
    failNextOwnerSend: false,
  };
  api.refundStarPayment = async p => { calls.push(['refundStarPayment', p]); return refund(p); };
  api.sendMessage = async p => {
    calls.push(['sendMessage', p]);
    if (api.failNextOwnerSend && p.chat_id === OWNER) { api.failNextOwnerSend = false; throw new Error('network down'); }
    return { message_id: n++ };
  };
  api.answerCallbackQuery = async p => { calls.push(['answerCallbackQuery', p]); return true; };
  api.editMessageReplyMarkup = async p => { calls.push(['editMessageReplyMarkup', p]); return true; };
  return api;
}

const payMsg = (uid, charge, payload = 'noads:1:abcdef12') => ({ successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: payload, telegram_payment_charge_id: charge } });
const refundTap = (data, id = 'cb') => ({ id, data, message: { message_id: 9 } });
async function refIdOf(db, charge) { return (await db.get('SELECT ref_id AS r FROM mp_payments WHERE charge=:c', { ':c': charge })).r; }

// A person with two valid payments: the first gives "no ads", the second is a repeat.
async function twoPayments(db, api) {
  await paymentDone({ db, api, msg: payMsg(5, 'chA'), uid: 5, ownerId: OWNER, now: 1000 });
  await paymentDone({ db, api, msg: payMsg(5, 'chB'), uid: 5, ownerId: OWNER, now: 2000 });
  return { a: await refIdOf(db, 'chA'), b: await refIdOf(db, 'chB') };
}

test('old buttons (rf<uid>, rp<row>) are refused and refund nothing', async () => {
  const db = makeDb(); const api = makeApi();
  await ensureBroadcastTables(db);
  await twoPayments(db, api);
  await refundNoAds({ db, api, cb: refundTap('rf5'), ownerId: OWNER });
  await refundNoAds({ db, api, cb: refundTap('rp2'), ownerId: OWNER });
  assert.equal(api.refundCalls(), 0);
  assert.match(api.alerts()[0], /устарела/);
});

test('a button is tied to its payment: after the row is deleted, its number is not reused for another payment', async () => {
  const db = makeDb(); const api = makeApi();
  await paymentDone({ db, api, msg: payMsg(5, 'chA'), uid: 5, ownerId: OWNER, now: 1000 });
  const oldButton = await refIdOf(db, 'chA');
  // Delete the first payment's row (the row number is now free), then record a new payment.
  await db.run("DELETE FROM mp_payments WHERE charge='chA'", {});
  await paymentDone({ db, api, msg: payMsg(6, 'chC'), uid: 6, ownerId: OWNER, now: 3000 });
  const newRef = await refIdOf(db, 'chC');
  assert.notEqual(oldButton, newRef, 'the new payment never gets the old button id');
  await refundNoAds({ db, api, cb: refundTap(`ro${oldButton}`), ownerId: OWNER });
  assert.equal(api.refundCalls(), 0, 'the deleted payment cannot be refunded by its old button');
  assert.match(api.alerts().at(-1), /не найдена/);
  assert.equal((await db.get("SELECT refunded AS r FROM mp_payments WHERE charge='chC'", {})).r, 0, 'the other person\'s payment is untouched');
});

test('Telegram refuses the refund: nothing is returned and the message says Telegram refused', async () => {
  const db = makeDb();
  const api = makeApi({ refund: async () => { throw Object.assign(new Error('Bad Request'), { description: 'CHARGE_NOT_FOUND' }); } });
  const { b } = await twoPayments(db, api);
  await refundNoAds({ db, api, cb: refundTap(`ro${b}`), ownerId: OWNER });
  assert.match(api.alerts().at(-1), /Telegram отклонил возврат: CHARGE_NOT_FOUND/);
  assert.equal((await db.get("SELECT refund_state AS s FROM mp_payments WHERE charge='chB'", {})).s, 'none', 'a refused refund can be tried again');
});

test('no answer from Telegram: the outcome is unknown, the message does not say Telegram refused, and a retry is allowed', async () => {
  const db = makeDb();
  let attempts = 0;
  const api = makeApi({ refund: async () => { attempts++; if (attempts === 1) throw new Error('socket hang up'); return true; } });
  const { b } = await twoPayments(db, api);
  await refundNoAds({ db, api, cb: refundTap(`ro${b}`), ownerId: OWNER });
  assert.match(api.alerts().at(-1), /результат неизвестен/);
  assert.doesNotMatch(api.alerts().at(-1), /отклонил/);
  assert.equal((await db.get("SELECT refund_state AS s FROM mp_payments WHERE charge='chB'", {})).s, 'unknown');
  await refundNoAds({ db, api, cb: refundTap(`ro${b}`, 'cb2'), ownerId: OWNER });
  assert.equal(attempts, 2, 'the owner can retry');
  assert.equal((await db.get("SELECT refunded AS r FROM mp_payments WHERE charge='chB'", {})).r, 1);
});

test('the database fails right after Telegram returned the Stars: the refund is not lost, retry does not refund twice', async () => {
  const db = makeDb();
  const api = makeApi();
  const { b } = await twoPayments(db, api);
  const realRun = db.run;
  let failOnce = true;
  db.run = async (sql, p) => {
    if (failOnce && /SET refunded=1, refund_state='done'/.test(sql)) { failOnce = false; throw new Error('disk I/O error'); }
    return realRun(sql, p);
  };
  await refundNoAds({ db, api, cb: refundTap(`ro${b}`), ownerId: OWNER });
  assert.equal(api.refundCalls(), 1, 'Telegram returned the Stars once');
  assert.match(api.alerts().at(-1), /возвращены Telegram, но запись в базе не обновилась/);
  assert.doesNotMatch(api.alerts().at(-1), /отклонил/, 'an error of the database is not reported as a Telegram refusal');
  assert.equal((await db.get("SELECT refund_state AS s FROM mp_payments WHERE charge='chB'", {})).s, 'telegram_done');
  await refundNoAds({ db, api, cb: refundTap(`ro${b}`, 'cb2'), ownerId: OWNER });
  assert.equal(api.refundCalls(), 1, 'the retry does not call Telegram again');
  assert.equal((await db.get("SELECT refunded AS r FROM mp_payments WHERE charge='chB'", {})).r, 1, 'the retry finishes the record');
});

test('two taps at the same time: only one refund reaches Telegram', async () => {
  const db = makeDb();
  let release;
  const gate = new Promise(r => { release = r; });
  const api = makeApi({ refund: async () => { await gate; return true; } });
  const { b } = await twoPayments(db, api);
  const first = refundNoAds({ db, api, cb: refundTap(`ro${b}`, 'a'), ownerId: OWNER });
  const second = refundNoAds({ db, api, cb: refundTap(`ro${b}`, 'b'), ownerId: OWNER });
  await second;
  release();
  await first;
  assert.equal(api.refundCalls(), 1);
  assert.ok(api.alerts().some(t => /уже выполняется/.test(t)), 'the second tap is told the refund is in progress');
});

test('refunding the active payment keeps "no ads" on while the repeat payment is still valid', async () => {
  const db = makeDb(); const api = makeApi();
  const { a } = await twoPayments(db, api);
  await refundNoAds({ db, api, cb: refundTap(`ro${a}`), ownerId: OWNER });
  assert.equal(await hasNoAds(db, 5), true, 'the other valid payment keeps the ads off');
});

test('an owner notice whose send failed is sent again on the next delivery of the payment', async () => {
  const db = makeDb(); const api = makeApi();
  await paymentDone({ db, api, msg: payMsg(5, 'chA'), uid: 5, ownerId: OWNER, now: 1000 });
  api.failNextOwnerSend = true;
  await assert.rejects(paymentDone({ db, api, msg: payMsg(5, 'chB'), uid: 5, ownerId: OWNER, now: 2000 }), /network down/);
  const before = api.sentTo(OWNER).length;
  await paymentDone({ db, api, msg: payMsg(5, 'chB'), uid: 5, ownerId: OWNER, now: 2000 });
  assert.equal(api.sentTo(OWNER).length, before + 1, 'the owner notice is sent on the retry');
  assert.match(api.sentTo(OWNER).at(-1).text, /Повторная оплата/);
});

test('a repeated delivery of a payment that was already handled sends nothing new', async () => {
  const db = makeDb(); const api = makeApi();
  await paymentDone({ db, api, msg: payMsg(5, 'chA'), uid: 5, ownerId: OWNER, now: 1000 });
  const sent = api.calls.filter(([m]) => m === 'sendMessage').length;
  await paymentDone({ db, api, msg: payMsg(5, 'chA'), uid: 5, ownerId: OWNER, now: 1000 });
  assert.equal(api.calls.filter(([m]) => m === 'sendMessage').length, sent, 'no second thank-you and no owner notice');
});
