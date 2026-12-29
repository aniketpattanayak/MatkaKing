// /api/cron/matka-autodeclare
// Runs every minute via external cron (cron-job.org).
// 1. Opens markets when saleDatetime passes
// 2. Auto-declares open patti at openDatetime — picks patti from REAL bets closest to target payout %
// 3. Auto-declares close patti when closeDatetime passes (settles all bets)

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/api-helper';
import { pickSafePatti, netOf, pattiAnk, OPEN_SETTLED } from '@/lib/matka';

export const dynamic = 'force-dynamic';

// Datetimes are stored by Prisma as UTC ISO strings (e.g. "2026-09-15T17:47:00+00:00")
// Just parse them directly — no timezone conversion needed.
function parseIST(v: any): Date {
  if (!v) return new Date(0);
  return new Date(String(v));
}

// Picks the result patti under the admin's required profit % (MatkaMarket.profitPct):
// winners are paid only while net collection ≥ winnings × (1 + profitPct/100).
// OPEN stage: cap from the bets settled at open. CLOSE stage: cap from the whole round,
// minus what was already paid at open. See pickSafePatti in src/lib/matka.ts.
async function targetPatti(marketId: string, session: 'OPEN' | 'CLOSE', m: any, resultId?: string, openPatti?: string) {
  const active = await prisma.matkaBet.findMany({
    where: { marketId, status: 'ACTIVE' },
    select: { betType: true, betValue: true, session: true, amount: true, commission: true },
  });
  if (session === 'OPEN') {
    const openStage = active.filter(b => b.session === 'OPEN' && (OPEN_SETTLED as string[]).includes(String(b.betType)));
    return pickSafePatti({ bets: active, market: m, stage: 'OPEN', netCollected: netOf(openStage) });
  }
  const settled = resultId ? await prisma.matkaBet.findMany({
    where: { marketId, resultId }, select: { amount: true, commission: true, wonAmount: true },
  }) : [];
  return pickSafePatti({
    bets: active, market: m, stage: 'CLOSE', openPatti,
    netCollected: netOf(active) + netOf(settled),
    alreadyPaid: settled.reduce((s, b) => s + (b.wonAmount ?? 0), 0),
  });
}

