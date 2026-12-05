import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handlePlannerUpdate, MEAL_PLANNER_URL, OWNER_ID, STATS_COMMAND, PROFILE_COMMAND } from '../tgcloud/lib/planner-bot.js';
import { eraseOwnData, startErase, ERASE_ASK, ERASE_YES, ERASE_NO } from '../tgcloud/lib/privacy.js';
// The "yes" button carries a one-time token, as the bot shows it after the question.
const yesButton = async (db, uid) => ERASE_YES + await startErase(db, uid);
import { ensureGuardTables, MESSAGES_PER_MINUTE } from '../tgcloud/lib/guards.js';
import { ensureBroadcastTables } from '../tgcloud/lib/broadcast.js';
import { recordActivity, usageStats } from '../tgcloud/lib/stats.js';
import { sendWeeklyReminders, setReminder, reminderActive, REMIND_ON, REMIND_OFF, WEEK_GAP } from '../tgcloud/lib/reminders.js';
import { encodeShopList, decodeShopList, SHOP_ITEMS } from '../tgcloud/lib/shop-code.js';
import { readFileSync } from 'node:fs';

function fakeApi() {
  const calls = [];
  return {
    calls,
    async sendMessage(p) { calls.push(['sendMessage', p]); return { message_id: 1 }; },
    async answerCallbackQuery(p) { calls.push(['answerCallbackQuery', p]); return true; },
  };
}
const privateMessage = (uid, text) => ({ message: { message_id: 10, chat: { id: uid, type: 'private' }, from: { id: uid }, text } });
const privateCallback = (uid, data) => ({ callback_query: { id: 'cb1', from: { id: uid }, data, message: { message_id: 11, chat: { id: uid, type: 'private' } } } });

// Tables of the old deals bot, with the columns the erasure reads (same definitions as in that bot).
const OLD_TABLES = [
  'CREATE TABLE sd_users(id INTEGER PRIMARY KEY,enabled INTEGER NOT NULL DEFAULT 0,blocked INTEGER NOT NULL DEFAULT 0,payload TEXT NOT NULL DEFAULT \'{}\')',
  'CREATE TABLE sd_watches(uid INTEGER NOT NULL,product TEXT NOT NULL,name TEXT NOT NULL,baseline INTEGER NOT NULL,PRIMARY KEY(uid,product))',
  'CREATE TABLE sd_queue(id INTEGER PRIMARY KEY AUTOINCREMENT,uid INTEGER NOT NULL,product TEXT NOT NULL,price INTEGER NOT NULL,offer TEXT NOT NULL)',
  'CREATE TABLE sd_basket(uid INTEGER NOT NULL,id TEXT NOT NULL,query TEXT NOT NULL,product TEXT,name TEXT,quantity INTEGER NOT NULL,PRIMARY KEY(uid,id))',
  'CREATE TABLE sd_basket_filters(uid INTEGER NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(uid,id))',
  'CREATE TABLE sd_basket_reports(uid INTEGER PRIMARY KEY,fingerprint TEXT NOT NULL,payload TEXT NOT NULL,expires INTEGER NOT NULL)',
  'CREATE TABLE sd_rates(id TEXT PRIMARY KEY,n INTEGER NOT NULL,expires INTEGER NOT NULL)',
  'CREATE TABLE sd_updates(id TEXT PRIMARY KEY,expires INTEGER NOT NULL)',
  'CREATE TABLE sd_admin_records(kind TEXT NOT NULL,key TEXT NOT NULL,payload TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(kind,key))',
  'CREATE TABLE sd_offers(x INTEGER)',
];

function fakeDb({ oldTables = true } = {}) {
  const connection = new DatabaseSync(':memory:');
  if (oldTables) for (const sql of OLD_TABLES) connection.exec(sql);
  const bind = (params = {}) => Object.fromEntries(Object.entries(params).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    connection,
    async run(sql, params) { connection.prepare(sql).run(bind(params)); return {}; },
    async get(sql, params) { return connection.prepare(sql).get(bind(params)); },
    async all(sql, params) { return connection.prepare(sql).all(bind(params)); },
    count(t) { return connection.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n; },
  };
}

