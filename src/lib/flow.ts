import { LEVEL_RESPONSE_HOURS } from './constants'
import { asStringArray } from './json-utils'

/** 与 Prisma FlowNode 对齐的最小结构，便于纯函数测试与复用 */
export interface FlowNodeLike {
  code: string
  name: string
  seq: number
  ownerRole: string
  ownerLabel: string
  actions: string
  slaMinutes: number | null
  slaFromLevel: boolean
  isGate: boolean
  gateField: string | null
  gateMode: string
  gateHint: string | null
  isConditional: boolean
  conditionExpr: string | null
  parallelGroup: string | null
  nextCodes: unknown
  backCodes: unknown
  statusOnEnter: string
  isStart?: boolean
  formIds?: unknown
}

export interface FormFieldLike {
  key: string
  label: string
  type: string
  options: unknown
  visibleNodes: unknown
  requiredNodes: unknown
  seq: number
  group: string
  hint: string | null
  formId?: string | null
}

const ALL_NODES = '*'

/** 判断字段在某节点是否可见 */
export function isFieldVisible(field: FormFieldLike, nodeCode: string): boolean {
  const nodes = asStringArray(field.visibleNodes)
  return nodes.includes(ALL_NODES) || nodes.includes(nodeCode)
}

/** 判断字段在某节点是否必填 */
export function isFieldRequired(field: FormFieldLike, nodeCode: string): boolean {
  const nodes = asStringArray(field.requiredNodes)
  return nodes.includes(ALL_NODES) || nodes.includes(nodeCode)
}

/** 值是否算「已填写」 */
export function hasValue(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  return true
}

/** 值是否算「是 / 通过」 */
export function isAffirmative(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    return ['true', '1', '是', 'yes', '通过', '已完成'].includes(value.trim().toLowerCase())
  }
  if (typeof value === 'number') return value === 1
  return false
}

/**
 * 条件表达式求值。支持：
 *   level<=2 / level<2 / level==1 / level>=3 / level>3
 *   field:<key>==true / field:<key>!=empty
 * 其他表达式默认视为成立。
 */
export function evaluateCondition(
  expr: string | null | undefined,
  context: { level: number; extra: Record<string, unknown> },
): boolean {
  if (!expr || !expr.trim()) return true
  const normalized = expr.trim()

  const levelMatch = /^level\s*(<=|>=|==|<|>)\s*(\d+)$/.exec(normalized)
  if (levelMatch) {
    const [, op, raw] = levelMatch
    const target = Number(raw)
    switch (op) {
      case '<=':
        return context.level <= target
      case '>=':
        return context.level >= target
      case '==':
        return context.level === target
      case '<':
        return context.level < target
      case '>':
        return context.level > target
    }
  }

  // field:key==value | field:key!=value | field:key in a,b | field:key==true | field:key!=empty
  const fieldInMatch = /^field:([\w.]+)\s+in\s+(.+)$/.exec(normalized)
  if (fieldInMatch) {
    const [, key, rawList] = fieldInMatch
    const value = String(context.extra[key] ?? '')
    const list = rawList.split(',').map((s) => s.trim()).filter(Boolean)
    return list.includes(value)
  }

  const fieldMatch = /^field:([\w.]+)\s*(==|!=)\s*(.+)$/.exec(normalized)
  if (fieldMatch) {
    const [, key, op, rawTarget] = fieldMatch
    const target = rawTarget.trim()
    const value = context.extra[key]
    const matched =
      target === 'empty'
        ? !hasValue(value)
        : target === 'true'
          ? isAffirmative(value)
          : String(value ?? '') === target
    return op === '==' ? matched : !matched
  }

  return true
}

