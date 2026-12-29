// Retailer sells Money Bank (Matka) bets for walk-in customers.
// GET   → markets open for betting + this retailer's Money Bank sales
// POST  → place a whole order (several bets) atomically from the retailer wallet, minus commission
// PATCH → mark a winning bet's prize as handed over to the customer
import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { prisma, verifyToken, clearCache } from '@/lib/api-helper';
import {
  normalizeBetType, validateBetValue, rateFor, marketBettable, blockedAfterOpen, OPEN_ONLY, BET_LABEL,
} from '@/lib/matka';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 50;
const MAX_BETS = 100;
const MAX_STAKE = 100000;

const json = (data: any, status = 200) => NextResponse.json(data, { status });
class SellError extends Error { constructor(message: string, public status: number) { super(message); } }

async function getRetailer(req: NextRequest) {
  const p = verifyToken(req);
  if (!p) return { error: json({ error: 'Unauthorized' }, 401) };
  const user = await prisma.user.findUnique({ where: { id: p.sub }, include: { retailer: true } });
  if (!user || user.role !== 'RETAILER' || !user.retailer)
    return { error: json({ error: 'Only retailers can use this endpoint' }, 403) };
  return { user, retailer: user.retailer };
}

/** The open result of the round in progress (declared open, close not yet declared). */
async function openResultOf(marketId: string) {
  return prisma.matkaResult.findFirst({
    where: { marketId, openPatti: { not: null }, closePatti: null },
    orderBy: { createdAt: 'desc' },
    select: { openPatti: true, openAnk: true },
  });
}

// ── GET ───────────────────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const r = await getRetailer(req);
  if (r.error) return r.error;
  const { retailer } = r;

  const sp = req.nextUrl.searchParams;
  const q = (sp.get('q') ?? '').trim();
  const filter = sp.get('filter') ?? 'all';
  const page = Math.max(1, Number(sp.get('page')) || 1);

  const where: any = { retailerId: retailer.id };
  if (q) {
    where.OR = [
      { betValue: { contains: q } },
      { customerName: { contains: q } },
      { customerPhone: { contains: q.replace(/\D/g, '') || q } },
      { market: { name: { contains: q } } },
    ];
  }
  if (filter === 'active') where.status = 'ACTIVE';
  if (filter === 'won') where.status = 'WON';
  if (filter === 'unpaid') { where.status = 'WON'; where.prizePaidAt = null; }

  const [markets, sales, total, unpaid] = await Promise.all([
    prisma.matkaMarket.findMany({ where: { isActive: true, isResultDeclared: false }, orderBy: { openTime: 'asc' } }),
    prisma.matkaBet.findMany({
      where, orderBy: { placedAt: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      include: { market: { select: { name: true } }, result: { select: { openPatti: true, closePatti: true, jodi: true } } },
    }),
    prisma.matkaBet.count({ where }),
    prisma.matkaBet.aggregate({ where: { retailerId: retailer.id, status: 'WON', prizePaidAt: null }, _sum: { wonAmount: true }, _count: true }),
  ]);

  const now = new Date();
  const open = await Promise.all(markets.filter((m) => marketBettable(m, now)).map(async (m) => {
    const o = await openResultOf(m.id);
    return {
      id: m.id, name: m.name, openTime: m.openTime, closeTime: m.closeTime,
      openDatetime: m.openDatetime, closeDatetime: m.closeDatetime,
      openDeclared: !!o, openPatti: o?.openPatti ?? null, openAnk: o?.openAnk ?? null,
      rates: {
        SINGLE_ANK: m.payoutSingle, JODI: m.payoutJodi, SINGLE_PATTI: m.payoutSP, DOUBLE_PATTI: m.payoutDP,
        TRIPLE_PATTI: m.payoutTP, HALF_SANGAM: m.payoutHalfSangam, FULL_SANGAM: m.payoutFullSangam,
      },
    };
  }));

  return json({
    markets: open,
    sales, total, page, pageSize: PAGE_SIZE,
    commissionPct: retailer.commissionPct,
    unpaidPrizeCount: unpaid._count,
    unpaidPrizeAmount: unpaid._sum.wonAmount ?? 0,
  });
}