// Rows of this person in the tables of the bot's own features.
async function seedFeatures(db, uid, { paying = false } = {}) {
  await setReminder(db, uid, true);
  await recordActivity(db, uid, { list: true });
  await ensureBroadcastTables(db);
  await ensureGuardTables(db);
  await db.run('INSERT INTO mp_clicks(post,uid,at) VALUES(1,:u,1)', { ':u': uid });
  await db.run('INSERT INTO mp_optouts(post,uid) VALUES(1,:u)', { ':u': uid });
  await db.run('INSERT INTO mp_prefs(id,blocked,no_ads) VALUES(:u,1,:na)', { ':u': uid, ':na': paying ? 1 : 0 });
  await db.run('INSERT INTO mp_rate(uid,win,n) VALUES(:u,1,1)', { ':u': uid });
  await db.run('INSERT INTO mp_invoices(uid,nonce,post,at) VALUES(:u,:n,1,1)', { ':u': uid, ':n': 'n' + uid });
  if (paying) await db.run("INSERT INTO mp_payments(charge,uid,amount,post,at,refunded,status) VALUES(:c,:u,50,1,1,0,'paid')", { ':c': 'charge' + uid, ':u': uid });
}

// Rows of this person in the old deals-bot tables.
async function seedOld(db, uid) {
  await db.run('INSERT INTO sd_users(id) VALUES(:u)', { ':u': uid });
  await db.run("INSERT INTO sd_watches(uid,product,name,baseline) VALUES(:u,'p','n',1)", { ':u': uid });
  await db.run("INSERT INTO sd_queue(uid,product,price,offer) VALUES(:u,'p',1,'o')", { ':u': uid });
  await db.run("INSERT INTO sd_basket(uid,id,query,product,name,quantity) VALUES(:u,'b1','q',NULL,NULL,1)", { ':u': uid });
  await db.run("INSERT INTO sd_basket_filters(uid,id,payload) VALUES(:u,'b1','{}')", { ':u': uid });
  await db.run("INSERT INTO sd_basket_reports(uid,fingerprint,payload,expires) VALUES(:u,'f','{}',1)", { ':u': uid });
  await db.run('INSERT INTO sd_rates(id,n,expires) VALUES(:id,1,1)', { ':id': 'search:' + uid });
  await db.run('INSERT INTO sd_updates(id,expires) VALUES(:id,1)', { ':id': uid + ':x' });
  await db.run("INSERT INTO sd_admin_records(kind,key,payload,at) VALUES('ad_delivery',:k,'{}',1)", { ':k': '9:' + uid });
}

const left = (db, sql) => db.connection.prepare(sql).get().n;

test('any private message gets the meal planner web app button', async () => {
  const api = fakeApi();
  await handlePlannerUpdate(privateMessage(5, '/start'), { db: fakeDb(), api });
  const [method, params] = api.calls[0];
  assert.equal(method, 'sendMessage');
  assert.equal(params.chat_id, 5);
  assert.equal(params.reply_markup.keyboard[0][0].web_app.url, MEAL_PLANNER_URL);
  assert.equal(params.reply_markup.is_persistent, true);
  assert.equal(params.reply_markup.keyboard.length, 2, 'users do not see owner buttons');
});

test('buttons under the input field work like commands', async () => {
  const db = fakeDb(), api = fakeApi();
  await handlePlannerUpdate(privateMessage(5, '❓ Как пользоваться'), { db, api });
  assert.match(api.calls.at(-1)[1].text, /Как пользоваться/);
  await handlePlannerUpdate(privateMessage(5, '🔔 Напоминание'), { db, api });
  assert.match(api.calls.at(-1)[1].text, /Напоминание выключено/);
  await handlePlannerUpdate(privateMessage(5, '📊 Статистика'), { db, api });
  assert.doesNotMatch(api.calls.at(-1)[1].text, /Статистика бота/, 'owner buttons do nothing for others');
  await handlePlannerUpdate(privateMessage(OWNER_ID, '/start'), { db, api });
  assert.equal(api.calls.at(-1)[1].reply_markup.keyboard.length, 4);
  await handlePlannerUpdate(privateMessage(OWNER_ID, '📊 Статистика'), { db, api });
  assert.match(api.calls.at(-1)[1].text, /Статистика бота/);
});

