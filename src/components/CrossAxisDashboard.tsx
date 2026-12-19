'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Chart, barOption } from '@/components/Chart'
import { Kpi, Panel } from '@/components/ui'
import type { CrossAxisStats } from '@/lib/cross-axis'
import { DIMENSIONS, EVENT_NATURES, EVENT_NATURE_LABELS } from '@/lib/constants'

const SCOPE_TABS = [
  { key: 'all', label: '综合' },
  { key: 'global', label: '全球' },
  { key: 'domestic', label: '全国' },
  { key: 'local', label: '全市' },
]

function cellCount(stats: CrossAxisStats, dimensionKey: string, natureKey: string): number {
  return (
    stats.matrix.find((c) => c.dimensionKey === dimensionKey && c.natureKey === natureKey)?.count ??
    0
  )
}

function heatColor(count: number, max: number): string {
  if (count === 0) return 'rgba(255,255,255,0.03)'
  const ratio = count / Math.max(max, 1)
  const alpha = 0.15 + ratio * 0.55
  return `rgba(0, 212, 255, ${alpha})`
}

export function CrossAxisDashboard({ initial }: { initial: CrossAxisStats }) {
  const [scope, setScope] = useState('all')
  const [stats, setStats] = useState(initial)
  const [selected, setSelected] = useState<{ dimensionKey: string; natureKey: string } | null>(
    null,
  )
  const [loading, setLoading] = useState(false)

  const maxCell = useMemo(() => Math.max(...stats.matrix.map((c) => c.count), 1), [stats.matrix])

  const dimensionBar = useMemo(
    () =>
      barOption(
        stats.dimensionTotals.filter((d) => d.count > 0).map((d) => d.label),
        stats.dimensionTotals.filter((d) => d.count > 0).map((d) => d.count),
      ),
    [stats.dimensionTotals],
  )

  const switchScope = async (next: string) => {
    setScope(next)
    setLoading(true)
    try {
      const res = await fetch(`/api/stats/cross-axis?scope=${next}`)
      const data = await res.json()
      if (data.ok) setStats(data.data)
    } finally {
      setLoading(false)
    }
  }

  const drillHref = selected
    ? `/intel?dimension=${selected.dimensionKey}&eventNature=${selected.natureKey}`
    : '/intel'

  const taggedPct = stats.total > 0 ? Math.round((stats.tagged / stats.total) * 100) : 0
  const dimsHit = stats.dimensionTotals.filter((d) => d.count > 0).length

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
        <Link href="/intel" className="btn btn-sm">
          情报库 →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="有效情报" value={stats.total} hint="近窗阈值过滤后" />
        <Kpi label="五维覆盖" value={`${dimsHit}/5`} hint={`已打标 ${taggedPct}%`} />
        <Kpi label="未归入五维" value={stats.untagged} hint="dimension 非法或空" />
        <Kpi
          label="最高交叉格"
          value={stats.topCells[0]?.count ?? 0}
          hint={
            stats.topCells[0]
              ? `${stats.topCells[0].dimensionLabel} × ${stats.topCells[0].natureLabel}`
              : '暂无'
          }
        />
      </div>

      <Panel title="治理五维分栏态势" bodyClassName="p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {stats.dimensionTotals.map((dim) => {
            const highPct =
              dim.count > 0 ? Math.round((dim.highRiskCount / dim.count) * 100) : 0
            return (
              <div
                key={dim.key}
                className="flex flex-col gap-2 rounded-xl border border-line bg-panel/40 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[14px] font-semibold">{dim.label}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-ink-dim">{dim.key}</div>
                  </div>
                  <Link
                    href={`/intel?dimension=${dim.key}`}
                    className="text-[18px] font-semibold text-brand hover:underline"
                  >
                    {dim.count}
                  </Link>
                </div>
                <div className="text-[11px] text-ink-soft">
                  高风险 ≥70：{dim.highRiskCount}
                  {dim.count > 0 ? `（${highPct}%）` : ''}
                </div>
                <ul className="flex flex-1 flex-col gap-1.5 border-t border-line/60 pt-2">
                  {dim.topItems.length === 0 ? (
                    <li className="py-3 text-center text-[11px] text-ink-dim">暂无代表情报</li>
                  ) : (
                    dim.topItems.slice(0, 3).map((item) => (
                      <li key={item.id}>
                        <Link
                          href={`/intel/${item.id}`}
                          className="line-clamp-2 text-[12px] leading-snug hover:text-[#7fa8ff]"
                        >
                          {item.title}
                        </Link>
                        <div className="mt-0.5 flex gap-2 text-[10px] text-ink-dim">
                          <span>风险 {item.riskScore}</span>
                          {item.eventNature ? (
                            <span>{EVENT_NATURE_LABELS[item.eventNature] ?? item.eventNature}</span>
                          ) : null}
                        </div>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )
          })}
        </div>
      </Panel>

      <Panel title="治理五维 × 事件性质" bodyClassName="p-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[12px]">
          <thead>
            <tr>
              <th className="border border-line p-2 text-left text-ink-soft">治理维度 ↓ / 性质 →</th>
              {EVENT_NATURES.map((n) => (
                <th key={n.key} className="border border-line p-2 text-center font-medium">
                  {n.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DIMENSIONS.map((dimension) => (
              <tr key={dimension.key}>
                <td className="border border-line p-2 font-medium">{dimension.label}</td>
                {EVENT_NATURES.map((nature) => {
                  const count = cellCount(stats, dimension.key, nature.key)
                  const active =
                    selected?.dimensionKey === dimension.key &&
                    selected?.natureKey === nature.key
                  return (
                    <td key={nature.key} className="border border-line p-1">
                      <button
                        type="button"
                        className={[
                          'flex h-11 w-full flex-col items-center justify-center rounded transition-colors',
                          active ? 'ring-2 ring-brand' : 'hover:brightness-110',
                        ].join(' ')}
                        style={{ background: heatColor(count, maxCell) }}
                        onClick={() =>
                          setSelected({
                            dimensionKey: dimension.key,
                            natureKey: nature.key,
                          })
                        }
                      >
                        <span className="text-[15px] font-semibold">{count}</span>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {selected ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[13px]">
            <span>
              已选：
              {DIMENSIONS.find((d) => d.key === selected.dimensionKey)?.label} ×{' '}
              {EVENT_NATURES.find((n) => n.key === selected.natureKey)?.label}
            </span>
            <Link href={drillHref} className="btn btn-sm btn-primary">
              下钻情报列表 →
            </Link>
          </div>
        ) : (
          <p className="mt-2 text-[12px] text-ink-soft">
            点击单元格可按治理五维 + 事件性质下钻情报库。
          </p>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="五维分布（有数据）" bodyClassName="p-2">
          {stats.dimensionTotals.some((d) => d.count > 0) ? (
            <Chart option={dimensionBar} height={280} />
          ) : (
            <div className="flex h-[240px] items-center justify-center text-[12px] text-ink-dim">
              暂无五维标签，请检查情报 dimension 打标
            </div>
          )}
        </Panel>
        <Panel title="热点交叉（TOP）" bodyClassName="p-4">
          <ul className="flex flex-col gap-2">
            {stats.topCells.map((cell) => (
              <li
                key={`${cell.dimensionKey}:${cell.natureKey}`}
                className="list-row flex justify-between rounded-lg px-3 py-2"
              >
                <span>
                  {cell.dimensionLabel} × {cell.natureLabel}
                </span>
                <Link
                  href={`/intel?dimension=${cell.dimensionKey}&eventNature=${cell.natureKey}`}
                  className="font-mono text-brand hover:underline"
                >
                  {cell.count}
                </Link>
              </li>
            ))}
            {stats.topCells.length === 0 ? (
              <li className="py-8 text-center text-[12px] text-ink-dim">暂无交叉命中</li>
            ) : null}
          </ul>
        </Panel>
      </div>
    </div>
  )
}
