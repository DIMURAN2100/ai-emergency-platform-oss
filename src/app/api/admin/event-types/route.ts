import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { requireConfigUser } from '@/lib/admin-auth'
import { recordAudit } from '@/lib/audit'

const createSchema = z.object({
  code: z.string().regex(/^T\d{2}$/, '编码格式如 T01'),
  name: z.string().min(2),
  coreCapability: z.string().min(2),
  professionalGoal: z.string().min(2).optional(),
  onsiteRequired: z.enum(['never', 'conditional', 'level12']).optional(),
  expertRoles: z.array(z.string()).optional(),
})

export async function GET() {
  const auth = await requireConfigUser()
  if ('error' in auth) return auth.error

  const types = await prisma.eventType.findMany({
    orderBy: { seq: 'asc' },
    include: {
      flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } },
      formFields: { orderBy: { seq: 'asc' } },
      _count: { select: { tickets: true } },
    },
  })
  return NextResponse.json({ ok: true, items: types })
}

/** 新建事件大类 = 新建流程模板（含默认 N1/N2/N5/N6）+ 绑定 */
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

  const exists = await prisma.eventType.findUnique({ where: { code: parsed.data.code } })
  if (exists) {
    return NextResponse.json({ ok: false, error: '该编码已存在' }, { status: 409 })
  }

  const maxSeq = await prisma.eventType.aggregate({ _max: { seq: true } })
  const seq = (maxSeq._max.seq ?? 0) + 1
  const flowCode = `FLOW-${parsed.data.code}`

  const professionalGoal = parsed.data.professionalGoal ?? '接报 → 研判 → 处置 → 结案'
  const onsiteRequired = parsed.data.onsiteRequired ?? 'never'
  const expertRoles = parsed.data.expertRoles ?? ['研判专家', '处置人员', '值班员']

  const template = await prisma.flowTemplate.create({
    data: {
      code: flowCode,
      name: `${parsed.data.name}应急流程`,
      professionalGoal,
      nodes: {
        create: [
          {
            code: 'N1',
            name: '接报受理',
            seq: 10,
            ownerRole: 'duty',
            ownerLabel: '值班员',
            actions: '填写接报表单，登记事件',
            slaMinutes: 30,
            statusOnEnter: 'pending_accept',
            nextCodes: ['N2'],
            backCodes: [],
            isStart: true,
            formIds: [],
          },
          {
            code: 'N2',
            name: '研判分级',
            seq: 20,
            ownerRole: 'expert',
            ownerLabel: '研判专家',
            actions: '定级定性，确认或忽略',
            slaFromLevel: true,
            statusOnEnter: 'assessing',
            nextCodes: ['N5'],
            backCodes: ['N1'],
          },
          {
            code: 'N5',
            name: '结案确认',
            seq: 70,
            ownerRole: 'enterprise',
            ownerLabel: '企业对接人',
            actions: '确认可恢复并结案',
            slaMinutes: 1440,
            statusOnEnter: 'awaiting_confirm',
            nextCodes: ['N6'],
            backCodes: ['N2'],
          },
          {
            code: 'N6',
            name: '复盘归档',
            seq: 80,
            ownerRole: 'expert',
            ownerLabel: '研判专家',
            actions: '复盘归档',
            slaMinutes: 14400,
            statusOnEnter: 'reviewing',
            nextCodes: [],
            backCodes: [],
          },
        ],
      },
    },
  })

  const eventType = await prisma.eventType.create({
    data: {
      id: parsed.data.code,
      code: parsed.data.code,
      name: parsed.data.name,
      seq,
      coreCapability: parsed.data.coreCapability,
      expertRoles,
      onsiteRequired,
      flowTemplateId: template.id,
      formFields: {
        create: [
          {
            key: 'workflow_result',
            label: '研判结论',
            type: 'select',
            options: ['确认处置', '忽略', '误报'],
            group: 'risk',
            seq: 10,
            visibleNodes: ['N2'],
            requiredNodes: ['N2'],
            hint: '流程节点可绑定本表单字段',
          },
        ],
      },
    },
    include: {
      flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } },
      formFields: true,
    },
  })

  await recordAudit({
    actorId: auth.user.id,
    action: 'event_type_create',
    target: 'event_type',
    targetId: eventType.id,
  })

  return NextResponse.json({ ok: true, item: eventType })
}
