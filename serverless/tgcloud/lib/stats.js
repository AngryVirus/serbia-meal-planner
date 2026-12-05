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
  // New people per day for the last 7 days (Belgrade days) and who came back.
  const dayKey = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Belgrade' }).format(new Date(t));
  const recent = await db.all('SELECT first_seen FROM mp_activity WHERE first_seen>=:from', { ':from': now - 8 * DAY });
  const byDay = [];
  for (let i = 6; i >= 0; i--) { const k = dayKey(now - i * DAY); byDay.push({ day: k, n: recent.filter(r => dayKey(r.first_seen) === k).length }); }
  const back = await db.get('SELECT COUNT(*) AS n FROM mp_activity WHERE first_seen<:week AND last_seen>=:week', { ':week': week });
  let blocked = 0;
  try { blocked = (await db.get('SELECT COUNT(*) AS n FROM mp_prefs WHERE blocked=1', {}))?.n || 0; } catch {}
  let reminders = 0, adsOff = 0;
  try { adsOff = (await db.get('SELECT COUNT(*) AS n FROM mp_prefs WHERE no_ads=1', {}))?.n || 0; } catch {}
  let stars = 0;
  try { stars = (await db.get('SELECT COALESCE(SUM(amount),0) AS n FROM mp_payments WHERE refunded=0', {}))?.n || 0; } catch {}
  try { reminders = (await db.get('SELECT COUNT(*) AS n FROM mp_reminders WHERE active=1', {}))?.n || 0; } catch {}
  const n = v => Number(v) || 0;
  return { total: n(row?.total), newWeek: n(row?.new_week), activeDay: n(row?.active_day), activeWeek: n(row?.active_week), listUsersWeek: n(row?.list_users_week), listsTotal: n(row?.lists_total), reminders: n(reminders), adsOff: n(adsOff), stars: n(stars), byDay, returning: n(back?.n), blocked: n(blocked) };
}

const DAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const dayName = key => { const d = new Date(key + 'T12:00:00Z'); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

export function statsText(s) {
  return [
    '📊 <b>Статистика бота</b>',
    '',
    `Всего людей: <b>${s.total}</b>`,
    `Новых за 7 дней: <b>${s.newWeek}</b>`,
    `Заходили за сутки: <b>${s.activeDay}</b>`,
    `Заходили за 7 дней: <b>${s.activeWeek}</b>`,
    `Вернулись спустя неделю и больше: <b>${s.returning || 0}</b>`,
    `Заблокировали бота: <b>${s.blocked || 0}</b>`,
    ...(s.byDay ? ['', '<b>Новые по дням</b>', ...s.byDay.map(d => `${dayName(d.day)}: ${'▇'.repeat(Math.min(d.n, 20)) || '·'} ${d.n}`)] : []),
    '',
    `Отправили список покупок в бот за 7 дней: <b>${s.listUsersWeek}</b> чел.`,
    `Списков покупок за всё время: <b>${s.listsTotal}</b>`,
    `Включили напоминания: <b>${s.reminders}</b>`,
    `Купили «без рекламы»: <b>${s.adsOff || 0}</b>${s.stars ? ` · получено ${s.stars} ⭐` : ''}`,
    '',
    'Итоги рассылок: /posts',
    '',
    '<i>Считаются только те, кто писал боту или открывал его кнопки. Кто открывает приложение по ссылке, не заходя в бота, сюда не попадает.</i>',
  ].join('\n');
}
