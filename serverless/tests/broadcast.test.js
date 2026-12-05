import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handlePlannerUpdate as handleWithSwitch, OWNER_ID } from '../tgcloud/lib/planner-bot.js';
import { parseButton, sendBatch, NO_ADS, NO_ADS_PRICE, postsReport, decorate, answerCheckout, pruneOldClicks, prunePayments, ensureBroadcastTables } from '../tgcloud/lib/broadcast.js';
import { usageStats } from '../tgcloud/lib/stats.js';

// These tests cover advertising and paid "no ads" as they work when the switch is on
// (config.js). The switch-off behaviour is tested in monetization-switch.test.js.
const handlePlannerUpdate = (update, opts = {}) => handleWithSwitch(update, { open: true, ...opts });

function fakeDb() {
  const connection = new DatabaseSync(':memory:');
  const bind = (params = {}) => Object.fromEntries(Object.entries(params).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    async run(sql, params) { connection.prepare(sql).run(bind(params)); return {}; },
    async get(sql, params) { return connection.prepare(sql).get(bind(params)); },
    async all(sql, params) { return connection.prepare(sql).all(bind(params)); },
  };
}
function fakeApi({ blocked = [] } = {}) {
  const calls = [];
  let next = 100;
  const api = {
    calls,
    // Posts delivered to users: text posts are sent anew with entities, media posts are copied.
    copies: () => calls.filter(([m, p]) => p.chat_id !== OWNER_ID && (m === 'copyMessage' || (m === 'sendMessage' && p.entities))).map(([, p]) => p),
    last: name => calls.filter(([m]) => m === name).at(-1)?.[1],
  };
  for (const m of ['answerCallbackQuery', 'editMessageText', 'editMessageReplyMarkup', 'sendInvoice', 'answerPreCheckoutQuery', 'refundStarPayment']) api[m] = async p => { calls.push([m, p]); return { message_id: next++ }; };
  for (const m of ['sendMessage', 'copyMessage']) api[m] = async p => {
    calls.push([m, p]);
    if (blocked.includes(p.chat_id) && (m === 'copyMessage' || p.entities)) { const e = Error('Forbidden: bot was blocked by the user'); e.code = 403; throw e; }
    return { message_id: next++ };
  };
  return api;
}
const msg = (uid, text, id = 10) => ({ message: { message_id: id, chat: { id: uid, type: 'private' }, from: { id: uid }, text } });
const tap = (uid, data, extra = {}) => ({ callback_query: { id: 'c', from: { id: uid }, data, message: { message_id: 77, chat: { id: uid, type: 'private' }, ...extra } } });
const buttons = p => (p?.reply_markup?.inline_keyboard || []).flat();
const press = (api, label) => buttons(api.last('sendMessage')).concat(buttons(api.last('editMessageText'))).find(b => b.text.includes(label))?.callback_data;

async function users(db, api, ids) { for (const id of ids) await handlePlannerUpdate(msg(id, '/start'), { db, api }); }

test('only the owner can start a broadcast', async () => {
  const db = fakeDb(), api = fakeApi();
  await handlePlannerUpdate(msg(5, '/post'), { db, api });
  assert.match(api.last('sendMessage').text, /План питания/);
  await handlePlannerUpdate(msg(5, 'hello'), { db, api });
  assert.equal(api.copies().length, 0);
});

