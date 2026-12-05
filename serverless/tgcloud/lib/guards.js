// Two guards for the bot. A limit on how often one person can make the bot
// answer (payments and the "no ads" button are exempt, see planner-bot.js), and a
// claim on each Telegram update, so that a repeated delivery is handled once.
export const MESSAGES_PER_MINUTE = 40;
export const DUPLICATE = 'duplicate';
const KEEP_UPDATES = 7 * 24 * 3600 * 1000;

const TABLES = [
  'CREATE TABLE IF NOT EXISTS mp_rate(uid INTEGER PRIMARY KEY,win INTEGER NOT NULL,n INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS mp_updates(id INTEGER PRIMARY KEY,token TEXT NOT NULL,at INTEGER NOT NULL)',
];

export async function ensureGuardTables(db) {
  for (const sql of TABLES) await db.run(sql, {});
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
export async function claimUpdate(db, updateId, now = Date.now()) {
  if (!Number.isSafeInteger(updateId) || updateId <= 0) return null;
  await ensureGuardTables(db);
  const token = `${now}-${Math.random().toString(36).slice(2, 10)}`;
  await db.run('DELETE FROM mp_updates WHERE at<:old', { ':old': now - KEEP_UPDATES });
  await db.run('INSERT OR IGNORE INTO mp_updates(id,token,at) VALUES(:id,:t,:now)', { ':id': updateId, ':t': token, ':now': now });
  const row = await db.get('SELECT token FROM mp_updates WHERE id=:id', { ':id': updateId });
  return row?.token === token ? token : DUPLICATE;
}

// A claim whose handling failed is removed, so that Telegram's retry is not skipped.
export async function releaseUpdate(db, updateId, token) {
  await db.run('DELETE FROM mp_updates WHERE id=:id AND token=:t', { ':id': updateId, ':t': token });
}
