// Meal planner bot: every private message gets the button that opens the
// mini app. The owner can also wipe stored user data with an explicit command.
import { wipeUserData } from './wipe-user-data.js';

export const MEAL_PLANNER_URL = 'https://angryvirus.github.io/serbia-meal-planner/';
export const OWNER_ID = 340780041;
export const WIPE_COMMAND = '/wipe_user_data CONFIRM';

const TEXT = '<b>План питания на неделю</b>\n\nНажмите кнопку ниже: приложение составит меню из рецептов по ценам магазинов Сербии.';

export function plannerKeyboard() {
  return { inline_keyboard: [[{ text: '🍽 План питания на неделю', web_app: { url: MEAL_PLANNER_URL } }]] };
}

export async function handlePlannerUpdate(update, { db, api }) {
  const cb = update.callback_query;
  const msg = cb?.message || update.message;
  const from = cb?.from || msg?.from;
  const uid = from?.id;
  if (!Number.isSafeInteger(uid) || uid <= 0 || from.is_bot) return;
  if (msg?.chat?.type !== 'private' || msg.chat.id !== uid) return;
  if (cb) {
    try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {}
  }
  if (!cb && msg.text === WIPE_COMMAND) {
    if (uid !== OWNER_ID) return;
    const tables = await wipeUserData(db);
    await api.sendMessage({ chat_id: uid, text: `Данные пользователей очищены: ${tables.length} таблиц.`, link_preview_options: { is_disabled: true } });
    return;
  }
  await api.sendMessage({ chat_id: uid, text: TEXT, parse_mode: 'HTML', reply_markup: plannerKeyboard(), link_preview_options: { is_disabled: true } });
}
