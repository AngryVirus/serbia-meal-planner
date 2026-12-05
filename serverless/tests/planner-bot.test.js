import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handlePlannerUpdate, MEAL_PLANNER_URL, OWNER_ID, WIPE_COMMAND, STATS_COMMAND, PROFILE_COMMAND } from '../tgcloud/lib/planner-bot.js';
import { USER_DATA_TABLES, wipeUserData } from '../tgcloud/lib/wipe-user-data.js';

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

function fakeDb() {
  const connection = new DatabaseSync(':memory:');
  for (const t of [...USER_DATA_TABLES, 'sd_offers'].filter(t => !t.startsWith('mp_'))) connection.exec(`CREATE TABLE ${t}(x INTEGER)`);
  const bind = (params = {}) => Object.fromEntries(Object.entries(params).map(([k, v]) => [k.replace(/^:/, ''), v]));
  return {
    connection,
    async run(sql, params) { connection.prepare(sql).run(bind(params)); return {}; },
    async get(sql, params) { return connection.prepare(sql).get(bind(params)); },
    async all(sql, params) { return connection.prepare(sql).all(bind(params)); },
    count(t) { return connection.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n; },
  };
}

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

test('a regular user cannot wipe data, even with the exact command', async () => {
  const api = fakeApi(), db = fakeDb();
  connectionInsert(db);
  await handlePlannerUpdate(privateMessage(5, WIPE_COMMAND), { db, api });
  assert.equal(db.count('sd_users'), 1);
  assert.equal(api.calls.length, 0);
});

test('owner wipe needs the exact command and clears user tables', async () => {
  const api = fakeApi(), db = fakeDb();
  connectionInsert(db);
  await handlePlannerUpdate(privateMessage(OWNER_ID, '/wipe_user_data'), { db, api });
  assert.equal(db.count('sd_users'), 1, 'a partial command must not wipe');
  await handlePlannerUpdate(privateMessage(OWNER_ID, WIPE_COMMAND), { db, api });
  for (const t of USER_DATA_TABLES) assert.equal(db.count(t), 0, t);
  assert.match(api.calls.at(-1)[1].text, /очищены/);
});

test('wipe leaves public price tables alone', async () => {
  const db = fakeDb();
  connectionInsert(db);
  await wipeUserData(db);
  assert.equal(db.count('sd_offers'), 1);
});

function connectionInsert(db) {
  for (const t of USER_DATA_TABLES) if (!t.startsWith('mp_')) db.connection.prepare(`INSERT INTO ${t} VALUES (1)`).run();
  db.connection.prepare('CREATE TABLE IF NOT EXISTS sd_offers(x INTEGER)').run();
  db.connection.prepare('INSERT INTO sd_offers VALUES (1)').run();
}

import { encodeShopList, decodeShopList, SHOP_ITEMS } from '../tgcloud/lib/shop-code.js';
import { readFileSync } from 'node:fs';

test('shopping list code round-trips and fits a /start parameter', () => {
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

import { sendWeeklyReminders, reminderActive, REMIND_ON, REMIND_OFF, WEEK_GAP } from '../tgcloud/lib/reminders.js';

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

test('wipe also clears reminders', async () => {
  const db = fakeDb();
  await handlePlannerUpdate({ callback_query: { id: 'c', from: { id: 5 }, data: REMIND_ON, message: { message_id: 1, chat: { id: 5, type: 'private' } } } }, { db, api: fakeApi() });
  await wipeUserData(db);
  assert.equal(db.count('mp_reminders'), 0);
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

test('wipe skips tables that no longer exist', async () => {
  const cleared = [];
  const db = { run: async sql => { const m = sql.match(/^DELETE FROM (\w+)/); if (!m) return; if (m[1].startsWith('sd_')) throw Error('SQLITE_ERROR: no such table: ' + m[1]); cleared.push(m[1]); } };
  const result = await wipeUserData(db);
  assert.deepEqual(result, ['mp_reminders', 'mp_activity', 'mp_prefs', 'mp_posts', 'mp_owner_state', 'mp_clicks', 'mp_optouts', 'mp_payments']);
  assert.deepEqual(cleared, ['mp_reminders', 'mp_activity', 'mp_prefs', 'mp_posts', 'mp_owner_state', 'mp_clicks', 'mp_optouts', 'mp_payments']);
});
