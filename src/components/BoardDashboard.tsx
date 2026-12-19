'use client'

import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Chart, barOption, lineOption, pieOption } from '@/components/Chart'
import { Kpi, Panel, formatDateTime } from '@/components/ui'
import { LEVEL_LABELS, TICKET_STATUS_LABELS } from '@/lib/constants'
import type { BoardStats } from '@/lib/stats'

export function BoardDashboard({ stats }: { stats: BoardStats }) {
  const levelBar = barOption(
    stats.byLevel.map((l) => LEVEL_LABELS[l.level] ?? `${l.level}级`),
    stats.byLevel.map((l) => l.count),
  )
  const typePie = pieOption(
    stats.byType.map((t) => t.type.replace('应急', '')),
    stats.byType.map((t) => t.count),
  )
  const trendLine = lineOption(
    stats.monthlyTrend.map((m) => m.month),
    [
      { name: '新建', data: stats.monthlyTrend.map((m) => m.created) },
      { name: '结案', data: stats.monthlyTrend.map((m) => m.closed) },
    ],
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="进行中工单" value={stats.openTickets} tone="warn" />
        <Kpi label="SLA 超时" value={stats.overdueTickets} tone="danger" />
        <Kpi label="平均处置时长" value={`${stats.avgHandleHours}h`} />
        <Kpi label="SLA 达标率" value={`${stats.slaComplianceRate}%`} tone="good" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="按响应级别" bodyClassName="p-2">
          <Chart option={levelBar} height={260} />
        </Panel>
        <Panel title="按事件类型" bodyClassName="p-2">
          <Chart option={typePie} height={260} />
        </Panel>
        <Panel title="近6月趋势" bodyClassName="p-2">
          <Chart option={trendLine} height={260} />
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="工单状态分布" bodyClassName="p-4">
          <div className="grid grid-cols-2 gap-2">
            {stats.byStatus.map((s) => (
              <div key={s.status} className="rounded-lg border border-line px-3 py-2">
                <div className="text-[12px] text-ink-soft">{TICKET_STATUS_LABELS[s.status] ?? s.status}</div>
                <div className="kpi-value text-[22px]">{s.count}</div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="最新流转动态" bodyClassName="p-0">
          <div className="intel-scroll-viewport h-[280px]">
            {stats.recentLogs.length === 0 ? (
              <div className="px-3 py-8 text-center text-[12px] text-ink-soft">暂无流转记录</div>
            ) : (
              <ul
                className={
                  stats.recentLogs.length >= 4
                    ? 'intel-scroll-track flex flex-col gap-2 p-3'
                    : 'flex flex-col gap-2 p-3'
                }
                style={
                  stats.recentLogs.length >= 4
                    ? ({ ['--scroll-duration' as string]: '26s' } as CSSProperties)
                    : undefined
                }
              >
                {(stats.recentLogs.length >= 4
                  ? [...stats.recentLogs, ...stats.recentLogs]
                  : stats.recentLogs
                ).map((log, index) => (
                  <li
                    key={`${log.id}-${index}`}
                    className="list-row rounded-lg border border-line px-3 py-2 text-[12px]"
                  >
                    <div className="font-mono text-[#7fa8ff]">{log.ticketNo}</div>
                    <div className="mt-1">
                      {log.nodeName} · {log.action}
                    </div>
                    <div className="mt-0.5 text-[11px] text-ink-soft">{formatDateTime(log.createdAt)}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      </div>

      <div className="flex gap-2">
        <Link href="/tickets?open=1" className="btn btn-sm">
          查看进行中工单
        </Link>
        <Link href="/reports" className="btn btn-sm">
          导出月报
        </Link>
      </div>
    </div>
  )
}
