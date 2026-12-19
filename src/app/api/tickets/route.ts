import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import { OPEN_STATUSES } from '@/lib/constants'
import { isReadOnly, ticketListScope } from '@/lib/rbac'
import { canSeeRolePool } from '@/lib/todo'
import { generateTicketNo } from '@/lib/tickets'
import { isMajorEventTypeCode } from '@/lib/tx-subtype-defs'
import {
  computeSlaDeadline,
  resolveNextNode,
  type FlowNodeLike,
  type FormFieldLike,
} from '@/lib/flow'
import {
  findStartNode,
  flattenFormFields,
  resolveNodeForms,
  splitIntakeValues,
  validateRequiredFields,
  type FormDefLike,
} from '@/lib/forms'

const createSchema = z.object({
  eventTypeId: z.string(),
  /** 接报节点表单全部键值（含公共列字段与 extra） */
  values: z.record(z.string(), z.unknown()),
  /** 紧急自办：发起人同时受理 */
  selfHandle: z.boolean().optional(),
  /** 指派给具体办理人（下一节点）；空则进角色待办池 */
  assigneeId: z.string().optional().nullable(),
})

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status')
  const eventTypeId = searchParams.get('eventTypeId')
  const level = searchParams.get('level')
  const openOnly = searchParams.get('open') === '1'
  const todo = searchParams.get('todo') === '1'
  const page = Math.max(1, Number(searchParams.get('page') ?? 1))
  const pageSize = Math.min(50, Math.max(10, Number(searchParams.get('pageSize') ?? 20)))

  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

  if (todo) {
    const candidates = await prisma.ticket.findMany({
      where: {
        status: { in: OPEN_STATUSES },
        OR: [{ acceptedAt: null }, { assigneeId: user.id }, { createdById: user.id }],
      },
      orderBy: [{ eventLevel: 'asc' }, { slaDeadline: 'asc' }, { createdAt: 'desc' }],
      take: 200,
      include: {
        eventType: { select: { name: true, code: true } },
        assignee: { select: { displayName: true } },
      },
    })
    const items = candidates.filter((t) => {
      if (t.assigneeId === user.id || t.createdById === user.id) return true
      if (t.acceptedAt) return false
      return canSeeRolePool(user.role, t.currentOwnerRole ?? '')
    })
    const total = items.length
    const paged = items.slice((page - 1) * pageSize, page * pageSize)
    return NextResponse.json({ ok: true, total, page, pageSize, items: paged })
  }

  const baseWhere = {
    ...(openOnly ? { status: { in: OPEN_STATUSES } } : status ? { status } : {}),
    ...(eventTypeId ? { eventTypeId } : {}),
    ...(level ? { eventLevel: Number(level) } : {}),
  }
  const where =
    ticketListScope(user.role) === 'enterprise'
      ? {
          AND: [
            baseWhere,
            {
              OR: [
                { createdById: user.id },
                { assigneeId: user.id },
                {
                  AND: [
                    { currentOwnerRole: 'enterprise' },
                    { status: { in: OPEN_STATUSES } },
                  ],
                },
              ],
            },
          ],
        }
      : baseWhere

  const [total, items] = await Promise.all([
    prisma.ticket.count({ where }),
    prisma.ticket.findMany({
      where,
      orderBy: [{ eventLevel: 'asc' }, { slaDeadline: 'asc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        eventType: { select: { name: true, code: true } },
        assignee: { select: { displayName: true } },
      },
    }),
  ])

  return NextResponse.json({ ok: true, total, page, pageSize, items })
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })

    const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true } })
    if (!dbUser) {
      return NextResponse.json(
        { ok: false, error: '登录状态已失效（数据库已重建），请重新登录后再接报' },
        { status: 401 },
      )
    }

    const parsed = createSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? '参数无效'
      return NextResponse.json({ ok: false, error: msg }, { status: 400 })
    }

    const eventType = await prisma.eventType.findUnique({
      where: { id: parsed.data.eventTypeId },
      include: {
        flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } },
        formFields: { orderBy: { seq: 'asc' } },
        forms: { orderBy: { seq: 'asc' } },
      },
    })
    if (!eventType) return NextResponse.json({ ok: false, error: '事件类型不存在' }, { status: 404 })
    if (isMajorEventTypeCode(eventType.code)) {
      return NextResponse.json(
        { ok: false, error: '请选择小类场景建单，总类仅用于态势归类' },
        { status: 400 },
      )
    }
    if (isReadOnly(user.role)) {
      return NextResponse.json({ ok: false, error: '当前角色为只读，不可接报' }, { status: 403 })
    }

    const nodes = eventType.flowTemplate.nodes as unknown as FlowNodeLike[]
    const startNode = findStartNode(nodes)
    if (!startNode) {
      return NextResponse.json({ ok: false, error: '该事件类型尚未配置流程节点' }, { status: 422 })
    }

    const intakeForms = resolveNodeForms(
      startNode.code,
      startNode.formIds,
      eventType.forms as FormDefLike[],
      eventType.formFields as unknown as FormFieldLike[],
    )
    const intakeFields = flattenFormFields(intakeForms)
    const values = parsed.data.values
    const reqErrors = validateRequiredFields(intakeFields, values, startNode.code)
    if (reqErrors.length > 0) {
      return NextResponse.json({ ok: false, error: reqErrors[0] }, { status: 400 })
    }

    const { columns, extra } = splitIntakeValues(values)
    if (!columns.reporterName || !columns.reporterPhone || !columns.enterpriseName) {
      return NextResponse.json({ ok: false, error: '报告人、电话、涉事企业为必填' }, { status: 400 })
    }
    if (columns.title.length < 2 || columns.description.length < 2) {
      return NextResponse.json({ ok: false, error: '标题与描述过短' }, { status: 400 })
    }

    const channelOk = ['phone', 'self', 'intel', 'detection', 'other'].includes(columns.reportChannel)
    if (!channelOk) {
      return NextResponse.json({ ok: false, error: '接报渠道无效' }, { status: 400 })
    }

    const now = new Date()
    const selfHandle = parsed.data.selfHandle === true
    const assigneeId = selfHandle
      ? dbUser.id
      : parsed.data.assigneeId?.trim()
        ? parsed.data.assigneeId.trim()
        : null

    if (assigneeId) {
      const assignee = await prisma.user.findUnique({
        where: { id: assigneeId },
        select: { id: true, active: true },
      })
      if (!assignee?.active) {
        return NextResponse.json({ ok: false, error: '指派对象无效或已停用' }, { status: 400 })
      }
    }

    // 接报填完即完成开始节点，进入下一节点待办（相关人受理/已指派）
    const afterIntake =
      resolveNextNode(startNode, nodes, { level: columns.eventLevel, extra }) ?? startNode
    const landedOnStart = afterIntake.code === startNode.code
    const landNode = afterIntake

    const ticket = await prisma.ticket.create({
      data: {
        ticketNo: generateTicketNo(now),
        reportChannel: columns.reportChannel,
        reportTime: now,
        reporterName: columns.reporterName,
        reporterPhone: columns.reporterPhone,
        reporterOrg: columns.reporterOrg,
        enterpriseName: columns.enterpriseName,
        eventTypeId: eventType.id,
        eventLevel: columns.eventLevel,
        title: columns.title,
        description: columns.description,
        impactAssessment: columns.impactAssessment,
        status: selfHandle
          ? landNode.statusOnEnter === 'pending_accept'
            ? 'handling'
            : landNode.statusOnEnter
          : 'pending_accept',
        currentNodeCode: landNode.code,
        currentOwnerRole: landNode.ownerRole,
        createdById: dbUser.id,
        assigneeId,
        acceptedAt: selfHandle ? now : null,
        acceptedById: selfHandle ? dbUser.id : null,
        slaDeadline: computeSlaDeadline(landNode, columns.eventLevel, now),
        extra: extra as never,
      },
    })

    await prisma.ticketNodeLog.create({
      data: {
        ticketId: ticket.id,
        nodeCode: startNode.code,
        nodeName: startNode.name,
        action: 'enter',
        operatorId: dbUser.id,
        remark: '事件接报登记',
      },
    })
    if (!landedOnStart) {
      await prisma.ticketNodeLog.create({
        data: {
          ticketId: ticket.id,
          nodeCode: startNode.code,
          nodeName: startNode.name,
          action: 'complete',
          operatorId: dbUser.id,
          remark: '接报表单已提交，自动完成接报节点',
        },
      })
      await prisma.ticketNodeLog.create({
        data: {
          ticketId: ticket.id,
          nodeCode: afterIntake.code,
          nodeName: afterIntake.name,
          action: 'enter',
          operatorId: dbUser.id,
          remark: selfHandle
            ? '进入处置节点（发起人自办）'
            : assigneeId
              ? `进入处置节点，已指派办理人`
              : `进入处置节点，待「${landNode.ownerLabel}」角色受理`,
        },
      })
    }
    if (selfHandle) {
      await prisma.ticketNodeLog.create({
        data: {
          ticketId: ticket.id,
          nodeCode: afterIntake.code,
          nodeName: afterIntake.name,
          action: 'accept',
          operatorId: dbUser.id,
          remark: '发起人紧急自办',
        },
      })
    } else if (assigneeId) {
      await prisma.ticketNodeLog.create({
        data: {
          ticketId: ticket.id,
          nodeCode: landNode.code,
          nodeName: landNode.name,
          action: 'assign',
          operatorId: dbUser.id,
          remark: '接报时指定办理人',
          payload: { assigneeId },
        },
      })
    }

    await recordAudit({
      actorId: dbUser.id,
      action: 'ticket_create',
      target: 'ticket',
      targetId: ticket.id,
    })

    return NextResponse.json({ ok: true, ticketId: ticket.id, ticketNo: ticket.ticketNo })
  } catch (error) {
    console.error('[tickets.POST]', error)
    const message = error instanceof Error ? error.message : '创建工单失败'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
