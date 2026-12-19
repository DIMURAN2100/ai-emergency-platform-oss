import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import { backTicket } from '@/lib/tickets'

const schema = z.object({
  targetCode: z.string(),
  remark: z.string().optional(),
})

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  const { id } = await params
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: '参数无效' }, { status: 400 })
  }

  const result = await backTicket(id, user.id, parsed.data.targetCode, parsed.data.remark)
  if (!result.ok) {
    return NextResponse.json(result, { status: 422 })
  }

  await recordAudit({
    actorId: user.id,
    action: 'ticket_back',
    target: 'ticket',
    targetId: id,
    detail: parsed.data,
  })

  return NextResponse.json(result)
}
