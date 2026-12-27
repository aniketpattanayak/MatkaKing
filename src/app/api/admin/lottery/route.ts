export const maxDuration = 60; // 60s timeout for ticket generation

import { NextRequest, NextResponse } from 'next/server';
import { prisma, verifyToken, isAdminToken, json } from '@/lib/api-helper';

function isAdmin(req: NextRequest) { return isAdminToken(req); }

export async function GET(req: NextRequest) {
  try {
    if (!isAdmin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const series = await prisma.lotterySeries.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { tickets: true } } },
    });
    return NextResponse.json({ series });
  } catch (e: any) {
    console.error('lottery GET error:', e.message);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

/** Required profit % — 0 to 500, defaults to 30 when missing/invalid. */
function clampProfitPct(v: unknown): number {
  const n = Math.round(Number(v));
  if (v === undefined || v === null || v === '' || !Number.isFinite(n)) return 30;
  return Math.min(500, Math.max(0, n));
}

export async function POST(req: NextRequest) {
  try {
    const p = isAdmin(req);
    if (!p) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const { action, seriesId, name, prefix, ticketPrice, prizePool, firstPrize, secondPrize, thirdPrize, totalTickets, drawAt, saleStartAt, status } = body;

    // ── Create series ────────────────────────────────────────────────────────
    if (action === 'create_series') {
      if (!name || !prefix || !ticketPrice || !totalTickets || !drawAt)
        return NextResponse.json({ error: 'All fields required' }, { status: 400 });
      // Prevent backdated lottery
      const drawDate = new Date(drawAt.includes('T') && !drawAt.includes('Z') && !drawAt.includes('+') ? drawAt+'+05:30' : drawAt);
      if (drawDate <= new Date())
        return NextResponse.json({ error: 'Draw date must be in the future. Cannot create backdated lottery.' }, { status: 400 });
      const fp = Number(firstPrize  || 0);
      const sp = Number(secondPrize || 0);
      const tp = Number(thirdPrize  || 0);
      const totalPrizePool = (fp+sp+tp) > 0 ? (fp+sp+tp) : Number(prizePool || 0);

      const cleanPrefix = prefix.toUpperCase();
      const total       = Number(totalTickets);
      const startNum    = 1;
      const endNum      = total;

      // Check prefix not already used
      const existing = await prisma.lotterySeries.findFirst({ where: { prefix: cleanPrefix } });
      if (existing) return NextResponse.json({ error: `Prefix "${cleanPrefix}" already used by "${existing.name}"` }, { status: 409 });

      // Create series — using correct schema fields
      const series = await prisma.lotterySeries.create({
        data: {
          name,
          prefix:      cleanPrefix,
          startNumber: startNum,      // ✅ correct field
          endNumber:   endNum,        // ✅ correct field
          ticketPrice: Number(ticketPrice),
          prizePool:   totalPrizePool,
          firstPrize:  fp,
          secondPrize: sp,
          thirdPrize:  tp,
          profitPct:   clampProfitPct(body.profitPct),
          // drawAt from datetime-local is in local time (IST) - parse correctly
          saleStartAt: saleStartAt
            ? (saleStartAt.includes('T') && !saleStartAt.includes('Z') && !saleStartAt.includes('+')
              ? new Date(saleStartAt + '+05:30').toISOString()
              : new Date(saleStartAt).toISOString())
            : new Date().toISOString(),
          drawAt: drawAt.includes('T') && !drawAt.includes('Z') && !drawAt.includes('+')
            ? new Date(drawAt + '+05:30')  // treat as IST
            : new Date(drawAt),
          status:      'OPEN',
          isActive:    true,
        },
      });

      // For large counts, generate first batch immediately then continue
      // This prevents timeout on Vercel
      // Vercel hobby has 10s timeout — build array in memory then single DB call
      const BATCH = 5000; // larger batch = faster inserts
      let created = 0;
      const padLen = String(endNum).length; // dynamic padding based on total tickets
      for (let i = startNum; i <= endNum; i += BATCH) {
        const batch = [];
        for (let j = i; j <= Math.min(i + BATCH - 1, endNum); j++) {
          batch.push({
            seriesId:   series.id,
            ticketCode: `${cleanPrefix}${String(j).padStart(Math.max(4, padLen), '0')}`,
            isSold:     false,
            isWinner:   false,
          });
        }
        await prisma.$executeRawUnsafe(`INSERT OR IGNORE INTO "LotteryTicket" ("id","seriesId","ticketCode","isSold","isWinner","createdAt") VALUES ${batch.map((_:any,i:number)=>`(?,?,?,0,0,datetime('now'))`).join(',')}`, ...batch.flatMap((t:any)=>[t.id??require('crypto').randomUUID().replace(/-/g,'').slice(0,25),t.seriesId,t.ticketCode]));
        created += batch.length;
      }

      // Auto-schedule the draw
      try {
        await prisma.scheduledDraw.upsert({
          where:  { seriesId: series.id },
          update: { drawAt: series.drawAt, status: 'PENDING' },
          create: { seriesId: series.id, drawAt: series.drawAt, status: 'PENDING' },
        });
      } catch(e) { /* ignore if model not ready */ }

      return NextResponse.json({ ok: true, series, ticketsGenerated: created, total: Number(totalTickets) });
    }

    // ── Update required profit % (only before the draw) ─────────────────────
    if (action === 'set_profit_pct') {
      if (!seriesId) return NextResponse.json({ error: 'seriesId required' }, { status: 400 });
      const s = await prisma.lotterySeries.findUnique({ where: { id: seriesId }, select: { status: true } });
      if (!s) return NextResponse.json({ error: 'Series not found' }, { status: 404 });
      if (s.status === 'DRAWN') return NextResponse.json({ error: 'Series already drawn' }, { status: 400 });
      const updated = await prisma.lotterySeries.update({ where: { id: seriesId }, data: { profitPct: clampProfitPct(body.profitPct) } });
      return NextResponse.json({ ok: true, profitPct: updated.profitPct });
    }

    // ── Update status ────────────────────────────────────────────────────────
    if (action === 'update_status') {
      if (!seriesId || !status) return NextResponse.json({ error: 'seriesId and status required' }, { status: 400 });
      const updated = await prisma.lotterySeries.update({ where: { id: seriesId }, data: { status } });
      return NextResponse.json({ ok: true, series: updated });
    }

    // ── Delete series ────────────────────────────────────────────────────────
    if (action === 'extend_series') {
      if (!seriesId) return NextResponse.json({ error:'seriesId required' },{ status:400 });
      const count = Number(body.count || 100);
      const series = await prisma.lotterySeries.findUnique({ where:{ id:seriesId } });
      if (!series) return NextResponse.json({ error:'Series not found' },{ status:404 });
      // Find last ticket number
      const last = await prisma.lotteryTicket.findFirst({ where:{ seriesId }, orderBy:{ ticketCode:'desc' } });
      const lastNum = last ? parseInt(last.ticketCode.replace(series.prefix,'')) : series.endNumber;
      const newEnd = lastNum + count;
      const padLen = Math.max(4, String(newEnd).length);
      const batch = [];
      for (let i = lastNum+1; i <= newEnd; i++) {
        batch.push({ seriesId, ticketCode: series.prefix+String(i).padStart(padLen,'0'), isSold:false, isWinner:false });
      }
      await prisma.lotteryTicket.createMany({ data:batch });
      await prisma.lotterySeries.update({ where:{id:seriesId}, data:{ endNumber:newEnd } });
      return NextResponse.json({ ok:true, added:count, newEnd });
    }

    if (action === 'extend_series') {
      if (!seriesId) return NextResponse.json({ error:'seriesId required' },{ status:400 });
      const count = Number(body.count || 100);
      const series = await prisma.lotterySeries.findUnique({ where:{ id:seriesId } });
      if (!series) return NextResponse.json({ error:'Series not found' },{ status:404 });
      const last = await prisma.lotteryTicket.findFirst({ where:{ seriesId }, orderBy:{ ticketCode:'desc' } });
      const lastNum = last ? parseInt(last.ticketCode.replace(series.prefix,'')) : series.endNumber;
      const newEnd = lastNum + count;
      const padLen = Math.max(4, String(newEnd).length);
      const batch = [];
      for (let i = lastNum+1; i <= newEnd; i++) {
        batch.push({ seriesId, ticketCode: series.prefix+String(i).padStart(padLen,'0'), isSold:false, isWinner:false });
      }
      await prisma.lotteryTicket.createMany({ data:batch });
      await prisma.lotterySeries.update({ where:{id:seriesId}, data:{ endNumber:newEnd } });
      return NextResponse.json({ ok:true, added:count, newEnd });
    }

    if (action === 'delete_series') {
      if (!seriesId) return NextResponse.json({ error: 'seriesId required' }, { status: 400 });
      await prisma.lotteryBet.deleteMany({ where: { seriesId } });
      await prisma.lotteryTicket.deleteMany({ where: { seriesId } });
      await prisma.lotterySeries.delete({ where: { id: seriesId } });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

  } catch (e: any) {
    console.error('lottery POST error:', e.message);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}