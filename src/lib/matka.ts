// Shared Money Bank (Matka) rules: bet types, validation, market open check,
// payout maths and the profit-% safe result picker.

export const DEFAULT_MATKA_PROFIT_PCT = 30;

export type MatkaBetEnum =
  | 'SINGLE_ANK' | 'JODI' | 'SINGLE_PATTI' | 'DOUBLE_PATTI' | 'TRIPLE_PATTI' | 'HALF_SANGAM' | 'FULL_SANGAM';

const NORMALIZE: Record<string, { enum: MatkaBetEnum; rateField: string }> = {
  ANK:           { enum: 'SINGLE_ANK',   rateField: 'payoutSingle' },
  SINGLE_ANK:    { enum: 'SINGLE_ANK',   rateField: 'payoutSingle' },
  JODI:          { enum: 'JODI',         rateField: 'payoutJodi' },
  SP:            { enum: 'SINGLE_PATTI', rateField: 'payoutSP' },
  SINGLE_PATTI:  { enum: 'SINGLE_PATTI', rateField: 'payoutSP' },
  DP:            { enum: 'DOUBLE_PATTI', rateField: 'payoutDP' },
  DOUBLE_PATTI:  { enum: 'DOUBLE_PATTI', rateField: 'payoutDP' },
  TP:            { enum: 'TRIPLE_PATTI', rateField: 'payoutTP' },
  TRIPLE_PATTI:  { enum: 'TRIPLE_PATTI', rateField: 'payoutTP' },
  HALF_SANGAM:   { enum: 'HALF_SANGAM',  rateField: 'payoutHalfSangam' },
  HALF_SANGAM_A: { enum: 'HALF_SANGAM',  rateField: 'payoutHalfSangam' },
  HALF_SANGAM_B: { enum: 'HALF_SANGAM',  rateField: 'payoutHalfSangam' },
  FULL_SANGAM:   { enum: 'FULL_SANGAM',  rateField: 'payoutFullSangam' },
};

export function normalizeBetType(raw: unknown) {
  return NORMALIZE[String(raw ?? '').toUpperCase().replace(/[\s-]+/g, '_')] ?? null;
}

export const BET_LABEL: Record<string, string> = {
  SINGLE_ANK: 'Single Ank', JODI: 'Jodi', SINGLE_PATTI: 'Single Patti', DOUBLE_PATTI: 'Double Patti',
  TRIPLE_PATTI: 'Triple Patti', HALF_SANGAM: 'Half Sangam', FULL_SANGAM: 'Full Sangam',
};

/** Jodi and Full Sangam are decided by both results, so they are always stored as OPEN session. */
export const OPEN_ONLY: MatkaBetEnum[] = ['JODI', 'FULL_SANGAM'];
/** Bets settled when the OPEN result is declared (session must be OPEN). */
export const OPEN_SETTLED: MatkaBetEnum[] = ['SINGLE_ANK', 'SINGLE_PATTI', 'DOUBLE_PATTI', 'TRIPLE_PATTI'];

export const pattiAnk = (p: string) => p.split('').reduce((s, d) => s + parseInt(d, 10), 0) % 10;
const distinct = (p: string) => new Set(p.split('')).size;

/** Returns an error message, or null when the number fits the bet type. */
export function validateBetValue(type: MatkaBetEnum, value: string): string | null {
  const v = String(value ?? '').trim();
  switch (type) {
    case 'SINGLE_ANK':   return /^\d$/.test(v) ? null : 'Single Ank must be one digit (0-9)';
    case 'JODI':         return /^\d{2}$/.test(v) ? null : 'Jodi must be two digits (00-99)';
    case 'SINGLE_PATTI': return /^\d{3}$/.test(v) && distinct(v) === 3 ? null : 'Single Patti must be 3 different digits (e.g. 123)';
    case 'DOUBLE_PATTI': return /^\d{3}$/.test(v) && distinct(v) === 2 ? null : 'Double Patti must be 3 digits with exactly two the same (e.g. 112)';
    case 'TRIPLE_PATTI': return /^\d{3}$/.test(v) && distinct(v) === 1 ? null : 'Triple Patti must be 3 same digits (e.g. 777)';
    case 'HALF_SANGAM':  return /^\d{3}-\d$/.test(v) ? null : 'Half Sangam must be Open Patti-Close Ank (e.g. 123-5)';
    case 'FULL_SANGAM':  return /^\d{3}-\d{3}$/.test(v) ? null : 'Full Sangam must be Open Patti-Close Patti (e.g. 123-456)';
  }
}

export function rateFor(market: any, type: string): number {
  const f = normalizeBetType(type)?.rateField;
  return f ? Number(market?.[f] ?? 0) : 0;
}

/** Can bets be placed on this market right now? Mirrors the player-side rules, plus hard stops on the datetimes. */
export function marketBettable(m: any, now = new Date()): boolean {
  if (!m || !m.isActive || m.isResultDeclared) return false;
  if (m.saleDatetime && now < new Date(m.saleDatetime)) return false;
  if (m.closeDatetime && now >= new Date(m.closeDatetime)) return false;
  if (m.isOpen) return true;
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const cur = ist.getHours() * 60 + ist.getMinutes();
  const hm = (t: string) => { const [h, mm] = String(t ?? '0:0').split(':').map(Number); return h * 60 + (mm || 0); };
  const start = m.saleTime ? hm(m.saleTime) : hm(m.openTime);
  return cur >= start && cur < hm(m.closeTime);
}

