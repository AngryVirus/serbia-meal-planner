// Texts people see in Telegram before they press "Start".
export const SHORT_DESCRIPTION = 'Меню на неделю по ценам магазинов Сербии: список покупок, рецепты и цена каждого блюда.';
export const DESCRIPTION = [
  '🍽 Составлю меню на неделю из продуктов, которые сейчас дешевле всего в магазинах Сербии: Lidl, Maxi, IDEA и других.',
  '',
  '• Укажите бюджет, сколько вас и что вы не едите',
  '• Получите меню на 7 дней с рецептами и ценой каждого блюда',
  '• Список покупок придёт сюда — отмечайте, что уже в корзине',
  '',
  'Цены обновляются каждый день. Бесплатно.',
].join('\n');

// The command menu (the "/" button). The old deals bot left /menu and /help
// there; both scopes and languages it may have used are cleared first.
export const COMMANDS = [
  { command: 'start', description: 'Собрать меню на неделю' },
  { command: 'remind', description: 'Напоминание раз в неделю' },
  { command: 'help', description: 'Как пользоваться' },
  { command: 'paysupport', description: 'Вопрос по оплате звёздами' },
];
// Seen only by the owner, in the owner's own chat.
export const OWNER_COMMANDS = [
  ...COMMANDS,
  { command: 'stats', description: 'Статистика бота' },
  { command: 'post', description: 'Объявление всем пользователям' },
  { command: 'ad', description: 'Рекламная рассылка' },
  { command: 'posts', description: 'Итоги рассылок: доставлено и нажатия' },
  { command: 'set_profile', description: 'Обновить описание и меню бота' },
];

export async function applyCommands(api, ownerId) {
  const scopes = [{ type: 'default' }, { type: 'all_private_chats' }, { type: 'all_group_chats' }, { type: 'all_chat_administrators' }];
  if (ownerId) scopes.push({ type: 'chat', chat_id: ownerId });
  for (const scope of scopes) for (const language_code of [undefined, 'ru', 'en', 'sr']) {
    try { await api.deleteMyCommands(language_code ? { scope, language_code } : { scope }); } catch {}
  }
  await api.setMyCommands({ commands: COMMANDS, scope: { type: 'default' } });
  if (ownerId) await api.setMyCommands({ commands: OWNER_COMMANDS, scope: { type: 'chat', chat_id: ownerId } });
}

export async function applyBotProfile(api, ownerId) {
  await applyCommands(api, ownerId);
  await api.setMyShortDescription({ short_description: SHORT_DESCRIPTION });
  await api.setMyDescription({ description: DESCRIPTION });
}
