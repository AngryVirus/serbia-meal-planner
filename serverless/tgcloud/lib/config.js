// Monetisation switch.
//
// While this is false, the bot does not start NEW advertising and does not sell NEW
// "no ads" purchases:
//   - the owner's /ad command is refused and an ad cannot be confirmed or sent;
//   - the "Отключить рекламу" button does not issue a new invoice.
//
// Nothing already promised changes when the switch is off:
//   - people who already paid keep "no ads" (ads never reach them), and their payments
//     and refunds are handled as before;
//   - an invoice already issued can still be paid and is settled;
//   - an ad that was already started keeps sending its remaining batches;
//   - owner announcements (/news) are not advertising and are not affected.
//
// To turn advertising and sales back on (for example at 1000 users): set it to true
// and publish the bot. Nothing else needs to change.
export const MONETIZATION_OPEN = false;
