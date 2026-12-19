import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { recordAudit } from '@/lib/audit'
import { ENV_DIMENSIONS } from '@/lib/constants'
import {
  pointCountBounds,
  validateForPublish,
  type BriefingPoint,
  type ReportPeriod,
} from '@/lib/briefing-format'
import { resolvePeriodRange } from '@/lib/briefing-report'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ENV_KEYS = ENV_DIMENSIONS.map((d) => d.key) as [string, ...string[]]

/** 应急助手推送：intelIds 可先空，靠 sourceUrl 反查平台情报 */
const ingestPointSchema = z
  .object({
    rank: z.number().int().min(1).max(12),
    title: z.string().trim().min(4).max(28),
    whatHappened: z.string().trim().min(8).max(80),
    whyRelevant: z.string().trim().min(8).max(80),
    impactWho: z.string().trim().min(6).max(60),
    advice: z.string().trim().min(6).max(80),
    envDimension: z.enum(ENV_KEYS),
    scope: z.enum(['global', 'domestic', 'local']),
    intelIds: z.array(z.string().min(1)).max(5).optional().default([]),
    sourceUrl: z.string().url().optional().nullable(),
    riskScore: z.number().int().min(0).max(100).optional().nullable(),
  })
  .refine((p) => (p.intelIds?.length ?? 0) > 0 || !!p.sourceUrl, {
    message: '每条要点须含 intelIds 或 sourceUrl',
  })

const ingestBodySchema = z.object({
  period: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
  /** Asia/Shanghai 日历日锚点，如 2026-07-31 或 ISO */
  periodStart: z.string().min(4),
  title: z.string().trim().min(4).max(120).optional(),
  audience: z.enum(['publicity', 'ops', 'leadership']).default('publicity'),
  points: z.array(ingestPointSchema).min(1).max(12),
  coverageNotes: z.string().trim().max(800).optional().nullable(),
  lead: z.string().trim().max(80).optional().nullable(),
  statsSnapshot: z.record(z.string(), z.unknown()).optional().nullable(),
  /** draft | published；默认 published（校验不过则降为 draft） */
  status: z.enum(['draft', 'published']).optional().default('published'),
  /** 来源分析包文件名，写入 statsSnapshot.sourcePack */
  sourcePack: z.string().max(240).optional().nullable(),
  /** 幂等键：同日同包重复推送则覆盖同一简报 */
  externalKey: z.string().max(240).optional().nullable(),
})

function authToken(request: Request): string | null {
  const authorization = request.headers.get('authorization') ?? ''
  if (authorization.startsWith('Bearer ')) return authorization.slice(7).trim()
  const header = request.headers.get('x-ingest-token')
  return header?.trim() || null
}

async function resolveIntelIds(points: z.infer<typeof ingestPointSchema>[]): Promise<BriefingPoint[]> {
  const out: BriefingPoint[] = []
  for (const p of points) {
    let ids = [...(p.intelIds ?? [])]
    if (ids.length === 0 && p.sourceUrl) {
      const hits = await prisma.intel.findMany({
        where: { sourceUrl: p.sourceUrl },
        select: { id: true },
        take: 3,
      })
      ids = hits.map((h) => h.id)
    }
    if (ids.length === 0 && p.sourceUrl) {
      // 尚未入库时仍允许展示；用稳定伪 id，避免前端空数组崩
      ids = [`url:${Buffer.from(p.sourceUrl).toString('base64url').slice(0, 24)}`]
    }
    out.push({
      rank: p.rank,
      title: p.title,
      whatHappened: p.whatHappened,
      whyRelevant: p.whyRelevant,
      impactWho: p.impactWho,
      advice: p.advice,
      envDimension: p.envDimension,
      scope: p.scope,
      intelIds: ids,
      sourceUrl: p.sourceUrl ?? null,
      riskScore: p.riskScore ?? null,
    })
  }
  return out
}

export async function POST(request: Request) {
  const expected = process.env.INGEST_TOKEN
  if (!expected) {
    return NextResponse.json({ ok: false, error: '服务端未配置 INGEST_TOKEN' }, { status: 500 })
  }
  const token = authToken(request)
  if (!token || token !== expected) {
    return NextResponse.json({ ok: false, error: '未授权' }, { status: 401 })
  }

  const raw = await request.json().catch(() => null)
  const parsed = ingestBodySchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? '校验失败' },
      { status: 400 },
    )
  }

  const data = parsed.data
  const period = data.period as ReportPeriod
  const anchor = new Date(data.periodStart.includes('T') ? data.periodStart : `${data.periodStart}T00:00:00+08:00`)
  if (Number.isNaN(anchor.getTime())) {
    return NextResponse.json({ ok: false, error: 'periodStart 无效' }, { status: 400 })
  }

  const range = resolvePeriodRange(period, anchor)
  const points = await resolveIntelIds(data.points)
  const { min, max } = pointCountBounds(period)
  if (points.length < min || points.length > max) {
    return NextResponse.json(
      { ok: false, error: `${period} 要点须为 ${min}–${max} 条，当前 ${points.length}` },
      { status: 400 },
    )
  }

  const statsSnapshotBase = {
    ...(data.statsSnapshot ?? {}),
    source: 'ai-emergency-agent',
    sourcePack: data.sourcePack ?? null,
    externalKey: data.externalKey ?? null,
    ingestAt: new Date().toISOString(),
  }

  let status: 'draft' | 'published' = data.status
  const publishErrors =
    status === 'published'
      ? validateForPublish(period, points, data.coverageNotes, statsSnapshotBase)
      : []
  if (publishErrors.length) {
    status = 'draft'
  }

  const title =
    data.title ??
    (period === 'daily'
      ? '全球AI与机器人产业安全态势日报'
      : period === 'weekly'
        ? '全球AI与机器人产业安全态势周报'
        : '全球AI与机器人产业安全态势月报')

  const statsSnapshot = {
    ...statsSnapshotBase,
    publishErrors: publishErrors.length ? publishErrors : undefined,
  }

  const row = await prisma.situationReport.upsert({
    where: {
      period_periodStart_audience: {
        period,
        periodStart: range.periodStart,
        audience: data.audience,
      },
    },
    create: {
      period,
      periodStart: range.periodStart,
      periodEnd: range.periodEnd,
      title,
      audience: data.audience,
      points: points as unknown as Prisma.InputJsonValue,
      coverageNotes: data.coverageNotes ?? null,
      statsSnapshot: statsSnapshot as Prisma.InputJsonValue,
      lead: data.lead ?? null,
      status,
      publishedAt: status === 'published' ? new Date() : null,
    },
    update: {
      title,
      points: points as unknown as Prisma.InputJsonValue,
      coverageNotes: data.coverageNotes ?? null,
      statsSnapshot: statsSnapshot as Prisma.InputJsonValue,
      lead: data.lead ?? null,
      status,
      publishedAt: status === 'published' ? new Date() : null,
      periodEnd: range.periodEnd,
    },
  })

  await recordAudit({
    action: 'briefing.ingest',
    target: 'SituationReport',
    targetId: row.id,
    detail: { status: row.status, sourcePack: data.sourcePack, pointCount: points.length },
  })

  return NextResponse.json({
    ok: true,
    id: row.id,
    status: row.status,
    publishErrors: publishErrors.length ? publishErrors : null,
    periodStart: row.periodStart,
  })
}