test('owner announcement: preview, button, confirm, send to everyone once', async () => {
  const db = fakeDb(), api = fakeApi({ blocked: [6] });
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  assert.match(api.last('sendMessage').text, /Пришлите сообщение/);
  await handlePlannerUpdate(msg(OWNER_ID, '<b>news</b>', 50), { db, api });
  const preview = api.calls.filter(([m, p]) => m === 'sendMessage' && p.entities).at(-1)[1];
  assert.equal(preview.chat_id, OWNER_ID);
  assert.equal(preview.text, '📢 Объявление\n<b>news</b>');
  assert.match(api.last('sendMessage').text, /Получат: <b>3<\/b>/);

  await handlePlannerUpdate(tap(OWNER_ID, press(api, 'Добавить кнопку')), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'Открыть сайт | https://example.com/x', 51), { db, api });
  assert.deepEqual(api.calls.filter(([m, p]) => m === 'sendMessage' && p.entities).at(-1)[1].reply_markup.inline_keyboard[0][0], { text: 'Открыть сайт', callback_data: 'l1' });

  await handlePlannerUpdate(tap(OWNER_ID, press(api, 'Отправить')), { db, api });
  assert.match(api.last('editMessageText').text, /Точно отправить/);
  assert.equal(api.copies().length, 0, 'nothing is sent before the second confirmation');
  await handlePlannerUpdate(tap(OWNER_ID, press(api, 'Да, отправить')), { db, api });
  assert.deepEqual(api.copies().map(p => p.chat_id), [5, 6, 7]);
  assert(api.copies().every(p => p.text.startsWith('📢 Объявление\n') && p.entities.some(e => e.type === 'blockquote') && p.reply_markup.inline_keyboard.length === 1));
  const done = api.last('editMessageText').text;
  assert.match(done, /отправлено/);
  assert.match(done, /Доставлено: <b>2<\/b>/);
  assert.match(done, /Заблокировали бота: 1/);

  // A second tap on the old confirm button sends nothing again.
  await handlePlannerUpdate(tap(OWNER_ID, 'b1y'), { db, api });
  assert.equal(api.copies().length, 3);

  // The next post skips the person who blocked the bot, until they come back.
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'second', 60), { db, api });
  assert.match(api.last('sendMessage').text, /Получат: <b>2<\/b>/);
  await handlePlannerUpdate(msg(6, '/start'), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b2p'), { db, api });
  assert.match(api.last('editMessageText').text, /Получат: <b>3<\/b>/);
});

test('ads carry a paid opt-out button and skip people who paid', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6]);
  await handlePlannerUpdate(msg(OWNER_ID, '/ad'), { db, api });
  assert.match(api.last('sendMessage').text, /Отключить рекламу» за/);
  await handlePlannerUpdate(msg(OWNER_ID, 'buy', 70), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1y'), { db, api });
  assert.equal(api.copies().length, 0, 'a draft cannot skip the confirmation step');
  await handlePlannerUpdate(tap(OWNER_ID, 'b1s'), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1y'), { db, api });
  assert.deepEqual(api.copies().map(p => p.chat_id), [5, 6]);
  assert.equal(api.copies()[0].reply_markup.inline_keyboard.at(-1)[0].callback_data, NO_ADS + '1');

  assert.equal(api.copies()[0].text, '🛍 Реклама\nbuy');
  assert.match(api.copies()[0].reply_markup.inline_keyboard.at(-1)[0].text, new RegExp(`${NO_ADS_PRICE} ⭐`));

  // The button sends an invoice in Stars; nothing changes until the payment goes through.
  await handlePlannerUpdate(tap(5, NO_ADS + '1', { reply_markup: api.copies()[0].reply_markup }), { db, api });
  const invoice = api.last('sendInvoice');
  assert.deepEqual([invoice.chat_id, invoice.currency, invoice.prices[0].amount], [5, 'XTR', NO_ADS_PRICE]);
  assert.match(invoice.payload, /^noads:1:[a-z0-9]{6,24}$/, 'the payload names the post and this invoice');
  assert.equal((await usageStats(db)).adsOff, 0);
  const checkout = (extra = {}) => ({ id: 'q', from: { id: 5 }, currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: invoice.payload, ...extra });
  await answerCheckout({ db, api, query: checkout() });
  assert.equal(api.last('answerPreCheckoutQuery').ok, true);
  await answerCheckout({ db, api, query: checkout({ total_amount: 1 }) });
  assert.equal(api.last('answerPreCheckoutQuery').ok, false, 'wrong amount');
  await answerCheckout({ db, api, query: checkout({ currency: 'USD' }) });
  assert.equal(api.last('answerPreCheckoutQuery').ok, false, 'wrong currency');
  await answerCheckout({ db, api, query: checkout({ invoice_payload: 'noads:1' }) });
  assert.equal(api.last('answerPreCheckoutQuery').ok, false, 'an invoice without the nonce is not accepted');
  await answerCheckout({ db, api, query: checkout({ from: { id: 6 } }) });
  assert.equal(api.last('answerPreCheckoutQuery').ok, false, 'someone else cannot pay this invoice');
  const paid = { message: { message_id: 30, chat: { id: 5, type: 'private' }, from: { id: 5 }, successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: invoice.payload, telegram_payment_charge_id: 'ch1' } } };
  await handlePlannerUpdate(paid, { db, api });
  await handlePlannerUpdate(paid, { db, api });
  assert.equal(api.calls.filter(([m, p]) => m === 'sendMessage' && p.chat_id === 5 && /Реклама отключена/.test(p.text)).length, 1, 'thanked once');
  const stats = await usageStats(db);
  assert.deepEqual([stats.adsOff, stats.stars], [1, NO_ADS_PRICE], 'a repeated update does not count the payment twice');
  // Pressing the button again does not ask to pay twice.
  await handlePlannerUpdate(tap(5, NO_ADS + '1'), { db, api });
  assert.match(api.last('answerCallbackQuery').text, /уже отключена/);
  assert.equal(api.calls.filter(([m]) => m === 'sendInvoice').length, 1);

  await handlePlannerUpdate(msg(OWNER_ID, '/ad'), { db, api });
  assert.match(api.last('sendMessage').text, /Последняя реклама была сегодня/);
  await handlePlannerUpdate(msg(OWNER_ID, 'buy again', 71), { db, api });
  assert.match(api.last('sendMessage').text, /Получат: <b>1<\/b>/);
  // Announcements still reach the person who turned ads off.
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'news', 72), { db, api });
  assert.match(api.last('sendMessage').text, /Получат: <b>2<\/b>/);
});

