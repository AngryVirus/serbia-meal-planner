// Backup utility for the bot database. Maintenance only: it is not part of the bot and is never deployed.
//   node serverless/maintenance/backup.mjs dump   <folder outside the repo>
//   node serverless/maintenance/backup.mjs verify <folder outside the repo>
//   node serverless/maintenance/backup.mjs restore <folder outside the repo> --test-app-only
// Needs TGCLOUD_TOKEN (the token of the app being read) in the environment.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const PAGE = 500;
const INSERT_CHUNK = 200;

export function assertOutsideRepo(dir) {
  const abs = resolve(dir);
  if (abs === REPO || abs.startsWith(REPO + sep)) throw Error('Backup folder must be outside the repository');
  return abs;
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// One owner run of the maintenance module. `api` is the platform client (endpoints.js).
export function makeCall(api, token) {
  const sources = {
    'endpoints/backup-dump': readFileSync(join(HERE, 'dump-module.js'), 'utf8'),
    'maintenance/dump-core': readFileSync(join(HERE, 'dump-core.js'), 'utf8'),
  };
  return async (args) => (await api.runFunction(token, 'endpoints/backup-dump', sources, args, { ownerRun: true })).result;
}

// The app id is the number in the token ("app<id>:..."). It is written to the manifest.
export function appIdOf(token) {
  const m = /^app(\d+):[A-Za-z0-9_-]+$/.exec(token || '');
  if (!m) throw Error('Missing TGCLOUD_TOKEN of the app to read');
  return m[1];
}

// Reads every table completely, checks counts before and after, writes files and a manifest.
export async function dumpAll(call, outDir, { appId }) {
  const dir = assertOutsideRepo(outDir);
  mkdirSync(dir, { recursive: true });
  const tables = await call({ op: 'tables' });
  const manifest = { createdAt: new Date().toISOString(), appId, tables: [] };
  writeFileSync(join(dir, 'schema.json'), JSON.stringify(tables, null, 2));
  for (const t of tables) {
    const before = await call({ op: 'count', table: t.name });
    const rows = [];
    for (let offset = 0; ; offset += PAGE) {
      const page = await call({ op: 'page', table: t.name, offset, limit: PAGE });
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    const after = await call({ op: 'count', table: t.name });
    if (rows.length !== before || after !== before) {
      throw Error(`${t.name}: read ${rows.length} rows, counted ${before} then ${after}; the bot changed the table during the dump. Run again.`);
    }
    const text = JSON.stringify(rows, null, 2);
    writeFileSync(join(dir, `${t.name}.json`), text);
    manifest.tables.push({ name: t.name, rows: rows.length, file: `${t.name}.json`, sha256: sha256(text) });
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

// Checks files against the manifest, then compares with the live database.
export async function verifyDump(call, outDir) {
  const dir = assertOutsideRepo(outDir);
  const problems = [];
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const schema = JSON.parse(readFileSync(join(dir, 'schema.json'), 'utf8'));
  const names = new Set(schema.map((t) => t.name));
  for (const t of manifest.tables) {
    if (!names.has(t.name)) problems.push(`${t.name}: missing from schema.json`);
    const text = readFileSync(join(dir, t.file), 'utf8');
    if (sha256(text) !== t.sha256) problems.push(`${t.name}: file changed since the dump`);
    if (JSON.parse(text).length !== t.rows) problems.push(`${t.name}: row count in file differs from manifest`);
  }
  const live = await call({ op: 'tables' });
  for (const t of live) {
    if (!names.has(t.name)) problems.push(`${t.name}: exists in the database but was not in the dump`);
  }
  return { ok: problems.length === 0, tables: manifest.tables.length, problems };
}

// Restores into the test app only. Two checks, both must pass:
//   1. the app id in the token equals the --test-app-id typed by the owner;
//   2. the dump was taken from that same app id (manifest.appId).
// Inserts also refuse any non-empty table, so a restore cannot overwrite live data.
export async function restoreDump(call, outDir, { testAppId, appId }) {
  if (!testAppId) throw Error('Restore needs --test-app-id <id of the TEST app>');
  if (String(testAppId) !== String(appId)) {
    throw Error(`Token belongs to app ${appId}, not to the test app ${testAppId}; restore refused`);
  }
  const dir = assertOutsideRepo(outDir);
  const schema = JSON.parse(readFileSync(join(dir, 'schema.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  if (String(manifest.appId) !== String(testAppId)) {
    throw Error(`The dump was taken from app ${manifest.appId}; restore into ${testAppId} refused`);
  }
  for (const t of schema) await call({ op: 'create', table: t.name, sql: t.sql });
  for (const t of manifest.tables) {
    const rows = JSON.parse(readFileSync(join(dir, t.file), 'utf8'));
    if (rows.length === 0) continue;
    // insert refuses a non-empty table, so only the first chunk may use the check; later chunks are inserted as they follow.
    await call({ op: 'insert', table: t.name, rows: rows.slice(0, INSERT_CHUNK) });
    for (let i = INSERT_CHUNK; i < rows.length; i += INSERT_CHUNK) {
      await call({ op: 'append', table: t.name, rows: rows.slice(i, i + INSERT_CHUNK) });
    }
    const live = await call({ op: 'count', table: t.name });
    if (live !== t.rows) throw Error(`${t.name}: restored ${live} rows, expected ${t.rows}`);
  }
  return { restored: manifest.tables.map((t) => `${t.name}:${t.rows}`) };
}

async function realCall() {
  for (const key of ['TGCLOUD_DEBUG', 'TG_CLOUD_API_URL', 'TGCLOUD_BETA']) delete process.env[key];
  const api = await import(new URL('../node_modules/@tgcloud/cli/src/api/endpoints.js', import.meta.url).href);
  const token = process.env.TGCLOUD_TOKEN;
  return { call: makeCall(api, token), appId: appIdOf(token) };
}

async function main() {
  const [command, dir, ...rest] = process.argv.slice(2);
  const flagAt = rest.indexOf('--test-app-id');
  const testAppId = flagAt >= 0 ? rest[flagAt + 1] : undefined;
  if (!['dump', 'verify', 'restore'].includes(command) || !dir) {
    console.error('Usage: backup.mjs dump|verify <folder outside the repo>\n       backup.mjs restore <folder> --test-app-id <id of the test app>');
    process.exit(2);
  }
  const { call, appId } = await realCall();
  if (command === 'dump') {
    const m = await dumpAll(call, dir, { appId });
    console.log(JSON.stringify({ ok: true, appId, tables: m.tables.map((t) => `${t.name}:${t.rows}`) }));
  } else if (command === 'verify') {
    const r = await verifyDump(call, dir);
    console.log(JSON.stringify(r));
    if (!r.ok) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await restoreDump(call, dir, { testAppId, appId })));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
