/**
 * 宣贯简报格式约束（可安全用于 Client Component，无 DB 依赖）。
 */
import { z } from 'zod'
import { ENV_DIMENSIONS } from '@/lib/constants'

export const REPORT_PERIODS = ['daily', 'weekly', 'monthly'] as const
export type ReportPeriod = (typeof REPORT_PERIODS)[number]

export const REPORT_STATUSES = ['draft', 'published', 'archived'] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]

export const PERIOD_LABELS: Record<ReportPeriod, string> = {
  daily: '日报',
  weekly: '周报',
  monthly: '月报',
}

const ENV_KEYS = ENV_DIMENSIONS.map((d) => d.key) as [string, ...string[]]

export const briefingPointSchema = z.object({
  rank: z.number().int().min(1).max(12),
  title: z.string().trim().min(4).max(28),
  whatHappened: z.string().trim().min(8).max(80),
  whyRelevant: z.string().trim().min(8).max(80),
  impactWho: z.string().trim().min(6).max(60),
  advice: z.string().trim().min(6).max(80),
  envDimension: z.enum(ENV_KEYS as [string, ...string[]]),
  scope: z.enum(['global', 'domestic', 'local']),
  intelIds: z.array(z.string().min(1)).max(5).optional().default([]),
  sourceUrl: z.string().url().optional().nullable(),
  riskScore: z.number().int().min(0).max(100).optional().nullable(),
})

export type BriefingPoint = z.infer<typeof briefingPointSchema>

/** 大屏「今日要点」四框：应急助手写入 statsSnapshot.envPillars */
export const envPillarSchema = z.object({
  gap: z.boolean().optional().default(false),
  title: z.string().trim().min(2).max(28),
  whatHappened: z.string().trim().min(4).max(80),
  impactWho: z.string().trim().min(4).max(60),
  advice: z.string().trim().min(4).max(80),
})

export type EnvPillar = z.infer<typeof envPillarSchema>

export function parseEnvPillars(raw: unknown): Record<string, EnvPillar> | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const out: Record<string, EnvPillar> = {}
  for (const key of ENV_KEYS) {
    const parsed = envPillarSchema.safeParse(obj[key])
    if (!parsed.success) return null
    out[key] = parsed.data
  }
  return out
}

export function pointCountBounds(period: ReportPeriod): { min: number; max: number } {
  // 领导简报精简：3～5 条短事件（对应原 TOP10 逻辑压缩）
  if (period === 'daily') return { min: 3, max: 5 }
  if (period === 'weekly') return { min: 5, max: 8 }
  return { min: 8, max: 12 }
}

export const situationReportBodySchema = z.object({
  period: z.enum(REPORT_PERIODS),
  periodStart: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  title: z.string().trim().min(4).max(120).optional(),
  audience: z.enum(['publicity', 'ops', 'leadership']).default('publicity'),
  points: z.array(briefingPointSchema),
  coverageNotes: z.string().trim().max(800).optional().nullable(),
  lead: z.string().trim().max(80).optional().nullable(),
  statsSnapshot: z.record(z.string(), z.unknown()).optional().nullable(),
  status: z.enum(REPORT_STATUSES).optional(),
})

export type SituationReportBody = z.infer<typeof situationReportBodySchema>

export function validateForPublish(
  period: ReportPeriod,
  points: BriefingPoint[],
  coverageNotes?: string | null,
  statsSnapshot?: Record<string, unknown> | null,
): string[] {
  const errors: string[] = []
  const { min, max } = pointCountBounds(period)
  if (points.length < min || points.length > max) {
    errors.push(`${PERIOD_LABELS[period]}要点须为 ${min}–${max} 条`)
  }
  for (const [i, p] of points.entries()) {
    const parsed = briefingPointSchema.safeParse(p)
    if (!parsed.success) {
      errors.push(`要点 #${i + 1} 格式不符：${parsed.error.issues[0]?.message ?? '未知'}`)
    }
  }
  const envs = new Set(points.map((p) => p.envDimension))
  if (envs.size < 2 && !(coverageNotes && coverageNotes.trim().length >= 8)) {
    errors.push('环境四维覆盖不足 2 类时，必须填写 coverageNotes 说明缺口')
  }
  const hasGlobal = points.some((p) => p.scope === 'global')
  if (!hasGlobal && !(coverageNotes && coverageNotes.trim().length >= 8)) {
    errors.push('缺少全球（global）要点时，必须填写 coverageNotes 说明缺口')
  }
  if (period === 'daily') {
    const pillars = parseEnvPillars(statsSnapshot?.envPillars)
    if (!pillars) {
      errors.push('日报须在 statsSnapshot.envPillars 写齐四维（技术/市场/政策/文化），供大屏今日要点读取')
    } else {
      const real = Object.values(pillars).filter((p) => !p.gap).length
      if (real < 2 && !(coverageNotes && coverageNotes.trim().length >= 8)) {
        errors.push('envPillars 真实信号不足 2 维时，必须填写 coverageNotes')
      }
    }
  }
  return errors
}