/** 解析硬卡点字段：支持单字段或逗号分隔多字段（AND） */
export function parseGateFields(gateField: string | null | undefined): string[] {
  if (!gateField) return []
  return gateField
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** 计算节点 SLA 截止时间 */
export function computeSlaDeadline(
  node: FlowNodeLike,
  level: number,
  from: Date = new Date(),
): Date | null {
  const minutes = node.slaFromLevel
    ? (LEVEL_RESPONSE_HOURS[level] ?? 24) * 60
    : (node.slaMinutes ?? null)
  if (minutes === null) return null
  return new Date(from.getTime() + minutes * 60_000)
}

export interface ValidationIssue {
  kind: 'required' | 'gate'
  fieldKey?: string
  message: string
}

/** 校验当前节点是否满足离开条件：必填字段齐全 + 硬卡点通过 */
export function validateNodeExit(
  node: FlowNodeLike,
  fields: FormFieldLike[],
  extra: Record<string, unknown>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  for (const field of fields) {
    if (!isFieldRequired(field, node.code)) continue
    if (!hasValue(extra[field.key])) {
      issues.push({
        kind: 'required',
        fieldKey: field.key,
        message: `「${field.label}」为本节点必填项`,
      })
    }
  }

  if (node.isGate) {
    const gateKeys = parseGateFields(node.gateField)
    for (const key of gateKeys) {
      const value = extra[key]
      const label = fields.find((f) => f.key === key)?.label ?? key
      const passed = node.gateMode === 'answered' ? hasValue(value) : isAffirmative(value)
      if (!passed) {
        issues.push({
          kind: 'gate',
          fieldKey: key,
          message:
            gateKeys.length > 1
              ? (node.gateHint ?? `硬卡点：「${label}」必须为「是」（需同时满足全部门禁项）`)
              : (node.gateHint ??
                (node.gateMode === 'answered'
                  ? `硬卡点：「${label}」必须给出明确结论`
                  : `硬卡点：「${label}」必须为「是」才能继续`)),
        })
      }
    }
  }

  return issues
}

/**
 * 解析下一个应进入的节点：跳过条件不成立的节点。
 * 返回 null 表示流程已到末端（可结案）。
 */
export function resolveNextNode(
  current: FlowNodeLike,
  allNodes: FlowNodeLike[],
  context: { level: number; extra: Record<string, unknown> },
): FlowNodeLike | null {
  const byCode = new Map(allNodes.map((node) => [node.code, node]))
  const queue = [...asStringArray(current.nextCodes)]
  const visited = new Set<string>()

  while (queue.length > 0) {
    const code = queue.shift()!
    if (visited.has(code)) continue
    visited.add(code)

    const node = byCode.get(code)
    if (!node) continue

    if (node.isConditional && !evaluateCondition(node.conditionExpr, context)) {
      queue.push(...asStringArray(node.nextCodes))
      continue
    }
    return node
  }

  return null
}

/** 当前节点的并行同伴节点（同 parallelGroup） */
export function parallelSiblings(current: FlowNodeLike, allNodes: FlowNodeLike[]): FlowNodeLike[] {
  if (!current.parallelGroup) return []
  return allNodes.filter(
    (node) => node.parallelGroup === current.parallelGroup && node.code !== current.code,
  )
}

/** 并行组中仍待完成的同伴（条件成立且未 complete） */
export function pendingParallelSiblings(
  current: FlowNodeLike,
  allNodes: FlowNodeLike[],
  context: { level: number; extra: Record<string, unknown> },
  completedCodes: string[],
): FlowNodeLike[] {
  if (!current.parallelGroup) return []
  const completed = new Set(completedCodes)
  return parallelSiblings(current, allNodes)
    .filter((node) => {
      if (completed.has(node.code)) return false
      if (node.isConditional && !evaluateCondition(node.conditionExpr, context)) return false
      return true
    })
    .sort((a, b) => a.seq - b.seq)
}

/**
 * 推进时的下一节点：当前属并行组且有未完成同伴时先进入同伴，
 * 全部完成后才走 nextCodes（如 N5）。
 */
export function resolveAdvanceNextNode(
  current: FlowNodeLike,
  allNodes: FlowNodeLike[],
  context: { level: number; extra: Record<string, unknown> },
  completedCodes: string[],
): FlowNodeLike | null {
  const afterComplete = completedCodes.includes(current.code)
    ? completedCodes
    : [...completedCodes, current.code]
  const pending = pendingParallelSiblings(current, allNodes, context, afterComplete)
  if (pending.length > 0) return pending[0] ?? null
  return resolveNextNode(current, allNodes, context)
}

/** 供流程条展示：按 seq 排序并标注是否会被条件跳过 */
export function buildFlowTrack(
  allNodes: FlowNodeLike[],
  currentCode: string,
  context: { level: number; extra: Record<string, unknown> },
  completedCodes: string[],
): Array<{
  node: FlowNodeLike
  state: 'done' | 'current' | 'skipped' | 'pending'
}> {
  const completed = new Set(completedCodes)
  const currentSeq = allNodes.find((n) => n.code === currentCode)?.seq ?? 0

  return [...allNodes]
    .sort((a, b) => a.seq - b.seq)
    .map((node) => {
      if (node.code === currentCode) return { node, state: 'current' as const }
      if (completed.has(node.code)) return { node, state: 'done' as const }
      if (node.isConditional && !evaluateCondition(node.conditionExpr, context)) {
        return { node, state: 'skipped' as const }
      }
      return { node, state: node.seq < currentSeq ? ('done' as const) : ('pending' as const) }
    })
}
