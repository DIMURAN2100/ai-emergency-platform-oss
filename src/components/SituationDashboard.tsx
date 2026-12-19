'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Chart, namedBarOption, lineOption, radarOption } from '@/components/Chart'
import { IntelScrollList, type ScrollIntelItem } from '@/components/IntelScrollList'
import { Panel, formatDateTime } from '@/components/ui'
import {
  DIMENSION_LABELS,
  DOMAIN_HINT_LABELS,
  ENV_DIMENSIONS,
  SCOPE_LABELS,
} from '@/lib/constants'
import type { SituationBriefingPoint, SituationIntelCard, SituationStats } from '@/lib/stats'
import { RISK_SCORE_THRESHOLD } from '@/lib/constants'

const ENV_BOX_TONES: Record<string, string> = {
  tech_dev: 'border-cyan/35 bg-cyan/5',
  market_demand: 'border-violet/35 bg-violet/5',
  policy_env: 'border-amber/35 bg-amber/5',
  culture_diff: 'border-teal/35 bg-teal/5',
}

const SCOPE_TABS = [
  { key: 'all', label: '综合态势' },
  { key: 'global', label: '全球' },
  { key: 'domestic', label: '全国' },
  { key: 'local', label: '本地' },
]

/** 同一维度：情报形态（事件性质），不含「机器人/漏洞」等交叉主题 */
type FeedMode = 'focus' | 'security' | 'policy' | 'industry' | 'research'

const FEED_TABS: Array<{ key: FeedMode; label: string }> = [
  { key: 'focus', label: '重点' },
  { key: 'security', label: '安全事件' },
  { key: 'policy', label: '政策标准' },
  { key: 'industry', label: '产业动态' },
  { key: 'research', label: '研究动态' },
]

const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000

function toScrollItem(item: SituationIntelCard): ScrollIntelItem {
  return {
    id: item.id,
    title: item.title,
    brief: item.brief,
    tags: item.tags,
    platform: item.platform,
    publishTime: item.publishTime,
    riskScore: item.riskScore,
    scope: item.scope,
    country: item.country,
    province: item.province,
    city: item.city,
    district: item.district,
    region: item.region,
    confidence: item.confidence,
    analysisSummary: item.analysisSummary,
    impactSummary: item.impactSummary,
    actionAdvice: item.actionAdvice,
    vulnId: item.vulnId,
    cvss: item.cvss,
  }
}

function MiniMetric({
  label,
  value,
  hint,
  tone = 'cyan',
}: {
  label: string
  value: string | number
  hint?: string
  tone?: 'cyan' | 'danger' | 'amber' | 'teal' | 'violet'
}) {
  const toneClass = {
    cyan: 'text-cyan',
    danger: 'text-danger',
    amber: 'text-amber',
    teal: 'text-teal',
    violet: 'text-violet',
  }[tone]

  return (
    <div className="screen-kpi group">
      <div className="screen-kpi-glow" />
      <div className="relative">
        <div className="text-[10px] tracking-[0.16em] text-ink-dim">{label}</div>
        <div className={`mt-0.5 font-mono text-[24px] font-bold leading-none ${toneClass}`}>
          {value}
        </div>
        {hint ? <div className="mt-1 truncate text-[9px] text-ink-dim">{hint}</div> : null}
      </div>
    </div>
  )
}

