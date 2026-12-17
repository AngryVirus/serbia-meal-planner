import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateCatalog, selectPrevious, commitVerifiedCatalog, knownSources, LIMITS } from '../catalog-verify.mjs';
import { publishedCatalog } from '../catalog.mjs';

const known = await knownSources();
const NOW = Date.parse('2026-12-05T12:00:00Z');
const NEXT_DAY = Date.parse('2026-12-06T12:00:00Z');
const WEIGHTS = ['500G', '750G', '1KG', '2KG', '3KG', '4KG', '5KG', '6KG', '7KG', '8KG', '9KG', '10KG'];
const raw = (day, factor = 1) => WEIGHTS.map((w, i) => ({ name: `${w} SARGAREPA CELA`, format: 'Shop', unit: 'kom', regular: Math.round((300 + 50 * i) * factor * 100), discount: null, begin: null, end: null, date: day }));

// Two real stores from collector/sources.json; `gomex` can be given a different price factor.
const snap = (day, { lidl = 1, gomex = 1, failures = [], onlyLidl = false } = {}) => ({
  fetchedAt: `${day}T06:00:00+00:00`,
  sources: [
    { source: { alias: 'lidl', name: 'Lidl', id: known.get('lidl').id }, date: day, offers: raw(day, lidl) },
    ...(onlyLidl ? [] : [{ source: { alias: 'gomex', name: 'Gomex DOO', id: known.get('gomex').id }, date: day, offers: raw(day, gomex) }]),
  ],
  failures,
});
const catalogOf = (snapshot, published) => ({
  schema: 1, fetchedAt: snapshot.fetchedAt, license: 'Serbian Open Data License',
  sources: published.sources, failures: published.failures, offers: published.offers,
});
const fresh = () => JSON.parse(JSON.stringify(catalogOf(snap('2026-12-04'), publishedCatalog(snap('2026-12-04'), null))));
const tmp = () => mkdtemp(join(tmpdir(), 'catalog-store-'));

test('a verified catalog passes the check', () => {
  assert.deepEqual(validateCatalog(fresh(), { known, now: NOW }), { ok: true, reason: 'ok' });
});

const broken = {
  'an extra field such as a user id': d => { d.offers[0].uid = 5; },
  'an extra field at the top level': d => { d.token = 'x'; },
  'a store that is not in the collector list': d => { d.sources[0].alias = 'shop'; d.offers.forEach(o => { o.source = 'shop'; }); },
  'a store link that does not match its id': d => { d.sources[0].url = 'https://data.gov.rs/sr/datasets/000000000000000000000000/'; },
  'a store name that changed': d => { d.sources[0].name = 'Lidl Srbija'; d.offers.forEach(o => { o.store = 'Lidl Srbija'; }); },
  'an unknown ingredient': d => { d.offers[0].ingredient = 'unobtainium'; },
  'a negative amount': d => { d.offers[0].amount = -1; },
  'an absurd price': d => { d.offers[0].regular = 1e12; },
  'a price dated in the future': d => { d.offers[0].date = '2027-01-01'; },
  'a date that does not exist': d => { d.offers[0].date = '2026-02-30'; },
  'a price count that does not match': d => { d.sources[0].count += 1; },
  'a different schema': d => { d.schema = 2; },
  'too many prices': d => { d.offers = Array.from({ length: LIMITS.offers + 1 }, () => d.offers[0]); },
};
for (const [name, mutate] of Object.entries(broken)) {
  test(`a catalog with ${name} is refused`, () => {
    const data = fresh();
    mutate(data);
    assert.equal(validateCatalog(data, { known, now: NOW }).ok, false);
  });
}

test('a corrupt or unexpected candidate is skipped and the next verified one is chosen', async () => {
  const dir = await tmp();
  const corruptJson = join(dir, 'a.json'); await writeFile(corruptJson, '{"schema":1,');
  const wrongSchema = join(dir, 'b.json'); await writeFile(wrongSchema, JSON.stringify({ ...fresh(), schema: 2 }));
  const good = join(dir, 'c.json'); await writeFile(good, JSON.stringify(fresh()));
  const out = join(dir, 'out.json');
  const result = await selectPrevious(out, [corruptJson, wrongSchema, good], { known, now: NOW });
  assert.equal(result.selected, 'c.json');
  assert.deepEqual(result.refused.map(r => r.file), ['a.json', 'b.json']);
  assert.deepEqual(JSON.parse(await readFile(out, 'utf8')), fresh());
});

test('an unavailable live catalog and an unavailable cache fall back to the repository copy, with its own dates', async () => {
  const dir = await tmp();
  const repo = join(dir, 'repo.json');
  await writeFile(repo, JSON.stringify(fresh()));
  const out = join(dir, 'out.json');
  const result = await selectPrevious(out, [join(dir, 'live-missing.json'), join(dir, 'cache-missing.json'), repo], { known, now: NOW });
  assert.equal(result.selected, 'repo.json');
  assert.equal(result.refused.length, 2);
  const chosen = JSON.parse(await readFile(out, 'utf8'));
  assert.ok(chosen.offers.every(o => o.date === '2026-12-04'), 'the repository copy keeps its real date, it is not re-dated');
});