test('button press is acknowledged and answered with the planner', async () => {
  const api = fakeApi();
  await handlePlannerUpdate(privateCallback(5, 'anything'), { db: fakeDb(), api });
  assert.equal(api.calls[0][0], 'answerCallbackQuery');
  assert.equal(api.calls[1][0], 'sendMessage');
});

test('group chats and bots are ignored', async () => {
  const api = fakeApi();
  await handlePlannerUpdate({ message: { message_id: 1, chat: { id: -100, type: 'supergroup' }, from: { id: 5 }, text: 'hi' } }, { db: fakeDb(), api });
  await handlePlannerUpdate({ callback_query: { id: 'x', from: { id: 7, is_bot: true }, message: { message_id: 2, chat: { id: 7, type: 'private' } } } }, { db: fakeDb(), api });
  assert.equal(api.calls.length, 0);
});

test('the old bulk wipe command is gone: nobody gets their data deleted by it', async () => {
  const api = fakeApi(), db = fakeDb();
  await seedOld(db, 5);
  await handlePlannerUpdate(privateMessage(OWNER_ID, '/wipe_user_data CONFIRM'), { db, api });
  assert.equal(db.count('sd_users'), 1);
  assert.match(api.calls.at(-1)[1].text, /План питания/, 'the owner gets the normal answer');
});

test('text that is a property name of a plain object gets the normal answer', async () => {
  const api = fakeApi();
  for (const text of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) await handlePlannerUpdate(privateMessage(5, text), { db: fakeDb(), api });
  assert.equal(api.calls.length, 4);
  assert(api.calls.every(([m, p]) => m === 'sendMessage' && p.reply_markup), 'every one gets the planner answer');
  await handlePlannerUpdate(privateMessage(OWNER_ID, 'toString'), { db: fakeDb(), api });
  assert.match(api.calls.at(-1)[1].text, /План питания/);
});

test('/privacy shows what is stored and asks before anything is deleted', async () => {
  const db = fakeDb(), api = fakeApi();
  await seedFeatures(db, 5);
  await handlePlannerUpdate(privateMessage(5, '/privacy'), { db, api });
  const notice = api.calls.at(-1)[1];
  assert.match(notice.text, /Ваши данные и конфиденциальность/);
  assert.match(notice.text, /прежним ботом скидок/, 'the notice names the old deals-bot records that may remain');
  assert.equal(notice.reply_markup.inline_keyboard[0][0].callback_data, ERASE_ASK);
  await handlePlannerUpdate(privateCallback(5, ERASE_ASK), { db, api });
  const question = api.calls.at(-1)[1];
  assert.match(question.text, /Удалить ваши данные/);
  const buttons = question.reply_markup.inline_keyboard.flat().map(b => b.callback_data);
  assert.equal(buttons.length, 2);
  assert.match(buttons[0], /^ey[0-9a-z]{4,30}$/, 'the yes button carries a one-time token');
  assert.equal(buttons[1], ERASE_NO);
  await handlePlannerUpdate(privateCallback(5, ERASE_NO), { db, api });
  assert.match(api.calls.at(-1)[1].text, /ничего не удалено/);
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_activity WHERE id=5'), 1, 'a "no" deletes nothing');
  await handlePlannerUpdate(privateMessage(5, '/help'), { db, api });
  assert.match(api.calls.at(-1)[1].text, /\/privacy/, 'the help text points to the notice');
});

