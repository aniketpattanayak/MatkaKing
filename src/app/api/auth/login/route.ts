import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { prisma, JWT_SECRET, json } from '@/lib/api-helper';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();
    if (!email || !password) return json({ error: 'Email / retailer code and password required' }, 400);

    // Select only fields we actually need — skip heavy columns
    const select = {
      id:           true,
      name:         true,
      email:        true,
      role:         true,
      passwordHash: true,
      isActive:     true,
      referralCode: true,
      mustChangePassword: true,
      wallet:       { select: { balance: true } },
    } as const;

    // Login identifier can be: email, retailer code (e.g. RET1234ABC), or phone number
    const ident = String(email).trim();
    let user: Prisma.UserGetPayload<{ select: typeof select }> | null = null;
    if (ident.includes('@')) {
      user = await prisma.user.findUnique({ where: { email: ident.toLowerCase() }, select });
    } else {
      const retailer = await prisma.retailer.findUnique({ where: { code: ident.toUpperCase() }, select: { userId: true } });
      if (retailer?.userId) {
        user = await prisma.user.findUnique({ where: { id: retailer.userId }, select });
      } else {
        const phone = ident.replace(/\D/g, '');
        if (phone.length >= 10) user = await prisma.user.findFirst({ where: { phone: { endsWith: phone.slice(-10) } }, select });
      }
    }

    // Compare password in parallel with response preparation
    // bcrypt.compare is CPU-bound — await it only after finding the user
    if (!user || !await bcrypt.compare(password, user.passwordHash))
      return json({ error: 'Invalid login or password' }, 401);

    if (!user.isActive) return json({ error: 'Account suspended' }, 403);

    // Sign token — role embedded so future requests skip DB lookup
    const token = jwt.sign(
      { sub: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return json({
      token,
      user: {
        id:           user.id,
        name:         user.name ?? 'Player',
        email:        user.email,
        role:         user.role,
        balance:      user.wallet?.balance ?? 0,
        referralCode: user.referralCode,
        mustChangePassword: user.mustChangePassword,
      },
    });
  } catch (e: any) {
    console.error('login error:', e);
    return json({ error: e?.message ?? 'Server error' }, 500);
  }
}
