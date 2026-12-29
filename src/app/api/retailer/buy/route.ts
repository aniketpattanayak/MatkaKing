import { NextRequest, NextResponse } from 'next/server';
import { prisma, verifyToken, clearCache } from '@/lib/api-helper';
import { randomBytes } from 'crypto';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const MAX_QTY = 500;
const PAGE_SIZE = 50;

function json(data: any, status = 200) { return NextResponse.json(data, { status }); }

/** Thrown inside the transaction to roll back and return a clean HTTP error. */
class BuyError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

function generateShareToken(): string {
  return randomBytes(12).toString('base64url'); // 16-char URL-safe token
}

async function getRetailer(req: NextRequest) {
  const p = verifyToken(req);
  if (!p) return { error: json({ error: 'Unauthorized' }, 401) };
  const user = await prisma.user.findUnique({ where: { id: p.sub }, include: { retailer: true } });
  if (!user || user.role !== 'RETAILER' || !user.retailer)
    return { error: json({ error: 'Only retailers can use this endpoint' }, 403) };
  return { user, retailer: user.retailer };
}

// ── POST: buy tickets for a customer ─────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const r = await getRetailer(req);
    if (r.error) return r.error;
    const { user, retailer } = r;
    if (!retailer.isActive) return json({ error: 'Your retailer account is inactive. Contact admin.' }, 403);
    if (user.mustChangePassword) return json({ error: 'Please change your password before selling tickets.' }, 403);

    const body = await req.json();
    const seriesId: string = body.seriesId;
    const customerName = String(body.customerName ?? '').trim().slice(0, 80) || null;
    const customerPhone = String(body.customerPhone ?? '').replace(/\D/g, '').slice(-10) || null;
    if (!seriesId) return json({ error: 'seriesId required' }, 400);

    const series = await prisma.lotterySeries.findUnique({ where: { id: seriesId } });
    if (!series) return json({ error: 'Series not found' }, 404);
    if (series.status !== 'OPEN' || !series.isActive || new Date(series.drawAt) <= new Date())
      return json({ error: 'Series is closed for sale' }, 400);

    // Normalise requested ticket codes (accept with or without series prefix)
    const rawCodes: string[] = Array.isArray(body.ticketCodes)
      ? body.ticketCodes
      : String(body.ticketCodes ?? '').split(/[\s,]+/);
    const codes = Array.from(new Set(rawCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean)))
      .map((c) => (c.startsWith(series.prefix.toUpperCase()) ? c : `${series.prefix}${c}`.toUpperCase()));
    if (codes.length > MAX_QTY) return json({ error: `Max ${MAX_QTY} tickets per purchase` }, 400);

    let candidates: { id: string; ticketCode: string }[];
    if (codes.length > 0) {
      candidates = await prisma.lotteryTicket.findMany({
        where: { seriesId, ticketCode: { in: codes } },
        select: { id: true, ticketCode: true, isSold: true },
      }).then((rows) => {
        const found = new Set(rows.map((t) => t.ticketCode.toUpperCase()));
        const missing = codes.filter((c) => !found.has(c));
        if (missing.length) throw new BuyError(`Ticket(s) not found: ${missing.slice(0, 10).join(', ')}`, 404);
        const sold = rows.filter((t) => t.isSold).map((t) => t.ticketCode);
        if (sold.length) throw new BuyError(`Already sold: ${sold.slice(0, 10).join(', ')}`, 409);
        return rows;
      });
    } else {
      const qty = Math.min(Math.max(Math.floor(Number(body.quantity)) || 1, 1), MAX_QTY);
      candidates = await prisma.lotteryTicket.findMany({
        where: { seriesId, isSold: false }, take: qty, select: { id: true, ticketCode: true },
      });
      if (candidates.length === 0) return json({ error: 'No tickets available' }, 404);
      if (candidates.length < qty) return json({ error: `Only ${candidates.length} tickets left in this series` }, 409);
    }

    const count = candidates.length;
    const totalCost = count * series.ticketPrice;
    const commissionPerTicket = Math.floor(series.ticketPrice * retailer.commissionPct / 100);
    const commission = commissionPerTicket * count;
    const netCost = totalCost - commission;
    const ticketIds = candidates.map((t) => t.id);
    const stamp = Date.now();
    const groupToken = generateShareToken(); // one link for the whole order

    const bets = candidates.map((t) => ({
      ticketCode: t.ticketCode,
      shareToken: generateShareToken(),
      data: {
        userId: user.id,
        seriesId,
        ticketId: t.id,
        retailerId: retailer.id,
        amountPaid: series.ticketPrice,
        commission: commissionPerTicket,
        groupToken,
        customerName,
        customerPhone,
        status: 'ACTIVE',
      },
    }));

    // Everything below succeeds together or not at all.
    const newBalance = await prisma.$transaction(async (tx) => {
      // 1. Claim tickets — only rows still unsold are updated, so two buyers can never get the same ticket
      const claimed = await tx.lotteryTicket.updateMany({
        where: { id: { in: ticketIds }, isSold: false },
        data: { isSold: true },
      });
      if (claimed.count !== count)
        throw new BuyError('Some of these tickets were just sold to someone else. Please try again.', 409);

      // 2. Charge the net amount — conditional update prevents negative balance under concurrency
      const charged = await tx.wallet.updateMany({
        where: { userId: user.id, balance: { gte: netCost } },
        data: { balance: { decrement: netCost } },
      });
      if (charged.count !== 1) {
        const w = await tx.wallet.findUnique({ where: { userId: user.id }, select: { balance: true } });
        throw new BuyError(`Insufficient balance. Need ₹${netCost}, have ₹${w?.balance ?? 0}`, 402);
      }

      // 3. Create all bets in one statement
      await tx.lotteryBet.createMany({
        data: bets.map((b) => ({ ...b.data, shareToken: b.shareToken })),
      });

      // 4. Ledger: full ticket cost as BET_DEBIT, commission as its own COMMISSION credit
      await tx.transaction.create({
        data: { userId: user.id, type: 'BET_DEBIT', status: 'SUCCESS', amount: totalCost, coins: totalCost, orderId: `RT-${seriesId.slice(-6)}-${stamp}-${randomBytes(2).toString('hex')}` },
      });
      if (commission > 0) {
        await tx.transaction.create({
          data: { userId: user.id, type: 'COMMISSION', status: 'SUCCESS', amount: 0, coins: commission, orderId: `RC-${seriesId.slice(-6)}-${stamp}-${randomBytes(2).toString('hex')}` },
        });
      }

      await tx.retailer.update({
        where: { id: retailer.id },
        data: { totalSales: { increment: count }, totalCommission: { increment: commission } },
      });

      const w = await tx.wallet.findUnique({ where: { userId: user.id }, select: { balance: true } });
      return w?.balance ?? 0;
    }, { timeout: 30000, maxWait: 10000 });

    clearCache('lottery:series');

    return json({
      ok: true,
      count,
      totalCost,
      commission,
      netCost,
      newBalance,
      customerName,
      customerPhone,
      groupToken,
      groupUrl: `/ticket/${groupToken}`,
      tickets: bets.map((b) => ({ ticketCode: b.ticketCode, shareToken: b.shareToken, shareUrl: `/ticket/${b.shareToken}` })),
    });
  } catch (e: any) {
    if (e instanceof BuyError) return json({ error: e.message }, e.status);
    console.error('retailer buy error:', e);
    return json({ error: e?.message ?? 'Server error' }, 500);
  }
}