/** Why a bet type/session is not allowed once the open result is out, or null. */
export function blockedAfterOpen(type: MatkaBetEnum, session: string): string | null {
  if (OPEN_ONLY.includes(type)) return 'Jodi and Full Sangam are closed after the Open result is declared.';
  if (OPEN_SETTLED.includes(type) && session === 'OPEN') return 'Open-side bets are closed. Choose the CLOSE session.';
  return null;
}

// ── Payout maths ──────────────────────────────────────────────────────────────

interface BetLite { betType: string; betValue: string; session: string; amount: number; }

export function allPattis(): string[] {
  const out: string[] = [];
  for (let i = 0; i < 1000; i++) out.push(String(i).padStart(3, '0'));
  return out;
}

/**
 * Pre-aggregates the payout every candidate patti would cause, as
 *   payout(patti) = byAnk[ank(patti)] + byPatti[patti]
 * stage 'OPEN'  → only bets settled at open.
 * stage 'CLOSE' → every still-active bet, with the open patti already known.
 */
function payoutTables(bets: BetLite[], market: any, stage: 'OPEN' | 'CLOSE', openPatti?: string) {
  const byAnk = new Array(10).fill(0);
  const byPatti = new Map<string, number>();
  const addP = (p: string, v: number) => byPatti.set(p, (byPatti.get(p) ?? 0) + v);
  const openAnk = openPatti ? pattiAnk(openPatti) : -1;
  for (const b of bets) {
    const t = normalizeBetType(b.betType)?.enum;
    if (!t) continue;
    const win = b.amount * rateFor(market, t);
    const v = String(b.betValue ?? '');
    if (stage === 'OPEN') {
      if (b.session !== 'OPEN' || !OPEN_SETTLED.includes(t)) continue;
      if (t === 'SINGLE_ANK') byAnk[Number(v)] += win; else addP(v, win);
      continue;
    }
    // CLOSE
    if (t === 'SINGLE_ANK' && b.session === 'CLOSE') byAnk[Number(v)] += win;
    else if ((t === 'SINGLE_PATTI' || t === 'DOUBLE_PATTI' || t === 'TRIPLE_PATTI') && b.session === 'CLOSE') addP(v, win);
    else if (t === 'JODI' && v.length === 2 && Number(v[0]) === openAnk) byAnk[Number(v[1])] += win;
    else if (t === 'HALF_SANGAM') { const [p, a] = v.split('-'); if (p === openPatti && a?.length === 1) byAnk[Number(a)] += win; }
    else if (t === 'FULL_SANGAM') { const [p, c] = v.split('-'); if (p === openPatti && c) addP(c, win); }
  }
  return (patti: string) => byAnk[pattiAnk(patti)] + (byPatti.get(patti) ?? 0);
}

/**
 * Picks the result patti for a stage under the admin's profit rule:
 * winners are paid only while  collected (net of retailer commission) ≥ total winnings × (1 + profitPct/100).
 *
 * - OPEN:  cap = openStageNet / (1+p)
 * - CLOSE: cap = wholeMarketNet / (1+p) − alreadyPaidAtOpen
 * Chooses the most generous patti within the cap; if no paying patti fits, a patti with no winners.
 */
export function pickSafePatti(opts: {
  bets: BetLite[]; market: any; stage: 'OPEN' | 'CLOSE'; openPatti?: string;
  netCollected: number; alreadyPaid?: number;
}) {
  const p = Number(opts.market?.profitPct ?? DEFAULT_MATKA_PROFIT_PCT);
  const cap = Math.max(0, Math.floor(opts.netCollected / (1 + p / 100)) - (opts.alreadyPaid ?? 0));
  const payoutOf = payoutTables(opts.bets, opts.market, opts.stage, opts.openPatti);
  const all = allPattis();
  let best: string[] = []; let bestPay = -1;
  let zero: string[] = [];
  let min = { patti: all[0], pay: Infinity };
  for (const patti of all) {
    const pay = payoutOf(patti);
    if (pay === 0) zero.push(patti);
    if (pay < min.pay) min = { patti, pay };
    if (pay > 0 && pay <= cap) {
      if (pay > bestPay) { bestPay = pay; best = [patti]; } else if (pay === bestPay) best.push(patti);
    }
  }
  const rnd = (a: string[]) => a[Math.floor(Math.random() * a.length)];
  if (best.length) return { patti: rnd(best), payout: bestPay, cap, profitPct: p, withinCap: true };
  if (zero.length) return { patti: rnd(zero), payout: 0, cap, profitPct: p, withinCap: true };
  return { patti: min.patti, payout: min.pay, cap, profitPct: p, withinCap: min.pay <= cap };
}

/** Net collection: stake minus retailer commission (which never reaches the house). */
export const netOf = (bets: { amount: number; commission?: number | null }[]) =>
  bets.reduce((s, b) => s + b.amount - (b.commission ?? 0), 0);
