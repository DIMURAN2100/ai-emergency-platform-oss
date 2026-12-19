import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import { asStringArray } from '@/lib/json-utils'
import { z } from 'zod'

const patchSchema = z.object({
  dimension: z.string().optional(),
  envDimension: z.array(z.string()).optional(),
  cultureFacet: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  riskScore: z.number().min(0).max(100).optional(),
  status: z.enum(['tagged', 'review', 'warned', 'converted', 'ignored']).optional(),
  scope: z.enum(['global', 'domestic', 'local']).optional(),
  favorite: z.boolean().optional(),
})

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const intel = await prisma.intel.findUnique({
    where: { id },
    include: { tickets: { select: { id: true, ticketNo: true, status: true } } },
  })
  if (!intel) return NextResponse.json({ ok: false, error: '情报不存在' }, { status: 404 })
  return NextResponse.json({ ok: true, intel })
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  const { id } = await params
  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: '参数无效' }, { status: 400 })
  }

  const { favorite, ...rest } = parsed.data
  const updateData: Record<string, unknown> = { ...rest }

  if (favorite !== undefined) {
    const existing = await prisma.intel.findUnique({ where: { id }, select: { favoritedBy: true } })
    if (!existing) return NextResponse.json({ ok: false, error: '情报不存在' }, { status: 404 })
    const list = asStringArray(existing.favoritedBy)
    if (favorite && !list.includes(user.id)) list.push(user.id)
    if (!favorite) {
      const idx = list.indexOf(user.id)
      if (idx >= 0) list.splice(idx, 1)
    }
    updateData.favoritedBy = list
  }

  const intel = await prisma.intel.update({ where: { id }, data: updateData as never })

  await recordAudit({
    actorId: user.id,
    action: favorite !== undefined ? 'intel_favorite' : 'intel_retag',
    target: 'intel',
    targetId: id,
    detail: parsed.data,
  })

  return NextResponse.json({ ok: true, intel })
}
