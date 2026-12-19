import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { findStartNode, resolveNodeForms, type FormDefLike } from '@/lib/forms'
import { resolveNextNode, type FlowNodeLike, type FormFieldLike } from '@/lib/flow'

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  const eventType = await prisma.eventType.findUnique({
    where: { id },
    include: {
      flowTemplate: { include: { nodes: { orderBy: { seq: 'asc' } } } },
      formFields: { orderBy: { seq: 'asc' } },
      forms: { orderBy: { seq: 'asc' } },
    },
  })
  if (!eventType) {
    return NextResponse.json({ ok: false, error: '事件类型不存在' }, { status: 404 })
  }

  const nodes = eventType.flowTemplate.nodes as unknown as FlowNodeLike[]
  const start = findStartNode(nodes)
  if (!start) {
    return NextResponse.json({ ok: false, error: '流程无开始节点' }, { status: 422 })
  }

  const forms = resolveNodeForms(
    start.code,
    start.formIds,
    eventType.forms as FormDefLike[],
    eventType.formFields as unknown as FormFieldLike[],
  )

  const nextNode = resolveNextNode(start, nodes, { level: 2, extra: {} }) ?? start
  const candidates = await prisma.user.findMany({
    where: { active: true, role: nextNode.ownerRole },
    orderBy: { displayName: 'asc' },
    select: { id: true, username: true, displayName: true, role: true },
  })

  return NextResponse.json({
    ok: true,
    eventType: {
      id: eventType.id,
      code: eventType.code,
      name: eventType.name,
    },
    flow: {
      name: eventType.flowTemplate.name,
      professionalGoal: eventType.flowTemplate.professionalGoal,
    },
    startNode: {
      code: start.code,
      name: start.name,
      ownerLabel: start.ownerLabel,
      ownerRole: start.ownerRole,
      actions: start.actions,
    },
    /** 接报完成后进入的节点（通常为研判），用于指派 */
    nextNode: {
      code: nextNode.code,
      name: nextNode.name,
      ownerRole: nextNode.ownerRole,
      ownerLabel: nextNode.ownerLabel,
      actions: nextNode.actions,
    },
    assigneeCandidates: candidates,
    forms,
  })
}
