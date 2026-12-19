import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import { advanceTicket } from '@/lib/tickets'

const schema = z.object({
  extra: z.record(z.unknown()).optional(),
  nextAssigneeId: z.string().optional().nullable(),
})

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  const { id } = await params
  const body = schema.safeParse(await request.json().catch(() => ({})))
  const extra = body.success ? body.data.extra : undefined
  const nextAssigneeId = body.success ? body.data.nextAssigneeId : undefined

  const result = await advanceTicket(id, user.id, extra, { nextAssigneeId })
  if (!result.ok) {
    return NextResponse.json(result, { status: 422 })
  }

  await recordAudit({
    actorId: user.id,
    action: 'ticket_advance',
    target: 'ticket',
    targetId: id,
  })

  return NextResponse.json(result)
}