test('big audiences go in parts without duplicates', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7, 8, 9]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const first = await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, batch: 2, gap: 0 });
  assert.equal(first.left, 3);
  const again = await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, batch: 2, gap: 0 });
  assert.equal(again.left, 1);
  await handlePlannerUpdate(tap(OWNER_ID, 'b1c'), { db, api });
  assert.deepEqual(api.copies().map(p => p.chat_id), [5, 6, 7, 8, 9]);
  assert.match(api.last('editMessageText').text, /Доставлено: <b>5<\/b>/);
});

test('a Telegram request that never answers is timed out and the batch goes on', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const send = api.sendMessage;
  api.sendMessage = p => (p.chat_id === 6 && p.entities ? new Promise(() => {}) : send(p));
  const r = await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, gap: 0, timeoutMs: 20 });
  assert.deepEqual([r.post.sent, r.post.failed, r.left], [2, 1, 0]);
  assert.equal(r.post.state, 'done');
});

test('the owner sees how many people did not get a post, and why, without names', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const send = api.sendMessage;
  api.sendMessage = p => {
    if (p.chat_id === 6 && p.entities) { const e = Error('Internal'); e.code = 500; throw e; }
    return send(p);
  };
  await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, gap: 0 });
  const report = await postsReport(db);
  assert.match(report, /Не дошло: 1 \(error 500\)/);
  assert.doesNotMatch(report, /\b6\b/);
});

test('a runtime without timers still sends the whole batch', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const timer = globalThis.setTimeout;
  globalThis.setTimeout = undefined;
  try {
    const r = await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, gap: 40 });
    assert.deepEqual([r.post.sent, r.left, r.post.state], [3, 0, 'done']);
  } finally {
    globalThis.setTimeout = timer;
  }
});

test('a call out of time stops early and leaves the rest for the next press', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const r = await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, gap: 0, budgetMs: -1 });
  assert.deepEqual([r.post.sent, r.left, r.post.lock], [0, 3, 0]);
  assert.equal(r.post.state, 'sending');
});

