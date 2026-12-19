import Link from 'next/link'
import { prisma } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { OPEN_STATUSES, RISK_SCORE_THRESHOLD } from '@/lib/constants'
import {
  Empty,
  Kpi,
  LevelBadge,
  Panel,
  RiskScore,
  SlaCell,
  StatusBadge,
  TicketLink,
  WarningBadge,
  formatDateTime,
} from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function WorkbenchPage() {
  const user = await requireUser()
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)

  const [
    monthTickets,
    openTickets,
    overdueTickets,
    highRiskIntel,
    myTickets,
    overdueList,
    latestWarnings,
    latestIntel,
  ] = await Promise.all([
    prisma.ticket.count({ where: { createdAt: { gte: monthStart } } }),
    prisma.ticket.count({ where: { status: { in: OPEN_STATUSES } } }),
    prisma.ticket.count({
      where: { status: { in: OPEN_STATUSES }, slaDeadline: { lt: now } },
    }),
    prisma.intel.count({ where: { riskScore: { gte: 70 } } }),
    prisma.ticket.findMany({
      where: {
        status: { in: OPEN_STATUSES },
        ...(['duty', 'expert', 'handler'].includes(user.role) ? { assigneeId: user.id } : {}),
      },
      orderBy: [{ eventLevel: 'asc' }, { slaDeadline: 'asc' }],
      take: 8,
      include: { eventType: { select: { name: true } } },
    }),
    prisma.ticket.findMany({
      where: { status: { in: OPEN_STATUSES }, slaDeadline: { lt: now } },
      orderBy: { slaDeadline: 'asc' },
      take: 6,
      include: { eventType: { select: { name: true } } },
    }),
    prisma.warning.findMany({ orderBy: { publishedAt: 'desc' }, take: 5 }),
    prisma.intel.findMany({
      where: { riskScore: { gte: RISK_SCORE_THRESHOLD }, status: { not: 'ignored' } },
      orderBy: [{ riskScore: 'desc' }, { publishTime: 'desc' }],
      take: 7,
    }),
  ])

  const isPersonalView = ['duty', 'expert', 'handler'].includes(user.role)

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="本月接报事件" value={monthTickets} hint="含全部 12 类事件" />
        <Kpi label="进行中工单" value={openTickets} tone="warn" hint="未结案" />
        <Kpi
          label="SLA 超时"
          value={overdueTickets}
          tone={overdueTickets > 0 ? 'danger' : 'good'}
          hint="需立即介入"
        />
        <Kpi label="高风险情报" value={highRiskIntel} tone="good" hint="风险分 ≥ 70" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title={isPersonalView ? '我的待办工单' : '进行中工单（全部）'}
          extra={<Link href="/tickets">查看全部 →</Link>}
          bodyClassName="p-0"
        >
          {myTickets.length === 0 ? (
            <div className="p-4">
              <Empty text="当前没有待办工单" />
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>工单号</th>
                  <th>事件类型</th>
                  <th>级别</th>
                  <th>标题</th>
                  <th>当前节点</th>
                  <th>状态</th>
                  <th>SLA</th>
                </tr>
              </thead>
              <tbody>
                {myTickets.map((ticket) => (
                  <tr key={ticket.id} className="list-row">
                    <td>
                      <TicketLink id={ticket.id} ticketNo={ticket.ticketNo} />
                    </td>
                    <td className="whitespace-nowrap text-[12px]">{ticket.eventType.name}</td>
                    <td>
                      <LevelBadge level={ticket.eventLevel} />
                    </td>
                    <td className="max-w-[260px] truncate">{ticket.title}</td>
                    <td className="font-mono text-[12px] text-ink-soft">{ticket.currentNodeCode}</td>
                    <td>
                      <StatusBadge status={ticket.status} />
                    </td>
                    <td className="whitespace-nowrap text-[12px]">
                      <SlaCell deadline={ticket.slaDeadline} closed={false} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="SLA 超时预警" extra={`${overdueTickets} 条`} bodyClassName="p-3">
          {overdueList.length === 0 ? (
            <Empty text="暂无超时工单" />
          ) : (
            <ul className="flex flex-col gap-2">
              {overdueList.map((ticket) => (
                <li
                  key={ticket.id}
                  className="list-row rounded-lg border border-danger/25 bg-danger/6 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <TicketLink id={ticket.id} ticketNo={ticket.ticketNo} />
                    <LevelBadge level={ticket.eventLevel} />
                  </div>
                  <div className="mt-1 truncate text-[12px]">{ticket.title}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-ink-soft">
                    <span>{ticket.eventType.name}</span>
                    <SlaCell deadline={ticket.slaDeadline} closed={false} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title="高风险情报线索"
          extra={<Link href="/intel">进入情报库 →</Link>}
          bodyClassName="p-3"
        >
          {latestIntel.length === 0 ? (
            <Empty text="暂无情报，请先运行采集任务" />
          ) : (
            <ul className="flex flex-col gap-2">
              {latestIntel.map((intel) => (
                <li key={intel.id} className="list-row rounded-lg border border-line px-3 py-2">
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      href={`/intel/${intel.id}`}
                      className="min-w-0 flex-1 truncate text-[13px] hover:text-[#7fa8ff]"
                    >
                      {intel.translatedZh || intel.title}
                    </Link>
                    <RiskScore score={intel.riskScore} />
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-soft">
                    <span>{intel.sourcePlatform}</span>
                    <span>·</span>
                    <span>{formatDateTime(intel.publishTime)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="最新预警公告"
          extra={<Link href="/warnings">预警中心 →</Link>}
          bodyClassName="p-3"
        >
          {latestWarnings.length === 0 ? (
            <Empty text="暂无预警发布" />
          ) : (
            <ul className="flex flex-col gap-2">
              {latestWarnings.map((warning) => (
                <li key={warning.id} className="list-row rounded-lg border border-line px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13px]">{warning.title}</span>
                    <WarningBadge color={warning.color} />
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11px] text-ink-soft">
                    {warning.content}
                  </div>
                  <div className="mt-1 text-[11px] text-ink-soft/70">
                    {formatDateTime(warning.publishedAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  )
}
