import Link from 'next/link'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { OPEN_STATUSES } from '@/lib/constants'
import { ticketListScope } from '@/lib/rbac'
import {
  Empty,
  LevelBadge,
  Panel,
  SlaCell,
  StatusBadge,
  TicketLink,
} from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string; type?: string }>
}) {
  const user = await requireUser()
  const { open, type } = await searchParams
  const scope = ticketListScope(user.role)

  const baseWhere = {
    ...(open === '1' ? { status: { in: OPEN_STATUSES } } : {}),
    ...(type ? { eventTypeId: type } : {}),
  }

  const where =
    scope === 'enterprise'
      ? {
          AND: [
            baseWhere,
            {
              OR: [
                { createdById: user.id },
                { assigneeId: user.id },
                {
                  AND: [
                    { currentOwnerRole: 'enterprise' },
                    { status: { in: OPEN_STATUSES } },
                  ],
                },
              ],
            },
          ],
        }
      : baseWhere

  const tickets = await prisma.ticket.findMany({
    where,
    orderBy: [{ eventLevel: 'asc' }, { slaDeadline: 'asc' }],
    take: 100,
    include: {
      eventType: { select: { name: true, code: true } },
      assignee: { select: { displayName: true } },
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Link href="/tickets" className={`btn btn-sm ${!open ? 'btn-primary' : ''}`}>
            全部
          </Link>
          <Link href="/tickets?open=1" className={`btn btn-sm ${open === '1' ? 'btn-primary' : ''}`}>
            进行中
          </Link>
        </div>
        <Link href="/tickets/new" className="btn btn-primary btn-sm">
          + 事件接报
        </Link>
      </div>

      <Panel
        title={`工单列表 · ${tickets.length} 条${scope === 'enterprise' ? '（企业可见范围）' : ''}`}
        bodyClassName="p-0"
      >
        {tickets.length === 0 ? (
          <div className="p-4">
            <Empty />
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>工单号</th>
                <th>类型</th>
                <th>级别</th>
                <th>标题</th>
                <th>企业</th>
                <th>节点</th>
                <th>状态</th>
                <th>SLA</th>
                <th>责任人</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id} className="list-row">
                  <td>
                    <TicketLink id={t.id} ticketNo={t.ticketNo} />
                  </td>
                  <td className="whitespace-nowrap text-[12px]">{t.eventType.name.replace('应急', '')}</td>
                  <td>
                    <LevelBadge level={t.eventLevel} />
                  </td>
                  <td className="max-w-[220px] truncate">{t.title}</td>
                  <td className="max-w-[160px] truncate text-[12px]">{t.enterpriseName}</td>
                  <td className="font-mono text-[11px] text-ink-soft">{t.currentNodeCode}</td>
                  <td>
                    <StatusBadge status={t.status} />
                  </td>
                  <td className="whitespace-nowrap text-[12px]">
                    <SlaCell deadline={t.slaDeadline} closed={t.status === 'closed'} />
                  </td>
                  <td className="text-[12px]">{t.assignee?.displayName ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  )
}