test('pressing resume while a send is still running says so to the owner', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending', lock=:l WHERE id=1", { ':l': Date.now() * 1000 });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1c'), { db, api });
  assert.match(api.last('sendMessage').text, /уже отправляется/);
});

test('/posts offers a button to resume a post stuck in sending', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  await handlePlannerUpdate(msg(OWNER_ID, '/posts'), { db, api });
  assert.equal(api.last('sendMessage').reply_markup.inline_keyboard[0][0].callback_data, 'b1c');
});

test('/cancel drops the draft and sends nothing', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, '/cancel'), { db, api });
  assert.match(api.last('sendMessage').text, /Отменено/);
  await handlePlannerUpdate(msg(OWNER_ID, 'just chatting', 90), { db, api });
  assert.equal(api.calls.filter(([m]) => m === 'copyMessage').length, 0);
  assert.match(api.last('sendMessage').text, /План питания/);
});

test('button line parsing', () => {
  assert.deepEqual(parseButton('Купить | https://shop.rs/a?b=1'), { text: 'Купить', url: 'https://shop.rs/a?b=1' });
  assert.deepEqual(parseButton('Канал — t.me/somechannel'), { text: 'Канал', url: 'https://t.me/somechannel' });
  assert.equal(parseButton('no link here'), null);
  assert.equal(parseButton('Bad | javascript:alert(1)'), null);
});

test('link presses are counted once per person and the button becomes the real link', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/ad'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'sale', 50), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1k'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'Магазин | https://shop.example/x', 51), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1s'), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1y'), { db, api });
  const markup = api.copies()[0].reply_markup;
  for (const uid of [5, 5, 6]) await handlePlannerUpdate(tap(uid, 'l1', { reply_markup: markup }), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'l1', { reply_markup: markup }), { db, api });
  const swapped = api.last('editMessageReplyMarkup').reply_markup.inline_keyboard;
  assert.deepEqual(swapped[0][0], { text: 'Магазин', url: 'https://shop.example/x' });
  assert.equal(swapped[1][0].callback_data, NO_ADS + '1', 'the opt-out button stays');
  await handlePlannerUpdate(tap(7, NO_ADS + '1', { reply_markup: markup }), { db, api });
  const payload7 = api.last('sendInvoice').payload;
  await handlePlannerUpdate({ message: { message_id: 31, chat: { id: 7, type: 'private' }, from: { id: 7 }, successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: payload7, telegram_payment_charge_id: 'ch7' } } }, { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, '/posts'), { db, api });
  const report = api.last('sendMessage').text;
  assert.match(report, /Доставлено: <b>3<\/b>/);
  assert.match(report, /Нажали на кнопку «Магазин»: <b>2<\/b> \(67%\)/);
  assert.match(report, /Купили «без рекламы»: 1 \(33%\)/);
  await handlePlannerUpdate(msg(5, '/posts'), { db, api });
  assert.doesNotMatch(api.last('sendMessage').text, /Итоги/);
  assert.match(await postsReport(fakeDb()), /пока не было/);
});

test('headers: announcement text goes into a quote, ad keeps its formatting', () => {
  const news = decorate('news', { text: 'Привет 👋 мир', entities: [{ type: 'bold', offset: 0, length: 6 }, { type: 'blockquote', offset: 7, length: 6 }] });
  assert.equal(news.text, '📢 Объявление\nПривет 👋 мир');
  assert.deepEqual(news.entities[0], { type: 'bold', offset: 0, length: '📢 Объявление'.length });
  assert.deepEqual(news.entities[1], { type: 'blockquote', offset: '📢 Объявление'.length + 1, length: 'Привет 👋 мир'.length });
  assert.deepEqual(news.entities.slice(2), [{ type: 'bold', offset: '📢 Объявление'.length + 1, length: 6 }], 'a quote inside the quote is dropped');
  const ad = decorate('ad', { text: 'Скидка', entities: [{ type: 'italic', offset: 0, length: 6 }] });
  assert.equal(ad.text, '🛍 Реклама\nСкидка');
  assert.deepEqual(ad.entities.map(e => e.type), ['bold', 'italic']);
  assert.equal(ad.entities[1].offset, '🛍 Реклама'.length + 1);
  assert.equal(decorate('news', { text: '', entities: [] }).text, '📢 Объявление');
});

