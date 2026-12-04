// Meal planner bot: every private message gets the button that opens the
// mini app. The owner can also wipe stored user data with an explicit command.
import { wipeUserData } from './wipe-user-data.js';
import { decodeShopList } from './shop-code.js';
import { MEAL_PLANNER_URL } from './links.js';
import { recordActivity, usageStats, statsText } from './stats.js';
import { applyBotProfile } from './bot-profile.js';
import { handleOwnerBroadcast, turnAdsOff, markReachable, openPostLink, postsReport, NO_ADS, POSTS_COMMAND } from './broadcast.js';
import { REMIND_ON, REMIND_OFF, setReminder, reminderActive, reminderButton, withReminderButton } from './reminders.js';

export { MEAL_PLANNER_URL };
export const OWNER_ID = 340780041;
export const WIPE_COMMAND = '/wipe_user_data CONFIRM';
export const STATS_COMMAND = '/stats';
export const PROFILE_COMMAND = '/set_profile';

const remindText = on => on
  ? '🔔 Напоминание включено: раз в неделю, по четвергам вечером, напомню собрать меню на новую неделю.'
  : '🔕 Напоминание выключено. Включите — и раз в неделю, по четвергам вечером, я напомню собрать меню по свежим ценам.';

const HELP = [
  '<b>Как пользоваться</b>',
  '',
  '1. Нажмите «🍽 План питания на неделю».',
  '2. Ответьте на несколько вопросов: бюджет, сколько вас, что вы не едите, в каких магазинах покупаете.',
  '3. Получите меню на 7 дней с рецептами и ценой каждого блюда.',
  '',
  'Нажмите на блюдо, чтобы открыть рецепт. Не нравится блюдо — нажмите «Заменить». Сердечко добавляет блюдо в избранное: такие блюда будут попадаться чаще. Ответы можно поменять кнопкой «Настройки».',
  '',
  'Список покупок можно отправить сюда, в чат: нажимайте на продукт, когда положили его в корзину.',
  '',
  'Цены берутся из открытых прайсов магазинов Сербии и обновляются каждый день. Цена в магазине может немного отличаться.',
  '',
  '/remind — напоминание раз в неделю собрать новое меню.',
].join('\n');

const TEXT = '<b>План питания на неделю</b>\n\nНажмите кнопку ниже: приложение составит меню из рецептов по ценам магазинов Сербии.';

export function plannerKeyboard(reminder = null) {
  const rows = [[{ text: '🍽 План питания на неделю', web_app: { url: MEAL_PLANNER_URL } }]];
  if (reminder !== null) rows.push([reminderButton(reminder)]);
  return { inline_keyboard: rows };
}

const UNCHECKED = '☐ ', CHECKED = '✅ ';

// Text above the list. Kept free of user input: names and amounts come from SHOP_ITEMS.
function listText(done, total) {
  return `🛒 <b>Список покупок</b>\nНажимайте на продукт, когда положили его в корзину.\n\nКуплено: ${done} из ${total}${done === total ? ' — всё куплено! 🎉' : ''}`;
}

export function shoppingListMessage(items, reminder = null) {
  const buttons = items.map((item, i) => ({ text: `${UNCHECKED}${item.name} ${item.amount}`, callback_data: `t${i}` }));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  rows.push([{ text: '🍽 Открыть меню', web_app: { url: MEAL_PLANNER_URL } }]);
  if (reminder !== null) rows.push([reminderButton(reminder)]);
  return { text: listText(0, items.length), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } };
}

// Toggle one product using only the keyboard already in the message: no stored state.
export function toggleListItem(markup, data) {
  if (!/^t\d{1,2}$/.test(data) || !Array.isArray(markup?.inline_keyboard)) return null;
  let found = false, done = 0, total = 0;
  const rows = markup.inline_keyboard.map(row => row.map(button => {
    if (typeof button.callback_data !== 'string' || !/^t\d{1,2}$/.test(button.callback_data)) return button;
    let text = String(button.text);
    if (button.callback_data === data) {
      found = true;
      text = text.startsWith(CHECKED) ? UNCHECKED + text.slice(CHECKED.length) : text.startsWith(UNCHECKED) ? CHECKED + text.slice(UNCHECKED.length) : text;
    }
    total++; if (text.startsWith(CHECKED)) done++;
    return { text, callback_data: button.callback_data };
  }));
  return found ? { text: listText(done, total), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } } : null;
}

