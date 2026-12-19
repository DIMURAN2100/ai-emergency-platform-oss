import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import {
  briefingPointSchema,
  pointCountBounds,
  validateForPublish,
  type BriefingPoint,
  type ReportPeriod,
} from '@/lib/briefing-format'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })
  const { id } = await ctx.params
  const item = await prisma.situationReport.findUnique({ where: { id } })
  if (!item) return NextResponse.json({ ok: false, error: '未找到' }, { status: 404 })
  return NextResponse.json({ ok: true, item })
}

const patchSchema = z.object({
  title: z.string().trim().min(4).max(120).optional(),
  points: z.array(briefingPointSchema).optional(),
  coverageNotes: z.string().trim().max(800).nullable().optional(),
  lead: z.string().trim().max(300).nullable().optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
})

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })
  const { id } = await ctx.params
  const existing = await prisma.situationReport.findUnique({ where: { id } })
  if (!existing) return NextResponse.json({ ok: false, error: '未找到' }, { status: 404 })

  const body = await request.json().catch(() => null)
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? '校验失败' },
      { status: 400 },
    )
  }
  const data = parsed.data
  const points = (data.points ?? existing.points) as BriefingPoint[]
  const period = existing.period as ReportPeriod
  const coverageNotes = data.coverageNotes !== undefined ? data.coverageNotes : existing.coverageNotes

  if (data.points) {
    const { min, max } = pointCountBounds(period)
    if (points.length < min || points.length > max) {
      return NextResponse.json(
        { ok: false, error: `要点须为 ${min}–${max} 条` },
        { status: 400 },
      )
    }
  }

  if (data.status === 'published') {
    const snap =
      existing.statsSnapshot && typeof existing.statsSnapshot === 'object'
        ? (existing.statsSnapshot as Record<string, unknown>)
        : null
    const errs = validateForPublish(period, points, coverageNotes, snap)
    if (errs.length) {
      return NextResponse.json({ ok: false, error: errs.join('；') }, { status: 400 })
    }
  }

  const item = await prisma.situationReport.update({
    where: { id },
    data: {
      title: data.title,
      points: data.points === undefined ? undefined : (data.points as Prisma.InputJsonValue),
      coverageNotes: data.coverageNotes === undefined ? undefined : data.coverageNotes,
      lead: data.lead === undefined ? undefined : data.lead,
      status: data.status,
      publishedAt: data.status === 'published' ? new Date() : undefined,
      publishedById: data.status === 'published' ? user.id : undefined,
    },
  })

  return NextResponse.json({ ok: true, item })
}
