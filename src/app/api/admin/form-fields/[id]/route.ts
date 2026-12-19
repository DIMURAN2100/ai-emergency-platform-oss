import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { requireConfigUser } from '@/lib/admin-auth'

const patchSchema = z.object({
  label: z.string().min(1).optional(),
  type: z.enum(['text', 'textarea', 'number', 'select', 'bool', 'date']).optional(),
  options: z.array(z.string()).optional().nullable(),
  group: z.enum(['identity', 'risk', 'action', 'retest']).optional(),
  seq: z.number().int().optional(),
  visibleNodes: z.array(z.string()).optional(),
  requiredNodes: z.array(z.string()).optional(),
  hint: z.string().optional().nullable(),
})

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireConfigUser()
  if ('error' in auth) return auth.error
  const { id } = await ctx.params

  const parsed = patchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: '参数无效' }, { status: 400 })
  }

  const data = { ...parsed.data } as Record<string, unknown>
  if (parsed.data.options === null) data.options = undefined

  try {
    const item = await prisma.formField.update({
      where: { id },
      data: {
        ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
        ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
        ...(parsed.data.options !== undefined
          ? { options: parsed.data.options ?? undefined }
          : {}),
        ...(parsed.data.group !== undefined ? { group: parsed.data.group } : {}),
        ...(parsed.data.seq !== undefined ? { seq: parsed.data.seq } : {}),
        ...(parsed.data.visibleNodes !== undefined
          ? { visibleNodes: parsed.data.visibleNodes }
          : {}),
        ...(parsed.data.requiredNodes !== undefined
          ? { requiredNodes: parsed.data.requiredNodes }
          : {}),
        ...(parsed.data.hint !== undefined ? { hint: parsed.data.hint } : {}),
      },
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

  try {
    await prisma.formField.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ ok: false, error: '删除失败' }, { status: 404 })
  }
}
