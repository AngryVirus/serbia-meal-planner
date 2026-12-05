import test from 'node:test';
import assert from 'node:assert/strict';
import {plausibleSource, publishedCatalog} from '../catalog.mjs';

// Published rows of one store: twelve products, regular prices in cents, per 1000 units.
const shelf=(factor=1,count=12)=>Array.from({length:count},(_,i)=>({ingredient:'carrot',amount:1000,source:'shop',format:'Shop',name:`produkt ${i}`,regular:Math.round((300+50*i)*factor*100),discount:null,date:'2026-12-05'}));

test('a normal day passes: prices move by a few percent', () => {
  assert.equal(plausibleSource(shelf(1.03), shelf(1)).ok, true);
});

test('a feed whose prices jump by a factor of 100 is held back', () => {
  const check = plausibleSource(shelf(100), shelf(1));
  assert.equal(check.ok, false);
  assert.match(check.reason, /moved ×100/);
});

test('a truncated feed (a quarter of the products) is held back', () => {
  const check = plausibleSource(shelf(1).slice(0, 3), shelf(1));
  assert.equal(check.ok, false);
  assert.match(check.reason, /only 25 %/);
});

test('a promotion does not count: only the regular price is compared', () => {
  const promo = shelf(1).map(r => ({ ...r, discount: Math.round(r.regular / 2), begin: '2026-12-05', end: '2026-12-20' }));
  assert.equal(plausibleSource(promo, shelf(1)).ok, true);
});

test('a pack size change at the same price per unit is not a price change', () => {
  // Same product, half the pack at half the price: the price per unit is the same.
  const halfPack = shelf(1).map(r => ({ ...r, amount: 500, regular: r.regular / 2 }));
  assert.equal(plausibleSource(halfPack, shelf(1)).ok, true);
});

test('a few products that jump do not hold back the store; many do', () => {
  const few = shelf(1).map((r, i) => (i === 0 ? { ...r, regular: r.regular * 4 } : r));
  assert.equal(plausibleSource(few, shelf(1)).ok, true, '1 of 12 is allowed');
  const many = shelf(1).map((r, i) => (i < 3 ? { ...r, regular: r.regular * 4 } : r));
  assert.equal(plausibleSource(many, shelf(1)).ok, false, '3 of 12 is not');
});

test('a store with too few published prices has nothing to compare against', () => {
  assert.equal(plausibleSource(shelf(10, 3), shelf(1, 3)).ok, true);
});

// Raw offers as the collector writes them, with names the classifier reads as carrots.
const WEIGHTS = ['500G', '750G', '1KG', '2KG', '3KG', '4KG', '5KG', '6KG', '7KG', '8KG', '9KG', '10KG'];
const rawOffers = (day, factor) => WEIGHTS.map((w, i) => ({ name: `${w} SARGAREPA CELA`, format: 'Shop', unit: 'kom', regular: Math.round((300 + 50 * i) * factor * 100), discount: null, begin: null, end: null, date: day }));
const snapshot = (day, { good = 1, bad = 1, failures = [], onlyGood = false } = {}) => ({
  fetchedAt: `${day}T06:00:00+00:00`,
  sources: [
    { source: { alias: 'good', name: 'Good store', id: 'g1' }, date: day, offers: rawOffers(day, good) },
    ...(onlyGood ? [] : [{ source: { alias: 'bad', name: 'Bad store', id: 'b1' }, date: day, offers: rawOffers(day, bad) }]),
  ],
  failures,
});

test('a store whose new prices fail the check keeps its last good rows; the others are refreshed', () => {
  const first = publishedCatalog(snapshot('2026-12-04'), null);
  assert.equal(first.held.length, 0);
  const previous = { offers: first.offers, sources: first.sources };
  const next = publishedCatalog(snapshot('2026-12-05', { good: 1.03, bad: 100 }), previous);
  const goodRows = next.offers.filter(o => o.source === 'good');
  assert.equal(goodRows.length, 12);
  assert.ok(goodRows.every(o => o.date === '2026-12-05'), 'the healthy store is published fresh');
  assert.deepEqual(next.offers.filter(o => o.source === 'bad'), first.offers.filter(o => o.source === 'bad'), 'the last good rows are kept as they were');
  assert.equal(next.sources.find(s => s.alias === 'bad').date, '2026-12-04');
  assert.equal(next.sources.find(s => s.alias === 'good').date, '2026-12-05');
  assert.deepEqual(next.held.map(h => h.source), ['bad']);
  assert.match(next.failures.find(f => f.source === 'bad').reason, /^implausible: typical price moved/);
});

test('a store that failed to download keeps its last published rows', () => {
  const first = publishedCatalog(snapshot('2026-12-04'), null);
  const previous = { offers: first.offers, sources: first.sources };
  const next = publishedCatalog(snapshot('2026-12-05', { onlyGood: true, failures: [{ source: 'bad', reason: 'http_503' }] }), previous);
  assert.deepEqual(next.offers.filter(o => o.source === 'bad'), first.offers.filter(o => o.source === 'bad'));
  assert.equal(next.sources.find(s => s.alias === 'bad').date, '2026-12-04');
  assert.deepEqual(next.failures, [{ source: 'bad', reason: 'http_503' }]);
});

test('the export writes the guarded catalog and logs the held store', async () => {
  const { mkdtemp, writeFile, readFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join, dirname } = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const dir = await mkdtemp(join(tmpdir(), 'catalog-guard-'));
  const first = publishedCatalog(snapshot('2026-12-04'), null);
  const out = join(dir, 'catalog.json');
  await writeFile(out, JSON.stringify({ offers: first.offers, sources: first.sources, failures: [] }));
  const input = join(dir, 'snapshot.json');
  await writeFile(input, JSON.stringify(snapshot('2026-12-05', { good: 1, bad: 100 })));
  const exporter = join(dirname(fileURLToPath(import.meta.url)), '..', 'export-catalog.mjs');
  const log = execFileSync(process.execPath, [exporter, input, out], { encoding: 'utf8' });
  assert.match(log, /"status":"kept_previous"/);
  const written = JSON.parse(await readFile(out, 'utf8'));
  assert.equal(written.offers.filter(o => o.source === 'bad').length, 12);
  assert.ok(written.offers.filter(o => o.source === 'bad').every(o => o.date === '2026-12-04'));
  assert.equal(written.failures[0].source, 'bad');
});
