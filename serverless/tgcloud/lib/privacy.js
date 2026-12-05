// Privacy notice, and deleting one person's own data at their request. Only rows
// keyed by that person's Telegram id are touched. Kept on purpose: the owner's own
// records, the public price tables, bans and roles (abuse protection), and payment
// records (accounting and refunds).
export const PRIVACY_COMMAND_RE = /^\/privacy(@\w+)?(\s|$)/i;
export const ERASE_ASK = 'ea', ERASE_YES = 'ey', ERASE_NO = 'en';

export const PRIVACY_TEXT = [
  '<b>Ваши данные и конфиденциальность</b>',
  '',
  'Что хранит бот:',
  '• номер вашего аккаунта Telegram;',
  '• даты первого и последнего визита и число списков покупок, которые вы отправили в бот (без содержимого списков);',
  '• включено ли напоминание раз в неделю;',
  '• если вы отключили рекламу за звёзды, — отметка об этом, запись об оплате и служебная запись о последнем счёте;',
  '• нажатия на ссылки в рассылках;',
  '• служебные записи: число ваших сообщений за последнюю минуту (очищается раз в неделю) и номера обработанных сообщений Telegram (7 дней), чтобы одно сообщение не обрабатывалось дважды;',
  '• если вы пользовались прежним ботом скидок, — его записи, если они ещё есть в базе: корзина с поисковыми запросами, наблюдения за ценами, очередь уведомлений и настройки.',
  '',
  'Чего бот не хранит: меню, рецепты, список покупок и настройки приложения. Они остаются в браузере вашего устройства, приложение не отправляет их на сервер. В этом боте текст ваших сообщений (кроме команд и кнопок) не сохраняется. Текст /paysupport передаётся владельцу в Telegram и в базе не остаётся.',
  '',
  'Сроки хранения: записи о нажатиях на ссылки хранятся 90 дней (после этого остаётся только общее число нажатий у рассылки). Служебные записи очищаются каждую неделю. Записи об оплатах хранятся для учёта и возвратов: возвращённые — 3 года после оплаты; оплата, за которую реклама отключена навсегда, — пока реклама отключена. Остальные данные хранятся, пока вы сами их не удалите.',
  '',
  'Владелец бота может присылать объявления и рекламу. Под рекламой есть кнопка «Отключить рекламу» за 50 ⭐ — навсегда.',
  '',
  'Удалить свои данные можно кнопкой ниже. Удаляется всё перечисленное выше, кроме записей об оплатах и отметки «реклама отключена», пока она оплачена.',
  '',
  'Вопросы по оплате и данным — /paysupport.',
].join('\n');

export const ERASE_QUESTION = [
  '<b>Удалить ваши данные?</b>',
  '',
  'Будут удалены: напоминание, даты визитов и число списков, отметки о нажатиях на ссылки в рассылках, служебная запись о счёте за рекламу и записи прежнего бота скидок, если они остались: корзина, наблюдения за ценами, очередь уведомлений и настройки.',
  '',
  'Записи об оплатах и оплаченная отметка «реклама отключена» останутся. Отменить удаление будет нельзя.',
].join('\n');

