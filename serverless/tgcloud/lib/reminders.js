// Weekly reminder: users who asked for it get one message a week inviting them
// to build a new menu with the fresh prices. Opt-in, and every reminder carries
// a button that turns it off.
import { MEAL_PLANNER_URL } from './links.js';
import { S, t, storedLang } from './i18n.js';

const TABLE = 'CREATE TABLE IF NOT EXISTS mp_reminders(id INTEGER PRIMARY KEY,active INTEGER NOT NULL DEFAULT 1,last_sent INTEGER NOT NULL DEFAULT 0)';
export const REMIND_ON = 'r1', REMIND_OFF = 'r0';
export const WEEK_GAP = 6 * 24 * 3600 * 1000;

export async function ensureReminderTable(db) { await db.run(TABLE, {}); }

export async function setReminder(db, uid, on) {
  await ensureReminderTable(db);
  await db.run('INSERT INTO mp_reminders(id,active) VALUES(:uid,:on) ON CONFLICT(id) DO UPDATE SET active=excluded.active', { ':uid': uid, ':on': on ? 1 : 0 });
}

export async function reminderActive(db, uid) {
  await ensureReminderTable(db);
  const row = await db.get('SELECT active FROM mp_reminders WHERE id=:uid', { ':uid': uid });
  return row?.active === 1;
}

export function reminderButton(on, lang = 'ru') {
  return on ? { text: t(lang, S.remindBtnOff), callback_data: REMIND_OFF } : { text: t(lang, S.remindBtnOn), callback_data: REMIND_ON };
}

export function reminderMessage(lang = 'ru') {
  return {
    text: `${t(lang, S.remindTitle)}\n\n${t(lang, S.remindBody)}`,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: t(lang, S.remindCollect), web_app: { url: MEAL_PLANNER_URL } }], [reminderButton(true, lang)]] },
    link_preview_options: { is_disabled: true },
  };
}

// Swap the reminder button inside an existing keyboard, leaving the rest as is.
export function withReminderButton(markup, on, lang = 'ru') {
  if (!Array.isArray(markup?.inline_keyboard)) return null;
  return { inline_keyboard: markup.inline_keyboard.map(row => row.map(b => (b.callback_data === REMIND_ON || b.callback_data === REMIND_OFF ? reminderButton(on, lang) : b))) };
}

// The bot's runtime has no timers: a pause there must not throw, it is simply skipped.
const pause = ms => (ms > 0 && typeof setTimeout === 'function' ? new Promise(resolve => setTimeout(resolve, ms)) : Promise.resolve());

// Sends the due reminders. The time is stored before sending, so a crash never
// sends the same week twice. Users who blocked the bot are switched off.
export async function sendWeeklyReminders({ db, api, now = Date.now(), limit = 400, gap = 40 }) {
  await ensureReminderTable(db);
  const due = await db.all('SELECT id FROM mp_reminders WHERE active=1 AND last_sent<:cutoff ORDER BY last_sent LIMIT :limit', { ':cutoff': now - WEEK_GAP, ':limit': limit });
  let sent = 0, stopped = 0, failed = 0, limited = false;
  for (const { id } of due) {
    // Checked right before each send: someone who erased their data since the list was read gets nothing.
    if (!(await db.get('SELECT 1 AS found FROM mp_reminders WHERE id=:id AND active=1', { ':id': id }))) { if (gap) await pause(gap); continue; }
    await db.run('UPDATE mp_reminders SET last_sent=:now WHERE id=:id', { ':now': now, ':id': id });
    try {
      await api.sendMessage({ chat_id: id, ...reminderMessage(await storedLang(db, id)) });
      sent++;
    } catch (error) {
      const code = error?.error_code ?? error?.code;
      if (code === 429) { await db.run('UPDATE mp_reminders SET last_sent=0 WHERE id=:id', { ':id': id }); limited = true; break; }
      if (code === 403 || (code === 400 && /chat not found|user is deactivated/i.test(String(error?.description || error?.message || '')))) {
        await db.run('UPDATE mp_reminders SET active=0 WHERE id=:id', { ':id': id }); stopped++;
      } else failed++;
    }
    if (gap) await pause(gap);
  }
  return { due: due.length, sent, stopped, failed, limited };
}