test('a photo post is copied with the new caption', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate({ message: { message_id: 40, chat: { id: OWNER_ID, type: 'private' }, from: { id: OWNER_ID }, photo: [{ file_id: 'x' }], caption: 'Новое' } }, { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1s'), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1y'), { db, api });
  const sent = api.copies().at(-1);
  assert.deepEqual([sent.chat_id, sent.message_id, sent.caption], [5, 40, '📢 Объявление\nНовое']);
  assert(sent.caption_entities.some(e => e.type === 'blockquote'));
});

test('too long posts are refused before the preview', async () => {
  const db = fakeDb(), api = fakeApi();
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'x'.repeat(4090), 41), { db, api });
  assert.match(api.last('sendMessage').text, /Сократите его на 8 симв/);
});

test('the owner who types /paysupport gets the help text, not the menu', async () => {
  const db = fakeDb(), api = fakeApi();
  await handlePlannerUpdate(msg(OWNER_ID, '/paysupport'), { db, api });
  assert.match(api.last('sendMessage').text, /одним сообщением после команды/);
});

test('/paysupport reaches the owner, who can refund', async () => {
  const db = fakeDb(), api = fakeApi();
  await handlePlannerUpdate({ message: { message_id: 31, chat: { id: 7, type: 'private' }, from: { id: 7 }, successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: 'noads:0', telegram_payment_charge_id: 'ch7' } } }, { db, api });
  await handlePlannerUpdate(msg(7, '/paysupport'), { db, api });
  assert.match(api.last('sendMessage').text, /одним сообщением после команды/);
  await handlePlannerUpdate(msg(7, '/paysupport реклама всё равно приходит'), { db, api });
  const toOwner = api.calls.filter(([m, p]) => m === 'sendMessage' && p.chat_id === OWNER_ID).at(-1)[1];
  assert.match(toOwner.text, /реклама всё равно приходит/);
  const button = toOwner.reply_markup.inline_keyboard[0][0].callback_data;
  assert.match(button, /^ro[0-9a-z]+$/);
  await handlePlannerUpdate(tap(5, button), { db, api });
  assert.equal(api.calls.filter(([m]) => m === 'refundStarPayment').length, 0, 'only the owner can refund');
  await handlePlannerUpdate(tap(OWNER_ID, button), { db, api });
  assert.deepEqual(api.last('refundStarPayment'), { user_id: 7, telegram_payment_charge_id: 'ch7' });
  const stats = await usageStats(db);
  assert.deepEqual([stats.adsOff, stats.stars], [0, 0]);
});

