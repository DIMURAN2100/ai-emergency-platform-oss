/**
 * 宣贯简报草稿生成（服务端）。格式约束见 briefing-format.ts。
 */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { ENV_DIMENSIONS, RISK_SCORE_THRESHOLD } from '@/lib/constants'
import { asStringArray } from '@/lib/json-utils'
import {
  briefingPointSchema,
  pointCountBounds,
  type BriefingPoint,
  type ReportPeriod,
} from '@/lib/briefing-format'

export * from '@/lib/briefing-format'

const ENV_KEYS = ENV_DIMENSIONS.map((d) => d.key)

/** Asia/Shanghai 当日 00:00 */
export function shanghaiDayStart(d: Date = new Date()): Date {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = fmt.formatToParts(d)
  const y = Number(parts.find((p) => p.type === 'year')?.value)
  const m = Number(parts.find((p) => p.type === 'month')?.value)
  const day = Number(parts.find((p) => p.type === 'day')?.value)
  return new Date(Date.UTC(y, m - 1, day, -8, 0, 0, 0))
}

export function addDays(start: Date, days: number): Date {
  return new Date(start.getTime() + days * 86400000)
}

export function resolvePeriodRange(
  period: ReportPeriod,
  anchor: Date = new Date(),
): { periodStart: Date; periodEnd: Date } {
  const day0 = shanghaiDayStart(anchor)
  if (period === 'daily') {
    return { periodStart: day0, periodEnd: addDays(day0, 1) }
  }
  if (period === 'weekly') {
    const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', weekday: 'short' }).format(
      anchor,
    )
    const map: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
    const offset = map[wd] ?? 0
    const weekStart = addDays(day0, -offset)
    return { periodStart: weekStart, periodEnd: addDays(weekStart, 7) }
  }
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
  })
  const parts = fmt.formatToParts(anchor)
  const y = Number(parts.find((p) => p.type === 'year')?.value)
  const m = Number(parts.find((p) => p.type === 'month')?.value)
  const monthStart = new Date(Date.UTC(y, m - 1, 1, -8, 0, 0, 0))
  const nextMonth =
    m === 12 ? new Date(Date.UTC(y + 1, 0, 1, -8, 0, 0, 0)) : new Date(Date.UTC(y, m, 1, -8, 0, 0, 0))
  return { periodStart: monthStart, periodEnd: nextMonth }
}

function formatShanghaiDate(d: Date): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  return `${t.slice(0, max - 1)}…`
}

function pickEnv(envs: string[]): string {
  const hit = ENV_KEYS.find((k) => envs.includes(k))
  return hit ?? 'tech_dev'
}

type IntelRow = {
  id: string
  title: string
  summary: string | null
  analysisSummary: string | null
  analysisReason: string | null
  impactSummary: string | null
  actionAdvice: string | null
  envDimension: unknown
  scope: string
  sourceUrl: string
  riskScore: number
  confidence: number | null
  publishTime: Date
}

function scoreIntel(row: IntelRow): number {
  let s = row.riskScore * 0.55 + (row.confidence ?? 50) * 0.25
  if (row.scope === 'global') s += 12
  if (row.scope === 'domestic') s += 4
  if (row.analysisSummary) s += 6
  if (row.actionAdvice) s += 4
  return s
}

function toPoint(row: IntelRow, rank: number): BriefingPoint {
  const envs = asStringArray(row.envDimension)
  const what = row.analysisSummary?.trim() || row.summary?.trim() || clip(row.title, 80)
  const why =
    row.analysisReason?.trim() ||
    '该动态涉及 AI/机器人安全治理，需纳入产业感知与宣贯视野。'
  const impact =
    row.impactSummary?.trim() ||
    (row.scope === 'global'
      ? '可能影响全球产业合规与安全能力建设。'
      : '可能影响国内产业侧安全投入与合规节奏。')
  const advice =
    row.actionAdvice?.trim() || '建议纳入当日宣贯要点，并关注后续官方口径与企业落实情况。'

  return briefingPointSchema.parse({
    rank,
    title: clip(row.title, 28),
    whatHappened: clip(what, 80),
    whyRelevant: clip(why, 80),
    impactWho: clip(impact, 60),
    advice: clip(advice, 80),
    envDimension: pickEnv(envs),
    scope:
      row.scope === 'local' || row.scope === 'domestic' || row.scope === 'global' ? row.scope : 'global',
    intelIds: [row.id],
    sourceUrl: row.sourceUrl,
    riskScore: row.riskScore,
  })
}

