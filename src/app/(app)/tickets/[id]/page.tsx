import { notFound } from 'next/navigation'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { loadTicketContext } from '@/lib/tickets'
import { TicketDetailClient } from './TicketDetailClient'

export const dynamic = 'force-dynamic'

export default async function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [ctx, me] = await Promise.all([loadTicketContext(id), getCurrentUser()])
  if (!ctx) notFound()

  const ownerRole = ctx.currentNode?.ownerRole ?? ctx.ticket.currentOwnerRole ?? 'expert'
  const candidates = await prisma.user.findMany({
    where: { active: true, OR: [{ role: ownerRole }, { role: { in: ['duty', 'admin', 'handler', 'expert'] } }] },
    orderBy: [{ role: 'asc' }, { displayName: 'asc' }],
    select: { id: true, displayName: true, role: true, username: true },
  })

  const completedCodes = ctx.ticket.nodeLogs
    .filter((l) => l.action === 'complete')
    .map((l) => l.nodeCode)

  return (
    <TicketDetailClient
      ticket={{
        id: ctx.ticket.id,
        ticketNo: ctx.ticket.ticketNo,
        title: ctx.ticket.title,
        description: ctx.ticket.description,
        enterpriseName: ctx.ticket.enterpriseName,
        eventLevel: ctx.ticket.eventLevel,
        status: ctx.ticket.status,
        currentNodeCode: ctx.ticket.currentNodeCode,
        currentOwnerRole: ctx.ticket.currentOwnerRole,
        reportChannel: ctx.ticket.reportChannel,
        reportTime: ctx.ticket.reportTime.toISOString(),
        impactAssessment: ctx.ticket.impactAssessment,
        responsePlan: ctx.ticket.responsePlan,
        slaDeadline: ctx.ticket.slaDeadline?.toISOString() ?? null,
        acceptedAt: ctx.ticket.acceptedAt?.toISOString() ?? null,
        assigneeId: ctx.ticket.assigneeId,
        satisfaction: ctx.ticket.satisfaction,
        extra: ctx.extra,
        originEventType: ctx.ticket.originEventType,
        eventType: {
          name: ctx.ticket.eventType.name,
          code: ctx.ticket.eventType.code,
          coreCapability: ctx.ticket.eventType.coreCapability,
        },
        assignee: ctx.ticket.assignee,
        nodeLogs: ctx.ticket.nodeLogs.map((l) => ({
          nodeCode: l.nodeCode,
          nodeName: l.nodeName,
          action: l.action,
          remark: l.remark,
          createdAt: l.createdAt.toISOString(),
        })),
        relatedIntel: ctx.ticket.relatedIntel,
      }}
      nodes={ctx.nodes}
      fields={ctx.fields}
      completedCodes={completedCodes}
      currentUser={me ? { id: me.id, role: me.role, displayName: me.displayName } : null}
      assignCandidates={candidates}
    />
  )
}