test('erasing removes only that person\'s own rows; payments, bans, owner and public data stay', async () => {
  const db = fakeDb();
  await seedFeatures(db, 5, { paying: true });
  await seedOld(db, 5);
  await seedFeatures(db, 7);
  await seedOld(db, 7);
  await db.run("INSERT INTO sd_admin_records(kind,key,payload,at) VALUES('ban','5','{}',1)", {});
  await db.run('INSERT INTO sd_offers(x) VALUES (1)', {});
  const api = fakeApi();
  await handlePlannerUpdate(privateCallback(5, await yesButton(db, 5)), { db, api });
  assert.match(api.calls.at(-1)[1].text, /удалены/);
  for (const sql of [
    'SELECT COUNT(*) AS n FROM mp_reminders WHERE id=5',
    'SELECT COUNT(*) AS n FROM mp_activity WHERE id=5',
    'SELECT COUNT(*) AS n FROM mp_clicks WHERE uid=5',
    'SELECT COUNT(*) AS n FROM mp_optouts WHERE uid=5',
    'SELECT COUNT(*) AS n FROM mp_invoices WHERE uid=5',
    'SELECT COUNT(*) AS n FROM mp_rate WHERE uid=5',
    'SELECT COUNT(*) AS n FROM sd_users WHERE id=5',
    'SELECT COUNT(*) AS n FROM sd_watches WHERE uid=5',
    'SELECT COUNT(*) AS n FROM sd_queue WHERE uid=5',
    'SELECT COUNT(*) AS n FROM sd_basket WHERE uid=5',
    'SELECT COUNT(*) AS n FROM sd_basket_filters WHERE uid=5',
    'SELECT COUNT(*) AS n FROM sd_basket_reports WHERE uid=5',
    "SELECT COUNT(*) AS n FROM sd_rates WHERE id='search:5'",
    "SELECT COUNT(*) AS n FROM sd_updates WHERE id LIKE '5:%'",
    "SELECT COUNT(*) AS n FROM sd_admin_records WHERE kind='ad_delivery' AND key='9:5'",
  ]) assert.equal(left(db, sql), 0, sql);
  // The paid "no ads" flag and the payment record stay; so does the ban record.
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_payments WHERE uid=5'), 1);
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_prefs WHERE id=5 AND no_ads=1 AND blocked=0'), 1);
  assert.equal(left(db, "SELECT COUNT(*) AS n FROM sd_admin_records WHERE kind='ban' AND key='5'"), 1);
  // Person 7 and the public tables are untouched.
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_reminders WHERE id=7'), 1);
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_invoices WHERE uid=7'), 1);
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_activity WHERE id=7'), 1);
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM sd_users WHERE id=7'), 1);
  assert.equal(left(db, "SELECT COUNT(*) AS n FROM sd_admin_records WHERE kind='ad_delivery' AND key='9:7'"), 1);
  assert.equal(db.count('sd_offers'), 1);
});

test('one person\'s erase button never touches someone else\'s data', async () => {
  const db = fakeDb(), api = fakeApi();
  await seedFeatures(db, 5);
  await seedFeatures(db, 6);
  await handlePlannerUpdate(privateCallback(6, await yesButton(db, 6)), { db, api });
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_reminders WHERE id=5'), 1);
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_reminders WHERE id=6'), 0);
});

test('erasing turns the weekly reminder off', async () => {
  const db = fakeDb(), api = fakeApi();
  await seedFeatures(db, 5);
  assert.equal(await reminderActive(db, 5), true);
  await handlePlannerUpdate(privateCallback(5, await yesButton(db, 5)), { db, api });
  assert.equal(await reminderActive(db, 5), false);
});

test('tables that no longer exist are skipped and the rest is erased', async () => {
  const db = fakeDb({ oldTables: false });
  await seedFeatures(db, 5);
  const result = await eraseOwnData(db, 5);
  assert(result.skipped.includes('sd_users'));
  assert(result.skipped.includes('sd_basket'));
  assert(result.cleared.includes('mp_reminders'));
  assert.equal(left(db, 'SELECT COUNT(*) AS n FROM mp_reminders WHERE id=5'), 0);
});

test('a failed erasure says so to the person and tells the owner, with no silent partial state', async () => {
  const db = fakeDb(), api = fakeApi();
  await seedFeatures(db, 5);
  const run = db.run;
  db.run = async (sql, params) => { if (/DELETE FROM mp_clicks/.test(sql)) throw new Error('disk I/O error'); return run(sql, params); };
  await handlePlannerUpdate(privateCallback(5, await yesButton(db, 5)), { db, api });
  const toPerson = api.calls.filter(([, p]) => p.chat_id === 5).at(-1)[1];
  assert.match(toPerson.text, /Не получилось удалить данные/);
  const toOwner = api.calls.filter(([, p]) => p.chat_id === OWNER_ID).at(-1)[1];
  assert.match(toOwner.text, /Не удалось удалить данные пользователя 5: disk I\/O error/);
});

