// Meal planner bot: every private message gets the button that opens the
// mini app. Everyone can see what is stored about them and delete it (/privacy).
import { decodeShopList } from './shop-code.js';
import { MEAL_PLANNER_URL } from './links.js';
import { recordActivity, usageStats, statsText } from './stats.js';
import { applyBotProfile } from './bot-profile.js';
import { handleOwnerBroadcast, markReachable, openPostLink, postsReport, offerNoAds, paymentDone, paySupport, refundNoAds, NO_ADS, POSTS_COMMAND } from './broadcast.js';
import { REMIND_ON, REMIND_OFF, setReminder, reminderActive, reminderButton, withReminderButton } from './reminders.js';
import { PRIVACY_TEXT, ERASE_QUESTION, ERASE_ASK, ERASE_YES, ERASE_NO, PRIVACY_COMMAND_RE, eraseOwnData } from './privacy.js';
import { allowMessage, claimUpdate, completeUpdate, releaseUpdate, DUPLICATE } from './guards.js';

export { MEAL_PLANNER_URL };
export const OWNER_ID = 340780041;
export const STATS_COMMAND = '/stats';
export const PROFILE_COMMAND = '/set_profile';

const NO_ADS_BUTTON = new RegExp(`^${NO_ADS}\\d{0,9}$`);

const remindText = on => on
  ? '🔔 Напоминание включено: раз в неделю, по четвергам вечером, напомню собрать меню на новую неделю.'
  : '🔕 Напоминание выключено. Включите — и раз в неделю, по четвергам вечером, я напомню собрать меню по свежим ценам.';

const HELP = [
  '<b>Как пользоваться</b>',
  '',
  '1. Нажмите «🍽 Меню на неделю» внизу экрана.',
  '2. Ответьте на несколько вопросов: бюджет, сколько вас, что вы не едите, в каких магазинах покупаете.',
  '3. Получите меню на 7 дней с рецептами и ценой каждого блюда.',
  '',
  'Нажмите на блюдо, чтобы открыть рецепт. Не нравится блюдо — нажмите «Заменить». Сердечко добавляет блюдо в избранное: такие блюда будут попадаться чаще. Ответы можно поменять кнопкой «Настройки».',
  '',
  'Список покупок можно отправить сюда, в чат: нажимайте на продукт, когда положили его в корзину.',
  '',
  'Цены берутся из открытых прайсов магазинов Сербии и обновляются каждый день. Цена в магазине может немного отличаться.',
  '',
  '«🔔 Напоминание» — раз в неделю напомню собрать новое меню.',
  '',
  'Что хранится о вас и как удалить свои данные — /privacy.',
  '',
  'Вопрос по оплате звёздами — /paysupport.',
].join('\n');

const TEXT = '<b>План питания на неделю</b>\n\nНажмите «🍽 Меню на неделю» внизу экрана: приложение составит меню из рецептов по ценам магазинов Сербии.\n\nКнопки внизу можно спрятать и снова открыть значком ⌘ справа от поля ввода.';

// Buttons under the input field instead of commands. A press sends the button's
// text, which is handled as the matching command.
export const BUTTONS = { menu: '🍽 Меню на неделю', remind: '🔔 Напоминание', help: '❓ Как пользоваться' };
const OWNER_BUTTONS = { stats: '📊 Статистика', posts: '📬 Итоги рассылок', post: '📢 Объявление', ad: '🛍 Реклама' };
// Maps, not plain objects: a text such as "constructor" must not find an inherited property.
const BUTTON_COMMANDS = new Map([[BUTTONS.remind, '/remind'], [BUTTONS.help, '/help']]);
const OWNER_BUTTON_COMMANDS = new Map([[OWNER_BUTTONS.stats, '/stats'], [OWNER_BUTTONS.posts, '/posts'], [OWNER_BUTTONS.post, '/post'], [OWNER_BUTTONS.ad, '/ad']]);

export function mainKeyboard(owner = false) {
  const rows = [[{ text: BUTTONS.menu, web_app: { url: MEAL_PLANNER_URL } }], [{ text: BUTTONS.remind }, { text: BUTTONS.help }]];
  if (owner) rows.push([{ text: OWNER_BUTTONS.stats }, { text: OWNER_BUTTONS.posts }], [{ text: OWNER_BUTTONS.post }, { text: OWNER_BUTTONS.ad }]);
  return { keyboard: rows, resize_keyboard: true, is_persistent: true, input_field_placeholder: 'Выберите кнопку ниже' };
}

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

