import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { requireConfigUser } from '@/lib/admin-auth'

const createSchema = z.object({
  eventTypeId: z.string().min(1),
  code: z.string().regex(/^[\w]+$/, '节点编码如 N3、N4a'),
  name: z.string().min(1),
  seq: z.number().int().optional(),
  ownerRole: z.string().default('handler'),
  ownerLabel: z.string().default('处置人员'),
  actions: z.string().default(''),
  slaMinutes: z.number().int().optional().nullable(),
  slaFromLevel: z.boolean().optional(),
  isGate: z.boolean().optional(),
  gateField: z.string().optional().nullable(),
  gateMode: z.enum(['true', 'answered']).optional(),
  gateHint: z.string().optional().nullable(),
  isConditional: z.boolean().optional(),
  conditionExpr: z.string().optional().nullable(),
  nextCodes: z.array(z.string()).default([]),
  backCodes: z.array(z.string()).default([]),
  statusOnEnter: z.string().default('handling'),
  /** 插入时：把哪个节点的 next 指向本节点 */
  insertAfterCode: z.string().optional(),
})

export async function GET(request: Request) {
  const auth = await requireConfigUser()
  if ('error' in auth) return auth.error

  const eventTypeId = new URL(request.url).searchParams.get('eventTypeId')
  if (!eventTypeId) {
    return NextResponse.json({ ok: false, error: '缺少 eventTypeId' }, { status: 400 })
  }

  const type = await prisma.eventType.findUnique({
    where: { id: eventTypeId },
    include: {
      flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } },
      formFields: { orderBy: { seq: 'asc' } },
    },
  })
  if (!type) return NextResponse.json({ ok: false, error: '事件类型不存在' }, { status: 404 })

  return NextResponse.json({
    ok: true,
    eventType: type,
    nodes: type.flowTemplate.nodes,
    fields: type.formFields,
    template: type.flowTemplate,
  })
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

  const type = await prisma.eventType.findUnique({
    where: { id: parsed.data.eventTypeId },
    include: { flowTemplate: { include: { nodes: true } } },
  })
  if (!type) return NextResponse.json({ ok: false, error: '事件类型不存在' }, { status: 404 })

  const maxSeq = Math.max(0, ...type.flowTemplate.nodes.map((n) => n.seq))
  const seq = parsed.data.seq ?? maxSeq + 10

  try {
    const item = await prisma.$transaction(async (tx) => {
      const node = await tx.flowNode.create({
        data: {
          templateId: type.flowTemplateId,
          code: parsed.data.code,
          name: parsed.data.name,
          seq,
          ownerRole: parsed.data.ownerRole,
          ownerLabel: parsed.data.ownerLabel,
          actions: parsed.data.actions,
          slaMinutes: parsed.data.slaMinutes ?? null,
          slaFromLevel: parsed.data.slaFromLevel ?? false,
          isGate: parsed.data.isGate ?? false,
          gateField: parsed.data.gateField ?? null,
          gateMode: parsed.data.gateMode ?? 'true',
          gateHint: parsed.data.gateHint ?? null,
          isConditional: parsed.data.isConditional ?? false,
          conditionExpr: parsed.data.conditionExpr ?? null,
          nextCodes: parsed.data.nextCodes,
          backCodes: parsed.data.backCodes,
          statusOnEnter: parsed.data.statusOnEnter,
        },
      })

      if (parsed.data.insertAfterCode) {
        const prev = type.flowTemplate.nodes.find((n) => n.code === parsed.data.insertAfterCode)
        if (prev) {
          const prevNext = Array.isArray(prev.nextCodes) ? (prev.nextCodes as string[]) : []
          await tx.flowNode.update({
            where: { id: prev.id },
            data: {
              nextCodes: [parsed.data.code, ...prevNext.filter((c) => c !== parsed.data.code)],
            },
          })
          if (parsed.data.nextCodes.length === 0 && prevNext.length > 0) {
            await tx.flowNode.update({
              where: { id: node.id },
              data: { nextCodes: prevNext },
            })
          }
        }
      }

      return node
    })

    return NextResponse.json({ ok: true, item })
  } catch {
    return NextResponse.json({ ok: false, error: '节点编码可能重复' }, { status: 409 })
  }
}
