import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import { canProxyTicket, isReadOnly } from '@/lib/rbac'
import { canAssignTickets } from '@/lib/todo'
import { loadTicketContext } from '@/lib/tickets'

const schema = z.object({
  assigneeId: z.string().min(1),
})

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })
  if (isReadOnly(user.role)) {
    return NextResponse.json({ ok: false, error: '当前角色为只读，不可指派' }, { status: 403 })
  }
  if (!canAssignTickets(user.role)) {
    return NextResponse.json({ ok: false, error: '无指派权限' }, { status: 403 })
  }

  const { id } = await context.params
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: '请选择办理人' }, { status: 400 })
  }

  const ctx = await loadTicketContext(id)
  if (!ctx) return NextResponse.json({ ok: false, error: '工单不存在' }, { status: 404 })
  if (ctx.ticket.status === 'closed') {
    return NextResponse.json({ ok: false, error: '已结案不可指派' }, { status: 422 })
  }

  const ownerRole = ctx.currentNode?.ownerRole ?? ctx.ticket.currentOwnerRole
  const assignee = await prisma.user.findUnique({
    where: { id: parsed.data.assigneeId },
    select: { id: true, displayName: true, active: true, role: true },
  })
  if (!assignee?.active) {
    return NextResponse.json({ ok: false, error: '办理人无效' }, { status: 400 })
  }
  if (ownerRole && assignee.role !== ownerRole && !canProxyTicket(user.role)) {
    return NextResponse.json(
      { ok: false, error: `本阶段主责为「${ownerRole}」，办理人角色须匹配` },
      { status: 400 },
    )
  }

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id },
      data: {
        assigneeId: assignee.id,
        acceptedAt: null,
        acceptedById: null,
        status: 'pending_accept',
        currentOwnerRole: ownerRole ?? ctx.ticket.currentOwnerRole,
      },
    })
    await tx.ticketNodeLog.create({
      data: {
        ticketId: id,
        nodeCode: ctx.ticket.currentNodeCode,
        nodeName: ctx.currentNode?.name ?? ctx.ticket.currentNodeCode,
        action: 'assign',
        operatorId: user.id,
        remark: `指派给 ${assignee.displayName}`,
        payload: { assigneeId: assignee.id },
      },
    })
  })

  await recordAudit({
    actorId: user.id,
    action: 'ticket_assign',
    target: 'ticket',
    targetId: id,
    detail: { assigneeId: assignee.id },
  })

  return NextResponse.json({ ok: true })
}
