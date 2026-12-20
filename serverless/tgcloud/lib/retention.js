// Weekly clean-up of stored data, run by the existing weekly job (jobs/remind.js), so that it
// does not depend on the owner using /posts or sending a broadcast. Each part is independent:
// one failing part is reported and does not stop the others. Every part can be run again safely.
// deleteHistory=false holds back the two parts that delete stored history (link presses, returned
// payments) until the owner approves it. Operational counters are always cleaned.
import { pruneOldClicks, prunePayments } from './broadcast.js';
import { pruneGuardRows } from './guards.js';

export async function weeklyCleanup({ db, now = Date.now(), deleteHistory = true }) {
  const report = {};
  const parts = [
    ['link_presses_90_days', () => pruneOldClicks(db, now), deleteHistory],
    ['returned_payments_3_years', () => prunePayments(db, now), deleteHistory],
    ['message_counters_and_update_claims', () => pruneGuardRows(db, now), true],
  ];
  for (const [name, run, enabled] of parts) {
    if (!enabled) { report[name] = 'held: the owner has not approved deleting this history'; continue; }
    try { await run(); report[name] = 'ok'; }
    catch (error) { report[name] = `failed: ${String(error?.message || error)}`; }
  }
  return report;
}
