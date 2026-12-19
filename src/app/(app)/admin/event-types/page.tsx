import { prisma } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { EventTypesAdminClient } from './EventTypesAdminClient'

export const dynamic = 'force-dynamic'

export default async function EventTypesAdminPage() {
  await requireRole('admin')
  const types = await prisma.eventType.findMany({
    orderBy: { seq: 'asc' },
    include: {
      flowTemplate: { include: { _count: { select: { nodes: true } } } },
      _count: { select: { tickets: true, formFields: true } },
    },
  })

  return (
    <EventTypesAdminClient
      rows={types.map((t) => ({
        id: t.id,
        code: t.code,
        name: t.name,
        coreCapability: t.coreCapability,
        onsiteRequired: t.onsiteRequired,
        flowCode: t.flowTemplate.code,
        nodeCount: t.flowTemplate._count.nodes,
        fieldCount: t._count.formFields,
        ticketCount: t._count.tickets,
      }))}
    />
  )
}
