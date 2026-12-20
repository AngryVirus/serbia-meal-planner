import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { paymentDone, refundNoAds, ensureBroadcastTables, NO_ADS_PRICE } from '../tgcloud/lib/broadcast.js';

const OWNER = 340780041;

function makeDb() {
  const connection = new DatabaseSync(':memory:');
  const bind = (p = {}) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    async run(sql, p) { connection.prepare(sql).run(bind(p)); return {}; },
    async get(sql, p) { return connection.prepare(sql).get(bind(p)); },
    async all(sql, p) { return connection.prepare(sql).all(bind(p)); },
  };
}

test('a refusal after an unknown refund keeps the payment unknown, not "nothing returned"', async () => {
  const db = makeDb();
  const refundCalls = [];
  const alerts = [];
  const api = {
    refundStarPayment: async p => {
      refundCalls.push(p);
      // First request: no answer from Telegram. Second: Telegram refuses it.
      if (refundCalls.length === 1) throw new Error('socket hang up');
      throw Object.assign(new Error('refused'), { description: 'Bad Request: charge already refunded' });
    },
    sendMessage: async () => ({ message_id: 1 }),
    answerCallbackQuery: async p => { alerts.push(p.text); return true; },
    editMessageReplyMarkup: async () => true,
  };
  await ensureBroadcastTables(db);
  const msg = { successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: 'noads:1:abcdef12', telegram_payment_charge_id: 'chA' } };
  await paymentDone({ db, api, msg, uid: 5, ownerId: OWNER, now: 1000 });
  const ref = (await db.get('SELECT ref_id AS r FROM mp_payments WHERE charge=:c', { ':c': 'chA' })).r;
  const tap = id => ({ id, data: 'ro' + ref, message: { message_id: 9 } });
  const record = async () => ({ ...(await db.get('SELECT refund_state AS s, refunded AS r FROM mp_payments WHERE ref_id=:o', { ':o': ref })) });

  await refundNoAds({ db, api, cb: tap('c1'), ownerId: OWNER, now: 2000 });
  assert.deepEqual(await record(), { s: 'unknown', r: 0 });

  await refundNoAds({ db, api, cb: tap('c2'), ownerId: OWNER, now: 3000 });
  assert.equal(refundCalls.length, 2);
  assert.deepEqual(await record(), { s: 'unknown', r: 0 }, 'Stars may have come back with the first request');
  assert.match(alerts.at(-1), /могли вернуться раньше/);
});

test('a refusal with no earlier unknown result still records nothing returned', async () => {
  const db = makeDb();
  const api = {
    refundStarPayment: async () => { throw Object.assign(new Error('refused'), { description: 'Bad Request: charge not found' }); },
    sendMessage: async () => ({ message_id: 1 }),
    answerCallbackQuery: async () => true,
    editMessageReplyMarkup: async () => true,
  };
  await ensureBroadcastTables(db);
  const msg = { successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: 'noads:1:abcdef12', telegram_payment_charge_id: 'chB' } };
  await paymentDone({ db, api, msg, uid: 6, ownerId: OWNER, now: 1000 });
  const ref = (await db.get('SELECT ref_id AS r FROM mp_payments WHERE charge=:c', { ':c': 'chB' })).r;
  await refundNoAds({ db, api, cb: { id: 'c1', data: 'ro' + ref, message: { message_id: 9 } }, ownerId: OWNER, now: 2000 });
  const row = await db.get('SELECT refund_state AS s, refunded AS r FROM mp_payments WHERE ref_id=:o', { ':o': ref });
  assert.deepEqual({ ...row }, { s: 'none', r: 0 });
});
