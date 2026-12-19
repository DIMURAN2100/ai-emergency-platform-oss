import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import {
  REPORT_PERIODS,
  generateBriefingDraft,
  pointCountBounds,
  resolvePeriodRange,
  situationReportBodySchema,
  validateForPublish,
  type BriefingPoint,
  type ReportPeriod,
} from '@/lib/briefing-report'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const period = searchParams.get('period')
  const status = searchParams.get('status')
  const take = Math.min(Number(searchParams.get('take') ?? 30), 100)

  const rows = await prisma.situationReport.findMany({
    where: {
      ...(period && REPORT_PERIODS.includes(period as ReportPeriod) ? { period } : {}),
      ...(status ? { status } : {}),
      audience: searchParams.get('audience') ?? 'publicity',
    },
    orderBy: { periodStart: 'desc' },
    take,
  })

  return NextResponse.json({ ok: true, items: rows })
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: '无效 JSON' }, { status: 400 })
  }

  const action = (body as { action?: string }).action ?? 'generate'

  if (action === 'generate') {
    const period = (body as { period?: string }).period ?? 'daily'
    if (!REPORT_PERIODS.includes(period as ReportPeriod)) {
      return NextResponse.json({ ok: false, error: 'period 无效' }, { status: 400 })
    }
    const anchorStr = (body as { anchor?: string }).anchor
    const anchor = anchorStr ? new Date(anchorStr) : new Date()
    const draft = await generateBriefingDraft({
      period: period as ReportPeriod,
      anchor,
      audience: (body as { audience?: string }).audience ?? 'publicity',
      createdById: user.id,
    })

    const { min } = pointCountBounds(draft.period)
    if (draft.points.length < min) {
      // 仍允许保存草稿，便于演示缺口
    }

    const existing = await prisma.situationReport.findUnique({
      where: {
        period_periodStart_audience: {
          period: draft.period,
          periodStart: draft.periodStart,
          audience: draft.audience,
        },
      },
    })
    if (existing && existing.status === 'published') {
      return NextResponse.json(
        { ok: false, error: '该周期已有已发布简报，请先归档或编辑原简报', id: existing.id },
        { status: 409 },
      )
    }

    const row = existing
      ? await prisma.situationReport.update({
          where: { id: existing.id },
          data: {
            title: draft.title,
            periodEnd: draft.periodEnd,
            points: draft.points as Prisma.InputJsonValue,
            coverageNotes: draft.coverageNotes,
            statsSnapshot: draft.statsSnapshot as Prisma.InputJsonValue,
            lead: draft.lead,
            status: 'draft',
            createdById: user.id,
          },
        })
      : await prisma.situationReport.create({
          data: {
            period: draft.period,
            periodStart: draft.periodStart,
            periodEnd: draft.periodEnd,
            title: draft.title,
            audience: draft.audience,
            points: draft.points as Prisma.InputJsonValue,
            coverageNotes: draft.coverageNotes,
            statsSnapshot: draft.statsSnapshot as Prisma.InputJsonValue,
            lead: draft.lead,
            status: 'draft',
            createdById: user.id,
          },
        })

    return NextResponse.json({ ok: true, item: row })
  }

  // 手工创建/覆盖草稿
  const parsed = situationReportBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? '校验失败' },
      { status: 400 },
    )
  }
  const data = parsed.data
  const range = resolvePeriodRange(data.period, new Date(data.periodStart))
  const wantPublish = data.status === 'published'
  if (wantPublish) {
    const errs = validateForPublish(
      data.period,
      data.points as BriefingPoint[],
      data.coverageNotes,
      data.statsSnapshot as Record<string, unknown> | null | undefined,
    )
    if (errs.length) {
      return NextResponse.json({ ok: false, error: errs.join('；') }, { status: 400 })
    }
  }

  const row = await prisma.situationReport.upsert({
    where: {
      period_periodStart_audience: {
        period: data.period,
        periodStart: range.periodStart,
        audience: data.audience,
      },
    },
    create: {
      period: data.period,
      periodStart: range.periodStart,
      periodEnd: range.periodEnd,
      title: data.title ?? `${data.period} 简报`,
      audience: data.audience,
      points: data.points as Prisma.InputJsonValue,
      coverageNotes: data.coverageNotes ?? null,
      statsSnapshot: (data.statsSnapshot ?? undefined) as Prisma.InputJsonValue | undefined,
      lead: data.lead ?? null,
      status: wantPublish ? 'published' : 'draft',
      publishedAt: wantPublish ? new Date() : null,
      publishedById: wantPublish ? user.id : null,
      createdById: user.id,
    },
    update: {
      title: data.title,
      points: data.points as Prisma.InputJsonValue,
      coverageNotes: data.coverageNotes ?? null,
      statsSnapshot: (data.statsSnapshot ?? undefined) as Prisma.InputJsonValue | undefined,
      lead: data.lead ?? null,
      status: wantPublish ? 'published' : 'draft',
      publishedAt: wantPublish ? new Date() : null,
      publishedById: wantPublish ? user.id : null,
      periodEnd: range.periodEnd,
    },
  })

  return NextResponse.json({ ok: true, item: row })
}
