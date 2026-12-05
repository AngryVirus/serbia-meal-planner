// Backup utility for the bot database. Maintenance only: it is not part of the bot and is never deployed.
//   node serverless/maintenance/backup.mjs dump   <folder outside the repo>
//   node serverless/maintenance/backup.mjs verify <folder outside the repo>
//   node serverless/maintenance/backup.mjs restore <folder outside the repo> --test-app-id <id>
// Needs TGCLOUD_TOKEN (the token of the app being read) in the environment.
// Only reading operations are sent to the platform during dump and verify.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pacedManagement } from '../management-pacing.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const PAGE = 200;
const INSERT_CHUNK = 200;
const TIMEOUT_MS = 90_000;   // one cloud request may take at most 90 s
const RETRIES = 2;           // a network error or timeout is retried at most twice
const RETRY_WAIT_MS = 10_000;
const PROGRESS = 'progress.json';

export function assertOutsideRepo(dir) {
  const abs = resolve(dir);
  if (abs === REPO || abs.startsWith(REPO + sep)) throw Error('Backup folder must be outside the repository');
  return abs;
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// Only network problems and timeouts are retried. Platform answers such as a row limit or an
// invalid module are not: repeating them would not help.
export function isRetryable(err) {
  if (err?.retryable) return true;
  return /ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|fetch failed|socket hang up|network|timed? ?out/i.test(String(err?.message ?? err));
}

function withTimeout(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(Object.assign(Error(`No answer from the platform within ${ms / 1000} s`), { retryable: true })),
      ms
    );
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// One owner run of the maintenance module. `api` is the platform client (endpoints.js).
// Calls are paced by serverless/management-pacing.mjs (spaced, and waits on "Too many requests").
// On top of that: a timeout per request, and up to RETRIES repeats after a network error or timeout.
export function makeCall(api, token, pacing = {}, opts = {}) {
  const { timeoutMs = TIMEOUT_MS, retries = RETRIES, retryWaitMs = RETRY_WAIT_MS, onRetry = () => {} } = opts;
  const client = pacedManagement(api, pacing);
  const sources = {
    'endpoints/backup_dump': readFileSync(join(HERE, 'backup_dump.js'), 'utf8'),
    'lib/backup_core': readFileSync(join(HERE, 'dump-core.js'), 'utf8'),
  };
  const once = async (args) => (await client.runFunction(token, 'endpoints/backup_dump', sources, args, { ownerRun: true })).result;
  return async (args) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await withTimeout(once(args), timeoutMs);
      } catch (err) {
        if (!isRetryable(err) || attempt >= retries) throw err;
        onRetry(attempt + 1, err);
        await new Promise((r) => setTimeout(r, retryWaitMs * (attempt + 1)));
      }
    }
  };
}

// The app id is the number in the token ("app<id>:..."). It is written to the manifest.
export function appIdOf(token) {
  const m = /^app(\d+):[A-Za-z0-9_-]+$/.exec(token || '');
  if (!m) throw Error('Missing TGCLOUD_TOKEN of the app to read');
  return m[1];
}

const readText = (path) => readFileSync(path, 'utf8');