// ── GET: retailer profile + sales (search + pagination) ──────────────────────
export async function GET(req: NextRequest) {
  const r = await getRetailer(req);
  if (r.error) return r.error;
  const { user, retailer } = r;

  const sp = req.nextUrl.searchParams;
  const q = (sp.get('q') ?? '').trim();
  const filter = sp.get('filter') ?? 'all'; // all | active | won | unpaid
  const page = Math.max(1, Number(sp.get('page')) || 1);

  const where: any = { retailerId: retailer.id };
  if (q) {
    where.OR = [
      { ticket: { ticketCode: { contains: q.toUpperCase() } } },
      { customerName: { contains: q } },
      { customerPhone: { contains: q.replace(/\D/g, '') || q } },
    ];
  }
  if (filter === 'active') where.status = 'ACTIVE';
  if (filter === 'won') where.status = 'WON';
  if (filter === 'unpaid') { where.status = 'WON'; where.prizePaidAt = null; }

  const [sales, total, wallet, unpaid, matkaUnpaid] = await Promise.all([
    prisma.lotteryBet.findMany({
      where,
      orderBy: { placedAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        ticket: { select: { ticketCode: true } },
        series: { select: { name: true, drawAt: true, status: true } },
      },
    }),
    prisma.lotteryBet.count({ where }),
    prisma.wallet.findUnique({ where: { userId: user.id }, select: { balance: true } }),
    prisma.lotteryBet.aggregate({
      where: { retailerId: retailer.id, status: 'WON', prizePaidAt: null },
      _sum: { wonAmount: true }, _count: true,
    }),
    prisma.matkaBet.aggregate({
      where: { retailerId: retailer.id, status: 'WON', prizePaidAt: null },
      _sum: { wonAmount: true }, _count: true,
    }),
  ]);

  return json({
    retailer: {
      id: retailer.id,
      name: retailer.name,
      code: retailer.code,
      phone: retailer.phone,
      commissionPct: retailer.commissionPct,
      isActive: retailer.isActive,
      totalSales: retailer.totalSales,
      totalCommission: retailer.totalCommission,
      walletBalance: wallet?.balance ?? 0,
      mustChangePassword: user.mustChangePassword,
      unpaidPrizeCount: unpaid._count,
      unpaidPrizeAmount: unpaid._sum.wonAmount ?? 0,
      matkaUnpaidCount: matkaUnpaid._count,
      matkaUnpaidAmount: matkaUnpaid._sum.wonAmount ?? 0,
    },
    recentSales: sales,
    total,
    page,
    pageSize: PAGE_SIZE,
  });
}

// ── PATCH: mark a winning ticket's prize as handed over to the customer ──────
export async function PATCH(req: NextRequest) {
  try {
    const r = await getRetailer(req);
    if (r.error) return r.error;
    const { betId } = await req.json();
    if (!betId) return json({ error: 'betId required' }, 400);

    const updated = await prisma.lotteryBet.updateMany({
      where: { id: betId, retailerId: r.retailer.id, status: 'WON', prizePaidAt: null },
      data: { prizePaidAt: new Date() },
    });
    if (updated.count !== 1) return json({ error: 'Ticket not found, not a winner, or already marked paid' }, 400);
    return json({ ok: true });
  } catch (e: any) {
    return json({ error: e?.message ?? 'Server error' }, 500);
  }
}