function selectPoints(rows: IntelRow[], min: number, max: number): BriefingPoint[] {
  const ranked = [...rows].sort((a, b) => scoreIntel(b) - scoreIntel(a))
  const picked: IntelRow[] = []
  let hasGlobal = false

  const tryPick = (pred: (r: IntelRow) => boolean) => {
    for (const r of ranked) {
      if (picked.length >= max) break
      if (picked.some((p) => p.id === r.id)) continue
      if (!pred(r)) continue
      picked.push(r)
      if (r.scope === 'global') hasGlobal = true
    }
  }

  for (const env of ENV_KEYS) {
    if (picked.length >= max) break
    tryPick((r) => asStringArray(r.envDimension).includes(env))
  }
  if (!hasGlobal) tryPick((r) => r.scope === 'global')
  tryPick(() => true)

  while (picked.length < min && picked.length < ranked.length) {
    const next = ranked.find((r) => !picked.some((p) => p.id === r.id))
    if (!next) break
    picked.push(next)
  }

  return picked.slice(0, max).map((r, i) => toPoint(r, i + 1))
}

export async function buildStatsSnapshot(periodStart: Date, periodEnd: Date) {
  const where: Prisma.IntelWhereInput = {
    publishTime: { gte: periodStart, lt: periodEnd },
    status: { not: 'ignored' },
    riskScore: { gte: RISK_SCORE_THRESHOLD },
  }
  const rows = await prisma.intel.findMany({
    where,
    select: { scope: true, envDimension: true, riskScore: true },
  })
  const byScope = { global: 0, domestic: 0, local: 0 }
  const byEnv: Record<string, number> = Object.fromEntries(ENV_KEYS.map((k) => [k, 0]))
  let highRisk = 0
  for (const r of rows) {
    if (r.scope in byScope) byScope[r.scope as keyof typeof byScope]++
    for (const e of asStringArray(r.envDimension)) {
      if (e in byEnv) byEnv[e]++
    }
    if (r.riskScore >= 70) highRisk++
  }
  return { intelCount: rows.length, highRisk, byScope, byEnv }
}

export async function generateBriefingDraft(opts: {
  period: ReportPeriod
  anchor?: Date
  audience?: string
  createdById?: string
}) {
  const audience = opts.audience ?? 'publicity'
  const { periodStart, periodEnd } = resolvePeriodRange(opts.period, opts.anchor ?? new Date())
  const { min, max } = pointCountBounds(opts.period)

  const rows = await prisma.intel.findMany({
    where: {
      publishTime: { gte: periodStart, lt: periodEnd },
      status: { not: 'ignored' },
      riskScore: { gte: RISK_SCORE_THRESHOLD },
    },
    select: {
      id: true,
      title: true,
      summary: true,
      analysisSummary: true,
      analysisReason: true,
      impactSummary: true,
      actionAdvice: true,
      envDimension: true,
      scope: true,
      sourceUrl: true,
      riskScore: true,
      confidence: true,
      publishTime: true,
    },
    orderBy: [{ riskScore: 'desc' }, { publishTime: 'desc' }],
    take: 80,
  })

  const points = selectPoints(rows, Math.min(min, Math.max(rows.length, 0)), max)
  const statsSnapshot = await buildStatsSnapshot(periodStart, periodEnd)

  const notes: string[] = []
  if (points.length < min) {
    notes.push(
      `有效情报不足，仅生成 ${points.length} 条要点（标准 ${min}–${max}）。请补采或放宽复核后再发布。`,
    )
  }
  const envs = new Set(points.map((p) => p.envDimension))
  if (envs.size < 2) {
    notes.push(`环境四维覆盖偏窄（仅 ${envs.size} 类），宣贯时请口头补齐其他维度观察。`)
  }
  if (!points.some((p) => p.scope === 'global')) {
    notes.push('本周期缺少全球（境外）要点，全球监控叙事不足。')
  }

  const dateLabel = formatShanghaiDate(periodStart)
  const title =
    opts.period === 'daily'
      ? `全球AI与机器人产业安全态势日报 · ${dateLabel}`
      : opts.period === 'weekly'
        ? `全球AI与机器人产业安全态势周报 · ${dateLabel} 起`
        : `全球AI与机器人产业安全态势月报 · ${dateLabel.slice(0, 7)}`

  return {
    period: opts.period,
    periodStart,
    periodEnd,
    title,
    audience,
    points,
    coverageNotes: notes.length ? notes.join(' ') : null,
    statsSnapshot,
    lead:
      opts.period === 'daily'
        ? '领导简报口径：事件 / 影响 / 建议。站内自动草稿仅作原料，完整解读以应急助手推送稿与 Wiki 日报为准。'
        : null,
    createdById: opts.createdById,
  }
}
