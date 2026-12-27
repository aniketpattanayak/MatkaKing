import { NextRequest, NextResponse } from 'next/server';
import { prisma, verifyToken, clearCache } from '@/lib/api-helper';
import { randomBytes } from 'crypto';

export const maxDuration = 60;

/** Thrown inside the transaction to roll back and return a clean HTTP error. */
class BuyError extends Error {
  constructor(message: string, public status: number, public extra: Record<string, unknown> = {}) { super(message); }
}

export async function POST(req: NextRequest) {
  try {
    const p = verifyToken(req);
    if (!p) return NextResponse.json({ error: 'Please login first' }, { status: 401 });

    const { seriesId, ticketCodes, quantity } = await req.json();
    if (!seriesId) return NextResponse.json({ error: 'seriesId required' }, { status: 400 });

    const userId = p.sub;

    // Get series
    const series = await prisma.lotterySeries.findUnique({ where: { id: seriesId } });
    if (!series) return NextResponse.json({ error: 'Series not found' }, { status: 404 });
    if (series.status !== 'OPEN' || !series.isActive || new Date(series.drawAt) <= new Date())
      return NextResponse.json({ error: 'Series is closed' }, { status: 400 });

    // Get tickets to buy
    let ticketsToBook;
    if (ticketCodes?.length > 0) {
      // User selected specific tickets by code (e.g. BT0029)
      ticketsToBook = await prisma.lotteryTicket.findMany({
        where: { ticketCode: { in: ticketCodes }, seriesId, isSold: false },
      });
      if (ticketsToBook.length === 0)
        return NextResponse.json({ error: 'These tickets are already sold or not found' }, { status: 409 });
      if (ticketsToBook.length !== ticketCodes.length) {
        const foundCodes = ticketsToBook.map((t: any) => t.ticketCode);
        const alreadySold = ticketCodes.filter((c: string) => !foundCodes.includes(c));
        return NextResponse.json({ error: `Tickets already sold: ${alreadySold.join(', ')}` }, { status: 409 });
      }
    } else {
      // Quick buy — pick random available tickets
      const qty = Math.min(Math.max(Number(quantity) || 1, 1), 10000);
      ticketsToBook = await prisma.lotteryTicket.findMany({
        where: { seriesId, isSold: false },
        take: qty,
      });
      if (ticketsToBook.length === 0)
        return NextResponse.json({ error: 'No tickets available in this series' }, { status: 404 });
    }

    const totalCost = ticketsToBook.length * series.ticketPrice;
    const ticketIdList = ticketsToBook.map((t: any) => t.id);
    const count = ticketIdList.length;

    // Everything succeeds together or not at all
    const newBalance = await prisma.$transaction(async (tx) => {
      // Claim only tickets that are still unsold — two buyers can never get the same ticket
      const claimed = await tx.lotteryTicket.updateMany({
        where: { id: { in: ticketIdList }, isSold: false },
        data: { isSold: true },
      });
      if (claimed.count !== count)
        throw new BuyError('Some of these tickets were just sold to someone else. Please try again.', 409);

      // Conditional debit — balance can never go negative, even with simultaneous requests
      const charged = await tx.wallet.updateMany({
        where: { userId, balance: { gte: totalCost } },
        data: { balance: { decrement: totalCost } },
      });
      if (charged.count !== 1) {
        const w = await tx.wallet.findUnique({ where: { userId }, select: { balance: true } });
        throw new BuyError(`Insufficient coins. Need ${totalCost}, have ${w?.balance ?? 0}`, 402, { required: totalCost, current: w?.balance ?? 0 });
      }

      await tx.lotteryBet.createMany({
        data: ticketIdList.map((ticketId: string) => ({ userId, seriesId, ticketId, amountPaid: series.ticketPrice, status: 'ACTIVE' })),
      });
      await tx.transaction.create({
        data: {
          userId,
          type:    'BET_DEBIT',
          status:  'SUCCESS',
          amount:  totalCost,
          coins:   totalCost,
          orderId: `LT-${seriesId.slice(-6)}-${Date.now()}-${randomBytes(2).toString('hex')}`,
        },
      });
      const w = await tx.wallet.findUnique({ where: { userId }, select: { balance: true } });
      return w?.balance ?? 0;
    }, { timeout: 30000, maxWait: 10000 });

    clearCache('lottery:series');
    return NextResponse.json({
      ok:            true,
      tickets:       ticketsToBook.map((t: any) => t.ticketCode),
      count:         ticketsToBook.length,
      totalCost,
      coinsDeducted: totalCost,
      newBalance,
    });

  } catch (e: any) {
    if (e instanceof BuyError) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status });
    console.error('lottery buy error:', e.message);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
