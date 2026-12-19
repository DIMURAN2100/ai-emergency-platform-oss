'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { Panel } from '@/components/ui'
import { ENV_DIMENSION_LABELS, SCOPE_LABELS } from '@/lib/constants'
import { PERIOD_LABELS, type BriefingPoint, type ReportPeriod } from '@/lib/briefing-format'

interface LeadershipSnapshot {
  wikiPath?: string
  subtitle?: string
  topFocus?: string[]
  trendJudgment?: string
  industry?: Record<string, string>
  security?: Record<string, string>
  policy?: Record<string, string>
  analysis?: { trends?: string[]; forecast?: string }
  dailyCommentary?: { topic?: string; body?: string }
  localImplications?: string[]
}

function hasTextMap(m?: Record<string, string>): boolean {
  if (!m) return false
  return Object.values(m).some((v) => typeof v === 'string' && v.trim().length > 0)
}

interface BriefingItem {
  id: string
  period: string
  title: string
  status: string
  lead: string | null
  coverageNotes: string | null
  points: BriefingPoint[]
  statsSnapshot: LeadershipSnapshot | null
  periodStart: string
  periodEnd: string
}

function riskLabel(score: number | null | undefined): string {
  if (score == null) return ''
  if (score >= 75) return '高'
  if (score >= 45) return '中'
  return '低'
}

