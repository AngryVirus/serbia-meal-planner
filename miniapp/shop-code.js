// Shopping list packed into a Telegram /start parameter (max 64 chars, A-Za-z0-9_-).
// Each product is 2 characters: 5 bits of product index + 7 bits of amount
// (100 g / 100 ml steps, or pieces). Identical copy: serverless/tgcloud/lib/shop-code.js.
export const SHOP_ITEMS = [
  ['flour', 'Мука', 'g'], ['buckwheat', 'Гречка', 'g'], ['beans', 'Фасоль', 'g'], ['zucchini', 'Кабачки', 'g'],
  ['spinach', 'Шпинат', 'g'], ['sourCream', 'Сметана', 'g'], ['sausage', 'Колбаса', 'g'], ['cucumber', 'Огурцы', 'g'],
  ['butter', 'Сливочное масло', 'g'], ['oats', 'Овсяные хлопья', 'g'], ['rice', 'Рис', 'g'], ['pasta', 'Макароны', 'g'],
  ['bread', 'Хлеб', 'g'], ['lentils', 'Чечевица', 'g'], ['potato', 'Картофель', 'g'], ['carrot', 'Морковь', 'g'],
  ['onion', 'Лук', 'g'], ['tomato', 'Помидоры', 'g'], ['pepper', 'Перец', 'g'], ['cabbage', 'Капуста', 'g'],
  ['apple', 'Яблоки', 'g'], ['banana', 'Бананы', 'g'], ['mushroom', 'Шампиньоны', 'g'], ['chicken', 'Куриное филе', 'g'],
  ['egg', 'Яйца', 'pcs'], ['milk', 'Молоко', 'ml'], ['yogurt', 'Йогурт', 'g'], ['cheese', 'Белый сыр', 'g'],
  ['oil', 'Подсолнечное масло', 'ml'], ['salt', 'Соль', 'g'],
];
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const SHOP_CODE = /^L(?:[A-Za-z0-9_-]{2}){1,31}$/;

export function encodeShopList(lines) {
  let code = 'L';
  for (const { key, need } of lines) {
    const index = SHOP_ITEMS.findIndex(item => item[0] === key);
    if (index < 0 || !(need > 0) || code.length >= 63) continue;
    const unit = SHOP_ITEMS[index][2];
    const amount = unit === 'pcs' ? Math.min(127, Math.ceil(need)) : need < 50 ? 0 : Math.min(127, Math.max(1, Math.round(need / 100)));
    const value = (index << 7) | amount;
    code += ALPHABET[value >> 6] + ALPHABET[value & 63];
  }
  return code.length > 1 ? code : null;
}

export function formatAmount(amount, unit) {
  if (unit === 'pcs') return `${amount} шт.`;
  if (amount === 0) return 'немного';
  const value = amount * 100;
  if (value < 1000) return `${value} ${unit === 'ml' ? 'мл' : 'г'}`;
  return `${String(value / 1000).replace('.', ',')} ${unit === 'ml' ? 'л' : 'кг'}`;
}

export function decodeShopList(code) {
  if (typeof code !== 'string' || !SHOP_CODE.test(code)) return null;
  const items = [];
  for (let i = 1; i < code.length; i += 2) {
    const value = (ALPHABET.indexOf(code[i]) << 6) | ALPHABET.indexOf(code[i + 1]);
    const item = SHOP_ITEMS[value >> 7];
    if (!item || items.some(x => x.key === item[0])) return null;
    items.push({ key: item[0], name: item[1], amount: formatAmount(value & 127, item[2]) });
  }
  return items;
}
