import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { verifyPassword } from '@/lib/password'
import { SESSION_COOKIE, signSession, type Role } from '@/lib/session'
import { recordAudit } from '@/lib/audit'

const schema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
})

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: '参数不完整' }, { status: 400 })
  }

  const user = await prisma.user.findUnique({ where: { username: parsed.data.username } })
  if (!user || !user.active || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json({ ok: false, error: '账号或密码错误' }, { status: 401 })
  }

  const token = await signSession({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role as Role,
  })

  await recordAudit({
    actorId: user.id,
    action: 'login',
    target: 'user',
    targetId: user.id,
  })

  const response = NextResponse.json({ ok: true })
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
    secure: process.env.NODE_ENV === 'production',
  })
  return response
}