export default function BriefingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [item, setItem] = useState<BriefingItem | null>(null)
  const [coverageNotes, setCoverageNotes] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    fetch(`/api/briefings/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setItem(d.item)
          setCoverageNotes(d.item.coverageNotes ?? '')
        }
      })
  }, [id])

  const publish = () => {
    startTransition(async () => {
      setMessage(null)
      const res = await fetch(`/api/briefings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'published', coverageNotes: coverageNotes || null }),
      })
      const data = await res.json()
      if (!data.ok) {
        setMessage(data.error ?? '发布失败')
        return
      }
      setItem(data.item)
      setMessage('已发布')
      router.refresh()
    })
  }

  const archive = () => {
    startTransition(async () => {
      const res = await fetch(`/api/briefings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'archived' }),
      })
      const data = await res.json()
      if (data.ok) setItem(data.item)
      else setMessage(data.error ?? '归档失败')
    })
  }

  if (!item) {
    return <div className="p-8 text-center text-ink-soft">加载简报…</div>
  }

  const points = Array.isArray(item.points) ? item.points : []
  const stats = item.statsSnapshot
  const trend = (stats?.trendJudgment || item.lead || '').trim()

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/briefings" className="text-[12px] text-[#7fa8ff] hover:underline">
            ← 返回列表
          </Link>
          <h2 className="mt-1 text-[18px] font-semibold tracking-tight">{item.title}</h2>
          {stats?.subtitle ? (
            <p className="mt-1 max-w-2xl text-[12px] text-ink-soft">{stats.subtitle}</p>
          ) : null}
          <p className="mt-1 text-[12px] text-ink-soft">
            {PERIOD_LABELS[item.period as ReportPeriod] ?? item.period} · {item.status} ·{' '}
            {new Date(item.periodStart).toLocaleDateString('zh-CN')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {item.status !== 'published' ? (
            <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={publish}>
              校验并发布
            </button>
          ) : null}
          {item.status === 'published' ? (
            <button type="button" className="btn btn-sm" disabled={pending} onClick={archive}>
              归档
            </button>
          ) : null}
        </div>
      </div>

      {message ? (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-100">
          {message}
        </div>
      ) : null}

      {trend ? (
        <section className="rounded-xl border border-cyan/30 bg-cyan/5 px-5 py-4">
          <div className="text-[11px] tracking-wide text-cyan">今日趋势</div>
          <p className="mt-2 text-[17px] font-medium leading-snug text-ink">{trend}</p>
        </section>
      ) : null}

      {stats?.topFocus?.length ? (
        <Panel title="三大关注" bodyClassName="px-5 py-4">
          <ol className="space-y-2.5">
            {stats.topFocus.map((t, i) => (
              <li key={`${i}-${t}`} className="flex gap-3 text-[14px] leading-snug">
                <span className="font-mono text-cyan">{i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </Panel>
      ) : null}

      <Panel title="重点事件" bodyClassName="p-0">
        <ol className="divide-y divide-line">
          {points.map((p) => (
            <li key={p.rank} className="px-5 py-4">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-mono text-[13px] text-cyan">{p.rank}</span>
                <h3 className="text-[15px] font-semibold leading-snug">{p.title}</h3>
                {p.riskScore != null ? (
                  <span className="tag">{riskLabel(p.riskScore)}风险</span>
                ) : null}
                <span className="tag">{SCOPE_LABELS[p.scope] ?? p.scope}</span>
                <span className="tag">{ENV_DIMENSION_LABELS[p.envDimension] ?? p.envDimension}</span>
              </div>
              <ul className="mt-3 space-y-1.5 text-[13px] leading-snug text-ink">
                <li>
                  <span className="text-ink-dim">事件　</span>
                  {p.whatHappened}
                </li>
                <li>
                  <span className="text-ink-dim">影响　</span>
                  {p.whyRelevant}
                  {p.impactWho ? `（${p.impactWho}）` : ''}
                </li>
                <li>
                  <span className="text-ink-dim">建议　</span>
                  {p.advice}
                </li>
              </ul>
              {p.sourceUrl ? (
                <a
                  href={p.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-[12px] text-[#7fa8ff] hover:underline"
                >
                  原文
                </a>
              ) : null}
            </li>
          ))}
        </ol>
      </Panel>

      {(hasTextMap(stats?.industry) || hasTextMap(stats?.security) || hasTextMap(stats?.policy)) ? (
        <Panel title="产业 · 安全 · 政策速览" bodyClassName="px-5 py-4">
          <div className="space-y-3 text-[13px] leading-snug">
            {hasTextMap(stats?.industry) ? (
              <div>
                <div className="mb-1 text-[11px] text-ink-dim">产业</div>
                <ul className="space-y-0.5">
                  {Object.entries(stats!.industry!)
                    .filter(([, v]) => v?.trim())
                    .map(([k, v]) => (
                      <li key={k}>
                        <span className="text-ink-soft">{k}：</span>
                        {v}
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
            {hasTextMap(stats?.security) ? (
              <div>
                <div className="mb-1 text-[11px] text-ink-dim">安全</div>
                <ul className="space-y-0.5">
                  {Object.entries(stats!.security!)
                    .filter(([, v]) => v?.trim())
                    .map(([k, v]) => (
                      <li key={k}>
                        <span className="text-ink-soft">{k === 'ai' ? 'AI' : k === 'robot' ? '机器人' : k}：</span>
                        {v}
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
            {hasTextMap(stats?.policy) ? (
              <div>
                <div className="mb-1 text-[11px] text-ink-dim">政策</div>
                <ul className="space-y-0.5">
                  {Object.entries(stats!.policy!)
                    .filter(([, v]) => v?.trim())
                    .map(([k, v]) => (
                      <li key={k}>
                        <span className="text-ink-soft">{k}：</span>
                        {v}
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}
          </div>
        </Panel>
      ) : null}

      {(stats?.analysis?.trends?.length || stats?.dailyCommentary?.body || stats?.localImplications?.length) ? (
        <Panel title="研判 · 一评 · 本地启示" bodyClassName="px-5 py-4">
          {stats?.analysis?.trends?.filter(Boolean).length ? (
            <div className="mb-4">
              <div className="mb-1.5 text-[11px] text-ink-dim">今日研判</div>
              <ol className="list-decimal space-y-1 pl-5 text-[14px] leading-snug">
                {stats.analysis.trends.filter(Boolean).map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
              {stats.analysis.forecast?.trim() ? (
                <p className="mt-2 text-[13px] text-ink-soft">
                  <span className="text-ink-dim">未来一周：</span>
                  {stats.analysis.forecast}
                </p>
              ) : null}
            </div>
          ) : null}
          {stats?.dailyCommentary?.body ? (
            <div className="mb-4">
              <div className="mb-1.5 text-[11px] text-ink-dim">
                每日一评{stats.dailyCommentary.topic ? ` · ${stats.dailyCommentary.topic}` : ''}
              </div>
              <p className="text-[14px] leading-snug">{stats.dailyCommentary.body}</p>
            </div>
          ) : null}
          {stats?.localImplications?.length ? (
            <div>
              <div className="mb-1.5 text-[11px] text-ink-dim">对本地（本区）的启示</div>
              <ol className="list-decimal space-y-1 pl-5 text-[14px] leading-snug">
                {stats.localImplications.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {item.status !== 'published' || coverageNotes ? (
        <Panel title="覆盖缺口（可选）" bodyClassName="p-4">
          <textarea
            className="field min-h-[64px] text-[13px]"
            value={coverageNotes}
            onChange={(e) => setCoverageNotes(e.target.value)}
            placeholder="缺全球要点时简短说明"
          />
        </Panel>
      ) : null}
    </div>
  )
}