// Owner announces an ad to person 5; returns the opt-out button as person 5 sees it.
async function adToPerson5(db, api) {
  await users(db, api, [5]);
  await handlePlannerUpdate(msg(OWNER_ID, '/ad'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'buy', 70), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1s'), { db, api });
  await handlePlannerUpdate(tap(OWNER_ID, 'b1y'), { db, api });
  return api.copies()[0].reply_markup;
}
// Person 5 presses «Отключить рекламу»: the bot sends a new invoice; returns its payload.
async function pressOptOut(db, api, markup) {
  await handlePlannerUpdate(tap(5, NO_ADS + '1', { reply_markup: markup }), { db, api });
  return api.last('sendInvoice').payload;
}
const preCheckout = (payload, id) => ({ id, from: { id: 5 }, currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: payload });
const paidWith = (payload, charge, { uid = 5, amount = NO_ADS_PRICE } = {}) => ({ message: { message_id: 40, chat: { id: uid, type: 'private' }, from: { id: uid }, successful_payment: { currency: 'XTR', total_amount: amount, invoice_payload: payload, telegram_payment_charge_id: charge } } });
const sentTo = (api, uid) => api.calls.filter(([m, p]) => m === 'sendMessage' && p.chat_id === uid).at(-1)[1];

// Two invoices are open and both were accepted before the second one existed (a race).
test('two invoices paid in a race: the first payment stays, the repeat is only reported to the owner', async () => {
  const db = fakeDb(), api = fakeApi();
  const markup = await adToPerson5(db, api);
  const payloadA = await pressOptOut(db, api, markup);
  await answerCheckout({ db, api, query: preCheckout(payloadA, 'a') });
  assert.equal(api.last('answerPreCheckoutQuery').ok, true, 'the first invoice is accepted while it is the newest');
  const payloadB = await pressOptOut(db, api, markup);
  assert.notEqual(payloadA, payloadB);
  await answerCheckout({ db, api, query: preCheckout(payloadB, 'b') });
  assert.equal(api.last('answerPreCheckoutQuery').ok, true);
  await answerCheckout({ db, api, query: preCheckout(payloadA, 'a2') });
  assert.equal(api.last('answerPreCheckoutQuery').ok, false, 'once a newer invoice exists, the older one is stale');

  await handlePlannerUpdate(paidWith(payloadA, 'chA'), { db, api });
  await handlePlannerUpdate(paidWith(payloadB, 'chB'), { db, api });
  const refunds = api.calls.filter(([m]) => m === 'refundStarPayment');
  assert.equal(refunds.length, 0, 'the bot never refunds a repeat by itself');
  assert.match(sentTo(api, 5).text, /вторая оплата/);
  const toOwner = sentTo(api, OWNER_ID);
  assert.match(toOwner.text, /Автоматически ничего не возвращено/);
  assert.match(toOwner.reply_markup.inline_keyboard[0][0].callback_data, /^ro[0-9a-z]+$/, 'the owner decides with the button');
  const stats = await usageStats(db);
  assert.deepEqual([stats.adsOff, stats.stars], [1, 2 * NO_ADS_PRICE], 'the first payment keeps the ads off; the repeat is still held until the owner decides');
});

test('a repeat is refunded only when the owner presses the button', async () => {
  const db = fakeDb(), api = fakeApi();
  const markup = await adToPerson5(db, api);
  const payloadA = await pressOptOut(db, api, markup);
  await answerCheckout({ db, api, query: preCheckout(payloadA, 'a') });
  const payloadB = await pressOptOut(db, api, markup);
  await answerCheckout({ db, api, query: preCheckout(payloadB, 'b') });
  await handlePlannerUpdate(paidWith(payloadA, 'chA'), { db, api });
  await handlePlannerUpdate(paidWith(payloadB, 'chB'), { db, api });
  assert.equal(api.calls.filter(([m]) => m === 'refundStarPayment').length, 0);

  await handlePlannerUpdate(tap(OWNER_ID, sentTo(api, OWNER_ID).reply_markup.inline_keyboard[0][0].callback_data), { db, api });
  assert.deepEqual(api.last('refundStarPayment'), { user_id: 5, telegram_payment_charge_id: 'chB' }, 'the newest unrefunded payment is the repeat');
  const stats = await usageStats(db);
  assert.deepEqual([stats.adsOff, stats.stars], [1, NO_ADS_PRICE]);
});

test('the owner button refunds exactly the chosen payment, not the newest one of that person', async () => {
  const db = fakeDb(), api = fakeApi();
  const markup = await adToPerson5(db, api);
  const payloadA = await pressOptOut(db, api, markup);
  await answerCheckout({ db, api, query: preCheckout(payloadA, 'a') });
  const payloadB = await pressOptOut(db, api, markup);
  await answerCheckout({ db, api, query: preCheckout(payloadB, 'b') });
  await handlePlannerUpdate(paidWith(payloadA, 'chA'), { db, api });
  await handlePlannerUpdate(paidWith(payloadB, 'chB'), { db, api });
  const ridA = (await db.get("SELECT ref_id AS rid FROM mp_payments WHERE charge='chA'", {})).rid;
  assert.equal(sentTo(api, OWNER_ID).reply_markup.inline_keyboard[0][0].callback_data, `ro${(await db.get("SELECT ref_id AS rid FROM mp_payments WHERE charge='chB'", {})).rid}`);

  await handlePlannerUpdate(tap(OWNER_ID, `ro${ridA}`), { db, api });
  assert.deepEqual(api.last('refundStarPayment'), { user_id: 5, telegram_payment_charge_id: 'chA' }, 'the chosen payment is refunded');
  assert.equal((await db.get("SELECT refunded AS r FROM mp_payments WHERE charge='chB'", {})).r, 0, 'the other payment is untouched');
  // Pressing the same button again changes nothing.
  await handlePlannerUpdate(tap(OWNER_ID, `ro${ridA}`), { db, api });
  assert.equal(api.calls.filter(([m]) => m === 'refundStarPayment').length, 1, 'no second refund');
});

test('a repeated payment message after a refund changes nothing', async () => {
  const db = fakeDb(), api = fakeApi();
  const markup = await adToPerson5(db, api);
  const payloadA = await pressOptOut(db, api, markup);
  await answerCheckout({ db, api, query: preCheckout(payloadA, 'a') });
  await handlePlannerUpdate(paidWith(payloadA, 'chA'), { db, api });
  assert.equal((await usageStats(db)).adsOff, 1);
  const ridA = (await db.get("SELECT ref_id AS rid FROM mp_payments WHERE charge='chA'", {})).rid;
  await handlePlannerUpdate(tap(OWNER_ID, `ro${ridA}`), { db, api });
  assert.equal((await usageStats(db)).adsOff, 0, 'refunded: ads are on again');
  await handlePlannerUpdate(paidWith(payloadA, 'chA'), { db, api });
  assert.equal(api.calls.filter(([m]) => m === 'refundStarPayment').length, 1, 'no second refund');
  assert.equal((await usageStats(db)).adsOff, 0, 'a repeated message does not turn the ads off again');
});

test('a payment with the wrong amount is kept for the owner and does not turn the ads off', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5]);
  await handlePlannerUpdate(paidWith('noads:1:abcdef12', 'odd', { amount: 10 }), { db, api });
  assert.equal((await usageStats(db)).adsOff, 0);
  assert.match(sentTo(api, 5).text, /не совпала/);
  assert.match(sentTo(api, OWNER_ID).reply_markup.inline_keyboard[0][0].callback_data, /^ro[0-9a-z]+$/);
  await handlePlannerUpdate(tap(OWNER_ID, sentTo(api, OWNER_ID).reply_markup.inline_keyboard[0][0].callback_data), { db, api });
  assert.deepEqual(api.last('refundStarPayment'), { user_id: 5, telegram_payment_charge_id: 'odd' });
});

