// The no-dues receipt (बेबाकी रसीद): proof for the customer that a payment cleared all their udhaar.
// Pure functions, shared by the shop's app and the customer's own app, so both find the same
// clearing payment and print the same receipt number from the same entries.

const r2 = n => Math.round(n * 100) / 100;

/**
 * The last payment that took the balance from owing (> 0) to clear (<= 0).
 * @param list entries sorted oldest first: { id, type: 'credit'|'payment', amount, at }
 * @returns { idx, start, entry, owed, balAt } or null. start is where that udhaar began
 *   (the balance last went from clear to owing), owed is what was due just before the payment,
 *   balAt the balance right after it (0, or negative when the customer paid extra).
 */
export function lastClearing(list) {
  let run = 0, start = 0, found = null;
  list.forEach((e, i) => {
    const before = run;
    run = r2(run + (e.type === 'credit' ? 1 : -1) * Number(e.amount));
    if (before <= 0 && run > 0) start = i;
    if (e.type === 'payment' && before > 0 && run <= 0) found = { idx: i, start, entry: e, owed: before, balAt: run };
  });
  return found;
}

/** Did saving this payment clear the customer's udhaar? bal is the balance after saving it. */
export function clears(e, bal) {
  return !!e && e.type === 'payment' && bal <= 0 && r2(bal + Number(e.amount)) > 0;
}

/** BK-R-<YYMMDD of the payment>-<the entry's id>, e.g. BK-R-261213-E42. */
export function receiptNo(e) {
  const d = new Date(e.at);
  const day = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `BK-R-${day}-${String(e.id).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)}`;
}
