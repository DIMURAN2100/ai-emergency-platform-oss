import Link from 'next/link'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { OPEN_STATUSES } from '@/lib/constants'
import { TODO_POOL_ROLES, canSeeRolePool } from '@/lib/todo'
import {
  Empty,
  LevelBadge,
  Panel,
  SlaCell,
  StatusBadge,
  TicketLink,
  formatDateTime,
} from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function TicketTodoPage() {
  const user = await getCurrentUser()

  const tickets = await prisma.ticket.findMany({
    where: { status: { in: OPEN_STATUSES } },
    orderBy: [{ eventLevel: 'asc' }, { slaDeadline: 'asc' }, { createdAt: 'desc' }],
    take: 200,
    include: {
      eventType: { select: { name: true, code: true } },
      assignee: { select: { id: true, displayName: true } },
      createdBy: { select: { displayName: true } },
    },
  })

  const role = user?.role ?? ''
  const seeAllPool = TODO_POOL_ROLES.includes(role as (typeof TODO_POOL_ROLES)[number])

  /** 待受理：未受理，且（指派给我 / 未指派且我是主责角色或值班池） */
  const pending = tickets.filter((t) => {
    if (t.acceptedAt) return false
    if (t.assigneeId) return t.assigneeId === user?.id || seeAllPool
    if (!user) return false
    return canSeeRolePool(role, t.currentOwnerRole ?? '')
  })

  /** 我正在办 */
  const mine = tickets.filter((t) => t.acceptedAt && t.assigneeId === user?.id)

  /** 我发起的（便于值班回看） */
  const createdByMe = tickets.filter((t) => t.createdById === user?.id)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold">我的待办</h2>
          <p className="text-[12px] text-ink-soft">
            待我处理 {pending.length} · 办理中 {mine.length} · 我发起 {createdByMe.length}
            {user ? ` · 当前角色 ${user.role}` : ' · 未登录'}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/tickets" className="btn btn-sm">
            全部工单
          </Link>
          <Link href="/tickets/new" className="btn btn-primary btn-sm">
            + 新建工单
          </Link>
        </div>
      </div>

      <Panel title="待受理 / 待我认领" bodyClassName="p-0">
        {pending.length === 0 ? (
          <div className="p-4">
            <Empty text="暂无待办。仅在阶段切换时进入待办池；请用对应角色登录，或由值班在推进时指定下一阶段办理人。" />
          </div>
        ) : (
          <TodoTable tickets={pending} showOwner />
        )}
      </Panel>

      <Panel title="我正在办理" bodyClassName="p-0">
        {mine.length === 0 ? (
          <div className="p-4">
            <Empty text="暂无进行中的办理" />
          </div>
        ) : (
          <TodoTable tickets={mine} showOwner />
        )}
      </Panel>

      <Panel title="我发起的工单" bodyClassName="p-0">
        {createdByMe.length === 0 ? (
          <div className="p-4">
            <Empty text="你还没有发起过工单" />
          </div>
        ) : (
          <TodoTable tickets={createdByMe} showOwner />
        )}
      </Panel>
    </div>
  )
}

function TodoTable({
  tickets,
  showOwner,
}: {
  showOwner?: boolean
  tickets: Array<{
    id: string
    ticketNo: string
    title: string
    enterpriseName: string
    eventLevel: number
    status: string
    currentNodeCode: string
    currentOwnerRole: string | null
    slaDeadline: Date | null
    acceptedAt: Date | null
    createdAt: Date
    eventType: { name: string; code: string }
    assignee: { displayName: string } | null
  }>
}) {
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>工单号</th>
          <th>类型</th>
          <th>级别</th>
          <th>标题</th>
          <th>节点</th>
          {showOwner ? <th>主责/办理人</th> : null}
          <th>状态</th>
          <th>SLA</th>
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
            <td>
              <Link href={`/tickets/${t.id}`} className="text-[12px] hover:text-cyan">
                {t.title}
              </Link>
              <div className="text-[10px] text-ink-soft">{t.enterpriseName}</div>
            </td>
            <td className="font-mono text-[11px]">{t.currentNodeCode}</td>
            {showOwner ? (
              <td className="text-[11px]">
                <div>角色 {t.currentOwnerRole ?? '—'}</div>
                <div className="text-ink-soft">
                  {t.acceptedAt
                    ? t.assignee?.displayName ?? '已受理'
                    : t.assignee
                      ? `已指派 ${t.assignee.displayName}`
                      : '待办池'}
                </div>
              </td>
            ) : null}
            <td>
              <StatusBadge status={t.status} />
            </td>
            <td>
              <SlaCell deadline={t.slaDeadline} closed={t.status === 'closed'} />
              <div className="text-[10px] text-ink-soft">{formatDateTime(t.createdAt)}</div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
