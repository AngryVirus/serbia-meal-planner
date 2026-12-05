// Two guards for the bot. A limit on how often one person can make the bot
// answer (payments and the "no ads" button are exempt, see planner-bot.js), and a
// claim on each Telegram update, so that a repeated delivery is handled once.
export const MESSAGES_PER_MINUTE = 40;
import { addColumnIfMissing } from './columns.js';
export const DUPLICATE = 'duplicate';
const KEEP_UPDATES = 7 * 24 * 3600 * 1000;

const TABLES = [
  'CREATE TABLE IF NOT EXISTS mp_rate(uid INTEGER PRIMARY KEY,win INTEGER NOT NULL,n INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS mp_updates(id INTEGER PRIMARY KEY,token TEXT NOT NULL,at INTEGER NOT NULL)',
];

// A claim that is neither finished nor released for this long belongs to a process that
// stopped (for example a crash): the next delivery of the same update takes it over.
export const STALE_CLAIM = 5 * 60 * 1000;

// Rows that may be deleted by age: handled claims, and claims that were never payments.
// An unfinished payment keeps its replay copy until it is handled (see planner-bot.js).
const PRUNABLE = 'at<:old AND (done=1 OR payload IS NULL)';

export async function ensureGuardTables(db) {
  for (const sql of TABLES) await db.run(sql, {});
  // 'done' marks an update that was handled to the end; added after the table already existed.
  // Checked with PRAGMA, and a "column exists" error is ignored, so two starts at once are safe.
  await addColumnIfMissing(db, 'mp_updates', 'done', 'INTEGER NOT NULL DEFAULT 0');
  // 'payload' is a minimal copy of a payment update, kept only until the payment is handled.
  await addColumnIfMissing(db, 'mp_updates', 'payload', 'TEXT');
}

// Counts the person's messages per minute. Returns false when they are over the limit.
export async function allowMessage(db, uid, now = Date.now()) {
  await ensureGuardTables(db);
  const minute = Math.floor(now / 60000);
  await db.run(
    'INSERT INTO mp_rate(uid,win,n) VALUES(:u,:w,1) ON CONFLICT(uid) DO UPDATE SET n=CASE WHEN win=:w THEN n+1 ELSE 1 END,win=:w',
    { ':u': uid, ':w': minute },
  );
  const row = await db.get('SELECT n FROM mp_rate WHERE uid=:u', { ':u': uid });
  return Number(row?.n) <= MESSAGES_PER_MINUTE;
}

// Claims an update by its update_id. Returns a token when this call owns the
// update, DUPLICATE when another delivery already owns it, and null when the
// update carries no id (then nothing can be compared, and it is handled).
// Every claim is a fresh row written with INSERT OR IGNORE and read back, so two
// deliveries at the same moment cannot both win.
export async function claimUpdate(db, updateId, now = Date.now(), payload = null) {
  if (!Number.isSafeInteger(updateId) || updateId <= 0) return null;
  await ensureGuardTables(db);
  const token = `${now}-${Math.random().toString(36).slice(2, 10)}`;
  await db.run(`DELETE FROM mp_updates WHERE ${PRUNABLE}`, { ':old': now - KEEP_UPDATES });
  await db.run('INSERT OR IGNORE INTO mp_updates(id,token,at,done,payload) VALUES(:id,:t,:now,0,:p)', { ':id': updateId, ':t': token, ':now': now, ':p': payload });
  const row = await db.get('SELECT token,at,done FROM mp_updates WHERE id=:id', { ':id': updateId });
  if (!row || Number(row.done)) return DUPLICATE;
  if (row.token === token) return token;
  // Another delivery holds the claim. Take it over only if that process has stopped.
  if (Number(row.at) > now - STALE_CLAIM) return DUPLICATE;
  await db.run('UPDATE mp_updates SET token=:t,at=:now WHERE id=:id AND done=0 AND token=:old', { ':id': updateId, ':t': token, ':now': now, ':old': row.token });
  const again = await db.get('SELECT token FROM mp_updates WHERE id=:id', { ':id': updateId });
  return again?.token === token ? token : DUPLICATE;
}

// Marks a claimed update as handled to the end: a later delivery of it is then skipped for good.
export async function completeUpdate(db, updateId, token) {
  // The replay copy is no longer needed once the update is handled.
  await db.run('UPDATE mp_updates SET done=1, payload=NULL WHERE id=:id AND token=:t', { ':id': updateId, ':t': token });
}

// Removes the message counters older than a day and the update claims older than the keep period.
// Both deletions are repeatable: running them again changes nothing else.
export async function pruneGuardRows(db, now = Date.now()) {
  await ensureGuardTables(db);
  await db.run('DELETE FROM mp_rate WHERE win<:w', { ':w': Math.floor(now / 60000) - 1440 });
  await db.run(`DELETE FROM mp_updates WHERE ${PRUNABLE}`, { ':old': now - KEEP_UPDATES });
}

// A claim whose handling failed. A payment keeps its replay copy and becomes due at once
// (at=0), so the next incoming update, or the next replay, handles it; any other claim is
// removed so that Telegram's retry is not skipped.
export async function releaseUpdate(db, updateId, token) {
  await db.run("UPDATE mp_updates SET token='', at=0 WHERE id=:id AND token=:t AND done=0 AND payload IS NOT NULL", { ':id': updateId, ':t': token });
  await db.run('DELETE FROM mp_updates WHERE id=:id AND token=:t AND done=0', { ':id': updateId, ':t': token });
}
