import { prisma, asStringArray } from './db'
import { asRecord } from './json-utils'
import { parseSatisfactionScore } from './forms'
import {
  getNodePhase,
  isSamePhase,
  resolveEnterStatus,
  FLOW_PHASE_LABELS,
} from './flow-phase'
import {
  computeSlaDeadline,
  resolveAdvanceNextNode,
  validateNodeExit,
  type FlowNodeLike,
  type FormFieldLike,
} from './flow'
import { canOperateNode, canProxyTicket, isReadOnly } from './rbac'
import type { Role } from './session'

export type AdvanceOptions = {
  nextAssigneeId?: string | null
}

export function generateTicketNo(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const suffix = String(Math.floor(Math.random() * 900) + 100)
  return `AISER-${y}${m}${d}-${suffix}`
}

/** 从 T12 attach_to_type 选项解析目标事件类型 ID */
export function parseAttachType(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = /^(T\d{2})/.exec(value.trim())
  return match?.[1] ?? null
}

export async function loadTicketContext(ticketId: string) {
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: {
      eventType: {
        include: {
          flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } },
          formFields: { orderBy: { seq: 'asc' } },
        },
      },
      assignee: { select: { id: true, displayName: true, role: true } },
      nodeLogs: { orderBy: { createdAt: 'asc' } },
      relatedIntel: { select: { id: true, title: true, translatedZh: true } },
    },
  })
  if (!ticket) return null

  const nodes = ticket.eventType.flowTemplate.nodes as unknown as FlowNodeLike[]
  const fields = ticket.eventType.formFields as unknown as FormFieldLike[]
  const extra = asRecord(ticket.extra)
  const currentNode = nodes.find((n) => n.code === ticket.currentNodeCode)
  const completedCodes = ticket.nodeLogs
    .filter((l) => l.action === 'complete')
    .map((l) => l.nodeCode)

  return { ticket, nodes, fields, extra, currentNode, completedCodes }
}

export interface AdvanceResult {
  ok: boolean
  error?: string
  issues?: Array<{ kind: string; fieldKey?: string; message: string }>
  ticket?: { id: string; currentNodeCode: string; status: string }
}

export async function acceptTicket(
  ticketId: string,
  operatorId: string,
): Promise<AdvanceResult> {
  const ctx = await loadTicketContext(ticketId)
  if (!ctx) return { ok: false, error: '工单不存在' }
  if (ctx.ticket.status === 'closed') return { ok: false, error: '工单已结案' }

  const op = await prisma.user.findUnique({
    where: { id: operatorId },
    select: { role: true },
  })
  if (!op) return { ok: false, error: '操作人不存在' }
  const role = op.role as Role
  if (isReadOnly(role)) {
    return { ok: false, error: '当前角色为只读，不可受理工单' }
  }

  const ownerRole = ctx.currentNode?.ownerRole ?? ctx.ticket.currentOwnerRole
  if (!canOperateNode(role, ownerRole)) {
    return {
      ok: false,
      error: `当前节点主责为「${ownerRole ?? '未指定'}」，您的角色无权受理`,
    }
  }

  if (ctx.ticket.acceptedAt && ctx.ticket.assigneeId === operatorId) {
    return {
      ok: true,
      ticket: {
        id: ctx.ticket.id,
        currentNodeCode: ctx.ticket.currentNodeCode,
        status: ctx.ticket.status,
      },
    }
  }
  if (ctx.ticket.acceptedAt && ctx.ticket.assigneeId && ctx.ticket.assigneeId !== operatorId) {
    return { ok: false, error: '该工单已被他人受理' }
  }

  if (
    ctx.ticket.assigneeId &&
    ctx.ticket.assigneeId !== operatorId &&
    !ctx.ticket.acceptedAt
  ) {
    // 已指派给他人：仅被指派人可受理（值班/管理员可代接）
    if (!canProxyTicket(role)) {
      return { ok: false, error: '该工单已指派给他人，请等待被指派人受理' }
    }
  }

  const now = new Date()
  const workStatus =
    ctx.currentNode?.statusOnEnter && ctx.currentNode.statusOnEnter !== 'pending_accept'
      ? ctx.currentNode.statusOnEnter
      : 'handling'

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        assigneeId: operatorId,
        acceptedAt: now,
        acceptedById: operatorId,
        status: workStatus,
        currentOwnerRole: ctx.currentNode?.ownerRole ?? ctx.ticket.currentOwnerRole,
      },
    })
    await tx.ticketNodeLog.create({
      data: {
        ticketId,
        nodeCode: ctx.ticket.currentNodeCode,
        nodeName: ctx.currentNode?.name ?? ctx.ticket.currentNodeCode,
        action: 'accept',
        operatorId,
        remark: '受理工单',
      },
    })
  })

  const updated = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { id: true, currentNodeCode: true, status: true },
  })
  return { ok: true, ticket: updated ?? undefined }
}

