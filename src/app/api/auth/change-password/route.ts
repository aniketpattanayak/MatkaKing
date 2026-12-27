import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma, verifyToken, json } from '@/lib/api-helper';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const p = verifyToken(req);
    if (!p) return json({ error: 'Unauthorized' }, 401);

    const { currentPassword, newPassword } = await req.json();
    if (!currentPassword || !newPassword) return json({ error: 'Current and new password required' }, 400);
    if (String(newPassword).length < 6) return json({ error: 'New password must be at least 6 characters' }, 400);
    if (currentPassword === newPassword) return json({ error: 'New password must be different' }, 400);

    const user = await prisma.user.findUnique({ where: { id: p.sub }, select: { passwordHash: true, phone: true } });
    if (!user || !await bcrypt.compare(currentPassword, user.passwordHash))
      return json({ error: 'Current password is incorrect' }, 401);
    if (user.phone && String(newPassword).includes(user.phone.slice(-10)))
      return json({ error: 'Do not use your phone number as password' }, 400);

    await prisma.user.update({
      where: { id: p.sub },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), mustChangePassword: false },
    });
    return json({ ok: true });
  } catch (e: any) {
    return json({ error: e?.message ?? 'Server error' }, 500);
  }
}