test('a person over the message limit gets no answer; payments and the owner are never limited', async () => {
  const db = fakeDb(), api = fakeApi(), now = 1_700_000_000_000;
  for (let i = 0; i < MESSAGES_PER_MINUTE; i++) await handlePlannerUpdate(privateMessage(5, 'hi ' + i), { db, api, now });
  assert.equal(api.calls.length, MESSAGES_PER_MINUTE);
  await handlePlannerUpdate(privateMessage(5, 'one more'), { db, api, now });
  assert.equal(api.calls.length, MESSAGES_PER_MINUTE, 'over the limit: no answer');
  await handlePlannerUpdate(privateMessage(5, 'next minute'), { db, api, now: now + 60000 });
  assert.equal(api.calls.length, MESSAGES_PER_MINUTE + 1, 'the next minute starts again');
  for (let i = 0; i < MESSAGES_PER_MINUTE + 5; i++) await handlePlannerUpdate(privateMessage(OWNER_ID, 'x' + i), { db, api, now });
  assert.equal(api.calls.length, MESSAGES_PER_MINUTE + 1 + MESSAGES_PER_MINUTE + 5, 'the owner is not limited');
  const before = api.calls.length;
  const paid = { message: { message_id: 90, chat: { id: 5, type: 'private' }, from: { id: 5 }, successful_payment: { currency: 'XTR', total_amount: 1, invoice_payload: 'odd', telegram_payment_charge_id: 'late' } } };
  await handlePlannerUpdate(paid, { db, api, now });
  assert(api.calls.length > before, 'a payment is handled even over the limit');
  assert.equal(left(db, "SELECT COUNT(*) AS n FROM mp_payments WHERE charge='late'"), 1);
});

test('a repeated Telegram update is handled once; a failed one is released for the retry', async () => {
  const db = fakeDb(), api = fakeApi();
  const update = { update_id: 500, message: { message_id: 1, chat: { id: 5, type: 'private' }, from: { id: 5 }, text: '/help' } };
  await Promise.all([handlePlannerUpdate(update, { db, api }), handlePlannerUpdate(update, { db, api })]);
  assert.equal(api.calls.length, 1, 'two deliveries at once: one answer');
  await handlePlannerUpdate(update, { db, api });
  assert.equal(api.calls.length, 1, 'a later repeat is skipped too');
  let fail = true;
  api.sendMessage = async p => { if (fail) { fail = false; throw new Error('network down'); } api.calls.push(['sendMessage', p]); return { message_id: 1 }; };
  const retry = { update_id: 501, message: { message_id: 2, chat: { id: 5, type: 'private' }, from: { id: 5 }, text: '/help' } };
  await assert.rejects(handlePlannerUpdate(retry, { db, api }), /network down/);
  await handlePlannerUpdate(retry, { db, api });
  assert.equal(api.calls.length, 2, 'the retry is handled');
});

test('updates without an update_id are handled as before', async () => {
  const db = fakeDb(), api = fakeApi();
  await handlePlannerUpdate(privateMessage(5, '/help'), { db, api });
  await handlePlannerUpdate(privateMessage(5, '/help'), { db, api });
  assert.equal(api.calls.length, 2);
});

test('owner sees usage stats; others get the normal answer', async () => {
  const db = fakeDb(), api = fakeApi();
  const code = encodeShopList([{ key: 'potato', need: 800 }]);
  await handlePlannerUpdate(privateMessage(51234, '/start'), { db, api });
  await handlePlannerUpdate(privateMessage(61234, '/start ' + code), { db, api });
  await handlePlannerUpdate(privateMessage(61234, '/start ' + code), { db, api });
  await handlePlannerUpdate(privateMessage(51234, STATS_COMMAND), { db, api });
  assert.match(api.calls.at(-1)[1].text, /План питания/);
  await handlePlannerUpdate(privateMessage(OWNER_ID, STATS_COMMAND), { db, api });
  const text = api.calls.at(-1)[1].text;
  assert.match(text, /Всего людей: <b>3<\/b>/);
  assert.match(text, /за 7 дней: <b>1<\/b> чел/);
  assert.match(text, /за всё время: <b>2<\/b>/);
  assert.doesNotMatch(text, /51234|61234/, 'no user ids in the report');
});

