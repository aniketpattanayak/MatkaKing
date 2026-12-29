import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/api-helper';

export const dynamic = 'force-dynamic';

const include = {
  ticket:   { select: { ticketCode: true, isWinner: true } },
  series:   { select: { name: true, drawAt: true, status: true, prizePool: true, firstPrize: true, secondPrize: true, thirdPrize: true, firstTicket: true, secondTicket: true, thirdTicket: true } },
  retailer: { select: { name: true, code: true, phone: true } },
} as const;

// Money Bank (Matka) order sold by a retailer — one link for every bet in the order
async function matkaOrder(token: string) {
  const bets = await prisma.matkaBet.findMany({
    where: { groupToken: token },
    orderBy: { placedAt: 'asc' },
    take: 200,
    include: {
      market: { select: { name: true, openTime: true, closeTime: true, openDatetime: true, closeDatetime: true } },
      result: { select: { openPatti: true, openAnk: true, closePatti: true, closeAnk: true, jodi: true } },
    },
  });
  if (bets.length === 0) return null;
  const retailerId = bets[0].retailerId;
  const retailer = retailerId ? await prisma.retailer.findUnique({ where: { id: retailerId }, select: { name: true, code: true, phone: true } }) : null;
  // Latest result of this market round, so pending bets can show the open result too
  const latest = await prisma.matkaResult.findFirst({
    where: { marketId: bets[0].marketId, OR: [{ createdAt: { gte: bets[0].placedAt } }, { openPatti: { not: null }, closePatti: null }] },
    orderBy: { createdAt: 'desc' },
    select: { openPatti: true, openAnk: true, closePatti: true, closeAnk: true, jodi: true },
  });
  const anyWon = bets.some((b) => b.status === 'WON');
  return {
    market: bets[0].market,
    result: bets.find((b) => b.result)?.result ?? latest ?? null,
    customerName: bets[0].customerName,
    placedAt: bets[0].placedAt,
    retailer: retailer ? { name: retailer.name, code: retailer.code, phone: anyWon ? retailer.phone : null } : null,
    bets: bets.map((b) => ({
      betType: b.betType, betValue: b.betValue, session: b.session, amount: b.amount,
      potentialWin: b.potentialWin, status: b.status, wonAmount: b.wonAmount, prizePaidAt: b.prizePaidAt,
    })),
  };
}

// Public route — no auth required.
// The token is either a single ticket's shareToken or a whole order's groupToken.
export async function GET(_req: NextRequest, { params }: { params: { token: string } }) {
  try {
    const { token } = params;
    if (!token || token.length > 64) return NextResponse.json({ error: 'Token required' }, { status: 400 });

    const single = await prisma.lotteryBet.findUnique({ where: { shareToken: token }, include });
    const bets = single
      ? [single]
      : await prisma.lotteryBet.findMany({ where: { groupToken: token }, include, orderBy: { ticket: { ticketCode: 'asc' } }, take: 500 });

    if (bets.length === 0) {
      const matka = await matkaOrder(token);
      if (matka) return NextResponse.json({ ok: true, kind: 'matka', matka });
      return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    }

    const anyWon = bets.some((b) => b.status === 'WON');
    const tickets = bets.map((bet) => {
      const ticketCode = bet.ticket?.ticketCode ?? '';
      const series = bet.series;
      let prizeRank: number | null = null;
      if (series?.status === 'DRAWN' && ticketCode) {
        if (series.firstTicket === ticketCode) prizeRank = 1;
        else if (series.secondTicket === ticketCode) prizeRank = 2;
        else if (series.thirdTicket === ticketCode) prizeRank = 3;
      }
      return {
        ticketCode,
        status:       bet.status,
        wonAmount:    bet.wonAmount,
        amountPaid:   bet.amountPaid,
        placedAt:     bet.placedAt,
        prizePaidAt:  bet.prizePaidAt,
        customerName: bet.customerName,
        isWinner:     bet.ticket?.isWinner ?? false,
        prizeRank,
        series: {
          name:        series?.name,
          drawAt:      series?.drawAt,
          status:      series?.status,
          prizePool:   series?.prizePool,
          firstPrize:  series?.firstPrize,
          secondPrize: series?.secondPrize,
          thirdPrize:  series?.thirdPrize,
        },
        retailer: bet.retailer ? {
          name:  bet.retailer.name,
          code:  bet.retailer.code,
          phone: anyWon ? bet.retailer.phone : null, // only shown to winners, for prize collection
        } : null,
      };
    });

    return NextResponse.json({ ok: true, kind: 'lottery', isGroup: !single, tickets, ticket: tickets[0] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
