// Sent to the platform only by backup.mjs, as an owner run. Never deployed with the bot.
import { db } from 'sdk';
import { handle } from '../maintenance/dump-core.js';

export default async function (input, ctx) {
  if (ctx?.ownerRun !== true) throw Error('Owner run required');
  return handle(db, input);
}
