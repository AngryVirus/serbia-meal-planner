// Not deployed with the bot: the weekly workflow sends this module to the
// platform as an owner run (see bridge.mjs, command "remind").
import { db, api } from 'sdk';
import { sendWeeklyReminders } from '../lib/reminders.js';
export default async function (input, ctx) {
  if (ctx?.ownerRun !== true) throw Error('Owner run required');
  return sendWeeklyReminders({ db, api });
}
