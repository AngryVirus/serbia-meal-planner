// Not deployed with the bot: the weekly workflow sends this module to the
// platform as an owner run (see bridge.mjs, command "remind").
import { db, api } from 'sdk';
import { sendWeeklyReminders } from '../lib/reminders.js';
import { weeklyCleanup } from '../lib/retention.js';
export default async function (input, ctx) {
  if (ctx?.ownerRun !== true) throw Error('Owner run required');
  // Clean-up first: stored data is kept within the periods of the privacy notice, every week.
  const cleanup = await weeklyCleanup({ db });
  const reminders = await sendWeeklyReminders({ db, api });
  return { cleanup, reminders };
}
