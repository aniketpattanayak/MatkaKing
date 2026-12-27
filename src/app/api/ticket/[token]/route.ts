import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/api-helper';

export const dynamic = 'force-dynamic';

const include = {
  ticket:   { select: { ticketCode: true, isWinner: true } },
  series:   { select: { name: true, drawAt: true, status: true, prizePool: true, firstPrize: true, secondPrize: true, thirdPrize: true, firstTicket: true, secondTicket: true, thirdTicket: true } },
  retailer: { select: { name: true, code: true, phone: true } },
} as const;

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

    if (bets.length === 0) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });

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

    return NextResponse.json({ ok: true, isGroup: !single, tickets, ticket: tickets[0] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