export async function GET() {
  try {
    const now = new Date();
    const log: string[] = [];
    // Only fetch markets where action is needed NOW (saleDatetime/openDatetime/closeDatetime <= now)
    // This means most minute calls will return 0 rows = 1 DB read only!
    const allMarkets = await prisma.matkaMarket.findMany({
      where: {
        isActive: true,
        isResultDeclared: false,
        OR: [
          { saleDatetime: { lte: now.toISOString() } },
          { openDatetime:  { lte: now.toISOString() } },
          { closeDatetime: { lte: now.toISOString() } },
        ]
      }
    });
    const markets = allMarkets;
    // Early exit if nothing to process - saves all other DB reads
    if (markets.length === 0) {
      return NextResponse.json({ ok: true, time: now.toISOString(), processed: 0, log: [] });
    }

    for (const m of markets) {
      const mkt = m as any;
      let isOpen = m.isOpen; // track locally — updated by step 1

      // ── 1. Open market for betting at saleDatetime ───────────────────────
      if (mkt.saleDatetime && !isOpen && !m.isResultDeclared) {
        if (now >= parseIST(mkt.saleDatetime)) {
          await prisma.matkaMarket.update({ where: { id: m.id }, data: { isOpen: true } });
          isOpen = true; // update local state so step 2 sees it
          log.push(`OPENED: ${m.name}`);
        }
      }

      let justDeclaredOpen = false; // flag to skip close in same run
      // ── 2. Auto-declare OPEN patti at openDatetime ───────────────────────
      if (mkt.openDatetime) {
        if (now >= parseIST(mkt.openDatetime)) {
          const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
          const existingResult = await prisma.matkaResult.findFirst({
            where: { marketId: m.id, createdAt: { gte: since24h } },
            orderBy: { createdAt: 'desc' },
          });
          if (!existingResult?.openPatti) {
            const pick  = await targetPatti(m.id, 'OPEN', m);
            const patti = pick.patti;
            const ank   = pattiAnk(patti);
            let result: any;
            if (!existingResult) {
              result = await prisma.matkaResult.create({
                data: { marketId: m.id, openPatti: patti, openAnk: ank, declaredAt: now },
              });
            } else {
              result = await prisma.matkaResult.update({
                where: { id: existingResult.id },
                data: { openPatti: patti, openAnk: ank, declaredAt: now },
              });
            }
            // Settle open-side bets
            const RATES: Record<string, number> = { ANK: m.payoutSingle, SINGLE_ANK: m.payoutSingle, SP: m.payoutSP, SINGLE_PATTI: m.payoutSP, DP: m.payoutDP, DOUBLE_PATTI: m.payoutDP, TP: m.payoutTP, TRIPLE_PATTI: m.payoutTP };
            // Only bets decided by the open result — Jodi / Sangam stay ACTIVE until close
            const openBets = await prisma.matkaBet.findMany({ where: { marketId: m.id, status: 'ACTIVE', session: 'OPEN', betType: { in: OPEN_SETTLED } } });
            for (const bet of openBets) {
              const bt = (bet.betType ?? '').toUpperCase();
              const bv = bet.betValue ?? '';
              let won = false;
              if ((bt === 'ANK' || bt === 'SINGLE_ANK') && bv === String(ank)) won = true;
              if ((bt === 'SP' || bt === 'SINGLE_PATTI') && bv === patti) won = true;
              if ((bt === 'DP' || bt === 'DOUBLE_PATTI') && bv === patti) won = true;
              if ((bt === 'TP' || bt === 'TRIPLE_PATTI') && bv === patti) won = true;
              const wonAmount = won ? bet.amount * (RATES[bt] ?? 0) : 0;
              await prisma.matkaBet.update({ where: { id: bet.id }, data: { status: won ? 'WON' : 'LOST', wonAmount, resultId: result.id } });
              if (won && wonAmount > 0) {
                await prisma.wallet.update({ where: { userId: bet.userId }, data: { balance: { increment: wonAmount }, totalWon: { increment: wonAmount } } });
                await prisma.transaction.create({ data: { userId: bet.userId, type: 'WIN_CREDIT', status: 'SUCCESS', coins: wonAmount, amount: 0, orderId: `AUTO-OPEN-${bet.id}` } });
              }
            }
            log.push(`OPEN_DECLARED: ${m.name} patti=${patti} ank=${ank} settled=${openBets.length} payout=${pick.payout} cap=${pick.cap} profit%=${pick.profitPct}`);
            justDeclaredOpen = true; // skip close in this run
          }
        }
      }

      // ── 3. Auto-declare CLOSE patti at closeDatetime ─────────────────────
      // Skip if open was just declared in this same run (wait for next cron)
      if (!justDeclaredOpen && mkt.closeDatetime && !m.isResultDeclared) {
        if (now >= parseIST(mkt.closeDatetime)) {
          const since24hClose = new Date(now.getTime() - 24 * 60 * 60 * 1000);
          const result = await prisma.matkaResult.findFirst({
            where: { marketId: m.id, createdAt: { gte: since24hClose } },
            orderBy: { createdAt: 'desc' },
          });
          if (result?.openPatti && !result.closePatti) {
            const pick       = await targetPatti(m.id, 'CLOSE', m, result.id, result.openPatti);
            const closePatti = pick.patti;
            const closeAnk   = pattiAnk(closePatti);
            const openAnk    = result.openAnk ?? pattiAnk(result.openPatti);
            const jodi       = `${openAnk}${closeAnk}`;
            await prisma.matkaResult.update({
              where: { id: result.id },
              data: { closePatti, closeAnk, jodi, declaredAt: now },
            });
            // Settle all remaining ACTIVE bets
            const RATES: Record<string, number> = {
              ANK: m.payoutSingle, SINGLE_ANK: m.payoutSingle,
              JODI: m.payoutJodi,
              SP: m.payoutSP, SINGLE_PATTI: m.payoutSP,
              DP: m.payoutDP, DOUBLE_PATTI: m.payoutDP,
              TP: m.payoutTP, TRIPLE_PATTI: m.payoutTP,
              HALF_SANGAM: m.payoutHalfSangam, FULL_SANGAM: m.payoutFullSangam,
            };
            const remaining = await prisma.matkaBet.findMany({ where: { marketId: m.id, status: 'ACTIVE' } });
            for (const bet of remaining) {
              const bt = (bet.betType ?? '').toUpperCase();
              const bv = bet.betValue ?? '';
              let won = false;
              if ((bt === 'ANK' || bt === 'SINGLE_ANK') && bet.session === 'CLOSE' && bv === String(closeAnk)) won = true;
              if (bt === 'JODI' && bv === jodi) won = true;
              if ((bt === 'SP' || bt === 'SINGLE_PATTI') && bet.session === 'CLOSE' && bv === closePatti) won = true;
              if ((bt === 'DP' || bt === 'DOUBLE_PATTI') && bet.session === 'CLOSE' && bv === closePatti) won = true;
              if ((bt === 'TP' || bt === 'TRIPLE_PATTI') && bet.session === 'CLOSE' && bv === closePatti) won = true;
              // Half Sangam: OpenPatti-CloseAnk only (e.g. "145-5")
              if (bt === 'HALF_SANGAM') {
                const parts = bv.split('-');
                if (parts.length === 2 && parts[0].length === 3 && parts[1].length === 1) {
                  if (parts[0] === result.openPatti && parts[1] === String(closeAnk)) won = true;
                }
              }
              if (bt === 'FULL_SANGAM' && bv === `${result.openPatti}-${closePatti}`) won = true;
              const wonAmount = won ? bet.amount * (RATES[bt] ?? 0) : 0;
              await prisma.matkaBet.update({ where: { id: bet.id }, data: { status: won ? 'WON' : 'LOST', wonAmount, resultId: result.id } });
              if (won && wonAmount > 0) {
                await prisma.wallet.update({ where: { userId: bet.userId }, data: { balance: { increment: wonAmount }, totalWon: { increment: wonAmount } } });
                await prisma.transaction.create({ data: { userId: bet.userId, type: 'WIN_CREDIT', status: 'SUCCESS', coins: wonAmount, amount: 0, orderId: `AUTO-CLOSE-${bet.id}` } });
              }
            }
            await prisma.matkaMarket.update({
              where: { id: m.id },
              data: { isOpen: false, isResultDeclared: true },
            });
            log.push(`CLOSE_DECLARED: ${m.name} jodi=${jodi} settled=${remaining.length} payout=${pick.payout} cap=${pick.cap} profit%=${pick.profitPct}`);
          }
        }
      }
    }

    return NextResponse.json({ ok: true, time: now.toISOString(), processed: log.length, log });
  } catch (e: any) {
    console.error('matka-autodeclare error:', e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