test('owner can set the bot description; others cannot', async () => {
  const db = fakeDb(), api = fakeApi(), set = [];
  api.setMyDescription = async p => { set.push(p); return true; };
  const commands = [];
  api.deleteMyCommands = async p => { commands.push(['delete', p]); return true; };
  api.setMyCommands = async p => { commands.push(['set', p]); return true; };
  api.setMyShortDescription = async p => { set.push(p); assert(p.short_description.length <= 120); return true; };
  await handlePlannerUpdate(privateMessage(5, PROFILE_COMMAND), { db, api });
  assert.equal(set.length, 0);
  await handlePlannerUpdate(privateMessage(OWNER_ID, PROFILE_COMMAND), { db, api });
  assert.equal(set.length, 2);
  assert(set[1].description.length <= 512);
  assert(commands.some(([k, p]) => k === 'delete' && p.scope.type === 'default' && !p.language_code));
  assert(commands.some(([k, p]) => k === 'delete' && p.language_code === 'ru'));
  const sets = commands.filter(([k]) => k === 'set').map(([, p]) => p);
  assert.deepEqual(sets[0].scope, { type: 'default' });
  assert.deepEqual(sets[0].commands.map(c => c.command), ['start', 'remind', 'help', 'paysupport']);
  assert.deepEqual(sets[1].scope, { type: 'chat', chat_id: OWNER_ID });
  assert(sets[1].commands.some(c => c.command === 'stats'));
  assert.match(api.calls.at(-1)[1].text, /обновлены/);
});

test('/help explains the app and /remind shows a toggle', async () => {
  const db = fakeDb(), api = fakeApi();
  await handlePlannerUpdate(privateMessage(5, '/help'), { db, api });
  assert.match(api.calls.at(-1)[1].text, /Как пользоваться/);
  assert.equal(api.calls.at(-1)[1].reply_markup.inline_keyboard[0][0].web_app.url, MEAL_PLANNER_URL);
  await handlePlannerUpdate(privateMessage(5, '/remind'), { db, api });
  assert.match(api.calls.at(-1)[1].text, /выключено/);
  const sent = api.calls.at(-1)[1];
  assert.equal(sent.reply_markup.inline_keyboard[0][0].callback_data, REMIND_ON);
  api.editMessageText = async p => { api.calls.push(['editMessageText', p]); return true; };
  await handlePlannerUpdate({ callback_query: { id: 'c', from: { id: 5 }, data: REMIND_ON, message: { message_id: 40, chat: { id: 5, type: 'private' }, text: sent.text, reply_markup: sent.reply_markup } } }, { db, api });
  const edit = api.calls.at(-1)[1];
  assert.match(edit.text, /включено/);
  assert.equal(edit.reply_markup.inline_keyboard[0][0].callback_data, REMIND_OFF);
});

test('reminder button turns weekly reminders on and off', async () => {
  const api = fakeApi(), db = fakeDb();
  api.editMessageReplyMarkup = async p => { api.calls.push(['editMessageReplyMarkup', p]); return true; };
  await handlePlannerUpdate(privateMessage(5, '/help'), { db, api });
  const keyboard = api.calls.at(-1)[1].reply_markup;
  assert.equal(keyboard.inline_keyboard[1][0].callback_data, REMIND_ON);
  const press = data => ({ callback_query: { id: 'c', from: { id: 5 }, data, message: { message_id: 30, chat: { id: 5, type: 'private' }, reply_markup: keyboard } } });
  await handlePlannerUpdate(press(REMIND_ON), { db, api });
  assert.equal(await reminderActive(db, 5), true);
  const edit = api.calls.find(c => c[0] === 'editMessageReplyMarkup')[1];
  assert.equal(edit.reply_markup.inline_keyboard[1][0].callback_data, REMIND_OFF);
  assert.equal(edit.reply_markup.inline_keyboard[0][0].web_app.url, MEAL_PLANNER_URL);
  await handlePlannerUpdate(privateMessage(5, '/help'), { db, api });
  assert.equal(api.calls.at(-1)[1].reply_markup.inline_keyboard[1][0].callback_data, REMIND_OFF);
  await handlePlannerUpdate(press(REMIND_OFF), { db, api });
  assert.equal(await reminderActive(db, 5), false);
});