test('link presses older than 90 days are deleted, but the post keeps its count', async () => {
  const db = fakeDb();
  const DAY = 24 * 3600 * 1000, now = 200 * DAY;
  await ensureBroadcastTables(db);
  await db.run("INSERT INTO mp_posts(id,kind,src,btn_text,btn_url,state,created,sent) VALUES(1,'news',1,'Открыть','https://example.com','done',1,10)", {});
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,5,:t)', { ':t': now - 100 * DAY });
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,6,:t)', { ':t': now - 95 * DAY });
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,7,:t)', { ':t': now - 10 * DAY });
  await pruneOldClicks(db, now);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM mp_clicks', {})).n, 1, 'only the recent press keeps its person');
  assert.equal((await db.get('SELECT clicks_kept AS k FROM mp_posts WHERE id=1', {})).k, 2, 'the two old presses are kept as a count');
  assert.match(await postsReport(db, now), /Нажали на кнопку «Открыть»: <b>3<\/b>/, 'the owner still sees all three presses');
  await pruneOldClicks(db, now);
  assert.equal((await db.get('SELECT clicks_kept AS k FROM mp_posts WHERE id=1', {})).k, 2, 'running clean-up again counts nothing twice');
});

test('old returned payments are deleted; a payment that keeps ads off is kept forever', async () => {
  const db = fakeDb();
  const DAY = 24 * 3600 * 1000, now = 2000 * DAY;
  await ensureBroadcastTables(db);
  const pay = (charge, uid, at, refunded) => db.run('INSERT INTO mp_payments(charge,uid,amount,post,at,refunded,status) VALUES(:c,:u,50,0,:t,:r,\'paid\')', { ':c': charge, ':u': uid, ':t': at, ':r': refunded });
  await pay('oldRefunded', 5, now - 4 * 365 * DAY, 1);
  await pay('oldActive', 6, now - 4 * 365 * DAY, 0);
  await pay('recentRefunded', 7, now - 1 * 365 * DAY, 1);
  await prunePayments(db, now);
  const left = (await db.all('SELECT charge FROM mp_payments ORDER BY charge', {})).map(r => r.charge);
  assert.deepEqual(left, ['oldActive', 'recentRefunded']);
});

