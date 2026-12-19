import { notFound } from 'next/navigation'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { filterEventTypesForCreate } from '@/lib/tx-subtype-defs'
import { IntelDetailClient } from './IntelDetailClient'

export const dynamic = 'force-dynamic'

export default async function IntelDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [intel, eventTypes] = await Promise.all([
    prisma.intel.findUnique({
      where: { id },
      include: { tickets: { select: { id: true, ticketNo: true, status: true } } },
    }),
    prisma.eventType.findMany({ orderBy: { seq: 'asc' }, select: { id: true, name: true, code: true } }),
  ])

  if (!intel) notFound()

  const user = await getCurrentUser()
  if (!user) notFound()

  return (
    <IntelDetailClient
      userId={user.id}
      intel={{
        ...intel,
        publishTime: intel.publishTime.toISOString(),
      }}
      eventTypes={filterEventTypesForCreate(eventTypes)}
    />
  )
}
