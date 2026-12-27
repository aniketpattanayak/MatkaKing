import { NextRequest, NextResponse } from 'next/server';
import { prisma, isAdminToken } from '@/lib/api-helper';

export async function GET(req: NextRequest) {
  if (!isAdminToken(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { searchParams } = new URL(req.url);
  const type   = searchParams.get('type') ?? 'ALL';
  const limit  = Math.min(parseInt(searchParams.get('limit') ?? '100'), 500);
  const offset = parseInt(searchParams.get('offset') ?? '0');
  try {
    const where: any = {};
    if (type !== 'ALL') where.type = type;

    const [transactions, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        include: {
          user:    { select: { id:true, name:true, email:true } },
          upiPool: { select: { upiId:true, label:true } },
        },
        orderBy: { createdAt: 'desc' },
        take: limit, skip: offset,
      }),
      prisma.transaction.count({ where }),
    ]);

    const upis = await prisma.upiPool.findMany({
      select: { id:true, upiId:true, label:true, isActive:true },
    });

    const upiDeposits = await prisma.transaction.groupBy({
      by: ['upiPoolId'],
      where: { type: 'DEPOSIT', status: 'SUCCESS', upiPoolId: { not: null } },
      _sum: { coins: true, amount: true },
      _count: true,
    });

    const upiMap = Object.fromEntries(upiDeposits.map(d => [d.upiPoolId!, d]));
    const upiStats = upis.map(u => ({
      upiId:       u.upiId,
      label:       u.label,
      isActive:    u.isActive,
      count:       upiMap[u.id]?._count ?? 0,
      totalAmount: upiMap[u.id]?._sum?.amount ?? upiMap[u.id]?._sum?.coins ?? 0,
    }));

    const stats = await prisma.transaction.groupBy({
      by: ['type'],
      _sum: { coins: true, amount: true },
      _count: true,
    });

    return NextResponse.json({ transactions, total, upiStats, stats });
  } catch (e: any) {
    console.error('transactions error:', e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

// Admin confirms a transaction (deposit, lottery UPI, etc.)
export async function PATCH(req: NextRequest) {
  if (!isAdminToken(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { txnId, status } = await req.json();
  if (!txnId) return NextResponse.json({ error: 'txnId required' }, { status: 400 });
  try {
    const txn = await prisma.transaction.findUnique({ where: { id: txnId } });
    if (!txn) return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });

    const finalStatus = status ?? 'SUCCESS';

    // Check if this is a Lottery UPI order (direct ticket purchase, not wallet top-up)
    let lotteryMeta: any = null;
    try {
      const parsed = JSON.parse(txn.webhookPayload ?? '{}');
      if (parsed.type === 'LOTTERY_UPI') lotteryMeta = parsed;
    } catch {}

    if (lotteryMeta && finalStatus === 'SUCCESS') {
      // Issue lottery tickets — do NOT credit wallet (except refunds for tickets that could not be issued)
      const { seriesId, ticketIds, amountPerTicket } = lotteryMeta;
      const result = await prisma.$transaction(async (tx) => {
        // Approve exactly once — a second click must not issue tickets or refund again
        const locked = await tx.transaction.updateMany({
          where: { id: txnId, status: 'PENDING' },
          data: { status: 'SUCCESS', coins: txn.amount, processedAt: new Date() },
        });
        if (locked.count !== 1) return { already: true as const };

        const available = await tx.lotteryTicket.findMany({ where: { id: { in: ticketIds }, isSold: false }, select: { id: true, ticketCode: true } });
        const availableIds = available.map((t) => t.id);
        if (availableIds.length > 0) {
          const claimed = await tx.lotteryTicket.updateMany({ where: { id: { in: availableIds }, isSold: false }, data: { isSold: true } });
          if (claimed.count !== availableIds.length) throw new Error('Tickets changed while approving — please retry');
          await tx.lotteryBet.createMany({
            data: availableIds.map((ticketId) => ({ userId: txn.userId, seriesId, ticketId, amountPaid: amountPerTicket, status: 'ACTIVE' })),
          });
        }

        // Refund whatever could not be issued (all of it, or the shortfall on a partial order)
        const refund = availableIds.length === 0 ? txn.amount : (ticketIds.length - availableIds.length) * amountPerTicket;
        if (refund > 0) {
          await tx.wallet.update({ where: { userId: txn.userId }, data: { balance: { increment: refund }, totalDeposit: { increment: refund } } });
          if (availableIds.length === 0) {
            await tx.transaction.update({ where: { id: txnId }, data: { status: 'REFUNDED', failureReason: 'Tickets already sold — amount credited to wallet' } });
          } else {
            await tx.transaction.create({
              data: { userId: txn.userId, type: 'REFUND', status: 'SUCCESS', amount: refund, coins: refund, orderId: `LUR-${txnId.slice(-8)}-${Date.now()}`, failureReason: `${ticketIds.length - availableIds.length} ticket(s) already sold` },
            });
          }
        }
        return { already: false as const, issued: available.map((t) => t.ticketCode), refund };
      }, { timeout: 30000, maxWait: 10000 });

      if (result.already) return NextResponse.json({ error: 'This order was already processed' }, { status: 409 });
      if (result.issued.length === 0)
        return NextResponse.json({ ok: true, refunded: true, reason: 'Tickets already sold — amount credited to wallet' });
      return NextResponse.json({ ok: true, lotteryIssued: true, ticketCodes: result.issued, count: result.issued.length, refunded: result.refund });
    }

    // Standard: mark transaction status (deposit, withdrawal, etc.)
    // If confirming a wallet deposit, also credit the coins — exactly once
    if (txn.type === 'DEPOSIT' && finalStatus === 'SUCCESS' && !lotteryMeta) {
      const credited = await prisma.$transaction(async (tx) => {
        const locked = await tx.transaction.updateMany({
          where: { id: txnId, status: 'PENDING' },
          data: { status: finalStatus, coins: txn.amount, processedAt: new Date() },
        });
        if (locked.count !== 1) return false;
        await tx.wallet.update({ where: { userId: txn.userId }, data: { balance: { increment: txn.amount }, totalDeposit: { increment: txn.amount } } });
        return true;
      });
      if (!credited) return NextResponse.json({ error: 'This deposit was already processed' }, { status: 409 });
      return NextResponse.json({ ok: true, walletCredited: txn.amount });
    }

    await prisma.transaction.update({ where: { id: txnId }, data: { status: finalStatus } });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
