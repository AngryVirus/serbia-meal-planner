import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handlePlannerUpdate, MEAL_PLANNER_URL, OWNER_ID, WIPE_COMMAND } from '../tgcloud/lib/planner-bot.js';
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
  for (const t of [...USER_DATA_TABLES, 'sd_offers']) connection.exec(`CREATE TABLE ${t}(x INTEGER)`);
  return { connection, async run(sql) { connection.prepare(sql).run(); return {}; }, count(t) { return connection.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n; } };
}

test('any private message gets the meal planner web app button', async () => {
  const api = fakeApi();
  await handlePlannerUpdate(privateMessage(5, '/start'), { db: fakeDb(), api });
  const [method, params] = api.calls[0];
  assert.equal(method, 'sendMessage');
  assert.equal(params.chat_id, 5);
  assert.equal(params.reply_markup.inline_keyboard[0][0].web_app.url, MEAL_PLANNER_URL);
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
  for (const t of USER_DATA_TABLES) db.connection.prepare(`INSERT INTO ${t} VALUES (1)`).run();
  db.connection.prepare('CREATE TABLE IF NOT EXISTS sd_offers(x INTEGER)').run();
  db.connection.prepare('INSERT INTO sd_offers VALUES (1)').run();
}
