import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handlePlannerUpdate, OWNER_ID } from '../tgcloud/lib/planner-bot.js';
import { parseButton, sendBatch, NO_ADS, NO_ADS_PRICE, postsReport, decorate, answerCheckout } from '../tgcloud/lib/broadcast.js';
import { usageStats } from '../tgcloud/lib/stats.js';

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
  assert.deepEqual([invoice.chat_id, invoice.currency, invoice.prices[0].amount, invoice.payload], [5, 'XTR', NO_ADS_PRICE, 'noads:1']);
  assert.equal((await usageStats(db)).adsOff, 0);
  await answerCheckout({ api, query: { id: 'q1', currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: 'noads:1' } });
  assert.equal(api.last('answerPreCheckoutQuery').ok, true);
  await answerCheckout({ api, query: { id: 'q2', currency: 'XTR', total_amount: 1, invoice_payload: 'noads:1' } });
  assert.equal(api.last('answerPreCheckoutQuery').ok, false);
  const paid = { message: { message_id: 30, chat: { id: 5, type: 'private' }, from: { id: 5 }, successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: 'noads:1', telegram_payment_charge_id: 'ch1' } } };
  await handlePlannerUpdate(paid, { db, api });
  await handlePlannerUpdate(paid, { db, api });
  assert.match(api.last('sendMessage').text, /Реклама отключена/);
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
  await handlePlannerUpdate({ message: { message_id: 31, chat: { id: 7, type: 'private' }, from: { id: 7 }, successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: 'noads:1', telegram_payment_charge_id: 'ch7' } } }, { db, api });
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

test('/paysupport reaches the owner, who can refund', async () => {
  const db = fakeDb(), api = fakeApi();
  await handlePlannerUpdate({ message: { message_id: 31, chat: { id: 7, type: 'private' }, from: { id: 7 }, successful_payment: { currency: 'XTR', total_amount: NO_ADS_PRICE, invoice_payload: 'noads:0', telegram_payment_charge_id: 'ch7' } } }, { db, api });
  await handlePlannerUpdate(msg(7, '/paysupport'), { db, api });
  assert.match(api.last('sendMessage').text, /одним сообщением после команды/);
  await handlePlannerUpdate(msg(7, '/paysupport реклама всё равно приходит'), { db, api });
  const toOwner = api.calls.filter(([m, p]) => m === 'sendMessage' && p.chat_id === OWNER_ID).at(-1)[1];
  assert.match(toOwner.text, /реклама всё равно приходит/);
  assert.equal(toOwner.reply_markup.inline_keyboard[0][0].callback_data, 'rf7');
  await handlePlannerUpdate(tap(5, 'rf7'), { db, api });
  assert.equal(api.calls.filter(([m]) => m === 'refundStarPayment').length, 0, 'only the owner can refund');
  await handlePlannerUpdate(tap(OWNER_ID, 'rf7'), { db, api });
  assert.deepEqual(api.last('refundStarPayment'), { user_id: 7, telegram_payment_charge_id: 'ch7' });
  const stats = await usageStats(db);
  assert.deepEqual([stats.adsOff, stats.stars], [0, 0]);
});
