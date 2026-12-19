'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState, useTransition } from 'react'
import { Panel } from '@/components/ui'
import { PERIOD_LABELS, type ReportPeriod } from '@/lib/briefing-format'

interface BriefingListItem {
  id: string
  period: string
  title: string
  status: string
  periodStart: string
  coverageNotes: string | null
  points: unknown
  updatedAt: string
}

const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  published: '已发布',
  archived: '已归档',
}

export default function BriefingsPage() {
  const [period, setPeriod] = useState<ReportPeriod | 'all'>('daily')
  const [items, setItems] = useState<BriefingListItem[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const load = useCallback(() => {
    const q = period === 'all' ? '' : `?period=${period}`
    fetch(`/api/briefings${q}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setItems(d.items)
      })
  }, [period])

  useEffect(() => {
    load()
  }, [load])

  const generate = (p: ReportPeriod) => {
    startTransition(async () => {
      setMessage(null)
      const res = await fetch('/api/briefings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', period: p }),
      })
      const data = await res.json()
      if (!data.ok) {
        setMessage(data.error ?? '生成失败')
        return
      }
      setMessage(`已生成草稿：${data.item.title}`)
      load()
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold">全球AI与机器人产业安全态势 · 日 / 周 / 月报</h2>
          <p className="mt-1 text-[12px] text-ink-soft">
            一分钟可读：趋势一句 + 三大关注 + 3 条短事件 + 研判/启示。禁止长文。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => generate('daily')}>
            生成今日日报草稿
          </button>
          <button type="button" className="btn btn-sm" disabled={pending} onClick={() => generate('weekly')}>
            生成本周周报
          </button>
          <button type="button" className="btn btn-sm" disabled={pending} onClick={() => generate('monthly')}>
            生成本月月报
          </button>
        </div>
      </div>

      {message ? <div className="rounded-md border border-line bg-panel-2 px-3 py-2 text-[13px]">{message}</div> : null}

      <div className="flex flex-wrap gap-2">
        {(['daily', 'weekly', 'monthly', 'all'] as const).map((p) => (
          <button
            key={p}
            type="button"
            className={['btn btn-sm', period === p ? 'btn-primary' : ''].join(' ')}
            onClick={() => setPeriod(p)}
          >
            {p === 'all' ? '全部' : PERIOD_LABELS[p]}
          </button>
        ))}
      </div>

      <Panel title="简报列表" bodyClassName="p-0">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-line text-ink-dim">
            <tr>
              <th className="px-3 py-2 font-medium">类型</th>
              <th className="px-3 py-2 font-medium">标题</th>
              <th className="px-3 py-2 font-medium">要点</th>
              <th className="px-3 py-2 font-medium">状态</th>
              <th className="px-3 py-2 font-medium">更新</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-ink-soft">
                  暂无简报。请先同步情报后点击「生成今日日报草稿」。
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const n = Array.isArray(item.points) ? item.points.length : 0
                return (
                  <tr key={item.id} className="border-b border-line/60 hover:bg-panel-2/60">
                    <td className="px-3 py-2">{PERIOD_LABELS[item.period as ReportPeriod] ?? item.period}</td>
                    <td className="px-3 py-2">
                      <Link href={`/briefings/${item.id}`} className="text-[#7fa8ff] hover:underline">
                        {item.title}
                      </Link>
                      {item.coverageNotes ? (
                        <div className="mt-0.5 text-[11px] text-amber-400/90">有覆盖缺口说明</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-mono">{n}</td>
                    <td className="px-3 py-2">{STATUS_LABEL[item.status] ?? item.status}</td>
                    <td className="px-3 py-2 text-ink-soft">
                      {new Date(item.updatedAt).toLocaleString('zh-CN')}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </Panel>

      <p className="text-[12px] text-ink-dim">
        运营侧工单 KPI 月报仍在「应急处置 → 统计报表」。格式说明见仓库{' '}
        <code className="text-cyan">docs/customer-fit-and-briefing-format.md</code>。
      </p>
    </div>
  )
}