// One-time confirmation of a deletion. The question carries a token; the "yes" button works only
// once, only with the newest token, and only for 10 minutes. Starting again or answering "no"
// makes older buttons void.
const ERASE_TTL = 10 * 60 * 1000;
export const ERASE_TABLE = 'CREATE TABLE IF NOT EXISTS mp_erase(uid INTEGER PRIMARY KEY,token TEXT NOT NULL,used TEXT NOT NULL DEFAULT \'\',at INTEGER NOT NULL)';
export async function startErase(db, uid, now = Date.now()) {
  await db.run(ERASE_TABLE, {});
  const token = now.toString(36) + Math.random().toString(36).slice(2, 8);
  await db.run("INSERT INTO mp_erase(uid,token,used,at) VALUES(:u,:t,'',:now) ON CONFLICT(uid) DO UPDATE SET token=excluded.token,used='',at=excluded.at", { ':u': uid, ':t': token, ':now': now });
  return token;
}
export async function cancelErase(db, uid) {
  await db.run(ERASE_TABLE, {});
  await db.run('DELETE FROM mp_erase WHERE uid=:u', { ':u': uid });
}
// Returns true for exactly one caller: it claims the token by writing its own mark, then reads it back.
export async function confirmErase(db, uid, token, now = Date.now()) {
  await db.run(ERASE_TABLE, {});
  const mark = 'claimed' + Math.random().toString(36).slice(2, 10);
  await db.run("UPDATE mp_erase SET used=:m WHERE uid=:u AND token=:t AND used='' AND at>=:min", { ':m': mark, ':u': uid, ':t': token, ':min': now - ERASE_TTL });
  const row = await db.get('SELECT used FROM mp_erase WHERE uid=:u', { ':u': uid });
  return row?.used === mark;
}

// One step per table. A table that does not exist (old deals-bot tables may be gone
// from this database) is skipped. Any other error stops the erasure, and it can be
// run again: deleting twice changes nothing.
function steps(u) {
  return [
    ['mp_reminders', 'DELETE FROM mp_reminders WHERE id=:u', { ':u': u }],
    ['mp_activity', 'DELETE FROM mp_activity WHERE id=:u', { ':u': u }],
    ['mp_clicks', 'DELETE FROM mp_clicks WHERE uid=:u', { ':u': u }],
    ['mp_erase', 'DELETE FROM mp_erase WHERE uid=:u', { ':u': u }],
    ['mp_optouts', 'DELETE FROM mp_optouts WHERE uid=:u', { ':u': u }],
    // The newest invoice only checks a pending payment; the payment records themselves stay.
    ['mp_invoices', 'DELETE FROM mp_invoices WHERE uid=:u', { ':u': u }],
    ['mp_rate', 'DELETE FROM mp_rate WHERE uid=:u', { ':u': u }],
    // Someone who paid for "no ads" keeps that flag (their payment record is kept too).
    ['mp_prefs', 'DELETE FROM mp_prefs WHERE id=:u AND COALESCE(no_ads,0)=0', { ':u': u }],
    ['mp_prefs', 'UPDATE mp_prefs SET blocked=0 WHERE id=:u', { ':u': u }],
    ['sd_basket_reports', 'DELETE FROM sd_basket_reports WHERE uid=:u', { ':u': u }],
    ['sd_watches', 'DELETE FROM sd_watches WHERE uid=:u', { ':u': u }],
    ['sd_queue', 'DELETE FROM sd_queue WHERE uid=:u', { ':u': u }],
    ['sd_basket_filters', 'DELETE FROM sd_basket_filters WHERE uid=:u', { ':u': u }],
    ['sd_basket', 'DELETE FROM sd_basket WHERE uid=:u', { ':u': u }],
    ['sd_rates', 'DELETE FROM sd_rates WHERE id=:key', { ':key': 'search:' + u }],
    ['sd_updates', 'DELETE FROM sd_updates WHERE id LIKE :prefix', { ':prefix': u + ':%' }],
    ['sd_admin_records', "DELETE FROM sd_admin_records WHERE (kind='ad_delivery' AND key LIKE :delivery) OR (kind='ad_target' AND key LIKE :target)", { ':delivery': '%:' + u, ':target': '%:' + String(u).padStart(20, '0') }],
    ['sd_users', 'DELETE FROM sd_users WHERE id=:u', { ':u': u }],
  ];
}

export async function eraseOwnData(db, uid) {
  if (!Number.isSafeInteger(uid) || uid <= 0) throw new Error('Bad user id');
  const cleared = [], skipped = [];
  for (const [table, sql, params] of steps(uid)) {
    try {
      await db.run(sql, params);
      cleared.push(table);
    } catch (error) {
      if (!/no such table/i.test(String(error?.message || error))) throw error;
      skipped.push(table);
    }
  }
  return { cleared, skipped };
}