// Each Telegram update is handled once: a repeated delivery of the same update is
// skipped, and an update whose handling failed is released, so that Telegram's
// retry is not skipped.
export async function handlePlannerUpdate(update, { db, api, now = Date.now() }) {
  const claim = await claimUpdate(db, update?.update_id, now);
  if (claim === DUPLICATE) return;
  try {
    await routePlannerUpdate(update, { db, api, now });
  } catch (error) {
    if (claim) await releaseUpdate(db, update.update_id, claim);
    throw error;
  }
  if (claim) await completeUpdate(db, update.update_id, claim);
}

async function routePlannerUpdate(update, { db, api, now }) {
  const cb = update.callback_query;
  let msg = cb?.message || update.message;
  const from = cb?.from || msg?.from;
  const uid = from?.id;
  if (!Number.isSafeInteger(uid) || uid <= 0 || from.is_bot) return;
  if (msg?.chat?.type !== 'private' || msg.chat.id !== uid) return;
  // Payments and the "no ads" button are never limited: Telegram waits for the answers to them.
  const payment = (!cb && Boolean(msg.successful_payment)) || (Boolean(cb) && NO_ADS_BUTTON.test(cb.data || ''));
  if (uid !== OWNER_ID && !payment && !(await allowMessage(db, uid, now))) {
    if (cb) { try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {} }
    return;
  }
  if (!cb && typeof msg.text === 'string') {
    const text = msg.text.trim();
    const command = BUTTON_COMMANDS.get(text) || (uid === OWNER_ID ? OWNER_BUTTON_COMMANDS.get(text) : null);
    if (command) msg = { ...msg, text: command };
  }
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
  if (cb && NO_ADS_BUTTON.test(cb.data || '')) { await offerNoAds({ db, api, cb, uid }); return; }
  if (cb && uid === OWNER_ID && /^r[fp]\d{1,15}$/.test(cb.data || '')) { await refundNoAds({ db, api, cb, ownerId: OWNER_ID }); return; }
  if (!cb && msg.successful_payment) { await paymentDone({ db, api, msg, uid, ownerId: OWNER_ID, now }); return; }
  if (!cb && typeof msg.text === 'string' && /^\/paysupport(@\w+)?(\s|$)/i.test(msg.text.trim()) && uid !== OWNER_ID) { await paySupport({ db, api, msg, uid, ownerId: OWNER_ID }); return; }
  if (uid === OWNER_ID && await handleOwnerBroadcast({ db, api, msg: cb ? null : msg, cb, ownerId: OWNER_ID })) return;
  if (cb && (cb.data === ERASE_ASK || cb.data === ERASE_YES || cb.data === ERASE_NO)) {
    try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {}
    if (cb.data === ERASE_ASK) {
      await api.sendMessage({ chat_id: uid, text: ERASE_QUESTION, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🗑 Да, удалить мои данные', callback_data: ERASE_YES }], [{ text: 'Нет, оставить', callback_data: ERASE_NO }]] }, link_preview_options: { is_disabled: true } });
    } else if (cb.data === ERASE_NO) {
      await api.sendMessage({ chat_id: uid, text: 'Хорошо, ничего не удалено.' });
    } else {
      await eraseAndReport({ db, api, uid });
    }
    return;
  }
  if (!cb && typeof msg.text === 'string' && PRIVACY_COMMAND_RE.test(msg.text.trim())) {
    await api.sendMessage({ chat_id: uid, text: PRIVACY_TEXT, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🗑 Удалить мои данные', callback_data: ERASE_ASK }]] }, link_preview_options: { is_disabled: true } });
    return;
  }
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
  await api.sendMessage({ chat_id: uid, text: TEXT, parse_mode: 'HTML', reply_markup: mainKeyboard(uid === OWNER_ID), link_preview_options: { is_disabled: true } });
}

// Deletes the person's own data. The owner is told only when it fails, so that the
// failure is not silent; the person is asked to try again later.
async function eraseAndReport({ db, api, uid }) {
  try {
    await eraseOwnData(db, uid);
    await api.sendMessage({ chat_id: uid, text: '✅ Готово: ваши данные удалены, напоминание выключено.\n\nЗаписи об оплатах, если они были, сохраняются для учёта — подробнее: /privacy.' });
  } catch (error) {
    await api.sendMessage({ chat_id: uid, text: 'Не получилось удалить данные. Попробуйте позже или напишите /paysupport.' });
    try { await api.sendMessage({ chat_id: OWNER_ID, text: `Не удалось удалить данные пользователя ${uid}: ${String(error?.message || error).slice(0, 300)}` }); } catch {}
  }
}
