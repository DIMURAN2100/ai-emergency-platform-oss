import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import { isReadOnly } from '@/lib/rbac'
import { generateTicketNo } from '@/lib/tickets'
import { computeSlaDeadline, resolveNextNode, type FlowNodeLike } from '@/lib/flow'
import { findStartNode } from '@/lib/forms'
import { isMajorEventTypeCode } from '@/lib/tx-subtype-defs'

const schema = z.object({
  intelId: z.string(),
  eventTypeId: z.string(),
  eventLevel: z.number().int().min(1).max(4).default(2),
  enterpriseName: z.string().min(1).optional(),
  assigneeId: z.string().optional().nullable(),
})

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ ok: false, error: '未登录' }, { status: 401 })
    if (isReadOnly(user.role)) {
      return NextResponse.json({ ok: false, error: '当前角色为只读，不可转单' }, { status: 403 })
    }

    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: '参数无效' }, { status: 400 })
    }

    const intel = await prisma.intel.findUnique({ where: { id: parsed.data.intelId } })
    if (!intel) return NextResponse.json({ ok: false, error: '情报不存在' }, { status: 404 })

    const eventType = await prisma.eventType.findUnique({
      where: { id: parsed.data.eventTypeId },
      include: { flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } } },
    })
    if (!eventType) {
      return NextResponse.json({ ok: false, error: '事件类型不存在' }, { status: 404 })
    }
    if (isMajorEventTypeCode(eventType.code)) {
      return NextResponse.json(
        { ok: false, error: '请选择小类场景建单，总类仅用于态势归类' },
        { status: 400 },
      )
    }

    const nodes = eventType.flowTemplate.nodes as unknown as FlowNodeLike[]
    const startNode = findStartNode(nodes)
    if (!startNode) {
      return NextResponse.json({ ok: false, error: '该事件类型尚未配置流程节点' }, { status: 422 })
    }

    const now = new Date()
    const extra = {
      source_intel_id: intel.id,
      source_url: intel.sourceUrl,
    }
    const afterIntake =
      resolveNextNode(startNode, nodes, { level: parsed.data.eventLevel, extra }) ?? startNode
    const landNode = afterIntake
    const landedOnStart = afterIntake.code === startNode.code

    let assigneeId: string | null = parsed.data.assigneeId?.trim() || null
    if (assigneeId) {
      const assignee = await prisma.user.findUnique({
        where: { id: assigneeId },
        select: { id: true, active: true, role: true },
      })
      if (!assignee?.active) {
        return NextResponse.json({ ok: false, error: '指派对象无效或已停用' }, { status: 400 })
      }
      if (assignee.role !== landNode.ownerRole) {
        return NextResponse.json(
          { ok: false, error: `下一节点主责为「${landNode.ownerRole}」，办理人角色须匹配` },
          { status: 400 },
        )
      }
    }

    const ticket = await prisma.$transaction(async (tx) => {
      const created = await tx.ticket.create({
        data: {
          ticketNo: generateTicketNo(now),
          reportChannel: 'intel',
          reportTime: now,
          reporterName: user.displayName,
          reporterPhone: '—',
          reporterOrg: '情报转单',
          enterpriseName: parsed.data.enterpriseName ?? '待核实企业',
          eventTypeId: eventType.id,
          eventLevel: parsed.data.eventLevel,
          title: (intel.translatedZh ?? intel.title).slice(0, 200),
          description: (intel.summary ?? intel.content ?? intel.title).slice(0, 4000),
          status: 'pending_accept',
          currentNodeCode: landNode.code,
          currentOwnerRole: landNode.ownerRole,
          createdById: user.id,
          assigneeId,
          acceptedAt: null,
          acceptedById: null,
          slaDeadline: computeSlaDeadline(landNode, parsed.data.eventLevel, now),
          extra: extra as never,
          relatedIntel: { connect: { id: intel.id } },
        },
      })

      await tx.ticketNodeLog.create({
        data: {
          ticketId: created.id,
          nodeCode: startNode.code,
          nodeName: startNode.name,
          action: 'enter',
          operatorId: user.id,
          remark: '由情报线索转单创建',
        },
      })

      if (!landedOnStart) {
        await tx.ticketNodeLog.create({
          data: {
            ticketId: created.id,
            nodeCode: startNode.code,
            nodeName: startNode.name,
            action: 'complete',
            operatorId: user.id,
            remark: '情报转单自动完成接报节点',
          },
        })
        await tx.ticketNodeLog.create({
          data: {
            ticketId: created.id,
            nodeCode: landNode.code,
            nodeName: landNode.name,
            action: 'enter',
            operatorId: user.id,
            remark: assigneeId
              ? '进入研判/处置节点，已指派办理人'
              : `进入研判/处置节点，待「${landNode.ownerLabel}」角色受理`,
          },
        })
      }

      if (assigneeId) {
        await tx.ticketNodeLog.create({
          data: {
            ticketId: created.id,
            nodeCode: landNode.code,
            nodeName: landNode.name,
            action: 'assign',
            operatorId: user.id,
            remark: '转单时指定办理人',
            payload: { assigneeId },
          },
        })
      }

      await tx.intel.update({ where: { id: intel.id }, data: { status: 'converted' } })
      return created
    })

    await recordAudit({
      actorId: user.id,
      action: 'intel_to_ticket',
      target: 'ticket',
      targetId: ticket.id,
      detail: { intelId: intel.id, eventTypeId: eventType.id },
    })

    return NextResponse.json({ ok: true, ticketId: ticket.id, ticketNo: ticket.ticketNo })
  } catch (error) {
    console.error('[intel.convert]', error)
    const message = error instanceof Error ? error.message : '转单失败'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
