// Maintenance helpers for the backup utility (backup.mjs). Not part of the bot.
// Reads tables; insertRows / createTable are used only by restore into an empty test app.
export const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const quote = (name) => {
  if (!NAME.test(name)) throw Error(`Refused table name: ${name}`);
  return `"${name}"`;
};

// The operations the utility can request. The cloud module only checks it is an owner run.
export async function handle(db, input) {
  const op = input?.op;
  const rowsOf = (v) => (Array.isArray(v) ? v : []);
  if (op === 'tables') return listTables(db);
  if (op === 'count') return countRows(db, input.table);
  if (op === 'page') return pageRows(db, input.table, Number(input.after) || 0, Math.min(Number(input.limit) || 200, 200));
  if (op === 'create') return createTable(db, input.table, input.sql);
  if (op === 'insert') return insertRows(db, input.table, rowsOf(input.rows));
  if (op === 'append') return appendRows(db, input.table, rowsOf(input.rows));
  throw Error('Unknown operation');
}

// Every user table in the database, with its CREATE statement (the structure).
export async function listTables(db) {
  const rows = await db.all(
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    {}
  );
  return rows.map((r) => ({ name: r.name, sql: r.sql }));
}

export async function countRows(db, name) {
  const row = await db.get(`SELECT COUNT(*) AS n FROM ${quote(name)}`, {});
  return Number(row.n);
}

// Keyset paging: each page reads only its own rows (OFFSET would re-read every earlier row,
// which the platform caps per run). Returns the rows and the rowid to continue after.
export async function pageRows(db, name, afterRowid, limit) {
  const rows = await db.all(
    `SELECT rowid AS _rid, * FROM ${quote(name)} WHERE rowid > :after ORDER BY rowid LIMIT :limit`,
    { ':after': afterRowid, ':limit': limit }
  );
  return {
    rows: rows.map(({ _rid, ...row }) => row),
    last: rows.length ? rows[rows.length - 1]._rid : afterRowid,
  };
}

// Restore step 1: create a table from its stored CREATE statement, only if it is missing.
export async function createTable(db, name, sql) {
  quote(name);
  if (typeof sql !== 'string' || !/^CREATE TABLE /i.test(sql)) throw Error(`Bad CREATE statement for ${name}`);
  const exists = await db.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = :n", { ':n': name });
  if (!exists) await db.run(sql, {});
  return !exists;
}

// Restore step 2: insert rows. The first chunk requires an empty table (no overwrites);
// later chunks of the same restore use appendRows, which skips that check.
export async function insertRows(db, name, rows) {
  if ((await countRows(db, name)) !== 0) throw Error(`Table ${name} is not empty; restore refused`);
  return appendRows(db, name, rows);
}

export async function appendRows(db, name, rows) {
  if (rows.length === 0) return 0;
  const cols = Object.keys(rows[0]);
  if (!cols.every((c) => NAME.test(c))) throw Error(`Refused column name in ${name}`);
  const sql = `INSERT INTO ${quote(name)} (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((c) => `:${c}`).join(', ')})`;
  for (const row of rows) {
    const params = {};
    for (const c of cols) params[`:${c}`] = row[c] ?? null;
    await db.run(sql, params);
  }
  return rows.length;
}
