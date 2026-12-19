import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { requireConfigUser } from '@/lib/admin-auth'

const patchSchema = z.object({
  name: z.string().min(1).optional(),
  seq: z.number().int().optional(),
  ownerRole: z.string().optional(),
  ownerLabel: z.string().optional(),
  actions: z.string().optional(),
  slaMinutes: z.number().int().nullable().optional(),
  slaFromLevel: z.boolean().optional(),
  isGate: z.boolean().optional(),
  gateField: z.string().nullable().optional(),
  gateMode: z.enum(['true', 'answered']).optional(),
  gateHint: z.string().nullable().optional(),
  isConditional: z.boolean().optional(),
  conditionExpr: z.string().nullable().optional(),
  nextCodes: z.array(z.string()).optional(),
  backCodes: z.array(z.string()).optional(),
  statusOnEnter: z.string().optional(),
})

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireConfigUser()
  if ('error' in auth) return auth.error
  const { id } = await ctx.params

  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: '参数无效' }, { status: 400 })
  }

  try {
    const item = await prisma.flowNode.update({
      where: { id },
      data: parsed.data,
    })
    return NextResponse.json({ ok: true, item })
  } catch {
    return NextResponse.json({ ok: false, error: '更新失败' }, { status: 404 })
  }
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireConfigUser()
  if ('error' in auth) return auth.error
  const { id } = await ctx.params

  const node = await prisma.flowNode.findUnique({ where: { id } })
  if (!node) return NextResponse.json({ ok: false, error: '节点不存在' }, { status: 404 })
  if (node.code === 'N1') {
    return NextResponse.json({ ok: false, error: '接报节点 N1 不可删除' }, { status: 400 })
  }

  // 从其他节点的 next/back 中移除引用
  const siblings = await prisma.flowNode.findMany({ where: { templateId: node.templateId } })
  await prisma.$transaction(async (tx) => {
    for (const s of siblings) {
      if (s.id === node.id) continue
      const next = (Array.isArray(s.nextCodes) ? s.nextCodes : []) as string[]
      const back = (Array.isArray(s.backCodes) ? s.backCodes : []) as string[]
      const next2 = next.filter((c) => c !== node.code)
      const back2 = back.filter((c) => c !== node.code)
      if (next2.length !== next.length || back2.length !== back.length) {
        await tx.flowNode.update({
          where: { id: s.id },
          data: { nextCodes: next2, backCodes: back2 },
        })
      }
    }
    await tx.flowNode.delete({ where: { id } })
  })

  return NextResponse.json({ ok: true })
}
