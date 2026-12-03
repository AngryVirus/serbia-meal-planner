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
];

import { ensureReminderTable } from './reminders.js';
import { ensureActivityTable } from './stats.js';

export async function wipeUserData(db) {
  await ensureReminderTable(db);
  await ensureActivityTable(db);
  for (const table of USER_DATA_TABLES) {
    await db.run(`DELETE FROM ${table}`, {});
  }
  return USER_DATA_TABLES;
}
