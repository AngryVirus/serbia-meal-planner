import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {policy, metaTag} from '../csp.mjs';

const body = "(function(){var v='abc';fetch('./version.json',{cache:'no-store'})})()";
const hash = 'sha256-' + createHash('sha256').update(body, 'utf8').digest('base64');

test('the inline version check is allowed by its exact hash', () => {
  assert.ok(policy(body).includes(`script-src 'self' https://telegram.org '${hash}'`));
  assert.notEqual(policy(body + ' '), policy(body), 'a changed script needs a new hash');
});

test('scripts never get unsafe-inline, unsafe-eval or wildcards', () => {
  const scripts = policy(body).split(';').find(d => d.trim().startsWith('script-src'));
  assert.doesNotMatch(scripts, /unsafe-inline|unsafe-eval|\*/);
});

test('no wildcard sources, no frame-ancestors in a meta tag, no plugins', () => {
  const p = policy(body);
  assert.doesNotMatch(p, /\*/);
  assert.doesNotMatch(p, /frame-ancestors/);
  assert.match(p, /object-src 'none'/);
  assert.match(p, /default-src 'self'/);
});

test('the Telegram script and the fonts are the only hosts outside this site', () => {
  const outside = [...new Set([...policy(body).matchAll(/https:\/\/[^\s;']+/g)].map(m => m[0]))].sort();
  assert.deepEqual(outside, ['https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://telegram.org']);
});

test('the meta tag carries the policy', () => {
  assert.equal(metaTag('a b'), '<meta http-equiv="Content-Security-Policy" content="a b">');
});
