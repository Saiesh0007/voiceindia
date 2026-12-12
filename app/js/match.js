// Who paid? A UPI soundbox says only the amount ("₹500 प्राप्त हुए"), so the
// payer is worked out from what the shop already knows. Pure module.
//
// Signals, strongest first:
//   reminder  we sent this person a reminder for exactly this amount (recently)
//   asked     the shopkeeper just asked for this person's balance (they are at the counter)
//   exact     this person's whole due is exactly this amount
//   recent    this person had an entry in the last few minutes
// One clear winner is saved and announced with an undo. A close call is asked
// by name ("रमेश सोनी के या विकास के?"). Nothing strong goes to "not matched yet".

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/**
 * @param amount  rupees heard
 * @param people  [{ id, bal, remind: { at, amount } | null, askedAt, lastEntryAt }]
 * @returns {{ pick: string|null, options: string[], why: Object<string,string[]> }}
 */
export function matchPayment(amount, people, now = Date.now()) {
  const scored = [];
  for (const p of people) {
    let score = 0;
    const why = [];
    if (p.remind && p.remind.amount === amount && now - p.remind.at < 3 * DAY) {
      score += now - p.remind.at < 2 * HOUR ? 4 : 3; why.push('reminder');
    }
    if (p.askedAt && now - p.askedAt < 15 * MIN) { score += 3; why.push('asked'); }
    if (p.bal > 0 && p.bal === amount) { score += 2; why.push('exact'); }
    if (p.lastEntryAt && now - p.lastEntryAt < 15 * MIN) { score += 1; why.push('recent'); }
    if (p.bal <= 0 && !why.length) continue;
    scored.push({ id: p.id, score, why, bal: p.bal });
  }
  scored.sort((a, b) => b.score - a.score || Math.abs(a.bal - amount) - Math.abs(b.bal - amount));
  const why = Object.fromEntries(scored.map(s => [s.id, s.why]));
  const strong = scored.filter(s => s.score >= 2);
  if (strong.length && (strong.length === 1 || strong[0].score - strong[1].score >= 2)) {
    return { pick: strong[0].id, options: [strong[0].id], why };
  }
  if (strong.length) {
    return { pick: null, options: strong.filter(s => s.score >= strong[0].score - 1).slice(0, 3).map(s => s.id), why };
  }
  // Nothing points to anyone: offer the people whose due is closest to the amount.
  const due = scored.filter(s => s.bal > 0).sort((a, b) => Math.abs(a.bal - amount) - Math.abs(b.bal - amount));
  return { pick: null, options: due.slice(0, 3).map(s => s.id), why, unknown: true };
}
