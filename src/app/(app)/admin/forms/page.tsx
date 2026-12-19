import { prisma } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { FormsAdminClient } from './FormsAdminClient'

export const dynamic = 'force-dynamic'

export default async function AdminFormsPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>
}) {
  await requireRole('admin')
  const { code } = await searchParams
  const eventTypes = await prisma.eventType.findMany({
    orderBy: { seq: 'asc' },
    select: { id: true, code: true, name: true },
  })
  const typeId = eventTypes.find((t) => t.code === code || t.id === code)?.id ?? eventTypes[0]?.id

  if (!typeId) {
    return (
      <div className="rounded-lg border border-line p-6 text-[13px] text-ink-soft">
        尚无事件类型。请先在「事件类型」中新建大类，或执行 npm run db:seed。
      </div>
    )
  }

  const type = await prisma.eventType.findUnique({
    where: { id: typeId },
    include: {
      flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } },
      formFields: { orderBy: { seq: 'asc' } },
    },
  })

  if (!type) {
    return <div className="p-4 text-ink-soft">事件类型不存在</div>
  }

  return (
    <FormsAdminClient
      key={type.id}
      eventTypes={eventTypes}
      initialTypeId={type.id}
      nodes={type.flowTemplate.nodes.map((n) => ({ code: n.code, name: n.name }))}
      fields={type.formFields.map((f) => ({
        id: f.id,
        key: f.key,
        label: f.label,
        type: f.type,
        options: f.options,
        group: f.group,
        seq: f.seq,
        visibleNodes: f.visibleNodes,
        requiredNodes: f.requiredNodes,
        hint: f.hint,
      }))}
    />
  )
}
