import { NextRequest, NextResponse } from 'next/server';
import { prisma, verifyToken, isAdminToken, json, clearCache, getCache, setCache } from '@/lib/api-helper';
import { DEFAULT_MATKA_PROFIT_PCT } from '@/lib/matka';

const clampProfitPct = (v: any) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(500, Math.max(0, n)) : DEFAULT_MATKA_PROFIT_PCT;
};

async function isAdmin(req: NextRequest) {
  const p = verifyToken(req);
  if (!p) return false;
  const u = await prisma.user.findUnique({ where: { id: p.sub }, select: { role: true } });
  return u?.role === 'ADMIN' || u?.role === 'SUPERADMIN';
}

export async function GET(req: NextRequest) {
  if (!await isAdmin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  // Live result check - real-time payout calculation
  const check = req.nextUrl?.searchParams?.get('check') ?? new URL(req.url).searchParams.get('check');
  // Market all-time summary
  const summary = req.nextUrl?.searchParams?.get('summary') ?? new URL(req.url).searchParams.get('summary');
  if (summary === '1') {
    const url2 = new URL(req.url);
    const marketId2 = url2.searchParams.get('marketId') ?? '';
    if (!marketId2) return json({ error: 'marketId required' }, 400);
    const [collected, paid] = await Promise.all([
      prisma.matkaBet.aggregate({
        where: { marketId: marketId2 },
        _sum: { amount: true },
      }),
      prisma.matkaBet.aggregate({
        where: { marketId: marketId2, status: 'WON' },
        _sum: { wonAmount: true },
      }),
    ]);
    const totalCollected = collected._sum.amount ?? 0;
    const totalPaid = paid._sum.wonAmount ?? 0;
    return json({ totalCollected, totalPaid, allTimeProfit: totalCollected - totalPaid });
  }

  if (check === '1') {
    const url        = new URL(req.url);
    const marketId   = url.searchParams.get('marketId') ?? '';
    const openPatti  = url.searchParams.get('openPatti') ?? '';
    const closePatti = url.searchParams.get('closePatti') ?? '';

    if (!marketId || openPatti.length < 3 || closePatti.length < 3)
      return json({ error: 'marketId, openPatti, closePatti required' }, 400);

    const openAnk  = openPatti.split('').reduce((s:number,d:string)=>s+parseInt(d),0) % 10;
    const closeAnk = closePatti.split('').reduce((s:number,d:string)=>s+parseInt(d),0) % 10;
    const jodi     = `${openAnk}${closeAnk}`;

    const market = await prisma.matkaMarket.findUnique({ where: { id: marketId } });
    const PAYOUT: Record<string,number> = {
      ANK: market?.payoutSingle ?? 9, SINGLE_ANK: market?.payoutSingle ?? 9,
      JODI: market?.payoutJodi ?? 90,
      SINGLE_PATTI: market?.payoutSP ?? 140, SP: market?.payoutSP ?? 140,
      DOUBLE_PATTI: market?.payoutDP ?? 280, DP: market?.payoutDP ?? 280,
      TRIPLE_PATTI: market?.payoutTP ?? 450, TP: market?.payoutTP ?? 450,
      HALF_SANGAM: market?.payoutHalfSangam ?? 1500,
      FULL_SANGAM: market?.payoutFullSangam ?? 11000,
    };

    const bets = await prisma.matkaBet.findMany({ take: 5000,
      where: { marketId, status: 'ACTIVE' },
      select: { id:true, betType:true, betValue:true, session:true, amount:true, commission:true },
    });

    const totalBets = bets.reduce((s:number,b:any)=>s+b.amount,0);
    const retailerCommission = bets.reduce((s:number,b:any)=>s+(b.commission??0),0);
    const netCollected = totalBets - retailerCommission;
    const profitPct = (market as any)?.profitPct ?? DEFAULT_MATKA_PROFIT_PCT;
    let totalPayout = 0; let winnerCount = 0;
    for (const bet of bets) {
      const bt = bet.betType?.toUpperCase();
      const bv = bet.betValue ?? '';
      let won = false;
      if ((bt==='ANK'||bt==='SINGLE_ANK') && (bet.session==='OPEN'?String(openAnk):String(closeAnk))===bv) won=true;
      if (bt==='JODI' && bv===jodi) won=true;
      if ((bt==='SINGLE_PATTI'||bt==='SP') && bet.session==='OPEN'  && bv===openPatti)  won=true;
      if ((bt==='SINGLE_PATTI'||bt==='SP') && bet.session==='CLOSE' && bv===closePatti) won=true;
      if ((bt==='DOUBLE_PATTI'||bt==='DP') && bet.session==='OPEN'  && bv===openPatti)  won=true;
      if ((bt==='DOUBLE_PATTI'||bt==='DP') && bet.session==='CLOSE' && bv===closePatti) won=true;
      if ((bt==='TRIPLE_PATTI'||bt==='TP') && bet.session==='OPEN'  && bv===openPatti)  won=true;
      if ((bt==='TRIPLE_PATTI'||bt==='TP') && bet.session==='CLOSE' && bv===closePatti) won=true;
      // Half Sangam: OpenPatti-CloseAnk only (e.g. "145-5")
      if (bt==='HALF_SANGAM') {
        const parts = bv.split('-');
        if (parts.length===2 && parts[0].length===3 && parts[1].length===1) {
          if (parts[0]===openPatti && parts[1]===String(closeAnk)) won=true;
        }
      }
      if (bt==='FULL_SANGAM' && bv===`${openPatti}-${closePatti}`) won=true;
      if (won) { totalPayout += bet.amount*(PAYOUT[bt??'']??0); winnerCount++; }
    }
    // Safe = net collection covers winnings plus the admin's required profit %
    const required = Math.ceil(totalPayout * (1 + profitPct / 100));
    return json({ winnerCount, totalPayout, totalBets, netCollected, retailerCommission, profitPct, required, jodi, openAnk, closeAnk,
      isSafe: totalPayout === 0 || netCollected >= required });
  }

  const adminCacheKey = 'admin:markets';
  const adminCached = getCache(adminCacheKey);
  if (adminCached) return NextResponse.json(adminCached);

  // Compute isOpen from IST time
  const nowIST = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const curMin = nowIST.getHours() * 60 + nowIST.getMinutes();
  const hm = (t: string) => { const [h,m] = t.split(':').map(Number); return h*60+m; };

  // Fetch markets separately so a stats failure never hides markets
  let markets: any[] = [];
  let marketsError: string | null = null;
  try {
    markets = await prisma.matkaMarket.findMany({
      include: {
        results: { where: { createdAt: { gte: new Date(new Date().setHours(0,0,0,0)) } }, take: 1, orderBy: { createdAt: 'desc' } },
        _count: { select: { bets: true } },
      },
      orderBy: { openTime: 'asc' },
    });
  } catch (e: any) {
    marketsError = e.message;
    console.error('admin/markets findMany error:', e.message);
    // Fallback: try without results include in case MatkaResult has schema mismatch
    try {
      markets = await prisma.matkaMarket.findMany({ orderBy: { openTime: 'asc' } });
      marketsError = null;
    } catch (e2: any) {
      console.error('admin/markets fallback error:', e2.message);
      marketsError = e2.message;
    }
  }

  let pendingBets = 0;
  let potentialPayout = 0;
  try {
    const stats = await prisma.matkaBet.aggregate({
      _sum: { amount: true, potentialWin: true },
      where: { status: 'ACTIVE' },
    });
    pendingBets    = stats._sum.amount      ?? 0;
    potentialPayout = stats._sum.potentialWin ?? 0;
  } catch (_) { /* stats failure is non-fatal */ }

  const enriched = markets.map((m: any) => {
    const timeOpen = curMin >= hm(m.openTime) && curMin < hm(m.closeTime);
    const open = m.isOpen || timeOpen;
    return { ...m, isOpen: open };
  });
  const adminResp = { markets: enriched, pendingBets, potentialPayout, ...(marketsError ? { _dbError: marketsError } : {}) };
  if (enriched.length > 0) setCache(adminCacheKey, adminResp, 60000);
  return NextResponse.json(adminResp);
}

export async function POST(req: NextRequest) {
  if (!await isAdmin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json();
  const { action, marketId, openPatti, closePatti, name, openTime, closeTime, resultTime, saleTime,
          saleDatetime, openDatetime, closeDatetime, profitPct } = body;

  // ── Create market ─────────────────────────────────────────────────────────
  if (action === 'create_market') {
    if (!name || !openTime || !closeTime)
      return NextResponse.json({ error: 'name, openTime, closeTime required' }, { status: 400 });

    // Parse datetime-local values from form (e.g. "2026-09-15T13:00")
    // Prisma converts to UTC automatically when saving DateTime fields
    const toDate = (v?: string) => v ? new Date(v) : null;

    const market = await prisma.matkaMarket.create({
      data: {
        name, openTime, closeTime,
        resultTime: resultTime ?? '00:00',
        saleTime: saleTime ?? openTime,
        saleDatetime:  toDate(saleDatetime),
        openDatetime:  toDate(openDatetime),
        closeDatetime: toDate(closeDatetime),
        isActive: true,
        // Market starts closed — opens automatically at saleDatetime
        isOpen: false,
        payoutSingle: 9, payoutJodi: 90, payoutSP: 140, payoutDP: 280, payoutTP: 450,
        payoutHalfSangam: 1500, payoutFullSangam: 11000,
        profitPct: clampProfitPct(profitPct ?? DEFAULT_MATKA_PROFIT_PCT),
      },
    });
    clearCache('matka:markets');
    clearCache('admin:markets');
    return NextResponse.json({ ok: true, market });
  }

  // ── Set required profit % ───────────────────────────────────────────────
  if (action === 'set_profit_pct') {
    if (!marketId) return json({ error: 'marketId required' }, 400);
    const m = await prisma.matkaMarket.findUnique({ where: { id: marketId }, select: { isResultDeclared: true } });
    if (!m) return json({ error: 'Market not found' }, 404);
    if (m.isResultDeclared) return json({ error: 'Result already declared for this market' }, 400);
    const updated = await prisma.matkaMarket.update({ where: { id: marketId }, data: { profitPct: clampProfitPct(profitPct) } });
    clearCache('admin:markets');
    return json({ ok: true, profitPct: updated.profitPct });
  }

  // ── Toggle market open/closed ─────────────────────────────────────────────
  if (action === 'toggle_market') {
    const market = await prisma.matkaMarket.findUnique({ where: { id: marketId } });
    if (!market) return NextResponse.json({ error: 'Market not found' }, { status: 404 });
    // Cannot re-open if result already declared
    if (market.isResultDeclared && !market.isOpen)
      return NextResponse.json({ error: 'Cannot reopen market after result is declared. Wait for next day.' }, { status: 400 });
    await prisma.matkaMarket.update({ where: { id: marketId }, data: { isOpen: !market.isOpen } });
    return NextResponse.json({ ok: true });
  }

  // ── Delete market ─────────────────────────────────────────────────────────
  if (action === 'delete_market') {
    await prisma.matkaBet.deleteMany({ where: { marketId } });
    await prisma.matkaResult.deleteMany({ where: { marketId } });
    await prisma.matkaMarket.delete({ where: { id: marketId } });
    return NextResponse.json({ ok: true });
  }

  // ── Declare OPEN patti (Step 1) ───────────────────────────────────────────
  // Settles only: SINGLE_ANK (session=OPEN), SP/DP/TP (session=OPEN)
  // Leaves ACTIVE: JODI, close-side bets, Half Sangam, Full Sangam
  if (action === 'declare_open') {
    const { openPatti } = body;
    if (!marketId || !openPatti || openPatti.length !== 3)
      return NextResponse.json({ error: 'marketId and 3-digit openPatti required' }, { status: 400 });

    const market = await prisma.matkaMarket.findUnique({ where: { id: marketId } });
    if (!market) return NextResponse.json({ error: 'Market not found' }, { status: 404 });

    const openAnk = openPatti.split('').reduce((s: number, d: string) => s + parseInt(d), 0) % 10;

    const RATES: Record<string, number> = {
      SINGLE_ANK: market.payoutSingle, ANK: market.payoutSingle,
      SINGLE_PATTI: market.payoutSP,   SP: market.payoutSP,
      DOUBLE_PATTI: market.payoutDP,   DP: market.payoutDP,
      TRIPLE_PATTI: market.payoutTP,   TP: market.payoutTP,
    };

    // Find or create result row for today
    let result = await prisma.matkaResult.findFirst({
      where: { marketId, declaredAt: { gte: new Date(new Date().setHours(0,0,0,0)) } },
      orderBy: { createdAt: 'desc' },
    });
    if (!result) {
      result = await prisma.matkaResult.create({
        data: { marketId, openPatti, openAnk, declaredAt: new Date() },
      });
    } else {
      result = await prisma.matkaResult.update({
        where: { id: result.id },
        data: { openPatti, openAnk, declaredAt: new Date().toISOString() },
      });
    }

    // Settle only open-side bets — full payout at declared rates (no scaling)
    const openBets = await prisma.matkaBet.findMany({
      where: {
        marketId, status: 'ACTIVE', session: 'OPEN',
        betType: { in: ['SINGLE_ANK', 'SINGLE_PATTI', 'DOUBLE_PATTI', 'TRIPLE_PATTI'] },
      },
    });

    let totalPayout = 0;
    for (const bet of openBets) {
      const bv = bet.betValue;
      const bt = bet.betType;
      let won = false;
      if (bt === 'SINGLE_ANK' && bv === String(openAnk)) won = true;
      if ((bt === 'SINGLE_PATTI' || bt === 'DOUBLE_PATTI' || bt === 'TRIPLE_PATTI') && bet.session === 'OPEN' && bv === openPatti) won = true;
      const wonAmount = won ? bet.amount * (RATES[bt] ?? 0) : 0;
      await prisma.matkaBet.update({ where: { id: bet.id }, data: { status: won ? 'WON' : 'LOST', wonAmount, resultId: result!.id } });
      if (won && wonAmount > 0) {
        totalPayout += wonAmount;
        await prisma.wallet.update({ where: { userId: bet.userId }, data: { balance: { increment: wonAmount }, totalWon: { increment: wonAmount } } });
        await prisma.transaction.create({ data: { userId: bet.userId, type: 'WIN_CREDIT', status: 'SUCCESS', coins: wonAmount, amount: 0, orderId: `MKW-O-${Date.now()}-${Math.random().toString(36).slice(2,6)}` } });
      }
    }
    await prisma.matkaResult.update({ where: { id: result!.id }, data: { totalPayout: { increment: totalPayout } } });

    return NextResponse.json({ ok: true, settled: openBets.length, totalPayout, openAnk, openPatti });
  }

  // ── Declare CLOSE patti (Step 2) ──────────────────────────────────────────
  // Settles: JODI, close-side SINGLE_ANK/SP/DP/TP, HALF_SANGAM, FULL_SANGAM
  if (action === 'declare_close') {
    const { closePatti } = body;
    if (!marketId || !closePatti || closePatti.length !== 3)
      return NextResponse.json({ error: 'marketId and 3-digit closePatti required' }, { status: 400 });

    const market = await prisma.matkaMarket.findUnique({ where: { id: marketId } });
    if (!market) return NextResponse.json({ error: 'Market not found' }, { status: 404 });

    // Find today's result row (must exist with openPatti already)
    // Get today's results and filter in JS to avoid SQLite datetime issues
    const allResults = await prisma.matkaResult.findMany({
      where: { marketId },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    const todayStart = new Date(); todayStart.setHours(0,0,0,0);
    const result = allResults.find(r => new Date(r.createdAt) >= todayStart) ?? allResults[0] ?? null;
    if (!result || !result.openPatti || result.openAnk === null) {
      return NextResponse.json({ error: 'Declare Open Patti first' }, { status: 400 });
    }

    const closeAnk = closePatti.split('').reduce((s: number, d: string) => s + parseInt(d), 0) % 10;
    const jodi = `${result.openAnk}${closeAnk}`;
    const openPatti = result.openPatti;
    const openAnk = result.openAnk;

    const RATES: Record<string, number> = {
      SINGLE_ANK: market.payoutSingle, ANK: market.payoutSingle,
      JODI: market.payoutJodi,
      SINGLE_PATTI: market.payoutSP,   SP: market.payoutSP,
      DOUBLE_PATTI: market.payoutDP,   DP: market.payoutDP,
      TRIPLE_PATTI: market.payoutTP,   TP: market.payoutTP,
      HALF_SANGAM: market.payoutHalfSangam,
      FULL_SANGAM: market.payoutFullSangam,
    };

    // Settle everything still ACTIVE for this market — full payout at declared rates (no scaling)
    const remaining = await prisma.matkaBet.findMany({
      where: { marketId, status: 'ACTIVE' },
    });

    let totalPayout = 0;
    for (const bet of remaining) {
      const bv = bet.betValue;
      const bt = bet.betType;
      let won = false;
      if (bt === 'SINGLE_ANK' && bet.session === 'CLOSE' && bv === String(closeAnk)) won = true;
      if (bt === 'JODI' && bv === jodi) won = true;
      if ((bt === 'SINGLE_PATTI' || bt === 'DOUBLE_PATTI' || bt === 'TRIPLE_PATTI') && bet.session === 'CLOSE' && bv === closePatti) won = true;
      if (bt === 'HALF_SANGAM') {
        const parts = bv.split('-');
        if (parts.length === 2) {
          const [patti, ank] = parts;
          if (patti.length === 3 && ank.length === 1 && patti === openPatti && ank === String(closeAnk)) won = true;
        }
      }
      if (bt === 'FULL_SANGAM') {
        const [a, b] = bv.split('-');
        if (a === openPatti && b === closePatti) won = true;
      }
      const wonAmount = won ? bet.amount * (RATES[bt] ?? 0) : 0;
      await prisma.matkaBet.update({ where: { id: bet.id }, data: { status: won ? 'WON' : 'LOST', wonAmount, resultId: result.id } });
      if (won && wonAmount > 0) {
        totalPayout += wonAmount;
        await prisma.wallet.update({ where: { userId: bet.userId }, data: { balance: { increment: wonAmount }, totalWon: { increment: wonAmount } } });
        await prisma.transaction.create({ data: { userId: bet.userId, type: 'WIN_CREDIT', status: 'SUCCESS', coins: wonAmount, amount: 0, orderId: `MKW-C-${Date.now()}-${Math.random().toString(36).slice(2,6)}` } });
      }
    }

    await prisma.matkaResult.update({
      where: { id: result.id },
      data: {
        closePatti, closeAnk, jodi,
        totalPayout: { increment: totalPayout },
        declaredAt: new Date().toISOString(),
      },
    });

    await prisma.matkaMarket.update({
      where: { id: marketId },
      data: { isResultDeclared: true, isOpen: false },
    });

    // Build breakdown by bet type
    const breakdown: Record<string,{count:number,payout:number}> = {};
    for (const bet of remaining) {
      const bt = bet.betType;
      if (!breakdown[bt]) breakdown[bt] = { count:0, payout:0 };
      breakdown[bt].count++;
    }
    return NextResponse.json({ ok: true, settled: remaining.length, totalPayout, jodi, openAnk, closeAnk, breakdown });
  }

  // ── Update game rates ────────────────────────────────────────────────────
  if (action === 'update_rates') {
    const { marketId, payoutSingle, payoutJodi, payoutSP, payoutDP, payoutTP, payoutHalfSangam, payoutFullSangam, collectionPayoutPct } = body;
    if (!marketId) return json({ error: 'marketId required' }, 400);
    const updated = await prisma.matkaMarket.update({
      where: { id: marketId },
      data: {
        ...(payoutSingle          !== undefined && { payoutSingle:          Number(payoutSingle) }),
        ...(payoutJodi            !== undefined && { payoutJodi:            Number(payoutJodi) }),
        ...(payoutSP              !== undefined && { payoutSP:              Number(payoutSP) }),
        ...(payoutDP              !== undefined && { payoutDP:              Number(payoutDP) }),
        ...(payoutTP              !== undefined && { payoutTP:              Number(payoutTP) }),
        ...(payoutHalfSangam      !== undefined && { payoutHalfSangam:      Number(payoutHalfSangam) }),
        ...(payoutFullSangam      !== undefined && { payoutFullSangam:      Number(payoutFullSangam) }),
        ...(collectionPayoutPct   !== undefined && { collectionPayoutPct:   Math.min(100, Math.max(1, Number(collectionPayoutPct))) }),
        ...(body.profitPct        !== undefined && { profitPct:             clampProfitPct(body.profitPct) }),
      },
    });
    return json({ ok: true, market: updated });
  }
}