export async function handlePlannerUpdate(update, { db, api }) {
  const cb = update.callback_query;
  const msg = cb?.message || update.message;
  const from = cb?.from || msg?.from;
  const uid = from?.id;
  if (!Number.isSafeInteger(uid) || uid <= 0 || from.is_bot) return;
  if (msg?.chat?.type !== 'private' || msg.chat.id !== uid) return;
  const start0 = !cb && typeof msg.text === 'string' ? msg.text.match(/^\/start ([LN][A-Za-z0-9_-]+)$/) : null;
  const items0 = start0 ? decodeShopList(start0[1]) : null;
  try { await recordActivity(db, uid, { list: Boolean(items0?.length) }); } catch {}
  try { await markReachable(db, uid); } catch {}
  if (cb && /^t\d{1,2}$/.test(cb.data || '')) {
    const next = toggleListItem(cb.message?.reply_markup, cb.data);
    try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {}
    if (next) await api.editMessageText({ chat_id: uid, message_id: cb.message.message_id, ...next });
    return;
  }
  if (cb && (cb.data === REMIND_ON || cb.data === REMIND_OFF)) {
    const on = cb.data === REMIND_ON;
    await setReminder(db, uid, on);
    try { await api.answerCallbackQuery({ callback_query_id: cb.id, text: on ? 'Готово: напомню раз в неделю собрать новое меню.' : 'Напоминания выключены.' }); } catch {}
    const markup = withReminderButton(cb.message?.reply_markup, on);
    // The /remind message also says whether it is on: update its text too.
    if (markup && /^🔔 Напоминание включено|^🔕 Напоминание выключено/.test(cb.message?.text || '')) {
      try { await api.editMessageText({ chat_id: uid, message_id: cb.message.message_id, text: remindText(on), reply_markup: markup }); } catch {}
    } else if (markup && api.editMessageReplyMarkup) { try { await api.editMessageReplyMarkup({ chat_id: uid, message_id: cb.message.message_id, reply_markup: markup }); } catch {} }
    return;
  }
  if (cb && /^l\d{1,9}$/.test(cb.data || '')) { await openPostLink({ db, api, cb, uid, ownerId: OWNER_ID }); return; }
  if (cb && new RegExp(`^${NO_ADS}\\d{0,9}$`).test(cb.data || '')) {
    await turnAdsOff(db, uid, Number(cb.data.slice(NO_ADS.length)) || 0);
    try { await api.answerCallbackQuery({ callback_query_id: cb.id, text: 'Готово: рекламу больше присылать не будем. Важные новости приложения будут приходить.', show_alert: true }); } catch {}
    const rows = (cb.message?.reply_markup?.inline_keyboard || []).map(row => row.filter(b => !String(b.callback_data || '').startsWith(NO_ADS))).filter(row => row.length);
    if (api.editMessageReplyMarkup) { try { await api.editMessageReplyMarkup({ chat_id: uid, message_id: cb.message.message_id, reply_markup: { inline_keyboard: rows } }); } catch {} }
    return;
  }
  if (uid === OWNER_ID && await handleOwnerBroadcast({ db, api, msg: cb ? null : msg, cb, ownerId: OWNER_ID })) return;
  if (cb) {
    try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {}
  }
  let reminder = null;
  try { reminder = await reminderActive(db, uid); } catch {}
  if (start0) {
    const items = items0;
    if (items?.length) {
      await api.sendMessage({ chat_id: uid, ...shoppingListMessage(items, reminder), link_preview_options: { is_disabled: true } });
      return;
    }
  }
  const command = !cb && typeof msg.text === 'string' ? msg.text.trim().split(/[\s@]/)[0] : null;
  if (command === '/help') {
    await api.sendMessage({ chat_id: uid, text: HELP, parse_mode: 'HTML', reply_markup: plannerKeyboard(reminder), link_preview_options: { is_disabled: true } });
    return;
  }
  if (command === '/remind') {
    await api.sendMessage({ chat_id: uid, text: remindText(Boolean(reminder)), reply_markup: { inline_keyboard: [[reminderButton(Boolean(reminder))]] } });
    return;
  }
  if (!cb && uid === OWNER_ID && msg.text === STATS_COMMAND) {
    await api.sendMessage({ chat_id: uid, text: statsText(await usageStats(db)), parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
    return;
  }
  if (!cb && uid === OWNER_ID && msg.text === POSTS_COMMAND) {
    await api.sendMessage({ chat_id: uid, text: await postsReport(db), parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
    return;
  }
  if (!cb && uid === OWNER_ID && msg.text === PROFILE_COMMAND) {
    let ok = true;
    try { await applyBotProfile(api, OWNER_ID); } catch { ok = false; }
    await api.sendMessage({ chat_id: uid, text: ok ? 'Готово: описание бота и меню команд обновлены. Чтобы увидеть изменения, закрой и снова открой чат с ботом.' : 'Не получилось обновить описание бота. Попробуй ещё раз позже.' });
    return;
  }
  if (!cb && msg.text === WIPE_COMMAND) {
    if (uid !== OWNER_ID) return;
    const tables = await wipeUserData(db);
    await api.sendMessage({ chat_id: uid, text: `Данные пользователей очищены: ${tables.length} таблиц.`, link_preview_options: { is_disabled: true } });
    return;
  }
  await api.sendMessage({ chat_id: uid, text: TEXT, parse_mode: 'HTML', reply_markup: plannerKeyboard(reminder), link_preview_options: { is_disabled: true } });
}