function DistributionRows({
  rows,
  total,
  colors,
  compact = false,
}: {
  rows: Array<{ key: string; label: string; count: number }>
  total: number
  colors: string[]
  compact?: boolean
}) {
  // 紧凑模式仍展示全部十二类（0 件也保留），按条数降序，避免被面板裁切时「看起来缺类」
  const visible = compact
    ? [...rows].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    : rows

  if (visible.length === 0) {
    return <div className="py-4 text-center text-[10px] text-ink-dim">暂无十二类标签</div>
  }

  return (
    <div
      className={
        compact
          ? 'h-full min-h-0 space-y-1 overflow-y-auto overscroll-contain pr-1'
          : 'space-y-2'
      }
    >
      {visible.map((row, index) => {
        const percentage = total > 0 ? Math.round((row.count / total) * 100) : 0
        return (
          <div key={row.key} className={row.count === 0 ? 'opacity-45' : undefined}>
            <div
              className={`mb-0.5 flex items-center justify-between ${compact ? 'text-[10px]' : 'mb-1 text-[11px]'}`}
            >
              <span className="min-w-0 truncate text-ink-soft">
                {compact ? (
                  <>
                    <span className="mr-1 font-mono text-ink-dim">{row.key}</span>
                    {row.label}
                  </>
                ) : (
                  row.label
                )}
              </span>
              <span className="shrink-0 font-mono text-ink">
                {row.count}
                <span className="ml-1 text-[9px] text-ink-dim">件</span>
              </span>
            </div>
            <div className={`overflow-hidden rounded-full bg-void/80 ${compact ? 'h-1' : 'h-1.5'}`}>
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${percentage}%`,
                  background: colors[index % colors.length],
                  boxShadow: row.count > 0 ? `0 0 10px ${colors[index % colors.length]}` : undefined,
                }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function SituationDashboard({ initial }: { initial: SituationStats }) {
  const [scope, setScope] = useState(initial.scope)
  const [stats, setStats] = useState(initial)
  const [geoMode, setGeoMode] = useState<'country' | 'province' | 'city' | 'district'>('country')
  const [feedMode, setFeedMode] = useState<FeedMode>('focus')
  const [syncHint, setSyncHint] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const syncingRef = useRef(false)

  const refreshStats = (nextScope = scope) => {
    startTransition(async () => {
      const res = await fetch(`/api/stats/situation?scope=${nextScope}`)
      const data = await res.json()
      if (data.ok) setStats(data.data)
    })
  }

  const switchScope = (next: string) => {
    setScope(next)
    refreshStats(next)
  }

  useEffect(() => {
    const runSync = async (force = false) => {
      if (syncingRef.current) return
      syncingRef.current = true
      try {
        const res = await fetch('/api/intel/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force }),
        })
        const data = await res.json()
        if (data.ok) {
          const syncedAt = data.state?.lastSuccessAt
            ? formatDateTime(data.state.lastSuccessAt)
            : null
          if (data.skipped) {
            setSyncHint(
              syncedAt
                ? `同步跳过（冷却中）· 上次成功 ${syncedAt}`
                : (data.message ?? '同步跳过（间隔未到）'),
            )
            // 冷却跳过时仍刷新统计，避免大屏一直停在进页时的旧 SSR 快照
            refreshStats()
          } else {
            const counts =
              data.inserted != null
                ? `新增 ${data.inserted} / 跳过 ${data.skippedCount ?? 0}`
                : (data.message ?? '同步完成')
            setSyncHint(syncedAt ? `已同步 ${syncedAt} · ${counts}` : counts)
            refreshStats()
          }
        } else {
          setSyncHint(data.error ?? '自动同步失败')
        }
      } catch {
        setSyncHint('自动同步请求失败')
      } finally {
        syncingRef.current = false
      }
    }
    void runSync(false)
    const timer = setInterval(() => void runSync(false), AUTO_SYNC_INTERVAL_MS)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount + interval only
  }, [])

  const dimRadar = useMemo(
    () =>
      radarOption(
        stats.dimensions.map((d) => d.label),
        stats.dimensions.map((d) => d.count),
      ),
    [stats.dimensions],
  )
  const trendLabels = useMemo(() => stats.trend.map((t) => t.date.slice(5)), [stats.trend])
  const trendLine = useMemo(
    () =>
      lineOption(
        trendLabels,
        [
          { name: '情报量', data: stats.trend.map((t) => t.count) },
          { name: '高风险', data: stats.trend.map((t) => t.highRisk) },
        ],
        { compact: true },
      ),
    [stats.trend, trendLabels],
  )
  const geoRows =
    geoMode === 'country'
      ? stats.countries
      : geoMode === 'province'
        ? stats.provinces
        : geoMode === 'city'
          ? stats.cities
          : stats.districts
  const geoLabel =
    geoMode === 'country' ? '国家' : geoMode === 'province' ? '省域' : geoMode === 'city' ? '城市' : '区县'
  const geoBar = useMemo(
    () => namedBarOption(
      geoRows.map((r) => r.name || '未标注'),
      geoRows.map((r) => r.count),
    ),
    [geoRows],
  )

  const feedItems = useMemo(() => {
    const source =
      feedMode === 'security'
        ? stats.securityFeed
        : feedMode === 'policy'
          ? stats.policyFeed
          : feedMode === 'industry'
            ? stats.industryFeed
            : feedMode === 'research'
              ? stats.researchFeed
              : stats.focusIntel
    return source.map(toScrollItem)
  }, [feedMode, stats])

  const feedEmpty =
    feedMode === 'policy'
      ? '暂无政策/标准类情报，请加强全球政策采编。'
      : feedMode === 'industry'
        ? '暂无产业动态情报。'
        : feedMode === 'research'
          ? '暂无研究/论文类情报。'
          : feedMode === 'security'
            ? '暂无安全事件类情报（含漏洞与事故）。'
            : '当前视图暂无情报。'

  const coverage = stats.coverage ?? {
    globalPct: 0,
    domainHintsHit: 0,
    domainTaggedPct: 0,
    nonZhPct: 0,
    policyCount: 0,
    robotCount: 0,
  }
  const briefing = stats.todayBriefing

  /** 大屏四框优先读日报 envPillars；旧简报无该字段时回退到 points 按维归类 */
  const envBoxes = useMemo(() => {
    const pillars = briefing?.envPillars
    if (pillars) {
      return ENV_DIMENSIONS.map((env) => {
        const pillar = pillars[env.key]
        return {
          key: env.key,
          label: env.label,
          fromPillar: true as const,
          gap: pillar?.gap ?? true,
          title: pillar?.title ?? '今日暂无独立信号',
          whatHappened: pillar?.whatHappened ?? '本日抽样未见可核实的该维动态',
          impactWho: pillar?.impactWho ?? '覆盖缺口',
          advice: pillar?.advice ?? '明日采编补盲',
        }
      })
    }
    const buckets: Record<string, SituationBriefingPoint[]> = Object.fromEntries(
      ENV_DIMENSIONS.map((d) => [d.key, [] as SituationBriefingPoint[]]),
    )
    for (const p of briefing?.points ?? []) {
      if (p.envDimension && buckets[p.envDimension]) buckets[p.envDimension].push(p)
    }
    return ENV_DIMENSIONS.map((env) => {
      const items = [...(buckets[env.key] ?? [])].sort(
        (a, b) => (b.riskScore ?? 0) - (a.riskScore ?? 0) || a.rank - b.rank,
      )
      const primary = items[0]
      if (!primary) {
        return {
          key: env.key,
          label: env.label,
          fromPillar: false as const,
          gap: true,
          title: '今日暂无独立信号',
          whatHappened: '本日抽样未见可核实的该维动态',
          impactWho: '覆盖缺口，勿对外夸大该维态势',
          advice: '请应急助手在日报 envPillars 补写本维',
        }
      }
      return {
        key: env.key,
        label: env.label,
        fromPillar: false as const,
        gap: false,
        title: primary.title,
        whatHappened: primary.whatHappened || primary.whyRelevant || primary.title,
        impactWho: primary.impactWho || primary.whyRelevant || '影响范围待确认',
        advice: primary.advice || '持续跟踪',
      }
    })
  }, [briefing])

  return (
    <div
      className={`situation-screen flex flex-col gap-2.5 xl:h-[calc(100dvh-98px)] xl:min-h-[720px] xl:overflow-hidden ${
        isPending ? 'opacity-75' : ''
      }`}
    >
      <div className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="screen-live-dot" />
          <div>
            <h2 className="screen-title text-[17px] font-semibold tracking-[0.16em]">
              全球 AI与机器人产业安全态势
            </h2>
            <p className="mt-0.5 text-[9px] tracking-[0.12em] text-ink-dim">
              产业发展 · 安全风险 · 政策环境 · 宣贯决策支撑
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="screen-tabs">
            {SCOPE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={scope === tab.key ? 'screen-tab-active' : ''}
                onClick={() => switchScope(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <Link href="/briefings" className="btn btn-sm hidden xl:inline-flex">
            宣贯简报
          </Link>
          <Link href="/analysis/cross" className="btn btn-sm hidden 2xl:inline-flex">
            治理五维分析
          </Link>
          <Link href="/intel" className="btn btn-sm btn-primary">
            情报库
          </Link>
        </div>
      </div>

      {syncHint ? (
        <div className="shrink-0 truncate text-[10px] text-ink-dim">{syncHint}</div>
      ) : null}

      <div className="grid shrink-0 grid-cols-3 gap-2 lg:grid-cols-6">
        <MiniMetric
          label="30日有效情报"
          value={stats.totalIntel}
          hint={`境外 ${stats.scopeCounts.global} / 国内 ${stats.scopeCounts.domestic} / 本地 ${stats.scopeCounts.local}`}
        />
        <MiniMetric label="24H 新增" value={stats.last24h} hint="按发布时间统计" tone="teal" />
        <MiniMetric label="高风险" value={stats.highRisk} hint="风险分 ≥ 70" tone="danger" />
        <MiniMetric
          label="全球占比"
          value={`${coverage.globalPct}%`}
          hint={coverage.globalPct < 35 ? '偏低，需加强境外采编' : '境外有效情报占比'}
          tone={coverage.globalPct < 35 ? 'amber' : 'cyan'}
        />
        <MiniMetric
          label="十二类覆盖"
          value={`${coverage.domainHintsHit}/12`}
          hint={`已打标 ${coverage.domainTaggedPct}% · 机器人/无人 ${coverage.robotCount} 条`}
          tone={coverage.domainHintsHit < 4 || coverage.domainTaggedPct < 40 ? 'amber' : 'violet'}
        />
        <MiniMetric
          label="非中文源占比"
          value={`${coverage.nonZhPct}%`}
          hint={
            stats.averageConfidence == null
              ? '语言字段来自分析包'
              : `置信度均 ${stats.averageConfidence}`
          }
          tone={coverage.nonZhPct < 20 ? 'amber' : 'teal'}
        />
      </div>

      <div className="grid min-h-0 flex-1 gap-2.5 xl:grid-cols-[minmax(270px,0.88fr)_minmax(500px,1.62fr)_minmax(300px,1fr)]">
        <div className="grid min-h-0 gap-2.5 xl:grid-rows-[1.05fr_1fr]">
          <Panel
            className="screen-panel min-h-0 overflow-hidden"
            title="主题五维态势"
            bodyClassName="relative min-h-0 p-1"
          >
            <div className="absolute inset-1">
              <Chart option={dimRadar} height="100%" className="h-full w-full" />
            </div>
          </Panel>

          <Panel
            className="screen-panel min-h-0 overflow-hidden"
            title="十二类问题与风险"
            bodyClassName="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-2 p-3"
          >
            <div className="min-h-0 overflow-hidden">
              <DistributionRows
                compact
                rows={stats.domainHints ?? []}
                total={Math.max(
                  1,
                  (stats.domainHints ?? []).reduce((sum, item) => sum + item.count, 0),
                )}
                colors={['#3d7dff', '#22d3ee', '#a78bfa', '#fbbf24', '#34d399', '#f472b6']}
              />
            </div>
            <div className="grid shrink-0 grid-cols-3 gap-1.5 border-t border-line-soft pt-2">
              <div className="rounded border border-danger/20 bg-danger/5 p-2 text-center">
                <div className="font-mono text-[17px] text-danger">{stats.riskBands.critical}</div>
                <div className="text-[9px] text-ink-dim">严重 ≥85</div>
              </div>
              <div className="rounded border border-orange/20 bg-orange/5 p-2 text-center">
                <div className="font-mono text-[17px] text-orange">{stats.riskBands.high}</div>
                <div className="text-[9px] text-ink-dim">高危 70-84</div>
              </div>
              <div className="rounded border border-cyan/20 bg-cyan/5 p-2 text-center">
                <div className="font-mono text-[17px] text-cyan">{stats.riskBands.medium}</div>
                <div className="text-[9px] text-ink-dim">关注 40-69</div>
              </div>
            </div>
          </Panel>
        </div>

        <div className="grid min-h-0 gap-2.5 xl:grid-rows-[minmax(168px,0.9fr)_minmax(220px,1.35fr)_minmax(130px,0.7fr)]">
          <Panel
            className="screen-panel min-h-0 overflow-hidden"
            title={
              <span className="flex items-center gap-2">
                今日要点 · 环境四维
                {briefing ? (
                  <span className="tag border-cyan/30 bg-cyan/10 text-[9px]">
                    {briefing.status === 'published' ? '已发布' : '草稿'}
                  </span>
                ) : null}
              </span>
            }
            extra={
              <Link href={briefing ? `/briefings/${briefing.id}` : '/briefings'} className="text-[10px] text-cyan">
                {briefing ? '完整简报' : '去生成'}
              </Link>
            }
            bodyClassName="flex min-h-0 flex-col gap-1.5 p-2"
          >
            {briefing?.lead ? (
              <p className="shrink-0 truncate text-[10px] text-cyan" title={briefing.lead}>
                {briefing.lead}
              </p>
            ) : null}
            {briefing && (briefing.envPillars || briefing.points.length > 0) ? (
              <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-1.5">
                {envBoxes.map((box) => (
                  <div
                    key={box.key}
                    className={`flex min-h-0 flex-col overflow-hidden rounded border px-2 py-1.5 ${ENV_BOX_TONES[box.key] ?? 'border-line-soft bg-void/20'}`}
                  >
                    <div className="mb-1 flex shrink-0 items-center justify-between gap-1">
                      <span className="text-[10px] font-semibold tracking-wide text-ink">{box.label}</span>
                      {box.gap ? (
                        <span className="text-[9px] text-amber">缺口</span>
                      ) : null}
                    </div>
                    <div className="min-h-0 flex-1 space-y-0.5 overflow-hidden text-[10px] leading-snug">
                      <div className="line-clamp-1 font-medium text-ink">{box.title}</div>
                      <div className="line-clamp-2 text-ink-soft">
                        <span className="text-ink-dim">事件 </span>
                        {box.whatHappened}
                      </div>
                      <div className="line-clamp-1 text-amber-200/80">
                        <span className="text-ink-dim">影响 </span>
                        {box.impactWho}
                      </div>
                      <div className="line-clamp-2 text-teal">
                        <span className="text-ink-dim">建议 </span>
                        {box.advice}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center text-[11px] text-ink-dim">
                尚无今日要点。请应急助手生成含 envPillars 的宣贯日报后推送平台。
              </div>
            )}
          </Panel>

          <Panel
            className="screen-panel screen-focus min-h-0 overflow-hidden"
            title={
              <span className="flex items-center gap-2">
                <span className="screen-live-dot size-1.5" />
                情报研判流
              </span>
            }
            extra={
              <div className="screen-tabs">
                {FEED_TABS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    className={feedMode === tab.key ? 'screen-tab-active' : ''}
                    onClick={() => setFeedMode(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            }
            bodyClassName="min-h-0 p-0"
          >
            <IntelScrollList
              items={feedItems}
              emptyText={feedEmpty}
              durationSec={42}
              className="h-full px-2 py-1.5"
            />
          </Panel>

          <Panel
            className="screen-panel min-h-0 overflow-hidden"
            title="30日入库趋势"
            extra={
              stats.latestCrawlAt
                ? `最新入库 ${formatDateTime(stats.latestCrawlAt)}`
                : '暂无数据'
            }
            bodyClassName="relative min-h-0 p-0"
          >
            <div className="absolute inset-0 px-1 pb-0.5 pt-0">
              <Chart option={trendLine} height="100%" className="h-full w-full" />
            </div>
          </Panel>
        </div>

        <div className="grid min-h-0 gap-2.5 xl:grid-rows-[1fr_0.88fr_0.82fr]">
          <Panel
            className="screen-panel min-h-0 overflow-hidden"
            title="区域热力 TOP10"
            extra={
              <div className="screen-tabs">
                <button
                  type="button"
                  className={geoMode === 'country' ? 'screen-tab-active' : ''}
                  onClick={() => setGeoMode('country')}
                >
                  国家
                </button>
                <button
                  type="button"
                  className={geoMode === 'province' ? 'screen-tab-active' : ''}
                  onClick={() => setGeoMode('province')}
                >
                  省域
                </button>
                <button
                  type="button"
                  className={geoMode === 'city' ? 'screen-tab-active' : ''}
                  onClick={() => setGeoMode('city')}
                >
                  城市
                </button>
                <button
                  type="button"
                  className={geoMode === 'district' ? 'screen-tab-active' : ''}
                  onClick={() => setGeoMode('district')}
                >
                  区县
                </button>
              </div>
            }
            bodyClassName="min-h-0 p-0"
          >
            {geoRows.length > 0 ? (
              <Chart option={geoBar} height="100%" className="min-h-[180px]" />
            ) : (
              <div className="grid h-full place-items-center px-4 text-center text-[11px] text-ink-dim">
                暂无{geoLabel}数据
                {geoMode !== 'country' ? (
                  <div className="mt-1 text-[10px] text-ink-dim/80">
                    国内情报入库并补全省/市/区县后，此处才会有分布
                  </div>
                ) : null}
              </div>
            )}
          </Panel>

          <Panel className="screen-panel min-h-0 overflow-hidden" title="机构与标签信号">
            <div className="grid h-full min-h-0 grid-cols-2 gap-3 p-3">
              <div className="min-w-0">
                <div className="mb-2 text-[9px] tracking-widest text-ink-dim">TOP ORG</div>
                <div className="space-y-1.5">
                  {stats.orgRanking.slice(0, 6).map((org, index) => (
                    <div key={org.name} className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono text-cyan/70">{String(index + 1).padStart(2, '0')}</span>
                      <span className="min-w-0 flex-1 truncate">{org.name}</span>
                      <span className="font-mono text-cyan">{org.count}</span>
                    </div>
                  ))}
                  {stats.orgRanking.length === 0 ? (
                    <div className="text-[10px] text-ink-dim">等待机构字段</div>
                  ) : null}
                </div>
              </div>
              <div className="min-w-0 border-l border-line-soft pl-3">
                <div className="mb-2 text-[9px] tracking-widest text-ink-dim">HOT TAG</div>
                <div className="flex flex-wrap content-start gap-1">
                  {stats.topTags.slice(0, 8).map((tag) => (
                    <span key={tag.name} className="tag border-cyan/20 bg-cyan/5 text-[9px]">
                      {tag.name} <b className="ml-1 text-cyan">{tag.count}</b>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          <Panel
            className="screen-panel min-h-0 overflow-hidden"
            title="漏洞与重点信号"
            extra={`${stats.vulnBuzz.length} 条`}
            bodyClassName="min-h-0 overflow-hidden p-2"
          >
            <div className="h-full min-h-0 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
              {stats.vulnBuzz.map((item) => (
                <Link
                  key={item.id}
                  href={`/intel/${item.id}`}
                  className="flex items-center gap-2 rounded border border-line-soft bg-void/20 px-2 py-1.5 text-[10px] hover:border-cyan/30"
                >
                  <span className="min-w-0 flex-1 truncate" title={item.title}>
                    {item.title}
                  </span>
                  {item.vulnId ? (
                    <span className="shrink-0 font-mono text-amber">{item.vulnId}</span>
                  ) : null}
                  <span className="shrink-0 font-mono text-danger">{item.riskScore}</span>
                </Link>
              ))}
              {stats.vulnBuzz.length === 0 ? (
                <div className="py-6 text-center text-[10px] text-ink-dim">暂无明确漏洞信号</div>
              ) : null}
            </div>
          </Panel>
        </div>
      </div>

      <div className="flex h-5 shrink-0 items-center justify-between border-t border-cyan/10 px-1 text-[9px] text-ink-dim">
        <span>
          范围：{SCOPE_LABELS[scope] ?? '综合'} · 近30日 · 阈值≥{RISK_SCORE_THRESHOLD} · 自动同步每15分钟
        </span>
        <span>
          主题五维：{Object.values(DIMENSION_LABELS).join(' / ')} · 十二类：
          {Object.values(DOMAIN_HINT_LABELS).join(' / ')}
        </span>
      </div>
    </div>
  )
}
