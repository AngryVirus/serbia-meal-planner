// Weekly clean-up of stored data, run by the existing weekly job (jobs/remind.js), so that it
// does not depend on the owner using /posts or sending a broadcast. Each part is independent:
// one failing part is reported and does not stop the others. Every part can be run again safely.
import { pruneOldClicks, prunePayments } from './broadcast.js';
import { pruneGuardRows } from './guards.js';

export async function weeklyCleanup({ db, now = Date.now() }) {
  const report = {};
  const parts = [
    ['link_presses_90_days', () => pruneOldClicks(db, now)],
    ['returned_payments_3_years', () => prunePayments(db, now)],
    ['message_counters_and_update_claims', () => pruneGuardRows(db, now)],
  ];
  for (const [name, run] of parts) {
    try { await run(); report[name] = 'ok'; }
    catch (error) { report[name] = `failed: ${String(error?.message || error)}`; }
  }
  return report;
}
