import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import { acceptTicket } from '@/lib/tickets'

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true } })
  if (!dbUser) {
    return NextResponse.json({ ok: false, error: '登录已失效，请重新登录' }, { status: 401 })
  }

  const { id } = await context.params
  const result = await acceptTicket(id, dbUser.id)
  if (!result.ok) {
    return NextResponse.json(result, { status: 422 })
  }

  await recordAudit({
    actorId: dbUser.id,
    action: 'ticket_accept',
    target: 'ticket',
    targetId: id,
  })

  return NextResponse.json(result)
}
