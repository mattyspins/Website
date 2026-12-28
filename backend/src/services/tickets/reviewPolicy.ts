/** Offline policy only. Amounts must be verified integer minor units for the current calendar month. */
export type Review = 'full' | 'half' | 'manual';
export function reviewWager(slots: number, originalsAndBlackjack: number, total: number): Review {
  if (![slots, originalsAndBlackjack, total].every(n => Number.isSafeInteger(n) && n >= 0) || total === 0 || slots + originalsAndBlackjack !== total) return 'manual';
  return slots > originalsAndBlackjack ? 'full' : slots < originalsAndBlackjack ? 'half' : 'manual';
}
export function confirmedAbuseRestriction(confirmedAt: Date): Date {
  if (!Number.isFinite(confirmedAt.getTime())) throw new Error('Invalid confirmation date');
  return new Date(confirmedAt.getTime() + 7 * 24 * 60 * 60 * 1000);
}