export async function advanceTicket(
  ticketId: string,
  operatorId: string,
  extraPatch?: Record<string, unknown>,
  options?: AdvanceOptions,
): Promise<AdvanceResult> {
  const ctx = await loadTicketContext(ticketId)
  if (!ctx) return { ok: false, error: '工单不存在' }
  const { ticket, nodes, fields, currentNode, completedCodes } = ctx
  if (!currentNode) return { ok: false, error: '当前节点无效' }

  const op = await prisma.user.findUnique({
    where: { id: operatorId },
    select: { role: true },
  })
  if (!op) return { ok: false, error: '操作人不存在' }
  const role = op.role as Role
  if (isReadOnly(role)) {
    return { ok: false, error: '当前角色为只读，不可推进工单' }
  }
  if (!canOperateNode(role, currentNode.ownerRole)) {
    return {
      ok: false,
      error: `当前节点主责为「${currentNode.ownerRole}」，您的角色无权推进`,
    }
  }

  if (!ticket.acceptedAt || ticket.assigneeId !== operatorId) {
    return { ok: false, error: '请先受理本阶段后再推进' }
  }

  const extra = { ...ctx.extra, ...(extraPatch ?? {}) }
  const issues = validateNodeExit(currentNode, fields, extra)
  if (issues.length > 0) {
    return { ok: false, error: '节点校验未通过', issues }
  }

  const context = { level: ticket.eventLevel, extra }
  const nextNode = resolveAdvanceNextNode(currentNode, nodes, context, completedCodes)
  const continuePhase = Boolean(nextNode && isSamePhase(currentNode.code, nextNode.code))
  const toParallelSibling = Boolean(
    nextNode &&
      currentNode.parallelGroup &&
      nextNode.parallelGroup === currentNode.parallelGroup,
  )

  let nextAssigneeId: string | null = null
  if (nextNode && !continuePhase && !toParallelSibling && options?.nextAssigneeId) {
    const assignee = await prisma.user.findUnique({
      where: { id: options.nextAssigneeId },
      select: { id: true, active: true, displayName: true, role: true },
    })
    if (!assignee?.active) {
      return { ok: false, error: '下一阶段办理人无效或已停用' }
    }
    if (assignee.role !== nextNode.ownerRole && !canProxyTicket(role)) {
      return {
        ok: false,
        error: `下一阶段主责为「${nextNode.ownerRole}」，所选办理人角色不匹配`,
      }
    }
    nextAssigneeId = assignee.id
  }

  // T12 挂靠：在 N2 完成时切换模板
  let targetEventTypeId = ticket.eventTypeId
  let originEventType = ticket.originEventType
  if (ticket.eventType.code === 'T12' && currentNode.code === 'N2') {
    const attachId = parseAttachType(extra.attach_to_type)
    if (attachId && attachId !== 'T12') {
      targetEventTypeId = attachId
      originEventType = ticket.eventTypeId
    }
  }

  const now = new Date()

  await prisma.$transaction(async (tx) => {
    await tx.ticketNodeLog.create({
      data: {
        ticketId,
        nodeCode: currentNode.code,
        nodeName: currentNode.name,
        action: 'complete',
        operatorId,
        remark: `${currentNode.name} 已完成`,
      },
    })

    if (targetEventTypeId !== ticket.eventTypeId) {
      const newType = await tx.eventType.findUnique({
        where: { id: targetEventTypeId },
        include: { flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } } },
      })
      if (!newType) throw new Error('挂靠目标类型不存在')

      const firstHandling = (newType.flowTemplate.nodes as FlowNodeLike[]).find(
        (n) => n.statusOnEnter === 'handling' || n.code.startsWith('N3'),
      )
      const entryNode =
        (newType.flowTemplate.nodes as FlowNodeLike[]).find((n) => n.code === 'N3') ??
        firstHandling ??
        (newType.flowTemplate.nodes as FlowNodeLike[])[0]

      await tx.ticketNodeLog.create({
        data: {
          ticketId,
          nodeCode: currentNode.code,
          nodeName: currentNode.name,
          action: 'switch_template',
          operatorId,
          remark: `挂靠至 ${newType.name}，流程模板已切换`,
          payload: { from: ticket.eventTypeId, to: targetEventTypeId },
        },
      })

      await tx.ticket.update({
        where: { id: ticketId },
        data: {
          eventTypeId: targetEventTypeId,
          originEventType,
          currentNodeCode: entryNode.code,
          status: 'pending_accept',
          currentOwnerRole: entryNode.ownerRole,
          extra: extra as never,
          slaDeadline: computeSlaDeadline(entryNode, ticket.eventLevel, now),
          assigneeId: null,
          acceptedAt: null,
          acceptedById: null,
        },
      })
      return
    }

    if (!nextNode) {
      const satisfaction = parseSatisfactionScore(extra.satisfaction)
      await tx.ticket.update({
        where: { id: ticketId },
        data: {
          status: 'closed',
          currentNodeCode: currentNode.code,
          extra: extra as never,
          closedAt: now,
          assigneeId: null,
          ...(satisfaction != null ? { satisfaction } : {}),
        },
      })
      await tx.ticketNodeLog.create({
        data: {
          ticketId,
          nodeCode: currentNode.code,
          nodeName: currentNode.name,
          action: 'close',
          operatorId,
          remark:
            satisfaction != null
              ? `流程到达末端，工单结案（满意度 ${satisfaction} 分）`
              : '流程到达末端，工单结案',
        },
      })
      return
    }

    // 研判忽略/误报等终端节点：进入即结案，无需再点一次推进
    const nextIsTerminalClose =
      nextNode.statusOnEnter === 'closed' && asStringArray(nextNode.nextCodes).length === 0

    const satisfaction = parseSatisfactionScore(extra.satisfaction)
    const nextPhase = getNodePhase(nextNode.code)
    const enterStatus = resolveEnterStatus(nextNode.statusOnEnter, {
      continuePhase,
      previousStatus: ticket.status,
    })

    const enterRemark = nextIsTerminalClose
      ? `${nextNode.name}，工单结案`
      : toParallelSibling
        ? `并行组「${currentNode.parallelGroup}」内进入同伴节点 ${nextNode.name}`
        : continuePhase
          ? `同阶段「${FLOW_PHASE_LABELS[nextPhase]}」内连续办理`
          : nextAssigneeId
            ? `进入阶段「${FLOW_PHASE_LABELS[nextPhase]}」，已指定办理人`
            : `进入阶段「${FLOW_PHASE_LABELS[nextPhase]}」，待相关角色受理`

    await tx.ticketNodeLog.create({
      data: {
        ticketId,
        nodeCode: nextNode.code,
        nodeName: nextNode.name,
        action: nextIsTerminalClose ? 'close' : 'enter',
        operatorId,
        remark: enterRemark,
        payload: nextIsTerminalClose
          ? undefined
          : toParallelSibling
            ? { phase: nextPhase, parallelGroup: currentNode.parallelGroup, sibling: true }
            : continuePhase
              ? { phase: nextPhase, continue: true }
              : { phase: nextPhase, ...(nextAssigneeId ? { assigneeId: nextAssigneeId } : {}) },
      },
    })

    if (nextIsTerminalClose) {
      await tx.ticket.update({
        where: { id: ticketId },
        data: {
          currentNodeCode: nextNode.code,
          status: 'closed',
          extra: extra as never,
          closedAt: now,
          assigneeId: null,
          acceptedAt: null,
          acceptedById: null,
          slaDeadline: null,
          ...(satisfaction != null ? { satisfaction } : {}),
        },
      })
      return
    }

    // 同阶段连续办理保留办理人；并行同伴节点通常换角色，需重新受理
    if (continuePhase && !toParallelSibling) {
      await tx.ticket.update({
        where: { id: ticketId },
        data: {
          currentNodeCode: nextNode.code,
          status: enterStatus,
          currentOwnerRole: nextNode.ownerRole,
          extra: extra as never,
          slaDeadline: computeSlaDeadline(nextNode, ticket.eventLevel, now),
          ...(satisfaction != null ? { satisfaction } : {}),
        },
      })
    } else {
      await tx.ticket.update({
        where: { id: ticketId },
        data: {
          currentNodeCode: nextNode.code,
          status: 'pending_accept',
          currentOwnerRole: nextNode.ownerRole,
          extra: extra as never,
          slaDeadline: computeSlaDeadline(nextNode, ticket.eventLevel, now),
          assigneeId: toParallelSibling ? null : nextAssigneeId,
          acceptedAt: null,
          acceptedById: null,
          ...(satisfaction != null ? { satisfaction } : {}),
        },
      })
    }
  })

  const updated = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { id: true, currentNodeCode: true, status: true },
  })

  return { ok: true, ticket: updated ?? undefined }
}

