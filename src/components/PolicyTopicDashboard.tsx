'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Chart, barOption } from '@/components/Chart'
import { Kpi, Panel, RiskScore, formatDateTime } from '@/components/ui'
import type { PolicyTopicStats } from '@/lib/cross-axis'
import { SCOPE_LABELS } from '@/lib/constants'

const SCOPE_TABS = [
  { key: 'all', label: '全部' },
  { key: 'domestic', label: '国内政策' },
  { key: 'global', label: '境外政策' },
]

export function PolicyTopicDashboard({ initial }: { initial: PolicyTopicStats }) {
  const [scope, setScope] = useState('all')
  const [stats, setStats] = useState(initial)
  const [loading, setLoading] = useState(false)

  const regionBar = useMemo(
    () => barOption(stats.byRegion.map((r) => r.name), stats.byRegion.map((r) => r.count)),
    [stats.byRegion],
  )

  const switchScope = async (next: string) => {
    setScope(next)
    setLoading(true)
    try {
      const res = await fetch(`/api/stats/policy?scope=${next === 'all' ? 'all' : next}`)
      const data = await res.json()
      if (data.ok) setStats(data.data)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={`flex flex-col gap-4 ${loading ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {SCOPE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`btn btn-sm ${scope === tab.key ? 'btn-primary' : ''}`}
              onClick={() => switchScope(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Link href="/analysis/cross" className="btn btn-sm">
          治理五维分析 →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="政策类情报" value={stats.total} />
        <Kpi label="国内" value={stats.domestic} />
        <Kpi label="境外" value={stats.global} />
        <Kpi
          label="监管取向标签"
          value={stats.cultureFacets.find((f) => f.key === 'regulatory_stance')?.count ?? 0}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="地区分布" bodyClassName="p-2 lg:col-span-1">
          <Chart option={regionBar} height={260} />
        </Panel>
        <Panel title="文化/监管子标签" bodyClassName="p-4 lg:col-span-2">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {stats.cultureFacets.map((f) => (
              <div key={f.key} className="panel px-3 py-2 text-center">
                <div className="text-[11px] text-ink-soft">{f.label}</div>
                <div className="mt-1 text-[20px] font-semibold">{f.count}</div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="政策与合规时间线（P-S-16）" bodyClassName="p-0">
        <ul className="divide-y divide-line">
          {stats.timeline.map((item) => (
            <li key={item.id} className="list-row flex flex-col gap-1 px-4 py-3 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0 flex-1">
                <Link href={`/intel/${item.id}`} className="text-[14px] hover:text-[#7fa8ff]">
                  {item.title}
                </Link>
                <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-ink-soft">
                  <span>{item.sourcePlatform}</span>
                  <span>{SCOPE_LABELS[item.scope] ?? item.scope}</span>
                  {item.region ? <span>{item.region}</span> : null}
                  <span>{formatDateTime(item.publishTime)}</span>
                </div>
              </div>
              <RiskScore score={item.riskScore} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}
