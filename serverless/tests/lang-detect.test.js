import test from 'node:test';
import assert from 'node:assert/strict';
import { langOf } from '../tgcloud/lib/i18n.js';

test('Telegram language codes map to the bot interface language', () => {
  assert.equal(langOf('ru'), 'ru');
  assert.equal(langOf('en'), 'en');
  assert.equal(langOf('en-US'), 'en');
  assert.equal(langOf('sr'), 'sr');
  assert.equal(langOf('sr-Latn'), 'sr');
  // Croatian and Bosnian speakers read Serbian (Latin), as in the Mini App.
  assert.equal(langOf('hr'), 'sr');
  assert.equal(langOf('bs'), 'sr');
  assert.equal(langOf('HR'), 'sr');
  // Other languages, and a missing code, fall back to Russian.
  assert.equal(langOf('de'), 'ru');
  assert.equal(langOf(undefined), 'ru');
});
