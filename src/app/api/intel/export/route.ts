import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth'
import { filterIntelByEnv } from '@/lib/cross-axis'
import { prisma } from '@/lib/db'
import { asStringArray } from '@/lib/json-utils'
import {
  INTEL_EXPORT_FIELDS,
  INTEL_EXPORT_MAX,
  buildIntelWorkbook,
} from '@/lib/intel-export'

export const runtime = 'nodejs'

const bodySchema = z.object({
  fields: z.array(z.string()).min(1).max(INTEL_EXPORT_FIELDS.length),
  /** 导出条数；不传或 -1 表示当前筛选下全部（上限 INTEL_EXPORT_MAX） */
  limit: z.number().int().min(-1).max(INTEL_EXPORT_MAX).optional(),
  q: z.string().optional(),
  scope: z.string().optional(),
  dimension: z.string().optional(),
  env: z.string().optional(),
  domainHint: z.string().optional(),
  eventNature: z.string().optional(),
  status: z.string().optional(),
  minScore: z.number().optional(),
  ids: z.array(z.string()).max(INTEL_EXPORT_MAX).optional(),
})

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })
  return NextResponse.json({
    ok: true,
    fields: INTEL_EXPORT_FIELDS,
    maxRows: INTEL_EXPORT_MAX,
  })
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? '参数错误' },
      { status: 400 },
    )
  }

  const {
    fields,
    limit,
    q,
    scope,
    dimension,
    env,
    domainHint,
    eventNature,
    status,
    minScore = 0,
    ids,
  } = parsed.data

  let rows
  if (ids && ids.length > 0) {
    rows = await prisma.intel.findMany({
      where: { id: { in: ids } },
      orderBy: [{ riskScore: 'desc' }, { publishTime: 'desc' }],
    })
  } else {
    const where = {
      ...(q
        ? {
            OR: [
              { title: { contains: q } },
              { translatedZh: { contains: q } },
              { summary: { contains: q } },
            ],
          }
        : {}),
      ...(scope ? { scope } : {}),
      ...(dimension ? { dimension } : {}),
      ...(domainHint ? { domainHint } : {}),
      ...(eventNature ? { eventNature } : {}),
      ...(status ? { status } : {}),
      ...(minScore > 0 ? { riskScore: { gte: minScore } } : {}),
    }
    rows = await prisma.intel.findMany({
      where,
      orderBy: [{ riskScore: 'desc' }, { publishTime: 'desc' }],
      take: INTEL_EXPORT_MAX,
    })
    rows = filterIntelByEnv(rows, env || undefined)
  }

  const take =
    limit == null || limit < 0
      ? INTEL_EXPORT_MAX
      : Math.min(limit, INTEL_EXPORT_MAX)
  const sliced = rows.slice(0, take)

  if (sliced.length === 0) {
    return NextResponse.json({ ok: false, error: '没有可导出的情报' }, { status: 400 })
  }

  const buffer = await buildIntelWorkbook(sliced as unknown as Record<string, unknown>[], fields)
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  const filename = `intel-export-${stamp}.xlsx`

  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Export-Count': String(sliced.length),
    },
  })
}