// Reads every table completely, checks counts before and after, writes files and a manifest.
// Resumable: progress.json lists every table saved and checked so far. A rerun skips those
// tables (their file must still match the recorded hash) and reads only the rest.
// Files are written only after a table has been read completely; nothing is deleted.
export async function dumpAll(call, outDir, { appId, log = () => {} }) {
  const dir = assertOutsideRepo(outDir);
  mkdirSync(dir, { recursive: true });
  const progressPath = join(dir, PROGRESS);
  const progress = existsSync(progressPath) ? JSON.parse(readText(progressPath)) : { appId, tables: {} };
  if (String(progress.appId) !== String(appId)) {
    throw Error(`This folder holds a dump of app ${progress.appId}; the token is app ${appId}. Use another folder.`);
  }
  const tables = await call({ op: 'tables' });
  writeFileSync(join(dir, 'schema.json'), JSON.stringify(tables, null, 2));
  const saved = {};
  for (const t of tables) {
    const old = progress.tables[t.name];
    if (old && existsSync(join(dir, old.file)) && sha256(readText(join(dir, old.file))) === old.sha256) {
      log(`${t.name}: saved and checked earlier (${old.rows} rows), not read again`);
      saved[t.name] = old;
      continue;
    }
    log(`reading ${t.name} ...`);
    const before = await call({ op: 'count', table: t.name });
    const rows = [];
    let cursor = 0;
    for (;;) {
      const page = await call({ op: 'page', table: t.name, after: cursor, limit: PAGE });
      rows.push(...page.rows);
      cursor = page.last;
      log(`  ${t.name}: ${rows.length} of ${before} rows`);
      if (page.rows.length < PAGE) break;
    }
    const after = await call({ op: 'count', table: t.name });
    if (rows.length !== before || after !== before) {
      throw Error(`${t.name}: read ${rows.length} rows, counted ${before} then ${after}; the bot changed the table during the dump. Run again (saved tables are kept).`);
    }
    const text = JSON.stringify(rows, null, 2);
    writeFileSync(join(dir, `${t.name}.json`), text);
    saved[t.name] = { rows: rows.length, file: `${t.name}.json`, sha256: sha256(text) };
    progress.tables[t.name] = saved[t.name];
    writeFileSync(progressPath, JSON.stringify(progress, null, 2));
    log(`  ${t.name}: ${rows.length} rows saved`);
  }
  const manifest = {
    createdAt: new Date().toISOString(),
    appId,
    tables: tables.map((t) => ({ name: t.name, ...saved[t.name] })),
  };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

// Completeness check: files against the manifest (hash and row count), and the table list
// of the live database against the dump (read-only).
export async function verifyDump(call, outDir) {
  const dir = assertOutsideRepo(outDir);
  const problems = [];
  const manifest = JSON.parse(readText(join(dir, 'manifest.json')));
  const schema = JSON.parse(readText(join(dir, 'schema.json')));
  const names = new Set(schema.map((t) => t.name));
  for (const t of manifest.tables) {
    if (!names.has(t.name)) problems.push(`${t.name}: missing from schema.json`);
    const text = readText(join(dir, t.file));
    if (sha256(text) !== t.sha256) problems.push(`${t.name}: file changed since the dump`);
    if (JSON.parse(text).length !== t.rows) problems.push(`${t.name}: row count in file differs from manifest`);
  }
  const live = await call({ op: 'tables' });
  for (const t of live) {
    if (!names.has(t.name)) problems.push(`${t.name}: exists in the database but was not in the dump`);
  }
  const rows = manifest.tables.reduce((sum, t) => sum + t.rows, 0);
  return { ok: problems.length === 0, tables: manifest.tables.length, rows, problems };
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
  const schema = JSON.parse(readText(join(dir, 'schema.json')));
  const manifest = JSON.parse(readText(join(dir, 'manifest.json')));
  if (String(manifest.appId) !== String(testAppId)) {
    throw Error(`The dump was taken from app ${manifest.appId}; restore into ${testAppId} refused`);
  }
  for (const t of schema) await call({ op: 'create', table: t.name, sql: t.sql });
  for (const t of manifest.tables) {
    const rows = JSON.parse(readText(join(dir, t.file)));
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
  const onRetry = (n, err) => console.error(`  retry ${n} of ${RETRIES} after: ${err.message}`);
  return { call: makeCall(api, token, {}, { onRetry }), appId: appIdOf(token) };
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
    const m = await dumpAll(call, dir, { appId, log: (line) => console.error(line) });
    const check = await verifyDump(call, dir);
    console.log(JSON.stringify({ ok: check.ok, appId, tables: m.tables.length, rows: check.rows, problems: check.problems }));
    if (!check.ok) process.exitCode = 1;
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
