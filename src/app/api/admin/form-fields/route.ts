import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { requireConfigUser } from '@/lib/admin-auth'

const createSchema = z.object({
  eventTypeId: z.string().min(1),
  key: z.string().regex(/^[\w.]+$/, '字段键仅允许字母数字下划线'),
  label: z.string().min(1),
  type: z.enum(['text', 'textarea', 'number', 'select', 'bool', 'date']),
  options: z.array(z.string()).optional(),
  group: z.enum(['identity', 'risk', 'action', 'retest']).default('action'),
  seq: z.number().int().optional(),
  visibleNodes: z.array(z.string()).default(['*']),
  requiredNodes: z.array(z.string()).default([]),
  hint: z.string().optional(),
})

export async function GET(request: Request) {
  const auth = await requireConfigUser()
  if ('error' in auth) return auth.error

  const eventTypeId = new URL(request.url).searchParams.get('eventTypeId')
  if (!eventTypeId) {
    return NextResponse.json({ ok: false, error: '缺少 eventTypeId' }, { status: 400 })
  }

  const items = await prisma.formField.findMany({
    where: { eventTypeId },
    orderBy: { seq: 'asc' },
  })
  return NextResponse.json({ ok: true, items })
}

export async function POST(request: Request) {
  const auth = await requireConfigUser()
  if ('error' in auth) return auth.error

  const parsed = createSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? '参数无效' },
      { status: 400 },
    )
  }

  const type = await prisma.eventType.findUnique({ where: { id: parsed.data.eventTypeId } })
  if (!type) return NextResponse.json({ ok: false, error: '事件类型不存在' }, { status: 404 })

  const maxSeq = await prisma.formField.aggregate({
    where: { eventTypeId: parsed.data.eventTypeId },
    _max: { seq: true },
  })

  try {
    const item = await prisma.formField.create({
      data: {
        eventTypeId: parsed.data.eventTypeId,
        key: parsed.data.key,
        label: parsed.data.label,
        type: parsed.data.type,
        options: parsed.data.options ?? undefined,
        group: parsed.data.group,
        seq: parsed.data.seq ?? (maxSeq._max.seq ?? 0) + 10,
        visibleNodes: parsed.data.visibleNodes,
        requiredNodes: parsed.data.requiredNodes,
        hint: parsed.data.hint,
      },
    })
    return NextResponse.json({ ok: true, item })
  } catch {
    return NextResponse.json({ ok: false, error: '字段键可能重复' }, { status: 409 })
  }
}
