// Not deployed with the bot: the weekly workflow sends this module to the
// platform as an owner run (see bridge.mjs, command "remind").
import { db, api } from 'sdk';
import { sendWeeklyReminders } from '../lib/reminders.js';
import { weeklyCleanup } from '../lib/retention.js';
export default async function (input, ctx) {
  if (ctx?.ownerRun !== true) throw Error('Owner run required');
  // Clean-up first. Deleting stored link presses and returned payments waits for the owner's
  // approval (deleteHistory); operational counters are cleaned every week.
  const cleanup = await weeklyCleanup({ db, deleteHistory: false });
  const reminders = await sendWeeklyReminders({ db, api });
  return { cleanup, reminders };
}
