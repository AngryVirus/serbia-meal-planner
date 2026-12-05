import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleOwnerBroadcast, offerNoAds, answerCheckout, paymentDone, refundNoAds, ensureBroadcastTables, hasNoAds, NO_ADS_PRICE } from '../tgcloud/lib/broadcast.js';
import { MONETIZATION_OPEN } from '../tgcloud/lib/config.js';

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
function makeApi() {
  const calls = [];
  let n = 1;
  return {
    calls,
    count: name => calls.filter(([m]) => m === name).length,
    to: id => calls.filter(([m, p]) => m === 'sendMessage' && p.chat_id === id).map(([, p]) => p.text || ''),
    alerts: () => calls.filter(([m]) => m === 'answerCallbackQuery').map(([, p]) => p.text || ''),
    sendMessage: async p => { calls.push(['sendMessage', p]); return { message_id: n++ }; },
    editMessageText: async p => { calls.push(['editMessageText', p]); return true; },
    answerCallbackQuery: async p => { calls.push(['answerCallbackQuery', p]); return true; },
    sendInvoice: async p => { calls.push(['sendInvoice', p]); return true; },
    answerPreCheckoutQuery: async p => { calls.push(['answerPreCheckoutQuery', p]); return true; },
    refundStarPayment: async p => { calls.push(['refundStarPayment', p]); return true; },
  };
}
const adCall = (db, state) => ({ id: 'cb', data: 'b1' + state, message: { message_id: 5 } });

test('the switch is off: no new advertising and no new no-ads sales until the owner turns it on', () => {
  assert.equal(MONETIZATION_OPEN, false);
});

test('while the switch is off, /ad is refused and no ad draft is created', async () => {
  const db = makeDb(); const api = makeApi();
  await ensureBroadcastTables(db);
  await handleOwnerBroadcast({ db, api, msg: { message_id: 1, text: '/ad' }, ownerId: OWNER, open: false });
  assert.match(api.to(OWNER)[0], /Реклама сейчас не отправляется/);
  assert.equal(await db.get("SELECT COUNT(*) AS n FROM mp_posts WHERE kind='ad'", {}).then(r => r.n), 0);
});

test('while the switch is off, a drafted ad cannot be confirmed or sent', async () => {
  const db = makeDb(); const api = makeApi();
  await ensureBroadcastTables(db);
  await db.run("INSERT INTO mp_posts(id,kind,src,created,body,state) VALUES(1,'ad',1,1,'\"hi\"','draft')", {});
  await handleOwnerBroadcast({ db, api, cb: adCall(db, 's'), ownerId: OWNER, open: false });
  await handleOwnerBroadcast({ db, api, cb: adCall(db, 'y'), ownerId: OWNER, open: false });
  assert.equal(await db.get('SELECT state FROM mp_posts WHERE id=1', {}).then(r => r.state), 'draft', 'nothing was sent');
  assert.equal(api.count('sendMessage'), 0, 'no message went to the audience or the owner');
  assert.ok(api.calls.some(([m, p]) => m === 'editMessageText' && /не отправляется/.test(p.text)));
});

test('while the switch is off, the no-ads button does not issue a new invoice', async () => {
  const db = makeDb(); const api = makeApi();
  await ensureBroadcastTables(db);
  await offerNoAds({ db, api, cb: { id: 'c1', data: 'na1' }, uid: 5, open: false });
  assert.equal(api.count('sendInvoice'), 0);
  assert.match(api.alerts()[0], /пока недоступна/);
});

test('with the switch on, the no-ads button still issues the invoice (the code path is kept)', async () => {
  const db = makeDb(); const api = makeApi();
  await ensureBroadcastTables(db);
  await offerNoAds({ db, api, cb: { id: 'c1', data: 'na1' }, uid: 5, open: true });
  assert.equal(api.count('sendInvoice'), 1);
});

test('an invoice issued before the switch was turned off is still accepted and settled', async () => {
  const db = makeDb(); const api = makeApi();
  await ensureBroadcastTables(db);
  await offerNoAds({ db, api, cb: { id: 'c1', data: 'na1' }, uid: 5, open: true });
  const payload = api.calls.find(([m]) => m === 'sendInvoice')[1].payload;
  await answerCheckout({ db, api, query: { id: 'pq1', from: { id: 5 }, currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: payload } });
  const answer = api.calls.find(([m]) => m === 'answerPreCheckoutQuery')[1];
  assert.equal(answer.ok, true);
  await paymentDone({ db, api, msg: { successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: payload, telegram_payment_charge_id: 'chOld' } }, uid: 5, ownerId: OWNER, now: 1000 });
  assert.equal(await hasNoAds(db, 5), true, 'the paid no-ads obligation stands');
});

test('people who already paid keep ads off, and the owner can still refund a payment', async () => {
  const db = makeDb(); const api = makeApi();
  await ensureBroadcastTables(db);
  await offerNoAds({ db, api, cb: { id: 'c1', data: 'na1' }, uid: 5, open: true });
  const payload = api.calls.find(([m]) => m === 'sendInvoice')[1].payload;
  await paymentDone({ db, api, msg: { successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: payload, telegram_payment_charge_id: 'chPaid' } }, uid: 5, ownerId: OWNER, now: 1000 });
  assert.equal(await hasNoAds(db, 5), true);
  const ref = await db.get('SELECT ref_id AS r FROM mp_payments WHERE charge=:c', { ':c': 'chPaid' });
  await refundNoAds({ db, api, cb: { id: 'r1', data: 'ro' + ref.r, message: { message_id: 9 } }, ownerId: OWNER });
  assert.equal(api.count('refundStarPayment'), 1, 'refunds still work while the switch is off');
});
