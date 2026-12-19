import { prisma } from '@/lib/db'
import { filterEventTypesForCreate } from '@/lib/tx-subtype-defs'
import { NewTicketForm } from './NewTicketForm'

export const dynamic = 'force-dynamic'

export default async function NewTicketPage() {
  const eventTypes = await prisma.eventType.findMany({
    orderBy: { seq: 'asc' },
    include: {
      flowTemplate: {
        select: {
          name: true,
          professionalGoal: true,
          _count: { select: { nodes: true } },
        },
      },
      _count: { select: { formFields: true } },
    },
  })

  // 建单只选小类；T01–T12 总类仅态势/管理用
  const forCreate = filterEventTypesForCreate(eventTypes)

  return (
    <NewTicketForm
      eventTypes={forCreate.map((t) => ({
        id: t.id,
        code: t.code,
        name: t.name,
        flowName: t.flowTemplate.name,
        nodeCount: t.flowTemplate._count.nodes,
        fieldCount: t._count.formFields,
        professionalGoal: t.flowTemplate.professionalGoal,
      }))}
    />
  )
}
