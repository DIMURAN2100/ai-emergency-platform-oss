import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { asRecord } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import { parseSatisfactionScore } from '@/lib/forms'
import { canOperateNode, canProxyTicket, isReadOnly } from '@/lib/rbac'
import { loadTicketContext } from '@/lib/tickets'

const patchSchema = z.object({
  eventLevel: z.number().int().min(1).max(4).optional(),
  impactAssessment: z.string().optional(),
  responsePlan: z.string().optional(),
  extra: z.record(z.unknown()).optional(),
  satisfaction: z.number().int().min(1).max(5).optional(),
})

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await loadTicketContext(id)
  if (!ctx) return NextResponse.json({ ok: false, error: '工单不存在' }, { status: 404 })
  return NextResponse.json({ ok: true, ...ctx })
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })
  if (isReadOnly(user.role)) {
    return NextResponse.json({ ok: false, error: '当前角色为只读，不可修改工单' }, { status: 403 })
  }

  const { id } = await params
  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: '参数无效' }, { status: 400 })
  }

  const ctx = await loadTicketContext(id)
  if (!ctx) return NextResponse.json({ ok: false, error: '工单不存在' }, { status: 404 })
  if (ctx.ticket.status === 'closed') {
    return NextResponse.json({ ok: false, error: '已结案不可修改' }, { status: 422 })
  }

  const ownerRole = ctx.currentNode?.ownerRole ?? ctx.ticket.currentOwnerRole
  const isAssignee = ctx.ticket.assigneeId === user.id && Boolean(ctx.ticket.acceptedAt)
  const allowed =
    (isAssignee && canOperateNode(user.role, ownerRole)) || canProxyTicket(user.role)
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: '仅本阶段已受理办理人或值班/管理员可保存表单' },
      { status: 403 },
    )
  }

  const mergedExtra = parsed.data.extra
    ? { ...asRecord(ctx.ticket.extra), ...parsed.data.extra }
    : undefined

  const fromExtra =
    mergedExtra != null ? parseSatisfactionScore(mergedExtra.satisfaction) : null
  const satisfaction =
    parsed.data.satisfaction ?? (fromExtra != null ? fromExtra : undefined)

  const ticket = await prisma.ticket.update({
    where: { id },
    data: {
      eventLevel: parsed.data.eventLevel,
      impactAssessment: parsed.data.impactAssessment,
      responsePlan: parsed.data.responsePlan,
      satisfaction,
      ...(mergedExtra ? { extra: mergedExtra as never } : {}),
    },
  })

  await recordAudit({
    actorId: user.id,
    action: 'ticket_update',
    target: 'ticket',
    targetId: id,
    detail: parsed.data,
  })

  return NextResponse.json({ ok: true, ticket })
}
