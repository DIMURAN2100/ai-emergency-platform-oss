'use client'

import { useEffect, useState } from 'react'
import { Kpi, Panel } from '@/components/ui'

interface MonthlyReport {
  title: string
  generatedAt: string
  summary: {
    intelIngested: number
    warningsPublished: number
    ticketsCreated: number
    ticketsClosed: number
    openTickets: number
    overdueTickets: number
    avgHandleHours: number
    slaComplianceRate: number
  }
  byType: Array<{ type: string; count: number }>
  byLevel: Array<{ level: number; label: string; count: number }>
}

export default function ReportsPage() {
  const [report, setReport] = useState<MonthlyReport | null>(null)

  useEffect(() => {
    fetch('/api/reports/monthly')
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setReport(d.report)
      })
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold">运营统计报表</h2>
          <p className="mt-1 text-[12px] text-ink-soft">
            工单 / SLA / 入库量等运营 KPI。产业宣贯用的日/周/月报请前往{' '}
            <a href="/briefings" className="text-[#7fa8ff] hover:underline">
              态势感知 · 宣贯简报
            </a>
            。
          </p>
        </div>
        <a href="/api/reports/monthly?format=csv" className="btn btn-primary btn-sm">
          导出 CSV 月报
        </a>
      </div>

      {!report ? (
        <div className="p-8 text-center text-ink-soft">加载报表…</div>
      ) : (
        <>
          <Panel title={report.title} extra={new Date(report.generatedAt).toLocaleString('zh-CN')} bodyClassName="p-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="本月情报入库" value={report.summary.intelIngested} />
              <Kpi label="本月预警发布" value={report.summary.warningsPublished} />
              <Kpi label="本月新建工单" value={report.summary.ticketsCreated} />
              <Kpi label="本月结案" value={report.summary.ticketsClosed} tone="good" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="进行中" value={report.summary.openTickets} tone="warn" />
              <Kpi label="超时" value={report.summary.overdueTickets} tone="danger" />
              <Kpi label="平均处置(h)" value={report.summary.avgHandleHours} />
              <Kpi label="SLA达标率" value={`${report.summary.slaComplianceRate}%`} />
            </div>
          </Panel>

          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="进行中 · 按类型" bodyClassName="p-4">
              <ul className="flex flex-col gap-2 text-[13px]">
                {report.byType.map((t) => (
                  <li key={t.type} className="flex justify-between">
                    <span>{t.type}</span>
                    <span className="font-mono text-cyan">{t.count}</span>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="进行中 · 按级别" bodyClassName="p-4">
              <ul className="flex flex-col gap-2 text-[13px]">
                {report.byLevel.map((l) => (
                  <li key={l.level} className="flex justify-between">
                    <span>{l.label}</span>
                    <span className="font-mono text-cyan">{l.count}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}
