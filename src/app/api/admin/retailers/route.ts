import { NextRequest, NextResponse } from 'next/server';
import { prisma, isAdminToken } from '@/lib/api-helper';
import bcrypt from 'bcryptjs';

function json(data: any, status = 200) { return NextResponse.json(data, { status }); }

export async function GET(req: NextRequest) {
  if (!isAdminToken(req)) return json({ error: 'Forbidden' }, 403);
  const retailers = await prisma.retailer.findMany({
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { id: true, name: true, email: true } }, _count: { select: { bets: true } } },
  });
  return json({ retailers });
}

export async function POST(req: NextRequest) {
  if (!isAdminToken(req)) return json({ error: 'Forbidden' }, 403);
  try {
    const { name, phone: rawPhone, commissionPct } = await req.json();
    const phone = String(rawPhone ?? '').replace(/\D/g, '').slice(-10);
    if (!name || phone.length !== 10) return json({ error: 'Name and a valid 10-digit phone are required' }, 400);

    const dupRetailer = await prisma.retailer.findUnique({ where: { phone } });
    if (dupRetailer) return json({ error: `A retailer with phone ${phone} already exists (${dupRetailer.code})` }, 409);

    const code = `RET${phone.slice(-4)}${Date.now().toString(36).slice(-3).toUpperCase()}`;
    const pct = Math.min(100, Math.max(0, Number(commissionPct ?? 10) || 0));

    const existing = await prisma.user.findFirst({ where: { phone: { endsWith: phone } } });
    if (existing) {
      if (existing.role === 'ADMIN' || existing.role === 'SUPERADMIN')
        return json({ error: 'This phone belongs to an admin account' }, 409);
      const alreadyLinked = await prisma.retailer.findUnique({ where: { userId: existing.id } });
      if (alreadyLinked) return json({ error: `This user is already retailer ${alreadyLinked.code}` }, 409);

      const retailer = await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: existing.id }, data: { role: 'RETAILER' } });
        await tx.wallet.upsert({ where: { userId: existing.id }, update: {}, create: { userId: existing.id } });
        return tx.retailer.create({ data: { name, phone, code, commissionPct: pct, userId: existing.id } });
      });
      return json({
        ok: true, retailer, loginCode: code, defaultPassword: null, linkedExisting: true,
        message: `Linked to existing user. Login with retailer code ${code} (or ${existing.email}) and the user's existing password.`,
      });
    }

    const retailer = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: `${code.toLowerCase()}@retailer.internal`, phone, name,
          passwordHash: await bcrypt.hash(phone, 10), role: 'RETAILER', referralCode: code,
          mustChangePassword: true,
        },
      });
      await tx.wallet.create({ data: { userId: newUser.id } });
      return tx.retailer.create({ data: { name, phone, code, commissionPct: pct, userId: newUser.id } });
    }, { timeout: 15000 });
    return json({
      ok: true, retailer, loginCode: code, defaultPassword: phone, linkedExisting: false,
      message: `Login with retailer code ${code} and password ${phone}. They will be asked to change it on first login.`,
    });
  } catch (e: any) {
    if (e?.code === 'P2002') return json({ error: 'Phone or code already in use' }, 409);
    return json({ error: e?.message ?? 'Server error' }, 500);
  }
}

export async function PATCH(req: NextRequest) {
  if (!isAdminToken(req)) return json({ error: 'Forbidden' }, 403);
  const { retailerId, commissionPct, isActive } = await req.json();
  if (!retailerId) return json({ error: 'retailerId required' }, 400);
  const updated = await prisma.retailer.update({
    where: { id: retailerId },
    data: {
      ...(commissionPct !== undefined && { commissionPct: Math.min(100, Math.max(0, Number(commissionPct))) }),
      ...(isActive !== undefined && { isActive: Boolean(isActive) }),
    },
  });
  return json({ ok: true, retailer: updated });
}

export async function DELETE(req: NextRequest) {
  if (!isAdminToken(req)) return json({ error: 'Forbidden' }, 403);
  const { retailerId } = await req.json();
  if (!retailerId) return json({ error: 'retailerId required' }, 400);
  const retailer = await prisma.retailer.findUnique({ where: { id: retailerId } });
  if (!retailer) return json({ error: 'Retailer not found' }, 404);
  await prisma.$transaction(async (tx) => {
    // keep the sold tickets (and their share links) but unlink them from the retailer row
    await tx.lotteryBet.updateMany({ where: { retailerId }, data: { retailerId: null } });
    await tx.retailer.delete({ where: { id: retailerId } });
    if (retailer.userId) await tx.user.update({ where: { id: retailer.userId }, data: { role: 'USER' } });
  });
  return json({ ok: true });
}
