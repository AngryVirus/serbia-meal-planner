// Shopping list packed into a Telegram /start parameter (max 64 chars, A-Za-z0-9_-).
// Each product is 2 characters: 6 bits of product index + 6 bits of amount
// (pieces, or 100 g / 100 ml steps up to 4 kg and 500 g steps above).
// Codes starting with L are the older 5+7 bit format, still decoded for old links.
// Identical copy: serverless/tgcloud/lib/shop-code.js.
export const SHOP_ITEMS = [
  ['flour', 'Мука', 'g'], ['buckwheat', 'Гречка', 'g'], ['beans', 'Фасоль', 'g'], ['zucchini', 'Кабачки', 'g'],
  ['spinach', 'Шпинат', 'g'], ['sourCream', 'Сметана', 'g'], ['sausage', 'Колбаса', 'g'], ['cucumber', 'Огурцы', 'g'],
  ['butter', 'Сливочное масло', 'g'], ['oats', 'Овсяные хлопья', 'g'], ['rice', 'Рис', 'g'], ['pasta', 'Макароны', 'g'],
  ['bread', 'Хлеб', 'g'], ['lentils', 'Чечевица', 'g'], ['potato', 'Картофель', 'g'], ['carrot', 'Морковь', 'g'],
  ['onion', 'Лук', 'g'], ['tomato', 'Помидоры', 'g'], ['pepper', 'Перец', 'g'], ['cabbage', 'Капуста', 'g'],
  ['apple', 'Яблоки', 'g'], ['banana', 'Бананы', 'g'], ['mushroom', 'Шампиньоны', 'g'], ['chicken', 'Куриное филе', 'g'],
  ['egg', 'Яйца', 'pcs'], ['milk', 'Молоко', 'ml'], ['yogurt', 'Йогурт', 'g'], ['cheese', 'Белый сыр', 'g'],
  ['oil', 'Подсолнечное масло', 'ml'], ['salt', 'Соль', 'g'],
  ['mince', 'Мясной фарш', 'g'], ['pork', 'Свинина', 'g'], ['beef', 'Говядина', 'g'], ['cevapi', 'Чевапчичи', 'g'],
  ['pljeskavica', 'Плескавица', 'g'], ['grillSausage', 'Колбаски для гриля', 'g'], ['bacon', 'Копчёная грудинка', 'g'],
  ['fish', 'Рыбное филе', 'g'], ['tuna', 'Тунец консервированный', 'g'], ['sauerkraut', 'Квашеная капуста', 'g'],
  ['pear', 'Груши', 'g'], ['orange', 'Апельсины', 'g'], ['mandarin', 'Мандарины', 'g'],
  ['kiwi', 'Киви', 'g'], ['grapes', 'Виноград', 'g'], ['eggplant', 'Баклажаны', 'g'],
];
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const SHOP_CODE = /^[LN](?:[A-Za-z0-9_-]{2}){1,31}$/;

export function encodeShopList(lines) {
  let code = 'N';
  for (const { key, need } of lines) {
    const index = SHOP_ITEMS.findIndex(item => item[0] === key);
    if (index < 0 || !(need > 0) || code.length >= 63) continue;
    const unit = SHOP_ITEMS[index][2];
    const amount = unit === 'pcs' ? Math.min(63, Math.ceil(need))
      : need < 50 ? 0
      : need <= 4000 ? Math.max(1, Math.round(need / 100))
      : Math.min(63, 40 + Math.ceil((need - 4000) / 500));
    code += ALPHABET[index] + ALPHABET[amount];
  }
  return code.length > 1 ? code : null;
}

// value: pieces, or grams / millilitres (0 = a little).
export function formatAmount(value, unit) {
  if (unit === 'pcs') return `${value} шт.`;
  if (value === 0) return 'немного';
  if (value < 1000) return `${value} ${unit === 'ml' ? 'мл' : 'г'}`;
  return `${String(value / 1000).replace('.', ',')} ${unit === 'ml' ? 'л' : 'кг'}`;
}

export function decodeShopList(code) {
  if (typeof code !== 'string' || !SHOP_CODE.test(code)) return null;
  const old = code[0] === 'L', items = [];
  for (let i = 1; i < code.length; i += 2) {
    const a = ALPHABET.indexOf(code[i]), b = ALPHABET.indexOf(code[i + 1]);
    const index = old ? ((a << 6) | b) >> 7 : a, raw = old ? ((a << 6) | b) & 127 : b;
    const item = SHOP_ITEMS[index];
    if (!item || items.some(x => x.key === item[0])) return null;
    const value = item[2] === 'pcs' ? raw : old || raw <= 40 ? raw * 100 : 4000 + (raw - 40) * 500;
    items.push({ key: item[0], name: item[1], amount: formatAmount(value, item[2]), value, unit: item[2] });
  }
  return items;
}