// ── POST: place an order ─────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const r = await getRetailer(req);
    if (r.error) return r.error;
    const { user, retailer } = r;
    if (!retailer.isActive) return json({ error: 'Your retailer account is inactive. Contact admin.' }, 403);
    if (user.mustChangePassword) return json({ error: 'Please change your password before selling.' }, 403);

    const body = await req.json();
    const marketId = String(body.marketId ?? '');
    const customerName = String(body.customerName ?? '').trim().slice(0, 80) || null;
    const customerPhone = String(body.customerPhone ?? '').replace(/\D/g, '').slice(-10) || null;
    const items: any[] = Array.isArray(body.bets) ? body.bets : [];
    if (!marketId) return json({ error: 'marketId required' }, 400);
    if (items.length === 0) return json({ error: 'Add at least one bet' }, 400);
    if (items.length > MAX_BETS) return json({ error: `Max ${MAX_BETS} bets per order` }, 400);

    const market = await prisma.matkaMarket.findUnique({ where: { id: marketId } });
    if (!market || !marketBettable(market)) return json({ error: 'This market is closed for betting right now.' }, 400);
    const openRes = await openResultOf(marketId);

    // Validate every line before touching money
    const groupToken = randomBytes(12).toString('base64url');
    const rows = items.map((it, i) => {
      const norm = normalizeBetType(it.betType);
      if (!norm) throw new SellError(`Bet ${i + 1}: invalid game type`, 400);
      const value = String(it.betValue ?? '').trim();
      const vErr = validateBetValue(norm.enum, value);
      if (vErr) throw new SellError(`Bet ${i + 1}: ${vErr}`, 400);
      const amount = Math.floor(Number(it.amount));
      if (!Number.isFinite(amount) || amount < 1 || amount > MAX_STAKE) throw new SellError(`Bet ${i + 1}: amount must be ₹1 – ₹${MAX_STAKE}`, 400);
      const session = OPEN_ONLY.includes(norm.enum) ? 'OPEN' : (String(it.session ?? 'OPEN').toUpperCase() === 'CLOSE' ? 'CLOSE' : 'OPEN');
      if (openRes) { const b = blockedAfterOpen(norm.enum, session); if (b) throw new SellError(`Bet ${i + 1}: ${b}`, 400); }
      const rate = rateFor(market, norm.enum);
      if (rate <= 0) throw new SellError(`Bet ${i + 1}: ${BET_LABEL[norm.enum]} is not enabled for this market`, 400);
      const commission = Math.floor(amount * retailer.commissionPct / 100);
      return {
        userId: user.id, marketId, betType: norm.enum, betValue: value, session, amount,
        potentialWin: amount * rate, status: 'ACTIVE', retailerId: retailer.id, commission,
        customerName, customerPhone, groupToken,
      };
    });

    const totalCost = rows.reduce((s, b) => s + b.amount, 0);
    const commission = rows.reduce((s, b) => s + b.commission, 0);
    const netCost = totalCost - commission;
    const stamp = Date.now();

    const newBalance = await prisma.$transaction(async (tx) => {
      const charged = await tx.wallet.updateMany({
        where: { userId: user.id, balance: { gte: netCost } },
        data: { balance: { decrement: netCost } },
      });
      if (charged.count !== 1) {
        const w = await tx.wallet.findUnique({ where: { userId: user.id }, select: { balance: true } });
        throw new SellError(`Insufficient balance. Need ₹${netCost}, have ₹${w?.balance ?? 0}`, 402);
      }
      await tx.matkaBet.createMany({ data: rows });
      await tx.transaction.create({
        data: { userId: user.id, type: 'BET_DEBIT', status: 'SUCCESS', amount: totalCost, coins: totalCost, orderId: `RMK-${marketId.slice(-6)}-${stamp}-${randomBytes(2).toString('hex')}` },
      });
      if (commission > 0) {
        await tx.transaction.create({
          data: { userId: user.id, type: 'COMMISSION', status: 'SUCCESS', amount: 0, coins: commission, orderId: `RMC-${marketId.slice(-6)}-${stamp}-${randomBytes(2).toString('hex')}` },
        });
      }
      await tx.retailer.update({
        where: { id: retailer.id },
        data: { totalSales: { increment: rows.length }, totalCommission: { increment: commission } },
      });
      const w = await tx.wallet.findUnique({ where: { userId: user.id }, select: { balance: true } });
      return w?.balance ?? 0;
    }, { timeout: 30000, maxWait: 10000 });

    clearCache('admin:markets');

    return json({
      ok: true, count: rows.length, totalCost, commission, netCost, newBalance,
      customerName, customerPhone, marketName: market.name,
      potentialWin: rows.reduce((s, b) => s + b.potentialWin, 0),
      groupToken, groupUrl: `/ticket/${groupToken}`,
      bets: rows.map((b) => ({ betType: b.betType, label: BET_LABEL[b.betType], betValue: b.betValue, session: b.session, amount: b.amount, potentialWin: b.potentialWin })),
    });
  } catch (e: any) {
    if (e instanceof SellError) return json({ error: e.message }, e.status);
    console.error('retailer matka error:', e);
    return json({ error: e?.message ?? 'Server error' }, 500);
  }
}

// ── PATCH: prize handed over ─────────────────────────────────────────────────
export async function PATCH(req: NextRequest) {
  try {
    const r = await getRetailer(req);
    if (r.error) return r.error;
    const { betId } = await req.json();
    if (!betId) return json({ error: 'betId required' }, 400);
    const updated = await prisma.matkaBet.updateMany({
      where: { id: betId, retailerId: r.retailer.id, status: 'WON', prizePaidAt: null },
      data: { prizePaidAt: new Date() },
    });
    if (updated.count !== 1) return json({ error: 'Bet not found, not a winner, or already marked paid' }, 400);
    return json({ ok: true });
  } catch (e: any) {
    return json({ error: e?.message ?? 'Server error' }, 500);
  }
}
