import { db, api } from 'sdk';
import { handlePlannerUpdate } from '../lib/planner-bot.js';
export default async function (message, ctx) {
  return handlePlannerUpdate(ctx?.update || { message }, { db, api });
}
