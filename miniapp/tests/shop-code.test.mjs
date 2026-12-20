import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ingredients } from '../recipes.js';
import { SHOP_ITEMS, encodeShopList, decodeShopList } from '../shop-code.js';

test('every recipe ingredient has a shopping-list product', () => {
  const keys = new Set(SHOP_ITEMS.map(item => item[0]));
  assert.deepEqual(Object.keys(ingredients).filter(key => !keys.has(key)), []);
});

test('products added after the first release round-trip through a shopping code', () => {
  const keys = ['eggplant', 'pear', 'orange', 'mandarin', 'kiwi', 'grapes'];
  const code = encodeShopList(keys.map(key => ({ key, need: 200 })));
  assert.deepEqual(decodeShopList(code).map(item => item.key), keys);
});

test('the serverless copy of shop-code.js is the same code as the miniapp copy', () => {
  const body = path => readFileSync(new URL(path, import.meta.url), 'utf8')
    .split('\n').filter(line => !line.startsWith('// Identical copy')).join('\n');
  assert.equal(body('../../serverless/tgcloud/lib/shop-code.js'), body('../shop-code.js'));
});
