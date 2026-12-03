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

export async function applyBotProfile(api) {
  await api.setMyShortDescription({ short_description: SHORT_DESCRIPTION });
  await api.setMyDescription({ description: DESCRIPTION });
}