test('the lock is taken over while a send is in flight: every person still gets the post exactly once', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const T0 = 1_000_000;
  const send = api.sendMessage;
  let nested = false;
  api.sendMessage = async p => {
    const r = await send(p);
    // Worker A (started at T0) has just sent to person 5. Its lock is now stale, so worker B takes
    // over at a later time and finishes the post while A is still inside its own send.
    if (p.entities && p.chat_id === 5 && !nested) {
      nested = true;
      await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, now: T0 + 300000, gap: 0 });
    }
    return r;
  };
  await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, now: T0, gap: 0 });
  const got = api.copies().map(p => p.chat_id);
  assert.deepEqual(got, [5, 6, 7], 'each person once, in order, even though two workers ran');
  assert.equal(new Set(got).size, got.length, 'no duplicates');
});

test('a person who erased their data while the batch was running is not sent to', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const send = api.sendMessage;
  api.sendMessage = async p => {
    const r = await send(p);
    if (p.entities && p.chat_id === 5) await db.run('DELETE FROM mp_activity WHERE id=6', {});
    return r;
  };
  await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, gap: 0 });
  assert.deepEqual(api.copies().map(p => p.chat_id), [5, 7], 'the erased person 6 gets nothing');
});

test('a batch stops when another worker has taken its lock', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const send = api.sendMessage;
  api.sendMessage = async p => {
    const r = await send(p);
    if (p.entities && p.chat_id !== OWNER_ID) await db.run('UPDATE mp_posts SET lock=999 WHERE id=1', {});
    return r;
  };
  await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, gap: 0 });
  assert.deepEqual(api.copies().map(p => p.chat_id), [5], 'the batch stopped after the first person');
  assert.equal((await db.get('SELECT lock FROM mp_posts WHERE id=1', {})).lock, 999, 'the other worker keeps its lock');
});

test('Telegram asks to wait: the batch resumes at the same person, nobody skipped or doubled', async () => {
  const db = fakeDb(), api = fakeApi();
  await users(db, api, [5, 6, 7]);
  await handlePlannerUpdate(msg(OWNER_ID, '/post'), { db, api });
  await handlePlannerUpdate(msg(OWNER_ID, 'hi', 80), { db, api });
  await db.run("UPDATE mp_posts SET state='sending' WHERE id=1", {});
  const send = api.sendMessage;
  let limited = false;
  api.sendMessage = async p => {
    if (p.chat_id === 6 && p.entities && !limited) { limited = true; throw Object.assign(new Error('Too Many Requests'), { error_code: 429, parameters: { retry_after: 5 } }); }
    return send(p);
  };
  const first = await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, gap: 0 });
  assert.equal(first.limited, true);
  assert.deepEqual(api.copies().map(p => p.chat_id), [5]);
  await sendBatch({ db, api, postId: 1, ownerId: OWNER_ID, gap: 0 });
  assert.deepEqual(api.copies().map(p => p.chat_id), [5, 6, 7]);
});
