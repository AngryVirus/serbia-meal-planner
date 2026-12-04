// Usage counts for the owner. Per user only the Telegram id and three
// timestamps/counters are kept: no names, no messages, no lists.
const TABLE = 'CREATE TABLE IF NOT EXISTS mp_activity(id INTEGER PRIMARY KEY,first_seen INTEGER NOT NULL,last_seen INTEGER NOT NULL,lists INTEGER NOT NULL DEFAULT 0,last_list INTEGER NOT NULL DEFAULT 0)';
const DAY = 24 * 3600 * 1000;

export async function ensureActivityTable(db) { await db.run(TABLE, {}); }

export async function recordActivity(db, uid, { list = false, now = Date.now() } = {}) {
  await ensureActivityTable(db);
  await db.run(
    'INSERT INTO mp_activity(id,first_seen,last_seen,lists,last_list) VALUES(:uid,:now,:now,:l,:ll) ON CONFLICT(id) DO UPDATE SET last_seen=:now,lists=lists+:l,last_list=CASE WHEN :l=1 THEN :now ELSE last_list END',
    { ':uid': uid, ':now': now, ':l': list ? 1 : 0, ':ll': list ? now : 0 },
  );
}

export async function usageStats(db, now = Date.now()) {
  await ensureActivityTable(db);
  const week = now - 7 * DAY, day = now - DAY;
  const row = await db.get(
    'SELECT COUNT(*) AS total,SUM(first_seen>=:week) AS new_week,SUM(last_seen>=:day) AS active_day,SUM(last_seen>=:week) AS active_week,SUM(last_list>=:week) AS list_users_week,COALESCE(SUM(lists),0) AS lists_total FROM mp_activity',
    { ':week': week, ':day': day },
  );
  let reminders = 0, adsOff = 0;
  try { adsOff = (await db.get('SELECT COUNT(*) AS n FROM mp_prefs WHERE no_ads=1', {}))?.n || 0; } catch {}
  try { reminders = (await db.get('SELECT COUNT(*) AS n FROM mp_reminders WHERE active=1', {}))?.n || 0; } catch {}
  const n = v => Number(v) || 0;
  return { total: n(row?.total), newWeek: n(row?.new_week), activeDay: n(row?.active_day), activeWeek: n(row?.active_week), listUsersWeek: n(row?.list_users_week), listsTotal: n(row?.lists_total), reminders: n(reminders), adsOff: n(adsOff) };
}

export function statsText(s) {
  return [
    '📊 <b>Статистика бота</b>',
    '',
    `Всего людей: <b>${s.total}</b>`,
    `Новых за 7 дней: <b>${s.newWeek}</b>`,
    `Заходили за сутки: <b>${s.activeDay}</b>`,
    `Заходили за 7 дней: <b>${s.activeWeek}</b>`,
    '',
    `Отправили список покупок в бот за 7 дней: <b>${s.listUsersWeek}</b> чел.`,
    `Списков покупок за всё время: <b>${s.listsTotal}</b>`,
    `Включили напоминания: <b>${s.reminders}</b>`,
    `Отказались от рекламы: <b>${s.adsOff || 0}</b>`,
    '',
    '<i>Считаются только те, кто писал боту или открывал его кнопки. Кто открывает приложение по ссылке, не заходя в бота, сюда не попадает.</i>',
  ].join('\n');
}
