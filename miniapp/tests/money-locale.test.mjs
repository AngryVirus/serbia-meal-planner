import test from 'node:test';
import assert from 'node:assert/strict';
import {money, setMoneyLocale} from '../planner.js';

test('prices follow the interface language, Russian by default', () => {
  try {
    setMoneyLocale('en-GB');
    assert.equal(money(151500), '1,515 RSD');
    setMoneyLocale('sr-RS');
    assert.match(money(151500), /^1\D515 RSD$/);
    setMoneyLocale('ru-RU');
    assert.match(money(151500), /^1\D515 RSD$/);
  } finally {
    setMoneyLocale('ru-RU');
  }
});
