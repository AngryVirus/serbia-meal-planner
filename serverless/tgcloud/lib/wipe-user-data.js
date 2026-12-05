// Tables that hold personal data of bot users: profiles, subscriptions,
// baskets, the notification queue, roles and blocks. Public price tables are
// not listed here.
export const USER_DATA_TABLES = [
  'sd_users',
  'sd_watches',
  'sd_queue',
  'sd_basket_reports',
  'sd_admin_records',
  'sd_rates',
  'sd_updates',
  'sd_locks',
  'mp_reminders',
  'mp_activity',
  'mp_prefs',
  'mp_posts',
  'mp_owner_state',
  'mp_clicks',
  'mp_optouts',
  'mp_payments',
];

import { ensureReminderTable } from './reminders.js';
import { ensureActivityTable } from './stats.js';
import { ensureBroadcastTables } from './broadcast.js';

export async function wipeUserData(db) {
  await ensureReminderTable(db);
  await ensureActivityTable(db);
  await ensureBroadcastTables(db);
  // Tables of the old deals bot may already be gone: skip those, clear the rest.
  const cleared = [];
  for (const table of USER_DATA_TABLES) {
    try { await db.run(`DELETE FROM ${table}`, {}); cleared.push(table); }
    catch (error) { if (!/no such table/i.test(String(error?.message || error))) throw error; }
  }
  return cleared;
}
