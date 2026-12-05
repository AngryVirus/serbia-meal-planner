// Texts people see in Telegram before they press "Start". One set per language:
// Russian is the default, Serbian and English are sent with their language code.
export const PROFILE = {
  ru: {
    short: 'Меню на неделю по ценам магазинов Сербии: список покупок, рецепты и цена каждого блюда.',
    description: [
      '🍽 Составлю меню на неделю из продуктов, которые сейчас дешевле всего в магазинах Сербии: Lidl, Maxi, IDEA и других.',
      '',
      '• Укажите бюджет, сколько вас и что вы не едите',
      '• Получите меню на 7 дней с рецептами и ценой каждого блюда',
      '• Список покупок придёт сюда — отмечайте, что уже в корзине',
      '',
      'Цены обновляются каждый день. Бесплатно.',
    ].join('\n'),
    commands: [
      { command: 'start', description: 'Собрать меню на неделю' },
      { command: 'remind', description: 'Напоминание раз в неделю' },
      { command: 'help', description: 'Как пользоваться' },
      { command: 'paysupport', description: 'Вопрос по оплате звёздами' },
    ],
  },
  sr: {
    short: 'Jelovnik za nedelju po cenama prodavnica u Srbiji: spisak za kupovinu, recepti i cena svakog jela.',
    description: [
      '🍽 Sastavljam jelovnik za nedelju od namirnica koje su trenutno najjeftinije u prodavnicama u Srbiji: Lidl, Maxi, IDEA i drugim.',
      '',
      '• Unesite budžet, koliko vas je i šta ne jedete',
      '• Dobićete jelovnik za 7 dana sa receptima i cenom svakog jela',
      '• Spisak za kupovinu dolazi ovde — označavajte šta je već u korpi',
      '',
      'Cene se ažuriraju svakog dana. Besplatno.',
    ].join('\n'),
    commands: [
      { command: 'start', description: 'Sastavi jelovnik za nedelju' },
      { command: 'remind', description: 'Podsetnik jednom nedeljno' },
      { command: 'help', description: 'Kako se koristi' },
      { command: 'paysupport', description: 'Pitanje o plaćanju zvezdama' },
    ],
  },
  en: {
    short: 'Weekly menu with Serbian shop prices: shopping list, recipes and the price of every dish.',
    description: [
      '🍽 I will make a weekly menu from the products that are cheapest right now in Serbian shops: Lidl, Maxi, IDEA and others.',
      '',
      '• Tell me your budget, how many you are and what you do not eat',
      '• Get a 7-day menu with recipes and the price of every dish',
      '• The shopping list comes here — mark what is already in the basket',
      '',
      'Prices are updated every day. Free.',
    ].join('\n'),
    commands: [
      { command: 'start', description: 'Make a weekly menu' },
      { command: 'remind', description: 'Reminder once a week' },
      { command: 'help', description: 'How to use' },
      { command: 'paysupport', description: 'Question about payment with Stars' },
    ],
  },
};

// Seen only by the owner, in the owner's own chat (Russian only).
export const OWNER_COMMANDS = [
  ...PROFILE.ru.commands,
  { command: 'stats', description: 'Статистика бота' },
  { command: 'post', description: 'Объявление всем пользователям' },
  { command: 'ad', description: 'Рекламная рассылка' },
  { command: 'posts', description: 'Итоги рассылок: доставлено и нажатия' },
  { command: 'set_profile', description: 'Обновить описание и меню бота' },
];

// The command menus, kept for the default scope (Russian) and for each language.
export const COMMANDS = PROFILE.ru.commands;

export async function applyCommands(api, ownerId) {
  const scopes = [{ type: 'default' }, { type: 'all_private_chats' }, { type: 'all_group_chats' }, { type: 'all_chat_administrators' }];
  if (ownerId) scopes.push({ type: 'chat', chat_id: ownerId });
  for (const scope of scopes) for (const language_code of [undefined, 'ru', 'en', 'sr']) {
    try { await api.deleteMyCommands(language_code ? { scope, language_code } : { scope }); } catch {}
  }
  await api.setMyCommands({ commands: PROFILE.ru.commands, scope: { type: 'default' } });
  await api.setMyCommands({ commands: PROFILE.sr.commands, scope: { type: 'default' }, language_code: 'sr' });
  await api.setMyCommands({ commands: PROFILE.en.commands, scope: { type: 'default' }, language_code: 'en' });
  if (ownerId) await api.setMyCommands({ commands: OWNER_COMMANDS, scope: { type: 'chat', chat_id: ownerId } });
}

export async function applyBotProfile(api, ownerId) {
  await applyCommands(api, ownerId);
  await api.setMyShortDescription({ short_description: PROFILE.ru.short });
  await api.setMyDescription({ description: PROFILE.ru.description });
  for (const lang of ['sr', 'en']) {
    await api.setMyShortDescription({ short_description: PROFILE[lang].short, language_code: lang });
    await api.setMyDescription({ description: PROFILE[lang].description, language_code: lang });
  }
}