test('weekly reminders go once a week and stop for users who blocked the bot', async () => {
  const db = fakeDb(), now = Date.now();
  for (const uid of [5, 6, 7]) await handlePlannerUpdate({ callback_query: { id: 'c', from: { id: uid }, data: REMIND_ON, message: { message_id: 1, chat: { id: uid, type: 'private' } } } }, { db, api: fakeApi() });
  await handlePlannerUpdate({ callback_query: { id: 'c', from: { id: 7 }, data: REMIND_OFF, message: { message_id: 1, chat: { id: 7, type: 'private' } } } }, { db, api: fakeApi() });
  const api = fakeApi();
  api.sendMessage = async p => { if (p.chat_id === 6) throw Object.assign(Error('Forbidden: bot was blocked by the user'), { error_code: 403 }); api.calls.push(['sendMessage', p]); return { message_id: 1 }; };
  const first = await sendWeeklyReminders({ db, api, now, gap: 0 });
  assert.deepEqual(first, { due: 2, sent: 1, stopped: 1, failed: 0, limited: false });
  assert.equal(api.calls[0][1].chat_id, 5);
  assert.equal(api.calls[0][1].reply_markup.inline_keyboard[0][0].web_app.url, MEAL_PLANNER_URL);
  assert.equal((await sendWeeklyReminders({ db, api, now: now + 3600e3, gap: 0 })).due, 0, 'not twice in a week');
  assert.equal((await sendWeeklyReminders({ db, api, now: now + WEEK_GAP + 1, gap: 0 })).sent, 1, 'blocked user is switched off');
});

test('/start with a list sends tick buttons, and a tap toggles one product', async () => {
  const api = fakeApi();
  api.editMessageText = async p => { api.calls.push(['editMessageText', p]); return true; };
  const code = encodeShopList([{ key: 'potato', need: 800 }, { key: 'onion', need: 400 }, { key: 'egg', need: 10 }]);
  await handlePlannerUpdate(privateMessage(5, '/start ' + code), { db: fakeDb(), api });
  const sent = api.calls[0][1];
  assert.match(sent.text, /Куплено: 0 из 3/);
  assert.equal(sent.reply_markup.inline_keyboard[0][0].text, '☐ Картофель 800 г');
  const tap = { callback_query: { id: 'c', from: { id: 5 }, data: 't1', message: { message_id: 20, chat: { id: 5, type: 'private' }, reply_markup: sent.reply_markup } } };
  await handlePlannerUpdate(tap, { db: fakeDb(), api });
  const edit = api.calls.find(c => c[0] === 'editMessageText')[1];
  assert.equal(edit.message_id, 20);
  assert.equal(edit.reply_markup.inline_keyboard[0][1].text, '✅ Лук 400 г');
  assert.match(edit.text, /Куплено: 1 из 3/);
  assert.equal(edit.reply_markup.inline_keyboard.at(-2)[0].web_app.url, MEAL_PLANNER_URL);
  assert.equal(edit.reply_markup.inline_keyboard.at(-1)[0].callback_data, REMIND_ON);
  await handlePlannerUpdate(privateMessage(5, '/start L_'), { db: fakeDb(), api });
  assert.match(api.calls.at(-1)[1].text, /План питания/);
});

test('the shopping list code round-trips and fits a /start parameter', () => {
  const code = encodeShopList([{ key: 'potato', need: 800 }, { key: 'egg', need: 10 }, { key: 'milk', need: 1500 }, { key: 'salt', need: 16 }]);
  assert.match(code, /^N[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeShopList(encodeShopList([{ key: 'potato', need: 6200 }, { key: 'tuna', need: 320 }])).map(i => i.amount), ['6,5 кг', '300 г']);
  assert.deepEqual(decodeShopList('LcIwK').map(i => i.amount), ['800 г', '10 шт.']);
  assert.deepEqual(decodeShopList(code).map(i => `${i.name} ${i.amount}`), ['Картофель 800 г', 'Яйца 10 шт.', 'Молоко 1,5 л', 'Соль немного']);
  const all = encodeShopList(SHOP_ITEMS.map(([key]) => ({ key, need: 99999 })));
  assert(all.length <= 64);
  assert.equal(decodeShopList('L!!'), null);
  assert.equal(decodeShopList('L' + 'A'.repeat(70)), null);
});

test('the bot and the mini app share the same list code', () => {
  const bot = readFileSync(new URL('../tgcloud/lib/shop-code.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../../miniapp/shop-code.js', import.meta.url), 'utf8');
  const strip = t => t.replace(/Identical copy: \S+/, '');
  assert.equal(strip(bot), strip(app));
});