export async function backTicket(
  ticketId: string,
  operatorId: string,
  targetCode: string,
  remark?: string,
): Promise<AdvanceResult> {
  const ctx = await loadTicketContext(ticketId)
  if (!ctx || !ctx.currentNode) return { ok: false, error: '工单不存在' }

  const op = await prisma.user.findUnique({
    where: { id: operatorId },
    select: { role: true },
  })
  if (!op) return { ok: false, error: '操作人不存在' }
  const role = op.role as Role
  if (isReadOnly(role)) {
    return { ok: false, error: '当前角色为只读，不可退回工单' }
  }
  if (!canOperateNode(role, ctx.currentNode.ownerRole)) {
    return {
      ok: false,
      error: `当前节点主责为「${ctx.currentNode.ownerRole}」，您的角色无权退回`,
    }
  }
  if (!ctx.ticket.acceptedAt || ctx.ticket.assigneeId !== operatorId) {
    return { ok: false, error: '请先受理本阶段后再退回' }
  }

  const backList = asStringArray(ctx.currentNode.backCodes)
  if (!backList.includes(targetCode)) {
    return { ok: false, error: '不允许退回到该节点' }
  }

  const targetNode = ctx.nodes.find((n) => n.code === targetCode)
  if (!targetNode) return { ok: false, error: '目标节点不存在' }

  const now = new Date()

  await prisma.$transaction(async (tx) => {
    await tx.ticketNodeLog.create({
      data: {
        ticketId,
        nodeCode: ctx.currentNode!.code,
        nodeName: ctx.currentNode!.name,
        action: 'reject_back',
        operatorId,
        remark: remark ?? `退回至 ${targetNode.name}`,
        payload: { targetCode },
      },
    })
    await tx.ticketNodeLog.create({
      data: {
        ticketId,
        nodeCode: targetNode.code,
        nodeName: targetNode.name,
        action: 'enter',
        operatorId,
      },
    })
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        currentNodeCode: targetNode.code,
        status: 'pending_accept',
        currentOwnerRole: targetNode.ownerRole,
        slaDeadline: computeSlaDeadline(targetNode, ctx.ticket.eventLevel, now),
        assigneeId: null,
        acceptedAt: null,
        acceptedById: null,
      },
    })
  })

  const updated = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { id: true, currentNodeCode: true, status: true },
  })
  return { ok: true, ticket: updated ?? undefined }
}