test('the live catalog is preferred over the cache when both are available', async () => {
  const dir = await tmp();
  const live = join(dir, 'live.json'); await writeFile(live, JSON.stringify(fresh()));
  const cacheData = { ...fresh(), fetchedAt: '2026-12-03T06:00:00+00:00' };
  const cache = join(dir, 'cache.json'); await writeFile(cache, JSON.stringify(cacheData));
  const result = await selectPrevious(join(dir, 'out.json'), [live, cache], { known, now: NOW });
  assert.equal(result.selected, 'live.json');
});

test('when no candidate is verified nothing is chosen and nothing is written', async () => {
  const dir = await tmp();
  const out = join(dir, 'out.json');
  const result = await selectPrevious(out, [join(dir, 'missing.json')], { known, now: NOW });
  assert.equal(result.selected, null);
  await assert.rejects(readFile(out, 'utf8'));
});

test('a failed publish leaves the last verified catalog byte for byte as it was', async () => {
  const dir = await tmp();
  const file = join(dir, 'catalog.json');
  await commitVerifiedCatalog(file, fresh(), { known, now: NOW });
  const before = await readFile(file, 'utf8');
  const broken = fresh();
  broken.offers[0].ingredient = 'unobtainium';
  await assert.rejects(commitVerifiedCatalog(file, broken, { known, now: NOW }), /Catalog not written/);
  assert.equal(await readFile(file, 'utf8'), before);
});

test('sequential updates: a store that fails one day keeps its rows with their date, and the next day publishes it again', async () => {
  const dir = await tmp();
  const out = join(dir, 'out.json'), cache = join(dir, 'cache.json'), live = join(dir, 'live-missing.json');
  // Day 1: both stores publish. The verified catalog is then kept in the cache.
  const s1 = snap('2026-12-04');
  await commitVerifiedCatalog(out, catalogOf(s1, publishedCatalog(s1, null)), { known, now: NOW });
  await copyFile(out, cache);
  // Day 2: live is unavailable, so the cache is the previous catalog. Gomex's feed jumps ×100 and is held.
  await selectPrevious(out, [live, cache], { known, now: NOW });
  const prev2 = JSON.parse(await readFile(out, 'utf8'));
  const s2 = snap('2026-12-05', { gomex: 100 });
  const day2 = catalogOf(s2, publishedCatalog(s2, prev2));
  await commitVerifiedCatalog(out, day2, { known, now: NOW });
  assert.ok(day2.offers.filter(o => o.source === 'gomex').every(o => o.date === '2026-12-04'), 'day 2: the held store keeps its old rows and their old date');
  assert.ok(day2.offers.filter(o => o.source === 'lidl').every(o => o.date === '2026-12-05'), 'day 2: the healthy store is fresh');
  await copyFile(out, cache);
  // Day 3: the feed is normal again. Its check runs against the rows kept on day 2.
  await selectPrevious(out, [live, cache], { known, now: NEXT_DAY });
  const prev3 = JSON.parse(await readFile(out, 'utf8'));
  const s3 = snap('2026-12-06', { gomex: 1.02 });
  const day3 = catalogOf(s3, publishedCatalog(s3, prev3));
  await commitVerifiedCatalog(out, day3, { known, now: NEXT_DAY });
  assert.ok(day3.offers.filter(o => o.source === 'gomex').every(o => o.date === '2026-12-06'), 'day 3: the store is fresh again');
  assert.equal(validateCatalog(day3, { known, now: NEXT_DAY }).ok, true);
});

test('a failed collection (no store downloaded) keeps the last verified prices with their own dates', async () => {
  const dir = await tmp();
  const out = join(dir, 'out.json');
  const s1 = snap('2026-12-04');
  const day1 = catalogOf(s1, publishedCatalog(s1, null));
  await commitVerifiedCatalog(out, day1, { known, now: NOW });
  const down = { fetchedAt: '2026-12-05T06:00:00+00:00', sources: [], failures: [{ source: 'lidl', reason: 'http_503' }, { source: 'gomex', reason: 'network_error' }] };
  const kept = catalogOf(down, publishedCatalog(down, day1));
  await commitVerifiedCatalog(out, kept, { known, now: NEXT_DAY });
  assert.deepEqual(kept.offers, day1.offers, 'the prices are the same as yesterday');
  assert.ok(kept.offers.every(o => o.date === '2026-12-04'), 'and they still say when they were collected');
});

test('targeted recovery preserves untouched stores and rejects a later download of older prices',()=>{
  const before=fresh();
  const retry={...snap('2026-12-05',{onlyLidl:true}),skipped:['gomex']};
  const after=publishedCatalog(retry,before);
  assert.deepEqual(after.offers.filter(o=>o.source==='gomex'),before.offers.filter(o=>o.source==='gomex'));
  assert.equal(after.sources.find(s=>s.alias==='lidl').date,'2026-12-05');
  assert.deepEqual(after.failures,[]);
  const stale=publishedCatalog(snap('2026-12-04'),after);
  assert.deepEqual(stale.offers.filter(o=>o.source==='lidl'),after.offers.filter(o=>o.source==='lidl'));
  assert.equal(stale.sources.find(s=>s.alias==='lidl').date,'2026-12-05');
  assert.equal(stale.failures[0].source,'lidl');
});
