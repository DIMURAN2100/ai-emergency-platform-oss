/**
 * 工单大阶段：同阶段内推进不重新受理、不清空办理人。
 * 仅在跨阶段时进入待办池 / 指派下一阶段人员。
 */
export type FlowPhase = 'intake' | 'judge' | 'dispose' | 'close' | 'review' | 'followup'

export const FLOW_PHASE_LABELS: Record<FlowPhase, string> = {
  intake: '接报',
  judge: '研判',
  dispose: '处置',
  close: '结案确认',
  review: '复盘',
  followup: '回访评价',
}

/** 需要显式指派/受理的大阶段（接报由发起人完成，不计） */
export const ASSIGNABLE_PHASES: FlowPhase[] = ['judge', 'dispose', 'close', 'review', 'followup']

export function getNodePhase(nodeCode: string): FlowPhase {
  if (nodeCode === 'N1') return 'intake'
  if (nodeCode === 'N2' || nodeCode.startsWith('N2x')) return 'judge'
  if (nodeCode === 'N5') return 'close'
  if (nodeCode === 'N6') return 'review'
  if (nodeCode === 'N7') return 'followup'
  // N2_5 / N3 / N3_MED / N4* 等统一为处置阶段
  return 'dispose'
}

export function isSamePhase(a: string, b: string): boolean {
  return getNodePhase(a) === getNodePhase(b)
}

/** 进入节点时的业务状态：同阶段延续时不要落成 pending_accept */
export function resolveEnterStatus(
  statusOnEnter: string,
  opts: { continuePhase: boolean; previousStatus?: string },
): string {
  if (!opts.continuePhase) {
    return statusOnEnter === 'pending_accept' ? 'pending_accept' : statusOnEnter
  }
  if (statusOnEnter && statusOnEnter !== 'pending_accept') return statusOnEnter
  if (opts.previousStatus && opts.previousStatus !== 'pending_accept') {
    return opts.previousStatus
  }
  return 'handling'
}
